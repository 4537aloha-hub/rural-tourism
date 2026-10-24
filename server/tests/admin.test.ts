import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adminListSchema,
  villageFormSchema,
  resourceFormSchema,
  administratorFormSchema,
} from '../src/validators/admin.js';
const village = () => ({
  name: '测试乡村',
  subtitle: '',
  address: '测试地址',
  introduction: '',
  cover: '/static/images/hero-village.jpg',
  gallery: [],
  longitude: 120.1234567,
  latitude: 30,
  averageCost: 120.01,
  season: '',
  openingHours: '',
  tagIds: [1, 1, 2],
  status: 'active',
});
test('management forms validate coordinates, money precision, images and existing tag IDs shape', () => {
  assert.deepEqual(villageFormSchema.parse(village()).tagIds, [1, 2]);
  for (const input of [
    { longitude: 120.12345678 },
    { latitude: 91 },
    { longitude: 181 },
    { averageCost: 1.001 },
    { cover: 'javascript:alert(1)' },
    { cover: 'https://' },
    { cover: 'https://user:secret@example.com/image.jpg' },
    { cover: '/static/../secret' },
    { gallery: Array(13).fill('') },
    { tagIds: [0] },
  ])
    assert.equal(villageFormSchema.safeParse({ ...village(), ...input }).success, false);
});
test('management strict schemas reject forged actor, role, scores and resource parent fields', () => {
  for (const input of [{ actorId: 1 }, { role: 'system_admin' }, { tourismScore: 100 }, { id: 1 }])
    assert.equal(villageFormSchema.safeParse({ ...village(), ...input }).success, false);
  const resource = { name: '资源', description: '', price: 0, unit: '元 / 人', status: 'active' };
  assert.equal(resourceFormSchema.safeParse(resource).success, true);
  assert.equal(resourceFormSchema.safeParse({ ...resource, villageId: 3 }).success, false);
  assert.equal(resourceFormSchema.safeParse({ ...resource, price: -1 }).success, false);
  assert.equal(resourceFormSchema.safeParse({ ...resource, unit: '' }).success, false);
});
test('new administrator passwords respect bcrypt byte limit and never accept tourist or status injection', () => {
  const input = {
    username: 'test_admin',
    nickname: '测试管理员',
    role: 'village_admin',
    password: 'a'.repeat(12),
  };
  assert.equal(administratorFormSchema.safeParse(input).success, true);
  for (const fields of [
    { password: 'short' },
    { password: '汉'.repeat(25) },
    { role: 'tourist' },
    { status: 'active' },
    { username: 'bad username' },
  ])
    assert.equal(administratorFormSchema.safeParse({ ...input, ...fields }).success, false);
});
test('management pagination is bounded and rejects scope injection and arbitrary filters', () => {
  assert.equal(adminListSchema.parse({}).pageSize, 20);
  for (const input of [
    { pageSize: 101 },
    { page: 0 },
    { status: 'deleted' },
    { actorId: 1 },
    { userId: 1 },
    { tagId: 1 },
  ])
    assert.equal(adminListSchema.safeParse(input).success, false);
});
