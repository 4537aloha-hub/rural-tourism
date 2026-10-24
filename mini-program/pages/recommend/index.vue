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
	<view class="page recommend-page">
		<view class="recommend-header">
			<text class="page-title">为你推荐</text>
			<text class="page-subtitle">找到适合你的乡村旅行目的地</text>
		</view>
		<button class="preference-panel" @click="openPreferences">
			<view class="preference-icon"><TravelGlyph name="leaf" /></view>
			<view class="preference-content">
				<text class="preference-title">旅行偏好</text>
				<text class="preference-copy">{{
					hasPreferences ? preferenceSummary : '选择兴趣、预算与出行范围'
				}}</text>
			</view>
			<text class="preference-edit"
				>{{ hasPreferences ? '修改' : '去设置' }} <text>›</text></text
			>
		</button>
		<view v-if="quickTag" class="quick-filter row-between">
			<text>当前分类 · {{ TAGS.find((tag) => tag.id === quickTag)?.name }}</text>
			<button class="clear-filter" :disabled="loading" @click="clearTag">清除</button>
		</view>
		<view class="search recommend-search">
			<TravelGlyph name="search" />
			<input
				v-model="keyword"
				placeholder="搜索推荐中的乡村或特色"
				maxlength="100"
				confirm-type="search"
			/>
			<button v-if="keyword" class="search-action" @click="keyword = ''">清除</button>
		</view>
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
		<view class="result-heading">
			<text>{{
				loading ? '正在匹配乡村' : error ? '推荐暂不可用' : `${rows.length} 个匹配乡村`
			}}</text>
			<button class="regenerate" :disabled="loading" @click="retryLoad">
				重新生成 <text>↻</text>
			</button>
		</view>
		<ComparisonTray />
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
				presentation="recommend"
			/>
			<ListMore
				v-if="rows.length"
				:loading="false"
				:has-more="visibleCount < rows.length"
				:count="visibleRows.length"
				:total="rows.length"
				@more="showMore"
			/>
			<view v-if="result" class="recommendation-notes">
				<text class="snapshot-note">本次推荐基于已载入资料，生态评价非实时监测。</text>
				<button
					class="notes-toggle"
					:aria-expanded="showResultNotes"
					@click="showResultNotes = !showResultNotes"
				>
					推荐范围与规则 <text>{{ showResultNotes ? '−' : '＋' }}</text>
				</button>
				<view v-if="showResultNotes" class="data-footnote">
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
					<button class="all-villages" @click="openVillageList()">浏览全部乡村 ›</button>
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
			</view>
		</template>
		<view class="recommend-source"><DemoNotice /></view>
	</view>
</template>
<style scoped lang="scss">
@use '../../styles/tokens' as t;
.recommend-page {
	padding-top: 24rpx;
}
.recommend-header .page-title {
	margin-top: 0;
	font-size: 44rpx;
}
.recommend-header .page-subtitle {
	margin-top: 8rpx;
}
.preference-panel {
	display: flex;
	align-items: center;
	gap: 16rpx;
	width: 100%;
	margin: 32rpx 0 0;
	padding: 24rpx;
	background: t.$color-surface-soft;
	color: t.$color-text;
	border-radius: t.$radius-card;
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
	width: 64rpx;
	height: 64rpx;
	flex-shrink: 0;
	color: t.$color-sage;
}
.preference-content {
	flex: 1;
	min-width: 0;
}
.preference-title {
	font-size: t.$font-body;
	font-weight: 600;
	display: block;
}
.preference-copy {
	display: block;
	margin-top: 8rpx;
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
	overflow-wrap: anywhere;
}
.preference-edit {
	flex-shrink: 0;
	font-size: t.$font-caption;
	color: t.$color-primary;
}
.preference-edit text {
	font-size: 32rpx;
	margin-left: 4rpx;
}
.quick-filter {
	margin-top: 16rpx;
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
}
.clear-filter {
	min-height: 80rpx;
	margin: 0;
	padding: 8rpx 16rpx;
	line-height: 1.5;
	display: flex;
	align-items: center;
	background: transparent;
	color: t.$color-primary;
	font-size: t.$font-caption;
}
.recommend-search {
	margin: 24rpx 0 16rpx;
	padding-left: 16rpx;
	gap: 12rpx;
}
.recommend-search .travel-glyph {
	color: t.$color-text-muted;
}
.sort-scroll {
	white-space: nowrap;
	width: 100%;
	border-bottom: t.$border;
}
.sort-list {
	display: inline-flex;
	align-items: center;
	gap: 28rpx;
	min-width: 100%;
}
.sort-option {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	margin: 0;
	padding: 20rpx 0;
	min-height: 88rpx;
	border-radius: 0;
	border-bottom: 4rpx solid transparent;
	background: transparent;
	color: t.$color-text-secondary;
	line-height: 1.5;
	font-size: t.$font-small;
}
.sort-option.active {
	color: t.$color-primary;
	font-weight: 600;
	border-bottom-color: t.$color-primary;
}
.sort-option[disabled] {
	background: transparent;
}
.result-heading {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 16rpx;
	margin: 8rpx 0;
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
}
.regenerate {
	display: flex;
	align-items: center;
	gap: 8rpx;
	min-height: 88rpx;
	margin: 0;
	padding: 12rpx 0 12rpx 16rpx;
	background: transparent;
	color: t.$color-primary;
	border-radius: 0;
	font-size: t.$font-caption;
	line-height: 1.5;
}
.regenerate text {
	font-size: 32rpx;
}
.clear-filter::after,
.regenerate::after,
.notes-toggle::after,
.all-villages::after {
	border: 0;
}
.recommendation-notes {
	border-top: t.$border;
	margin-top: 8rpx;
	padding-top: 24rpx;
}
.snapshot-note {
	display: block;
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
	line-height: 1.6;
}
.notes-toggle {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	min-height: 88rpx;
	margin: 0;
	padding: 12rpx 0;
	background: transparent;
	font-size: t.$font-caption;
	color: t.$color-primary;
	line-height: 1.5;
}
.data-footnote {
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: 1.7;
	overflow-wrap: anywhere;
}
.data-footnote > text {
	display: block;
	margin-top: 8rpx;
}
.all-villages {
	background: transparent;
	color: t.$color-primary;
	padding: 12rpx 0;
	margin: 0;
	min-height: 88rpx;
	display: flex;
	align-items: center;
	font-size: t.$font-caption;
	text-align: left;
	line-height: 1.5;
}
.recommend-source {
	margin-top: 24rpx;
}
</style>
