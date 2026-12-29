import { getToken, getIdentityRevision } from './identity';
import { Cancellation, RequestCancelledError } from './requestContext';
export { RequestCancelledError, isRequestCancelled } from './requestContext';
import { networkCode, networkMessage, networkReason, type NetworkReason } from './network';
import {
	API_BASE_URL_STORAGE_KEY,
	clearStoredApiBaseUrl,
	getApiEndpointState,
	getStoredApiBaseUrl,
	normalizeApiBaseUrl,
	onApiBaseUrlChange,
	resolveApiBaseUrl,
	setStoredApiBaseUrl,
} from '../config/api';
export {
	API_BASE_URL_STORAGE_KEY,
	clearStoredApiBaseUrl,
	getApiEndpointState,
	getStoredApiBaseUrl,
	normalizeApiBaseUrl,
	resolveApiBaseUrl,
	setStoredApiBaseUrl,
};
export const API_BASE_URL = resolveApiBaseUrl();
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
	timeout?: number;
}
const pendingReads = new Map<string, Promise<unknown>>();
let readGeneration = 0;
export function invalidateReads() {
	readGeneration++;
	pendingReads.clear();
}
onApiBaseUrlChange(invalidateReads);
export function friendlyRequestError(error: unknown, fallback: string): string {
	if (error instanceof NetworkError) return error.message;
	return fallback;
}
// 明确白名单；POST即使语义只读也不自动合并。响应完成即释放，不缓存评分或审核状态。
function shareable(path: string) {
	return /^(\/villages(?:\/\d+(?:\/environment\/history|\/activities|\/reviews(?:\/mine)?|\/eco-experiences|\/eco-theme-tours)?)?|\/tags|\/user\/(?:profile|preferences)|\/favorites|\/history|\/recommendations(?:\/\d+)?|\/trips(?:\/\d+)?|\/(?:scenic-spots|homestays|foods|activities)\/\d+)$/.test(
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
	const base = resolveApiBaseUrl();
	const revision = getIdentityRevision(),
		token = options.anonymous ? '' : getToken();
	if (options.signal?.cancelled) return Promise.reject(new RequestCancelledError());
	const [pathname, query = ''] = path.split('?');
	const key = `${base}|${method}|${pathname}?${query.split('&').sort().join('&')}|${stable(data)}|${revision}|${!!options.anonymous}|${readGeneration}`;
	const shared = method === 'GET' && shareable(path);
	if (method !== 'GET') invalidateReads();
	let operation = shared ? (pendingReads.get(key) as Promise<T> | undefined) : undefined;
	const timeoutMs =
		typeof options.timeout === 'number' && options.timeout > 0 ? options.timeout : 10000;
	if (!operation)
		operation = new Promise<T>((resolve, reject) => {
			try {
				uni.request({
					url: `${base}${path}`,
					method,
					header: token ? { Authorization: `Bearer ${token}` } : {},
					data,
					timeout: timeoutMs,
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
										? '登录已失效，请重新登录'
										: response.statusCode === 403
											? '没有操作权限，或服务端未开启该登录方式'
											: response.statusCode === 429
												? '登录尝试过于频繁，请稍后再试'
												: [400, 404, 409, 422, 502, 503, 504].includes(
															response.statusCode,
													  ) &&
													  payload &&
													  typeof payload.message === 'string' &&
													  payload.message.trim()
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
						const message = failure?.errMsg || '';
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
								timeoutMs,
							});
						}
						reject(new NetworkError(reason, platformCode));
					},
				});
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error ?? '');
				reject(new NetworkError(networkReason(message), networkCode(message)));
			}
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

export interface ApiHealthProbeResult {
	ok: boolean;
	url: string;
	statusCode: number;
	message: string;
}

export function probeApiHealth(
	rawBaseUrl?: string,
	timeoutMs = 4000,
): Promise<ApiHealthProbeResult> {
	const base =
		rawBaseUrl !== undefined
			? normalizeApiBaseUrl(rawBaseUrl, { allowRelative: true })
			: resolveApiBaseUrl();
	if (!base) {
		return Promise.resolve({
			ok: false,
			url: '',
			statusCode: 0,
			message: '接口地址格式无效，请检查后重试',
		});
	}
	const url = `${base}/health`;
	return new Promise<ApiHealthProbeResult>((resolve) => {
		let settled = false;
		const finish = (result: ApiHealthProbeResult) => {
			if (settled) return;
			settled = true;
			clearTimeout(guardTimer);
			resolve(result);
		};
		const guardTimer = setTimeout(() => {
			finish({
				ok: false,
				url,
				statusCode: 0,
				message: networkMessage('timeout'),
			});
		}, timeoutMs + 500);
		try {
			uni.request({
				url,
				method: 'GET',
				timeout: timeoutMs,
				success: (response) => {
					const payload = response.data as Partial<ApiEnvelope<{ status?: string }>>;
					const ok =
						response.statusCode >= 200 &&
						response.statusCode < 300 &&
						payload?.code === 0;
					finish({
						ok,
						url,
						statusCode: response.statusCode,
						message: ok
							? '服务连接正常'
							: `服务返回异常状态（${response.statusCode}）`,
					});
				},
				fail: (failure) => {
					const reason = networkReason(failure?.errMsg || '');
					finish({
						ok: false,
						url,
						statusCode: 0,
						message: networkMessage(reason),
					});
				},
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error ?? '');
			finish({
				ok: false,
				url,
				statusCode: 0,
				message: networkMessage(networkReason(message)),
			});
		}
	});
}
