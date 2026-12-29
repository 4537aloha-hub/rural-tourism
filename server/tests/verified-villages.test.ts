import assert from 'node:assert/strict';
import test from 'node:test';
import { verifiedVillageSeeds } from '../src/data/verifiedVillages.js';
import { planVillageImport } from '../src/services/villageImportPlan.js';
import { provenanceSchema } from '../src/validators/provenance.js';

const expected = [
  ['余村', '浙江省湖州市安吉县天荒坪镇余村'],
  ['荻港村', '浙江省湖州市南浔区和孚镇荻港村'],
  ['深澳村', '浙江省杭州市桐庐县江南镇深澳村'],
  ['诸葛村', '浙江省金华市兰溪市诸葛镇诸葛村'],
  ['大竹园村', '浙江省湖州市安吉县灵峰街道大竹园村'],
  ['杨家堂村', '浙江省丽水市松阳县三都乡杨家堂村'],
] as const;

test('六个优先乡村与阶段2A核实的名称、完整行政归属一致', () => {
  assert.deepEqual(
    verifiedVillageSeeds.map(({ form }) => [form.name, form.address]),
    expected,
  );
  assert.equal(new Set(verifiedVillageSeeds.map((seed) => seed.identityKey)).size, 6);
});

test('导入资料通过来源结构校验，字段级状态分别记录已核实与未核实', () => {
  for (const seed of verifiedVillageSeeds) {
    assert.ok(provenanceSchema.safeParse(seed.provenance).success, seed.identityKey);
    assert.equal(seed.provenance.kind, 'real');
    assert.equal(seed.provenance.verifiedOn, null);
    assert.equal(seed.provenance.fieldEvidence?.find((field) => field.fieldPath === 'name')?.verificationStatus, 'verified');
    assert.equal(seed.provenance.fieldEvidence?.find((field) => field.fieldPath === 'address')?.verificationStatus, 'verified');
    for (const path of ['coordinates', 'averageCost', 'cover', 'gallery', 'season', 'openingHours', 'tourismScore', 'transportScore', 'accommodationScore'])
      assert.equal(seed.provenance.fieldEvidence?.find((field) => field.fieldPath === path)?.verificationStatus, 'unverified', `${seed.identityKey}:${path}`);
    assert.equal(seed.form.longitude, null);
    assert.equal(seed.form.latitude, null);
    assert.equal(seed.form.averageCost, null);
    assert.equal(seed.form.cover, '');
    assert.deepEqual(seed.form.gallery, []);
    assert.equal(seed.form.season, '');
    assert.equal(seed.form.openingHours, '');
    assert.equal(seed.form.status, 'disabled');
  }
});

test('导入计划可重复执行且仅跳过已有资料，不覆盖更可靠人工记录', () => {
  const first = planVillageImport(verifiedVillageSeeds, []);
  assert.deepEqual(first.counts, { added: 6, updated: 0, skipped: 0, failed: 0 });

  const existing = verifiedVillageSeeds.slice(0, 1).map((seed) => ({
    id: 41,
    name: seed.form.name,
    address: seed.form.address,
    data_provenance: JSON.stringify({ identityKey: seed.identityKey }),
  }));
  const rerun = planVillageImport(verifiedVillageSeeds, existing);
  assert.deepEqual(rerun.counts, { added: 5, updated: 0, skipped: 1, failed: 0 });
  assert.equal(rerun.items[0]?.action, 'skip');
  assert.equal(rerun.items[0]?.existingId, 41);
});

test('导入计划在多重匹配时失败关闭，不选取或覆盖任意记录', () => {
  const seed = verifiedVillageSeeds[0]!;
  const duplicates = [1, 2].map((id) => ({
    id,
    name: seed.form.name,
    address: seed.form.address,
  }));
  const result = planVillageImport([seed], duplicates);
  assert.deepEqual(result.counts, { added: 0, updated: 0, skipped: 0, failed: 1 });
  assert.equal(result.items[0]?.action, 'fail');

  const sameName = planVillageImport([seed], [
    { id: 3, name: seed.form.name, address: '浙江省其他地区同名村' },
  ]);
  assert.deepEqual(sameName.counts, { added: 0, updated: 0, skipped: 0, failed: 1 });
});
