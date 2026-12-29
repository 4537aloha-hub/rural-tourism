import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync } from 'node:fs';
import type { Pool } from 'mysql2/promise';
import request from 'supertest';
import { createApp } from '../src/app.js';

const versions = readdirSync(new URL('../sql/', import.meta.url)).filter((name) =>
  /^\d+.*\.sql$/.test(name),
);
const provenanceTables = ['villages', 'scenic_spots', 'homestays', 'foods', 'activities'];
function fixture() {
  const state = {
    versions: [...versions],
    columns: [
      ...provenanceTables.map((tableName) => ({
        tableName,
        columnName: 'data_provenance',
        dataType: 'json',
        columnType: 'json',
        nullable: 'YES',
      })),
      ...['longitude', 'latitude', 'average_cost'].map((columnName) => ({
        tableName: 'villages',
        columnName,
        dataType: 'decimal',
        columnType: columnName === 'average_cost' ? 'decimal(9,2)' : 'decimal(10,7)',
        nullable: 'YES',
      })),
      {
        tableName: 'recommendation_runs',
        columnName: 'status',
        dataType: 'enum',
        columnType: "enum('active','deleted')",
        nullable: 'NO',
      },
      {
        tableName: 'recommendation_runs',
        columnName: 'deleted_at',
        dataType: 'datetime',
        columnType: 'datetime(3)',
        nullable: 'YES',
      },
    ],
    checks: [
      'chk_village_provenance',
      'chk_scenic_provenance',
      'chk_homestay_provenance',
      'chk_food_provenance',
      'chk_activity_provenance',
      'chk_coordinates',
    ].map((name, index) => ({
      tableName: index === 5 ? 'villages' : provenanceTables[index],
      name,
      enforced: 'YES',
    })),
    fail: false,
  };
  const database = {
    query: async (sql: string, values: string[] = []) => {
      if (state.fail) throw new Error('private database failure');
      if (sql.includes('FROM schema_migrations'))
        return [[{ total: values.filter((value) => state.versions.includes(value)).length }], []];
      if (sql.includes('information_schema.COLUMNS')) return [state.columns, []];
      if (sql.includes('information_schema.TABLE_CONSTRAINTS')) return [state.checks, []];
      throw new Error('unexpected SQL');
    },
  } as unknown as Pool;
  const app = createApp({
    database,
    jwtSecret: 'readiness-test-secret-'.repeat(3),
    logger: { info() {}, error() {} },
  });
  return { state, check: () => request(app).get('/api/ready') };
}

test('10A ready covers every existing 001–013 migration, not just the original ten', async () => {
  assert.equal(versions.length, 13);
  const f = fixture();
  assert.equal((await f.check()).status, 200);
  for (const missing of versions) {
    f.state.versions = versions.filter((version) => version !== missing);
    const response = await f.check();
    assert.equal(response.status, 503, missing);
    assert.deepEqual(response.body, {
      code: 50300,
      message: 'Database unavailable or migrations missing',
      data: null,
    });
  }
});

test('10A ready rejects missing/wrong-type provenance columns even when 011 is registered', async () => {
  for (let index = 0; index < 5; index++) {
    const f = fixture();
    f.state.columns.splice(index, 1);
    assert.equal((await f.check()).status, 503);
    const wrong = fixture();
    wrong.state.columns[index]!.dataType = 'text';
    assert.equal((await wrong.check()).status, 503);
  }
});

test('10A ready rejects NOT NULL or wrong precision for 012 fields', async () => {
  for (let index = 5; index < 8; index++) {
    const f = fixture();
    f.state.columns[index]!.nullable = 'NO';
    assert.equal((await f.check()).status, 503);
    const wrong = fixture();
    wrong.state.columns[index]!.columnType = 'decimal(8,2)';
    assert.equal((await wrong.check()).status, 503);
  }
});

test('10A ready requires enforced provenance and paired-coordinate constraints', async () => {
  for (let index = 0; index < 6; index++) {
    const f = fixture();
    f.state.checks.splice(index, 1);
    assert.equal((await f.check()).status, 503);
    const wrong = fixture();
    wrong.state.checks[index]!.enforced = 'NO';
    assert.equal((await wrong.check()).status, 503);
  }
});

test('10A ready database errors retain the existing sanitized 503 envelope', async () => {
  const f = fixture();
  f.state.fail = true;
  const response = await f.check();
  assert.equal(response.status, 503);
  assert.equal(JSON.stringify(response.body).includes('private'), false);
});
