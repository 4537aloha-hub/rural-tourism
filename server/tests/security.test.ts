import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { AuthService } from '../src/services/auth.js';
import {
  preferencesSchema,
  demoLoginSchema,
  resourceUpdateSchema,
} from '../src/validators/tourism.js';
import { defaultPreferences } from '../src/types/tourism.js';
import { parseEnv } from '../src/config/env.js';
import type { TourismRepository, UserRecord } from '../src/repositories/tourism.js';
import { createApp } from '../src/app.js';
import request from 'supertest';

test('production refuses demo auth and database mode requires a strong signing secret', () => {
  assert.throws(
    () => parseEnv({ NODE_ENV: 'production', DEMO_AUTH_ENABLED: 'true' }),
    /DEMO_AUTH_ENABLED/,
  );
  assert.throws(
    () => parseEnv({ DB_ENABLED: 'true', DB_USER: 'test', JWT_SECRET: 'short' }),
    /JWT_SECRET/,
  );
});
test('personal writes reject spoofed ownership, invalid modes, missing origin and invalid weights', () => {
  const good = defaultPreferences();
  assert.equal(preferencesSchema.safeParse({ ...good, userId: 2 }).success, false);
  assert.equal(preferencesSchema.safeParse({ ...good, tagIds: [0] }).success, false);
  assert.equal(
    preferencesSchema.safeParse({ ...good, budgetMin: 500, budgetMax: 1 }).success,
    false,
  );
  assert.equal(preferencesSchema.safeParse({ ...good, distanceLimitKm: 20 }).success, false);
  assert.equal(
    preferencesSchema.safeParse({
      ...good,
      weightMode: 'custom',
      focusWeights: { tourism: 0, environment: 0, transport: 0, accommodation: 0, price: 0 },
    }).success,
    false,
  );
  assert.equal(
    demoLoginSchema.safeParse({ mode: 'demo', demoKey: 'visitor-a', role: 'system_admin' }).success,
    false,
  );
  assert.equal(
    resourceUpdateSchema.safeParse({ name: 'x', description: 'x', price: 1, villageId: 1 }).success,
    false,
  );
});
test('JWT validates algorithm, audience and expiry; current database role and disabled status win', async () => {
  const secret = 'test-only-secret-'.repeat(4);
  let user = {
    id: 1,
    nickname: 'test',
    avatar: '',
    role: 'tourist',
    authMode: 'demo',
    status: 'active',
  } as UserRecord;
  const repository = { user: async () => user } as unknown as TourismRepository;
  const auth = new AuthService(repository, secret, true);
  const sign = (options: jwt.SignOptions = {}) =>
    jwt.sign({}, secret, {
      algorithm: 'HS256',
      subject: '1',
      issuer: 'rural-tourism-api',
      audience: 'rural-tourism-client',
      expiresIn: '1h',
      ...options,
    });
  assert.equal((await auth.authenticate(`Bearer ${sign()}`)).role, 'tourist');
  user = { ...user, role: 'village_admin' };
  assert.equal((await auth.authenticate(`Bearer ${sign()}`)).role, 'village_admin');
  await assert.rejects(() => auth.authenticate(`Bearer ${sign({ algorithm: 'HS384' })}`));
  await assert.rejects(() => auth.authenticate(`Bearer ${sign({ expiresIn: -1 })}`));
  await assert.rejects(() => auth.authenticate(`Bearer ${sign({ audience: 'other' })}`));
  user = { ...user, status: 'disabled' };
  await assert.rejects(() => auth.authenticate(`Bearer ${sign()}`));
  user = { ...user, status: 'active' };
  await assert.rejects(() =>
    new AuthService(repository, secret, false).authenticate(`Bearer ${sign()}`),
  );
});
test('readiness is explicit when no database is configured', async () => {
  const response = await request(createApp({ logger: { info() {}, error() {} } }))
    .get('/api/ready')
    .expect(503);
  assert.equal(response.body.code, 50300);
});
