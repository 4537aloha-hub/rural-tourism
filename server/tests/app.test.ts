import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';

const app = createApp({
  corsOrigins: ['http://127.0.0.1:5173'],
  logger: { info() {}, error() {} },
});

test('health reports API availability without claiming database connectivity', async () => {
  const response = await request(app).get('/api/health').expect(200);
  assert.deepEqual(response.body, {
    code: 0,
    message: 'success',
    data: { status: 'ok', service: 'rural-tourism-api', database: 'not-configured' },
  });
  assert.equal(response.headers['x-powered-by'], undefined);
});

test('unknown endpoint uses the common JSON error envelope', async () => {
  const response = await request(app).get('/api/villages').expect(404);
  assert.deepEqual(response.body, { code: 40400, message: 'Not found', data: null });
});

test('malformed JSON does not leak parser errors or return HTML', async () => {
  const response = await request(app)
    .post('/api/not-implemented')
    .set('Content-Type', 'application/json')
    .send('{')
    .expect(400);
  assert.deepEqual(response.body, { code: 40000, message: 'Invalid JSON body', data: null });
});

test('oversized payload is rejected using the common response format', async () => {
  const response = await request(app)
    .post('/api/not-implemented')
    .send({ value: 'x'.repeat(110_000) })
    .expect(413);
  assert.equal(response.body.code, 41300);
});

test('CORS allows configured origins and withholds permission from other origins', async () => {
  const allowed = await request(app)
    .get('/api/health')
    .set('Origin', 'http://127.0.0.1:5173')
    .expect(200);
  assert.equal(allowed.headers['access-control-allow-origin'], 'http://127.0.0.1:5173');
  const denied = await request(app)
    .get('/api/health')
    .set('Origin', 'https://untrusted.example')
    .expect(200);
  assert.equal(denied.headers['access-control-allow-origin'], undefined);
});

test('invalid ports fail before the server starts without exposing configuration values', () => {
  for (const port of ['0', '65536', 'not-a-port']) {
    assert.throws(() => parseEnv({ PORT: port }), /Invalid environment configuration: PORT/);
  }
  assert.equal(parseEnv({}).port, 3000);
  assert.equal(parseEnv({}).demoDataEnabled, false);
  assert.throws(
    () => parseEnv({ NODE_ENV: 'production', DEMO_DATA_ENABLED: 'true' }),
    /DEMO_DATA_ENABLED/,
  );
  assert.throws(
    () => parseEnv({ HOST: '0.0.0.0', DEMO_DATA_ENABLED: 'true' }),
    /DEMO_DATA_ENABLED/,
  );
});
