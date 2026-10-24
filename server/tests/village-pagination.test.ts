import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'mysql2/promise';
import { TourismRepository } from '../src/repositories/tourism.js';
import { listSchema } from '../src/validators/tourism.js';

test('分页搜索保留名称/副标题并支持标签名称；转义通配符、绑定LIMIT/OFFSET', async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  const pool = {
    execute: async (sql: string, values: unknown[]) => {
      calls.push({ sql, values });
      return [sql.includes('COUNT(*)') ? [{ total: 13 }] : [{ id: 13 }], []];
    },
  } as unknown as Pool;
  const repository = new TourismRepository(pool);
  Object.assign(repository, { mapVillage: async (row: unknown) => row });
  const response = await repository.list(
    listSchema.parse({ page: '2', pageSize: '12', keyword: '生态%_=', tagId: '1' }),
  );
  assert.equal(response.total, 13);
  assert.equal(response.page, 2);
  assert.deepEqual(response.items, [{ id: 13 }]);
  for (const call of calls) {
    assert.match(call.sql, /search_t.name LIKE \? ESCAPE '='/);
    assert.match(call.sql, /v.name LIKE/);
    assert.match(call.sql, /v.subtitle LIKE/);
    assert.deepEqual(call.values.slice(0, 4), ['%生态=%=_==%', '%生态=%=_==%', '%生态=%=_==%', 1]);
  }
  assert.deepEqual(calls[1]!.values.slice(-2), [12, 12]);
  assert.match(calls[1]!.sql, /ORDER BY v.id LIMIT \? OFFSET \?/);
});

test('无搜索条件时保留原分页响应和乡村管理员范围限制', async () => {
  const calls: string[] = [];
  const repository = new TourismRepository({
    execute: async (sql: string) => {
      calls.push(sql);
      return [sql.includes('COUNT(*)') ? [{ total: 0 }] : [], []];
    },
  } as unknown as Pool);
  const actor = { id: 22, role: 'village_admin' } as Parameters<typeof repository.list>[1];
  assert.deepEqual(await repository.list(listSchema.parse({}), actor), {
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });
  assert.ok(calls.every((sql) => sql.includes('village_admins')));
  assert.ok(calls.every((sql) => !sql.includes('search_t')));
});

test('分页边界仍拒绝非法页码、超大分页和未知参数', () => {
  for (const input of [{ page: 0 }, { pageSize: 101 }, { page: 1.5 }, { bbox: 'unsupported' }])
    assert.equal(listSchema.safeParse(input).success, false);
});
