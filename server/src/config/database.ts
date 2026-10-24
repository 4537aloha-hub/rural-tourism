import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise';
import type { Environment } from './env.js';
import type { ExecuteValues } from 'mysql2';
export function createDatabase(config: Environment['database']): Pool {
  const pool = mysql.createPool({
    ...config,
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: true,
    decimalNumbers: true,
    connectionLimit: 8,
    waitForConnections: true,
    queueLimit: 64,
    connectTimeout: 5000,
    multipleStatements: false,
  });
  pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });
  return pool;
}
export type Executor = Pool | PoolConnection;
export async function rows<T extends RowDataPacket>(
  db: Executor,
  sql: string,
  values: ExecuteValues[] = [],
): Promise<T[]> {
  const [result] = await db.execute<T[]>(sql, values);
  return result;
}
export async function transaction<T>(
  pool: Pool,
  work: (connection: PoolConnection) => Promise<T>,
  options: { readOnly?: boolean } = {},
): Promise<T> {
  const connection = await pool.getConnection();
  try {
    if (options.readOnly)
      await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
