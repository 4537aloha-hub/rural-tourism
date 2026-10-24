import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createPinia, setActivePinia } from 'pinia';
import ts from 'typescript';
import { defaultPreferences } from '../config/tourism';
import { ApiError } from '../utils/request';
import { getToken, setToken } from '../utils/identity';

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}
const profile = (id = 1) => ({
	id,
	nickname: `测试${id}`,
	avatar: '',
	role: 'tourist' as const,
	authMode: 'demo' as const,
});

async function fixture(run: (context: ReturnType<typeof createSession>) => Promise<void>) {
	const runtime = globalThis as unknown as { uni: typeof uni | undefined };
	const old = runtime.uni,
		token = getToken();
	const memory = new Map<string, unknown>();
	runtime.uni = {
		setStorageSync: (key: string, value: unknown) => memory.set(key, value),
		getStorageSync: (key: string) => memory.get(key),
		removeStorageSync: (key: string) => memory.delete(key),
	} as unknown as typeof uni;
	setActivePinia(createPinia());
	setToken('a');
	try {
		await run(createSession());
	} finally {
		setToken(token);
		runtime.uni = old;
	}
}
function createSession() {
	let reads = 0;
	let favorites: number[] = [];
	const userApi = {
		profile: async () => {
			reads++;
			return profile(getToken() === 'b' ? 2 : 1);
		},
		preferences: async () => {
			reads++;
			return defaultPreferences();
		},
		favorites: async () => {
			reads++;
			return { items: [], villageIds: [...favorites] };
		},
		favorite: async (id: number, add: boolean) => {
			favorites = add ? [...favorites, id] : favorites.filter((value) => value !== id);
		},
		savePreferences: async (value: ReturnType<typeof defaultPreferences>) => value,
		login: async (_key: string) => {
			void _key;
			return { token: 'b', user: profile(2), expiresIn: 100 };
		},
	};
	const travelApi = {
		history: async () => {
			reads++;
			return { items: [], total: 0 };
		},
		visit: async (_id: number) => {
			void _id;
		},
	};
	const filename = fileURLToPath(new URL('../stores/session.ts', import.meta.url));
	const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
			esModuleInterop: true,
		},
	}).outputText;
	const localRequire = createRequire(filename),
		result = { exports: {} };
	const overrides: Record<string, unknown> = {
		'../api/runtime': { DATA_SOURCE: 'api' },
		'../api/user': { userApi },
		'../api/travel': { travelApi },
	};
	new Function('require', 'module', 'exports', code)(
		(name: string) => (name in overrides ? overrides[name] : localRequire(name)),
		result,
		result.exports,
	);
	const module = result.exports as typeof import('../stores/session');
	return {
		session: module.useSessionStore(),
		userApi,
		travelApi,
		reads: () => reads,
		ttl: module.SESSION_SYNC_TTL_MS,
	};
}

test('并发账号同步复用同一批4个GET；5秒内自动复用、过期重取、手动强刷', async () =>
	fixture(async ({ session, userApi, reads, ttl }) => {
		const original = Date.now;
		let now = 10000;
		Date.now = () => now;
		const waiting = deferred<ReturnType<typeof profile>>();
		userApi.profile = async () => waiting.promise;
		try {
			const a = session.refreshRemote(),
				b = session.refreshRemote();
			assert.equal(reads(), 3);
			waiting.resolve(profile());
			await Promise.all([a, b]);
			assert.equal(session.remoteSyncedAt, now);
			await session.refreshRemote(false);
			assert.equal(reads(), 3);
			now += ttl;
			await session.refreshRemote(false);
			assert.equal(reads(), 6);
			await session.refreshRemote(true);
			assert.equal(reads(), 9);
		} finally {
			Date.now = original;
		}
	}));

test('收藏成功立即更新并使同步快照失效；旧同步不得覆盖写入后的收藏', async () =>
	fixture(async ({ session, userApi }) => {
		session.user = profile();
		const waiting = deferred<{ items: never[]; villageIds: number[] }>();
		userApi.favorites = async () => waiting.promise;
		const refresh = session.refreshRemote();
		await session.toggleRemoteFavorite(11);
		assert.deepEqual(session.favoriteIds, [11]);
		assert.equal(session.remoteSyncedAt, 0);
		waiting.resolve({ items: [], villageIds: [] });
		await refresh;
		assert.deepEqual(session.favoriteIds, [11]);
		assert.equal(session.remoteLoading, false);
	}));

test('A退出后登录B，A延迟同步结果不得写入B，退出清空私有状态及快照', async () =>
	fixture(async ({ session, userApi }) => {
		const waiting = deferred<ReturnType<typeof profile>>();
		userApi.profile = async () => (getToken() === 'a' ? waiting.promise : profile(2));
		const a = session.refreshRemote();
		session.favoriteIds = [11];
		session.history = [{ villageId: 11, viewedAt: 'test' }];
		await session.login('visitor-b');
		assert.equal(session.user?.id, 2);
		assert.deepEqual(session.favoriteIds, []);
		waiting.resolve(profile(1));
		await a;
		assert.equal(session.user?.id, 2);
		assert.equal(getToken(), 'b');
		session.logout();
		assert.equal(session.user, null);
		assert.deepEqual(session.favoriteIds, []);
		assert.deepEqual(session.history, []);
		assert.equal(session.remoteSyncedAt, 0);
		assert.deepEqual(session.pendingFavorites, []);
	}));

test('旧Token已产生的401也不能清理新身份；当前身份401仍退出且不重复清理', async () =>
	fixture(async ({ session }) => {
		const old = new ApiError('旧身份失效', 401);
		setToken('b');
		session.user = profile(2);
		const revision = session.authRevision;
		session.handleRemoteError(old);
		assert.equal(getToken(), 'b');
		assert.equal(session.authRevision, revision);
		const current = new ApiError('当前身份失效', 401);
		session.handleRemoteError(current);
		assert.equal(getToken(), '');
		assert.equal(session.user, null);
		const after = session.authRevision;
		session.handleRemoteError(current);
		assert.equal(session.authRevision, after);
	}));

test('A收藏写入迟到不污染B或释放B的新操作锁', async () =>
	fixture(async ({ session, userApi }) => {
		session.user = profile();
		const a = deferred<void>(),
			b = deferred<void>();
		userApi.favorite = async () => (getToken() === 'a' ? a.promise : b.promise);
		const old = session.toggleRemoteFavorite(11);
		const rejected = assert.rejects(old, /账号已切换/);
		await session.login('visitor-b');
		const current = session.toggleRemoteFavorite(12);
		a.resolve();
		await rejected;
		assert.deepEqual(session.pendingFavorites, [12]);
		assert.deepEqual(session.favoriteIds, []);
		b.resolve();
		await current;
		assert.deepEqual(session.favoriteIds, [12]);
	}));

test('同步失败不形成缓存、可手动恢复；偏好和浏览写入使快照失效', async () =>
	fixture(async ({ session, userApi }) => {
		let fail = true;
		userApi.profile = async () => {
			if (fail) throw new Error('网络超时');
			return profile();
		};
		await session.refreshRemote(false);
		assert.equal(session.remoteSyncedAt, 0);
		assert.match(session.remoteError, /超时/);
		fail = false;
		await session.refreshRemote(false);
		assert.ok(session.remoteSyncedAt > 0);
		await session.saveRemotePreferences(defaultPreferences());
		assert.equal(session.remoteSyncedAt, 0);
		await session.refreshRemote(true);
		await session.recordVisit(11);
		assert.equal(session.remoteSyncedAt, 0);
		assert.equal(session.history[0]!.villageId, 11);
	}));
