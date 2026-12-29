import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createRenderer, defineComponent, h, nextTick, reactive, ref, type Component } from 'vue';
import { parse, compileScript } from 'vue/compiler-sfc';
import ts from 'typescript';
import { feedbackKind, withBusyAction, villageMapFeedback } from '../utils/pageFeedback';
import { DEMO_VILLAGES } from '../mock/villages';
import { defaultPreferences } from '../config/tourism';
import { recommendDemo } from '../mock/recommendation';
import { villageEcoCardPresentation } from '../utils/villageDetailPresentation';

// 编译实际SFC并通过Vue内存渲染器验证交互；所有API均为桩，不访问MySQL或网络。
function component(path: string, overrides: Record<string, unknown> = {}) {
	const filename = fileURLToPath(new URL(path, import.meta.url));
	const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
	const script = compileScript(descriptor, {
		id: '9a-test',
		inlineTemplate: true,
		templateOptions: {
			compilerOptions: {
				isCustomElement: (tag) =>
					[
						'view',
						'text',
						'button',
						'image',
						'input',
						'picker',
						'scroll-view',
						'swiper',
						'swiper-item',
						'map',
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
	const localRequire = createRequire(filename),
		result = { exports: {} as Record<string, unknown> };
	const stub = defineComponent({ render: () => null });
	const require = (name: string) => {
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
		// 内存宿主不模拟DOM输入绑定；原生输入/键盘留微信人工验收。
		if (name === 'vue') return { ...localRequire(name), vModelText: {} };
		return name.endsWith('.vue') ? stub : localRequire(name);
	};
	new Function('require', 'module', 'exports', code)(require, result, result.exports);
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
		insertStaticContent: (content, parent, anchor) => {
			const target = node('#static', content.replace(/<[^>]*>/g, ''));
			const index = anchor ? parent.children.indexOf(anchor) : -1;
			if (index < 0) parent.children.push(target);
			else parent.children.splice(index, 0, target);
			target.parent = parent;
			return [target, target];
		},
		patchProp: (target, key, _previous, value) => {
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
		remove: (target) => {
			if (target.parent)
				target.parent.children.splice(target.parent.children.indexOf(target), 1);
			target.parent = null;
		},
	});
	const app = renderer.createApp({ render: () => h(component, props) });
	for (const tag of ['picker', 'swiper', 'swiper-item', 'scroll-view'])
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
const text = (root: Node): string =>
	`${root.type === '#comment' ? '' : root.text}${root.children.map(text).join('')}`;
const find = (root: Node, predicate: (value: Node) => boolean): Node | undefined =>
	predicate(root) ? root : root.children.map((child) => find(child, predicate)).find(Boolean);
const click = (target: Node) => (target.props.onClick as () => unknown)();
async function flush() {
	for (let index = 0; index < 8; index++) await Promise.resolve();
	await nextTick();
}
const Feedback = component('../components/FeedbackState.vue');
const DetailSectionHeader = defineComponent({
	props: { title: String },
	setup: (props, { slots }) => () => h('view', null, [props.title ?? '', ...(slots.action?.() ?? [])]),
});
const DetailListItem = defineComponent({
	props: { title: String, value: String, description: String },
	setup: (props, { slots }) => () =>
		h('view', null, [props.title ?? '', props.description ?? '', props.value ?? '', ...(slots.trailing?.() ?? [])]),
});
const DetailButton = defineComponent({
	props: { disabled: Boolean, loading: Boolean },
	emits: ['click'],
	setup: (props, { slots, emit, attrs }) => () =>
		h('button', { ...attrs, disabled: props.disabled || props.loading, onClick: () => emit('click') }, [
			...(slots.icon?.() ?? []),
			...(slots.default?.() ?? []),
		]),
});
const DetailFavoriteButton = defineComponent({
	props: { saved: Boolean, disabled: Boolean, busy: Boolean },
	setup: (props, { emit, attrs }) => () =>
		h(
			'button',
			{
				...attrs,
				'aria-label': props.saved ? '取消收藏' : '收藏乡村',
				'aria-pressed': props.saved,
				disabled: props.disabled || props.busy,
				onClick: () => !props.disabled && !props.busy && emit('toggle'),
			},
		),
});
const DetailBottomActionBar = defineComponent({
	setup: (_props, { slots }) => () => h('view', null, slots.primary?.()),
});

test('加载优先于错误、错误优先于空；成功隐藏反馈，合法0分不是空状态条件', () => {
	assert.equal(feedbackKind(true, '超时', true), 'loading');
	assert.equal(feedbackKind(false, '超时', true), 'error');
	assert.equal(feedbackKind(false, '', true), 'empty');
	assert.equal(feedbackKind(false, '', false), 'hidden');
});

test('实际反馈组件在骨架、网络错误、空数据和成功之间切换，加载中没有重试按钮', async () => {
	let actions = 0;
	const props = reactive({
		loading: true,
		error: '连接服务超时',
		empty: true,
		emptyTitle: '尚无行程',
		onAction: () => {
			actions++;
		},
	});
	const ui = mount(Feedback, props);
	try {
		assert.match(text(ui.root), /正在加载乡村资料/);
		assert.equal(
			find(ui.root, (n) => n.type === 'button'),
			undefined,
		);
		assert.ok(find(ui.root, (n) => n.props['aria-hidden'] === 'true'));
		props.loading = false;
		await nextTick();
		assert.match(text(ui.root), /暂时无法加载，请稍后重试/);
		assert.doesNotMatch(text(ui.root), /尚无行程/);
		click(find(ui.root, (n) => n.type === 'button')!);
		assert.equal(actions, 1);
		props.error = '';
		await nextTick();
		assert.match(text(ui.root), /尚无行程/);
		props.empty = false;
		await nextTick();
		assert.equal(
			find(ui.root, (n) => n.props.role === 'status'),
			undefined,
		);
	} finally {
		ui.close();
	}
});

test('禁用或无操作状态不触发提交，紧凑加载复用同一组件', async () => {
	let actions = 0;
	const props = reactive({
		error: '网络不可用',
		actionDisabled: true,
		showAction: true,
		compact: true,
		loading: false,
		onAction: () => {
			actions++;
		},
	});
	const ui = mount(Feedback, props);
	try {
		click(find(ui.root, (n) => n.type === 'button')!);
		assert.equal(actions, 0);
		props.actionDisabled = false;
		await nextTick();
		click(find(ui.root, (n) => n.type === 'button')!);
		assert.equal(actions, 1);
		props.showAction = false;
		await nextTick();
		assert.equal(
			find(ui.root, (n) => n.type === 'button'),
			undefined,
		);
		props.loading = true;
		await nextTick();
		assert.ok(find(ui.root, (n) => String(n.props.class).includes('skeleton-lines')));
	} finally {
		ui.close();
	}
});

test('提交互斥仅执行一次，成功/失败均释放禁用状态，失败不自动重试', async () => {
	const busy = ref(false);
	let calls = 0,
		finish!: () => void;
	const first = withBusyAction(busy, async () => {
		calls++;
		await new Promise<void>((resolve) => {
			finish = resolve;
		});
	});
	assert.equal(busy.value, true);
	assert.equal(
		await withBusyAction(busy, async () => {
			calls++;
		}),
		false,
	);
	finish();
	assert.equal(await first, true);
	assert.equal(busy.value, false);
	assert.equal(calls, 1);
	await assert.rejects(
		withBusyAction(busy, async () => {
			calls++;
			throw new Error('保存失败');
		}),
		/保存失败/,
	);
	assert.equal(busy.value, false);
	assert.equal(calls, 2);
});

test('地图生态反馈沿用评分守卫：演示标识、NULL、不足和合法0不混淆', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	assert.match(villageMapFeedback(village).label, /演示生态/);
	village.sourceType = 'manual';
	assert.match(villageMapFeedback(village).label, /数据不足/);
	assert.equal(villageMapFeedback(village).color, '#8c9488');
	village.environment.sourceType = 'manual';
	village.environment.totalScore = 0;
	village.environment.level = '差';
	for (const key of Object.keys(
		village.environment.scores,
	) as (keyof typeof village.environment.scores)[])
		village.environment.scores[key] = 0;
	assert.match(villageMapFeedback(village).label, /0\.0/);
});

test('实际详情页先显示村情，补充推荐失败可重试且不重复登记浏览', async () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.scenicSpots = [];
	village.homestays = [];
	village.foods = [];
	village.tagIds = [];
	village.season = '';
	village.openingHours = '';
	village.subtitle = '';
	let onLoad!: (query: { id: string }) => void,
		finishVisit!: () => void,
		rejectRecommendation!: (error: Error) => void;
	let visits = 0,
		recommendations = 0;
	const session = reactive({
		preferences: defaultPreferences(),
		favoriteIds: [] as number[],
		pendingFavorites: [] as number[],
		ensureReady: async () => {},
		toggleFavorite: async (id: number) => {
			if (session.favoriteIds.includes(id))
				session.favoriteIds = session.favoriteIds.filter((value) => value !== id);
			else session.favoriteIds.push(id);
			return true;
		},
		recordVisit: async () => {
			visits++;
			await new Promise<void>((resolve) => {
				finishVisit = resolve;
			});
		},
	});
	const host = globalThis as unknown as { uni?: unknown },
		previous = host.uni;
	host.uni = { setNavigationBarTitle: () => {}, showToast: () => {}, navigateBack: () => {} };
	const page = component('../pages-sub/village/detail.vue', {
		'@dcloudio/uni-app': {
			onLoad: (callback: typeof onLoad) => {
				onLoad = callback;
			},
		},
		'../../components/FeedbackState.vue': Feedback,
		'../../components/design-system/RuiSectionHeader.vue': DetailSectionHeader,
		'../../components/design-system/RuiListItem.vue': DetailListItem,
		'../../components/design-system/RuiButton.vue': DetailButton,
		'../../components/design-system/RuiFavoriteButton.vue': DetailFavoriteButton,
		'../../components/design-system/RuiBottomActionBar.vue': DetailBottomActionBar,
		'../../stores/session': { useSessionStore: () => session },
		'../../stores/comparison': {
			useComparisonStore: () => ({ entries: [], toggle: () => '' }),
		},
		'../../utils/navigation': {
			openResource: () => {},
			openTrips: () => {},
			explore: () => {},
			openPreferences: () => {},
		},
		'../../api/tourism': {
			tourismApi: {
				village: async () => village,
				ecoThemeTours: async () => null,
				recommendPreview: async () => {
					recommendations++;
					if (recommendations === 1)
						return new Promise((_resolve, reject) => {
							rejectRecommendation = reject;
						});
					return recommendDemo([village], session.preferences);
				},
			},
		},
	});
	const ui = mount(page);
	try {
		onLoad({ id: String(village.id) });
		await flush();
		assert.match(text(ui.root), new RegExp(village.name));
		assert.match(text(ui.root), /规划我的行程/);
		assert.match(text(ui.root), new RegExp(`关于${village.name}`));
		assert.match(text(ui.root), /智能推荐参考/);
		assert.equal(visits, 1);
		assert.equal(recommendations, 0);
		finishVisit();
		await flush();
		assert.equal(recommendations, 1);
		rejectRecommendation(new Error('连接服务超时，请重试'));
		await flush();
		assert.match(text(ui.root), /暂时无法加载，请稍后重试/);
		assert.match(text(ui.root), new RegExp(village.name));
		const retry = find(
			ui.root,
			(n) => n.type === 'button' && text(n).includes('重新生成推荐'),
		)!;
		click(retry);
		click(retry);
		await flush();
		assert.equal(recommendations, 2);
		assert.equal(visits, 1);
		assert.doesNotMatch(text(ui.root), /连接服务超时/);
		const bottomSave = find(
			ui.root,
			(n) => n.type === 'button' && text(n).trim() === '收藏',
		)!;
		click(bottomSave);
		await flush();
		assert.deepEqual(session.favoriteIds, [village.id]);
		const bottomSaved = find(
			ui.root,
			(n) => n.type === 'button' && text(n).trim() === '已收藏',
		)!;
		click(bottomSaved);
		await flush();
		assert.deepEqual(session.favoriteIds, []);
	} finally {
		ui.close();
		host.uni = previous;
	}
});

test('详情空数据将出游入口合并为紧凑状态列表，资源不再另起空状态', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.tagIds = [];
	village.season = '';
	village.openingHours = '';
	const modules = [
		{
			ui: mount(component('../components/EcoExperienceRecommendations.vue'), {
				result: null,
				loading: false,
				error: '',
			}),
			title: /推荐体验/,
			status: /暂无推荐体验/,
		},
		{
			ui: mount(component('../components/EcoThemeTours.vue'), { result: null }),
			title: /生态主题游览/,
			status: /暂无主题游览建议/,
		},
		{
			ui: mount(component('../components/VillageQuickInfo.vue'), { village }),
			title: /实用出行贴士|^$/,
			status: /暂无可展示的出游信息|^$/,
		},
	];
	try {
		for (const { ui, title, status } of modules) {
			assert.match(text(ui.root), title);
			assert.match(text(ui.root), status);
		}
	} finally {
		for (const { ui } of modules) ui.close();
	}
	const emptyRail = mount(component('../components/VillageResourceRail.vue'), { items: [] });
	try {
		assert.equal(text(emptyRail.root), '');
	} finally {
		emptyRail.close();
	}
});

test('首页乡村卡片收藏图标使用深色底托并区分收藏状态', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	for (const [saved, suffix] of [
		[false, '/static/discovery/heart.png'],
		[true, '/static/discovery/heart-active.png'],
	] as const) {
		const ui = mount(component('../components/DiscoveryVillageCard.vue'), {
			village,
		saved,
		busy: false,
		});
		try {
			const favorite = find(ui.root, (n) =>
				String(n.props.class ?? '').includes('discovery-favorite'),
			)!;
			const icon = find(favorite, (n) => n.type === 'image')!;
			assert.equal(icon.props.src, suffix);
			assert.equal(favorite.props['aria-pressed'], saved);
		} finally {
			ui.close();
		}
	}
	const source = readFileSync(new URL('../components/DiscoveryVillageCard.vue', import.meta.url), 'utf8');
	assert.match(source, /\.discovery-favorite\s*\{[^}]*background: rgba\(/s);
});

test('详情页按沉浸式头图与游客主线重构，保留底部安全区与资源入口', () => {
	const detail = readFileSync(new URL('../pages-sub/village/detail.vue', import.meta.url), 'utf8');
	const rail = readFileSync(new URL('../components/VillageResourceRail.vue', import.meta.url), 'utf8');
	assert.match(detail, /\.hero-gallery\s*\{[^}]*height:\s*460rpx/s);
	assert.match(detail, /:show-placeholder-text="false"/);
	assert.match(detail, /class="sticky-bar"/);
	assert.match(detail, /class="sticky-bar-spacer"/);
	assert.match(detail, /DetailLineIcon/);
	assert.match(detail, /公开资料出处/);
	assert.match(detail, /生态评价/);
	assert.match(detail, /资料收录中/);
	assert.match(detail, /--capsule-right-gap/);
	assert.match(detail, /system\.statusBarHeight/);
	assert.match(rail, /<RuiListItem[\s\S]*?@click="emit\('viewAll'\)"/);
});

test('详情生态概览完整时预览三个指标，部分缺失时保留可用分项，全空时没有进度条', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	let view = villageEcoCardPresentation(village);
	assert.equal(view.status, 'complete');
	assert.equal(view.metrics.length, 3);
	assert.notEqual(view.score, null);
	village.environment.totalScore = null;
	village.environment.status = 'insufficient-data';
	village.environment.scores.air = null;
	view = villageEcoCardPresentation(village);
	assert.equal(view.status, 'partial');
	assert.equal(view.score, null);
	assert.equal(view.metrics.length, 3);
	for (const key of Object.keys(village.environment.scores) as (keyof typeof village.environment.scores)[])
		village.environment.scores[key] = null;
	view = villageEcoCardPresentation(village);
	assert.equal(view.status, 'empty');
	assert.equal(view.metrics.length, 0);
	assert.match(view.note, /尚未收录/);
});

test('实际行程页连续点击只生成一次，处理完成恢复按钮，未触发保存', async () => {
	let calls = 0,
		saved = 0,
		finish!: (value: { plan: null; reasons: string[] }) => void;
	const page = component('../pages-sub/trips/index.vue', {
		'@dcloudio/uni-app': { onShow: () => {} },
		'../../components/FeedbackState.vue': Feedback,
		'../../api/runtime': { DATA_SOURCE: 'mock' },
		'../../stores/session': {
			useSessionStore: () =>
				reactive({
					authRevision: 0,
					user: null,
					preferences: defaultPreferences(),
					ensureReady: async () => {},
				}),
		},
		'../../utils/navigation': {
			openTrip: () => {},
			openUser: () => {},
			openPreferences: () => {},
		},
		'../../api/travel': {
			travelApi: {
				preview: async () => {
					calls++;
					return new Promise((resolve) => {
						finish = resolve;
					});
				},
				saveTrip: async () => {
					saved++;
				},
				trips: async () => ({ items: [], total: 0 }),
			},
		},
	});
	const ui = mount(page);
	try {
		const budgetInput = find(ui.root, (n) => n.type === 'input')!;
		(budgetInput.props['onUpdate:modelValue'] as (value: string) => void)('1200');
		await flush();
		const button = find(
			ui.root,
			(n) => n.type === 'button' && text(n).includes('生成参考行程'),
		)!;
		click(button);
		click(button);
		await flush();
		assert.equal(calls, 1);
		assert.equal(saved, 0);
		assert.equal(button.props.disabled, true);
		finish({ plan: null, reasons: ['预算条件下没有匹配乡村'] });
		await flush();
		assert.equal(button.props.disabled, false);
		assert.match(text(ui.root), /暂无可安排的行程/);
	} finally {
		ui.close();
	}
});

test('实际行程删除确认防重复，取消不删除，失败保留快照且不自动重放', async () => {
	let onLoad!: (query: { id: string }) => void, onShow!: () => void;
	let modal!: { success: (value: { confirm: boolean }) => Promise<void> | void };
	let dialogs = 0,
		deletes = 0,
		navigations = 0;
	const host = globalThis as unknown as { uni?: unknown },
		previous = host.uni;
	host.uni = {
		showModal: (value: typeof modal) => {
			dialogs++;
			modal = value;
		},
		navigateBack: () => {
			navigations++;
		},
	};
	const page = component('../pages-sub/trips/detail.vue', {
		'@dcloudio/uni-app': {
			onLoad: (callback: typeof onLoad) => {
				onLoad = callback;
			},
			onShow: (callback: typeof onShow) => {
				onShow = callback;
			},
		},
		'../../components/FeedbackState.vue': Feedback,
		'../../api/runtime': { DATA_SOURCE: 'mock' },
		'../../stores/session': {
			useSessionStore: () =>
				reactive({
					authRevision: 0,
					user: null,
					ensureReady: async () => {},
					handleRemoteError: () => {},
				}),
		},
		'../../utils/navigation': { openUser: () => {} },
		'../../api/travel': {
			travelApi: {
				trip: async () => ({ id: 1, createdAt: '2026-01-01', plan: {} }),
				deleteTrip: async () => {
					deletes++;
					throw new Error('删除超时，请核对行程状态');
				},
			},
		},
	});
	const ui = mount(page);
	try {
		onLoad({ id: '1' });
		onShow();
		await flush();
		const button = find(ui.root, (n) => n.type === 'button' && text(n).includes('删除此行程'))!;
		click(button);
		click(button);
		assert.equal(dialogs, 1);
		await modal.success({ confirm: false });
		await flush();
		assert.equal(deletes, 0);
		click(button);
		await modal.success({ confirm: true });
		await flush();
		assert.equal(deletes, 1);
		assert.equal(navigations, 0);
		assert.match(text(ui.root), /删除此行程/);
		assert.match(text(ui.root), /暂时无法加载，请稍后重试/);
		assert.equal(button.props.disabled, false);
	} finally {
		ui.close();
		host.uni = previous;
	}
});

test('9C删除确认框属于发起账号；A切换B后确认旧窗口不得删除B的行程', async () => {
	let load!: (query: { id: string }) => void, show!: () => void;
	let modal!: { success: (value: { confirm: boolean }) => Promise<void> | void };
	let deletes = 0;
	const runtime = globalThis as unknown as { uni?: unknown },
		previous = runtime.uni;
	runtime.uni = {
		showModal: (value: typeof modal) => {
			modal = value;
		},
	};
	const session = reactive({
		authRevision: 0,
		user: { id: 1 },
		ensureReady: async () => {},
		handleRemoteError: () => {},
	});
	const ui = mount(
		component('../pages-sub/trips/detail.vue', {
			'@dcloudio/uni-app': {
				onLoad: (fn: typeof load) => {
					load = fn;
				},
				onShow: (fn: typeof show) => {
					show = fn;
				},
			},
			'../../components/FeedbackState.vue': Feedback,
			'../../api/runtime': { DATA_SOURCE: 'api' },
			'../../stores/session': { useSessionStore: () => session },
			'../../api/travel': {
				travelApi: {
					trip: async () => ({ id: 1, createdAt: '2026-10-16', plan: {} }),
					deleteTrip: async () => {
						deletes++;
					},
				},
			},
		}),
	);
	try {
		load({ id: '1' });
		show();
		await flush();
		click(find(ui.root, (n) => n.type === 'button' && text(n).includes('删除此行程'))!);
		session.user.id = 2;
		session.authRevision++;
		await flush();
		await modal.success({ confirm: true });
		assert.equal(deletes, 0);
	} finally {
		ui.close();
		runtime.uni = previous;
	}
});
