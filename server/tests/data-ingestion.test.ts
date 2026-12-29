import assert from 'node:assert/strict';
import test from 'node:test';
import {
  nationalKeyVillageSeeds,
  toNationalKeyVillagesCsv,
} from '../src/data/nationalKeyVillages.js';
import { provenanceSchema } from '../src/validators/provenance.js';
import {
  ingestionRequestSchema,
  resolveIngestionSeeds,
} from '../src/validators/ingestion.js';
import { planVillageImport } from '../src/services/villageImportPlan.js';
import {
  geocodeAddressWithTencent,
  fetchNearbyPoisWithTencent,
} from '../src/services/mapEnrichment.js';
import {
  createCorrectionSchema,
  handleCorrectionSchema,
} from '../src/validators/correction.js';

test('全国第一批重点村示范底库覆盖全部31个省级行政区且通过严格溯源校验', () => {
  assert.equal(nationalKeyVillageSeeds.length, 31);
  assert.equal(new Set(nationalKeyVillageSeeds.map((s) => s.province)).size, 31);
  assert.equal(new Set(nationalKeyVillageSeeds.map((s) => s.identityKey)).size, 31);
  assert.equal(new Set(nationalKeyVillageSeeds.map((s) => s.form.address)).size, 31);

  for (const seed of nationalKeyVillageSeeds) {
    assert.ok(provenanceSchema.safeParse(seed.provenance).success, seed.identityKey);
    assert.equal(seed.provenance.kind, 'real');
    assert.equal(seed.form.status, 'disabled');
    assert.equal(seed.form.longitude, null);
    assert.equal(seed.form.latitude, null);
    assert.equal(seed.form.averageCost, null);
  }

  const csv = toNationalKeyVillagesCsv(nationalKeyVillageSeeds.slice(0, 3));
  const lines = csv.split('\n');
  assert.equal(lines.length, 4);
  assert.ok(lines[0]?.includes('identityKey,province,name'));
});

test('批量导入支持按省份筛选与自定义结构化条目，并保持幂等查重', () => {
  const req = ingestionRequestSchema.parse({
    preset: 'national-31',
    provinces: ['北京市', '四川省', '云南省'],
  });
  const seeds = resolveIngestionSeeds(req);
  assert.equal(seeds.length, 3);

  const firstPlan = planVillageImport(seeds, []);
  assert.deepEqual(firstPlan.counts, { added: 3, updated: 0, skipped: 0, failed: 0 });

  const secondPlan = planVillageImport(seeds, [
    {
      id: 101,
      name: seeds[0]!.form.name,
      address: seeds[0]!.form.address,
      data_provenance: JSON.stringify({ identityKey: seeds[0]!.identityKey }),
    },
  ]);
  assert.deepEqual(secondPlan.counts, { added: 2, updated: 0, skipped: 1, failed: 0 });
});

test('腾讯位置服务地理编码与周边POI在无Key时安全拒绝，在正常响应时解析GCJ-02与POI统计', async () => {
  await assert.rejects(
    () => geocodeAddressWithTencent('浙江省湖州市安吉县天荒坪镇余村', ''),
    /TENCENT_MAP_KEY/,
  );

  const mockGeoFetch = (async () =>
    new Response(
      JSON.stringify({
        status: 0,
        message: 'Success',
        result: {
          title: '余村',
          location: { lng: 119.662345, lat: 30.583211 },
          address_components: {
            province: '浙江省',
            city: '湖州市',
            district: '安吉县',
            street: '天荒坪镇',
          },
          reliability: 8,
          level: 10,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as typeof fetch;

  const geo = await geocodeAddressWithTencent(
    '浙江省湖州市安吉县天荒坪镇余村',
    'test-tencent-key',
    mockGeoFetch,
  );
  assert.equal(geo.provider, 'tencent');
  assert.equal(geo.coordinateSystem, 'gcj02');
  assert.equal(geo.longitude, 119.662345);
  assert.equal(geo.latitude, 30.583211);
  assert.ok(geo.level.includes('8/10'));

  const mockPoiFetch = (async () =>
    new Response(
      JSON.stringify({
        status: 0,
        count: 3,
        data: [
          {
            id: 'T001',
            title: '测试公交站',
            category: '基础设施:交通设施:公交车站',
            address: '村口大道',
            _distance: 420.4,
            location: { lng: 119.661, lat: 30.582 },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as typeof fetch;

  const pois = await fetchNearbyPoisWithTencent(
    geo.longitude,
    geo.latitude,
    5000,
    'test-tencent-key',
    mockPoiFetch,
  );
  assert.equal(pois.provider, 'tencent');
  assert.equal(pois.counts.transport, 3);
  assert.ok(pois.candidates.length >= 4);
  assert.ok(pois.transportReferenceNote.includes('3 处'));
});

test('游客纠错反馈与管理员处理校验规则有效', () => {
  const created = createCorrectionSchema.parse({
    fieldPath: 'averageCost',
    description: '五一期间实地走访，人均消费已调整为约180元',
    suggestedValue: '180元/人',
  });
  assert.equal(created.fieldPath, 'averageCost');
  assert.throws(() =>
    createCorrectionSchema.parse({
      fieldPath: 'averageCost',
      description: '太短',
    }),
  );

  const handled = handleCorrectionSchema.parse({
    status: 'resolved',
    resolutionNote: '已联系村委核实并更新价格字段',
  });
  assert.equal(handled.status, 'resolved');
});
