<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import ComparisonTray from '../../components/ComparisonTray.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import ListMore from '../../components/ListMore.vue';
import LucideIcon from '../../components/LucideIcon.vue';
import type { DetailIconName } from '../../components/DetailLineIcon.vue';
import RecommendationExplanation from '../../components/RecommendationExplanation.vue';
import RuiButton from '../../components/design-system/RuiButton.vue';
import RuiIcon from '../../components/design-system/RuiIcon.vue';
import RuiSearchBar from '../../components/design-system/RuiSearchBar.vue';
import RuiSectionHeader from '../../components/design-system/RuiSectionHeader.vue';
import RuiTag from '../../components/design-system/RuiTag.vue';
import VillageCard from '../../components/VillageCard.vue';
import { DATA_SOURCE, RUI06_PARTIAL_PREVIEW, tourismApi } from '../../api/tourism';
import { SORT_OPTIONS, TAGS, tagNames } from '../../config/tourism';
import { useComparisonStore } from '../../stores/comparison';
import { useSessionStore } from '../../stores/session';
import { saveLocalRecommendationRun } from '../../utils/travel-storage';
import { openPreferences, openVillage, openVillageList } from '../../utils/navigation';
import { getCapsuleBottomInset, getStatusBarInset } from '../../utils/navigationInset';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled, PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import type {
	Preferences,
	Recommendation,
	RecommendationResponse,
	SortMode,
	Village,
} from '../../types/tourism';

const TAG_ICON_MAP: Record<number, DetailIconName> = {
	1: 'leaf',
	2: 'camera',
	3: 'house',
	4: 'utensils',
	5: 'users',
	6: 'tent',
	7: 'apple',
	8: 'fish',
	9: 'flower-2',
	10: 'footprints',
	11: 'landmark',
	12: 'tractor',
};
const COMMON_TEMP_TAG_IDS = [7, 1, 2, 3, 4, 5, 6, 10] as const;
const RECOMMEND_CACHE_KEY = 'rural-tourism:recommend-cache:v1';

interface RecommendCacheSnapshot {
	version: 1;
	authRevision: number;
	sort: SortMode;
	preferences: Preferences;
	villages: Village[];
	result: RecommendationResponse;
	loadedAt: number;
}

function readRecommendCache(): RecommendCacheSnapshot | null {
	try {
		if (typeof uni === 'undefined' || typeof uni.getStorageSync !== 'function') return null;
		const raw = uni.getStorageSync(RECOMMEND_CACHE_KEY);
		if (!raw) return null;
		const parsed = (
			typeof raw === 'string' ? JSON.parse(raw) : raw
		) as Partial<RecommendCacheSnapshot>;
		if (
			!parsed ||
			parsed.version !== 1 ||
			typeof parsed.authRevision !== 'number' ||
			typeof parsed.sort !== 'string' ||
			typeof parsed.loadedAt !== 'number' ||
			!Number.isFinite(parsed.loadedAt) ||
			!parsed.preferences ||
			typeof parsed.preferences !== 'object' ||
			!Array.isArray(parsed.villages) ||
			!parsed.result ||
			!Array.isArray(parsed.result.items)
		) {
			return null;
		}
		return parsed as RecommendCacheSnapshot;
	} catch {
		return null;
	}
}

function writeRecommendCache(snapshot: RecommendCacheSnapshot) {
	try {
		if (typeof uni === 'undefined' || typeof uni.setStorageSync !== 'function') return;
		uni.setStorageSync(RECOMMEND_CACHE_KEY, JSON.stringify(snapshot));
	} catch {
		/* 本地缓存写入失败不影响页面正常展示。 */
	}
}

function clearRecommendCache() {
	try {
		if (typeof uni === 'undefined') return;
		if (typeof uni.removeStorageSync === 'function') {
			uni.removeStorageSync(RECOMMEND_CACHE_KEY);
		} else if (typeof uni.setStorageSync === 'function') {
			uni.setStorageSync(RECOMMEND_CACHE_KEY, '');
		}
	} catch {
		/* 忽略本地缓存清理异常。 */
	}
}

const session = useSessionStore();
const loading = ref(true);
const retrying = ref(false);
const error = ref('');
const keyword = ref('');
const quickTags = ref<number[]>([]);
const sort = ref<SortMode>('recommended');
const villages = ref<Village[]>([]);
const result = ref<RecommendationResponse | null>(null);
const resultPreferences = ref<Preferences | null>(null);
const showResultNotes = ref(false);
const sheetRendered = ref(false);
const sheetOpen = ref(false);
let sheetAnimTimer: ReturnType<typeof setTimeout> | undefined;

function getComparisonStore() {
	try {
		return useComparisonStore();
	} catch {
		return null;
	}
}
const explanationTarget = ref<{ village: Village; recommendation?: Recommendation } | null>(null);
const explanationRendered = ref(false);
const explanationOpen = ref(false);
let explanationAnimTimer: ReturnType<typeof setTimeout> | undefined;

function setBodyScrollLock(locked: boolean) {
	// #ifdef H5
	if (typeof document !== 'undefined' && document.body) {
		document.body.style.overflow = locked ? 'hidden' : '';
	}
	// #endif
}

function clearExplanationTimer() {
	if (explanationAnimTimer !== undefined) {
		clearTimeout(explanationAnimTimer);
		explanationAnimTimer = undefined;
	}
}

function openExplanationSheet(payload: { village: Village; recommendation?: Recommendation }) {
	clearExplanationTimer();
	explanationTarget.value = payload;
	explanationRendered.value = true;
	setBodyScrollLock(true);
	explanationAnimTimer = setTimeout(() => {
		explanationAnimTimer = undefined;
		explanationOpen.value = true;
	}, 20);
}

function closeExplanationSheet() {
	clearExplanationTimer();
	explanationOpen.value = false;
	setBodyScrollLock(false);
	explanationAnimTimer = setTimeout(() => {
		explanationAnimTimer = undefined;
		explanationRendered.value = false;
		explanationTarget.value = null;
	}, 320);
}

function toggleExplanationCompare() {
	if (!explanationTarget.value) return;
	const store = getComparisonStore();
	if (!store) return;
	uni.showToast({
		title: store.toggle(
			explanationTarget.value.village,
			resultPreferences.value ?? session.preferences,
		),
		icon: 'none',
	});
}

function openExplanationDetail() {
	const id = explanationTarget.value?.village.id;
	if (!id) return;
	closeExplanationSheet();
	openVillage(id);
}

const explanationCompared = computed(() => {
	const id = explanationTarget.value?.village.id;
	const store = getComparisonStore();
	return id && store ? store.entries.some((entry) => entry.id === id) : false;
});

function clearSheetTimer() {
	if (sheetAnimTimer !== undefined) {
		clearTimeout(sheetAnimTimer);
		sheetAnimTimer = undefined;
	}
}

watch(
	showResultNotes,
	(next) => {
		clearSheetTimer();
		if (next) {
			sheetRendered.value = true;
			sheetAnimTimer = setTimeout(() => {
				sheetAnimTimer = undefined;
				sheetOpen.value = true;
			}, 20);
		} else {
			sheetOpen.value = false;
			sheetAnimTimer = setTimeout(() => {
				sheetAnimTimer = undefined;
				sheetRendered.value = false;
			}, 300);
		}
	},
	{ flush: 'sync' },
);

onUnmounted(() => {
	clearSheetTimer();
	clearExplanationTimer();
	setBodyScrollLock(false);
});

const statusInset = getStatusBarInset();
const topSafeInset = Math.max(16, getCapsuleBottomInset(20, 12));

let requestId = 0;
let backgroundRefreshing = false;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		requestId++;
		loading.value = false;
		retrying.value = false;
		backgroundRefreshing = false;
		clearSheetTimer();
		if (!showResultNotes.value) {
			sheetOpen.value = false;
			sheetRendered.value = false;
		}
	},
);
let loadedSort: SortMode | null = null;
let loadedAt = 0;
let loadedAuthRevision: number | undefined;
const visibleCount = ref(8);

function hydrateFromCache(currentPreferences: Preferences): boolean {
	if (result.value) return true;
	const cached = readRecommendCache();
	if (!cached) return false;
	if (
		cached.authRevision !== session.authRevision ||
		cached.sort !== sort.value ||
		JSON.stringify(cached.preferences) !== JSON.stringify(currentPreferences)
	) {
		return false;
	}
	villages.value = cached.villages;
	result.value = cached.result;
	resultPreferences.value = cached.preferences;
	loadedSort = cached.sort;
	loadedAt = cached.loadedAt;
	loadedAuthRevision = cached.authRevision;
	loading.value = false;
	error.value = '';
	return true;
}

const villageById = computed(() => new Map(villages.value.map((village) => [village.id, village])));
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
const preferenceLabels = computed(() => tagNames(session.preferences.tagIds));
const hasPreferences = computed(
	() =>
		session.preferences.tagIds.length > 0 ||
		typeof session.preferences.budgetMin === 'number' ||
		typeof session.preferences.budgetMax === 'number' ||
		typeof session.preferences.distanceLimitKm === 'number' ||
		!!session.preferences.origin ||
		session.preferences.weightMode === 'custom',
);
const preferenceSummary = computed(() => {
	const preferences = session.preferences;
	const summary: string[] = [];
	if (preferenceLabels.value.length) summary.push(preferenceLabels.value.join('、'));
	else if (hasPreferences.value) summary.push('兴趣不限');

	if (preferences.budgetMin !== null || preferences.budgetMax !== null) {
		const minimum = preferences.budgetMin === null ? '不限下限' : `¥${preferences.budgetMin}`;
		const maximum = preferences.budgetMax === null ? '不限上限' : `¥${preferences.budgetMax}`;
		summary.push(`${minimum}–${maximum}/人`);
	}
	if (typeof preferences.distanceLimitKm === 'number')
		summary.push(`${preferences.distanceLimitKm} km 内`);
	else if (preferences.origin) summary.push('已设置出发地');
	if (preferences.weightMode === 'custom') summary.push('自定义关注因素');
	return summary.join('，');
});
const preferenceCopy = computed(() =>
	hasPreferences.value ? preferenceSummary.value : '发现更适合你的乡村',
);
const pageDescription = computed(() =>
	hasPreferences.value ? '结合已保存偏好与现有乡村资料生成参考。' : '',
);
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
const resultDescription = computed(() => {
	if (keyword.value.trim()) return `当前推荐结果中匹配 ${rows.value.length} 个乡村`;
	const total = result.value?.meta.totalEligible;
	return typeof total === 'number' && Number.isFinite(total) && total >= 0
		? `${total} 个符合当前条件`
		: '';
});
const emptyTitle = computed(() =>
	keyword.value.trim() ? '没有找到匹配的乡村' : '暂时没有匹配的乡村',
);
const emptyText = computed(() => {
	if (keyword.value.trim())
		return '当前推荐结果中没有匹配关键词的乡村，清除关键词后可查看原推荐。';
	const meta = result.value?.meta;
	if (meta) {
		const count = (value: unknown) =>
			typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
		const totalCandidates = count(meta.totalCandidates);
		const insufficient =
			count(meta.excludedInsufficientData) + count(meta.excludedInsufficientResources);
		const invalid = count(meta.excludedInvalidData);
		const filtered = count(meta.filteredBudget) + count(meta.filteredDistance);
		if (totalCandidates === 0)
			return '当前暂无可参与推荐的乡村资料，可以浏览全部乡村或稍后再查看。';
		if (insufficient > 0) return '当前可用资料不足，暂时无法提供可靠的推荐结果。';
		if (filtered > 0) return '当前旅行条件与可推荐资料暂不匹配，可调整偏好后重新查看。';
		if (invalid > 0) return '当前乡村资料暂无法核对，暂时无法提供可靠的推荐结果。';
	}
	return '当前条件下暂未找到匹配乡村，可以调整旅行偏好或浏览全部乡村。';
});
const emptyActionText = computed(() => {
	if (error.value) return '重新加载';
	if (keyword.value.trim()) return '清除关键词';
	if (quickTags.value.length) return '清除临时兴趣';
	if (result.value?.meta.totalCandidates === 0) return '查看全部乡村';
	return '调整偏好';
});
const canResetTemporaryOptions = computed(
	() => !!keyword.value || quickTags.value.length > 0 || sort.value !== 'recommended',
);
const tempInterestItems = computed(() => {
	const ids: number[] = [...COMMON_TEMP_TAG_IDS];
	for (const id of quickTags.value) {
		if (!ids.includes(id)) ids.push(id);
	}
	return ids.flatMap((id) => {
		const tag = TAGS.find((item) => item.id === id);
		if (!tag) return [];
		return [{ id: tag.id, name: tag.name, icon: TAG_ICON_MAP[tag.id] ?? 'leaf' }];
	});
});
const sheetPreferenceStatus = computed(() =>
	hasPreferences.value ? preferenceSummary.value : '未设置，按综合条件推荐',
);

watch(keyword, () => {
	visibleCount.value = 8;
});
watch(
	() => session.authRevision,
	() => {
		requestId++;
		result.value = null;
		villages.value = [];
		resultPreferences.value = null;
		loadedSort = null;
		loadedAt = 0;
		loadedAuthRevision = undefined;
		backgroundRefreshing = false;
		loading.value = false;
		retrying.value = false;
		error.value = '';
		clearRecommendCache();
		if (scope.active) void load();
	},
	{ flush: 'sync' },
);

async function load(options: { silent?: boolean } = {}) {
	if (!scope.active) return;
	const hasExistingData = result.value !== null;
	const isSilent = Boolean(options.silent) && hasExistingData;
	if (!isSilent && loading.value && requestId > 0) return;
	if (isSilent && (loading.value || backgroundRefreshing)) return;
	const ticket = scope.begin();
	const currentId = ++requestId;
	if (isSilent) {
		backgroundRefreshing = true;
	} else {
		backgroundRefreshing = false;
		loading.value = true;
		error.value = '';
	}
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		const authRevision = session.authRevision;
		const preferences: Preferences = JSON.parse(
			JSON.stringify({
				...session.preferences,
				tagIds: quickTags.value.length ? [...quickTags.value] : session.preferences.tagIds,
			}),
		);
		const response = await tourismApi.recommend(preferences, sort.value, 100, {
			signal: ticket.signal,
		});
		let displayResponse = response;
		if (
			displayResponse.items.length === 0 &&
			(displayResponse.meta.excludedInsufficientData > 0 ||
				displayResponse.meta.excludedInsufficientResources > 0)
		) {
			try {
				const fallbackPage = await tourismApi.villagesPage(1, 60);
				const activeTagIds = preferences.tagIds ?? [];
				const scored = fallbackPage.items
					.map((village) => {
						const matchedIds = activeTagIds.filter((id) => village.tagIds.includes(id));
						const matchedNames = tagNames(matchedIds);
						const matchRatio = activeTagIds.length
							? matchedIds.length / activeTagIds.length
							: 0.5;
						return { village, matchedIds, matchedNames, matchRatio };
					})
					.filter((entry) => !activeTagIds.length || entry.matchedIds.length > 0);
				const pool = scored.length
					? scored
					: fallbackPage.items.map((village) => ({
							village,
							matchedIds: [] as number[],
							matchedNames: [] as string[],
							matchRatio: 0.3,
						}));
				pool.sort((a, b) => {
					if (b.matchRatio !== a.matchRatio) return b.matchRatio - a.matchRatio;
					if (sort.value === 'price') {
						const costA = a.village.averageCost ?? Number.MAX_SAFE_INTEGER;
						const costB = b.village.averageCost ?? Number.MAX_SAFE_INTEGER;
						return costA - costB;
					}
					return a.village.id - b.village.id;
				});
				const fallbackItems = pool.map((entry, idx) => ({
					villageId: entry.village.id,
					rank: idx + 1,
					totalScore: Math.round((60 + entry.matchRatio * 30) * 10) / 10,
					distanceKm: null,
					matchedTags: entry.matchedNames,
					reasons: [
						entry.matchedNames.length
							? `主题契合：${entry.matchedNames.join('、')}`
							: entry.village.subtitle || '全国乡村旅游重点村名录收录',
						'该村生态实测与费用待完善，当前按主题名录推荐展示',
					],
					scoreBreakdown: {
						preference: { score: Math.round(entry.matchRatio * 100), weight: 0.3, contribution: 0 },
						tourism: { score: 0, weight: 0.2, contribution: 0 },
						environment: { score: 0, weight: 0.2, contribution: 0 },
						transport: { score: 0, weight: 0.1, contribution: 0 },
						accommodation: { score: 0, weight: 0.1, contribution: 0 },
						price: { score: 0, weight: 0.1, contribution: 0 },
					},
				}));
				displayResponse = {
					...displayResponse,
					items: fallbackItems,
					villages: pool.map((entry) => entry.village),
					meta: {
						...displayResponse.meta,
						returnedCount: fallbackItems.length,
						totalEligible: fallbackItems.length,
					},
				};
			} catch {
				/* 兜底查询失败时保留原始推荐结果 */
			}
		}
		if (DATA_SOURCE === 'mock' && RUI06_PARTIAL_PREVIEW) {
			const firstId = response.items[0]?.villageId;
			if (
				firstId !== undefined &&
				response.villages?.some((village) => village.id === firstId)
			) {
				const villages = response.villages.map((village) =>
					village.id === firstId ? { ...village, cover: '' } : village,
				);
				const items = response.items.map((item) =>
					item.villageId === firstId ? { ...item, reasons: [] } : item,
				);
				displayResponse = { ...response, villages, items };
			}
		}
		if (ticket.current() && currentId === requestId && authRevision === session.authRevision) {
			if (!isSilent && DATA_SOURCE === 'api' && !session.user) {
				saveLocalRecommendationRun(response, {
					preferences,
					sort: sort.value,
					limit: 100,
				});
			}
			if (!isSilent) {
				visibleCount.value = 8;
			}
			const now = Date.now();
			loadedSort = sort.value;
			loadedAt = now;
			loadedAuthRevision = authRevision;
			const nextVillages = displayResponse.villages ?? [];
			villages.value = nextVillages;
			result.value = displayResponse;
			resultPreferences.value = preferences;
			error.value = '';
			writeRecommendCache({
				version: 1,
				authRevision,
				sort: sort.value,
				preferences,
				villages: nextVillages,
				result: displayResponse,
				loadedAt: now,
			});
		}
	} catch (cause) {
		if (ticket.current() && currentId === requestId && !isRequestCancelled(cause)) {
			if (!result.value) {
				// 仅在首次加载且无任何本地/内存缓存数据时，才展示网络异常空态
				session.handleRemoteError?.(cause);
				if (ticket.current())
					error.value = cause instanceof Error ? cause.message : '推荐暂时无法加载';
			} else if (!isSilent) {
				// 已有成功数据时保留列表，不抹除数据也不切入加载失败空态
				if (typeof uni !== 'undefined' && typeof uni.showToast === 'function') {
					uni.showToast({ title: '暂时无法刷新，已保留当前推荐', icon: 'none' });
				}
			}
		}
	} finally {
		if (currentId === requestId) {
			if (isSilent) {
				backgroundRefreshing = false;
			} else if (ticket.current()) {
				loading.value = false;
				retrying.value = false;
			}
		}
		ticket.finish();
	}
}

function changeSort(value: SortMode) {
	if (loading.value || sort.value === value) return;
	sort.value = value;
	void load();
}
function isTemporaryTagSelected(id: number) {
	return quickTags.value.includes(id);
}
function toggleTemporaryTag(id: number) {
	if (loading.value) return;
	if (quickTags.value.includes(id)) {
		quickTags.value = quickTags.value.filter((item) => item !== id);
	} else {
		quickTags.value = [...quickTags.value, id];
	}
}
function clearTag() {
	if (loading.value || !quickTags.value.length) return;
	quickTags.value = [];
	void load();
}
function retryLoad() {
	if (loading.value) return;
	retrying.value = true;
	return load();
}
function closeOptionsSheet() {
	showResultNotes.value = false;
	const activeTags = quickTags.value.length ? quickTags.value : session.preferences.tagIds;
	const loadedTags = resultPreferences.value?.tagIds ?? [];
	if (!loading.value && result.value && JSON.stringify(activeTags) !== JSON.stringify(loadedTags)) {
		void load();
	}
}
function openPreferencesFromSheet() {
	showResultNotes.value = false;
	openPreferences();
}
function refreshFromSheet() {
	showResultNotes.value = false;
	return retryLoad();
}
function handleEmptyAction() {
	if (error.value) return retryLoad();
	if (keyword.value.trim()) {
		keyword.value = '';
		return;
	}
	if (quickTags.value.length) return clearTag();
	if (result.value?.meta.totalCandidates === 0) return openVillageList();
	openPreferences();
}
function resetTemporaryOptions() {
	if (loading.value) return;
	const activeTags = quickTags.value.length ? quickTags.value : session.preferences.tagIds;
	const loadedTags = resultPreferences.value?.tagIds ?? [];
	const shouldReload =
		quickTags.value.length > 0 ||
		sort.value !== 'recommended' ||
		JSON.stringify(activeTags) !== JSON.stringify(loadedTags);
	keyword.value = '';
	quickTags.value = [];
	sort.value = 'recommended';
	showResultNotes.value = false;
	if (shouldReload) void load();
}
function confirmSearch(value: string) {
	keyword.value = value;
}

onShow(() => {
	if (session.discovery) {
		keyword.value = session.discovery.keyword;
		quickTags.value = session.discovery.tagId ? [session.discovery.tagId] : [];
		session.discovery = null;
	}
	if (sort.value === 'distance' && !session.preferences.origin) sort.value = 'recommended';
	const currentPreferences = {
		...session.preferences,
		tagIds: quickTags.value.length ? [...quickTags.value] : session.preferences.tagIds,
	};
	// 页面重建或冷启动时优先恢复本地持久化缓存，避免闪烁或断网误显加载失败。
	if (!result.value) {
		hydrateFromCache(currentPreferences);
	}
	const isSameQuery =
		result.value !== null &&
		!error.value &&
		loadedSort === sort.value &&
		loadedAuthRevision === session.authRevision &&
		JSON.stringify(resultPreferences.value) === JSON.stringify(currentPreferences);
	if (isSameQuery) {
		// Stale-While-Revalidate：保留已有成功数据无缝渲染；超过复用窗口后仅在后台静默刷新，失败不打断浏览。
		if (Date.now() - loadedAt >= PAGE_SNAPSHOT_TTL_MS) {
			void load({ silent: true });
		}
		return;
	}
	void load();
});
</script>

<template>
	<view
		class="recommend-page"
		:class="{ 'is-scroll-locked': explanationRendered || sheetRendered }"
		:style="{ '--recommend-status': `${statusInset}px`, '--recommend-top': `${topSafeInset}px` }"
	>
		<view class="recommend-search" :style="{ paddingTop: `${topSafeInset}px` }">
			<RuiSearchBar
				:model-value="keyword"
				placeholder="搜索推荐中的乡村或特色"
				@update:model-value="keyword = $event"
				@search="confirmSearch"
			/>
		</view>

		<view class="preference-panel">
			<view class="preference-content" @click="openPreferences">
				<text class="preference-title">{{
					hasPreferences ? '你的旅行偏好' : '设置旅行偏好'
				}}</text>
				<text class="preference-copy" :aria-label="preferenceSummary || preferenceCopy">
					{{ preferenceCopy }}
				</text>
			</view>
			<RuiButton
				class="preference-edit"
				variant="icon"
				size="compact"
				:label="hasPreferences ? '调整偏好' : '去设置'"
				@click="openPreferences"
			>
				<template #icon>
					<RuiIcon name="forward" tone="muted" size="small" />
				</template>
			</RuiButton>
		</view>

		<view class="recommend-filters">
			<scroll-view scroll-x class="sort-scroll" :show-scrollbar="false">
				<view class="sort-list" aria-label="排序方式">
					<RuiTag
						v-for="option in SORT_OPTIONS"
						:key="option.value"
						class="recommend-sort"
						:label="option.label"
						tone="neutral"
						variant="filter"
						selectable
						:selected="sort === option.value"
						:disabled="loading"
						@select="changeSort(option.value)"
					>
						{{ option.label }}
					</RuiTag>
					<RuiTag
						v-if="distanceAvailable || sort === 'distance'"
						class="recommend-sort"
						label="距离最近"
						tone="neutral"
						variant="filter"
						selectable
						:selected="sort === 'distance'"
						:disabled="loading || !distanceAvailable"
						@select="changeSort('distance')"
					>
						距离最近
					</RuiTag>
				</view>
			</scroll-view>
			<button
				class="filter-menu"
				:class="{ 'has-temporary-interest': quickTags.length > 0 }"
				aria-label="筛选与推荐范围规则"
				:aria-expanded="showResultNotes"
				@click="showResultNotes = true"
			>
				<RuiIcon name="filter" size="small" />
				<text>筛选</text>
			</button>
		</view>

		<view class="recommend-results">
			<RuiSectionHeader
				title="推荐乡村"
				:description="resultDescription"
				action-label="查看全部"
				@action="openVillageList()"
			/>
			<FeedbackState
				class="recommend-feedback"
				:loading="loading"
				:error="error"
				error-title="加载失败"
				error-text="网络波动或服务繁忙，你的偏好与筛选条件已保留"
				secondary-action-text="浏览全部乡村名录"
				:retrying="retrying"
				:empty="!loading && !error && !rows.length"
				:empty-title="emptyTitle"
				:empty-text="emptyText"
				:hide-empty-text="true"
				:action-text="emptyActionText"
				loading-title="正在生成推荐"
				loading-text="正在根据当前偏好整理可用的乡村资料。"
				skeleton="cards"
				empty-illustration="none"
				@action="handleEmptyAction"
				@secondary-action="openVillageList()"
			>
				<template #empty-visual>
					<view class="empty-emblem" aria-hidden="true">
						<view class="empty-emblem__halo" />
						<view class="empty-emblem__ring">
							<RuiIcon name="recommendation" tone="brand" size="large" />
						</view>
					</view>
				</template>
			</FeedbackState>
			<template v-if="!loading && !error">
				<view
					v-for="(item, index) in visibleRows"
					:key="item.village.id"
					:class="index < 4 ? 'motion-card-enter' : ''"
					:style="index < 4 ? { '--motion-stagger': `${index * 45}ms` } : undefined"
				>
					<VillageCard
						:village="item.village"
						:recommendation="item.recommendation"
						:recommendation-preferences="resultPreferences"
						presentation="reference-recommend"
						@explain="openExplanationSheet"
					/>
				</view>
				<ListMore
					v-if="rows.length"
					:loading="false"
					:has-more="visibleCount < rows.length"
					:count="visibleRows.length"
					:total="rows.length"
					@more="visibleCount += 8"
				/>
			</template>
			<ComparisonTray />
		</view>

		<view
			v-if="sheetRendered"
			class="recommend-options-mask"
			:class="{ 'is-open': sheetOpen }"
			@click="closeOptionsSheet"
		>
			<view
				class="recommend-options"
				:class="{ 'is-open': sheetOpen }"
				role="dialog"
				aria-label="推荐范围"
				@click.stop
			>
				<view class="options-handle" aria-hidden="true" />

				<view class="options-heading">
					<text class="options-title">推荐范围</text>
					<button
						class="options-close-btn"
						aria-label="关闭筛选与推荐范围"
						@click="closeOptionsSheet"
					>
						关闭
					</button>
				</view>

				<!-- 长期旅行偏好：单行轻卡片 -->
				<view
					class="options-pref-card"
					role="button"
					aria-label="长期旅行偏好，去设置"
					@click="openPreferencesFromSheet"
				>
					<view class="options-pref-card__icon" aria-hidden="true">
						<LucideIcon name="sliders-horizontal" :size="34" color="#1E4D36" />
					</view>
					<view class="options-pref-card__body">
						<text class="options-pref-card__title">长期旅行偏好</text>
						<text class="options-pref-card__sub">{{ sheetPreferenceStatus }}</text>
					</view>
					<view class="options-pref-card__action">
						<text class="options-pref-card__action-text">去设置</text>
						<LucideIcon name="chevron-right" :size="28" color="#1E4D36" />
					</view>
				</view>

				<!-- 选择兴趣：多选体验胶囊 -->
				<view class="options-interest">
					<view class="options-interest__head">
						<text class="options-interest__title">选择兴趣</text>
						<button
							class="quick-clear"
							:disabled="loading || !quickTags.length"
							@click="clearTag"
						>
							<text class="quick-clear__text">清除选择</text>
						</button>
					</view>
					<view class="options-interest__pills">
						<button
							v-for="item in tempInterestItems"
							:key="item.id"
							class="options-interest-pill"
							:class="{ 'is-selected': isTemporaryTagSelected(item.id) }"
							:aria-pressed="isTemporaryTagSelected(item.id)"
							:disabled="loading"
							@click="toggleTemporaryTag(item.id)"
						>
							<text class="options-interest-pill__text">{{ item.name }}</text>
						</button>
					</view>
				</view>

				<!-- 底部双操作栏 -->
				<view class="options-footer">
					<button
						class="options-reset-btn"
						:disabled="loading || !canResetTemporaryOptions"
						@click="resetTemporaryOptions"
					>
						重置全部
					</button>
					<button
						class="regenerate-options"
						:disabled="loading"
						@click="refreshFromSheet"
					>
						<text class="regenerate-options__text">{{
							loading ? '刷新中…' : '刷新推荐结果'
						}}</text>
						<LucideIcon
							name="arrow-right"
							:size="30"
							color="#FFFFFF"
							:stroke-width="1.75"
						/>
					</button>
				</view>
			</view>
		</view>

		<!-- 页面最外层「推荐依据」Bottom Sheet（脱离列表与 transform 容器，支持点击收起与遮罩关闭） -->
		<view
			v-if="explanationRendered && explanationTarget"
			class="explanation-sheet-mask"
			:class="{ 'is-open': explanationOpen }"
			@click="closeExplanationSheet"
			@touchmove.stop.prevent
		/>
		<view
			v-if="explanationRendered && explanationTarget"
			class="explanation-sheet-panel"
			:class="{ 'is-open': explanationOpen }"
			role="dialog"
			:aria-label="`${explanationTarget.village.name}推荐依据`"
			@click.stop
		>
			<view class="explanation-header">
				<view
					class="explanation-handle-hit"
					aria-label="点击收起推荐依据"
					@click="closeExplanationSheet"
				>
					<view class="explanation-handle" aria-hidden="true" />
				</view>
				<view class="explanation-heading">
					<view class="explanation-heading__left">
						<text class="explanation-heading__title">{{
							explanationTarget.village.name
						}}</text>
						<text class="explanation-heading__tag">推荐依据</text>
					</view>
				</view>
			</view>

			<scroll-view scroll-y class="explanation-scroll">
				<view class="explanation-body">
					<RecommendationExplanation
						:village="explanationTarget.village"
						:recommendation="explanationTarget.recommendation"
						:preferences="resultPreferences"
					/>
				</view>
			</scroll-view>

			<view class="explanation-footer">
				<button
					class="explanation-btn explanation-btn--ghost"
					:class="{ 'is-active': explanationCompared }"
					:aria-pressed="explanationCompared"
					@click="toggleExplanationCompare"
				>
					{{ explanationCompared ? '已加入对比' : '加入对比' }}
				</button>
				<button class="explanation-btn explanation-btn--primary" @click="openExplanationDetail">
					查看乡村详情
				</button>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.recommend-page {
	box-sizing: border-box;
	width: 100%;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	padding: 0 32rpx calc(144rpx + env(safe-area-inset-bottom));
	background: #f6f7f9;
	color: #1d2129;
}
.recommend-page.is-scroll-locked {
	height: 100vh;
	overflow: hidden;
}
.recommend-header {
	padding-top: calc(var(--recommend-status) + 20rpx);
}
.recommend-title {
	display: block;
	color: ds.rui-color(text-primary);
	font-family: ds.$rui-font-family;
	font-size: 52rpx;
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
}
.recommend-subtitle {
	display: block;
	margin-top: 4rpx;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
}
.preference-panel {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 12rpx;
	width: 100%;
	min-height: 84rpx;
	margin-top: 18rpx;
	padding: 12rpx 12rpx 12rpx 24rpx;
	border: 1rpx solid #f0f1f3;
	border-radius: 22rpx;
	background: #ffffff;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
	transition: transform 140ms ease;
}
.preference-panel:active {
	transform: scale(0.99);
}
.preference-content {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: baseline;
	gap: 12rpx;
}
.preference-title {
	flex: none;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, compact);
}
.preference-copy {
	flex: 1;
	min-width: 0;
	color: ds.rui-color(text-muted);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, compact);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.preference-edit {
	flex: none;
}
:deep(.preference-edit.rui-button--icon) {
	width: 64rpx;
	min-width: 64rpx;
	min-height: 64rpx;
	height: 64rpx;
}
.recommend-search {
	margin-top: 0;
}
.recommend-filters {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
	margin-top: 18rpx;
}
.sort-scroll {
	flex: 1;
	min-width: 0;
	white-space: nowrap;
}
.sort-list {
	display: inline-flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
	padding: 4rpx 6rpx 4rpx 2rpx;
}
/* 仅控制自定义组件宿主布局与圆角，避免微信小程序在外层 <rui-tag> 绘制直角方框背景/边框 */
:deep(.recommend-sort) {
	flex: none;
	display: inline-flex;
	align-items: center;
	border-radius: map.get(ds.$rui-radii-rpx, pill);
	white-space: nowrap;
}
.filter-menu {
	box-sizing: border-box;
	flex: none;
	min-width: 124rpx;
	height: 64rpx;
	min-height: 64rpx;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6rpx;
	margin: 0;
	padding: 0 20rpx;
	border: 1rpx solid ds.$rui-hairline;
	border-radius: map.get(ds.$rui-radii-rpx, pill);
	background: ds.rui-color(surface);
	box-shadow: 0 2rpx 8rpx rgba(25, 60, 43, 0.04);
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	font-weight: map.get(ds.$rui-font-weights, medium);
	line-height: 1;
	white-space: nowrap;
}
.filter-menu text {
	flex: none;
	white-space: nowrap;
}
.filter-menu.has-temporary-interest {
	border-color: transparent;
	background: #f2f3f5;
	color: #1d2129;
}
.filter-menu::after {
	border: 0;
	border-radius: map.get(ds.$rui-radii-rpx, pill);
}
.recommend-warning {
	margin-top: 12rpx;
	padding: 12rpx 16rpx;
	border-radius: map.get(ds.$rui-radii-rpx, small);
	background: ds.rui-color(accent);
	color: ds.rui-color(warning);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.recommend-results {
	min-width: 0;
	margin-top: 24rpx;
}
.recommend-results :deep(.recommend-feedback) {
	padding: 24rpx 12rpx 32rpx;
}
.recommend-results :deep(.recommend-feedback.state-error) {
	padding: 80rpx 32rpx;
}
.recommend-results :deep(.recommend-feedback.state-empty) {
	margin-top: 16rpx;
	padding: 64rpx 24rpx 48rpx;
	border: 0;
	border-radius: 0;
	background: transparent;
	box-shadow: none;
}
.empty-emblem {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 148rpx;
	height: 148rpx;
	margin-bottom: 12rpx;
}
.empty-emblem__halo {
	position: absolute;
	inset: 0;
	border-radius: 50%;
}
.empty-emblem__ring {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 108rpx;
	height: 108rpx;
	border: 1rpx solid rgba(36, 83, 62, 0.08);
	border-radius: 50%;
	background: #ffffff;
	box-shadow:
		0 10rpx 26rpx rgba(25, 60, 43, 0.08),
		0 2rpx 6rpx rgba(25, 60, 43, 0.04);
}
.recommend-results :deep(.recommend-feedback.state-empty .state-title) {
	margin-top: 16rpx;
	font-size: 34rpx;
	font-weight: map.get(ds.$rui-font-weights, semibold);
	letter-spacing: 0.02em;
	color: ds.rui-color(text-primary);
}
.recommend-results :deep(.recommend-feedback.state-empty .state-action.button.secondary) {
	margin-top: 36rpx;
	min-width: 248rpx;
	min-height: 84rpx;
	line-height: 84rpx;
	padding: 0 48rpx;
	border: 1rpx solid rgba(36, 83, 62, 0.14);
	border-radius: map.get(ds.$rui-radii-rpx, pill);
	background: #ffffff;
	color: ds.rui-color(brand);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	box-shadow:
		0 8rpx 22rpx rgba(25, 60, 43, 0.08),
		0 2rpx 6rpx rgba(25, 60, 43, 0.04);
	transition:
		transform 140ms ease,
		box-shadow 140ms ease;
}
.recommend-results :deep(.recommend-feedback.state-empty .state-action.button.secondary:active:not(:disabled)) {
	transform: scale(0.975);
	box-shadow: 0 3rpx 10rpx rgba(25, 60, 43, 0.06);
}
.recommend-options-mask {
	position: fixed;
	inset: 0;
	z-index: 1001;
	display: flex;
	align-items: flex-end;
	justify-content: center;
	background: rgba(26, 36, 30, 0);
	transition: background-color 280ms ease;
}
.recommend-options-mask.is-open {
	background: rgba(26, 36, 30, 0.35);
}
.recommend-options {
	box-sizing: border-box;
	width: 100%;
	max-width: 750rpx;
	padding: 24rpx 40rpx 56rpx;
	padding-bottom: calc(56rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(56rpx + env(safe-area-inset-bottom));
	border-radius: 48rpx 48rpx 0 0;
	background: #ffffff;
	color: #1a241e;
	box-shadow: 0 -12rpx 36rpx rgba(26, 36, 30, 0.12);
	transform: translateY(100%);
	transition: transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
	will-change: transform;
}
.recommend-options.is-open {
	transform: translateY(0);
}
.options-handle {
	width: 72rpx;
	height: 8rpx;
	margin: 0 auto 28rpx;
	border-radius: 999rpx;
	background: #dcdfe6;
}
.options-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 32rpx;
}
.options-title {
	color: #1a241e;
	font-size: 34rpx;
	font-weight: 700;
	line-height: 1.35;
}
.options-close-btn {
	flex: none;
	margin: 0;
	padding: 8rpx 4rpx 8rpx 20rpx;
	border: 0;
	background: transparent;
	color: #5c6b62;
	font-size: 26rpx;
	font-weight: 500;
	line-height: 1.3;
}
.options-close-btn:active {
	color: #1e4d36;
}
.options-pref-card {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 22rpx;
	padding: 28rpx;
	border: 1rpx solid #eceef2;
	border-radius: 32rpx;
	background: #f5f6f8;
	transition: transform 120ms ease, background-color 140ms ease;
}
.options-pref-card:active {
	background: #eceef2;
	transform: scale(0.99);
}
.options-pref-card__icon {
	flex: none;
	width: 72rpx;
	height: 72rpx;
	border-radius: 20rpx;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	display: flex;
	align-items: center;
	justify-content: center;
}
.options-pref-card__body {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}
.options-pref-card__title {
	color: #1a241e;
	font-size: 28rpx;
	font-weight: 600;
	line-height: 1.3;
}
.options-pref-card__sub {
	color: #5c6b62;
	font-size: 23rpx;
	line-height: 1.35;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.options-pref-card__action {
	flex: none;
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
}
.options-pref-card__action-text {
	color: #1e4d36;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.3;
}
.options-interest {
	margin-top: 40rpx;
}
.options-interest__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 24rpx;
}
.options-interest__title {
	color: #1a241e;
	font-size: 28rpx;
	font-weight: 600;
	line-height: 1.35;
}
.quick-clear {
	flex: none;
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	margin: 0;
	padding: 6rpx 4rpx 6rpx 12rpx;
	border: 0;
	background: transparent;
	color: #1e4d36;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.3;
}
.quick-clear[disabled] {
	color: #7d8a82;
	opacity: 0.55;
}
.quick-clear__text {
	color: inherit;
	font-size: 24rpx;
	font-weight: inherit;
}
.options-interest__pills {
	display: flex;
	flex-wrap: wrap;
	gap: 18rpx 16rpx;
}
.options-interest-pill {
	box-sizing: border-box;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 10rpx;
	margin: 0;
	padding: 16rpx 24rpx;
	border-radius: 999rpx;
	border: 1rpx solid transparent;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 26rpx;
	font-weight: 500;
	line-height: 1.25;
	transition:
		background-color 140ms ease,
		border-color 140ms ease,
		color 140ms ease,
		transform 120ms ease;
}
.options-interest-pill:active {
	transform: scale(0.97);
}
.options-interest-pill.is-selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
	font-weight: 600;
}
.options-interest-pill__text {
	color: inherit;
	font-size: 26rpx;
	font-weight: inherit;
	line-height: 1.25;
}
.options-footer {
	display: flex;
	align-items: center;
	gap: 20rpx;
	margin-top: 48rpx;
}
.options-reset-btn {
	box-sizing: border-box;
	flex: none;
	margin: 0;
	padding: 24rpx 32rpx;
	border-radius: 24rpx;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	color: #1d2129;
	font-size: 28rpx;
	font-weight: 500;
	line-height: 1.35;
	transition: background-color 140ms ease, transform 120ms ease;
}
.options-reset-btn:active:not([disabled]) {
	background: #f2f3f5;
	transform: scale(0.98);
}
.options-reset-btn[disabled] {
	color: #7d8a82;
	opacity: 0.5;
}
.regenerate-options {
	box-sizing: border-box;
	flex: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 10rpx;
	margin: 0;
	padding: 24rpx 32rpx;
	border: 0;
	border-radius: 24rpx;
	background: #1e4d36;
	color: #ffffff;
	font-size: 28rpx;
	font-weight: 600;
	line-height: 1.35;
	transition: background-color 140ms ease, transform 120ms ease;
}
.regenerate-options:active:not([disabled]) {
	background: #173d2a;
	transform: scale(0.985);
}
.regenerate-options[disabled] {
	opacity: 0.65;
}
.regenerate-options__text {
	color: #ffffff;
	font-size: 28rpx;
	font-weight: 600;
	line-height: 1.35;
}
.options-close-btn::after,
.quick-clear::after,
.options-interest-pill::after,
.options-reset-btn::after,
.regenerate-options::after,
.explanation-btn::after {
	border: 0;
}
.explanation-sheet-mask {
	position: fixed;
	inset: 0;
	z-index: 999;
	background: rgba(0, 0, 0, 0.4);
	opacity: 0;
	transition: opacity var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1));
}
.explanation-sheet-mask.is-open {
	opacity: 1;
}
.explanation-sheet-panel {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 1000;
	box-sizing: border-box;
	width: 100%;
	max-width: 750rpx;
	max-height: 82vh;
	margin: 0 auto;
	padding: 0 32rpx calc(28rpx + env(safe-area-inset-bottom));
	border-radius: 40rpx 40rpx 0 0;
	background: #ffffff;
	box-shadow: 0 -12rpx 36rpx rgba(16, 36, 25, 0.14);
	display: flex;
	flex-direction: column;
	transform: translate3d(0, 100%, 0);
	transition: transform var(--dur-sheet, 320ms)
		var(--ease-spring-soft, cubic-bezier(0.32, 0.72, 0, 1));
}
.explanation-sheet-panel.is-open {
	transform: translate3d(0, 0, 0);
}
.explanation-header {
	padding: 12rpx 0 22rpx;
	flex-shrink: 0;
}
.explanation-handle-hit {
	padding: 8rpx 0 20rpx;
	display: flex;
	justify-content: center;
	cursor: pointer;
}
.explanation-handle {
	width: 72rpx;
	height: 8rpx;
	border-radius: 999rpx;
	background: #dcdfe6;
}
.explanation-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
}
.explanation-heading__left {
	display: flex;
	align-items: center;
	gap: 14rpx;
	min-width: 0;
}
.explanation-heading__title {
	color: #1a241e;
	font-size: 34rpx;
	font-weight: 700;
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.explanation-heading__tag {
	flex-shrink: 0;
	padding: 6rpx 16rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.2;
}
.explanation-scroll {
	max-height: 54vh;
}
.explanation-body {
	padding-bottom: 4rpx;
	opacity: 0;
	transform: translate3d(0, 14rpx, 0);
	transition:
		opacity var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)) 70ms,
		transform var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)) 70ms;
}
.explanation-sheet-panel.is-open .explanation-body {
	opacity: 1;
	transform: translate3d(0, 0, 0);
}
.explanation-footer {
	display: flex;
	gap: 20rpx;
	margin-top: 28rpx;
	padding-bottom: 4rpx;
	flex-shrink: 0;
}
.explanation-btn {
	flex: 1;
	margin: 0;
	padding: 0;
	height: 88rpx;
	border-radius: 24rpx;
	font-size: 28rpx;
	font-weight: 600;
	display: flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease,
		border-color var(--dur-fast, 150ms) ease;
}
.explanation-btn:active {
	transform: scale(0.97);
}
.explanation-btn--ghost {
	background: #f2f3f5;
	color: #1d2129;
	border: 0;
}
.explanation-btn--ghost.is-active {
	background: #e5e6eb;
	color: #1d2129;
	border: 0;
}
.explanation-btn--primary {
	background: #1e4d3b;
	color: #ffffff;
	border: 0;
}
@media (prefers-reduced-motion: reduce) {
	.explanation-sheet-mask,
	.explanation-sheet-panel,
	.explanation-body,
	.explanation-btn {
		transition: none !important;
	}
	.explanation-body {
		opacity: 1;
		transform: none;
	}
}
</style>
