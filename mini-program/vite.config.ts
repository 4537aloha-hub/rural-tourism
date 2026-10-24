import { fileURLToPath, URL } from 'node:url';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';

// Windows 下 uni 静态资源复制器需要绝对目录；仍读取原 HBuilderX 工程。
process.env.UNI_INPUT_DIR = fileURLToPath(new URL('.', import.meta.url));
if (process.env.UNI_OUTPUT_DIR) process.env.UNI_OUTPUT_DIR = resolve(process.env.UNI_OUTPUT_DIR);

export default defineConfig(({ mode }) => {
	// HBuilderX 默认用 development 模式；仅微信开发目标读取独立真机配置。
	const useDeviceEnv =
		mode === 'device' ||
		(mode === 'development' &&
			process.env.UNI_PLATFORM === 'mp-weixin' &&
			existsSync(resolve(process.env.UNI_INPUT_DIR!, '.env.device.local')));
	const define: Record<string, string> = {};
	if (useDeviceEnv) {
		const env = loadEnv('device', process.env.UNI_INPUT_DIR!, 'VITE_');
		const url = new URL(env.VITE_API_BASE_URL || 'http://127.0.0.1:3000/api');
		if (
			!['http:', 'https:'].includes(url.protocol) ||
			['localhost', '[::1]', '0.0.0.0'].includes(url.hostname) ||
			/^127\./.test(url.hostname) ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		) {
			throw new Error(
				'真机模式需要可达的 API 地址：请配置 .env.device.local 的 VITE_API_BASE_URL',
			);
		}
		for (const key of [
			'VITE_API_BASE_URL',
			'VITE_DATA_SOURCE',
			'VITE_AUTH_MODE',
			'VITE_NETWORK_DEBUG',
		]) {
			if (env[key] !== undefined) define[`import.meta.env.${key}`] = JSON.stringify(env[key]);
		}
	}
	return {
		define,
		plugins: [uni()],
		resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
	};
});
