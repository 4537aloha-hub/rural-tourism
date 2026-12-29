export type RuntimePlatform = 'h5' | 'mp-weixin' | 'other';
export type ApiBaseUrlSource = 'storage' | 'env' | 'proxy' | 'default';

export const API_BASE_URL_STORAGE_KEY = 'rural-tourism:api-base-url:v1';
export const DEFAULT_DEV_API_BASE_URL = 'http://127.0.0.1:3000/api';
export const DEFAULT_H5_DEV_API_BASE_URL = '/__api';
export const DEFAULT_H5_API_BASE_URL = '/api';

export interface ApiStorageLike {
	getStorageSync?(key: string): unknown;
	setStorageSync?(key: string, value: string): void;
	removeStorageSync?(key: string): void;
}

export interface ResolveApiBaseUrlOptions {
	mode?: string;
	platform?: RuntimePlatform;
	envBaseUrl?: string;
	envH5BaseUrl?: string;
	storage?: ApiStorageLike | null;
}

export interface ApiEndpointState {
	baseUrl: string;
	source: ApiBaseUrlSource;
	platform: RuntimePlatform;
	storedUrl: string | null;
	fallbackUrl: string;
	editable: boolean;
}

const listeners = new Set<() => void>();

export function onApiBaseUrlChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function notifyApiBaseUrlChange() {
	for (const listener of listeners) {
		try {
			listener();
		} catch {
			/* 忽略监听方异常，避免阻断地址更新。 */
		}
	}
}

function defaultStorage(): ApiStorageLike | null {
	return typeof uni !== 'undefined' ? (uni as unknown as ApiStorageLike) : null;
}

export function detectRuntimePlatform(override?: RuntimePlatform): RuntimePlatform {
	if (override) return override;
	const envPlatform = import.meta.env?.VITE_UNI_PLATFORM;
	if (envPlatform === 'h5' || envPlatform === 'mp-weixin') return envPlatform;
	if (typeof wx !== 'undefined' && typeof wx.request === 'function') return 'mp-weixin';
	if (typeof globalThis !== 'undefined' && 'window' in globalThis && 'document' in globalThis)
		return 'h5';
	return 'other';
}

export function isDevApiOverrideAllowed(mode = import.meta.env?.MODE): boolean {
	return mode !== 'production';
}

// 使用纯正则解析 HTTP(S) 地址，避免微信小程序真机运行时缺少全局 URL 构造函数导致解析失败并回退到 127.0.0.1。
const HTTP_BASE_URL_PATTERN = /^(https?:)\/\/([^/?#@\s]+)(\/[^?#\s]*)?$/i;

function isValidHostPort(authority: string): boolean {
	if (!authority) return false;
	let host = authority;
	let portText = '';
	if (authority.startsWith('[')) {
		const closing = authority.indexOf(']');
		if (closing <= 1) return false;
		host = authority.slice(0, closing + 1);
		const rest = authority.slice(closing + 1);
		if (rest && !rest.startsWith(':')) return false;
		portText = rest ? rest.slice(1) : '';
	} else {
		const colonIndex = authority.lastIndexOf(':');
		if (colonIndex >= 0) {
			if (authority.indexOf(':') !== colonIndex) return false;
			host = authority.slice(0, colonIndex);
			portText = authority.slice(colonIndex + 1);
		}
	}
	if (!host || host.startsWith('.') || host.endsWith('.') || host.includes('..')) return false;
	if (!/^(\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+)$/.test(host)) return false;
	if (portText) {
		if (!/^\d{1,5}$/.test(portText)) return false;
		const port = Number(portText);
		if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
	}
	return true;
}

export function normalizeApiBaseUrl(
	raw: unknown,
	options: { allowRelative?: boolean } = {},
): string | null {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;
	if (options.allowRelative && trimmed.startsWith('/')) {
		if (trimmed.startsWith('//') || /[\s?#]/.test(trimmed)) return null;
		const cleaned = trimmed.replace(/\/+$/, '');
		return cleaned || '/api';
	}
	const match = trimmed.match(HTTP_BASE_URL_PATTERN);
	if (!match) return null;
	const protocol = match[1]!.toLowerCase();
	const authority = match[2]!;
	const rawPath = match[3] ?? '';
	if (!isValidHostPort(authority)) return null;
	const normalizedPath = rawPath.replace(/\/+$/, '');
	const path = normalizedPath === '' ? '/api' : normalizedPath;
	return `${protocol}//${authority}${path}`;
}

export function getStoredApiBaseUrl(
	storage: ApiStorageLike | null = defaultStorage(),
	options: { allowRelative?: boolean } = {},
): string | null {
	if (!storage || typeof storage.getStorageSync !== 'function') return null;
	try {
		return normalizeApiBaseUrl(storage.getStorageSync(API_BASE_URL_STORAGE_KEY), options);
	} catch {
		return null;
	}
}

export function setStoredApiBaseUrl(
	rawUrl: string,
	storage: ApiStorageLike | null = defaultStorage(),
	options: { mode?: string; platform?: RuntimePlatform } = {},
): string {
	const mode = options.mode ?? import.meta.env?.MODE;
	if (!isDevApiOverrideAllowed(mode)) {
		throw new Error('正式环境不允许修改接口地址');
	}
	const platform = detectRuntimePlatform(options.platform);
	const normalized = normalizeApiBaseUrl(rawUrl, { allowRelative: platform === 'h5' });
	if (!normalized) {
		throw new Error(
			platform === 'h5'
				? '请输入合法的接口地址（如 /api 或 http://192.168.x.x:3000/api）'
				: '请输入合法的接口地址（如 http://192.168.x.x:3000/api）',
		);
	}
	if (!storage || typeof storage.setStorageSync !== 'function') {
		throw new Error('当前环境不支持本地缓存写入');
	}
	storage.setStorageSync(API_BASE_URL_STORAGE_KEY, normalized);
	notifyApiBaseUrlChange();
	return normalized;
}

export function clearStoredApiBaseUrl(storage: ApiStorageLike | null = defaultStorage()): void {
	if (!storage) return;
	try {
		if (typeof storage.removeStorageSync === 'function') {
			storage.removeStorageSync(API_BASE_URL_STORAGE_KEY);
		} else if (typeof storage.setStorageSync === 'function') {
			storage.setStorageSync(API_BASE_URL_STORAGE_KEY, '');
		}
	} catch {
		/* 忽略缓存清理异常。 */
	}
	notifyApiBaseUrlChange();
}

function resolveFallbackEndpoint(
	platform: RuntimePlatform,
	mode: string | undefined,
	envBaseUrl: string | undefined,
	envH5BaseUrl: string | undefined,
): { url: string; source: Exclude<ApiBaseUrlSource, 'storage'> } {
	if (platform === 'h5') {
		const h5Env = normalizeApiBaseUrl(envH5BaseUrl, { allowRelative: true });
		if (h5Env) return { url: h5Env, source: h5Env.startsWith('/') ? 'proxy' : 'env' };
		const sharedEnv = normalizeApiBaseUrl(envBaseUrl, { allowRelative: true });
		if (mode === 'production' && sharedEnv) {
			return { url: sharedEnv, source: sharedEnv.startsWith('/') ? 'proxy' : 'env' };
		}
		if (sharedEnv?.startsWith('/')) return { url: sharedEnv, source: 'proxy' };
		return {
			url: mode === 'production' ? DEFAULT_H5_API_BASE_URL : DEFAULT_H5_DEV_API_BASE_URL,
			source: 'proxy',
		};
	}
	const normalizedEnv = normalizeApiBaseUrl(envBaseUrl);
	if (normalizedEnv) return { url: normalizedEnv, source: 'env' };
	return { url: DEFAULT_DEV_API_BASE_URL, source: 'default' };
}

export function getApiEndpointState(options: ResolveApiBaseUrlOptions = {}): ApiEndpointState {
	const mode = options.mode ?? import.meta.env?.MODE;
	const platform = detectRuntimePlatform(options.platform);
	const editable = isDevApiOverrideAllowed(mode);
	const storage = options.storage === undefined ? defaultStorage() : options.storage;
	const fallback = resolveFallbackEndpoint(
		platform,
		mode,
		options.envBaseUrl ?? import.meta.env?.VITE_API_BASE_URL,
		options.envH5BaseUrl ?? import.meta.env?.VITE_H5_API_BASE_URL,
	);
	const storedUrl = editable
		? getStoredApiBaseUrl(storage, { allowRelative: platform === 'h5' })
		: null;
	return {
		baseUrl: storedUrl ?? fallback.url,
		source: storedUrl ? 'storage' : fallback.source,
		platform,
		storedUrl,
		fallbackUrl: fallback.url,
		editable,
	};
}

export function resolveApiBaseUrl(options: ResolveApiBaseUrlOptions = {}): string {
	return getApiEndpointState(options).baseUrl;
}
