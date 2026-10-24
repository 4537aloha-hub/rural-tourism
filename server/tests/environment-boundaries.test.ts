import assert from 'node:assert/strict';
import test from 'node:test';
import type { RowDataPacket } from 'mysql2/promise';
import {
  ENVIRONMENT_LEVELS,
  environmentLevelExplanation,
} from '../src/config/environmentLevels.js';
import {
  calculateEnvironmentScores,
  environmentLevel,
} from '../src/algorithms/environmentScore.js';
import { mapEnvironmentRow } from '../src/repositories/evaluation.js';
import { SCORE_RULE_VERSION, RAW_RULE_VERSION } from '../src/config/evaluation.js';

test('等级共享常量与既有判定在0/100、每一分界及紧邻小数完全一致', () => {
  for (let index = 0; index <= 100000; index++) {
    const score = index / 1000;
    const band = ENVIRONMENT_LEVELS.find(
      (candidate) =>
        score >= candidate.minimum &&
        (candidate.maximumInclusive ? score <= candidate.maximum : score < candidate.maximum),
    );
    assert.ok(band);
    assert.equal(environmentLevel(score), band.label);
  }
  for (const [value, label] of [
    [0, '差'],
    [59.9999999999, '差'],
    [60, '较差'],
    [69.9999999999, '较差'],
    [70, '一般'],
    [79.9999999999, '一般'],
    [80, '良好'],
    [89.9999999999, '良好'],
    [90, '优秀'],
    [100, '优秀'],
  ] as const)
    assert.equal(environmentLevel(value), label);
});

test('未舍入总分决定等级，不以显示90分改变良好；合法全0和全100保持原算法', () => {
  const scores = { air: 90, water: 90, soil: 90, ecology: 90, garbage: 90, agriculture: 89.999 };
  const result = calculateEnvironmentScores(scores);
  assert.equal(result.totalScore, 90);
  assert.equal(result.details.unroundedTotal, 89.99985);
  assert.equal(result.level, '良好');
  for (const value of [0, 100]) {
    const calculated = calculateEnvironmentScores({
      air: value,
      water: value,
      soil: value,
      ecology: value,
      garbage: value,
      agriculture: value,
    });
    assert.equal(calculated.totalScore, value);
    assert.equal(calculated.level, value === 0 ? '差' : '优秀');
  }
  const missing = calculateEnvironmentScores({ ...scores, air: null });
  assert.equal(missing.totalScore, null);
  assert.equal(missing.level, null);
});

test('当前已知版本返回等级区间说明，未知历史不套现行规则，原返回等级保留', () => {
  for (const version of [SCORE_RULE_VERSION, RAW_RULE_VERSION, 'eco-demo-v1']) {
    const notice = environmentLevelExplanation(version)!;
    assert.match(notice, /优秀：\[90, 100\]/);
    assert.match(notice, /良好：\[80, 90\)/);
    assert.match(notice, /差：\[0, 60\)/);
    assert.match(notice, /未舍入总分/);
  }
  assert.equal(environmentLevelExplanation('unknown-history-v0'), undefined);
  const row = {
    id: 1,
    rule_version: SCORE_RULE_VERSION,
    total_score: 89.99985,
    level: '良好',
    status: 'complete',
    updated_at: '2026-01-01',
    source_type: 'manual',
  } as unknown as RowDataPacket;
  assert.equal(mapEnvironmentRow(row).level, '良好');
  assert.ok(mapEnvironmentRow(row).levelExplanation);
  assert.equal(
    mapEnvironmentRow({ ...row, rule_version: 'unknown-history-v0' } as RowDataPacket)
      .levelExplanation,
    undefined,
  );
});
