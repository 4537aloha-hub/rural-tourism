import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const user = (id: number) => ({
  id,
  nickname: `admin-${id}`,
  avatar: '',
  role: 'system_admin',
  authMode: 'password',
});
const response = (status: number, data: unknown = null) =>
  new Response(JSON.stringify({ code: status === 200 ? 0 : status * 100, message: 'test', data }), {
    status,
  });
const changed = (error: unknown) => error instanceof Error && error.name === 'SessionChangedError';

async function fixture(run: (f: ReturnType<typeof setup>) => Promise<void>) {
  const previous = new Map(
    ['sessionStorage', 'window', 'fetch'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  const storage = new Map<string, string>();
  const events: string[] = [];
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      dispatchEvent: (event: Event) => {
        events.push(event.type);
        return true;
      },
    },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: () => {
      throw new Error('test fetch not supplied');
    },
  });
  try {
    await run(setup(events));
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}
function setup(events: string[]) {
  const require = createRequire(import.meta.url);
  // 只替换Vite编译期环境值；执行实际client/store逻辑，依赖使用真实Pinia/Vue。
  function load(path: string, overrides: Record<string, unknown> = {}) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8').replace(
      'import.meta.env.VITE_API_BASE_URL',
      'undefined',
    );
    const code = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', code)(
      (name: string) => overrides[name] ?? require(name),
      module,
      module.exports,
    );
    return module.exports;
  }
  const client = load('../src/api/client.ts') as typeof import('../src/api/client');
  const pinia = require('pinia') as typeof import('pinia');
  pinia.setActivePinia(pinia.createPinia());
  const { useSessionStore } = load('../src/stores/session.ts', {
    '../api/client': client,
  }) as typeof import('../src/stores/session');
  const session = useSessionStore();
  client.tokenStorage.set('a');
  session.user = user(1) as typeof session.user;
  return { client, session, events, load };
}

test('10A old 401 cannot clear a newly installed account token or emit expiry', () =>
  fixture(async ({ client, events }) => {
    const delayed = deferred<Response>();
    globalThis.fetch = () => delayed.promise;
    const request = client.api('/user/profile');
    const rejected = assert.rejects(request, changed);
    client.tokenStorage.set('b');
    delayed.resolve(response(401));
    await rejected;
    assert.equal(client.tokenStorage.get(), 'b');
    assert.deepEqual(events, []);
  }));

test('10A identity is rechecked after delayed JSON parsing, including reuse of the same token', () =>
  fixture(async ({ client, events }) => {
    const body = deferred<unknown>();
    globalThis.fetch = async () =>
      ({ ok: false, status: 401, json: () => body.promise }) as Response;
    const request = client.api('/favorites');
    const rejected = assert.rejects(request, changed);
    await Promise.resolve();
    client.tokenStorage.clear();
    client.tokenStorage.set('a');
    body.resolve({ code: 40100, message: 'expired', data: null });
    await rejected;
    assert.equal(client.tokenStorage.get(), 'a');
    assert.deepEqual(events, []);
  }));

test('10A pending profile cannot overwrite another account after logout/login', () =>
  fixture(async ({ client, session }) => {
    const delayed = deferred<Response>();
    globalThis.fetch = () => delayed.promise;
    const pending = session.validate();
    const rejected = assert.rejects(pending, changed);
    session.logout();
    client.tokenStorage.set('b');
    session.user = user(2) as typeof session.user;
    delayed.resolve(response(200, user(1)));
    await rejected;
    assert.equal(session.user?.id, 2);
    assert.equal(client.tokenStorage.get(), 'b');
  }));

test('10A stale login completion cannot overwrite the latest successful login', () =>
  fixture(async ({ client, session }) => {
    const first = deferred<Response>(),
      second = deferred<Response>();
    let count = 0;
    globalThis.fetch = () => (++count === 1 ? first.promise : second.promise);
    const a = session.login('first', 'test');
    const rejected = assert.rejects(a, changed);
    const b = session.login('second', 'test');
    second.resolve(response(200, { token: 'b', user: user(2) }));
    await b;
    first.resolve(response(200, { token: 'a', user: user(1) }));
    await rejected;
    assert.equal(client.tokenStorage.get(), 'b');
    assert.equal(session.user?.id, 2);
  }));

test('10A concurrent current 401 responses expire only once and a new login can recover', () =>
  fixture(async ({ client, events, session }) => {
    const pending = [deferred<Response>(), deferred<Response>()];
    let count = 0;
    globalThis.fetch = () => pending[count++]!.promise;
    const a = assert.rejects(client.api('/user/profile'));
    const b = assert.rejects(client.api('/favorites'));
    pending[0]!.resolve(response(401));
    pending[1]!.resolve(response(401));
    await Promise.all([a, b]);
    assert.equal(client.tokenStorage.get(), null);
    assert.deepEqual(events, ['admin-session-expired']);
    globalThis.fetch = async () => response(200, { token: 'b', user: user(2) });
    await session.login('second', 'test');
    assert.equal(session.user?.id, 2);
  }));

test('10A current validate 401/403 clears local identity, unrelated failures preserve it', () =>
  fixture(async ({ client, session }) => {
    for (const status of [500, 401, 403]) {
      client.tokenStorage.set('a');
      session.user = user(1) as typeof session.user;
      globalThis.fetch = async () => response(status);
      await assert.rejects(session.validate());
      assert.equal(client.tokenStorage.get(), status === 500 ? 'a' : null);
      assert.equal(session.user?.id ?? null, status === 500 ? 1 : null);
    }
  }));

test('10A delayed network failure from a departed identity is cancellation, current failure is retryable', () =>
  fixture(async ({ client }) => {
    const delayed = deferred<Response>();
    globalThis.fetch = () => delayed.promise;
    const old = client.api('/user/profile');
    const rejected = assert.rejects(old, changed);
    client.tokenStorage.set('b');
    delayed.reject(new Error('offline'));
    await rejected;
    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    await assert.rejects(
      client.api('/user/profile'),
      (error: unknown) => error instanceof client.ApiError && error.status === 0,
    );
    globalThis.fetch = async () => response(200, { id: 2 });
    assert.deepEqual(await client.api('/user/profile'), { id: 2 });
  }));

test('10A old route validation is cancelled rather than redirecting the new account to login', () =>
  fixture(async ({ client, session, load }) => {
    let guard!: (to: { path: string; meta: Record<string, unknown> }) => Promise<unknown>;
    load('../src/router/index.ts', {
      '../layouts/AdminLayout.vue': {},
      '../stores/session': { useSessionStore: () => session },
      '../api/client': client,
      'vue-router': {
        createWebHistory: () => ({}),
        createRouter: () => ({
          beforeEach: (value: typeof guard) => {
            guard = value;
          },
        }),
      },
    });
    const delayed = deferred<Response>();
    globalThis.fetch = () => delayed.promise;
    const pending = guard({ path: '/overview', meta: {} });
    session.logout();
    client.tokenStorage.set('b');
    session.user = user(2) as typeof session.user;
    delayed.resolve(response(401));
    assert.equal(await pending, false);
    assert.equal(client.tokenStorage.get(), 'b');
  }));
