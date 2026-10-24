import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'mysql2/promise';
import { villageFormSchema } from '../src/validators/admin.js';
import { villageUpdateSchema } from '../src/validators/tourism.js';
import { nullableNumber, villageCoordinates } from '../src/utils/villageData.js';
import { TourismRepository } from '../src/repositories/tourism.js';
import { AdminRepository } from '../src/repositories/admin.js';
import { mapEnvironmentRow } from '../src/repositories/evaluation.js';
import { HttpError } from '../src/utils/errors.js';

const pendingForm = () =>
  villageFormSchema.parse({
    name: '测试乡村',
    subtitle: '',
    address: '测试地址',
    introduction: '',
    cover: '',
    gallery: [],
    longitude: null,
    latitude: null,
    averageCost: null,
    season: '',
    openingHours: '',
    tagIds: [],
    status: 'active',
  });
test('未知字段须显式传null；拒绝半组坐标、字符串、缺字段及无效精度', () => {
  const form = pendingForm();
  assert.equal(form.averageCost, null);
  for (const patch of [
    { longitude: 120 },
    { latitude: 30 },
    { averageCost: '' },
    { averageCost: undefined },
    { longitude: 181, latitude: 30 },
    { averageCost: 1.001 },
  ])
    assert.equal(villageFormSchema.safeParse({ ...form, ...patch }).success, false);
  assert.equal(
    villageUpdateSchema.parse({ name: '测试', subtitle: '', introduction: '', averageCost: null })
      .averageCost,
    null,
  );
});
test('NULL读取不变成零；已明确填写的零费用仍保留', () => {
  assert.equal(nullableNumber(null), null);
  assert.equal(nullableNumber(undefined), null);
  assert.equal(nullableNumber(0), 0);
  assert.equal(nullableNumber('12.30'), 12.3);
  assert.equal(villageCoordinates(null, null), null);
  assert.equal(villageCoordinates(null, 30), null);
  assert.equal(villageCoordinates(181, 30), null);
  assert.deepEqual(villageCoordinates('120.1', '30.2'), { longitude: 120.1, latitude: 30.2 });
});
test('乡村详情读取缺失字段和生态记录时返回null及数据不足', async () => {
  const row = {
    id: 1,
    name: '测试',
    subtitle: '',
    address: '测试地址',
    introduction: '',
    cover: '',
    gallery: [],
    longitude: null,
    latitude: null,
    average_cost: null,
    tourism_score: 0,
    transport_score: 0,
    accommodation_score: 0,
    season: '',
    opening_hours: '',
    source_type: 'manual',
  };
  const db = {
    execute: async (sql: string) => [
      sql.startsWith('SELECT * FROM villages WHERE id=?') ? [row] : [],
      [],
    ],
  } as unknown as Pool;
  const result = await new TourismRepository(db).village(1);
  assert.equal(result.coordinates, null);
  assert.equal(result.averageCost, null);
  assert.equal(result.environment.status, 'insufficient-data');
  assert.equal(result.environment.totalScore, null);
  assert.equal(result.environment.missingItems.length, 6);
  assert.equal(mapEnvironmentRow().level, null);
});
test('012未就绪时拒绝空值保存且无写入；就绪时绑定NULL不回填0', async () => {
  for (const migrated of [false, true]) {
    const writes: { sql: string; values: unknown[] }[] = [];
    const db = {
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
      execute: async (sql: string, values: unknown[] = []) => {
        if (sql.includes('SELECT role,status'))
          return [[{ role: 'system_admin', status: 'active' }], []];
        if (sql.includes('information_schema.COLUMNS'))
          return [
            migrated
              ? [
                  { COLUMN_NAME: 'longitude' },
                  { COLUMN_NAME: 'latitude' },
                  { COLUMN_NAME: 'average_cost' },
                ]
              : [],
            [],
          ];
        if (sql.includes('schema_migrations'))
          return [migrated ? [{ version: '012_nullable_village_fields.sql' }] : [], []];
        if (sql === 'SELECT id FROM tags') return [[], []];
        writes.push({ sql, values });
        return [{ insertId: 99, affectedRows: 1 }, []];
      },
    };
    const tourism = {
      pool: { getConnection: async () => db },
      audit: async () => {},
    } as unknown as TourismRepository;
    const operation = new AdminRepository(tourism).saveVillage(1, null, pendingForm());
    if (!migrated) {
      await assert.rejects(operation, (e: unknown) => e instanceof HttpError && e.status === 503);
      assert.equal(writes.length, 0);
    } else {
      assert.deepEqual(await operation, { id: 99 });
      const insert = writes.find((w) => w.sql.startsWith('INSERT INTO villages'))!;
      assert.deepEqual(insert.values.slice(6, 9), [null, null, null]);
    }
  }
});
