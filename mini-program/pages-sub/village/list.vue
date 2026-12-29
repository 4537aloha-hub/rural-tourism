<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
import DetailLineIcon from '../../components/DetailLineIcon.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageListCard from '../../components/VillageListCard.vue';
import ComparisonTray from '../../components/ComparisonTray.vue';
import { tourismApi } from '../../api/tourism';
import { TAGS, tagNames } from '../../config/tourism';
import { useComparisonStore } from '../../stores/comparison';
import { useSessionStore } from '../../stores/session';
import { createPagedList } from '../../utils/pagedList';
import { PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import { isDemoVillage } from '../../utils/villageData';
import { ecologyExplanation } from '../../utils/recommendationExplanation';
import { searchEmptyPresentation } from '../../utils/searchPresentation';
import type { Village } from '../../types/tourism';

const { onLoad, onReachBottom, onUnload } = lifecycle;
const VILLAGE_DETAIL_PAGE = '/pages-sub/village/detail';
const session = useSessionStore();

function getComparisonStore() {
	try {
		return useComparisonStore();
	} catch {
		return null;
	}
}
const hasComparisonEntries = computed(() => (getComparisonStore()?.entries.length ?? 0) > 0);

const sortOptions = [
	{ value: 'default', label: '综合排序' },
	{ value: 'ecoDesc', label: '生态评分优先' },
	{ value: 'priceAsc', label: '价格从低到高' },
	{ value: 'priceDesc', label: '价格从高到低' },
] as const;

const skeletonCards = [1, 2, 3] as const;

const keyword = ref('');
const tagId = ref<number | null>(null);
const sortMode = ref<'default' | 'ecoDesc' | 'priceAsc' | 'priceDesc'>('default');
const sortOpen = ref(false);
const filterOpen = ref(false);
const ecoFilter = ref<'all' | 'rated' | '80' | '90'>('all');
const retrying = ref(false);
const navStyle = ref<Record<string, string>>({
	paddingTop: '0px',
	'--search-nav-space': '44px',
});

const pager = createPagedList<Village>((page, size, query) =>
	tourismApi.villagesPage(page, size, query),
);
const state = pager.state;

async function load() {
	try {
		await pager.reset({
			keyword: keyword.value.trim(),
			tagId: tagId.value ?? undefined,
		});
	} finally {
		retrying.value = false;
	}
}

let ready = false;
let searchTimer: ReturnType<typeof setTimeout> | undefined;

function search() {
	clearTimeout(searchTimer);
	if (ready) void load();
}

function handleKeywordInput(event: unknown) {
	const value =
		typeof event === 'string'
			? event
			: ((event as { detail?: { value?: string }; target?: { value?: string } })?.detail
					?.value ??
				(event as { target?: { value?: string } })?.target?.value ??
				'');
	keyword.value = String(value);
}

watch(
	[keyword, tagId],
	() => {
		if (!ready) return;
		clearTimeout(searchTimer);
		pager.invalidate();
		searchTimer = setTimeout(() => void load(), 300);
	},
	{ flush: 'sync' },
);

function clear() {
	keyword.value = '';
	tagId.value = null;
	ecoFilter.value = 'all';
	sortMode.value = 'default';
}

function getScore(village: Village): number | null {
	return ecologyExplanation(village).score;
}

function getPrice(village: Village): number | null {
	return isDemoVillage(village) &&
		typeof village.averageCost === 'number' &&
		Number.isFinite(village.averageCost)
		? village.averageCost
		: null;
}

// 完整保留后端返回的全部乡村条目（不滤除数字/测试名称）；仅在用户输入搜索关键词或开启筛选时执行对应过滤。
const sortedVillages = computed(() => {
	let result = [...state.items];
	const trimmed = keyword.value.trim().toLowerCase();
	if (trimmed) {
		result = result.filter((village) => {
			const haystack = [
				village.name,
				village.subtitle,
				village.address,
				...tagNames(village.tagIds ?? []),
			]
				.filter(Boolean)
				.join(' ')
				.toLowerCase();
			return haystack.includes(trimmed);
		});
	}
	if (ecoFilter.value !== 'all') {
		result = result.filter((village) => {
			const score = getScore(village);
			if (ecoFilter.value === 'rated') return score !== null;
			return score !== null && score >= Number(ecoFilter.value);
		});
	}
	if (sortMode.value === 'ecoDesc') {
		result.sort((a, b) => (getScore(b) ?? -1) - (getScore(a) ?? -1));
	} else if (sortMode.value === 'priceAsc') {
		result.sort((a, b) => (getPrice(a) ?? Infinity) - (getPrice(b) ?? Infinity));
	} else if (sortMode.value === 'priceDesc') {
		result.sort((a, b) => (getPrice(b) ?? -Infinity) - (getPrice(a) ?? -Infinity));
	}
	return result;
});

const activeTag = computed(() => TAGS.find((tag) => tag.id === tagId.value) ?? null);
const hasLocalFilter = computed(() => ecoFilter.value !== 'all');
const localFilterHasNoMatch = computed(
	() => hasLocalFilter.value && state.items.length > 0 && sortedVillages.value.length === 0,
);
const resultTitle = computed(() => {
	if (keyword.value.trim()) return '搜索结果';
	if (activeTag.value) return `${activeTag.value.name}乡村`;
	return '全部乡村';
});
const displayTotal = computed(() => {
	if (hasLocalFilter.value || keyword.value.trim()) return sortedVillages.value.length;
	return state.total > 0 ? state.total : state.items.length;
});
const selectedSortLabel = computed(() => {
	if (sortMode.value === 'ecoDesc') return '生态优先';
	if (sortMode.value === 'priceAsc') return '价格升序';
	if (sortMode.value === 'priceDesc') return '价格降序';
	return '综合排序';
});
const emptyPresentation = computed(() =>
	searchEmptyPresentation({
		keyword: keyword.value.trim(),
		tagLabel: activeTag.value?.name ?? null,
		localFilterNoMatch: localFilterHasNoMatch.value,
	}),
);

function selectSort(value: (typeof sortOptions)[number]['value']) {
	sortMode.value = value;
	sortOpen.value = false;
}

function openVillage(village: Village) {
	uni.navigateTo({
		url: VILLAGE_DETAIL_PAGE + '?id=' + encodeURIComponent(String(village.id)),
	});
}

function goBack() {
	uni.navigateBack({ delta: 1 });
}

function isSaved(villageId: number) {
	return (session.favoriteIds ?? []).includes(villageId);
}

function isFavoriteBusy(villageId: number) {
	return (session.pendingFavorites ?? []).includes(villageId);
}

function isCompared(villageId: number) {
	return getComparisonStore()?.entries.some((entry) => entry.id === villageId) ?? false;
}

function toggleComparison(village: Village) {
	const store = getComparisonStore();
	if (!store) return;
	uni.showToast({
		title: store.toggle(village, session.preferences),
		icon: 'none',
	});
}

async function toggleFavorite(village: Village) {
	if (isFavoriteBusy(village.id) || typeof session.toggleFavorite !== 'function') return;
	try {
		const saved = await session.toggleFavorite(village.id);
		uni.showToast({
			title: saved
				? isSaved(village.id)
					? '已加入收藏'
					: '已取消收藏'
				: '已应用，暂未保存到本机',
			icon: 'none',
		});
	} catch (cause) {
		uni.showToast({
			title: cause instanceof Error ? cause.message : '收藏暂时无法更新',
			icon: 'none',
		});
	}
}

function handleEmptyAction() {
	if (state.error) {
		retrying.value = true;
		void Promise.resolve(pager.retry()).finally(() => {
			retrying.value = false;
		});
		return;
	}
	if (localFilterHasNoMatch.value) {
		ecoFilter.value = 'all';
		return;
	}
	if (keyword.value.trim() && tagId.value !== null) {
		clear();
		return;
	}
	if (keyword.value.trim()) {
		keyword.value = '';
		return;
	}
	if (tagId.value !== null) tagId.value = null;
}

function readNavigationMetrics() {
	try {
		const info =
			typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync();
		const statusBar = Number(info.statusBarHeight) || 0;
		const windowWidth = Number(info.windowWidth) || 390;
		let rightSpace = 44;
		if (typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function') {
			const capsule = wx.getMenuButtonBoundingClientRect();
			if (Number.isFinite(capsule.left) && capsule.left > 0)
				rightSpace = Math.max(44, windowWidth - capsule.left + 8);
		}
		navStyle.value = {
			paddingTop: statusBar + 'px',
			'--search-nav-space': rightSpace + 'px',
		};
	} catch {
		navStyle.value = { paddingTop: '20px', '--search-nav-space': '44px' };
	}
}

onLoad((query) => {
	keyword.value = String(query?.keyword || '').slice(0, 100);
	const incomingTagId = Number(query?.tagId);
	if (Number.isInteger(incomingTagId) && TAGS.some((tag) => tag.id === incomingTagId))
		tagId.value = incomingTagId;
	readNavigationMetrics();
	ready = true;
	void load();
});

onReachBottom(() => pager.next());

lifecycle.onHide?.(() => {
	clearTimeout(searchTimer);
	pager.pause();
	sortOpen.value = false;
	filterOpen.value = false;
});

lifecycle.onShow?.(() => {
	pager.resume();
	if (
		ready &&
		!state.loading &&
		(!state.initialized || Date.now() - state.receivedAt >= PAGE_SNAPSHOT_TTL_MS)
	)
		void load();
});

onUnload(() => {
	ready = false;
	clearTimeout(searchTimer);
	pager.pause();
});
</script>

<template>
	<view
		class="village-list-page"
		:class="{ 'has-compare-bar': hasComparisonEntries }"
		@click="sortOpen = false"
	>
		<!-- 顶部导航栏 -->
		<view class="list-nav" :style="navStyle">
			<button class="list-nav__back" aria-label="返回" @click="goBack">
				<DetailLineIcon name="arrow-left" :size="38" color="#1A241E" />
			</button>
			<text class="list-nav__title">乡村列表</text>
			<view class="list-nav__capsule-space" aria-hidden="true" />
		</view>

		<!-- 吸顶搜索与分类胶囊筛选区 -->
		<view class="list-sticky">
			<view class="list-search-box">
				<DetailLineIcon name="search" :size="32" color="#5C6B62" />
				<input
					class="list-search-input"
					type="text"
					confirm-type="search"
					:value="keyword"
					placeholder="搜索乡村名称或特色"
					placeholder-class="list-search-placeholder"
					aria-label="搜索乡村名称或特色"
					@input="handleKeywordInput"
					@confirm="search"
				/>
				<button
					v-if="keyword"
					class="list-search-clear"
					aria-label="清空搜索词"
					@click="keyword = ''"
				>
					<DetailLineIcon name="x" :size="26" color="#5C6B62" />
				</button>
			</view>

			<view class="list-categories">
				<scroll-view class="list-tag-scroll" scroll-x :show-scrollbar="false">
					<view class="list-tag-row">
						<button
							class="list-tag-pill"
							:class="{ 'is-selected': tagId === null }"
							:aria-pressed="tagId === null"
							@click="tagId = null"
						>
							全部
						</button>
						<button
							v-for="tag in TAGS"
							:key="tag.id"
							class="list-tag-pill"
							:class="{ 'is-selected': tagId === tag.id }"
							:aria-pressed="tagId === tag.id"
							@click="tagId = tag.id"
						>
							{{ tag.name }}
						</button>
					</view>
				</scroll-view>
				<view class="list-category-fade" aria-hidden="true" />
			</view>
		</view>

		<!-- 主体结果区 -->
		<view class="list-results">
			<view class="list-results-head">
				<text class="list-results-summary">{{ resultTitle }} · 共 {{ displayTotal }} 个</text>
				<view class="list-controls">
					<view class="list-sort-wrap" @click.stop>
						<button
							class="list-control-pill"
							:class="{ 'is-active': sortMode !== 'default' }"
							:aria-expanded="sortOpen"
							@click="sortOpen = !sortOpen"
						>
							<text>{{ selectedSortLabel }}</text>
							<DetailLineIcon
								name="chevron-down"
								:size="24"
								:color="sortMode !== 'default' ? '#1E4D36' : '#5C6B62'"
							/>
						</button>
						<view v-if="sortOpen" class="list-sort-menu" @click.stop>
							<button
								v-for="option in sortOptions"
								:key="option.value"
								class="list-sort-option"
								:class="{ 'is-selected': sortMode === option.value }"
								@click="selectSort(option.value)"
							>
								<text>{{ option.label }}</text>
								<DetailLineIcon
									v-if="sortMode === option.value"
									name="check"
									:size="26"
									color="#1E4D36"
								/>
							</button>
						</view>
					</view>
					<button
						class="list-control-pill"
						:class="{ 'is-active': hasLocalFilter }"
						:aria-pressed="hasLocalFilter"
						@click.stop="filterOpen = true"
					>
						<DetailLineIcon
							name="filter"
							:size="24"
							:color="hasLocalFilter ? '#1E4D36' : '#5C6B62'"
						/>
						<text>筛选</text>
					</button>
				</view>
			</view>

			<!-- 骨架加载屏：对齐新版横向卡片几何尺寸 -->
			<view
				v-if="state.loading && !state.items.length"
				class="list-card-stack"
				role="status"
				aria-label="正在加载乡村列表"
			>
				<view
					v-for="item in skeletonCards"
					:key="item"
					class="list-skeleton-card"
					aria-hidden="true"
				>
					<view class="list-skeleton-cover list-shimmer" />
					<view class="list-skeleton-body">
						<view class="list-skeleton-title list-shimmer" />
						<view class="list-skeleton-location list-shimmer" />
						<view class="list-skeleton-pills">
							<view class="list-skeleton-pill list-skeleton-pill--md list-shimmer" />
							<view class="list-skeleton-pill list-skeleton-pill--sm list-shimmer" />
						</view>
					</view>
				</view>
			</view>

			<!-- 加载失败态 / 空结果态 -->
			<FeedbackState
				:error="state.error && !state.items.length ? 'request-failed' : ''"
				error-title="加载失败"
				error-text="网络波动或服务繁忙，你的搜索与筛选条件已保留"
				:retrying="retrying"
				:empty="!state.loading && !state.error && sortedVillages.length === 0"
				:empty-title="emptyPresentation.title"
				:empty-text="emptyPresentation.text"
				:show-action="!!state.error || !!emptyPresentation.actionLabel"
				:action-text="state.error ? '重新加载' : emptyPresentation.actionLabel"
				empty-illustration="none"
				@action="handleEmptyAction"
			/>

			<!-- 乡村卡片列表 -->
			<view v-if="sortedVillages.length" class="list-card-stack">
				<VillageListCard
					v-for="village in sortedVillages"
					:key="village.id"
					:village="village"
					:saved="isSaved(village.id)"
					:favorite-busy="isFavoriteBusy(village.id)"
					:show-compare="true"
					:compared="isCompared(village.id)"
					@open="openVillage(village)"
					@favorite="toggleFavorite(village)"
					@compare="toggleComparison(village)"
				/>
			</view>

			<!-- 底部收尾：单行居中分割提示 -->
			<view v-if="sortedVillages.length" class="list-footer">
				<view v-if="state.error" class="list-footer-retry">
					<text class="list-footer-hint">加载更多失败</text>
					<button
						class="list-footer-action"
						:disabled="state.loading"
						@click="pager.retry"
					>
						重新加载
					</button>
				</view>

				<view v-else-if="state.loading" class="list-footer-divider">
					<view class="list-footer-line" />
					<text class="list-footer-text">正在加载更多乡村…</text>
					<view class="list-footer-line" />
				</view>

				<button
					v-else-if="state.hasMore && !hasLocalFilter && !keyword.trim()"
					class="list-load-more"
					@click="pager.next"
				>
					加载更多乡村
				</button>

				<view v-else class="list-footer-divider">
					<view class="list-footer-line" />
					<text class="list-footer-text">已展示全部 {{ displayTotal }} 个乡村</text>
					<view class="list-footer-line" />
				</view>
			</view>
		</view>

		<!-- 生态筛选抽屉 -->
		<view v-if="filterOpen" class="list-filter-mask" @click="filterOpen = false">
			<view class="list-filter-sheet" @click.stop>
				<view class="list-filter-head">
					<view>
						<text class="list-filter-title">筛选乡村</text>
						<text class="list-filter-subtitle">按当前列表中的生态评价筛选</text>
					</view>
					<button class="list-filter-close" aria-label="关闭筛选" @click="filterOpen = false">
						<DetailLineIcon name="x" :size="34" color="#5C6B62" />
					</button>
				</view>

				<text class="list-filter-label">生态评价</text>
				<view class="list-filter-options">
					<button
						class="list-filter-chip"
						:class="{ 'is-selected': ecoFilter === 'all' }"
						@click="ecoFilter = 'all'"
					>
						不限
					</button>
					<button
						class="list-filter-chip"
						:class="{ 'is-selected': ecoFilter === 'rated' }"
						@click="ecoFilter = 'rated'"
					>
						已有评分
					</button>
					<button
						class="list-filter-chip"
						:class="{ 'is-selected': ecoFilter === '80' }"
						@click="ecoFilter = '80'"
					>
						80 分以上
					</button>
					<button
						class="list-filter-chip"
						:class="{ 'is-selected': ecoFilter === '90' }"
						@click="ecoFilter = '90'"
					>
						90 分以上
					</button>
				</view>

				<text class="list-filter-note">
					此条件仅筛选当前已加载的列表，不会修改搜索关键词或分类。
				</text>

				<view class="list-filter-actions">
					<button class="list-filter-btn list-filter-btn--ghost" @click="ecoFilter = 'all'">
						重置
					</button>
					<button
						class="list-filter-btn list-filter-btn--primary"
						@click="filterOpen = false"
					>
						查看结果
					</button>
				</view>
			</view>
		</view>
		<!-- 底部悬浮对比条 -->
		<ComparisonTray />
	</view>
</template>

<style scoped lang="scss">
.village-list-page {
	box-sizing: border-box;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	padding-bottom: calc(36rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(36rpx + env(safe-area-inset-bottom));
	background: #f7f8f9;
	color: #1d2129;
}

.village-list-page.has-compare-bar {
	padding-bottom: calc(156rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(156rpx + env(safe-area-inset-bottom));
}

/* 顶部导航栏 */
.list-nav {
	box-sizing: content-box;
	display: grid;
	grid-template-columns: 88rpx minmax(0, 1fr) var(--search-nav-space);
	align-items: center;
	gap: 8rpx;
	min-height: 96rpx;
	padding-right: 24rpx;
	padding-left: 20rpx;
	background: #f7f8f9;
}

.list-nav__back {
	width: 76rpx;
	height: 76rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	display: flex;
	align-items: center;
	justify-content: center;
}

.list-nav__back:active {
	background: #edf3ef;
}

.list-nav__title {
	min-width: 0;
	color: #1a241e;
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.35;
	text-align: center;
}

.list-nav__capsule-space {
	width: 100%;
	min-height: 76rpx;
}

/* 吸顶搜索与分类区 */
.list-sticky {
	position: sticky;
	top: 0;
	z-index: 20;
	padding: 8rpx 0 18rpx;
	background: rgba(247, 248, 249, 0.96);
	backdrop-filter: blur(10px);
	-webkit-backdrop-filter: blur(10px);
	border-bottom: 1rpx solid #f0f1f3;
}

.list-search-box {
	display: flex;
	align-items: center;
	gap: 14rpx;
	height: 80rpx;
	margin: 0 32rpx;
	padding: 0 24rpx;
	border-radius: 999rpx;
	border: 1rpx solid #f0f1f3;
	background: #ffffff;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.list-search-input {
	flex: 1;
	min-width: 0;
	height: 100%;
	font-size: 28rpx;
	color: #1a241e;
}

.list-search-placeholder {
	color: #8b9890;
	font-size: 28rpx;
}

.list-search-clear {
	width: 48rpx;
	height: 48rpx;
	margin: 0 -8rpx 0 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: #edf3ef;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
}

.list-categories {
	position: relative;
	margin-top: 18rpx;
}

.list-tag-scroll {
	width: 100%;
	white-space: nowrap;
}

.list-tag-row {
	display: inline-flex;
	width: max-content;
	min-width: max-content;
	align-items: center;
	gap: 14rpx;
	padding: 0 56rpx 2rpx 32rpx;
}

.list-tag-pill {
	flex: none;
	margin: 0;
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	border: 1rpx solid #f0f1f3;
	background: #ffffff;
	color: #4e5969;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.25;
	white-space: nowrap;
	transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.list-tag-pill.is-selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
	font-weight: 600;
}

.list-category-fade {
	position: absolute;
	top: 0;
	right: 0;
	bottom: 0;
	width: 48rpx;
	background: linear-gradient(90deg, rgba(247, 248, 249, 0), #f7f8f9);
	pointer-events: none;
}

/* 结果统计与操作栏 */
.list-results {
	padding: 24rpx 32rpx 0;
}

.list-results-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.list-results-summary {
	flex: 1;
	min-width: 0;
	font-size: 26rpx;
	font-weight: 600;
	color: #1a241e;
	line-height: 1.4;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.list-controls {
	display: flex;
	align-items: center;
	gap: 12rpx;
	flex-shrink: 0;
}

.list-sort-wrap {
	position: relative;
}

.list-control-pill {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6rpx;
	height: 60rpx;
	margin: 0;
	padding: 0 20rpx;
	border-radius: 999rpx;
	border: 1rpx solid #dde2da;
	background: #ffffff;
	color: #5c6b62;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1;
	white-space: nowrap;
}

.list-control-pill.is-active {
	border-color: #1e4d36;
	background: #edf3ef;
	color: #1e4d36;
	font-weight: 600;
}

.list-sort-menu {
	position: absolute;
	top: calc(100% + 10rpx);
	right: 0;
	z-index: 30;
	width: 280rpx;
	padding: 8rpx;
	border: 1rpx solid #eaece6;
	border-radius: 24rpx;
	background: #ffffff;
	box-shadow: 0 12rpx 32rpx rgba(26, 36, 30, 0.12);
}

.list-sort-option {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	margin: 0;
	padding: 18rpx 20rpx;
	border: 0;
	border-radius: 16rpx;
	background: transparent;
	color: #1a241e;
	font-size: 26rpx;
	line-height: 1.4;
	text-align: left;
}

.list-sort-option.is-selected {
	background: #edf3ef;
	color: #1e4d36;
	font-weight: 600;
}

/* 卡片列表与骨架屏 */
.list-card-stack {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.list-skeleton-card {
	display: flex;
	align-items: stretch;
	gap: 24rpx;
	padding: 24rpx;
	background: #ffffff;
	border: 1rpx solid #eaece6;
	border-radius: 32rpx;
}

.list-skeleton-cover {
	width: 176rpx;
	height: 176rpx;
	flex-shrink: 0;
	border-radius: 24rpx;
}

.list-skeleton-body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	padding: 6rpx 0;
}

.list-skeleton-title {
	width: 58%;
	height: 36rpx;
	border-radius: 8rpx;
}

.list-skeleton-location {
	width: 42%;
	height: 26rpx;
	border-radius: 8rpx;
}

.list-skeleton-pills {
	display: flex;
	gap: 10rpx;
}

.list-skeleton-pill {
	height: 40rpx;
	border-radius: 12rpx;
}

.list-skeleton-pill--md {
	width: 112rpx;
}

.list-skeleton-pill--sm {
	width: 92rpx;
}

.list-shimmer {
	background-color: #eaece6;
	background-image: linear-gradient(90deg, #eaece6 25%, #f4f6f1 50%, #eaece6 75%);
	background-size: 200% 100%;
	animation: list-shimmer-wave 1.5s ease-in-out infinite;
}

@keyframes list-shimmer-wave {
	0% {
		background-position: 200% 0;
	}
	100% {
		background-position: -200% 0;
	}
}

/* 底部收尾 */
.list-footer {
	padding: 36rpx 0 12rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
}

.list-footer-divider {
	width: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 20rpx;
}

.list-footer-line {
	flex: 1;
	max-width: 100rpx;
	height: 1rpx;
	background: #dde2da;
}

.list-footer-text {
	font-size: 24rpx;
	color: #5c6b62;
	line-height: 1.4;
	white-space: nowrap;
}

.list-load-more {
	margin: 0;
	padding: 14rpx 36rpx;
	border-radius: 999rpx;
	border: 1rpx solid #1e4d36;
	background: transparent;
	color: #1e4d36;
	font-size: 24rpx;
	font-weight: 600;
	line-height: 1.3;
}

.list-footer-retry {
	display: flex;
	align-items: center;
	gap: 16rpx;
}

.list-footer-hint {
	font-size: 24rpx;
	color: #5c6b62;
}

.list-footer-action {
	margin: 0;
	padding: 8rpx 22rpx;
	border-radius: 999rpx;
	border: 1rpx solid #1e4d36;
	background: transparent;
	color: #1e4d36;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.3;
}

/* 筛选抽屉 */
.list-filter-mask {
	position: fixed;
	inset: 0;
	z-index: 100;
	display: flex;
	align-items: flex-end;
	background: rgba(26, 36, 30, 0.32);
}

.list-filter-sheet {
	box-sizing: border-box;
	width: 100%;
	max-width: 750rpx;
	margin: 0 auto;
	padding: 32rpx;
	padding-bottom: calc(32rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(32rpx + env(safe-area-inset-bottom));
	border-radius: 32rpx 32rpx 0 0;
	background: #ffffff;
}

.list-filter-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 16rpx;
}

.list-filter-title,
.list-filter-subtitle {
	display: block;
}

.list-filter-title {
	font-size: 32rpx;
	font-weight: 700;
	color: #1a241e;
	line-height: 1.35;
}

.list-filter-subtitle,
.list-filter-note {
	margin-top: 8rpx;
	font-size: 24rpx;
	color: #5c6b62;
	line-height: 1.5;
}

.list-filter-close {
	width: 64rpx;
	height: 64rpx;
	margin: -8rpx -8rpx 0 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	display: flex;
	align-items: center;
	justify-content: center;
}

.list-filter-label {
	display: block;
	margin: 32rpx 0 16rpx;
	font-size: 28rpx;
	font-weight: 600;
	color: #1a241e;
}

.list-filter-options {
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
}

.list-filter-chip {
	margin: 0;
	padding: 12rpx 26rpx;
	border-radius: 999rpx;
	border: 1rpx solid #eaece6;
	background: #f7f8f5;
	color: #5c6b62;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.3;
}

.list-filter-chip.is-selected {
	border-color: #1e4d36;
	background: #edf3ef;
	color: #1e4d36;
	font-weight: 600;
}

.list-filter-note {
	display: block;
	margin-top: 24rpx;
}

.list-filter-actions {
	display: flex;
	gap: 16rpx;
	margin-top: 28rpx;
}

.list-filter-btn {
	flex: 1;
	height: 84rpx;
	margin: 0;
	border-radius: 20rpx;
	font-size: 28rpx;
	font-weight: 600;
	display: flex;
	align-items: center;
	justify-content: center;
}

.list-filter-btn--ghost {
	border: 1rpx solid #dde2da;
	background: #ffffff;
	color: #5c6b62;
}

.list-filter-btn--primary {
	border: 0;
	background: #1e4d36;
	color: #ffffff;
}

.list-nav__back::after,
.list-search-clear::after,
.list-tag-pill::after,
.list-control-pill::after,
.list-sort-option::after,
.list-load-more::after,
.list-footer-action::after,
.list-filter-close::after,
.list-filter-chip::after,
.list-filter-btn::after {
	border: 0;
}
</style>
