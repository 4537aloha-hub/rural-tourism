import assert from 'node:assert/strict';
import test from 'node:test';
import { locate } from '../utils/location';
import { request, invalidateReads, isRequestCancelled } from '../utils/request';
import { Cancellation, createPageScope } from '../utils/requestContext';
import { createPagedList } from '../utils/pagedList';

test('9D定位提供方不回调时按期限结束，迟到位置不覆盖超时结果且可重新定位', async () => {
	let finish!: (value: { longitude: number; latitude: number }) => void;
	const first = await locate(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
		5,
	);
	assert.equal(first.coordinates, null);
	assert.match(first.message, /超时/);
	finish({ longitude: 120, latitude: 30 });
	await Promise.resolve();
	assert.equal(first.coordinates, null);
	const recovered = await locate(async () => ({ longitude: 120, latitude: 30 }), 20);
	assert.deepEqual(recovered.coordinates, { longitude: 120, latitude: 30 });
});

test('9D拒绝定位、异常数值及快速正常返回都释放等待，不产生虚构位置', async () => {
	assert.equal(
		(
			await locate(async () => {
				throw new Error('deny');
			}, 20)
		).coordinates,
		null,
	);
	assert.equal(
		(await locate(async () => ({ longitude: NaN, latitude: 30 }), 20)).coordinates,
		null,
	);
	assert.deepEqual(
		(await locate(async () => ({ longitude: 120, latitude: 30 }), 20)).coordinates,
		{ longitude: 120, latitude: 30 },
	);
});

test('9D断网/超时无自动重试，恢复后共享读取成功，取消不成为服务错误', async () => {
	const host = globalThis as unknown as { uni?: typeof uni },
		old = host.uni;
	const calls: UniApp.RequestOptions[] = [];
	host.uni = {
		request: (value: UniApp.RequestOptions) => {
			calls.push(value);
		},
	} as unknown as typeof uni;
	invalidateReads();
	try {
		for (const failure of [
			'request:fail net::ERR_INTERNET_DISCONNECTED',
			'request:fail timeout',
		]) {
			const pending = request('/villages?page=1&pageSize=12');
			const rejected = assert.rejects(
				pending,
				(error: unknown) => error instanceof Error && !isRequestCancelled(error),
			);
			calls.at(-1)!.fail?.({ errMsg: failure });
			await rejected;
		}
		assert.equal(calls.length, 2);
		const a = request('/villages?page=1&pageSize=12'),
			b = request('/villages?page=1&pageSize=12');
		assert.equal(calls.length, 3);
		calls
			.at(-1)!
			.success?.({
				statusCode: 200,
				data: { code: 0, data: { items: [], total: 0 } },
				header: {},
				cookies: [],
			});
		await Promise.all([a, b]);
		const signal = new Cancellation();
		const cancelled = request('/villages/11', 'GET', undefined, { signal });
		const rejected = assert.rejects(cancelled, isRequestCancelled);
		signal.cancel();
		await rejected;
		calls.at(-1)!.fail?.({ errMsg: 'request:fail abort' });
		await Promise.resolve();
	} finally {
		invalidateReads();
		host.uni = old;
	}
});

test('9D内存1000条长列表：反复触底、失败原页重试、ID及追加顺序完整', async () => {
	const all = Array.from({ length: 1000 }, (_, index) => ({ id: index + 1 }));
	const calls: number[] = [];
	let fail = true;
	const pager = createPagedList(async (page, size) => {
		calls.push(page);
		if (page === 3 && fail) {
			fail = false;
			throw new Error('断网');
		}
		return { items: all.slice((page - 1) * size, page * size), total: all.length };
	});
	await pager.reset();
	while (pager.state.hasMore) {
		await Promise.all([pager.next(), pager.next(), pager.next()]);
		if (pager.state.error) await pager.retry();
	}
	assert.deepEqual(
		pager.state.items.map((value) => value.id),
		all.map((value) => value.id),
	);
	assert.equal(calls.length, Math.ceil(1000 / 12) + 1);
	assert.equal(calls.filter((page) => page === 3).length, 2);
	assert.equal(pager.state.loading, false);
});

test('9D同账号隐藏再进入亦不能让旧任务释放新任务锁；切号使当前ticket失效', () => {
	let account = 1;
	const scope = createPageScope(() => account);
	const old = scope.begin(),
		lifetime = scope.lifetime;
	scope.leave();
	scope.enter();
	const current = scope.begin();
	assert.notEqual(scope.lifetime, lifetime);
	assert.equal(old.current(), false);
	assert.equal(current.current(), true);
	account = 2;
	assert.equal(current.current(), false);
});

test('9D重复创建/完成/离开作用域不重复触发已完成消费者的取消回调', () => {
	let cancelled = 0;
	for (let index = 0; index < 100; index++) {
		const scope = createPageScope();
		const ticket = scope.begin();
		const off = ticket.signal.onCancel(() => {
			cancelled++;
		});
		off();
		ticket.finish();
		scope.leave();
		scope.leave();
	}
	assert.equal(cancelled, 0);
});
