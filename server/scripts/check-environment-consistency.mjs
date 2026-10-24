import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

// 此工具只向数据库发送 SELECT；备份 SQL 仅作为文本解析，永不导入或执行。
const root = fileURLToPath(new URL('../../', import.meta.url));
const evidence = path.join(root, 'backups');
const backupManifest = JSON.parse(
  fs.readFileSync(
    path.join(evidence, 'rural_tourism_pre_010_20261013140628_5d879245.verification.json'),
    'utf8',
  ),
);
const baseline = JSON.parse(
  fs.readFileSync(
    path.join(evidence, '010-migration_20261013141835_cd71459f.baseline.json'),
    'utf8',
  ),
);
const env = dotenv.parse(fs.readFileSync(path.join(root, 'server/.env')));
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const hashJson = (value) => sha256(Buffer.from(JSON.stringify(value), 'utf8'));

function splitValues(input) {
  const values = [];
  let quoted = false,
    start = 0;
  for (let i = 0; i < input.length; i++) {
    if (quoted && input[i] === '\\') {
      i++;
      continue;
    }
    if (input[i] === "'") {
      if (quoted && input[i + 1] === "'") {
        i++;
        continue;
      }
      quoted = !quoted;
    } else if (!quoted && input[i] === ',') {
      values.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  if (quoted) throw new Error('Invalid backup literal');
  values.push(input.slice(start).trim());
  return values;
}

function decodeLiteral(token) {
  if (token === 'NULL') return null;
  if (token.startsWith("'") && token.endsWith("'")) {
    const input = token.slice(1, -1);
    const escapes = { 0: '\0', b: '\b', n: '\n', r: '\r', t: '\t', Z: '\x1a' };
    let output = '';
    for (let i = 0; i < input.length; i++) {
      if (input[i] === '\\') {
        if (++i >= input.length) throw new Error('Incomplete backup escape');
        output += escapes[input[i]] ?? input[i];
      } else if (input[i] === "'" && input[i + 1] === "'") {
        output += "'";
        i++;
      } else output += input[i];
    }
    return output;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(token)) return token;
  throw new Error('Unsupported backup literal; stop instead of guessing');
}

function readBackup(sql, columns) {
  const ddl = /^CREATE TABLE `environmental_scores` \(([\s\S]*?)\) ENGINE=/m.exec(sql);
  if (!ddl) throw new Error('Table structure missing from backup');
  const definitions = [
    ...ddl[1].matchAll(/^\s*`([^`]+)`\s+([a-z]+)(?:\((\d+)(?:,(\d+))?\))?/gm),
  ].map((m) => ({ name: m[1], type: m[2], first: m[3], second: m[4] }));
  if (
    definitions.length !== columns.length ||
    definitions.some(
      (d, i) =>
        d.name !== columns[i].name ||
        d.type !== columns[i].type ||
        (d.type === 'decimal' &&
          (Number(d.first) !== columns[i].precision || Number(d.second) !== columns[i].scale)) ||
        (d.type === 'datetime' && Number(d.first || 0) !== columns[i].timePrecision),
    )
  )
    throw new Error('Backup/current column definitions differ');
  const rows = [];
  for (const match of sql.matchAll(
    /^INSERT INTO `environmental_scores` \(([^\r\n]+)\) VALUES \(([^\r\n]+)\);$/gm,
  )) {
    const names = match[1].split(',').map((name) => {
      const parsed = /^`([a-z_]+)`$/.exec(name.trim());
      if (!parsed) throw new Error('Invalid backup column');
      return parsed[1];
    });
    if (JSON.stringify(names) !== JSON.stringify(columns.map((c) => c.name)))
      throw new Error('Backup INSERT field order differs');
    const literals = splitValues(match[2]);
    if (literals.length !== names.length) throw new Error('Backup field count mismatch');
    const row = {};
    for (let i = 0; i < names.length; i++) {
      let value = decodeLiteral(literals[i]);
      if (value !== null && columns[i].type === 'int') {
        if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
          throw new Error('Unsafe backup integer');
        value = Number(value);
      }
      if (value !== null && columns[i].type === 'json') value = JSON.parse(value);
      row[names[i]] = value;
    }
    rows.push(row);
  }
  if (rows.length !== backupManifest.tableRowCounts.environmental_scores)
    throw new Error('Backup row count mismatch');
  return rows.sort((a, b) => a.id - b.id);
}

function stableJson(value) {
  if (Array.isArray(value)) return value.map(stableJson);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stableJson(value[key])]),
    );
  return value;
}

function canonical(value, column) {
  if (value === null) return null; // null 不变成空串、0 或字符串 NULL。
  if (value === undefined) throw new Error('Missing field');
  if (column.type === 'int') {
    if (!/^-?\d+$/.test(String(value))) throw new Error('Invalid integer');
    return BigInt(String(value)).toString();
  }
  if (column.type === 'decimal') {
    // 保留精确十进制和声明的小数位，不使用浮点或四舍五入。
    const parsed = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value));
    if (!parsed) throw new Error('Invalid decimal');
    const fraction = parsed[3] || '';
    if (/[^0]/.test(fraction.slice(column.scale))) throw new Error('Decimal exceeds field scale');
    const integer = BigInt(parsed[2]).toString();
    const decimal = fraction.slice(0, column.scale).padEnd(column.scale, '0');
    const sign = parsed[1] && (integer !== '0' || /[1-9]/.test(decimal)) ? '-' : '';
    return sign + integer + (column.scale ? '.' + decimal : '');
  }
  if (column.type === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw new Error('Invalid date');
    return String(value);
  }
  if (column.type === 'datetime') {
    const parsed = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?$/.exec(
      String(value),
    );
    if (!parsed) throw new Error('Invalid datetime');
    const fraction = parsed[3] || '';
    if (/[^0]/.test(fraction.slice(column.timePrecision)))
      throw new Error('Datetime precision exceeded');
    return (
      parsed[1] +
      ' ' +
      parsed[2] +
      (column.timePrecision
        ? '.' + fraction.slice(0, column.timePrecision).padEnd(column.timePrecision, '0')
        : '')
    );
  }
  if (column.type === 'json') return stableJson(value);
  if (typeof value !== 'string') throw new Error('Unexpected string type');
  return value; // UTF-8 原文；不折叠大小写、空格或 Unicode 差异。
}

function normalize(rows, columns) {
  const seen = new Set();
  return [...rows]
    .sort((a, b) => a.id - b.id)
    .map((row) => {
      if (!Number.isSafeInteger(row.id) || seen.has(row.id))
        throw new Error('Invalid or duplicate primary key');
      seen.add(row.id);
      return Object.fromEntries(
        columns.map((column) => [column.name, canonical(row[column.name], column)]),
      );
    });
}

function differences(before, after, columns) {
  const left = new Map(before.map((row) => [row.id, row]));
  const right = new Map(after.map((row) => [row.id, row]));
  const added = [...right.keys()].filter((id) => !left.has(id));
  const deleted = [...left.keys()].filter((id) => !right.has(id));
  const changed = [];
  for (const [id, row] of left) {
    if (!right.has(id)) continue;
    for (const column of columns) {
      const next = right.get(id)[column.name];
      if (JSON.stringify(row[column.name]) !== JSON.stringify(next))
        changed.push({ id: Number(id), field: column.name, before: row[column.name], after: next });
    }
  }
  return { added: added.map(Number), deleted: deleted.map(Number), changed };
}

let connection;
try {
  if (
    env.DB_HOST !== '127.0.0.1' ||
    Number(env.DB_PORT || 3306) !== 3306 ||
    env.DB_NAME !== 'rural_tourism'
  )
    throw new Error('Unexpected database configuration');
  const backupBytes = fs.readFileSync(backupManifest.backupFile);
  if (
    !backupBytes.length ||
    backupBytes.length !== backupManifest.sizeBytes ||
    sha256(backupBytes) !== backupManifest.sha256
  )
    throw new Error('Backup checksum mismatch');
  const sql = new TextDecoder('utf-8', { fatal: true }).decode(backupBytes);
  connection = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: 'rural_tourism',
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: true,
    decimalNumbers: false,
    multipleStatements: false,
    connectTimeout: 5000,
  });
  const [identity] = await connection.execute(
    'SELECT DATABASE() AS db, @@port AS port, VERSION() AS version',
  );
  if (identity[0].db !== 'rural_tourism' || identity[0].port !== 3306)
    throw new Error('Database identity mismatch');
  const [columns] = await connection.execute(
    'SELECT COLUMN_NAME AS name, DATA_TYPE AS type, NUMERIC_PRECISION AS `precision`, NUMERIC_SCALE AS scale, DATETIME_PRECISION AS timePrecision FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY ORDINAL_POSITION',
    ['rural_tourism', 'environmental_scores'],
  );
  if (!columns.length || columns.some((c) => !/^[a-z_]+$/.test(c.name)))
    throw new Error('Invalid columns');
  const backupRows = readBackup(sql, columns);
  const select =
    'SELECT ' +
    columns.map((c) => '`' + c.name + '`').join(',') +
    ' FROM `rural_tourism`.`environmental_scores` ORDER BY `id` ASC';
  const [binaryRows] = await connection.execute(select);
  const [textRows] = await connection.query(select);
  const normalizedBackup = normalize(backupRows, columns);
  const normalizedBinary = normalize(binaryRows, columns);
  const normalizedText = normalize(textRows, columns);
  const backupComparison = differences(normalizedBackup, normalizedBinary, columns);
  const protocolComparison = differences(normalizedBinary, normalizedText, columns);
  const rawProtocolDifferences = differences(binaryRows, textRows, columns);
  const hashCanonical = (rows) =>
    hashJson({
      fields: columns.map((c) => c.name),
      rows: rows.map((row) => columns.map((c) => row[c.name])),
    });
  const canonicalHashes = {
    backup: hashCanonical(normalizedBackup),
    execute: hashCanonical(normalizedBinary),
    query: hashCanonical(normalizedText),
  };
  const rawHashes = {
    backup: hashJson(backupRows),
    execute: hashJson(binaryRows),
    query: hashJson(textRows),
    migrationBaseline: baseline.data.environmental_scores.sha256,
  };
  const noDifferences = (comparison) =>
    !comparison.added.length && !comparison.deleted.length && !comparison.changed.length;
  const consistent =
    noDifferences(backupComparison) &&
    noDifferences(protocolComparison) &&
    canonicalHashes.backup === canonicalHashes.execute &&
    canonicalHashes.execute === canonicalHashes.query;
  const onlyTimeRepresentation =
    rawProtocolDifferences.changed.length > 0 &&
    !rawProtocolDifferences.added.length &&
    !rawProtocolDifferences.deleted.length &&
    rawProtocolDifferences.changed.every(
      (change) =>
        change.field === 'updated_at' && String(change.after) === String(change.before) + '.000',
    );
  const result = {
    completed: true,
    dataConsistent: consistent,
    target: {
      host: '127.0.0.1',
      port: 3306,
      database: 'rural_tourism',
      table: 'environmental_scores',
      mysqlVersion: identity[0].version,
    },
    backupFile: backupManifest.backupFile,
    backupSha256Verified: true,
    fieldCount: columns.length,
    rowCounts: { backup: backupRows.length, execute: binaryRows.length, query: textRows.length },
    primaryKeys: backupRows.map((row) => row.id),
    backupComparison,
    protocolComparison,
    rawProtocolDifferences,
    canonicalHashes,
    rawHashes,
    executeMatchesOriginalBaseline: rawHashes.execute === rawHashes.migrationBaseline,
    backupRawMatchesTextProtocol: rawHashes.backup === rawHashes.query,
    protocolMismatchReproduced: rawHashes.execute !== rawHashes.query,
    mismatchExplainedByZeroMillisecondSuffix: consistent && onlyTimeRepresentation,
    normalization: {
      fieldOrder: columns.map((c) => c.name),
      nulls: 'JSON null',
      encoding: 'UTF-8 exact, no text case/space/Unicode folding',
      sorting: 'numeric primary key id ascending',
      decimals: 'exact decimal strings padded to declared scale; no floating point or rounding',
      date: 'YYYY-MM-DD',
      datetime:
        'database DATETIME literal, fixed declared fractional precision; no time zone conversion',
      json: 'recursive sorted object keys, original array order',
    },
    databaseStatements: 'SELECT only',
    backupImported: false,
    dataRepairExecuted: false,
  };
  const stamp = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date())
    .replace(/[^0-9]/g, '');
  const output = path.join(
    evidence,
    'environmental_scores_consistency_' + stamp + '_' + randomUUID().slice(0, 8) + '.json',
  );
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ ...result, verificationFile: output }));
  if (!consistent) process.exitCode = 2;
} catch (error) {
  console.error(
    JSON.stringify({
      completed: false,
      errorCode: error.code || 'READ_ONLY_CHECK_FAILED',
      reason: error.code
        ? 'Database or file operation failed; credentials suppressed'
        : error.message,
      noRepairAttempted: true,
    }),
  );
  process.exitCode = 1;
} finally {
  await connection?.end();
}
