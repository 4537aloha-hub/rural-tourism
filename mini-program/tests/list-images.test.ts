import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createRenderer, defineComponent, h, nextTick, reactive, type Component } from 'vue';
import { parse, compileScript } from 'vue/compiler-sfc';
import ts from 'typescript';
import { DEMO_VILLAGES } from '../mock/villages';
import { ApiError } from '../utils/request';
import { defaultPreferences } from '../config/tourism';
import { PAGE_SNAPSHOT_TTL_MS } from '../utils/requestContext';
import { recommendDemo } from '../mock/recommendation';
import type { Preferences, SortMode, Village } from '../types/tourism';

// 实际SFC的内存宿主；不请求网络，不模拟微信图片解码或原生滚动几何。
function component(
	path: string,
	overrides: Record<string, unknown> = {},
	platform: 'MP-WEIXIN' | 'H5' = 'MP-WEIXIN',
) {
	const filename = fileURLToPath(new URL(path, import.meta.url));
	// 与uni构建一致地保留目标平台分支，避免把微信定位和H5降级同时执行。
	const source = readFileSync(filename, 'utf8').replace(
		/^[\t ]*(?:\/\/|<!--) #if(n?)def MP-WEIXIN(?: -->)?\r?\n([\s\S]*?)^[\t ]*(?:\/\/|<!--) #endif(?: -->)?[\t ]*$/gm,
		(_all, inverse: string, body: string) =>
			(platform === 'MP-WEIXIN') !== !!inverse ? body : '',
	);
	const { descriptor } = parse(source, { filename });
	const script = compileScript(descriptor, {
		id: '9b-test',
		inlineTemplate: true,
		templateOptions: {
			compilerOptions: {
				isCustomElement: (tag) =>
					[
						'image',
						'view',
						'text',
						'button',
						'input',
						'scroll-view',
						'cover-view',
						'cover-image',
					].includes(tag),
			},
		},
	});
	const code = ts.transpileModule(script.content, {
		compilerOptions: {
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.CommonJS,
			esModuleInterop: true,
		},
	}).outputText;
	const localRequire = createRequire(filename);
	const stub = defineComponent({
		inheritAttrs: false,
		setup:
			(_props, { attrs }) =>
			() =>
				h('stub', attrs),
	});
	const result = { exports: {} as Record<string, unknown> };
	new Function('require', 'module', 'exports', code)(
		(name: string) => {
			if (name in overrides) return overrides[name];
			if (name.endsWith('/pageScope')) {
				const helperPath = localRequire.resolve(name),
					helper = { exports: {} };
				const source = ts.transpileModule(readFileSync(helperPath, 'utf8'), {
					compilerOptions: {
						target: ts.ScriptTarget.ES2022,
						module: ts.ModuleKind.CommonJS,
						esModuleInterop: true,
					},
				}).outputText;
				const helperRequire = createRequire(helperPath);
				new Function('require', 'module', 'exports', source)(
					(dependency: string) =>
						dependency === '@dcloudio/uni-app'
							? (overrides[dependency] ?? {})
							: helperRequire(dependency),
					helper,
					helper.exports,
				);
				return helper.exports;
			}
			if (name === 'vue') return { ...localRequire(name), vModelText: {}, vShow: {} };
			return name.endsWith('.vue') ? stub : localRequire(name);
		},
		result,
		result.exports,
	);
	return result.exports.default as Component;
}
interface Node {
	type: string;
	text: string;
	props: Record<string, unknown>;
	children: Node[];
	parent: Node | null;
}
const node = (type: string, text = ''): Node => ({
	type,
	text,
	props: {},
	children: [],
	parent: null,
});
function mount(component: Component, props: Record<string, unknown> = {}) {
	const root = node('root');
	const renderer = createRenderer<Node, Node>({
		createElement: (tag) => node(tag),
		createText: (text) => node('#text', text),
		createComment: (text) => node('#comment', text),
		setText: (target, text) => {
			target.text = text;
		},
		setElementText: (target, text) => {
			target.text = text;
			target.children = [];
		},
		patchProp: (target, key, _old, value) => {
			target.props[key] = value;
		},
		parentNode: (target) => target.parent,
		nextSibling: (target) =>
			target.parent?.children[target.parent.children.indexOf(target) + 1] ?? null,
		insert: (target, parent, anchor) => {
			if (target.parent)
				target.parent.children.splice(target.parent.children.indexOf(target), 1);
			const index = anchor ? parent.children.indexOf(anchor) : -1;
			if (index < 0) parent.children.push(target);
			else parent.children.splice(index, 0, target);
			target.parent = parent;
		},
		insertStaticContent: (content, parent, anchor) => {
			const target = node('#static', content.replace(/<[^>]*>/g, ''));
			const index = anchor ? parent.children.indexOf(anchor) : -1;
			if (index < 0) parent.children.push(target);
			else parent.children.splice(index, 0, target);
			target.parent = parent;
			return [target, target];
		},
		remove: (target) => {
			if (target.parent)
				target.parent.children.splice(target.parent.children.indexOf(target), 1);
			target.parent = null;
		},
	});
	const app = renderer.createApp({ render: () => h(component, props) });
	for (const tag of ['scroll-view', 'picker', 'map'])
		app.component(
			tag,
			defineComponent({
				setup:
					(_props, { slots }) =>
					() =>
						h(tag, null, slots.default?.()),
			}),
		);
	app.mount(root);
	return { root, close: () => app.unmount() };
}
const nodes = (root: Node): Node[] => [root, ...root.children.flatMap(nodes)];
const text = (root: Node) =>
	nodes(root)
		.filter((n) => n.type !== '#comment')
		.map((n) => n.text)
		.join('');
async function flush() {
	for (let i = 0; i < 12; i++) await Promise.resolve();
	await nextTick();
}

test('11R-B发现页：搜索与四类入口沿用原导航，未加载风景时不遮挡缺图状态', async () => {
	const navigation: unknown[][] = [];
	const hooks = pageHooks();
	const ui = mount(
		component('../pages/index/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': {
				useSessionStore: () =>
					reactive({
						authRevision: 0,
						preferences: defaultPreferences(),
						ensureReady: async () => {},
					}),
			},
			'../../utils/navigation': {
				explore: (...args: unknown[]) => navigation.push(args),
				openPreferences: () => navigation.push(['preferences']),
				openVillageList: (keyword: string) => navigation.push(['list', keyword]),
			},
		}),
	);
	try {
		const hero = nodes(ui.root).find((n) => typeof n.props.onSearch === 'function')!;
		(hero.props['onUpdate:modelValue'] as (value: string) => void)('  茶山  ');
		await flush();
		assert.equal(hero.props.modelValue, '  茶山  ');
		(hero.props.onSearch as (value: string) => void)('茶山');
		for (const label of ['生态自然', '乡间小住', '亲子时光', '田园采摘']) {
			const button = nodes(ui.root).find((n) => n.type === 'button' && text(n) === label)!;
			(button.props.onClick as () => void)();
		}
		assert.deepEqual(navigation, [
			['list', '茶山'],
			['', 1],
			['', 3],
			['', 5],
			['', 7],
		]);
		assert.doesNotMatch(text(ui.root), /生态好去处|浏览全部乡村|COUNTRYSIDE/);
	} finally {
		ui.close();
	}
});

test('指定发现图：单一搜索入口与失败状态保留功能，不显示假状态栏', async () => {
	const searches: (string | undefined)[] = [];
	const props = reactive({
		modelValue: '',
		'onUpdate:modelValue': (value: string) => {
			props.modelValue = value;
		},
		onSearch: (value?: string) => searches.push(value),
	});
	const ui = mount(
		component('../components/DiscoveryHero.vue', {
			'./design-system/RuiSearchBar.vue': component(
				'../components/design-system/RuiSearchBar.vue',
			),
		}),
		props,
	);
	try {
		const input = () => nodes(ui.root).find((n) => n.type === 'input')!;
		assert.equal(input().props.placeholder, '搜索乡村、古村或玩法');
		(input().props.onInput as (event: { detail: { value: string } }) => void)({
			detail: { value: '  茶山  ' },
		});
		await flush();
		(input().props.onConfirm as () => void)();
		assert.deepEqual(searches, ['茶山']);
		const search = nodes(ui.root).find((n) => n.props['aria-label'] === '确认搜索')!;
		(search.props.onClick as () => void)();
		assert.deepEqual(searches, ['茶山', '茶山']);
		const image = nodes(ui.root).find((n) => n.props.src === '/static/images/hero-village-real.jpg')!;
		(image.props.onLoad as () => void)();
		await flush();
		assert.match(text(ui.root), /获取位置失败/);
		assert.doesNotMatch(text(ui.root), /金华/);
		assert.doesNotMatch(text(ui.root), /AI 示意/);
		assert.doesNotMatch(text(ui.root), /9:41/);
		(image.props.onError as () => void)();
		await flush();
		assert.doesNotMatch(text(ui.root), /AI 示意/);
		assert.ok(input());
	} finally {
		ui.close();
	}
});

test('指定发现图：生态分保留一位显示的约字，优选看原分，缺失及演示混入不显示假分', async () => {
	const props = reactive({
		village: structuredClone(DEMO_VILLAGES[0]!),
		saved: false,
		busy: false,
	});
	props.village.environment.totalScore = 89.99985;
	const ui = mount(component('../components/DiscoveryVillageCard.vue'), props);
	const score = () =>
		nodes(ui.root).find((n) => String(n.props.class).split(' ').includes('discovery-score'))!;
	try {
		assert.equal(text(score()), '90.0');
		assert.match(text(ui.root), /演示生态评分/);
		assert.doesNotMatch(text(ui.root), /生态优选/);
		props.village.environment.totalScore = 90;
		await flush();
		assert.match(text(ui.root), /演示生态评分/);
		assert.doesNotMatch(text(ui.root), /生态优选/);
		props.village.environment.totalScore = 0;
		await flush();
		assert.equal(text(score()), '0.0');
		props.village.environment.totalScore = null;
		await flush();
		assert.equal(
			nodes(ui.root).some((n) =>
				String(n.props.class).split(' ').includes('discovery-score'),
			),
			false,
		);
		assert.match(text(ui.root), /暂无生态评价/);
		const rating = nodes(ui.root).find((n) => n.props.class === 'discovery-rating')!;
		assert.match(text(rating), /暂无生态评价/);
		props.village.environment.totalScore = 90;
		props.village.sourceType = 'manual';
		await flush();
		assert.equal(
			nodes(ui.root).some((n) =>
				String(n.props.class).split(' ').includes('discovery-score'),
			),
			false,
		);
		assert.match(text(ui.root), /暂无生态评价/);
		const image = nodes(ui.root).find((n) => n.props.src === props.village.cover)!;
		(image.props.onError as () => void)();
		await flush();
		assert.doesNotMatch(text(ui.root), /AI 示意/);
	} finally {
		ui.close();
	}
});

test('UI-02A首页卡片：完整有效生态资料展示真实评分且不带演示标识', async () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	village.environment.status = 'complete';
	village.environment.missingItems = [];
	village.environment.totalScore = 86.5;
	const ui = mount(component('../components/DiscoveryVillageCard.vue'), {
		village,
		saved: false,
		busy: false,
	});
	try {
		assert.ok(
			nodes(ui.root).some(
				(n) =>
					String(n.props.class).split(' ').includes('discovery-score') &&
					text(n) === '86.5',
			),
		);
		assert.doesNotMatch(text(ui.root), /演示生态评分|演示已隔离/);
	} finally {
		ui.close();
	}
});

test('UI-02A首页卡片：部分生态数据缺失时保留一次状态且不补零', async () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	village.environment.status = 'insufficient-data';
	village.environment.totalScore = null;
	const missingKey = Object.keys(
		village.environment.scores,
	)[0] as keyof typeof village.environment.scores;
	village.environment.scores[missingKey] = null;
	village.environment.missingItems = [missingKey];
	const ui = mount(component('../components/DiscoveryVillageCard.vue'), {
		village,
		saved: false,
		busy: false,
	});
	try {
		assert.ok(
			!nodes(ui.root).some((n) =>
				String(n.props.class).split(' ').includes('discovery-score'),
			),
		);
		assert.equal((text(ui.root).match(/暂无生态评价/g) ?? []).length, 1);
		assert.doesNotMatch(text(ui.root), /(?:^|\s)0\.0(?:\s|$)/);
	} finally {
		ui.close();
	}
});

test('RUI-03首页卡片：新版展示映射与旧收藏/详情业务回调保持连接', async () => {
	const village = DEMO_VILLAGES[0]!;
	const session = reactive({
		preferences: defaultPreferences(),
		favoriteIds: [] as number[],
		pendingFavorites: [] as number[],
		toggleFavorite: async (id: number) => {
			session.favoriteIds.push(id);
			return true;
		},
	});
	const global = globalThis as unknown as { uni: typeof uni };
	const before = global.uni;
	global.uni = { showToast: () => {} } as unknown as typeof uni;
	const opened: number[] = [];
	const ui = mount(
		component('../components/VillageCard.vue', {
			'../stores/session': { useSessionStore: () => session },
			'../stores/comparison': {
				useComparisonStore: () => ({ entries: [], toggle: () => '' }),
			},
			'../utils/navigation': { openVillage: (id: number) => opened.push(id) },
		}),
		{ village, presentation: 'home' },
	);
	try {
		const child = () => nodes(ui.root).find((n) => typeof n.props.onFavorite === 'function')!;
		assert.equal((child().props.village as { name: string }).name, village.name);
		assert.equal(
			(child().props.village as { ecology: { label: string } }).ecology.label,
			'演示生态评分',
		);
		assert.equal(child().props.saved, false);
		await (child().props.onFavorite as () => Promise<void>)();
		await flush();
		assert.equal(child().props.saved, true);
		(child().props.onOpen as () => void)();
		assert.deepEqual(opened, [village.id]);
	} finally {
		ui.close();
		global.uni = before;
	}
});

test('UI-02A首页卡片：收藏图标两种状态可见，无图时显示自然插画且收藏操作保留', async () => {
	const favorites: number[] = [];
	const village = structuredClone(DEMO_VILLAGES[0]!);
	const props = reactive({
		village,
		saved: false,
		busy: false,
		onFavorite: () => favorites.push(village.id),
	});
	const image = component('../components/ContentImage.vue');
	const card = component('../components/DiscoveryVillageCard.vue', {
		'./ContentImage.vue': image,
	});
	const ui = mount(card, props);
	try {
		const favorite = () => nodes(ui.root).find((n) => n.type === 'button')!;
		const icon = () =>
			nodes(ui.root).find(
				(n) =>
					n.type === 'image' && String(n.props.src).includes('/static/discovery/heart'),
			)!;
		assert.equal(favorite().props['aria-pressed'], false);
		assert.equal(icon().props.src, '/static/discovery/heart.png');

		props.village.cover = '';
		await flush();
		assert.match(text(ui.root), /暂无图片/);
		assert.ok(
			nodes(ui.root).some((n) => String(n.props.class).includes('placeholder-landscape')),
		);
		assert.equal(favorite().props['aria-pressed'], false);

		(favorite().props.onClick as (event: unknown) => void)({
			stopPropagation() {},
			preventDefault() {},
		});
		assert.deepEqual(favorites, [props.village.id]);
		props.saved = true;
		await flush();
		assert.equal(favorite().props['aria-pressed'], true);
		assert.equal(icon().props.src, '/static/discovery/heart-active.png');
	} finally {
		ui.close();
	}
});

test('11R-B推荐页：重复选中不请求，切换沿用返回顺序，搜索和规则展开不发请求', async () => {
	const hooks = pageHooks();
	const calls: SortMode[] = [];
	const session = reactive({
		authRevision: 0,
		preferences: defaultPreferences(),
		ensureReady: async () => {},
		discovery: null,
	});
	const villages = DEMO_VILLAGES.slice(0, 3);
	const ui = mount(
		component('../pages/recommend/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': { useSessionStore: () => session },
			'../../api/tourism': {
				DATA_SOURCE: 'mock',
				tourismApi: {
					recommend: async (_preferences: Preferences, sort: SortMode) => {
						calls.push(sort);
						return {
							villages,
							items: (sort === 'distance'
								? []
								: [villages[2]!, villages[0]!, villages[1]!]
							).map((v) => ({
								villageId: v.id,
								distanceKm: 0,
							})),
							meta: { ruleVersion: 'test', excludedInsufficientData: 0 },
						};
					},
				},
			},
		}),
	);
	const sortOption = (label: string) =>
		nodes(ui.root).find((n) => n.props.class === 'recommend-sort' && n.props.label === label)!;
	try {
		hooks.fire('show');
		await flush();
		assert.deepEqual(calls, ['recommended']);
		assert.equal(sortOption('距离最近'), undefined);
		(sortOption('综合推荐').props.onSelect as () => void)();
		await flush();
		assert.equal(calls.length, 1);
		(sortOption('生态最好').props.onSelect as () => void)();
		await flush();
		assert.deepEqual(calls, ['recommended', 'environment']);
		assert.equal(sortOption('生态最好').props.selected, true);
		assert.deepEqual(
			nodes(ui.root)
				.filter((n) => n.props.presentation === 'reference-recommend')
				.map((n) => (n.props.village as { id: number }).id),
			[3, 1, 2],
		);
		const search = nodes(ui.root).find(
			(n) => typeof n.props['onUpdate:modelValue'] === 'function',
		)!;
		(search.props['onUpdate:modelValue'] as (value: string) => void)(villages[0]!.name);
		await flush();
		assert.equal(
			nodes(ui.root).filter((n) => n.props.presentation === 'reference-recommend').length,
			1,
		);
		(search.props['onUpdate:modelValue'] as (value: string) => void)('');
		await flush();
		const notes = nodes(ui.root).find(
			(n) => n.type === 'button' && n.props['aria-label'] === '筛选与推荐范围规则',
		)!;
		(notes.props.onClick as () => void)();
		await flush();
		hooks.fire('show');
		await flush();
		assert.equal(calls.length, 2);
		assert.match(text(ui.root), /推荐范围/);
		assert.match(text(ui.root), /长期旅行偏好/);
		assert.match(text(ui.root), /选择兴趣/);
		assert.doesNotMatch(text(ui.root), /本次结果说明|候选乡村|资料不足未纳入/);
		session.preferences.origin = { longitude: 120, latitude: 30 };
		hooks.fire('show');
		await flush();
		assert.ok(sortOption('距离最近'));
		(sortOption('距离最近').props.onSelect as () => void)();
		await flush();
		assert.equal(calls.at(-1), 'distance');
		assert.equal(sortOption('距离最近').props.selected, true);
		assert.equal(sortOption('距离最近').props.disabled, true);
	} finally {
		ui.close();
	}
});

test('指定推荐图：使用公共乡村卡片并区分推荐分、生态评分与真实费用', async () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	const preferences = defaultPreferences();
	const recommendation = recommendDemo([village], preferences, 'recommended').items[0]!;
	let favorites = 0;
	const props = reactive({
		village,
		recommendation,
		preferences,
		saved: false,
		busy: false,
		compared: false,
		onFavorite: () => {
			favorites++;
		},
	});
	const ui = mount(component('../components/RecommendVillageCard.vue'), props);
	const card = () =>
		nodes(ui.root).find((n) => n.props.village && n.props.variant === 'featured')!;
	const cardData = () =>
		card().props.village as {
			price: { value: string; meaning: string } | null;
			ecology: { status: string; score?: number; label?: string };
			cover: string | null;
		};
	try {
		assert.equal(cardData().price!.value, `¥${village.averageCost}`);
		assert.equal(cardData().price!.meaning, '人均示例');
		assert.equal(cardData().ecology.status, 'rated');
		assert.equal(cardData().ecology.score, village.environment.totalScore);
		assert.equal(Boolean(card().props.saved), false);
		assert.equal(Boolean(card().props['favorite-busy']), false);
		assert.ok(!nodes(ui.root).some((n) => n.props.class === 'recommend-explanation-mask'));
		(card().props.onFavorite as () => void)();
		assert.equal(favorites, 1);
		props.busy = true;
		props.saved = true;
		await flush();
		assert.equal(Boolean(card().props.saved), true);
		assert.equal(Boolean(card().props['favorite-busy']), true);
		props.village.averageCost = null;
		await flush();
		assert.equal(cardData().price, null);
		props.village.averageCost = 0;
		props.village.environment.totalScore = 89.99985;
		await flush();
		assert.equal(cardData().price!.value, '¥0');
		assert.equal(cardData().ecology.score, 89.99985);
		props.village.environment.totalScore = null;
		await flush();
		assert.equal(cardData().ecology.status, 'missing');
		assert.doesNotMatch(JSON.stringify(cardData().ecology), /0\.0/);
		props.village.environment.totalScore = 90;
		props.village.sourceType = 'manual';
		await flush();
		assert.equal(cardData().ecology.status, 'missing');
		assert.doesNotMatch(JSON.stringify(cardData().ecology), /90/);
		props.village.environment.sourceType = 'manual';
		await flush();
		assert.equal(cardData().ecology.status, 'rated');
		await flush();
		assert.equal(cardData().cover, village.cover);
	} finally {
		ui.close();
	}
});

test('指定推荐图：局部卡片将收藏、详情和对比交回原父组件', async () => {
	const village = DEMO_VILLAGES[0]!;
	const session = reactive({
		preferences: defaultPreferences(),
		favoriteIds: [] as number[],
		pendingFavorites: [] as number[],
		toggleFavorite: async (id: number) => {
			session.favoriteIds.push(id);
			return true;
		},
	});
	const opened: number[] = [],
		compared: number[] = [];
	const global = globalThis as unknown as { uni: typeof uni },
		before = global.uni;
	global.uni = { showToast: () => {} } as unknown as typeof uni;
	const ui = mount(
		component('../components/VillageCard.vue', {
			'../stores/session': { useSessionStore: () => session },
			'../stores/comparison': {
				useComparisonStore: () => ({
					entries: [],
					toggle: (v: Village) => {
						compared.push(v.id);
						return '已加入对比';
					},
				}),
			},
			'../utils/navigation': { openVillage: (id: number) => opened.push(id) },
		}),
		{ village, presentation: 'reference-recommend' },
	);
	try {
		const child = () => nodes(ui.root).find((n) => typeof n.props.onCompare === 'function')!;
		await (child().props.onFavorite as () => Promise<void>)();
		await flush();
		assert.equal(child().props.saved, true);
		(child().props.onOpen as () => void)();
		(child().props.onCompare as () => void)();
		assert.deepEqual(opened, [village.id]);
		assert.deepEqual(compared, [village.id]);
	} finally {
		ui.close();
		global.uni = before;
	}
});

test('指定推荐图：偏好入口沿用原导航，菜单清除分类不改保存偏好且只请求一次', async () => {
	const hooks = pageHooks(),
		calls: Preferences[] = [];
	let edits = 0;
	const preferences = defaultPreferences();
	preferences.tagIds = [3];
	const saved = structuredClone(preferences);
	const session = reactive({
		authRevision: 0,
		preferences,
		ensureReady: async () => {},
		discovery: { keyword: '', tagId: 5 } as { keyword: string; tagId: number } | null,
	});
	const ui = mount(
		component('../pages/recommend/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': { useSessionStore: () => session },
			'../../utils/navigation': {
				openPreferences: () => {
					edits++;
				},
				openVillageList: () => {},
			},
			'../../api/tourism': {
				DATA_SOURCE: 'mock',
				tourismApi: {
					recommend: async (p: Preferences) => {
						calls.push(structuredClone(p));
						return {
							items: [],
							villages: [],
							meta: { excludedInsufficientData: 0, ruleVersion: 'test' },
						};
					},
				},
			},
		}),
	);
	try {
		hooks.fire('show');
		await flush();
		assert.deepEqual(
			calls.map((p) => p.tagIds),
			[[5]],
		);
		assert.equal(session.discovery, null);
		assert.match(text(ui.root), /你的旅行偏好/);
		assert.doesNotMatch(text(ui.root), /让风景，刚好适合你|每一次推荐，都有自己的理由/);
		assert.doesNotMatch(text(ui.root), /匹配乡村|本次推荐基于/);
		const preference = nodes(ui.root).find((n) => n.props.class === 'preference-edit')!;
		(preference.props.onClick as () => void)();
		assert.equal(edits, 1);
		const menu = nodes(ui.root).find((n) => n.props['aria-label'] === '筛选与推荐范围规则')!;
		(menu.props.onClick as () => void)();
		await flush();
		assert.equal(calls.length, 1);
		const clear = nodes(ui.root).find((n) => n.props.class === 'quick-clear')!;
		(clear.props.onClick as () => void)();
		await flush();
		assert.deepEqual(
			calls.map((p) => p.tagIds),
			[[5], [3]],
		);
		assert.deepEqual(session.preferences, saved);

		session.preferences.tagIds = [];
		hooks.fire('show');
		await flush();
		assert.equal(
			nodes(ui.root).find((n) => n.props.class === 'preference-title')?.text,
			'设置旅行偏好',
		);
		assert.equal(
			nodes(ui.root).find((n) => n.props.class === 'preference-copy')?.text,
			'发现更适合你的乡村',
		);
		assert.equal(
			nodes(ui.root).find((n) => n.props.class === 'preference-edit')?.props.label,
			'去设置',
		);
		assert.equal(
			nodes(ui.root).some((n) => n.props.class === 'recommend-subtitle'),
			false,
		);

		session.preferences.tagIds = [4];
		hooks.fire('show');
		await flush();
		assert.equal(
			nodes(ui.root).find((n) => n.props.class === 'preference-title')?.text,
			'你的旅行偏好',
		);
		assert.equal(nodes(ui.root).find((n) => n.props.class === 'preference-copy')?.text, '美食');
	} finally {
		ui.close();
	}
});

test('11R-B生态专题：只引用实际分项，缺失及真实村演示混入不显示分项或等级', async () => {
	const props = reactive({ village: structuredClone(DEMO_VILLAGES[0]!) });
	const ui = mount(component('../components/EcoHighlightCard.vue'), props);
	try {
		assert.match(text(ui.root), /演示分项 · 生态资源/);
		assert.match(text(ui.root), /评价等级/);
		const image = nodes(ui.root).find((n) => n.props.src)!;
		(image.props.onError as () => void)();
		await flush();
		assert.doesNotMatch(text(ui.root), /AI 示意/);
		props.village.sourceType = 'manual';
		await flush();
		assert.doesNotMatch(text(ui.root), /数据不足|生态数据不足/);
		assert.doesNotMatch(text(ui.root), /演示分项|评价等级/);
		props.village.environment.sourceType = 'manual';
		props.village.environment.status = 'insufficient-data';
		props.village.environment.totalScore = null;
		await flush();
		assert.doesNotMatch(text(ui.root), /生态资源.*分/);
	} finally {
		ui.close();
	}
});

test('11R-B推荐页：失败可重试，空结果引导偏好且不重发推荐或改写偏好', async () => {
	const hooks = pageHooks();
	const preferences = defaultPreferences();
	preferences.tagIds = [1];
	const before = structuredClone(preferences);
	const session = reactive({
		authRevision: 0,
		preferences,
		remoteError: '',
		ensureReady: async () => {},
		discovery: null,
	});
	let requests = 0,
		navigations = 0;
	const ui = mount(
		component('../pages/recommend/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': { useSessionStore: () => session },
			'../../utils/navigation': {
				openPreferences: () => {
					navigations++;
				},
				openVillageList: () => {},
			},
			'../../api/tourism': {
				DATA_SOURCE: 'mock',
				tourismApi: {
					recommend: async () => {
						requests++;
						if (requests === 1) throw new Error('测试网络不可用');
						return {
							items: [],
							villages: [],
							meta: { ruleVersion: 'test', excludedInsufficientData: 2 },
						};
					},
				},
			},
		}),
	);
	const feedback = () =>
		nodes(ui.root).find((n) => n.props['empty-title'] === '暂时没有匹配的乡村')!;
	try {
		hooks.fire('show');
		await flush();
		assert.match(String(feedback().props.error), /测试网络不可用/);
		session.remoteError = '账号信息暂时无法同步，请稍后重试。';
		await flush();
		assert.doesNotMatch(text(ui.root), /账号信息暂时无法同步/);
		session.remoteError = '';
		await flush();
		(feedback().props.onAction as () => void)();
		await flush();
		assert.equal(requests, 2);
		assert.equal(feedback().props.empty, true);
		(feedback().props.onAction as () => void)();
		await flush();
		assert.equal(navigations, 1);
		hooks.fire('show');
		await flush();
		assert.equal(requests, 2);
		assert.deepEqual(preferences, before);
	} finally {
		ui.close();
	}
});

test('RUI-06 推荐搜索无匹配与推荐接口空结果分别展示，清除关键词只恢复当前结果', async () => {
	const hooks = pageHooks();
	const preferences = defaultPreferences();
	const villages = DEMO_VILLAGES.slice(0, 1);
	const item = recommendDemo(villages, preferences, 'recommended').items[0]!;
	let returnEmpty = false;
	let emptyReason: 'condition' | 'insufficient' | 'none' = 'condition';
	let calls = 0;
	let villageListOpens = 0;
	const ui = mount(
		component('../pages/recommend/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': {
				useSessionStore: () =>
					reactive({
						authRevision: 0,
						preferences,
						ensureReady: async () => {},
						discovery: null,
					}),
			},
			'../../utils/navigation': {
				openPreferences: () => {},
				openVillageList: () => villageListOpens++,
			},
			'../../api/tourism': {
				DATA_SOURCE: 'mock',
				tourismApi: {
					recommend: async () => {
						calls++;
						return {
							items: returnEmpty ? [] : [item],
							villages,
							meta: {
								totalCandidates: emptyReason === 'none' ? 0 : 1,
								totalEligible: returnEmpty ? 0 : 1,
								excludedInsufficientData:
									returnEmpty && emptyReason === 'insufficient' ? 1 : 0,
								filteredBudget: returnEmpty && emptyReason === 'condition' ? 1 : 0,
								filteredDistance: 0,
								ruleVersion: 'test',
							},
						};
					},
				},
			},
		}),
	);
	const feedback = () => nodes(ui.root).find((n) => n.props['empty-title'] !== undefined)!;
	try {
		hooks.fire('show');
		await flush();
		const search = nodes(ui.root).find(
			(n) => typeof n.props['onUpdate:modelValue'] === 'function',
		)!;
		(search.props['onUpdate:modelValue'] as (value: string) => void)('no-match');
		await flush();
		assert.equal(feedback().props['empty-title'], '没有找到匹配的乡村');
		assert.match(String(feedback().props['empty-text']), /清除关键词/);
		assert.equal(feedback().props['action-text'], '清除关键词');
		(feedback().props.onAction as () => void)();
		await flush();
		assert.equal(calls, 1);
		assert.equal(
			nodes(ui.root).filter((n) => n.props.presentation === 'reference-recommend').length,
			1,
		);

		returnEmpty = true;
		const ecoSort = nodes(ui.root).find(
			(n) => n.props.class === 'recommend-sort' && n.props.label === '生态最好',
		)!;
		(ecoSort.props.onSelect as () => void)();
		await flush();
		assert.equal(feedback().props['empty-title'], '暂时没有匹配的乡村');
		assert.match(String(feedback().props['empty-text']), /旅行条件与可推荐资料暂不匹配/);
		assert.equal(feedback().props['action-text'], '调整偏好');
		assert.equal(calls, 2);

		emptyReason = 'insufficient';
		const resourceSort = nodes(ui.root).find(
			(n) => n.props.class === 'recommend-sort' && n.props.label === '资源评分',
		)!;
		(resourceSort.props.onSelect as () => void)();
		await flush();
		assert.match(
			String(feedback().props['empty-text']),
			/当前可用资料不足，暂时无法提供可靠的推荐结果/,
		);
		assert.doesNotMatch(String(feedback().props['empty-text']), /不会按 0 值处理/);

		emptyReason = 'none';
		const priceSort = nodes(ui.root).find(
			(n) => n.props.class === 'recommend-sort' && n.props.label === '价格最低',
		)!;
		(priceSort.props.onSelect as () => void)();
		await flush();
		assert.match(String(feedback().props['empty-text']), /暂无可参与推荐的乡村资料/);
		assert.equal(feedback().props['action-text'], '查看全部乡村');
		(feedback().props.onAction as () => void)();
		assert.equal(villageListOpens, 1);
	} finally {
		ui.close();
	}
});

test('11R-B推荐理由：精简模式保留真实理由、缺理由降级及完整依据展开，默认模式不变', async () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	const preferences = defaultPreferences();
	const recommendation = recommendDemo([village], preferences, 'recommended').items[0]!;
	const props = reactive({
		village,
		recommendation: { ...recommendation, reasons: ['接口返回的测试理由'] },
		preferences,
		concise: true,
	});
	const ui = mount(component('../components/RecommendationExplanation.vue'), props);
	try {
		assert.match(text(ui.root), /接口返回的测试理由/);
		assert.doesNotMatch(text(ui.root), /本次推荐总分/);
		props.recommendation = { ...recommendation, reasons: [] };
		await flush();
		assert.doesNotMatch(text(ui.root), /后端|接口/);
		const toggle = nodes(ui.root).find((n) => n.type === 'button')!;
		(toggle.props.onClick as (event: { stopPropagation: () => void }) => void)({
			stopPropagation: () => {},
		});
		await flush();
		assert.match(text(ui.root), /权重/);
		assert.match(text(ui.root), /六维评分与权重拆解/);
		props.concise = false;
		await flush();
		assert.match(text(ui.root), /推荐总分/);
		assert.ok(nodes(ui.root).some((n) => n.props.class === 'total'));
	} finally {
		ui.close();
	}
});

test('11R-B乡村卡片：新版收藏、详情与评价入口复用旧逻辑，默认卡片保留费用和对比', async () => {
	const village = DEMO_VILLAGES[0]!;
	const session = reactive({
		preferences: defaultPreferences(),
		favoriteIds: [] as number[],
		pendingFavorites: [] as number[],
		toggleFavorite: async (id: number) => {
			session.favoriteIds.push(id);
			return true;
		},
	});
	const visits: number[] = [];
	const global = globalThis as unknown as { uni: typeof uni };
	const before = global.uni;
	global.uni = { showToast: () => {} } as unknown as typeof uni;
	const view = component('../components/VillageCard.vue', {
		'../stores/session': { useSessionStore: () => session },
		'../stores/comparison': {
			useComparisonStore: () => ({ entries: [], toggle: () => '已加入对比' }),
		},
		'../utils/navigation': { openVillage: (id: number) => visits.push(id) },
	});
	const ui = mount(view, { village, presentation: 'discover' });
	const original = mount(view, { village });
	try {
		assert.match(text(original.root), /人均示例/);
		assert.match(text(original.root), /加入对比/);
		assert.doesNotMatch(text(ui.root), /人均示例/);
		const favorite = nodes(ui.root).find((n) =>
			String(n.props['aria-label']).startsWith('收藏'),
		)!;
		await (favorite.props.onClick as () => Promise<void>)();
		await flush();
		assert.deepEqual(session.favoriteIds, [village.id]);
		assert.ok(nodes(ui.root).some((n) => String(n.props['aria-label']).startsWith('取消收藏')));
		for (const label of ['查看详情', '生态评价']) {
			const action = nodes(ui.root).find(
				(n) => n.type === 'button' && text(n).includes(label),
			)!;
			(action.props.onClick as () => void)();
		}
		assert.deepEqual(visits, [village.id, village.id]);
	} finally {
		ui.close();
		original.close();
		global.uni = before;
	}
});

test('实际图片组件：NULL/空地址不发图片请求；容器持续存在且默认懒加载', async () => {
	const props = reactive({ src: null as string | null });
	const ui = mount(component('../components/ContentImage.vue'), props);
	assert.match(text(ui.root), /暂无图片/);
	assert.ok(
		!nodes(ui.root).some(
			(n) =>
				n.type === 'image' &&
				n.props.src !== '/static/ui/illustrations/village-placeholder.png',
		),
	);
	props.src = 'authorized-test.jpg';
	await flush();
	assert.match(text(ui.root), /图片加载中/);
	const image = nodes(ui.root).find(
		(n) => n.type === 'image' && n.props.src === 'authorized-test.jpg',
	)!;
	assert.equal(image.props['lazy-load'], true);
	assert.equal(image.props.mode, 'aspectFill');
	(image.props.onLoad as () => void)();
	await flush();
	assert.ok(!text(ui.root).includes('图片加载中'));
	ui.close();
});

test('实际图片失败降级，不自动循环重试；切换图片地址后恢复加载状态', async () => {
	const props = reactive({ src: 'failed.jpg', lazy: false });
	const ui = mount(component('../components/ContentImage.vue'), props);
	const image = nodes(ui.root).find((n) => n.type === 'image' && n.props.src === 'failed.jpg')!;
	assert.equal(image.props['lazy-load'], false);
	(image.props.onError as () => void)();
	await flush();
	assert.match(text(ui.root), /图片加载失败/);
	assert.ok(!nodes(ui.root).some((n) => n.type === 'image' && n.props.src === 'failed.jpg'));
	props.src = 'replacement.jpg';
	await flush();
	assert.match(text(ui.root), /图片加载中/);
	assert.ok(nodes(ui.root).some((n) => n.type === 'image' && n.props.src === 'replacement.jpg'));
	ui.close();
});

test('11R-A生态标识：演示醒目标注，舍入显示不重新判级，合法0仍展示', async () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.environment.totalScore = 89.99985;
	village.environment.level = '良好';
	const props = reactive({ village });
	const ui = mount(component('../components/EcoBadge.vue'), props);
	assert.match(text(ui.root), /演示生态 90.0/);
	const dot = () => nodes(ui.root).find((n) => n.props.class === 'eco-dot')!;
	assert.deepEqual(dot().props.style, { backgroundColor: '#71914e' });
	props.village.environment.totalScore = 0;
	props.village.environment.level = '差';
	await flush();
	assert.match(text(ui.root), /演示生态 0.0/);
	assert.deepEqual(dot().props.style, { backgroundColor: '#a24b4b' });
	ui.close();
});

test('11R-A生态标识：不完整演示、真实乡村混入演示和非法分值均不展示假分数', async () => {
	const props = reactive({ village: structuredClone(DEMO_VILLAGES[0]!) });
	props.village.environment.status = 'insufficient-data';
	const ui = mount(component('../components/EcoBadge.vue'), props);
	assert.equal(text(ui.root), '演示资料 · 暂无生态评价');
	assert.ok(!/\d/.test(text(ui.root)));
	props.village.environment.status = 'complete';
	props.village.sourceType = 'manual';
	await flush();
	assert.equal(text(ui.root), '暂无生态评价');
	assert.ok(!/\d/.test(text(ui.root)));
	assert.match(
		String(nodes(ui.root).find((n) => n.props['aria-label'])!.props['aria-label']),
		/演示生态评分不用于真实乡村/,
	);
	props.village.environment.sourceType = 'manual';
	for (const value of [null, NaN, Infinity, -1, 101]) {
		props.village.environment.totalScore = value;
		await flush();
		assert.equal(text(ui.root), '暂无生态评价');
		assert.ok(!/\d/.test(text(ui.root)));
	}
	ui.close();
});

test('11R-A生态标识：来源未核实始终带说明，返回等级缺失时保持中性色', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	village.environment.level = null;
	const ui = mount(component('../components/EcoBadge.vue'), { village });
	assert.match(text(ui.root), /^生态 \d+\.\d$/);
	assert.doesNotMatch(text(ui.root), /来源待核实/);
	assert.deepEqual(nodes(ui.root).find((n) => n.props.class === 'eco-dot')!.props.style, {
		backgroundColor: '#8c9488',
	});
	ui.close();
});

test('实际全部乡村页：仅首分页、连续触底只追加一次，返回不注册自动刷新', async () => {
	let onLoad!: (query: Record<string, string>) => void;
	let bottom!: () => void;
	let unload!: () => void;
	const calls: number[] = [];
	const data = Array.from({ length: 25 }, (_, i) => ({ ...DEMO_VILLAGES[0]!, id: i + 1 }));
	const ui = mount(
		component('../pages-sub/village/list.vue', {
			'@dcloudio/uni-app': {
				onLoad: (fn: typeof onLoad) => {
					onLoad = fn;
				},
				onReachBottom: (fn: typeof bottom) => {
					bottom = fn;
				},
				onUnload: (fn: typeof unload) => {
					unload = fn;
				},
			},
			'../../api/tourism': {
				tourismApi: {
					villagesPage: async (page: number, size: number) => {
						calls.push(page);
						return {
							items: data.slice((page - 1) * size, page * size),
							total: data.length,
						};
					},
				},
			},
			'../../stores/session': {
				useSessionStore: () =>
					reactive({
						favoriteIds: [] as number[],
						pendingFavorites: [] as number[],
						toggleFavorite: async () => true,
					}),
			},
		}),
	);
	onLoad({});
	await flush();
	assert.deepEqual(calls, [1]);
	const villageCards = () =>
		nodes(ui.root).filter((n) => typeof n.props.village === 'object');
	assert.equal(villageCards().length, 12);
	bottom();
	bottom();
	await flush();
	assert.deepEqual(calls, [1, 2]);
	assert.equal(villageCards().length, 24);
	unload();
	ui.close();
});

test('实际推荐页：只渲染首8条，展开保持后端顺序，返回保留展开且不重发推荐', async () => {
	let show!: () => void;
	let calls = 0;
	const villages = Array.from({ length: 20 }, (_, i) => ({ ...DEMO_VILLAGES[0]!, id: i + 1 }));
	const items = villages.map((v) => ({ villageId: v.id, totalScore: 90 - v.id }));
	const preferences = { tagIds: [], origin: null };
	const ui = mount(
		component('../pages/recommend/index.vue', {
			'@dcloudio/uni-app': {
				onShow: (fn: typeof show) => {
					show = fn;
				},
			},
			'../../stores/session': {
				useSessionStore: () =>
					reactive({ preferences, ensureReady: async () => {}, discovery: null }),
			},
			'../../api/tourism': {
				DATA_SOURCE: 'mock',
				tourismApi: {
					recommend: async () => {
						calls++;
						return {
							villages,
							items,
							meta: { ruleVersion: 'test', excludedInsufficientData: 0 },
						};
					},
				},
			},
		}),
	);
	show();
	await flush();
	assert.match(text(ui.root), /设置旅行偏好/);
	assert.equal(nodes(ui.root).filter((n) => n.props.village).length, 8);
	const more = nodes(ui.root).find((n) => typeof n.props.onMore === 'function')!;
	(more.props.onMore as () => void)();
	await flush();
	assert.equal(nodes(ui.root).filter((n) => n.props.village).length, 16);
	show();
	await flush();
	assert.equal(calls, 1);
	assert.deepEqual(
		nodes(ui.root)
			.filter((n) => n.props.village)
			.map((n) => (n.props.village as { id: number }).id),
		villages.slice(0, 16).map((v) => v.id),
	);
	ui.close();
});

test('实际推荐页：账号代次变化后用当前账号偏好重新读取推荐', async () => {
	let show!: () => void;
	const preferences = reactive(defaultPreferences());
	const session = reactive({
		preferences,
		authRevision: 0,
		ensureReady: async () => {},
		discovery: null as null,
	});
	const calls: number[][] = [];
	const ui = mount(
		component('../pages/recommend/index.vue', {
			'@dcloudio/uni-app': {
				onShow: (fn: typeof show) => {
					show = fn;
				},
			},
			'../../stores/session': { useSessionStore: () => session },
			'../../api/tourism': {
				DATA_SOURCE: 'api',
				tourismApi: {
					recommend: async (input: Preferences) => {
						calls.push([...input.tagIds]);
						return { villages: [], items: [], meta: {} };
					},
				},
			},
		}),
	);
	show();
	await flush();
	assert.deepEqual(calls, [[]]);
	session.preferences.tagIds = [2];
	session.authRevision++;
	await flush();
	assert.deepEqual(calls, [[], [2]]);
	ui.close();
});

test('实际地图页全量加载乡村；不自动生成推荐，无底部分页且无NULL假标记，支持真实坐标点击定位', async () => {
	let show!: () => void;
	let hide!: () => void;
	let recommendations = 0;
	const calls: number[] = [];
	const villages = Array.from({ length: 41 }, (_, i) => ({
		...DEMO_VILLAGES[0]!,
		id: i + 1,
		sourceType: i === 5 ? ('manual' as const) : DEMO_VILLAGES[0]!.sourceType,
		provenance:
			i === 5
				? {
						...DEMO_VILLAGES[0]!.provenance!,
						kind: 'real' as const,
						reviewStatus: 'pending' as const,
						verificationStatus: 'needs-reverification' as const,
						coordinateSystem: 'unknown' as const,
						imageType: 'unknown' as const,
					}
				: DEMO_VILLAGES[0]!.provenance,
		coordinates: i < 5 ? null : { longitude: 120 + i * 0.01, latitude: 30 + i * 0.01 },
	}));
	const ui = mount(
		component('../pages/map/index.vue', {
			'@dcloudio/uni-app': {
				onShow: (fn: typeof show) => {
					show = fn;
				},
				onHide: (fn: typeof hide) => {
					hide = fn;
				},
			},
			'../../stores/session': {
				useSessionStore: () => ({
					ensureReady: async () => {},
					preferences: {},
					authRevision: 0,
				}),
			},
			'../../api/tourism': {
				tourismApi: {
					villagesPage: async (page: number, size: number) => {
						calls.push(page);
						return {
							items: villages.slice((page - 1) * size, page * size),
							total: villages.length,
						};
					},
					recommend: async () => {
						recommendations++;
						return { items: [] };
					},
				},
			},
		}),
	);
	show();
	await flush();
	assert.deepEqual(calls, [1]);
	assert.equal(recommendations, 0);
	const map = () => nodes(ui.root).find((n) => n.type === 'map')!;
	assert.equal((map().props.markers as unknown[]).length, 36);
	assert.equal(typeof map().props.onRegionchange, 'function');
	(map().props.onRegionchange as (event: unknown) => void)({
		detail: {
			type: 'end',
			causedBy: 'drag',
			scale: 10,
			centerLocation: { longitude: 122, latitude: 32 },
		},
	});
	await flush();
	assert.deepEqual(calls, [1]);
	assert.equal(
		nodes(ui.root).some(
			(n) => n.type === 'button' && /上一页|查看更多乡村/.test(text(n)),
		),
		false,
	);
	const pendingRealRow = nodes(ui.root).find(
		(n) => (n.props.village as Village | undefined)?.id === 6,
	)!;
	assert.equal(pendingRealRow.props.located, true);
	(pendingRealRow.props.onSelect as () => void)();
	await flush();
	assert.equal(map().props.longitude, 120.05);
	assert.equal(map().props.latitude, 30.05);
	hide();
	show();
	await flush();
	assert.deepEqual(calls, [1]);
	ui.close();
});

test('回滚后地图视野保护：有出发地仍可聚焦乡村，无位置记录不借用坐标或新增请求', async () => {
	const hooks = pageHooks();
	const host = globalThis as unknown as { uni?: unknown },
		previous = host.uni;
	const scrolls: string[] = [];
	host.uni = { pageScrollTo: (options: { selector: string }) => scrolls.push(options.selector) };
	let reads = 0;
	const villages = [
		{ ...DEMO_VILLAGES[0]!, id: 1, coordinates: { longitude: 120, latitude: 30 } },
		{ ...DEMO_VILLAGES[1]!, id: 2, coordinates: { longitude: 121, latitude: 31 } },
		{
			...DEMO_VILLAGES[0]!,
			id: 11,
			name: '位置待核实乡村',
			provenance: null,
			sourceType: 'manual',
			coordinates: null,
		},
	];
	const ui = mount(
		component('../pages/map/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': {
				useSessionStore: () => ({
					authRevision: 0,
					preferences: defaultPreferences(),
					ensureReady: async () => {},
				}),
			},
			'../../api/tourism': {
				tourismApi: {
					villagesPage: async () => {
						reads++;
						return { items: villages, total: 3 };
					},
				},
			},
		}),
	);
	try {
		hooks.fire('show');
		await flush();
		const map = () => nodes(ui.root).find((n) => n.type === 'map')!;
		const settings = nodes(ui.root).find(
			(n) => n.props['aria-label'] === '地图筛选与排序设置',
		)!;
		(settings.props.onClick as () => void)();
		await flush();
		const options = () => nodes(ui.root).find((n) => typeof n.props.onSample === 'function')!;
		(options().props.onSample as (e: { detail: { value: number } }) => void)({
			detail: { value: 0 },
		});
		await flush();
		(map().props.onMarkertap as (e: { detail: { markerId: number } }) => void)({
			detail: { markerId: 2 },
		});
		await flush();
		assert.equal(map().props.longitude, 121);
		assert.equal(map().props.latitude, 31);
		const markers = map().props.markers as {
			id: number;
			width: number;
			callout: { content: string; display: string };
		}[];
		assert.equal(markers.length, 2);
		assert.equal(markers.find((m) => m.id === 2)!.callout.display, 'ALWAYS');
		assert.equal(markers.find((m) => m.id === 1)!.callout.display, 'BYCLICK');
		assert.equal(markers.find((m) => m.id === 2)!.width, 36);
		assert.doesNotMatch(markers[1]!.callout.content, /示例位置/);
		const row = nodes(ui.root).find(
			(n) => (n.props.village as Village | undefined)?.id === 11,
		)!;
		(row.props.onSelect as () => void)();
		await flush();
		assert.equal(map().props.longitude, 121);
		assert.equal(map().props.latitude, 31);
		assert.equal(options().props['selected-located'], false);
		assert.equal((options().props['selected-village'] as Village).name, '位置待核实乡村');
		assert.equal(row.props.located, false);
		assert.equal(row.props.selected, true);
		assert.equal(scrolls.length, 0);
		assert.equal(reads, 1);
	} finally {
		ui.close();
		host.uni = previous;
	}
});

test('回滚后地图失败可重试；全批NULL坐标不生成底图中心或假标记，列表仍可选中', async () => {
	const hooks = pageHooks();
	const host = globalThis as unknown as { uni?: unknown },
		previous = host.uni;
	host.uni = { pageScrollTo: () => {} };
	let reads = 0;
	const village = { ...DEMO_VILLAGES[0]!, id: 11, coordinates: null };
	const ui = mount(
		component('../pages/map/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': { useSessionStore: () => ({ authRevision: 0 }) },
			'../../api/tourism': {
				tourismApi: {
					villagesPage: async () => {
						if (++reads === 1) throw new Error('暂时无法连接服务，请重试');
						return { items: [village], total: 1 };
					},
				},
			},
		}),
	);
	try {
		hooks.fire('show');
		await flush();
		const feedback = nodes(ui.root).find((n) => n.props.error === '暂时无法连接服务，请重试')!;
		(feedback.props.onAction as () => void)();
		await flush();
		assert.equal(reads, 2);
		assert.equal(
			nodes(ui.root).some((n) => n.type === 'map'),
			false,
		);
		assert.match(text(ui.root), /已展示全部收录乡村/);
		assert.doesNotMatch(text(ui.root), /部分乡村坐标勘测中|较差|没有更多乡村|生态示范/);
		const row = nodes(ui.root).find(
			(n) => (n.props.village as Village | undefined)?.id === 11,
		)!;
		(row.props.onSelect as () => void)();
		await flush();
		assert.equal(row.props.selected, true);
		assert.equal(row.props.located, false);
		assert.equal(typeof row.props.onOpen, 'function');
		assert.equal(
			nodes(ui.root).some((n) => n.type === 'map'),
			false,
		);
	} finally {
		ui.close();
		host.uni = previous;
	}
});

test('回滚后个人中心复用原导航；同步/退出及A到B统计随账号更新', async () => {
	const hooks = pageHooks();
	const host = globalThis as unknown as { uni?: unknown },
		previous = host.uni;
	const navigations: string[] = [],
		refreshes: boolean[] = [];
	let actionSheetOptions:
		| { itemList: string[]; success: (event: { tapIndex: number }) => void }
		| undefined;
	host.uni = {
		pageScrollTo: () => {},
		showActionSheet: (options: NonNullable<typeof actionSheetOptions>) => {
			actionSheetOptions = options;
		},
	};
	const profile = (id: number) => ({
		id,
		nickname: `游客${id}`,
		authMode: 'demo' as const,
		role: 'tourist' as const,
	});
	const session = reactive({
		authRevision: 0,
		user: profile(1) as ReturnType<typeof profile> | null,
		favoriteIds: [11, 12],
		history: [{ villageId: 11, viewedAt: '2026-10-17' }],
		preferences: defaultPreferences(),
		remoteLoading: false,
		remoteError: '',
		storageWarning: '',
		ensureReady: async () => {},
		refreshRemote: async (force: boolean) => {
			refreshes.push(force);
		},
		logout: () => {},
	});
	session.logout = () => {
		session.authRevision++;
		session.user = null;
		session.favoriteIds = [];
		session.history = [];
		session.preferences = defaultPreferences();
	};
	const ui = mount(
		component('../pages/user/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../api/runtime': { DATA_SOURCE: 'api', AUTH_MODE: 'demo' },
			'../../stores/session': { useSessionStore: () => session },
			'../../utils/navigation': Object.fromEntries(
				[
					'openFavorites',
					'openHistory',
					'openPreferences',
					'openTrips',
					'openRecommendationHistory',
				].map((name) => [name, () => navigations.push(name)]),
			),
		}),
	);
	const statValues = () =>
		nodes(ui.root)
			.filter((n) => String(n.props.class).split(' ').includes('mine-stat-number'))
			.map(text);
	try {
		hooks.fire('show');
		await flush();
		assert.match(text(ui.root), /游客1/);
		assert.match(text(ui.root), /演示账号/);
		assert.deepEqual(statValues(), ['2', '1', '0']);
		const userAction = nodes(ui.root).find(
			(n) =>
				String(n.props.class).split(' ').includes('mine-user') &&
				typeof n.props.onClick === 'function',
		)!;
		(userAction.props.onClick as () => void)();
		assert.ok(actionSheetOptions?.itemList.includes('退出当前账号'));
		const stats = nodes(ui.root).find((n) => String(n.props.class) === 'mine-stats')!;
		for (const item of stats.children.filter((n) => typeof n.props.onClick === 'function'))
			(item.props.onClick as () => void)();
		assert.deepEqual(navigations, ['openFavorites', 'openHistory', 'openPreferences']);
		assert.deepEqual(refreshes, [false]);
		(userAction.props.onClick as () => void)();
		actionSheetOptions!.success({ tapIndex: 0 });
		await flush();
		assert.deepEqual(refreshes, [false, true]);
		session.remoteLoading = true;
		await flush();
		assert.deepEqual(statValues(), ['2', '1', '0']);
		session.remoteLoading = false;
		(userAction.props.onClick as () => void)();
		actionSheetOptions!.success({ tapIndex: 1 });
		await flush();
		assert.deepEqual(statValues(), ['0', '0', '0']);
		assert.doesNotMatch(text(ui.root), /游客1/);
		session.user = profile(2);
		session.favoriteIds = [15];
		session.authRevision++;
		await flush();
		assert.match(text(ui.root), /游客2/);
		assert.deepEqual(statValues(), ['1', '0', '0']);
		session.remoteError = '账号暂时无法同步，请重试';
		await flush();
		assert.doesNotMatch(text(ui.root), /账号信息暂时无法同步/);
	} finally {
		ui.close();
		host.uni = previous;
	}
});

test('回滚后本地演示个人中心保留真实0统计和偏好空状态，不出现账号同步操作', async () => {
	const ui = mount(
		component('../pages/user/index.vue', {
			'@dcloudio/uni-app': pageHooks().api,
			'../../api/runtime': { DATA_SOURCE: 'mock', AUTH_MODE: 'demo' },
			'../../stores/session': {
				useSessionStore: () =>
					reactive({
						authRevision: 0,
						user: null,
						favoriteIds: [],
						history: [],
						preferences: defaultPreferences(),
						remoteLoading: false,
						remoteError: '',
						storageWarning: '',
					}),
			},
		}),
	);
	try {
		assert.match(text(ui.root), /乡野旅人/);
		assert.match(text(ui.root), /去山野间，遇见向往的风景/);
		assert.doesNotMatch(text(ui.root), /保存在本机/);
		assert.match(text(ui.root), /还没有设置旅游兴趣/);
		assert.deepEqual(
			nodes(ui.root)
				.filter((n) => String(n.props.class).split(' ').includes('mine-stat-number'))
				.map(text),
			['0', '0', '0'],
		);
		assert.doesNotMatch(text(ui.root), /刷新账号资料/);
	} finally {
		ui.close();
	}
});

test('实际收藏组件只读取选定ID的当前12条；404可跳过且继续下一页，不调用全量乡村', async () => {
	let show!: () => void;
	const calls: number[] = [];
	const session = reactive({
		favoriteIds: Array.from({ length: 14 }, (_, i) => i + 1),
		history: [],
		ensureReady: async () => {},
	});
	const ui = mount(
		component('../components/SavedVillages.vue', {
			'@dcloudio/uni-app': {
				onShow: (fn: typeof show) => {
					show = fn;
				},
			},
			'../stores/session': { useSessionStore: () => session },
			'../api/runtime': { DATA_SOURCE: 'mock' },
			'../api/tourism': {
				tourismApi: {
					village: async (id: number) => {
						calls.push(id);
						if (id === 14) throw new ApiError('未找到', 404);
						return { ...DEMO_VILLAGES[0]!, id };
					},
				},
			},
		}),
		{ collection: 'favorites' },
	);
	show();
	await new Promise((resolve) => setImmediate(resolve));
	await flush();
	assert.equal(calls.length, 12);
	assert.equal(calls[0], 14);
	assert.equal(nodes(ui.root).filter((n) => n.props.village).length, 11);
	const more = nodes(ui.root).find((n) => typeof n.props.onMore === 'function')!;
	(more.props.onMore as () => void)();
	await new Promise((resolve) => setImmediate(resolve));
	await flush();
	assert.equal(calls.length, 14);
	assert.equal(nodes(ui.root).filter((n) => n.props.village).length, 13);
	ui.close();
});

function pageHooks() {
	const callbacks: Record<'show' | 'hide' | 'unload', (() => void)[]> = {
		show: [],
		hide: [],
		unload: [],
	};
	return {
		api: {
			onShow: (fn: () => void) => callbacks.show.push(fn),
			onHide: (fn: () => void) => callbacks.hide.push(fn),
			onUnload: (fn: () => void) => callbacks.unload.push(fn),
		},
		fire: (name: keyof typeof callbacks) => callbacks[name].forEach((fn) => fn()),
	};
}
function delayed<T>() {
	let resolve!: (value: T) => void, reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((done, fail) => {
		resolve = done;
		reject = fail;
	});
	return { promise, resolve, reject };
}

test('RUI-03首页加载、请求失败、重试和空列表状态清晰且不泄露接口错误', async () => {
	const hooks = pageHooks();
	const waiting = delayed<{ items: Village[]; total: number }>();
	const navigation: unknown[][] = [];
	let listCalls = 0;
	const ui = mount(
		component('../pages/index/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../components/HomeDiscoveryStatus.vue': component(
				'../components/HomeDiscoveryStatus.vue',
			),
			'../../components/design-system/RuiSectionHeader.vue': component(
				'../components/design-system/RuiSectionHeader.vue',
			),
			'../../utils/navigation': {
				explore: (...args: unknown[]) => navigation.push(args),
				openVillage: (id: number) => navigation.push(['village', id]),
				openVillageList: (keyword?: string) => navigation.push(['list', keyword]),
			},
			'../../stores/session': {
				useSessionStore: () =>
					reactive({
						authRevision: 0,
						preferences: defaultPreferences(),
						ensureReady: async () => {},
					}),
			},
			'../../api/tourism': {
				tourismApi: {
					villagesPage: async () =>
						++listCalls === 1 ? waiting.promise : { items: [], total: 0 },
					recommendPreview: async () => ({ items: [], villages: [], meta: {} }),
				},
			},
		}),
	);
	try {
		hooks.fire('show');
		await flush();
		assert.match(text(ui.root), /正在发现乡村/);
		assert.match(text(ui.root), /发现乡村/);
		assert.equal(
			nodes(ui.root).some((n) => n.type === 'button' && text(n).includes('重新加载')),
			false,
		);
		waiting.reject(new Error('SQL timeout at /private/db/password'));
		await flush();
		assert.match(text(ui.root), /加载失败/);
		assert.match(text(ui.root), /请检查网络后重试/);
		assert.doesNotMatch(text(ui.root), /浏览全部乡村名录|账号信息暂时无法同步/);
		assert.doesNotMatch(text(ui.root), /SQL timeout|private\/db|password/);
		const retry = nodes(ui.root).find(
			(n) => n.type === 'button' && text(n).includes('重新加载'),
		)!;
		(retry.props.onClick as () => void)();
		await flush();
		assert.equal(listCalls, 2);
		assert.match(text(ui.root), /暂时没有可展示的乡村/);
		assert.equal(
			nodes(ui.root).some((n) => n.type === 'button' && text(n).includes('重新加载')),
			false,
		);
	} finally {
		ui.close();
	}
});

test('9C实际首页：重复onShow不重复预览，隐藏后迟到响应不更新页面，返回重新读取', async () => {
	const hooks = pageHooks();
	let reads = 0,
		previews = 0;
	const response = {
		items: [{ villageId: DEMO_VILLAGES[0]!.id }],
		villages: [DEMO_VILLAGES[0]!],
		meta: {},
	};
	const waiting = delayed<typeof response>();
	const ui = mount(
		component('../pages/index/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': {
				useSessionStore: () =>
					reactive({
						authRevision: 0,
						preferences: defaultPreferences(),
						ensureReady: async () => {},
					}),
			},
			'../../api/tourism': {
				tourismApi: {
					villagesPage: async () => {
						reads++;
						return { items: DEMO_VILLAGES.slice(0, 6), total: 10 };
					},
					recommendPreview: async () => {
						previews++;
						return waiting.promise;
					},
					recommend: async () => {
						throw new Error('自动首页不允许保存历史');
					},
				},
			},
		}),
	);
	hooks.fire('show');
	hooks.fire('show');
	await flush();
	assert.equal(reads, 1);
	assert.equal(previews, 1);
	hooks.fire('hide');
	const afterHide = text(ui.root);
	waiting.resolve(response);
	await flush();
	assert.equal(text(ui.root), afterHide);
	assert.equal(nodes(ui.root).filter((n) => n.props.village).length, 0);
	hooks.fire('show');
	await flush();
	assert.equal(reads, 2);
	assert.equal(previews, 2);
	assert.ok(nodes(ui.root).some((n) => n.props.village));
	ui.close();
});

test('回滚后首页生态友好列表：无有效评分时不生成高分卡片或占位评分', async () => {
	const hooks = pageHooks();
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	village.environment.status = 'insufficient-data';
	village.environment.totalScore = null;
	village.environment.missingItems = [
		'air',
		'water',
		'soil',
		'ecology',
		'garbage',
		'agriculture',
	];
	const ui = mount(
		component('../pages/index/index.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../stores/session': {
				useSessionStore: () =>
					reactive({
						authRevision: 0,
						preferences: defaultPreferences(),
						ensureReady: async () => {},
					}),
			},
			'../../api/tourism': {
				tourismApi: {
					villagesPage: async () => ({ items: [village], total: 1 }),
					recommendPreview: async () => ({ items: [], villages: [], meta: {} }),
				},
			},
		}),
	);
	hooks.fire('show');
	await flush();
	assert.match(
		readFileSync(new URL('../pages/index/index.vue', import.meta.url), 'utf8'),
		/title="发现乡村"/,
	);
	const cards = nodes(ui.root).filter((n) => n.props.village);
	assert.equal(cards.length, 1);
	assert.equal((cards[0]!.props.village as typeof village).name, village.name);
	assert.doesNotMatch(text(ui.root), /生态参考\s+\d/);
	ui.close();
});

test('9C实际推荐历史：A迟到结果/finally不影响B，卸载后的结果不更新页面', async () => {
	const hooks = pageHooks();
	const session = reactive({
		authRevision: 0,
		user: { id: 1 },
		ensureReady: async () => {},
		handleRemoteError: () => {},
	});
	const run = (id: number, rule: string) => ({
		id,
		createdAt: `2026-10-${String(id + 15).padStart(2, '0')}`,
		items: [],
		meta: { ruleVersion: rule },
		input: { preferences: defaultPreferences() },
	});
	const waiting = [
		delayed<{ items: ReturnType<typeof run>[]; total: number }>(),
		delayed<{ items: ReturnType<typeof run>[]; total: number }>(),
		delayed<{ items: ReturnType<typeof run>[]; total: number }>(),
	];
	let calls = 0;
	const ui = mount(
		component('../pages-sub/recommendation/history.vue', {
			'@dcloudio/uni-app': hooks.api,
			'../../api/runtime': { DATA_SOURCE: 'api' },
			'../../stores/session': { useSessionStore: () => session },
			'../../api/travel': { travelApi: { runs: async () => waiting[calls++]!.promise } },
		}),
	);
	hooks.fire('show');
	await flush();
	session.user.id = 2;
	session.authRevision++;
	await flush();
	assert.equal(calls, 2);
	waiting[0]!.resolve({ items: [run(1, 'A-secret')], total: 1 });
	await flush();
	assert.ok(nodes(ui.root).some((n) => n.props.loading === true));
	assert.ok(!text(ui.root).includes('A-secret'));
	waiting[1]!.resolve({ items: [run(2, 'B-rule')], total: 1 });
	await flush();
	assert.match(text(ui.root), /2026-10-17/);
	assert.ok(!text(ui.root).includes('A-secret'));
	hooks.fire('show');
	await flush();
	hooks.fire('unload');
	const closed = text(ui.root);
	waiting[2]!.resolve({ items: [run(3, 'late-unload')], total: 1 });
	await flush();
	assert.equal(text(ui.root), closed);
	ui.close();
});

test('推荐页切回超过30秒保留已有数据并后台静默刷新，断网不误显加载失败且支持本地缓存恢复', async () => {
	const originalDateNow = Date.now;
	const originalUni = (globalThis as { uni?: unknown }).uni;
	const storage = new Map<string, string>();
	(globalThis as { uni?: unknown }).uni = {
		getStorageSync: (key: string) => storage.get(key) ?? '',
		setStorageSync: (key: string, value: string) => {
			storage.set(key, value);
		},
		removeStorageSync: (key: string) => {
			storage.delete(key);
		},
		showToast: () => {},
	};
	let now = 10000;
	Date.now = () => now;
	const hooks = pageHooks();
	let calls = 0;
	let shouldFail = false;
	const firstBatch = [DEMO_VILLAGES[0]!];
	const refreshedBatch = [DEMO_VILLAGES[1]!];
	const preferences = defaultPreferences();
	const mountPage = (customHooks = hooks) =>
		mount(
			component('../pages/recommend/index.vue', {
				'@dcloudio/uni-app': customHooks.api,
				'../../stores/session': {
					useSessionStore: () =>
						reactive({
							authRevision: 0,
							preferences,
							ensureReady: async () => {},
							discovery: null,
						}),
				},
				'../../api/tourism': {
					DATA_SOURCE: 'mock',
					tourismApi: {
						recommend: async () => {
							calls++;
							if (shouldFail) throw new Error('模拟网络断开');
							const list = calls === 1 ? firstBatch : refreshedBatch;
							return {
								items: list.map((v) => ({ villageId: v.id, totalScore: 90 })),
								villages: list,
								meta: {
									totalCandidates: list.length,
									totalEligible: list.length,
									ruleVersion: 'test',
									excludedInsufficientData: 0,
								},
							};
						},
					},
				},
			}),
		);
	const ui = mountPage();
	let remountUi: ReturnType<typeof mount> | null = null;
	try {
		hooks.fire('show');
		await flush();
		assert.equal(calls, 1);
		assert.deepEqual(
			nodes(ui.root)
				.filter((n) => n.props.presentation === 'reference-recommend')
				.map((n) => (n.props.village as { id: number }).id),
			[firstBatch[0]!.id],
		);

		// 切走停留 30 秒以上，且此时断网：切回必须无缝保留已有乡村，严禁显示加载失败
		hooks.fire('hide');
		now += PAGE_SNAPSHOT_TTL_MS + 5000;
		shouldFail = true;
		hooks.fire('show');
		await flush();
		assert.equal(calls, 2);
		assert.equal(
			nodes(ui.root).some((n) => Boolean(n.props.error)),
			false,
		);
		assert.deepEqual(
			nodes(ui.root)
				.filter((n) => n.props.presentation === 'reference-recommend')
				.map((n) => (n.props.village as { id: number }).id),
			[firstBatch[0]!.id],
		);

		// 网络恢复后再次超过 30 秒切回：后台静默刷新并更新到最新乡村
		hooks.fire('hide');
		now += PAGE_SNAPSHOT_TTL_MS + 1000;
		shouldFail = false;
		hooks.fire('show');
		await flush();
		assert.equal(calls, 3);
		assert.equal(
			nodes(ui.root).some((n) => Boolean(n.props.error)),
			false,
		);
		assert.deepEqual(
			nodes(ui.root)
				.filter((n) => n.props.presentation === 'reference-recommend')
				.map((n) => (n.props.village as { id: number }).id),
			[refreshedBatch[0]!.id],
		);

		// 页面销毁重建且断网：优先从持久化缓存无缝恢复已有数据，不展示加载失败
		ui.close();
		now += PAGE_SNAPSHOT_TTL_MS + 1000;
		shouldFail = true;
		const remountHooks = pageHooks();
		remountUi = mountPage(remountHooks);
		remountHooks.fire('show');
		await flush();
		assert.equal(calls, 4);
		assert.equal(
			nodes(remountUi.root).some((n) => Boolean(n.props.error)),
			false,
		);
		assert.deepEqual(
			nodes(remountUi.root)
				.filter((n) => n.props.presentation === 'reference-recommend')
				.map((n) => (n.props.village as { id: number }).id),
			[refreshedBatch[0]!.id],
		);
	} finally {
		ui.close();
		remountUi?.close();
		Date.now = originalDateNow;
		(globalThis as { uni?: unknown }).uni = originalUni;
	}
});
