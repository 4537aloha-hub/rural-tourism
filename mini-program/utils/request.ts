import { getToken, getIdentityRevision } from './identity';
import { Cancellation, RequestCancelledError } from './requestContext';
export { RequestCancelledError, isRequestCancelled } from './requestContext';
import { networkCode, networkMessage, networkReason, type NetworkReason } from './network';
export const API_BASE_URL = (
	import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:3000/api'
).replace(/\/$/, '');
export class ApiError extends Error {
	readonly identityRevision = getIdentityRevision();
	constructor(
		message: string,
		public status: number,
	) {
		super(message);
	}
}
export class NetworkError extends ApiError {
	constructor(
		public reason: NetworkReason,
		public platformCode?: string,
	) {
		super(networkMessage(reason), 0);
		this.name = 'NetworkError';
	}
}
export interface ApiEnvelope<T> {
	code: number;
	message: string;
	data: T;
}
export interface RequestOptions {
	signal?: Cancellation;
	anonymous?: boolean;
}
const pendingReads = new Map<string, Promise<unknown>>();
let readGeneration = 0;
export function invalidateReads() {
	readGeneration++;
	pendingReads.clear();
}
// 明确白名单；POST即使语义只读也不自动合并。响应完成即释放，不缓存评分或审核状态。
function shareable(path: string) {
	return /^(\/villages(?:\/\d+(?:\/environment\/history|\/activities|\/reviews(?:\/mine)?)?)?|\/tags|\/user\/(?:profile|preferences)|\/favorites|\/history|\/recommendations(?:\/\d+)?|\/trips(?:\/\d+)?|\/(?:scenic-spots|homestays|foods|activities)\/\d+)$/.test(
		path.split('?')[0]!,
	);
}
function stable(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
	if (value && typeof value === 'object')
		return `{${Object.keys(value)
			.sort()
			.map(
				(key) =>
					`${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`,
			)
			.join(',')}}`;
	return JSON.stringify(value) ?? 'undefined';
}
export function request<T>(
	path: string,
	method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
	data?: object,
	options: RequestOptions = {},
): Promise<T> {
	const base = API_BASE_URL;
	const revision = getIdentityRevision(),
		token = options.anonymous ? '' : getToken();
	if (options.signal?.cancelled) return Promise.reject(new RequestCancelledError());
	const [pathname, query = ''] = path.split('?');
	const key = `${base}|${method}|${pathname}?${query.split('&').sort().join('&')}|${stable(data)}|${revision}|${!!options.anonymous}|${readGeneration}`;
	const shared = method === 'GET' && shareable(path);
	if (method !== 'GET') invalidateReads();
	let operation = shared ? (pendingReads.get(key) as Promise<T> | undefined) : undefined;
	if (!operation)
		operation = new Promise<T>((resolve, reject) => {
			uni.request({
				url: `${base}${path}`,
				method,
				header: token ? { Authorization: `Bearer ${token}` } : {},
				data,
				timeout: 10000,
				success: (response) => {
					if (revision !== getIdentityRevision()) {
						reject(new RequestCancelledError());
						return;
					}
					const payload = response.data as ApiEnvelope<T>;
					if (response.statusCode < 200 || response.statusCode >= 300) {
						reject(
							new ApiError(
								response.statusCode === 401
									? '登录已失效，请重新连接账号'
									: response.statusCode === 403
										? '没有操作权限，或服务端未开启该登录方式'
										: response.statusCode === 429
											? '登录尝试过于频繁，请稍后再试'
											: [400, 404, 409, 422].includes(response.statusCode) &&
												  payload &&
												  typeof payload.message === 'string'
												? payload.message
												: `请求失败（${response.statusCode}），请稍后重试`,
								response.statusCode,
							),
						);
						return;
					}
					if (
						!payload ||
						typeof payload !== 'object' ||
						payload.code !== 0 ||
						!('data' in payload)
					) {
						reject(new Error('服务返回了无效数据，请稍后重试'));
						return;
					}
					resolve(payload.data);
				},
				fail: (failure) => {
					const message = failure.errMsg || '';
					if (revision !== getIdentityRevision() || /abort|cancel/i.test(message)) {
						reject(new RequestCancelledError());
						return;
					}
					const reason = networkReason(message);
					const platformCode = networkCode(message);
					if (import.meta.env?.DEV && import.meta.env?.VITE_NETWORK_DEBUG === 'true') {
						console.warn('[API network failure]', {
							reason,
							platformCode,
							timeoutMs: 10000,
						});
					}
					reject(new NetworkError(reason, platformCode));
				},
			});
		});
	if (shared && !pendingReads.has(key)) {
		pendingReads.set(key, operation);
		const release = () => {
			if (pendingReads.get(key) === operation) pendingReads.delete(key);
		};
		void operation.then(release, release);
	}
	// 消费者取消只结束自己的等待，不abort仍被其他页面使用的底层请求。
	return new Promise<T>((resolve, reject) => {
		const off = options.signal?.onCancel(() => reject(new RequestCancelledError()));
		operation!.then(
			(value) => {
				off?.();
				if (options.signal?.cancelled || revision !== getIdentityRevision())
					reject(new RequestCancelledError());
				else {
					try {
						resolve(
							shared && value !== undefined
								? (JSON.parse(JSON.stringify(value)) as T)
								: value,
						);
					} catch (error) {
						reject(error);
					}
				}
			},
			(error) => {
				off?.();
				reject(error);
			},
		);
	});
}
