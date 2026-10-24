import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
export async function migrate(pool: Pool) {
  const connection = await pool.getConnection();
  try {
    const [locks] = await connection.query<RowDataPacket[]>('SELECT GET_LOCK(?,10) AS acquired', [
      'rural-tourism-migrations',
    ]);
    if (locks[0]?.acquired !== 1) throw new Error('迁移被其他进程占用');
    const [versions] = await connection.query<RowDataPacket[]>('SELECT VERSION() AS version');
    const version = String(versions[0]?.version).match(/^(\d+)\.(\d+)\.(\d+)/);
    if (
      !version ||
      Number(version[1]) < 8 ||
      (Number(version[1]) === 8 && Number(version[2]) === 0 && Number(version[3]) < 16)
    )
      throw new Error('需要支持 CHECK 的 MySQL >=8.0.16');
    await connection.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations(version VARCHAR(100) PRIMARY KEY,checksum CHAR(64) NOT NULL,applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    );
    const directory = fileURLToPath(new URL('../../sql/', import.meta.url));
    for (const file of (await readdir(directory))
      .filter((file) => /^\d+.*\.sql$/.test(file))
      .sort()) {
      const text = await readFile(join(directory, file), 'utf8'),
        checksum = createHash('sha256').update(text).digest('hex');
      const [existing] = await connection.execute<RowDataPacket[]>(
        'SELECT checksum FROM schema_migrations WHERE version=?',
        [file],
      );
      if (existing.length) {
        if (existing[0]!.checksum !== checksum) throw new Error(`已执行迁移校验和不符：${file}`);
        continue;
      }
      // 只执行仓库内受控 DDL；业务查询不开 multipleStatements。DDL 不具备事务回滚，失败后可重跑幂等语句。
      for (const statement of text
        .split(/;\s*(?:\r?\n|$)/)
        .map((text) => text.trim())
        .filter(Boolean))
        await connection.query(statement);
      await connection.execute('INSERT INTO schema_migrations(version,checksum) VALUES (?,?)', [
        file,
        checksum,
      ]);
    }
  } finally {
    await connection.query('SELECT RELEASE_LOCK(?)', ['rural-tourism-migrations']).catch(() => {});
    connection.release();
  }
}
