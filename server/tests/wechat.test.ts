import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { WechatLoginProvider } from '../src/services/wechat.js';
import { AuthService } from '../src/services/auth.js';
import type { TourismRepository, UserRecord } from '../src/repositories/tourism.js';
import { loginSchema } from '../src/validators/tourism.js';
import { parseEnv } from '../src/config/env.js';
import { HttpError } from '../src/utils/errors.js';

const provider = (payload: unknown, status = 200) =>
  new WechatLoginProvider(
    'wx0123456789abcdef',
    'a'.repeat(32),
    async () => new Response(JSON.stringify(payload), { status }),
  );

test('WeChat exchange uses fixed HTTPS endpoint, timeout, no redirects and returns only OpenID', async () => {
  const upstream = new WechatLoginProvider(
    'wx0123456789abcdef',
    'a'.repeat(32),
    async (input, options) => {
      const url = new URL(String(input));
      assert.equal(url.origin, 'https://api.weixin.qq.com');
      assert.equal(url.pathname, '/sns/jscode2session');
      assert.equal(url.searchParams.get('js_code'), 'one-time-code');
      assert.equal(url.searchParams.get('grant_type'), 'authorization_code');
      assert.equal(options?.redirect, 'error');
      assert.ok(options?.signal instanceof AbortSignal);
      return new Response(
        JSON.stringify({
          openid: 'OpenId_CaseSensitive',
          session_key: 'private',
          unionid: 'private',
        }),
      );
    },
  );
  assert.equal(await upstream.exchange('one-time-code'), 'OpenId_CaseSensitive');
});
test('WeChat invalid/reused codes are rejected, upstream errors and malformed identity are sanitized', async () => {
  for (const errcode of [40029, 40163])
    await assert.rejects(
      () => provider({ errcode, errmsg: 'private upstream message' }).exchange('code'),
      (e: unknown) => e instanceof HttpError && e.status === 401 && !e.message.includes('private'),
    );
  for (const payload of [
    { errcode: -1 },
    { errcode: 45011 },
    {},
    { openid: '', session_key: 'private' },
    { openid: 'id' },
  ])
    await assert.rejects(
      () => provider(payload).exchange('code'),
      (e: unknown) => e instanceof HttpError && e.status === 503,
    );
  await assert.rejects(() => provider({}, 502).exchange('code'), /暂时不可用/);
  const network = new WechatLoginProvider('wx0123456789abcdef', 'a'.repeat(32), async () => {
    throw new Error('private URL with secret');
  });
  await assert.rejects(
    () => network.exchange('code'),
    (e: unknown) => e instanceof HttpError && e.status === 503 && !e.message.includes('private'),
  );
});
test('WeChat login accepts only mode/code and rejects client identity, role, invalid or missing code', () => {
  assert.ok(loginSchema.safeParse({ mode: 'wechat', code: 'valid-code_123' }).success);
  for (const body of [
    { mode: 'wechat', code: '' },
    { mode: 'wechat', code: 'a'.repeat(257) },
    { mode: 'wechat', code: 'a b' },
    { mode: 'wechat' },
    { mode: 'wechat', code: 'valid', openid: 'forged' },
    { mode: 'wechat', code: 'valid', role: 'system_admin' },
    { mode: 'wechat', code: 'valid', userId: 1 },
  ])
    assert.equal(loginSchema.safeParse(body).success, false);
});
test('WeChat auth issues local JWT without identity secrets; disabled user and disabled provider are rejected', async () => {
  let user = {
    id: 41,
    nickname: '微信游客',
    avatar: '',
    role: 'tourist',
    authMode: 'wechat',
    status: 'active',
  } as UserRecord;
  const repository = {
    wechatUser: async (openid: string) => {
      assert.equal(openid, 'trusted-id');
      return user;
    },
    user: async () => user,
  } as unknown as TourismRepository;
  const secret = 'local-signing-secret-'.repeat(3);
  const auth = new AuthService(repository, secret, false, { exchange: async () => 'trusted-id' });
  const login = await auth.wechat('code');
  assert.deepEqual(Object.keys(login.user).sort(), [
    'authMode',
    'avatar',
    'id',
    'nickname',
    'role',
  ]);
  assert.equal(login.user.authMode, 'wechat');
  assert.equal((jwt.decode(login.token) as jwt.JwtPayload).sub, '41');
  assert.equal((await auth.authenticate(`Bearer ${login.token}`)).role, 'tourist');
  user = { ...user, status: 'disabled' };
  await assert.rejects(() => auth.wechat('new-code'), /不可用/);
  await assert.rejects(() => auth.authenticate(`Bearer ${login.token}`), /失效/);
  await assert.rejects(() => new AuthService(repository, secret, false).wechat('code'), /未启用/);
});
test('Production env requires database, WeChat, non-placeholder signing secret and explicit HTTPS origins', () => {
  const input = {
    NODE_ENV: 'production',
    DB_ENABLED: 'true',
    DB_USER: 'runtime',
    DB_PASSWORD: 'private-test',
    JWT_SECRET: '0123456789abcdefghijklmnopqrstuvwxyz-ABCDEFGHIJK',
    WECHAT_AUTH_ENABLED: 'true',
    WECHAT_APP_ID: 'wx0123456789abcdef',
    WECHAT_APP_SECRET: 'a'.repeat(32),
    CORS_ORIGINS: 'https://admin.example.org',
    TRUST_PROXY_LOOPBACK: 'true',
  };
  assert.equal(parseEnv(input).mode, 'production');
  for (const override of [
    { DB_ENABLED: 'false' },
    { WECHAT_AUTH_ENABLED: 'false' },
    { DEMO_AUTH_ENABLED: 'true' },
    { WECHAT_APP_ID: '' },
    { WECHAT_APP_SECRET: 'short' },
    { DB_PASSWORD: '' },
    { JWT_SECRET: 'x'.repeat(64) },
    { JWT_SECRET: 'change-me-placeholder'.repeat(3) },
    { CORS_ORIGINS: '*' },
    { CORS_ORIGINS: 'http://admin.example.org' },
    { CORS_ORIGINS: 'https://admin.example.org/path' },
    { CORS_ORIGINS: 'https://localhost' },
    { HOST: '0.0.0.0' },
  ])
    assert.throws(() => parseEnv({ ...input, ...override }), /Invalid environment configuration/);
  const { CORS_ORIGINS: omitted, ...withoutOrigin } = input;
  assert.ok(omitted);
  assert.throws(() => parseEnv(withoutOrigin), /CORS_ORIGINS/);
});
