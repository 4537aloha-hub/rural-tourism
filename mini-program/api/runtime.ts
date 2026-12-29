import { resolveApiBaseUrl } from '../config/api';

// Production builds always use the API and real sign-in path; mock/demo modes stay local.
const productionBuild = import.meta.env?.MODE === 'production';
export const DATA_SOURCE = productionBuild
	? 'api'
	: import.meta.env?.VITE_DATA_SOURCE === 'api'
		? 'api'
		: 'mock';
export const AUTH_MODE = productionBuild
	? 'wechat'
	: import.meta.env?.VITE_AUTH_MODE === 'wechat'
		? 'wechat'
		: 'demo';
export const RUI06_PARTIAL_PREVIEW =
	import.meta.env?.DEV === true && import.meta.env?.VITE_RUI06_PREVIEW_FIXTURE === 'partial';
export const TENCENT_MAP_KEY = (import.meta.env?.VITE_TENCENT_MAP_KEY ?? '').trim();
export const API_ORIGIN = (
	import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:3000/api'
).replace(/\/api\/?$/, '');

export function resolveApiOrigin(): string {
	const base = resolveApiBaseUrl().trim();
	if (/^https?:\/\//i.test(base)) {
		return base.replace(/\/api\/?$/i, '').replace(/\/+$/, '');
	}
	return API_ORIGIN;
}

export function isTemporaryMediaPath(raw: string | null | undefined): boolean {
	const value = (raw ?? '').trim();
	if (!value) return false;
	return /^(wxfile:\/\/|http:\/\/tmp\/|https:\/\/tmp\/|blob:)/i.test(value);
}

export function resolveMediaUrl(raw: string | null | undefined): string {
	const value = (raw ?? '').trim();
	if (!value) return '';
	if (value.startsWith('/static/') || value.startsWith('data:') || isTemporaryMediaPath(value)) {
		return value;
	}
	// 将残留的 localhost / 127.0.0.1 本地路径重写为当前实时生效的 API 服务地址
	const localMatch = value.match(/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(\/.*)$/i);
	const normalizedPath = localMatch ? localMatch[1]! : value;

	if (normalizedPath.startsWith('/api/') || normalizedPath.startsWith('/uploads/')) {
		const apiPath = normalizedPath.startsWith('/uploads/')
			? `/api${normalizedPath}`
			: normalizedPath;
		// #ifdef H5
		return apiPath.replace(/^\/api/, '/__api');
		// #endif
		// #ifndef H5
		return `${resolveApiOrigin()}${apiPath}`;
		// #endif
	}

	if (/^http:\/\//i.test(normalizedPath)) {
		// 非内网 IP 的外部 http 图片自动升级为 https，提升小程序真机兼容性
		if (!/^http:\/\/(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.|localhost)/i.test(normalizedPath)) {
			return normalizedPath.replace(/^http:\/\//i, 'https://');
		}
	}

	return normalizedPath;
}
