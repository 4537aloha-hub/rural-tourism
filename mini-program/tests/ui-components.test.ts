import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
	canActivateRuiButton,
	canRunRuiFeedbackAction,
	normalizeRuiSearchQuery,
	readRuiTextInput,
	validRuiDisplayScore,
	visibleRuiEcoMetrics,
	visibleRuiInfoItems,
} from '../utils/ui-components/presentation';
import {
	RUI_ICON_REGISTRY,
	isRuiIconName,
	tryResolveRuiIconPath,
} from '../utils/design-system/icon-registry';

const miniRoot = fileURLToPath(new URL('../', import.meta.url));

test('RUI button and feedback actions stay inert while disabled or loading', () => {
	assert.equal(canActivateRuiButton(), true);
	assert.equal(canActivateRuiButton(true), false);
	assert.equal(canActivateRuiButton(false, true), false);
	assert.equal(canRunRuiFeedbackAction('empty'), true);
	assert.equal(canRunRuiFeedbackAction('error'), true);
	assert.equal(canRunRuiFeedbackAction('loading'), false);
	assert.equal(canRunRuiFeedbackAction('hidden'), false);
	assert.equal(canRunRuiFeedbackAction('error', true), false);
});

test('RUI display scores preserve valid zero and reject malformed values without inventing scores', () => {
	assert.equal(validRuiDisplayScore(0), 0);
	assert.equal(validRuiDisplayScore(86.5), 86.5);
	assert.equal(validRuiDisplayScore(-1), null);
	assert.equal(validRuiDisplayScore(101), null);
	assert.equal(validRuiDisplayScore(Number.NaN), null);
	assert.equal(validRuiDisplayScore(null), null);
	assert.deepEqual(
		visibleRuiEcoMetrics([
			{ key: 'air', label: '空气环境', score: 82 },
			{ key: 'water', label: '水环境', score: null },
			{ key: 'soil', label: '土壤环境', score: 0 },
		]),
		[
			{ key: 'air', label: '空气环境', score: 82 },
			{ key: 'soil', label: '土壤环境', score: 0 },
		],
	);
});

test('RUI search accepts H5 and uni-app input event shapes and trims submitted queries only', () => {
	assert.equal(readRuiTextInput({ detail: { value: '  村庄  ' } }), '  村庄  ');
	assert.equal(readRuiTextInput({ target: { value: '搜索词' } }), '搜索词');
	assert.equal(readRuiTextInput({ detail: { value: 12 } }), '');
	assert.equal(readRuiTextInput(null), '');
	assert.equal(normalizeRuiSearchQuery('  江南水乡  '), '江南水乡');
});

test('RUI info grid removes absent values, preserves zero, and exposes only meaningful items', () => {
	assert.deepEqual(
		visibleRuiInfoItems([
			{ key: 'season', label: '季节', value: '春、秋' },
			{ key: 'hours', label: '时间', value: null },
			{ key: 'distance', label: '距离', value: 0 },
			{ key: 'cost', label: '费用', value: '   ' },
		]),
		[
			{ key: 'season', label: '季节', value: '春、秋' },
			{ key: 'distance', label: '距离', value: 0 },
		],
	);
});

test('registered RUI icon paths exist and invalid runtime names resolve safely', () => {
	const stems = new Set(
		Object.values(RUI_ICON_REGISTRY).flatMap((variants) => Object.values(variants)),
	);
	for (const stem of stems) {
		assert.equal(
			readFileSync(path.join(miniRoot, 'static/ui/icons', `${stem}-72.png`)).length > 0,
			true,
			`Missing registered RUI icon asset: ${stem}-72.png`,
		);
	}
	assert.equal(isRuiIconName('clear'), true);
	assert.equal(isRuiIconName('not-registered'), false);
	assert.equal(tryResolveRuiIconPath('not-registered'), null);
});

test('public presentation components contain no business request or domain-store dependency', () => {
	const components = [
		'RuiButton.vue',
		'RuiFavoriteButton.vue',
		'RuiSearchBar.vue',
		'RuiVillageCard.vue',
		'RuiEcologyCard.vue',
		'RuiListItem.vue',
		'RuiBottomActionBar.vue',
	];
	for (const name of components) {
		const source = readFileSync(path.join(miniRoot, 'components/design-system', name), 'utf8');
		assert.doesNotMatch(
			source,
			/uni\.request|fetch\s*\(|useSessionStore|toggleFavorite|openVillage/,
		);
	}
	const ecologyCard = readFileSync(
		path.join(miniRoot, 'components/design-system/RuiEcologyCard.vue'),
		'utf8',
	);
	assert.match(ecologyCard, /\.rui-ecology-card__note\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;/s);
	const villageCard = readFileSync(
		path.join(miniRoot, 'components/design-system/RuiVillageCard.vue'),
		'utf8',
	);
	assert.match(villageCard, /v-if="\$slots\.details"[\s\S]*<slot name="details"\s*\/>/);
	assert.match(villageCard, /:show-placeholder-text="!village\.cover"/);
	const recommendCard = readFileSync(
		path.join(miniRoot, 'components/RecommendVillageCard.vue'),
		'utf8',
	);
	assert.match(recommendCard, /<RuiVillageCard[\s\S]*<template #details>/);
	assert.match(recommendCard, /class="recommend-card-score__label">推荐参考/);
	assert.match(recommendCard, /class="recommend-card-score__value">\{\{ matchScore \}\} 分/);
	assert.doesNotMatch(recommendCard, /tone="accent"/);
	assert.match(recommendCard, /尚未设置兴趣，按综合条件推荐/);
	assert.match(recommendCard, /\{\{ reasonSummary \}\}/);
	assert.doesNotMatch(recommendCard, /% 匹配|匹配度/);
});
