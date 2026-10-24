<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageCard from '../../components/VillageCard.vue';
import ComparisonTray from '../../components/ComparisonTray.vue';
import ListMore from '../../components/ListMore.vue';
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
	if (loading.value) return;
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
	<view class="page">
		<DemoNotice /><text class="eyebrow">FIND YOUR COUNTRYSIDE</text
		><text class="page-title">让风景，刚好适合你。</text
		><text class="page-subtitle">每一次推荐，都有自己的理由。</text>
		<view class="preference-panel" @click="openPreferences"
			><view
				><text class="preference-title">你的旅行偏好</text
				><text class="preference-copy">{{ preferenceLabel }}</text></view
			><text class="section-link">设置偏好 →</text></view
		>
		<view v-if="quickTag" class="quick-filter row-between"
			><text>快捷分类：{{ TAGS.find((tag) => tag.id === quickTag)?.name }}</text
			><button class="inline-action" :disabled="loading" @click="clearTag">
				清除分类
			</button></view
		>
		<view class="search"
			><text class="search-symbol">⌕</text
			><input
				v-model="keyword"
				placeholder="搜索推荐中的乡村或特色"
				maxlength="100"
				confirm-type="search"
			/><button v-if="keyword" class="search-action" @click="keyword = ''">清除</button></view
		>
		<ComparisonTray />
		<button class="inline-action" :disabled="loading" @click="retryLoad">重新生成推荐</button>
		<text v-if="result" class="status-note"
			>以下为本次生成的推荐快照，不代表实时生态监测；返回保留展开，需最新资料可主动重新生成。</text
		>
		<scroll-view scroll-x class="sort-scroll"
			><view class="sort-list"
				><button
					v-for="option in SORT_OPTIONS"
					:key="option.value"
					class="sort-option"
					:class="{ active: sort === option.value }"
					:disabled="loading"
					@click="changeSort(option.value)"
				>
					{{ option.label }}</button
				><button
					class="sort-option"
					:class="{ active: sort === 'distance' }"
					:disabled="loading || !session.preferences.origin"
					@click="changeSort('distance')"
				>
					距离最近
				</button></view
			></scroll-view
		>
		<view v-if="!loading && !error" class="result-heading row-between"
			><text
				>找到 <text class="result-count">{{ rows.length }}</text> 个乡野去处</text
			><text class="result-note">{{
				sort === 'recommended' ? '按匹配指数排序' : '保留原推荐指数'
			}}</text></view
		>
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
		<template v-if="!loading && !error"
			><VillageCard
				v-for="item in visibleRows"
				:key="item.village.id"
				:village="item.village"
				:recommendation="item.recommendation"
				:recommendation-preferences="resultPreferences"
			/><ListMore
				v-if="rows.length"
				:loading="false"
				:has-more="visibleCount < rows.length"
				:count="visibleRows.length"
				:total="rows.length"
				@more="showMore"
			/>
			<view v-if="result" class="data-footnote"
				>{{
					result.meta.excludedInsufficientData
				}}
				个乡村资料不足（生态评价、费用或坐标缺失），未参与推荐；缺失值不按0分补齐。<text
					v-if="result.meta.excludedInsufficientResources"
					>旅游资源评价待录入，排除
					{{ result.meta.excludedInsufficientResources }} 个。</text
				><text v-if="result.meta.filteredBudget"
					>预算条件排除 {{ result.meta.filteredBudget }} 个。</text
				><text v-if="result.meta.filteredDistance"
					>距离条件排除 {{ result.meta.filteredDistance }} 个。</text
				><text v-if="result.meta.excludedInvalidData"
					>评分或坐标无效，排除 {{ result.meta.excludedInvalidData }} 个。</text
				><text
					v-if="
						result.meta.totalEligible !== undefined &&
						result.meta.totalEligible > result.items.length
					"
					>共有 {{ result.meta.totalEligible }} 个符合条件的乡村，当前展示前
					{{ result.items.length }} 个。</text
				><text class="rule-note section-link" @click="openVillageList()"
					>浏览全部乡村 →</text
				><text class="rule-note"
					>{{ DATA_SOURCE === 'api' ? '服务端规则' : '本机演示规则' }}：{{
						result.meta.ruleVersion
					}}
					· 评分与理由可在详情查看</text
				><text v-if="DATA_SOURCE === 'api'" class="rule-note">{{
					result.meta.runId ? '本次推荐已保存到当前账号' : '未连接账号，本次推荐不保存'
				}}</text></view
			></template
		>
	</view>
</template>
<style scoped lang="scss">
.preference-panel {
	margin-top: 30rpx;
	border: 1rpx solid #dfe6d0;
	background: #edf1e1;
	padding: 26rpx;
	border-radius: 18rpx;
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 18rpx;
}
.preference-title {
	font-size: 28rpx;
	display: block;
	font-weight: 600;
}
.preference-copy {
	display: block;
	margin-top: 10rpx;
	font-size: 23rpx;
	color: #768667;
}
.preference-panel .section-link {
	white-space: nowrap;
}
.quick-filter {
	font-size: 24rpx;
	color: #6d8060;
	margin-top: 20rpx;
}
.sort-scroll {
	white-space: nowrap;
	margin-bottom: 25rpx;
}
.sort-list {
	display: inline-flex;
	gap: 22rpx;
}
.sort-option {
	margin: 0;
	padding: 12rpx 0;
	font-size: 25rpx;
	line-height: 1.6;
	color: #8c937f;
	background: none;
	border-radius: 0;
	border-bottom: 3rpx solid transparent;
}
.sort-option.active {
	color: #365e41;
	border-color: #57774a;
	font-weight: 600;
}
.sort-option[disabled] {
	color: #bec4b4;
	background: none;
}
.result-heading {
	font-size: 26rpx;
	margin: 0 0 24rpx;
}
.result-count {
	color: #426b46;
	font-weight: 600;
}
.result-note {
	color: #99a08b;
	font-size: 21rpx;
}
.data-footnote {
	color: #969d88;
	font-size: 22rpx;
	line-height: 1.8;
	padding: 10rpx 0 28rpx;
}
.rule-note {
	display: block;
	margin-top: 10rpx;
}
</style>
