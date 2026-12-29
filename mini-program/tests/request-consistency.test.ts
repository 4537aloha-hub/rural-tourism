import assert from 'node:assert/strict';
import test from 'node:test';
import { request, invalidateReads, ApiError, isRequestCancelled } from '../utils/request';
import { Cancellation, createPageScope } from '../utils/requestContext';
import { getToken, setToken } from '../utils/identity';
import { tourismApi } from '../api/tourism';
import { defaultPreferences } from '../config/tourism';
import { readTravel } from '../utils/travel-mock';

async function transport(run: (calls: UniApp.RequestOptions[]) => Promise<void>) {
	const runtime = globalThis as unknown as { uni: typeof uni | undefined };
	const old = runtime.uni,
		token = getToken(),
		calls: UniApp.RequestOptions[] = [];
	const memory = new Map<string, unknown>();
	runtime.uni = {
		request: (options: UniApp.RequestOptions) => {
			calls.push(options);
		},
		setStorageSync: (key: string, value: unknown) => memory.set(key, value),
		getStorageSync: (key: string) => memory.get(key),
		removeStorageSync: (key: string) => memory.delete(key),
	} as unknown as typeof uni;
	invalidateReads();
	setToken('test-a');
	try {
		await run(calls);
	} finally {
		invalidateReads();
		setToken(token);
		runtime.uni = old;
	}
}
function success(call: UniApp.RequestOptions, data: unknown = { value: 1 }, statusCode = 200) {
	call.success?.({ statusCode, data: { code: 0, data }, header: {}, cookies: [] });
}

test('相同白名单GET合并在途请求，参数顺序规范化；响应副本不共享可变对象', async () =>
	transport(async (calls) => {
		const a = request<{ list: number[] }>('/villages?page=1&pageSize=12');
		const b = request<{ list: number[] }>('/villages?pageSize=12&page=1');
		assert.equal(calls.length, 1);
		success(calls[0]!, { list: [1] });
		const [first, second] = await Promise.all([a, b]);
		first.list.push(2);
		assert.deepEqual(second.list, [1]);
	}));

test('页码、查询参数、GET参数对象和身份不同不错误合并，键不输出Token', async () =>
	transport(async (calls) => {
		const a = request('/villages?page=1', 'GET', { keyword: '甲' });
		const b = request('/villages?page=2', 'GET', { keyword: '甲' });
		const c = request('/villages?page=1', 'GET', { keyword: '乙' });
		assert.equal(calls.length, 3);
		calls.forEach((call) => success(call));
		await Promise.all([a, b, c]);
		const old = request('/favorites');
		const rejected = assert.rejects(old, isRequestCancelled);
		setToken('test-b');
		const current = request('/favorites');
		assert.equal(calls.length, 5);
		success(calls[3]!);
		success(calls[4]!);
		await rejected;
		await current;
		assert.equal(getToken(), 'test-b');
	}));

test('共享失败及时释放，手动重试成功，不自动重发', async () =>
	transport(async (calls) => {
		const a = request('/villages/11'),
			b = request('/villages/11');
		const errors = Promise.all([assert.rejects(a, /超时/), assert.rejects(b, /超时/)]);
		calls[0]!.fail?.({ errMsg: 'request:fail timeout' });
		await errors;
		assert.equal(calls.length, 1);
		const retry = request('/villages/11');
		assert.equal(calls.length, 2);
		success(calls[1]!);
		await retry;
	}));

test('一个消费者取消不abort其他共享消费者，取消不伪装服务器错误', async () =>
	transport(async (calls) => {
		const signal = new Cancellation();
		const a = request('/villages/12', 'GET', undefined, { signal }),
			b = request('/villages/12');
		const cancelled = assert.rejects(a, isRequestCancelled);
		signal.cancel();
		await cancelled;
		assert.equal(calls.length, 1);
		success(calls[0]!, { id: 12 });
		assert.deepEqual(await b, { id: 12 });
	}));

test('预先取消不发请求，平台abort也返回明确取消类型', async () =>
	transport(async (calls) => {
		const signal = new Cancellation();
		signal.cancel();
		await assert.rejects(
			request('/villages', 'GET', undefined, { signal }),
			isRequestCancelled,
		);
		assert.equal(calls.length, 0);
		const pending = request('/villages');
		const cancelled = assert.rejects(pending, isRequestCancelled);
		calls[0]!.fail?.({ errMsg: 'request:fail abort' });
		await cancelled;
	}));

test('A旧Token延迟401不会作为B认证失败；当前401仍保留原错误状态', async () =>
	transport(async (calls) => {
		const old = request('/user/profile');
		const oldError = assert.rejects(old, isRequestCancelled);
		setToken('test-b');
		success(calls[0]!, null, 401);
		await oldError;
		assert.equal(getToken(), 'test-b');
		const current = request('/user/profile');
		const currentError = assert.rejects(
			current,
			(error: unknown) => error instanceof ApiError && error.status === 401,
		);
		success(calls[1]!, null, 401);
		await currentError;
	}));

test('写操作不共享、不缓存、不自动重试，写后读取与写前在途读取隔离', async () =>
	transport(async (calls) => {
		const old = request('/favorites');
		const a = request('/favorites', 'POST', { villageId: 11 }),
			b = request('/favorites', 'POST', { villageId: 11 });
		const current = request('/favorites');
		assert.equal(calls.length, 4);
		calls.forEach((call) => success(call));
		await Promise.all([old, a, b, current]);
		const first = request('/recommendations', 'POST', { limit: 2 }),
			second = request('/recommendations', 'POST', { limit: 2 });
		assert.equal(calls.length, 6);
		success(calls[4]!);
		success(calls[5]!);
		await Promise.all([first, second]);
	}));

test('生态、审核和私有GET只合并在途，完成后再次访问必须读取网络', async () =>
	transport(async (calls) => {
		for (const path of [
			'/villages/11',
			'/villages/11/environment/history?page=1',
			'/villages/11/eco-experiences?limit=3',
			'/favorites',
		]) {
			const first = request(path);
			const shared = request(path);
			assert.equal(calls.length % 2, 1);
			success(calls.at(-1)!);
			await Promise.all([first, shared]);
			const next = request(path);
			success(calls.at(-1)!);
			await next;
		}
		assert.equal(calls.length, 8);
	}));

test('生态体验GET可合并在途请求、按页面生命周期取消并在完成后重新读取', async () =>
	transport(async (calls) => {
		const page = createPageScope();
		const ticket = page.begin();
		const stale = request('/villages/11/eco-experiences?limit=3', 'GET', undefined, {
			signal: ticket.signal,
		});
		const staleResult = assert.rejects(stale, isRequestCancelled);
		const current = request('/villages/11/eco-experiences?limit=3');
		assert.equal(calls.length, 1);
		page.leave();
		await staleResult;
		success(calls[0]!, { villageId: 11, recommendations: [] });
		assert.deepEqual(await current, { villageId: 11, recommendations: [] });
		const fresh = request('/villages/11/eco-experiences?limit=3');
		assert.equal(calls.length, 2);
		success(calls[1]!, { villageId: 11, recommendations: ['fresh'] });
		assert.deepEqual(await fresh, { villageId: 11, recommendations: ['fresh'] });
	}));

test('生态主题游览GET按乡村和页面代次隔离，取消旧页面消费者且不缓存主题数据', async () =>
	transport(async (calls) => {
		const page = createPageScope();
		const ticket = page.begin();
		const stale = request('/villages/11/eco-theme-tours', 'GET', undefined, {
			signal: ticket.signal,
		});
		const staleResult = assert.rejects(stale, isRequestCancelled);
		const current = request('/villages/11/eco-theme-tours');
		assert.equal(calls.length, 1);
		page.leave();
		await staleResult;
		success(calls[0]!, { villageId: 11, themes: [{ id: 'water-slow' }] });
		assert.deepEqual(await current, { villageId: 11, themes: [{ id: 'water-slow' }] });
		const nextVillage = request('/villages/12/eco-theme-tours');
		assert.equal(calls.length, 2);
		success(calls[1]!, { villageId: 12, themes: [] });
		assert.deepEqual(await nextVillage, { villageId: 12, themes: [] });
		const fresh = request('/villages/11/eco-theme-tours');
		assert.equal(calls.length, 3);
		success(calls[2]!, { villageId: 11, themes: ['fresh'] });
		assert.deepEqual(await fresh, { villageId: 11, themes: ['fresh'] });
	}));

test('切换乡村ID或账号时，生态体验旧响应不会复用或覆盖当前请求', async () =>
	transport(async (calls) => {
		let villageId = 11;
		const page = createPageScope(() => villageId);
		const first = page.begin();
		const stale = request(`/villages/${villageId}/eco-experiences`, 'GET', undefined, {
			signal: first.signal,
		});
		const staleResult = assert.rejects(stale, isRequestCancelled);
		villageId = 12;
		const second = page.begin();
		const current = request(`/villages/${villageId}/eco-experiences`, 'GET', undefined, {
			signal: second.signal,
		});
		assert.equal(calls.length, 2);
		await staleResult;
		success(calls[0]!, { villageId: 11, recommendations: ['old'] });
		success(calls[1]!, { villageId: 12, recommendations: ['current'] });
		assert.deepEqual(await current, { villageId: 12, recommendations: ['current'] });
		const oldAccount = request('/villages/12/eco-experiences');
		const accountChanged = assert.rejects(oldAccount, isRequestCancelled);
		setToken('test-b');
		const newAccount = request('/villages/12/eco-experiences');
		assert.equal(calls.length, 4);
		success(calls[2]!, { villageId: 12, recommendations: ['old-account'] });
		success(calls[3]!, { villageId: 12, recommendations: ['new-account'] });
		await accountChanged;
		assert.deepEqual(await newAccount, { villageId: 12, recommendations: ['new-account'] });
	}));

test('生态体验读取失败不缓存失败结果，游客可重试同一乡村', async () =>
	transport(async (calls) => {
		const failed = request('/villages/11/eco-experiences?limit=3');
		const rejected = assert.rejects(failed, /超时/);
		calls[0]!.fail?.({ errMsg: 'request:fail timeout' });
		await rejected;
		const retry = request('/villages/11/eco-experiences?limit=3');
		assert.equal(calls.length, 2);
		success(calls[1]!, { villageId: 11, evaluationStatus: 'insufficient-data' });
		assert.deepEqual(await retry, { villageId: 11, evaluationStatus: 'insufficient-data' });
	}));

test('匿名预览不附加当前Token；与有身份的同URL读取不共享', async () =>
	transport(async (calls) => {
		const preview = request('/recommendations', 'POST', { limit: 2 }, { anonymous: true });
		const generation = request('/recommendations', 'POST', { limit: 2 });
		assert.deepEqual(calls[0]!.header, {});
		assert.equal(calls[1]!.header?.Authorization, 'Bearer test-a');
		success(calls[0]!);
		success(calls[1]!);
		await Promise.all([preview, generation]);
	}));

test('页面查询切换、隐藏、恢复及账号代次变化都使旧ticket失效', () => {
	let identity = 1;
	const scope = createPageScope(() => identity);
	const old = scope.begin(),
		current = scope.begin();
	assert.equal(old.current(), false);
	assert.equal(old.signal.cancelled, true);
	assert.equal(current.current(), true);
	scope.leave();
	assert.equal(current.current(), false);
	scope.enter();
	assert.equal(current.current(), false);
	const next = scope.begin();
	identity++;
	assert.equal(next.current(), false);
});

test('演示推荐预览不保存历史，显式生成仍保存，二者结果来自原算法', async () =>
	transport(async () => {
		const preferences = defaultPreferences();
		const before = readTravel().runs.length;
		const first = await tourismApi.recommendPreview(preferences, 'recommended');
		await tourismApi.recommendPreview(preferences, 'recommended');
		assert.equal(readTravel().runs.length, before);
		const generated = await tourismApi.recommend(preferences, 'recommended');
		assert.deepEqual(first.items, generated.items);
		assert.equal(readTravel().runs.length, before + 1);
	}));
