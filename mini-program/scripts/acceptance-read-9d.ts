// Node fetch 适配 uni.request 的真实 HTTP 只读检查；不是微信或手机性能测试。
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { request, invalidateReads } from '../utils/request';

const calls: { path: string; http: number }[] = [];
const host = globalThis as unknown as { uni?: typeof uni };
const previous = host.uni;
host.uni = {
	request(options: UniApp.RequestOptions) {
		assert.equal(options.method, 'GET');
		const url = new URL(options.url);
		assert.equal(url.origin, 'http://127.0.0.1:3000');
		const item = { path: url.pathname + url.search, http: 0 };
		calls.push(item);
		void fetch(url, { signal: AbortSignal.timeout(4000) }).then(
			async (response) => {
				item.http = response.status;
				options.success?.({
					statusCode: response.status,
					data: await response.json(),
					header: {},
					cookies: [],
				});
			},
			() => options.fail?.({ errMsg: 'request:fail transport' }),
		);
	},
} as unknown as typeof uni;

async function main() {
	try {
		invalidateReads();
		const ids = [11, 11, 12, 13, 14, 15, 16];
		const values = await Promise.all(
			ids.map((id) => request<{ id: number }>(`/villages/${id}`)),
		);
		assert.deepEqual(
			values.map((value) => value.id),
			ids,
		);
		assert.equal(calls.length, 6);
		assert.notEqual(values[0], values[1]);
		await request('/villages/11');
		assert.equal(calls.length, 7); // 已完成响应不作为最新资料缓存。
		for (let index = 0; index < 2; index++) {
			await assert.rejects(
				request('/villages/2147483647'),
				(error: unknown) =>
					error instanceof Error && 'status' in error && error.status === 404,
			);
		}
		assert.equal(calls.length, 9); // 失败释放，不自动重发，手动重试可再次发送。
		assert.ok(calls.slice(0, 7).every((call) => call.http === 200));
		assert.ok(calls.slice(7).every((call) => call.http === 404));
		const result = {
			executedAt: new Date().toISOString(),
			environment: 'Node fetch 适配 uni.request；真实 localhost HTTP，非微信真机',
			consumers: 7,
			concurrentTransportRequests: 6,
			completedReadRequestedAgain: true,
			manual404Attempts: 2,
			totalTransportRequests: calls.length,
			passed: true,
			calls,
		};
		writeFileSync(
			new URL('../../docs/阶段9D请求记录.json', import.meta.url),
			`${JSON.stringify(result, null, 2)}\n`,
		);
		console.log(JSON.stringify(result));
	} finally {
		invalidateReads();
		host.uni = previous;
	}
}
void main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : 'HTTP 只读检查失败');
	process.exitCode = 1;
});
