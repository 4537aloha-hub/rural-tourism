import { fileURLToPath, URL } from 'node:url';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { defineConfig, loadEnv, type Plugin, type PluginOption } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';
import {
	patchUniConsoleRuntimeSocket,
	resolveDeviceApiBaseUrl,
} from './config/devNetwork';

// Windows 下 uni 静态资源复制器需要绝对目录；仍读取原 HBuilderX 工程。
process.env.UNI_INPUT_DIR = fileURLToPath(new URL('.', import.meta.url));
if (process.env.UNI_OUTPUT_DIR) process.env.UNI_OUTPUT_DIR = resolve(process.env.UNI_OUTPUT_DIR);

function safeUniConsoleSocketPlugin(): Plugin {
	return {
		name: 'rural-tourism-safe-uni-console-socket',
		enforce: 'post',
		transform(code) {
			const patched = patchUniConsoleRuntimeSocket(code);
			return patched === code ? null : { code: patched, map: null };
		},
		renderChunk(code) {
			const patched = patchUniConsoleRuntimeSocket(code);
			return patched === code ? null : { code: patched, map: null };
		},
	};
}

const API_MODE_MOCK_STUBS: Record<string, string> = {
	'/mock/villages.ts': 'export const DEMO_VILLAGES = [];',
	'/mock/recommendation.ts':
		'export { distanceKm, validatePreferences } from "../utils/preferences";\nexport function demoEnvironment() { return null; }\nexport function recommendDemo() { return { items: [], villages: [], meta: { effectiveWeights: {}, weightMode: "default", ruleVersion: "disabled", excludedInsufficientData: 0, filteredBudget: 0, filteredDistance: 0 } }; }',
	'/mock/rui06-partial-preview.ts':
		'export function buildRui06PartialPreviewResponse(r) { return r; }',
	'/utils/travel-mock.ts':
		'export { readTravel, writeTravel, nextLocalId, saveLocalRecommendationRun } from "./travel-storage";\nexport const DEMO_ACTIVITIES = [];',
};

function stripMockInApiModePlugin(): Plugin {
	return {
		name: 'rural-tourism-strip-mock-in-api-mode',
		enforce: 'pre',
		load(id) {
			const normalized = id.split('?')[0]!.replace(/\\/g, '/');
			for (const [suffix, stub] of Object.entries(API_MODE_MOCK_STUBS)) {
				if (normalized.endsWith(suffix)) return stub;
			}
			return null;
		},
	};
}

export default defineConfig(({ mode }) => {
	const inputDir = process.env.UNI_INPUT_DIR!;
	const platform = process.env.UNI_PLATFORM || '';
	const baseEnv = loadEnv(mode, inputDir, 'VITE_');
	const proxyTarget = (baseEnv.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3000').replace(
		/\/+$/,
		'',
	);

	// HBuilderX 默认用 development 模式；仅微信开发目标读取独立真机配置。
	const useDeviceEnv =
		mode === 'device' ||
		(mode === 'development' &&
			platform === 'mp-weixin' &&
			existsSync(resolve(inputDir, '.env.device.local')));

	const define: Record<string, string> = {
		'import.meta.env.VITE_UNI_PLATFORM': JSON.stringify(platform),
	};

	let resolvedDataSource = mode === 'production' ? 'api' : baseEnv.VITE_DATA_SOURCE || 'mock';
	if (useDeviceEnv) {
		const env = loadEnv('device', inputDir, 'VITE_');
		const resolvedApiBaseUrl = resolveDeviceApiBaseUrl(env.VITE_API_BASE_URL, {
			allowLoopbackFallback: mode === 'development',
		});
		define['import.meta.env.VITE_API_BASE_URL'] = JSON.stringify(resolvedApiBaseUrl);
		for (const key of ['VITE_DATA_SOURCE', 'VITE_AUTH_MODE', 'VITE_NETWORK_DEBUG']) {
			if (env[key] !== undefined) define[`import.meta.env.${key}`] = JSON.stringify(env[key]);
		}
		if (env.VITE_DATA_SOURCE) resolvedDataSource = env.VITE_DATA_SOURCE;
		console.info(`[mini-program] mp-weixin API baseURL: ${resolvedApiBaseUrl}`);
	}

	const plugins: PluginOption[] = [uni()];
	if (resolvedDataSource === 'api') {
		plugins.push(stripMockInApiModePlugin());
	}
	if (mode !== 'production' && platform === 'mp-weixin') {
		plugins.push(safeUniConsoleSocketPlugin());
	}

	return {
		define,
		plugins,
		server: {
			proxy: {
				// 使用独立前缀 /__api 代理后端 REST 接口，避免拦截前端根目录 mini-program/api/*.ts 源码模块。
				'/__api': {
					target: proxyTarget,
					changeOrigin: true,
					rewrite: (pathname) => pathname.replace(/^\/__api/, '/api'),
				},
			},
		},
		resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
	};
});
