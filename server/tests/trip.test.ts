import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { calculateTrip } from '../src/algorithms/trip.js';
import { defaultPreferences, type Village, type Recommendation } from '../src/types/tourism.js';
import { activitySchema, tripInputSchema, reviewSchema } from '../src/validators/travel.js';
const template = (
  JSON.parse(readFileSync(new URL('../sql/demo-data.json', import.meta.url), 'utf8')) as {
    villages: Village[];
  }
).villages[0]!;
const village = (id: number, cost: number): Village => ({
  ...structuredClone(template),
  id,
  averageCost: cost,
});
const recommendations = (ids: number[]) =>
  ids.map((id, i) => ({ villageId: id, totalScore: 100 - i }) as Recommendation);
const input = () => ({
  startDate: new Date().toISOString().slice(0, 10),
  days: 2,
  peopleCount: 1,
  totalBudget: 100,
  preferences: defaultPreferences(),
});
test('未知费用不能作为免费乡村进入行程估算', () => {
  const result = calculateTrip(
    [{ ...village(1, 10), averageCost: null }, village(2, 10)],
    recommendations([1, 2]),
    [],
    input(),
  );
  assert.equal(result.availableCount, 1);
  assert.equal(result.plan, null);
});
test('trip reserves future-day costs instead of exhausting budget on highest-ranked village', () => {
  const result = calculateTrip(
    [village(1, 90), village(2, 50), village(3, 50)],
    recommendations([1, 2, 3]),
    [],
    input(),
  );
  assert.deepEqual(
    result.plan!.days.map((d) => d.village.id),
    [2, 3],
  );
  assert.equal(result.plan!.estimatedCost, 100);
  assert.equal(result.plan!.remainingBudget, 0);
});
test('trip costs use integer cents, include every person, and zero-cost villages stay legal', () => {
  const result = calculateTrip([village(1, 0.1), village(2, 0.2)], recommendations([1, 2]), [], {
    ...input(),
    peopleCount: 3,
    totalBudget: 0.9,
  });
  assert.equal(result.plan!.estimatedCost, 0.9);
  assert.equal(result.plan!.remainingBudget, 0);
  const free = calculateTrip([village(1, 0)], recommendations([1]), [], {
    ...input(),
    days: 1,
    totalBudget: 1,
  });
  assert.equal(free.plan!.estimatedCost, 0);
});
test('trip reports insufficient distinct candidates and insufficient budget', () => {
  const villages = [village(1, 50), village(2, 60)];
  assert.equal(
    calculateTrip(villages, recommendations([1, 2]), [], { ...input(), days: 3 }).plan,
    null,
  );
  const poor = calculateTrip(villages, recommendations([1, 2]), [], input());
  assert.equal(poor.plan, null);
  assert.equal(poor.minimumEstimatedCost, 110);
  assert.match(poor.reasons[0]!, /超过总预算/);
});
test('trip stable ranking, consecutive dates, date-matching activities and snapshot ownership', () => {
  const v = village(1, 10),
    second = village(2, 10),
    date = input().startDate,
    activity = {
      id: 1,
      villageId: 1,
      title: '按日期安排的演示活动',
      description: 'test',
      startDate: date,
      endDate: date,
      price: 0,
      unit: '人',
      sourceType: 'demo' as const,
      status: 'active' as const,
    };
  const result = calculateTrip([v, second], recommendations([1, 2]), [activity], input());
  assert.equal(
    result.plan!.days[0]!.schedule.find((s) => s.time === '14:00')!.title,
    activity.title,
  );
  assert.equal(Date.parse(result.plan!.days[1]!.date) - Date.parse(date), 86400000);
  assert.equal(new Set(result.plan!.days.map((d) => d.village.id)).size, 2);
  v.name = 'changed';
  assert.notEqual(result.plan!.days[0]!.village.name, 'changed');
});
test('invalid travel inputs and forged client plans are rejected', () => {
  for (const value of [
    { days: 0 },
    { days: 8 },
    { peopleCount: 0 },
    { peopleCount: 21 },
    { totalBudget: 0 },
    { totalBudget: 1.001 },
    { startDate: '2026-02-30' },
    { startDate: '2000-01-01' },
    { plan: { estimatedCost: 0 } },
    { userId: 2 },
  ])
    assert.equal(tripInputSchema.safeParse({ ...input(), ...value }).success, false);
  assert.equal(
    reviewSchema.safeParse({ rating: 5, content: '评价内容完整', userId: 2 }).success,
    false,
  );
  assert.equal(reviewSchema.safeParse({ rating: 6, content: '评价内容完整' }).success, false);
  assert.equal(
    activitySchema.safeParse({
      title: '体验',
      description: '',
      startDate: '2026-11-02',
      endDate: '2026-11-01',
      price: 10,
      unit: '人',
      sourceType: 'manual',
      status: 'active',
    }).success,
    false,
  );
});
test('duplicate or invalid recommendation candidates cannot create duplicate stops', () => {
  const result = calculateTrip([village(1, 10), village(2, 10)], recommendations([1, 1, 2]), [], {
    ...input(),
    days: 3,
  });
  assert.equal(result.availableCount, 2);
  assert.equal(result.plan, null);
});
