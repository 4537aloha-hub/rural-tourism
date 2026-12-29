import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { searchEmptyPresentation } from '../utils/searchPresentation';

const miniRoot = fileURLToPath(new URL('../', import.meta.url));

test('search empty state distinguishes unfiltered, keyword, category, combined and local-filter results', () => {
	assert.deepEqual(
		searchEmptyPresentation({ keyword: '', tagLabel: null, localFilterNoMatch: false }),
		{
			title: '暂无乡村资料',
			text: '当前没有可展示的乡村。',
			actionLabel: '',
		},
	);
	assert.equal(
		searchEmptyPresentation({ keyword: '  茶山  ', tagLabel: null, localFilterNoMatch: false })
			.title,
		'没有找到相关乡村',
	);
	assert.equal(
		searchEmptyPresentation({ keyword: '', tagLabel: '生态', localFilterNoMatch: false })
			.actionLabel,
		'查看全部乡村',
	);
	assert.equal(
		searchEmptyPresentation({ keyword: '茶山', tagLabel: '生态', localFilterNoMatch: false })
			.title,
		'当前条件下暂无乡村',
	);
	assert.equal(
		searchEmptyPresentation({ keyword: '', tagLabel: null, localFilterNoMatch: true }).title,
		'当前结果不符合筛选条件',
	);
});

test('search route composes the village list layout, sticky filters and real village API', () => {
	const page = readFileSync(miniRoot + '/pages-sub/village/list.vue', 'utf8');
	const homeSearch = readFileSync(miniRoot + '/components/DiscoveryHero.vue', 'utf8');
	const listCard = readFileSync(miniRoot + '/components/VillageListCard.vue', 'utf8');
	assert.match(page, /VillageListCard/);
	assert.match(page, /DetailLineIcon/);
	assert.match(page, /position:\s*sticky/);
	assert.match(page, /useSessionStore/);
	assert.match(page, /tourismApi/);
	assert.match(page, /tagId:/);
	assert.match(page, /keyword:/);
	assert.match(page, /已展示全部/);
	assert.match(listCard, /:show-placeholder-text="false"/);
	assert.doesNotMatch(listCard, /暂无图片|暂无生态评价/);
	assert.match(homeSearch, /placeholder="搜索乡村、古村或玩法"/);
	assert.equal(page.includes('static/village-search/'), false);
	assert.doesNotMatch(page, /village-search-favorite-ids/);
	assert.doesNotMatch(page, /搜索历史|热门搜索|大家都在搜/);
});

test('horizontal village cards retain the official ContentImage placeholder and image error state', () => {
	const card = readFileSync(miniRoot + '/components/design-system/RuiVillageCard.vue', 'utf8');
	assert.match(card, /<ContentImage/);
	assert.match(card, /static\/ui/);
	assert.match(card, /show-placeholder-text/);
	assert.match(card, /rui-village-card--horizontal/);
});

test('RUI-07-R keeps the shared list compact and preserves horizontal card layout contracts', () => {
	const page = readFileSync(miniRoot + '/pages-sub/village/list.vue', 'utf8');
	const card = readFileSync(miniRoot + '/components/design-system/RuiVillageCard.vue', 'utf8');
	assert.doesNotMatch(page, /输入乡村名称或特色，也可以按分类浏览|按特色探索/);
	assert.match(page, /font-size: 32rpx/);
	assert.match(page, /list-category-fade/);
	assert.match(page, /价格升序/);
	assert.match(page, /label: '价格从低到高'/);
	assert.match(card, /rui-village-card__horizontal-title-row/);
	assert.match(card, /rui-village-card__horizontal-favorite/);
	assert.match(card, /rui-village-card__horizontal-eco-empty/);
	assert.match(card, /grid-template-columns: 200rpx minmax\(0, 1fr\)/);
	assert.match(card, /height: 160rpx/);
	assert.doesNotMatch(card, /transform: scale\(0\.76\)/);
});
