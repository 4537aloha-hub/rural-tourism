<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageCard from '../../components/VillageCard.vue';
import ComparisonTray from '../../components/ComparisonTray.vue';
import ListMore from '../../components/ListMore.vue';
import TravelGlyph from '../../components/TravelGlyph.vue';
import { tourismApi, DATA_SOURCE } from '../../api/tourism';
import { SORT_OPTIONS, TAGS, tagNames } from '../../config/tourism';
import { useSessionStore } from '../../stores/session';
import { openPreferences, openVillageList } from '../../utils/navigation';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled, PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import type { Preferences, RecommendationResponse, SortMode, Village } from '../../types/tourism';
const session = useSessionStore();
const loading = ref(true),
	error = ref(''),
	keyword = ref(''),
	quickTag = ref<number | null>(null),
	sort = ref<SortMode>('recommended');
const villages = ref<Village[]>([]),
	result = ref<RecommendationResponse | null>(null);
const resultPreferences = ref<Preferences | null>(null);
const showResultNotes = ref(false);
// 使用真实系统留白，效果图中的状态栏与微信胶囊不作伪造。
const statusInset = (() => {
	try {
		const info =
			typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync();
		const status =
			typeof info.statusBarHeight === 'number' && info.statusBarHeight > 0
				? info.statusBarHeight
				: 20;
		const capsule =
			typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function'
				? wx.getMenuButtonBoundingClientRect()
				: null;
		return Math.max(
			status,
			capsule && Number.isFinite(capsule.bottom) ? capsule.bottom - 36 : 0,
		);
	} catch {
		return 20;
	}
})();
let requestId = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		requestId++;
		loading.value = false;
	},
);
watch(
	() => session.authRevision,
	() => {
		requestId++;
		result.value = null;
		villages.value = [];
		resultPreferences.value = null;
		loading.value = false;
		error.value = '账号状态已变化，请主动重新生成推荐。';
	},
	{ flush: 'sync' },
);
let loadedSort: SortMode | null = null;
let loadedAt = 0;
let loadedAuthRevision: number | undefined;
const visibleCount = ref(8);
const villageById = computed(() => new Map(villages.value.map((v) => [v.id, v])));
const rows = computed(() =>
	(result.value?.items ?? []).flatMap((recommendation) => {
		const village = villageById.value.get(recommendation.villageId);
		const search = keyword.value.trim().toLowerCase();
		return village &&
			(!search ||
				`${village.name}${village.subtitle}${tagNames(village.tagIds).join('')}`
					.toLowerCase()
					.includes(search))
			? [{ village, recommendation }]
			: [];
	}),
);
const visibleRows = computed(() => rows.value.slice(0, visibleCount.value));
function showMore() {
	visibleCount.value += 8;
}
watch(keyword, () => {
	visibleCount.value = 8;
});
const preferenceLabel = computed(
	() =>
		tagNames(quickTag.value ? [quickTag.value] : session.preferences.tagIds).join(' · ') ||
		'尚未选择旅游兴趣',
);

const hasPreferences = computed(
	() =>
		!!quickTag.value ||
		session.preferences.tagIds.length > 0 ||
		typeof session.preferences.budgetMin === 'number' ||
		typeof session.preferences.budgetMax === 'number' ||
		typeof session.preferences.distanceLimitKm === 'number' ||
		session.preferences.weightMode === 'custom',
);
const preferenceSummary = computed(() => {
	const p = session.preferences;
	const budget =
		typeof p.budgetMin === 'number' && typeof p.budgetMax === 'number'
			? `¥${p.budgetMin}–${p.budgetMax}/人`
			: typeof p.budgetMax === 'number'
				? `¥${p.budgetMax}以内/人`
				: typeof p.budgetMin === 'number'
					? `¥${p.budgetMin}起/人`
					: '不限预算';
	const distance =
		typeof p.distanceLimitKm === 'number' ? `${p.distanceLimitKm}km 内` : '不限距离';
	return [preferenceLabel.value, budget, distance].join(' · ');
});
const distanceAvailable = computed(
	() =>
		!!session.preferences.origin &&
		(result.value?.items ?? []).some(
			(item) =>
				typeof item.distanceKm === 'number' &&
				Number.isFinite(item.distanceKm) &&
				item.distanceKm >= 0,
		),
);

async function load() {
	if (!scope.active || (loading.value && requestId > 0)) return;
	const ticket = scope.begin();
	const currentId = ++requestId;
	loading.value = true;
	error.value = '';
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		const authRevision = session.authRevision;
		const preferences: Preferences = JSON.parse(
			JSON.stringify({
				...session.preferences,
				tagIds: quickTag.value ? [quickTag.value] : session.preferences.tagIds,
			}),
		);
		const response = await tourismApi.recommend(preferences, sort.value);
		if (ticket.current() && currentId === requestId && authRevision === session.authRevision) {
			visibleCount.value = 8;
			loadedSort = sort.value;
			loadedAt = Date.now();
			loadedAuthRevision = authRevision;
			villages.value = response.villages ?? [];
			result.value = response;
			resultPreferences.value = preferences;
		}
	} catch (cause) {
		if (ticket.current() && currentId === requestId && !isRequestCancelled(cause)) {
			session.handleRemoteError?.(cause);
			if (ticket.current())
				error.value = cause instanceof Error ? cause.message : '推荐暂时无法加载';
		}
	} finally {
		if (ticket.current() && currentId === requestId) loading.value = false;
		ticket.finish();
	}
}
function changeSort(value: SortMode) {
	if (loading.value || sort.value === value) return;
	sort.value = value;
	void load();
}
function clearTag() {
	if (loading.value) return;
	quickTag.value = null;
	void load();
}
function retryLoad() {
	if (!loading.value) return load();
}
onShow(() => {
	if (result.value && Date.now() - loadedAt >= PAGE_SNAPSHOT_TTL_MS) {
		result.value = null;
		villages.value = [];
		error.value = '推荐快照已过期，请主动重新生成以获取最新资料。';
		return;
	}
	if (session.discovery) {
		keyword.value = session.discovery.keyword;
		quickTag.value = session.discovery.tagId;
		session.discovery = null;
	}
	if (sort.value === 'distance' && !session.preferences.origin) sort.value = 'recommended';
	const currentPreferences = {
		...session.preferences,
		tagIds: quickTag.value ? [quickTag.value] : session.preferences.tagIds,
	};
	// 本页返回时保留已生成结果和展开数量；偏好/排序变化仍按原流程重新生成。
	if (
		result.value &&
		!error.value &&
		loadedSort === sort.value &&
		loadedAuthRevision === session.authRevision &&
		JSON.stringify(resultPreferences.value) === JSON.stringify(currentPreferences)
	)
		return;
	void load();
});
</script>
<template>
	<view class="recommend-page" :style="{ '--recommend-status': `${statusInset}px` }">
		<view class="recommend-header">
			<text class="recommend-title">为你推荐</text>
			<text class="recommend-subtitle">让风景，刚好适合你。</text>
			<text class="recommend-caption">每一次推荐，都有自己的理由。</text>
		</view>
		<button class="preference-panel" @click="openPreferences">
			<view class="preference-icon"><TravelGlyph name="leaf" /></view>
			<view class="preference-content">
				<text class="preference-title">你的旅行偏好</text>
				<text class="preference-copy" :aria-label="preferenceSummary">{{
					hasPreferences ? preferenceSummary : preferenceLabel
				}}</text>
			</view>
			<text class="preference-edit">设置偏好 →</text>
		</button>
		<view class="recommend-search">
			<TravelGlyph name="search" />
			<input
				v-model="keyword"
				placeholder="搜索推荐中的乡村或特色..."
				placeholder-style="color: #969c91"
				maxlength="100"
				confirm-type="search"
			/>
			<button
				v-if="keyword"
				class="search-clear"
				aria-label="清除推荐搜索"
				@click="keyword = ''"
			>
				×
			</button>
		</view>
		<view class="recommend-filters">
			<scroll-view scroll-x class="sort-scroll" :show-scrollbar="false">
				<view class="sort-list">
					<button
						v-for="option in SORT_OPTIONS"
						:key="option.value"
						class="sort-option"
						:class="{ active: sort === option.value }"
						:aria-pressed="sort === option.value"
						:disabled="loading"
						@click="changeSort(option.value)"
					>
						{{ option.label }}
					</button>
					<button
						v-if="distanceAvailable || sort === 'distance'"
						class="sort-option"
						:class="{ active: sort === 'distance' }"
						:aria-pressed="sort === 'distance'"
						:disabled="loading || !distanceAvailable"
						@click="changeSort('distance')"
					>
						距离最近
					</button>
				</view>
			</scroll-view>
			<button
				class="filter-menu"
				aria-label="筛选与推荐范围规则"
				:aria-expanded="showResultNotes"
				@click="showResultNotes = true"
			>
				<view class="filter-menu-lines" aria-hidden="true"><view /><view /><view /></view>
			</button>
		</view>
		<view v-if="session.storageWarning || session.remoteError" class="recommend-warning">{{
			session.storageWarning || session.remoteError
		}}</view>
		<view class="recommend-results">
			<FeedbackState
				loading-title="正在生成乡村推荐"
				:loading="loading"
				:error="error"
				:empty="!loading && !error && !rows.length"
				empty-title="暂时没有匹配的乡村"
				:empty-text="
					keyword
						? '没有包含这个关键词的推荐，试试清除搜索或放宽偏好。'
						: '试试不限预算、扩大距离，或调整旅游兴趣。'
				"
				:action-text="error ? '重新加载' : '调整偏好'"
				@action="error ? retryLoad() : openPreferences()"
			/>
			<template v-if="!loading && !error">
				<VillageCard
					v-for="item in visibleRows"
					:key="item.village.id"
					:village="item.village"
					:recommendation="item.recommendation"
					:recommendation-preferences="resultPreferences"
					presentation="reference-recommend"
				/>
				<ListMore
					v-if="rows.length"
					:loading="false"
					:has-more="visibleCount < rows.length"
					:count="visibleRows.length"
					:total="rows.length"
					@more="showMore"
				/>
			</template>
		</view>
		<view
			v-if="showResultNotes"
			class="recommend-options-mask"
			@click="showResultNotes = false"
		>
			<view class="recommend-options" role="dialog" aria-label="筛选与推荐设置" @click.stop>
				<view class="options-heading"
					><text>筛选与推荐</text
					><button aria-label="关闭筛选设置" @click="showResultNotes = false">
						关闭
					</button></view
				>
				<scroll-view scroll-y class="options-scroll">
					<button class="options-action" @click="openPreferences">设置旅行偏好 →</button>
					<view v-if="quickTag" class="quick-filter"
						><text>当前分类 · {{ TAGS.find((tag) => tag.id === quickTag)?.name }}</text
						><button class="clear-filter" :disabled="loading" @click="clearTag">
							清除分类
						</button></view
					>
					<button
						class="options-action regenerate"
						:disabled="loading"
						@click="retryLoad"
					>
						重新生成推荐
					</button>
					<ComparisonTray />
					<view v-if="result" class="recommendation-notes">
						<text class="notes-title">推荐范围与规则</text>
						<text>本次推荐基于已载入资料，生态评价非实时监测。</text>
						<text>返回页面保留本次排序与展开数量，获取最新资料请主动重新生成。</text>
						<text
							>{{
								result.meta.excludedInsufficientData
							}}
							个乡村资料不足（生态评价、费用或坐标缺失），未参与推荐；缺失值不按0分补齐。</text
						>
						<text v-if="result.meta.excludedInsufficientResources"
							>旅游资源评价待录入，排除
							{{ result.meta.excludedInsufficientResources }} 个。</text
						>
						<text v-if="result.meta.filteredBudget"
							>预算条件排除 {{ result.meta.filteredBudget }} 个。</text
						>
						<text v-if="result.meta.filteredDistance"
							>距离条件排除 {{ result.meta.filteredDistance }} 个。</text
						>
						<text v-if="result.meta.excludedInvalidData"
							>评分或坐标无效，排除 {{ result.meta.excludedInvalidData }} 个。</text
						>
						<text
							v-if="
								result.meta.totalEligible !== undefined &&
								result.meta.totalEligible > result.items.length
							"
							>共有 {{ result.meta.totalEligible }} 个符合条件的乡村，当前展示前
							{{ result.items.length }} 个。</text
						>
						<button class="options-action" @click="openVillageList()">
							浏览全部乡村 →
						</button>
						<text
							>{{ DATA_SOURCE === 'api' ? '服务端规则' : '本机演示规则' }}：{{
								result.meta.ruleVersion
							}}
							· 评分与理由可在详情查看</text
						>
						<text v-if="DATA_SOURCE === 'api'">{{
							result.meta.runId
								? '本次推荐已保存到当前账号'
								: '未连接账号，本次推荐不保存'
						}}</text>
					</view>
					<DemoNotice />
				</scroll-view>
			</view>
		</view>
	</view>
</template>
<style scoped lang="scss">
.recommend-page {
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	padding: 0 44rpx 32rpx;
	padding-bottom: calc(32rpx + env(safe-area-inset-bottom));
	background: #f9f8ef;
	color: #193e2b;
}
.recommend-header {
	position: relative;
	margin: 0 -44rpx;
	padding: calc(var(--recommend-status) + 92rpx) 56rpx 0;
}
.recommend-header::before {
	content: '';
	position: absolute;
	top: var(--recommend-status);
	right: 0;
	width: 100%;
	height: 390rpx;
	background: url('/static/recommend/mountains.png') right top / 100% 100% no-repeat;
	pointer-events: none;
}
.recommend-header > text {
	position: relative;
}
.recommend-title {
	display: block;
	font-family: 'Songti SC', 'STSong', 'SimSun', serif;
	font-weight: 700;
	font-size: 76rpx;
	line-height: 1.3;
}
.recommend-subtitle {
	display: block;
	font-family: 'Songti SC', 'STSong', 'SimSun', serif;
	font-size: 46rpx;
	line-height: 1.4;
	margin-top: 4rpx;
}
.recommend-caption {
	display: block;
	color: #6c7868;
	font-size: 28rpx;
	line-height: 1.5;
	margin-top: 8rpx;
}
.preference-panel {
	display: flex;
	align-items: center;
	gap: 20rpx;
	width: 100%;
	min-height: 142rpx;
	margin: 46rpx 0 0;
	padding: 24rpx;
	background: #e9efd9;
	color: #1c3527;
	border: 1rpx solid #e4ead5;
	border-radius: 28rpx;
	text-align: left;
	line-height: 1.5;
}
.preference-panel::after {
	border: 0;
}
.preference-icon {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 80rpx;
	height: 80rpx;
	border-radius: 50%;
	background: #dfe9cb;
	color: #6b924c;
	flex-shrink: 0;
}
.preference-icon .travel-glyph {
	width: 48rpx;
	height: 48rpx;
}
.preference-content {
	flex: 1;
	min-width: 0;
}
.preference-title {
	display: block;
	font-size: 32rpx;
	font-weight: 600;
	line-height: 1.45;
}
.preference-copy {
	display: block;
	margin-top: 4rpx;
	font-size: 28rpx;
	color: #959d87;
	line-height: 1.5;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.preference-edit {
	flex-shrink: 0;
	color: #244832;
	font-size: 28rpx;
	white-space: nowrap;
}
.recommend-search {
	display: flex;
	align-items: center;
	gap: 20rpx;
	height: 92rpx;
	margin-top: 34rpx;
	border: 1rpx solid #e0e2d7;
	border-radius: 52rpx;
	background: #fffef9;
	padding: 0 24rpx;
}
.recommend-search .travel-glyph {
	width: 32rpx;
	height: 32rpx;
	transform: scale(0.7);
	transform-origin: center;
	color: #939b8e;
}
.recommend-search input {
	flex: 1;
	min-width: 0;
	width: 0;
	height: 64rpx;
	line-height: 64rpx;
	font-size: 28rpx;
	color: #344c37;
}
.search-clear {
	flex-shrink: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 60rpx;
	height: 88rpx;
	padding: 0;
	margin: 0 -12rpx 0 0;
	background: transparent;
	font-size: 36rpx;
	color: #73806f;
}
.recommend-filters {
	display: flex;
	align-items: center;
	gap: 8rpx;
	margin-top: 32rpx;
	margin-right: -44rpx;
	height: 76rpx;
}
.sort-scroll {
	flex: 1;
	min-width: 0;
	white-space: nowrap;
}
.sort-list {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	padding-right: 4rpx;
}
.sort-option {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	margin: 0;
	padding: 0 20rpx;
	height: 72rpx;
	border-radius: 40rpx;
	border: 0;
	background: #eeeee5;
	color: #394336;
	font-size: 28rpx;
	line-height: 1;
	white-space: nowrap;
}
.sort-option.active {
	background: #24563e;
	color: #fffef9;
	font-weight: 600;
}
.sort-option[disabled] {
	opacity: 0.65;
}
.filter-menu {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 72rpx;
	height: 72rpx;
	padding: 0;
	margin: 0;
	border-radius: 40rpx 0 0 40rpx;
	background: #eeeee5;
}
.filter-menu-lines {
	width: 28rpx;
	display: flex;
	flex-direction: column;
	gap: 7rpx;
}
.filter-menu-lines view {
	height: 3rpx;
	border-radius: 2rpx;
	background: #263b30;
}
.recommend-results {
	margin-top: 44rpx;
}
.recommend-warning {
	margin-top: 24rpx;
	padding: 16rpx;
	background: #f7efdd;
	color: #805b26;
	border-radius: 12rpx;
	font-size: 26rpx;
	overflow-wrap: anywhere;
}
.recommend-options-mask {
	position: fixed;
	inset: 0;
	z-index: 1001;
	background: rgba(20, 40, 27, 0.3);
	display: flex;
	align-items: flex-end;
}
.recommend-options {
	width: 100%;
	max-height: 82vh;
	padding: 24rpx 32rpx calc(24rpx + env(safe-area-inset-bottom));
	background: #fffef9;
	border-radius: 28rpx 28rpx 0 0;
}
.options-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-size: 34rpx;
	font-weight: 600;
}
.options-heading button {
	background: transparent;
	margin: 0;
	padding: 12rpx 0 12rpx 24rpx;
	font-size: 28rpx;
	color: #24563e;
}
.options-scroll {
	height: 60vh;
	max-height: 65vh;
}
.options-action {
	margin: 8rpx 0;
	width: 100%;
	text-align: left;
	background: #edf1e4;
	color: #24563e;
	padding: 16rpx 24rpx;
	border-radius: 16rpx;
	font-size: 28rpx;
	line-height: 1.5;
}
.quick-filter {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	font-size: 28rpx;
}
.clear-filter {
	margin: 0;
	padding: 16rpx;
	font-size: 28rpx;
	color: #24563e;
	background: transparent;
}
.recommendation-notes {
	margin: 24rpx 0;
	font-size: 26rpx;
	line-height: 1.7;
	color: #64715f;
	overflow-wrap: anywhere;
}
.recommendation-notes > text {
	display: block;
	margin-top: 12rpx;
}
.recommendation-notes .notes-title {
	font-weight: 600;
	color: #193e2b;
	font-size: 30rpx;
}
.search-clear::after,
.sort-option::after,
.filter-menu::after,
.options-heading button::after,
.options-action::after,
.clear-filter::after {
	border: 0;
}
</style>
