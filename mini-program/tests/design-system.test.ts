import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import sass from 'sass';
import {
	RUI_ICON_REGISTRY,
	resolveRuiIconPath,
	resolveRuiIconStem,
	type RuiIconName,
} from '../utils/design-system/icon-registry';

const miniRoot = fileURLToPath(new URL('../', import.meta.url));
const iconRoot = path.join(miniRoot, 'static/ui/icons');
const illustrationRoot = path.join(miniRoot, 'static/ui/illustrations');

function contrastRatio(foreground: string, background: string): number {
	const luminance = (hexValue: string) => {
		const channels = normalizeHex(hexValue)
			.slice(1)
			.match(/.{2}/g)!
			.map((channel) => Number.parseInt(channel, 16) / 255)
			.map((channel) =>
				channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
			);
		return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
	};
	const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
	return (values[0] + 0.05) / (values[1] + 0.05);
}

function normalizeHex(value: string): string {
	const hex = value.trim().toLowerCase();
	if (/^#[0-9a-f]{3}$/.test(hex)) {
		return `#${[...hex.slice(1)].map((digit) => `${digit}${digit}`).join('')}`;
	}
	return hex;
}

test('RUI-01 core Sass tokens compile with accessible contrast on surface', () => {
	const output = sass.compile(path.join(miniRoot, 'styles/design-system.scss')).css;
	const colorVariables = Object.fromEntries(
		[...output.matchAll(/--rui-color-([\w-]+):\s*([^;]+);/g)].map((match) => [
			match[1],
			match[2],
		]),
	);
	for (const token of [
		'text-primary',
		'text-secondary',
		'text-muted',
		'success',
		'warning',
		'error',
	]) {
		assert.ok(
			contrastRatio(colorVariables[token], colorVariables['surface']) >= 4.5,
			`${token} contrast on white`,
		);
	}
	assert.ok(
		contrastRatio(colorVariables['text-secondary'], colorVariables['background']) >= 4.5,
	);
});

test('RUI icon registry resolves all pre-colored runtime assets and supports safe tone fallback', () => {
	const stems = [
		...new Set(Object.values(RUI_ICON_REGISTRY).flatMap((tones) => Object.values(tones))),
	].sort();
	const files = readdirSync(iconRoot).sort();
	assert.deepEqual(files, stems.map((stem) => `${stem}-72.png`).sort());
	for (const file of files) {
		const png = readFileSync(path.join(iconRoot, file));
		assert.equal(png.readUInt32BE(16), 72, `${file} width`);
		assert.equal(png.readUInt32BE(20), 72, `${file} height`);
	}
	assert.equal(resolveRuiIconStem('search', 'brand'), 'search-green');
	assert.equal(resolveRuiIconStem('clear', 'brand'), 'close-gray');
	assert.equal(resolveRuiIconPath('forward', 'muted'), '/static/ui/icons/chevron-right-gray-72.png');
	assert.throws(() => resolveRuiIconStem('bad-name' as RuiIconName), /Unknown RUI icon/);
});

test('RUI runtime asset tree contains only registered 72px icons and active illustrations', () => {
	assert.deepEqual(readdirSync(illustrationRoot).sort(), ['village-placeholder.png']);
	for (const file of readdirSync(illustrationRoot)) {
		assert.ok(
			readFileSync(path.join(illustrationRoot, file)).length > 0,
			`${file} is not empty`,
		);
	}
});

test('RUI development preview is isolated from production routes and business APIs', () => {
	const pages = JSON.parse(readFileSync(path.join(miniRoot, 'pages.json'), 'utf8')) as {
		pages?: Array<{ path: string }>;
		subPackages?: Array<{ pages?: Array<{ path: string }> }>;
	};
	const routes = [
		...(pages.pages ?? []).map((page) => page.path),
		...(pages.subPackages ?? []).flatMap((pack) => (pack.pages ?? []).map((page) => page.path)),
	];
	assert.ok(routes.every((route) => !route.includes('design-system')));
});
