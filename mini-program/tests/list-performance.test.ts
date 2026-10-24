import assert from 'node:assert/strict';
import test from 'node:test';
import { createPagedList, uniqueLocated } from '../utils/pagedList';
import { tourismApi } from '../api/tourism';
import { DEMO_VILLAGES } from '../mock/villages';
import { defaultPreferences } from '../config/tourism';
import { recommendDemo } from '../mock/recommendation';
import { readTravel } from '../utils/travel-mock';

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}
const entries = (count: number) => Array.from({ length: count }, (_, index) => ({ id: index + 1 }));

test('首次只取一页；下一页、末页、重复触底与返回后的状态保持', async () => {
	const calls: number[] = [];
	const data = entries(25);
	const pager = createPagedList(async (page, size) => {
		calls.push(page);
		return { items: data.slice((page - 1) * size, page * size), total: data.length };
	});
	await pager.reset();
	assert.deepEqual(calls, [1]);
	assert.equal(pager.state.items.length, 12);
	await Promise.all([pager.next(), pager.next(), pager.next()]);
	assert.deepEqual(calls, [1, 2]);
	assert.equal(pager.state.items.length, 24);
	await pager.next();
	assert.equal(pager.state.items.length, 25);
	assert.equal(pager.state.hasMore, false);
	await pager.next();
	assert.deepEqual(calls, [1, 2, 3]);
	// 页面往返不重置此实例，分页和已追加对象保持原位。
	assert.equal(pager.state.page, 3);
	assert.deepEqual(
		pager.state.items.map((v) => v.id),
		data.map((v) => v.id),
	);
});

test('下一页失败保留旧列表；手动重试同一页且不重复追加', async () => {
	const calls: number[] = [];
	let fail = true;
	const pager = createPagedList(async (page) => {
		calls.push(page);
		if (page === 2 && fail) throw new Error('网络超时');
		return { items: page === 1 ? entries(12) : [{ id: 12 }, { id: 13 }], total: 14 };
	});
	await pager.reset();
	await pager.next();
	assert.equal(pager.state.page, 1);
	assert.equal(pager.state.items.length, 12);
	assert.equal(pager.state.error, '网络超时');
	await pager.next();
	assert.deepEqual(calls, [1, 2]);
	fail = false;
	await Promise.all([pager.retry(), pager.retry()]);
	assert.deepEqual(calls, [1, 2, 2]);
	assert.equal(pager.state.items.length, 13);
	assert.equal(pager.state.items[11]!.id, 12);
	assert.equal(pager.state.error, '');
});

test('快速搜索/分类变化后，旧成功响应不能覆盖新列表或提前结束加载', async () => {
	const first = deferred<{ items: { id: number }[]; total: number }>();
	const second = deferred<{ items: { id: number }[]; total: number }>();
	const pager = createPagedList((_p, _s, query) =>
		query.tagId === 2 ? second.promise : first.promise,
	);
	const old = pager.reset({ keyword: '旧', tagId: 1 });
	const current = pager.reset({ keyword: '新', tagId: 2 });
	first.resolve({ items: [{ id: 1 }], total: 1 });
	await old;
	assert.equal(pager.state.loading, true);
	assert.deepEqual(pager.state.items, []);
	second.resolve({ items: [{ id: 2 }], total: 1 });
	await current;
	assert.deepEqual(pager.state.items, [{ id: 2 }]);
	assert.equal(pager.state.page, 1);
});

test('旧分页错误不污染新筛选；输入防抖期间立即使旧响应失效', async () => {
	let reject!: (error: Error) => void;
	const oldRequest = new Promise<{ items: { id: number }[]; total: number }>((_r, fail) => {
		reject = fail;
	});
	const pager = createPagedList((_p, _s, q) =>
		q.keyword ? Promise.resolve({ items: [{ id: 8 }], total: 1 }) : oldRequest,
	);
	const old = pager.reset();
	pager.invalidate();
	reject(new Error('旧请求错误'));
	await old;
	assert.equal(pager.state.error, '');
	assert.equal(pager.state.loading, true);
	await pager.reset({ keyword: '新条件' });
	assert.deepEqual(pager.state.items, [{ id: 8 }]);
});

test('空结果不同于失败；资料变动的空中间页有明确刷新提示', async () => {
	const empty = createPagedList(async () => ({ items: [], total: 0 }));
	await empty.reset();
	assert.equal(empty.state.initialized, true);
	assert.equal(empty.state.hasMore, false);
	assert.equal(empty.state.error, '');
	const changed = createPagedList(async () => ({ items: [], total: 10 }));
	await changed.reset();
	assert.match(changed.state.error, /资料已变化/);
	assert.equal(changed.state.page, 0);
});

test('地图只持有当前批次：下一批替换、失败重试、上一批不累积标记', async () => {
	const data = entries(45);
	let fail = true;
	const pager = createPagedList(
		async (page, size) => {
			if (page === 2 && fail) throw new Error('断网');
			return { items: data.slice((page - 1) * size, page * size), total: 45 };
		},
		20,
		false,
	);
	await pager.reset();
	await pager.next();
	assert.equal(pager.state.items[0]!.id, 1);
	fail = false;
	await pager.retry();
	assert.equal(pager.state.items.length, 20);
	assert.equal(pager.state.items[0]!.id, 21);
	await pager.next();
	assert.equal(pager.state.items.length, 5);
	await pager.previous();
	assert.equal(pager.state.items[0]!.id, 21);
	assert.equal(pager.state.items.length, 20);
});

test('地图去重且过滤NULL、非有限值、越界和(0,0)，不修改原始坐标', () => {
	const valid = { id: 1, coordinates: { longitude: 120, latitude: 30 } };
	const data = [
		valid,
		valid,
		{ id: 11, coordinates: null },
		{ id: 12, coordinates: { longitude: 0, latitude: 0 } },
		{ id: 13, coordinates: { longitude: Infinity, latitude: 30 } },
		{ id: 14, coordinates: { longitude: 120, latitude: 91 } },
	];
	assert.deepEqual(uniqueLocated(data), [valid]);
	assert.equal(data[2]!.coordinates, null);
});

test('演示单页读取支持标签名称搜索、标签筛选和末页，不会以缺生态数据筛掉乡村', async () => {
	const page = await tourismApi.villagesPage(1, 2);
	assert.equal(page.total, DEMO_VILLAGES.length);
	assert.equal(page.items.length, Math.min(2, DEMO_VILLAGES.length));
	assert.deepEqual((await tourismApi.villagesPage(100, 2)).items, []);
	const tagged = await tourismApi.villagesPage(1, 100, { keyword: '生态', tagId: 1 });
	assert.ok(tagged.items.length > 0);
	assert.ok(tagged.items.every((village) => village.tagIds.includes(1)));
	await assert.rejects(tourismApi.villagesPage(0, 12), /分页参数/);
	await assert.rejects(tourismApi.villagesPage(1, 101), /分页参数/);
});

test('首页减少返回数量仍使用原推荐排序及分数；默认100保持兼容且模拟存储不落盘', async () => {
	const runtime = globalThis as unknown as { uni: typeof uni | undefined };
	const old = runtime.uni;
	const memory = new Map<string, unknown>();
	runtime.uni = {
		getStorageSync: (key: string) => memory.get(key),
		setStorageSync: (key: string, value: unknown) => memory.set(key, value),
		showToast: () => {},
	} as unknown as typeof uni;
	try {
		const preferences = defaultPreferences();
		const expected = recommendDemo(DEMO_VILLAGES, preferences, 'recommended');
		const result = await tourismApi.recommend(preferences, 'recommended', 2);
		assert.deepEqual(result.items, expected.items.slice(0, 2));
		assert.ok(result.villages!.every((v) => result.items.some((i) => i.villageId === v.id)));
		assert.equal(readTravel().runs.length, 1);
		assert.deepEqual(
			(await tourismApi.recommend(preferences, 'recommended')).items,
			expected.items,
		);
	} finally {
		runtime.uni = old;
	}
});

test('9C分页离页暂停不追加迟到数据；恢复可重试，筛选防抖被打断后回到首屏', async () => {
	const waiting = deferred<{ items: { id: number }[]; total: number }>();
	let calls = 0;
	const pager = createPagedList(async () => {
		calls++;
		return calls === 1 ? waiting.promise : { items: [{ id: 2 }], total: 1 };
	});
	const first = pager.reset();
	pager.pause();
	waiting.resolve({ items: [{ id: 1 }], total: 1 });
	await first;
	assert.deepEqual(pager.state.items, []);
	assert.equal(pager.state.loading, false);
	pager.resume();
	await pager.reset();
	assert.deepEqual(pager.state.items, [{ id: 2 }]);
	pager.invalidate();
	assert.equal(pager.state.initialized, false);
});
