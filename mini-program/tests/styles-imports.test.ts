import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { preprocessCSS, resolveConfig } from 'vite';
import { parse } from 'vue/compiler-sfc';

const root = fileURLToPath(new URL('../', import.meta.url));
const injected = readFileSync(new URL('../uni.scss', import.meta.url), 'utf8');

test('11R-A样式路径：重现项目目录外启动时相对注入路径失效', async () => {
	const previous = process.cwd();
	try {
		// HBuilderX 的启动目录不保证是小程序根目录，不能依赖 Sass 的 cwd 回退。
		process.chdir(tmpdir());
		const config = await resolveConfig({ root, configFile: false }, 'build');
		const oldInjection = injected.replace('@/styles/tokens.scss', './styles/tokens');
		await assert.rejects(
			preprocessCSS(
				`${oldInjection}\n.probe { color: $uni-color-primary; }`,
				`${root}pages-sub/activity/detail.vue.scss`,
				config,
			),
			/Can't find stylesheet to import/,
		);
	} finally {
		process.chdir(previous);
	}
});

test('11R-A样式路径：根别名注入兼容主页面、分包和组件且不冲突命名空间', async () => {
	const previous = process.cwd();
	try {
		process.chdir(tmpdir());
		const config = await resolveConfig(
			{
				root,
				configFile: false,
				resolve: { alias: { '@': root } },
				css: { preprocessorOptions: { scss: { additionalData: injected } } },
			},
			'build',
		);
		for (const path of [
			'pages/index/index.vue',
			'pages-sub/activity/detail.vue',
			'components/VillageCard.vue',
		]) {
			const filename = new URL(`../${path}`, import.meta.url);
			const { descriptor } = parse(readFileSync(filename, 'utf8'));
			const style = descriptor.styles.find((entry) => entry.lang === 'scss')?.content ?? '';
			const result = await preprocessCSS(
				`${style}\n.probe { color: $uni-color-primary; }`,
				`${fileURLToPath(filename)}.scss`,
				config,
			);
			assert.match(result.code, /#24533e/i, path);
		}
	} finally {
		process.chdir(previous);
	}
});
