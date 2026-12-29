<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
const { onLoad } = lifecycle;
import VillageCommunity from '../components/VillageCommunity.vue';
import VillageEcoOverview from '../components/VillageEcoOverview.vue';
import VillageQuickInfo from '../../components/VillageQuickInfo.vue';
import VillageResourceRail from '../../components/VillageResourceRail.vue';
import DataProvenance from '../components/DataProvenance.vue';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import ContentImage from '../../components/ContentImage.vue';
import ScoreBars from '../components/ScoreBars.vue';
import RecommendationExplanation from '../../components/RecommendationExplanation.vue';
import EcoExperienceRecommendations from '../../components/EcoExperienceRecommendations.vue';
import EcoThemeTours from '../../components/EcoThemeTours.vue';
import DetailLineIcon from '../../components/DetailLineIcon.vue';
import RuiButton from '../../components/design-system/RuiButton.vue';
import RuiListItem from '../../components/design-system/RuiListItem.vue';
import RuiTag from '../../components/design-system/RuiTag.vue';
import { imageLabel } from '../../utils/provenance';
import { costText, villageFallbackCover, villageImageUrls } from '../../utils/villageData';
import { useComparisonStore } from '../../stores/comparison';
import { DATA_SOURCE, tourismApi } from '../../api/tourism';
import { tagNames, formatScore } from '../../config/tourism';
import { useSessionStore } from '../../stores/session';
import {
	explore,
	openActivity,
	openPreferences,
	openResource,
	openTrips,
} from '../../utils/navigation';
import { getCustomNavMetrics } from '../../utils/navigationInset';
import { usePageScope } from '../../utils/pageScope';
import {
	Cancellation,
	isRequestCancelled,
	PAGE_SNAPSHOT_TTL_MS,
} from '../../utils/requestContext';
import {
	galleryEcologyTag,
	hasAverageCost,
	villageDetailAddress,
	villageDetailFailurePresentation,
	villageEcoCardPresentation,
	villageKeyFacts,
	villageResourcePreviews,
	type VillageResourcePreview,
} from '../../utils/villageDetailPresentation';
import type { Recommendation, Preferences, Village } from '../../types/tourism';
import type { EcoThemeTourResponse } from '../../types/ecoExperience';
import { visibleEcoExperiences, visibleEcoThemes } from '../../utils/ecoExperiencePresentation';

const session = useSessionStore();
const comparison = useComparisonStore();
const village = ref<Village | null>(null);
const failedImages = ref<Record<string, boolean>>({});
const recommendation = ref<Recommendation | null>(null);
const recommendationPreferences = ref<Preferences | null>(null);
const recommendationSnapshot = ref<Village | null>(null);
const ecoExperienceResult = ref<EcoThemeTourResponse | null>(null);
const ecoExperienceLoading = ref(false);
const ecoExperienceError = ref('');

const loading = ref(true);
const error = ref('');
const errorPresentation = ref(villageDetailFailurePresentation(null));
const recommendationError = ref('');
const recommendationLoading = ref(false);

// 面向游客的轻量交互状态
const introExpanded = ref(false);
const showLocationInfo = ref(false);
const showEcoStandard = ref(false);
const showTripDrawer = ref(false);
const tripDrawerRendered = ref(false);
const tripDrawerOpen = ref(false);
let tripDrawerTimer: ReturnType<typeof setTimeout> | undefined;

function clearTripDrawerTimer() {
	if (tripDrawerTimer !== undefined) {
		clearTimeout(tripDrawerTimer);
		tripDrawerTimer = undefined;
	}
}

watch(
	showTripDrawer,
	(next) => {
		clearTripDrawerTimer();
		if (next) {
			tripDrawerRendered.value = true;
			tripDrawerTimer = setTimeout(() => {
				tripDrawerTimer = undefined;
				tripDrawerOpen.value = true;
			}, 20);
		} else {
			tripDrawerOpen.value = false;
			tripDrawerTimer = setTimeout(() => {
				tripDrawerTimer = undefined;
				tripDrawerRendered.value = false;
			}, 300);
		}
	},
	{ flush: 'sync' },
);

onUnmounted(clearTripDrawerTimer);
const showProvenanceSection = ref(false);
const showProvenanceDetails = ref(false);
const showThemeTours = ref(false);
const showAllResources = ref(false);

// 行程定制抽屉快捷选项
const tripDays = ref<1 | 2 | 3>(2);
const tripCompanion = ref('自然漫步');
const tripPace = ref('舒缓放空');
const tripDayOptions = [
	{ value: 1 as const, label: '1 日轻游', desc: '周末当日往返' },
	{ value: 2 as const, label: '2 日慢住', desc: '宿山间民宿' },
	{ value: 3 as const, label: '3 日深游', desc: '串联周边村落' },
];
const tripCompanionOptions = ['自然漫步', '亲子研学', '摄影采风', '结伴小住'];
const tripPaceOptions = ['舒缓放空', '均衡打卡', '徒步探索'];

const hasExperiences = computed(() => visibleEcoExperiences(ecoExperienceResult.value).length > 0);
const hasThemes = computed(() => visibleEcoThemes(ecoExperienceResult.value).length > 0);
const galleryImages = computed(() =>
	villageImageUrls(village.value?.cover, village.value?.gallery),
);
const visibleGalleryImages = computed(() =>
	galleryImages.value.filter((image) => !failedImages.value[image]),
);
const galleryIndex = ref(0);
watch(galleryImages, () => {
	failedImages.value = {};
	galleryIndex.value = 0;
});
watch(visibleGalleryImages, (images) => {
	if (galleryIndex.value >= images.length) galleryIndex.value = Math.max(0, images.length - 1);
});

const ecoPresentation = computed(() =>
	village.value ? villageEcoCardPresentation(village.value) : null,
);
const isEcoEmpty = computed(() => ecoPresentation.value?.status === 'empty');

const location = computed(() => (village.value ? villageDetailAddress(village.value) : null));
const resources = computed(() => (village.value ? villageResourcePreviews(village.value) : []));
const hasTravelInfo = computed(() => !!village.value && villageKeyFacts(village.value).length > 0);
const hasTravelResources = computed(() => resources.value.length > 0);
const showAverageCost = computed(() => hasAverageCost(village.value?.averageCost));
const isSaved = computed(() => !!village.value && session.favoriteIds.includes(village.value.id));
const isFavoriteBusy = computed(
	() => !!village.value && session.pendingFavorites.includes(village.value.id),
);
const isCompared = computed(
	() => !!village.value && comparison.entries.some((entry) => entry.id === village.value?.id),
);
const isDemo = computed(
	() => village.value?.provenance?.kind === 'demo' || village.value?.sourceType === 'demo',
);

// 村名旁微徽章：优先提炼官方示范头衔或已核实生态等级
const titleBadge = computed(() => {
	const v = village.value;
	if (!v) return '';
	const combinedText = [
		v.subtitle,
		v.introduction,
		...(v.provenance?.sources ?? []).map((s) => s.title),
	]
		.filter(Boolean)
		.join(' ');
	if (/绿色发展示范|两山/.test(combinedText)) return '绿色发展示范村';
	if (/鱼桑文化|桑基鱼塘/.test(combinedText)) return '传统农耕文化村';
	const ecoTag = galleryEcologyTag(v);
	if (ecoTag) return ecoTag;
	return '';
});

// 将乡村特色（如“生态旅游 · 绿色发展 · 乡村休闲”）与标签转为胶囊列表
const featureCapsules = computed(() => {
	const v = village.value;
	if (!v) return [];
	const fromSubtitle = (v.subtitle ?? '')
		.split(/[·、,/|]/)
		.map((item) => item.trim())
		.filter((item) => item.length >= 2 && item.length <= 10);
	const fromTags = tagNames(v.tagIds);
	return [...new Set([...fromSubtitle, ...fromTags])].slice(0, 5);
});

// 从简介中智能提炼适合游客快速扫描的区位与特征关键词
const introHighlights = computed(() => {
	const v = village.value;
	if (!v) return [];
	const text = `${v.introduction ?? ''} ${v.subtitle ?? ''}`;
	const found: string[] = [];
	const matchers: Array<[RegExp, string]> = [
		[/天目山北麓/, '天目山北麓'],
		[/矿山修复|环境整治/, '矿山修复样本'],
		[/生态研学|研学/, '生态研学适宜'],
		[/桑基鱼塘/, '桑基鱼塘遗存'],
		[/竹海|竹林/, '竹海幽径'],
		[/茶山|茶园/, '高山茶园'],
		[/溪水|湖畔|水乡/, '亲水慢游'],
		[/古村|古建|老街/, '古村风貌'],
		[/民宿|小住/, '乡间宿集'],
	];
	for (const [pattern, label] of matchers) {
		if (pattern.test(text) && !found.includes(label)) found.push(label);
	}
	if (!found.length) {
		const tags = tagNames(v.tagIds).slice(0, 3);
		for (const t of tags) found.push(`${t}体验`);
	}
	return found.slice(0, 3);
});

const heroFallbackCover = computed(() => villageFallbackCover(village.value));

const introText = computed(() => village.value?.introduction?.trim() ?? '');
const canToggleIntro = computed(() => introText.value.length > 52);

const canNavigateDirectly = computed(
	() =>
		!!village.value?.coordinates &&
		location.value?.status === 'verified' &&
		!isDemo.value,
);

const provenanceSources = computed(() =>
	(village.value?.provenance?.sources ?? [])
		.map((source, index) => ({
			key: `${index}-${source.publisher || source.title || 'source'}`,
			publisher: source.publisher?.trim() ?? '',
			title: source.title?.trim() ?? '',
			collectedOn: source.collectedOn?.trim() ?? '',
			url: source.url?.trim() ?? '',
			materialRef: source.materialRef?.trim() ?? '',
		}))
		.filter(
			(source) =>
				source.publisher ||
				source.title ||
				source.collectedOn ||
				source.url ||
				source.materialRef,
		),
);

const provenanceStatus = computed(() => {
	const provenance = village.value?.provenance;
	if (!provenance) return village.value?.sourceType === 'demo' ? '演示资料 · 仅供体验' : '';
	if (provenance.kind === 'demo') return '演示资料 · 仅供体验';
	if (provenance.reviewStatus === 'rejected') return '来源记录已驳回';
	return '';
});

const correctionFieldOptions = [
	{ value: 'averageCost', label: '人均消费' },
	{ value: 'openingHours', label: '开放时间' },
	{ value: 'coordinates', label: '位置坐标' },
	{ value: 'address', label: '行政地址' },
	{ value: 'season', label: '适游季节' },
	{ value: 'status', label: '营业/开放状态' },
	{ value: 'other', label: '其他信息' },
] as const;
const showCorrectionForm = ref(false);
const showResourceScores = ref(false);
const correctionField = ref<(typeof correctionFieldOptions)[number]['value']>('averageCost');
const correctionDesc = ref('');
const correctionSuggested = ref('');
const correctionSubmitting = ref(false);

async function submitCorrectionFeedback() {
	if (!village.value) return;
	if (correctionDesc.value.trim().length < 4) {
		uni.showToast({ title: '请至少输入4个字的纠错说明', icon: 'none' });
		return;
	}
	correctionSubmitting.value = true;
	try {
		await tourismApi.submitVillageCorrection(village.value.id, {
			fieldPath: correctionField.value,
			description: correctionDesc.value.trim(),
			suggestedValue: correctionSuggested.value.trim(),
		});
		correctionDesc.value = '';
		correctionSuggested.value = '';
		showCorrectionForm.value = false;
		uni.showToast({ title: '已提交纠错，感谢反馈', icon: 'success' });
	} catch (error) {
		const msg = error instanceof Error ? error.message : '提交失败，请登录后重试';
		uni.showToast({ title: msg, icon: 'none' });
	} finally {
		correctionSubmitting.value = false;
	}
}

const resourceLabels = {
	landscape: '景观资源',
	culture: '文化资源',
	activities: '旅游活动',
	accommodation: '住宿条件',
	dining: '餐饮条件',
	transport: '交通便利',
	facilities: '服务设施',
	visitorRating: '游客评价',
} as const;
const resourceRows = computed(() =>
	Object.entries(village.value?.resourceEvaluation?.scores ?? {}).map(([key, score]) => ({
		label: resourceLabels[key as keyof typeof resourceLabels],
		score,
		weight: village.value?.resourceEvaluation?.weights[key as keyof typeof resourceLabels],
	})),
);
const sections = computed(() =>
	(['scenic-spots', 'homestays', 'foods'] as const).map((kind) => ({
		kind,
		label:
			kind === 'scenic-spots'
				? '景点与风景'
				: kind === 'homestays'
					? '乡间住宿'
					: '乡土风味',
		items: resources.value
			.filter((item) => item.kind === kind)
			.map(({ resource, index }) => ({ ...resource, index })),
	})),
);

const navigationStyle = (() => {
	const system = getCustomNavMetrics();
	const btnSize = Math.max(32, Math.min(38, Math.round(system.capsuleHeight + 2)));
	return {
		paddingTop: `${system.statusBarHeight}px`,
		height: `${system.navBarHeight}px`,
		'--capsule-right-gap': `${system.capsuleRightGap}px`,
		'--hero-nav-btn-size': `${btnSize}px`,
	};
})();

let detailPending = false;
let pendingId = 0;
let recommendationRun = 0;
let ecoExperienceRun = 0;
let ecoExperienceCancellation: Cancellation | null = null;
let villageId = 0;
let receivedAt = 0;

const scope = usePageScope(
	() => session.authRevision,
	() => {
		detailPending = false;
		recommendationRun++;
		cancelEcoExperienceRequest();
		loading.value = false;
		recommendationLoading.value = false;
	},
);

function cancelEcoExperienceRequest() {
	ecoExperienceRun++;
	ecoExperienceCancellation?.cancel();
	ecoExperienceCancellation = null;
	ecoExperienceLoading.value = false;
}

function resetEcoExperienceState() {
	cancelEcoExperienceRequest();
	ecoExperienceResult.value = null;
	ecoExperienceError.value = '';
}

async function loadEcoExperiences(id = villageId) {
	if (!scope.active || id <= 0 || ecoExperienceLoading.value) return;
	cancelEcoExperienceRequest();
	const run = ecoExperienceRun;
	const revision = session.authRevision;
	const cancellation = new Cancellation();
	ecoExperienceCancellation = cancellation;
	const current = () =>
		scope.active &&
		run === ecoExperienceRun &&
		revision === session.authRevision &&
		id === villageId &&
		village.value?.id === id;
	ecoExperienceLoading.value = true;
	ecoExperienceError.value = '';
	try {
		const result = await tourismApi.ecoThemeTours(id, { signal: cancellation });
		if (!current()) return;
		ecoExperienceResult.value = result;
	} catch (cause) {
		if (current() && !isRequestCancelled(cause))
			ecoExperienceError.value =
				cause instanceof Error ? cause.message : '生态体验暂时无法加载';
	} finally {
		if (current()) {
			ecoExperienceLoading.value = false;
			ecoExperienceCancellation = null;
		}
	}
}

function openEcoExperienceResource(resource: EcoThemeTourResponse['recommendations'][number]) {
	if (!village.value) return;
	if (resource.resourceType === 'activities') {
		openActivity(resource.resourceId);
		return;
	}
	const entries =
		resource.resourceType === 'scenic-spots'
			? village.value.scenicSpots
			: resource.resourceType === 'homestays'
				? village.value.homestays
				: village.value.foods;
	const index = entries.findIndex((entry) => entry.id === resource.resourceId);
	if (index >= 0)
		openResource(resource.resourceType, village.value.id, index, resource.resourceId);
	else uni.showToast({ title: '资源信息已变化，请重新加载详情', icon: 'none' });
}

async function load(recordVisit = true) {
	if (!scope.active || (detailPending && pendingId === villageId)) return;
	resetEcoExperienceState();
	pendingId = villageId;
	const ticket = scope.begin();
	detailPending = true;
	loading.value = true;
	introExpanded.value = false;
	showProvenanceSection.value = false;
	showProvenanceDetails.value = false;
	error.value = '';
	errorPresentation.value = villageDetailFailurePresentation(null);
	recommendationError.value = '';
	recommendation.value = null;
	recommendationSnapshot.value = null;
	recommendationPreferences.value = null;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		const detail = await tourismApi.village(villageId);
		if (!ticket.current()) return;
		village.value = detail;
		receivedAt = Date.now();
		uni.setNavigationBarTitle({ title: detail.name || '乡村详情' });
		loading.value = false;
		void loadEcoExperiences(detail.id);
		await loadRecommendation(recordVisit);
	} catch (cause) {
		if (ticket.current() && !isRequestCancelled(cause)) {
			error.value = cause instanceof Error ? cause.message : '详情暂时无法加载';
			errorPresentation.value = villageDetailFailurePresentation(cause);
		}
	} finally {
		if (ticket.current()) {
			loading.value = false;
			detailPending = false;
		}
		ticket.finish();
	}
}

async function loadRecommendation(recordVisit = false) {
	const detail = village.value;
	if (!detail || recommendationLoading.value) return;
	const run = ++recommendationRun;
	const revision = session.authRevision;
	const id = detail.id;
	const current = () =>
		scope.active &&
		run === recommendationRun &&
		revision === session.authRevision &&
		id === villageId;
	recommendationLoading.value = true;
	recommendationError.value = '';
	recommendation.value = null;
	try {
		if (recordVisit) await session.recordVisit(detail.id);
		if (!current()) return;
		const preferences: Preferences = JSON.parse(JSON.stringify(session.preferences));
		const result = await tourismApi.recommendPreview(preferences, 'recommended');
		if (!current()) return;
		recommendation.value = result.items.find((item) => item.villageId === villageId) ?? null;
		recommendationPreferences.value = preferences;
		recommendationSnapshot.value =
			result.villages?.find((item) => item.id === villageId) ?? detail;
	} catch (cause) {
		if (current() && !isRequestCancelled(cause))
			recommendationError.value = cause instanceof Error ? cause.message : '推荐暂时不可用';
	} finally {
		if (current()) recommendationLoading.value = false;
	}
}

function copySourceLink(url: string) {
	const value = url.trim();
	if (!value) return;
	uni.setClipboardData({
		data: value,
		success: () => uni.showToast({ title: '原文链接已复制', icon: 'none' }),
		fail: () => uni.showToast({ title: '复制失败，请稍后重试', icon: 'none' }),
	});
}

function shareVillage() {
	if (!village.value) return;
	const summary = `${village.value.name}${location.value ? ` · ${location.value.text}` : ''}｜乡野游`;
	uni.setClipboardData({
		data: summary,
		success: () => uni.showToast({ title: '已复制乡村名片，去分享给同行伙伴吧', icon: 'none' }),
		fail: () => uni.showToast({ title: '分享内容暂无法复制', icon: 'none' }),
	});
}

async function favorite() {
	if (!village.value || session.pendingFavorites.includes(village.value.id)) return;
	const revision = session.authRevision;
	const lifetime = scope.lifetime;
	const current = () =>
		scope.active && revision === session.authRevision && lifetime === scope.lifetime;
	try {
		const saved = await session.toggleFavorite(village.value.id);
		if (!current()) return;
		uni.showToast({
			title: saved
				? session.favoriteIds.includes(village.value.id)
					? '已加入收藏'
					: '已取消收藏'
				: '已应用，暂未保存到本机',
			icon: 'none',
		});
	} catch (cause) {
		if (!current() || isRequestCancelled(cause)) return;
		uni.showToast({
			title: cause instanceof Error ? cause.message : '收藏保存失败',
			icon: 'none',
		});
	}
}

function toggleComparison() {
	if (village.value)
		uni.showToast({
			title: comparison.toggle(village.value, session.preferences),
			icon: 'none',
		});
}

function openPrimaryAction() {
	if (canNavigateDirectly.value && village.value?.coordinates) {
		uni.openLocation({
			latitude: village.value.coordinates.latitude,
			longitude: village.value.coordinates.longitude,
			name: village.value.name,
			address: location.value?.text ?? '',
			fail: () => {
				showTripDrawer.value = true;
			},
		});
		return;
	}
	showTripDrawer.value = true;
}

function confirmTripPlan() {
	showTripDrawer.value = false;
	openTrips();
}

function back() {
	uni.navigateBack({ delta: 1, fail: () => explore() });
}

function onGalleryChange(event: { detail?: { current?: number } }) {
	if (typeof event.detail?.current === 'number') galleryIndex.value = event.detail.current;
}

function openResourcePreview(item: VillageResourcePreview) {
	if (!village.value) return;
	openResource(item.kind, village.value.id, item.index, item.resource.id);
}

function openAllResources() {
	showAllResources.value = true;
	showProvenanceSection.value = true;
}

watch(
	() => session.authRevision,
	() => {
		detailPending = false;
		recommendationRun++;
		resetEcoExperienceState();
		recommendationLoading.value = false;
		recommendation.value = null;
		recommendationPreferences.value = null;
		recommendationSnapshot.value = null;
		if (scope.active) void load(false);
	},
	{ flush: 'sync' },
);
onLoad((query) => {
	villageId = Number(query?.id);
	void load();
});
lifecycle.onShow?.(() => {
	if (village.value && !detailPending) {
		if (Date.now() - receivedAt >= PAGE_SNAPSHOT_TTL_MS) void load(false);
		else if (!recommendationSnapshot.value && !recommendationError.value)
			void loadRecommendation();
		if (
			!error.value &&
			!ecoExperienceResult.value &&
			!ecoExperienceError.value &&
			!ecoExperienceLoading.value &&
			DATA_SOURCE === 'api'
		)
			void loadEcoExperiences(village.value.id);
	}
});
</script>

<template>
	<view class="detail-page">
		<!-- 加载或失败状态 -->
		<template v-if="loading || error">
			<view class="fallback-navbar" :style="navigationStyle">
				<button class="hero-icon-btn" aria-label="返回" @click="back">
					<DetailLineIcon name="arrow-left" :size="36" color="#1A241E" />
				</button>
			</view>
			<view class="detail-state">
				<FeedbackState
					:loading="loading"
					:error="error"
					:error-title="errorPresentation.title"
					:error-text="errorPresentation.text"
					skeleton="detail"
					loading-title="正在加载乡村详情"
					@action="load()"
				/>
				<RuiButton v-if="error" variant="secondary" @click="back">返回</RuiButton>
			</view>
		</template>

		<!-- 乡村详情主体（8大面向游客模块） -->
		<template v-if="village && !loading && !error">
			<!-- 1. 沉浸式头图区 -->
			<view class="hero-gallery">
				<swiper
					v-if="visibleGalleryImages.length"
					class="hero-swiper"
					:autoplay="false"
					:current="galleryIndex"
					@change="onGalleryChange"
				>
					<swiper-item
						v-for="image in visibleGalleryImages"
						:key="image"
						class="hero-slide"
					>
						<ContentImage
							:src="image"
							:placeholder-src="heroFallbackCover"
							:label="`${village.name}风景图`"
							:show-placeholder-text="false"
							class="hero-image"
							:lazy="false"
							@error="failedImages[image] = true"
						/>
					</swiper-item>
				</swiper>
				<ContentImage
					v-else
					class="hero-image"
					:src="''"
					:placeholder-src="heroFallbackCover"
					:label="`${village.name}风景意境图`"
					:show-placeholder-text="false"
				/>

				<!-- 底部优雅浅米色渐变过渡，无缝衔接头图与画布 -->
				<view class="hero-bottom-fade" aria-hidden="true" />

				<!-- 悬浮返回与分享按钮 -->
				<view class="hero-topbar" :style="navigationStyle">
					<button class="hero-icon-btn" aria-label="返回" @click="back">
						<DetailLineIcon name="arrow-left" :size="36" color="#1A241E" />
					</button>
					<button class="hero-icon-btn hero-share-btn" aria-label="分享乡村" @click="shareVillage">
						<DetailLineIcon name="share" :size="34" color="#1A241E" />
					</button>
				</view>

				<!-- 仅多图时展示极轻页码胶囊 -->
				<view v-if="visibleGalleryImages.length > 1" class="hero-counter">
					<text>{{ galleryIndex + 1 }} / {{ visibleGalleryImages.length }}</text>
				</view>
			</view>

			<view class="detail-body">
				<!-- 2. 核心名片区 -->
				<view class="section-card identity-card">
					<view class="identity-title-row">
						<text class="village-name">{{ village.name }}</text>
						<view v-if="titleBadge" class="title-badge">
							<DetailLineIcon name="leaf" :size="24" color="#1E4D36" />
							<text>{{ titleBadge }}</text>
						</view>
					</view>

					<view v-if="location" class="address-row">
						<DetailLineIcon name="map-pin" :size="30" color="#1E4D36" />
						<text class="address-text">{{ location.text }}</text>
					</view>

					<view v-if="featureCapsules.length" class="capsule-row">
						<text
							v-for="item in featureCapsules"
							:key="item"
							class="feature-capsule"
							>{{ item }}</text
						>
					</view>

					<DemoNotice class="identity-demo-notice" />
				</view>

				<!-- 3. 游玩转化主入口 -->
				<button class="trip-cta-btn" @click="showTripDrawer = true">
					<view class="trip-cta-left">
						<view class="trip-cta-icon">
							<image class="trip-cta-icon-img" src="/static/icons/navigation.png" mode="aspectFit" aria-hidden="true" />
						</view>
						<view class="trip-cta-copy">
							<text class="trip-cta-title">规划我的行程</text>
							<text class="trip-cta-desc">按天数与出行节奏定制{{ village.name }}路线</text>
						</view>
					</view>
					<DetailLineIcon name="chevron-right" :size="36" color="#FFFFFF" />
				</button>

				<!-- 4. 关于{村名}（简介卡片） -->
				<view v-if="introText" class="section-card intro-card">
					<view class="card-heading">
						<view class="card-heading-left">
							<DetailLineIcon name="compass" :size="34" color="#1E4D36" />
							<text class="card-heading-title">关于{{ village.name }}</text>
						</view>
						<text v-if="showAverageCost" class="cost-chip"
							>人均 {{ costText(village.averageCost) }}</text
						>
					</view>

					<text
						class="intro-body"
						:class="{ 'is-clamped': canToggleIntro && !introExpanded }"
						>{{ introText }}</text
					>

					<button
						v-if="canToggleIntro"
						class="intro-toggle"
						:aria-expanded="introExpanded"
						@click="introExpanded = !introExpanded"
					>
						<text>{{ introExpanded ? '收起简介' : '展开全文' }}</text>
						<DetailLineIcon
							:name="introExpanded ? 'chevron-up' : 'chevron-down'"
							:size="28"
							color="#1E4D36"
						/>
					</button>
				</view>

				<!-- 有实际体验/主题/出游信息/资源时按需自然呈现，缺失时不堆砌负向空框 -->
				<EcoExperienceRecommendations
					v-if="hasExperiences"
					:result="ecoExperienceResult"
					:loading="ecoExperienceLoading"
					:error="ecoExperienceError"
					:theme-count="hasThemes && hasExperiences ? ecoExperienceResult?.themes.length : 0"
					:themes-expanded="showThemeTours"
					@retry="loadEcoExperiences(village.id)"
					@open="openEcoExperienceResource"
					@toggle-themes="showThemeTours = !showThemeTours"
				/>
				<RuiListItem
					v-if="hasThemes && !hasExperiences"
					title="生态主题游览"
					:description="`${ecoExperienceResult?.themes.length ?? 0} 个主题 · 点击查看`"
					icon="route"
					:clickable="true"
					:show-arrow="true"
					:divider="false"
					:aria-expanded="showThemeTours"
					@click="showThemeTours = !showThemeTours"
				>
					<template #trailing>
						<RuiTag v-if="ecoExperienceResult?.isDemo && !isDemo" tone="warning"
							>演示</RuiTag
						>
					</template>
				</RuiListItem>
				<EcoThemeTours
					v-if="hasThemes && showThemeTours"
					:result="ecoExperienceResult"
					:show-heading="false"
					@open="openEcoExperienceResource"
				/>
				<VillageQuickInfo v-if="hasTravelInfo" :village="village" />
				<VillageResourceRail
					v-if="hasTravelResources"
					:items="resources"
					:village-is-demo="isDemo"
					@open="openResourcePreview"
					@view-all="openAllResources"
				/>

				<!-- 5. 生态评价（无数据时收敛为单行轻量横向条，有数据时展示完整评价卡） -->
				<view v-if="isEcoEmpty" class="section-card eco-inline-bar">
					<view class="eco-inline-left">
						<view class="eco-inline-icon">
							<DetailLineIcon name="leaf" :size="30" color="#1E4D36" />
						</view>
						<text class="eco-inline-title">生态评价</text>
						<text class="eco-inline-dot">·</text>
						<text class="eco-inline-status">资料收录中</text>
					</view>
					<button class="eco-standard-btn" @click="showEcoStandard = true">
						<text>评价标准</text>
						<DetailLineIcon name="chevron-right" :size="26" color="#1E4D36" />
					</button>
				</view>
				<VillageEcoOverview v-else :village="village" />

				<!-- 6. 游客体验与评价 -->
				<VillageCommunity :village-id="village.id" :village-name="village.name" />

				<!-- 7. 资料出处（底部默认折叠区，简洁克制无负向提示） -->
				<view v-if="provenanceSources.length" class="section-card provenance-card">
					<button
						class="provenance-toggle"
						:aria-expanded="showProvenanceSection"
						@click="showProvenanceSection = !showProvenanceSection"
					>
						<view class="provenance-toggle-left">
							<DetailLineIcon name="file-text" :size="30" color="#1E4D36" />
							<text class="provenance-toggle-title">公开资料出处</text>
						</view>
						<view class="provenance-toggle-right">
							<text class="provenance-toggle-status"
								>{{ provenanceSources.length }} 项公开出处</text
							>
							<DetailLineIcon
								:name="showProvenanceSection ? 'chevron-up' : 'chevron-down'"
								:size="28"
								color="#5C6B62"
							/>
						</view>
					</button>

					<view v-if="showProvenanceSection" class="provenance-body">
						<view class="provenance-list">
							<view
								v-for="source in provenanceSources"
								:key="source.key"
								class="provenance-item"
							>
								<text v-if="source.publisher" class="provenance-publisher">{{
									source.publisher
								}}</text>
								<text v-if="source.title" class="provenance-title">{{
									source.title
								}}</text>
								<view class="provenance-meta-row">
									<text v-if="source.collectedOn" class="provenance-date"
										>收录于 {{ source.collectedOn }}</text
									>
									<button
										v-if="source.url"
										class="copy-link-btn"
										@click="copySourceLink(source.url)"
									>
										<DetailLineIcon name="copy" :size="24" color="#1E4D36" />
										<text>复制原文链接</text>
									</button>
								</view>
							</view>
						</view>
					</view>
				</view>

				<!-- 8. 独立卡片：智能推荐参考（无多余描边套娃，双指标紧凑汇总） -->
				<view class="section-card smart-recommend-card">
					<view class="split-card-head">
						<view class="split-card-head__left">
							<text class="split-card-title">智能推荐参考</text>
							<text class="split-card-sub">按你的旅行偏好实时计算推荐参考</text>
						</view>
						<button class="split-card-pill-btn" @click="openPreferences">
							调整偏好
						</button>
					</view>

					<view
						v-if="village.resourceEvaluation || recommendation"
						class="dual-metric-strip"
					>
						<view
							v-if="village.resourceEvaluation"
							class="dual-metric-cell dual-metric-cell--clickable"
							@click="showResourceScores = !showResourceScores"
						>
							<text class="dual-metric-label">旅游资源综合分</text>
							<view class="dual-metric-value-row">
								<text class="dual-metric-num">{{
									Number(village.resourceEvaluation.totalScore).toFixed(1)
								}}</text>
							</view>
							<text class="dual-metric-action">{{
								showResourceScores ? '收起8项评价' : '查看8项 ›'
							}}</text>
						</view>
						<view
							v-if="village.resourceEvaluation && recommendation"
							class="dual-metric-divider"
						/>
						<view v-if="recommendation" class="dual-metric-cell">
							<text class="dual-metric-label">本次推荐总分</text>
							<view class="dual-metric-value-row">
								<text class="dual-metric-num">{{
									Number(recommendation.totalScore).toFixed(1)
								}}</text>
								<text class="dual-metric-unit">/ 100</text>
							</view>
						</view>
					</view>

					<view
						v-if="village.resourceEvaluation"
						class="detail-collapse"
						:class="{ 'is-open': showResourceScores }"
					>
						<view class="detail-collapse__inner">
							<view class="resource-bars-wrap">
								<ScoreBars :rows="resourceRows" />
							</view>
						</view>
					</view>

					<view class="recommend-body-clean">
						<FeedbackState
							compact
							:loading="recommendationLoading"
							:error="recommendationError"
							loading-title="正在生成推荐解释"
							action-text="重新生成推荐"
							@action="loadRecommendation()"
						/>
						<text v-if="recommendationError" class="sub-note">
							乡村资料仍可浏览；重新生成不会重复登记浏览。
						</text>
						<RecommendationExplanation
							v-if="!recommendationLoading && !recommendationError"
							:village="recommendationSnapshot ?? village"
							:recommendation="recommendation"
							:preferences="recommendationPreferences"
							:concise="true"
							:hide-top-summary="Boolean(recommendation)"
						/>
					</view>
				</view>

				<!-- 9. 独立卡片：游客信息纠错与共建 -->
				<view class="section-card correction-card">
					<view
						class="split-card-head split-card-head--clickable"
						@click="showCorrectionForm = !showCorrectionForm"
					>
						<view class="split-card-head__left">
							<text class="split-card-title">信息纠错与共建</text>
							<text class="split-card-sub">发现信息有误？反馈给乡村管理员更新</text>
						</view>
						<button
							class="split-card-pill-btn"
							:class="{ 'is-open': showCorrectionForm }"
							:aria-expanded="showCorrectionForm"
							@click.stop="showCorrectionForm = !showCorrectionForm"
						>
							{{ showCorrectionForm ? '收起' : '我要纠错' }}
						</button>
					</view>

					<view class="detail-collapse" :class="{ 'is-open': showCorrectionForm }">
						<view class="detail-collapse__inner">
							<view class="correction-form">
								<view class="correction-chips">
									<button
										v-for="opt in correctionFieldOptions"
										:key="opt.value"
										class="correction-chip"
										:class="{ active: correctionField === opt.value }"
										@click="correctionField = opt.value"
									>
										{{ opt.label }}
									</button>
								</view>
								<textarea
									v-model="correctionDesc"
									class="correction-textarea"
									maxlength="300"
									placeholder="请描述实地遇到的信息差异（如票价、停业或路线变化）"
								/>
								<input
									v-model="correctionSuggested"
									class="correction-input"
									maxlength="120"
									placeholder="建议更正值（选填，例如：旺季门票 60 元）"
								/>
								<button
									class="correction-submit-btn"
									:loading="correctionSubmitting"
									:disabled="correctionSubmitting"
									@click="submitCorrectionFeedback"
								>
									{{ correctionSubmitting ? '正在提交...' : '提交纠错' }}
								</button>
							</view>
						</view>
					</view>
				</view>
			</view>

			<!-- 10. 底部固定操作栏（Sticky Bar） -->
			<view class="sticky-bar-spacer" aria-hidden="true" />
			<view class="sticky-bar">
				<view class="sticky-bar-left">
					<button
						class="sticky-icon-action"
						:class="{ 'is-active': isCompared }"
						:aria-pressed="isCompared"
						@click="toggleComparison"
					>
						<image
							class="sticky-action-img"
							src="/static/icons/compare.png"
							mode="aspectFit"
							aria-hidden="true"
						/>
						<text>{{ isCompared ? '已对比' : '对比' }}</text>
					</button>
					<button
						class="sticky-icon-action"
						:class="{ 'is-active': isSaved }"
						:disabled="isFavoriteBusy"
						:aria-pressed="isSaved"
						@click="favorite"
					>
						<image
							class="sticky-action-img"
							:src="isSaved ? '/static/icons/favorite-active.png' : '/static/icons/favorite.png'"
							mode="aspectFit"
							aria-hidden="true"
						/>
						<text>{{ isSaved ? '已收藏' : '收藏' }}</text>
					</button>
				</view>
				<button class="sticky-primary-btn" @click="openPrimaryAction">
					<image
						class="sticky-nav-img"
						src="/static/icons/navigation.png"
						mode="aspectFit"
						aria-hidden="true"
					/>
					<text>{{ canNavigateDirectly ? '导航前往' : '规划行程' }}</text>
				</button>
			</view>

			<!-- 弹窗 1：地址核验说明 -->
			<view
				v-if="showLocationInfo"
				class="modal-mask"
				@click="showLocationInfo = false"
			>
				<view class="modal-sheet" role="dialog" aria-label="位置核验说明" @click.stop>
					<view class="modal-head">
						<view class="modal-head-title">
							<DetailLineIcon name="map-pin" :size="34" color="#1E4D36" />
							<text>位置信息说明</text>
						</view>
						<button class="modal-close" aria-label="关闭" @click="showLocationInfo = false">
							<DetailLineIcon name="x" :size="34" color="#5C6B62" />
						</button>
					</view>
					<text class="modal-copy">{{
						location?.status === 'verified'
							? '出发前可结合实时地图查看路线与周边开放情况。'
							: '出发前可结合实时地图查看路线与目的地定位。'
					}}</text>
					<button class="modal-confirm" @click="showLocationInfo = false">我知道了</button>
				</view>
			</view>

			<!-- 弹窗 2：生态评价标准 -->
			<view
				v-if="showEcoStandard"
				class="modal-mask"
				@click="showEcoStandard = false"
			>
				<view class="modal-sheet" role="dialog" aria-label="生态评价标准" @click.stop>
					<view class="modal-head">
						<view class="modal-head-title">
							<DetailLineIcon name="leaf" :size="34" color="#1E4D36" />
							<text>生态评价体系与标准</text>
						</view>
						<button class="modal-close" aria-label="关闭" @click="showEcoStandard = false">
							<DetailLineIcon name="x" :size="34" color="#5C6B62" />
						</button>
					</view>
					<text class="modal-copy">
						系统围绕空气质量、水环境、土壤状况、生态植被覆盖、垃圾治理及农业面源六个维度进行综合评价。
					</text>
					<view class="standard-points">
						<view class="standard-point">
							<DetailLineIcon name="check" :size="28" color="#1E4D36" />
							<text>基于公开环境与生态资料进行综合评分，缺失维度不按 0 分补齐。</text>
						</view>
						<view class="standard-point">
							<DetailLineIcon name="check" :size="28" color="#1E4D36" />
							<text>各维度生态分项数据持续完善，完善后自动更新展示。</text>
						</view>
					</view>
					<button class="modal-confirm" @click="showEcoStandard = false">了解</button>
				</view>
			</view>

			<!-- 弹窗 3：行程偏好定制抽屉 -->
			<view
				v-if="tripDrawerRendered"
				class="modal-mask trip-drawer-mask"
				:class="{ 'is-open': tripDrawerOpen }"
				@click="showTripDrawer = false"
			>
				<view
					class="modal-sheet trip-sheet"
					:class="{ 'is-open': tripDrawerOpen }"
					role="dialog"
					aria-label="定制行程偏好"
					@click.stop
				>
					<view class="trip-sheet-handle" aria-hidden="true" />
					<view class="modal-head">
						<view class="modal-head-title">
							<DetailLineIcon name="sliders" :size="34" color="#1E4D36" />
							<text>定制{{ village.name }}行程</text>
						</view>
						<button class="modal-close" aria-label="关闭" @click="showTripDrawer = false">
							<DetailLineIcon name="x" :size="32" color="#5C6B62" />
						</button>
					</view>

					<view class="drawer-group">
						<text class="drawer-label">计划游玩天数</text>
						<view class="drawer-days">
							<button
								v-for="opt in tripDayOptions"
								:key="opt.value"
								class="day-card"
								:class="{ 'is-selected': tripDays === opt.value }"
								@click="tripDays = opt.value"
							>
								<text class="day-title">{{ opt.label }}</text>
								<text class="day-desc">{{ opt.desc }}</text>
							</button>
						</view>
					</view>

					<view class="drawer-group">
						<text class="drawer-label">出行主题</text>
						<view class="drawer-chips">
							<button
								v-for="opt in tripCompanionOptions"
								:key="opt"
								class="drawer-chip"
								:class="{ 'is-selected': tripCompanion === opt }"
								@click="tripCompanion = opt"
							>
								{{ opt }}
							</button>
						</view>
					</view>

					<view class="drawer-group">
						<text class="drawer-label">行程节奏</text>
						<view class="drawer-chips">
							<button
								v-for="opt in tripPaceOptions"
								:key="opt"
								class="drawer-chip"
								:class="{ 'is-selected': tripPace === opt }"
								@click="tripPace = opt"
							>
								{{ opt }}
							</button>
						</view>
					</view>

					<view class="drawer-footer">
						<button
							class="drawer-secondary-btn"
							@click="
								showTripDrawer = false;
								openPreferences();
							"
						>
							调整长期偏好
						</button>
						<button class="drawer-primary-btn" @click="confirmTripPlan">
							<text class="drawer-primary-btn__text">进入行程规划</text>
							<DetailLineIcon
								name="arrow-right"
								:size="30"
								color="#FFFFFF"
								:stroke-width="1.75"
							/>
						</button>
					</view>
				</view>
			</view>
		</template>
	</view>
</template>

<style scoped lang="scss">
.detail-page {
	box-sizing: border-box;
	width: 100%;
	min-height: 100vh;
	background: #f6f7f9;
	color: #1d2129;
	overflow-x: hidden;
}

.trip-cta-icon-img {
	width: 38rpx;
	height: 38rpx;
	display: block;
}

.sticky-action-img {
	width: 38rpx;
	height: 38rpx;
	display: block;
}

.sticky-nav-img {
	width: 34rpx;
	height: 34rpx;
	display: block;
}

.fallback-navbar {
	box-sizing: content-box;
	display: flex;
	align-items: center;
	padding-left: 32rpx;
	padding-right: calc(32rpx + var(--capsule-right-gap, 0px));
}

.detail-state {
	padding: 24rpx 32rpx 64rpx;
}

/* 1. 沉浸式头图区 */
.hero-gallery {
	position: relative;
	width: 100%;
	height: 460rpx;
	overflow: hidden;
	background: #f2f3f5;
}
.hero-swiper,
.hero-slide,
.hero-image {
	width: 100%;
	height: 100%;
}
.hero-bottom-fade {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	height: 148rpx;
	background: linear-gradient(
		180deg,
		rgba(246, 247, 249, 0) 0%,
		rgba(246, 247, 249, 0.72) 66%,
		#f6f7f9 100%
	);
	pointer-events: none;
}
.hero-topbar {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	z-index: 4;
	box-sizing: content-box;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding-left: 32rpx;
	padding-right: calc(32rpx + var(--capsule-right-gap, 0px));
}
.hero-icon-btn {
	box-sizing: border-box;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: var(--hero-nav-btn-size, 68rpx);
	height: var(--hero-nav-btn-size, 68rpx);
	margin: 0;
	padding: 0;
	line-height: 1;
	font-size: 0;
	flex-shrink: 0;
	border: 1px solid rgba(255, 255, 255, 0.7);
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.84);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	box-shadow: 0 4rpx 16rpx rgba(26, 36, 30, 0.08);
}
.hero-icon-btn::after,
.address-info-btn::after,
.trip-cta-btn::after,
.intro-toggle::after,
.eco-standard-btn::after,
.provenance-toggle::after,
.copy-link-btn::after,
.sub-disclosure::after,
.inline-text-btn::after,
.sticky-icon-action::after,
.sticky-primary-btn::after,
.modal-close::after,
.modal-confirm::after,
.day-card::after,
.drawer-chip::after,
.drawer-secondary-btn::after,
.drawer-primary-btn::after {
	border: 0;
}
.hero-counter {
	position: absolute;
	right: 32rpx;
	bottom: 58rpx;
	z-index: 3;
	padding: 6rpx 18rpx;
	border-radius: 999rpx;
	background: rgba(26, 36, 30, 0.48);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
	color: #ffffff;
	font-size: 22rpx;
	font-variant-numeric: tabular-nums;
}
.hero-credit {
	position: absolute;
	left: 32rpx;
	bottom: 58rpx;
	z-index: 3;
	padding: 4rpx 14rpx;
	border-radius: 999rpx;
	background: rgba(26, 36, 30, 0.42);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
	color: rgba(255, 255, 255, 0.92);
	font-size: 20rpx;
}

/* 主体内容流：统一 16px (32rpx) 间距与边距 */
.detail-body {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	gap: 32rpx;
	margin-top: -40rpx;
	padding: 0 32rpx 40rpx;
}

.section-card {
	box-sizing: border-box;
	width: 100%;
	padding: 32rpx;
	border: 1px solid #eceef2;
	border-radius: 32rpx;
	background: #ffffff;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

/* 2. 核心名片区 */
.identity-title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 16rpx;
}
.village-name {
	color: #1a241e;
	font-size: 48rpx;
	font-weight: 700;
	line-height: 1.25;
	letter-spacing: 0.01em;
}
.title-badge {
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	padding: 6rpx 16rpx;
	border-radius: 20rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.3;
}
.address-row {
	display: flex;
	align-items: center;
	gap: 10rpx;
	margin-top: 18rpx;
}
.address-text {
	flex: 1;
	min-width: 0;
	color: #5c6b62;
	font-size: 26rpx;
	line-height: 1.45;
}
.address-info-btn {
	flex: none;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 56rpx;
	height: 56rpx;
	margin: -8rpx -8rpx -8rpx 0;
	padding: 0;
	background: transparent;
}
.capsule-row {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 22rpx;
}
.feature-capsule {
	padding: 8rpx 20rpx;
	border-radius: 20rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.3;
}
.identity-demo-notice {
	margin-top: 16rpx;
}
.sync-notice {
	display: flex;
	align-items: center;
	gap: 10rpx;
	margin-top: 18rpx;
	padding: 14rpx 18rpx;
	border-radius: 20rpx;
	background: #f5f6f8;
	color: #4e5969;
	font-size: 23rpx;
}

/* 3. 游玩转化主入口 */
.trip-cta-btn {
	box-sizing: border-box;
	width: 100%;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 20rpx;
	margin: 0;
	padding: 26rpx 30rpx;
	border-radius: 24rpx;
	background: linear-gradient(135deg, #23583e 0%, #1e4d36 100%);
	color: #ffffff;
	box-shadow: 0 10rpx 26rpx rgba(30, 77, 54, 0.22);
	text-align: left;
	transition: transform 140ms ease;
}
.trip-cta-btn:active {
	transform: scale(0.985);
}
.trip-cta-left {
	display: flex;
	align-items: center;
	gap: 20rpx;
	min-width: 0;
}
.trip-cta-icon {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 68rpx;
	height: 68rpx;
	border-radius: 20rpx;
	background: rgba(255, 255, 255, 0.16);
}
.trip-cta-copy {
	min-width: 0;
}
.trip-cta-title {
	display: block;
	color: #ffffff;
	font-size: 32rpx;
	font-weight: 600;
	line-height: 1.3;
}
.trip-cta-desc {
	display: block;
	margin-top: 4rpx;
	color: rgba(255, 255, 255, 0.82);
	font-size: 23rpx;
	line-height: 1.35;
}

/* 4. 关于余村（简介卡片） */
.card-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 20rpx;
}
.card-heading-left {
	display: flex;
	align-items: center;
	gap: 12rpx;
}
.card-heading-title {
	color: #1a241e;
	font-size: 32rpx;
	font-weight: 600;
	line-height: 1.35;
}
.cost-chip {
	padding: 6rpx 16rpx;
	border-radius: 18rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 23rpx;
	font-weight: 600;
}
.highlight-row {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-bottom: 20rpx;
}
.highlight-chip {
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	padding: 6rpx 16rpx;
	border-radius: 18rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 23rpx;
	font-weight: 500;
}
.intro-body {
	display: block;
	color: #1a241e;
	font-size: 28rpx;
	line-height: 1.75;
	overflow-wrap: anywhere;
}
.intro-body.is-clamped {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 3;
	overflow: hidden;
}
.intro-toggle {
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	margin: 18rpx 0 0;
	padding: 0;
	background: transparent;
	color: #1e4d36;
	font-size: 25rpx;
	font-weight: 600;
	line-height: 1.4;
}

/* 5. 生态评价轻量横向条 */
.eco-inline-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 24rpx 28rpx;
}
.eco-inline-left {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
}
.eco-inline-icon {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 56rpx;
	height: 56rpx;
	border-radius: 18rpx;
	background: #f2f3f5;
	flex: none;
}
.eco-inline-title {
	color: #1d2129;
	font-size: 28rpx;
	font-weight: 600;
}
.eco-inline-dot {
	color: #86909c;
	font-size: 26rpx;
}
.eco-inline-status {
	color: #4e5969;
	font-size: 26rpx;
}
.eco-standard-btn {
	flex: none;
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
	margin: 0;
	padding: 10rpx 16rpx;
	border-radius: 18rpx;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 24rpx;
	font-weight: 600;
	line-height: 1.2;
}

/* 7. 资料来源与核验（底部默认折叠区） */
.provenance-card {
	padding: 0;
	overflow: hidden;
}
.provenance-toggle {
	width: 100%;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin: 0;
	padding: 28rpx 32rpx;
	background: transparent;
	text-align: left;
}
.provenance-toggle-left {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
}
.provenance-toggle-title {
	color: #1a241e;
	font-size: 28rpx;
	font-weight: 600;
}
.provenance-toggle-right {
	display: flex;
	align-items: center;
	gap: 8rpx;
	flex: none;
}
.provenance-toggle-status {
	color: #5c6b62;
	font-size: 23rpx;
}
.provenance-body {
	padding: 0 32rpx 32rpx;
	border-top: 1px solid #eceef2;
}
.provenance-disclaimer {
	display: block;
	margin-top: 22rpx;
	color: #4e5969;
	font-size: 24rpx;
	line-height: 1.6;
}
.provenance-list {
	display: flex;
	flex-direction: column;
	gap: 18rpx;
	margin-top: 22rpx;
}
.provenance-item {
	padding: 22rpx 24rpx;
	border-radius: 22rpx;
	background: #f5f6f8;
}
.provenance-publisher {
	display: block;
	color: #1a241e;
	font-size: 26rpx;
	font-weight: 600;
}
.provenance-title {
	display: block;
	margin-top: 6rpx;
	color: #1a241e;
	font-size: 25rpx;
	line-height: 1.5;
}
.provenance-meta-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 12rpx;
}
.provenance-date,
.provenance-empty {
	color: #5c6b62;
	font-size: 23rpx;
}
.copy-link-btn {
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	margin: 0;
	padding: 8rpx 18rpx;
	border-radius: 16rpx;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 23rpx;
	font-weight: 500;
	line-height: 1.2;
}
.sub-disclosure {
	width: 100%;
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin: 22rpx 0 0;
	padding: 18rpx 0 0;
	border-top: 1px solid #eceef2;
	background: transparent;
	color: #4e5969;
	font-size: 25rpx;
}
.sub-block {
	margin-top: 24rpx;
	padding-top: 24rpx;
	border-top: 1px solid #eceef2;
}
.sub-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin-bottom: 14rpx;
}
.sub-title {
	color: #1a241e;
	font-size: 27rpx;
	font-weight: 600;
}
.sub-score {
	color: #1e4d36;
	font-size: 30rpx;
	font-weight: 700;
}
.sub-note {
	display: block;
	margin-top: 10rpx;
	color: #5c6b62;
	font-size: 23rpx;
	line-height: 1.55;
}
.inline-text-btn {
	margin: 0;
	padding: 0;
	background: transparent;
	color: #1e4d36;
	font-size: 24rpx;
	font-weight: 600;
}
.resource-group + .resource-group {
	margin-top: 18rpx;
}
.resource-group-title {
	display: block;
	margin-bottom: 8rpx;
	color: #5c6b62;
	font-size: 24rpx;
	font-weight: 600;
}
.resource-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	padding: 14rpx 0;
	border-bottom: 1px solid #eceef2;
}
.resource-row:last-child {
	border-bottom: 0;
}
.resource-row-copy {
	flex: 1;
	min-width: 0;
}
.resource-name {
	display: block;
	color: #1a241e;
	font-size: 26rpx;
	font-weight: 500;
}
.resource-desc {
	display: block;
	margin-top: 4rpx;
	color: #5c6b62;
	font-size: 23rpx;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* 8. 底部固定操作栏（Sticky Bar） */
.sticky-bar-spacer {
	height: calc(136rpx + env(safe-area-inset-bottom));
}
.sticky-bar {
	box-sizing: border-box;
	position: fixed;
	z-index: 30;
	left: 0;
	right: 0;
	bottom: 0;
	display: flex;
	align-items: center;
	gap: 24rpx;
	padding: 16rpx 32rpx calc(16rpx + env(safe-area-inset-bottom));
	border-top: 1px solid #eceef2;
	background: rgba(255, 255, 255, 0.94);
	backdrop-filter: blur(16px);
	-webkit-backdrop-filter: blur(16px);
	box-shadow: 0 -6rpx 24rpx rgba(26, 36, 30, 0.05);
}
.sticky-bar-left {
	display: flex;
	align-items: center;
	gap: 12rpx;
	flex: none;
}
.sticky-icon-action {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 4rpx;
	min-width: 92rpx;
	height: 88rpx;
	margin: 0;
	padding: 0 8rpx;
	border-radius: 20rpx;
	background: transparent;
	color: #5c6b62;
	font-size: 21rpx;
	line-height: 1.2;
}
.sticky-icon-action.is-active {
	color: #1e4d36;
	font-weight: 600;
}
.sticky-primary-btn {
	flex: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 10rpx;
	height: 88rpx;
	margin: 0;
	padding: 0 28rpx;
	border-radius: 22rpx;
	background: #1e4d36;
	color: #ffffff;
	font-size: 28rpx;
	font-weight: 600;
	box-shadow: 0 6rpx 18rpx rgba(30, 77, 54, 0.2);
}
.sticky-primary-btn:active {
	transform: scale(0.985);
}

/* 统一轻量底部抽屉弹窗 */
.modal-mask {
	position: fixed;
	inset: 0;
	z-index: 100;
	display: flex;
	align-items: flex-end;
	background: rgba(26, 36, 30, 0.42);
}
.modal-sheet {
	box-sizing: border-box;
	width: 100%;
	padding: 36rpx 32rpx calc(32rpx + env(safe-area-inset-bottom));
	border-radius: 36rpx 36rpx 0 0;
	background: #ffffff;
}
.modal-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 24rpx;
}
.modal-head-title {
	display: flex;
	align-items: center;
	gap: 12rpx;
	color: #1a241e;
	font-size: 32rpx;
	font-weight: 600;
}
.modal-close {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 60rpx;
	height: 60rpx;
	margin: 0;
	padding: 0;
	background: #f2f3f5;
	border-radius: 50%;
}
.modal-copy {
	display: block;
	color: #4e5969;
	font-size: 27rpx;
	line-height: 1.7;
}
.standard-points {
	display: flex;
	flex-direction: column;
	gap: 16rpx;
	margin-top: 24rpx;
	padding: 22rpx;
	border-radius: 22rpx;
	background: #f5f6f8;
}
.standard-point {
	display: flex;
	align-items: flex-start;
	gap: 12rpx;
	color: #1a241e;
	font-size: 25rpx;
	line-height: 1.55;
}
.modal-confirm {
	width: 100%;
	height: 84rpx;
	line-height: 84rpx;
	margin-top: 32rpx;
	border-radius: 22rpx;
	background: #1e4d36;
	color: #ffffff;
	font-size: 28rpx;
	font-weight: 600;
}

/* 行程偏好定制抽屉 */
.trip-drawer-mask {
	z-index: 1002;
	justify-content: center;
	background: rgba(26, 36, 30, 0);
	transition: background-color 280ms ease;
}
.trip-drawer-mask.is-open {
	background: rgba(26, 36, 30, 0.38);
}
.trip-sheet {
	max-width: 750rpx;
	padding: 24rpx 40rpx 56rpx;
	padding-bottom: calc(56rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(56rpx + env(safe-area-inset-bottom));
	border-radius: 48rpx 48rpx 0 0;
	box-shadow: 0 -12rpx 36rpx rgba(26, 36, 30, 0.12);
	transform: translateY(100%);
	transition: transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
	will-change: transform;
}
.trip-sheet.is-open {
	transform: translateY(0);
}
.trip-sheet-handle {
	width: 72rpx;
	height: 8rpx;
	margin: 0 auto 28rpx;
	border-radius: 999rpx;
	background: #dcdfe6;
}
.trip-sheet .modal-head {
	margin-bottom: 34rpx;
}
.drawer-group {
	margin-bottom: 36rpx;
}
.drawer-label {
	display: block;
	margin-bottom: 18rpx;
	color: #1a241e;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.4;
}
.drawer-days {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 16rpx;
}
.day-card {
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 6rpx;
	margin: 0;
	padding: 20rpx 18rpx;
	border: 2rpx solid transparent;
	border-radius: 24rpx;
	background: #f5f6f8;
	text-align: left;
	transition:
		background-color 140ms ease,
		border-color 140ms ease,
		transform 120ms ease;
}
.day-card:active {
	transform: scale(0.98);
}
.day-card.is-selected {
	border-color: #1e4d3b;
	background: #ffffff;
}
.day-title {
	color: #1d2129;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.3;
}
.day-card.is-selected .day-title {
	color: #1e4d3b;
}
.day-desc {
	color: #86909c;
	font-size: 21rpx;
	line-height: 1.35;
}
.drawer-chips {
	display: flex;
	flex-wrap: wrap;
	gap: 16rpx;
}
.drawer-chip {
	box-sizing: border-box;
	margin: 0;
	padding: 16rpx 28rpx;
	border: 2rpx solid transparent;
	border-radius: 22rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 25rpx;
	font-weight: 500;
	line-height: 1.25;
	transition:
		background-color 140ms ease,
		border-color 140ms ease,
		color 140ms ease,
		transform 120ms ease;
}
.drawer-chip:active {
	transform: scale(0.97);
}
.drawer-chip.is-selected {
	border-color: #1e4d3b;
	background: #ffffff;
	color: #1e4d3b;
	font-weight: 600;
}
.drawer-footer {
	display: flex;
	align-items: center;
	gap: 20rpx;
	margin-top: 40rpx;
}
.drawer-secondary-btn {
	box-sizing: border-box;
	flex: 1;
	height: 88rpx;
	line-height: 88rpx;
	margin: 0;
	padding: 0 20rpx;
	border: 0;
	border-radius: 24rpx;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 27rpx;
	font-weight: 600;
	transition:
		background-color 140ms ease,
		transform 120ms ease;
}
.drawer-secondary-btn:active {
	background: #e5e6eb;
	transform: scale(0.985);
}
.drawer-primary-btn {
	box-sizing: border-box;
	flex: 1.35;
	height: 88rpx;
	margin: 0;
	padding: 0 24rpx;
	border: 0;
	border-radius: 24rpx;
	background: #1e4d36;
	color: #ffffff;
	font-size: 27rpx;
	font-weight: 600;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 10rpx;
	transition:
		background-color 140ms ease,
		transform 120ms ease;
}
.drawer-primary-btn:active {
	background: #173d2a;
	transform: scale(0.985);
}
.drawer-primary-btn__text {
	color: #ffffff;
	font-size: 27rpx;
	font-weight: 600;
	line-height: 1.2;
}
.correction-box {
	margin-top: 16rpx;
	padding-top: 12rpx;
	border-top: 1rpx dashed #e5e6eb;
}
.smart-recommend-card,
.correction-card {
	padding: 32rpx;
	border-radius: 32rpx;
	border: 1rpx solid rgba(26, 36, 30, 0.05);
	box-shadow: 0 6rpx 24rpx rgba(26, 36, 30, 0.04);
}
.split-card-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
}
.split-card-head--clickable {
	cursor: pointer;
}
.split-card-head__left {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}
.split-card-title {
	font-size: 30rpx;
	font-weight: 700;
	color: #1a241e;
	line-height: 1.3;
}
.split-card-sub {
	font-size: 23rpx;
	color: #6b7a71;
	line-height: 1.4;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.split-card-pill-btn {
	flex-shrink: 0;
	margin: 0;
	padding: 8rpx 22rpx;
	border-radius: 999rpx;
	border: 0;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 23rpx;
	font-weight: 600;
	line-height: 1.35;
}
.split-card-pill-btn::after {
	border: 0;
}
.split-card-pill-btn {
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease,
		color var(--dur-fast, 150ms) ease;
}
.split-card-pill-btn:active {
	transform: scale(0.97);
}
.split-card-pill-btn.is-open {
	background: #e5e6eb;
	color: #4e5969;
}
.dual-metric-strip {
	margin-top: 20rpx;
	padding: 22rpx 24rpx;
	border-radius: 22rpx;
	background: #f5f6f8;
	display: flex;
	align-items: flex-start;
	gap: 20rpx;
}
.dual-metric-cell {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}
.dual-metric-cell--clickable {
	cursor: pointer;
}
.dual-metric-divider {
	width: 1rpx;
	height: 76rpx;
	background: #e5e6eb;
	align-self: center;
	flex-shrink: 0;
}
.dual-metric-label {
	font-size: 22rpx;
	color: #67786e;
	line-height: 1.3;
	white-space: nowrap;
}
.dual-metric-value-row {
	display: flex;
	align-items: baseline;
	gap: 6rpx;
	margin-top: 2rpx;
}
.dual-metric-num {
	font-size: 44rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
	line-height: 1.05;
	letter-spacing: -0.5rpx;
}
.dual-metric-unit {
	font-size: 20rpx;
	font-weight: 500;
	color: #93a39a;
	font-variant-numeric: tabular-nums;
}
.dual-metric-action {
	margin-top: 4rpx;
	font-size: 22rpx;
	color: #1e4d3b;
	font-weight: 500;
	line-height: 1.25;
	white-space: nowrap;
}
.detail-collapse {
	max-height: 0;
	opacity: 0;
	overflow: hidden;
	transition:
		max-height var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		opacity var(--dur-fast, 150ms) ease;
}
.detail-collapse.is-open {
	max-height: 1200rpx;
	opacity: 1;
}
.detail-collapse__inner {
	min-height: 0;
	overflow: hidden;
}
@supports (grid-template-rows: 0fr) {
	.detail-collapse {
		display: grid;
		grid-template-rows: 0fr;
		max-height: none;
		transition:
			grid-template-rows var(--dur-base, 260ms)
				var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
			opacity var(--dur-fast, 150ms) ease;
	}
	.detail-collapse.is-open {
		grid-template-rows: 1fr;
		max-height: none;
	}
}
.resource-bars-wrap {
	margin-top: 16rpx;
	padding: 8rpx 4rpx;
}
.recommend-body-clean {
	margin-top: 12rpx;
}
.correction-form {
	margin-top: 22rpx;
	padding-top: 20rpx;
	border-top: 1rpx solid #eceef2;
	display: flex;
	flex-direction: column;
	gap: 18rpx;
}
.correction-chips {
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
}
.correction-chip {
	margin: 0;
	height: 58rpx;
	line-height: 58rpx;
	padding: 0 22rpx;
	border-radius: 999rpx;
	border: 0;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 23rpx;
	font-weight: 500;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease,
		color var(--dur-fast, 150ms) ease;
}
.correction-chip:active {
	transform: scale(0.97);
}
.correction-chip::after {
	border: 0;
}
.correction-chip.active {
	background: #1e4d3b;
	color: #ffffff;
	font-weight: 600;
}
.correction-textarea {
	width: 100%;
	height: 192rpx;
	padding: 18rpx 20rpx;
	box-sizing: border-box;
	border-radius: 20rpx;
	border: 1.5rpx solid #eceef2;
	background: #f5f6f8;
	font-size: 25rpx;
	color: #1d2129;
	line-height: 1.55;
	transition:
		border-color var(--dur-fast, 150ms) ease,
		background-color var(--dur-fast, 150ms) ease;
}
.correction-textarea:focus,
.correction-input:focus {
	border-color: #1e4d3b;
	background: #ffffff;
}
.correction-input {
	width: 100%;
	height: 80rpx;
	padding: 0 20rpx;
	box-sizing: border-box;
	border-radius: 20rpx;
	border: 1.5rpx solid #eceef2;
	background: #f5f6f8;
	font-size: 25rpx;
	color: #1d2129;
	transition:
		border-color var(--dur-fast, 150ms) ease,
		background-color var(--dur-fast, 150ms) ease;
}
.correction-submit-btn {
	margin: 4rpx 0 0;
	height: 84rpx;
	line-height: 84rpx;
	border-radius: 22rpx;
	border: 0;
	background: #1e4d36;
	color: #ffffff;
	font-size: 27rpx;
	font-weight: 600;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		opacity var(--dur-fast, 150ms) ease;
}
.correction-submit-btn:active {
	transform: scale(0.97);
}
.correction-submit-btn::after {
	border: 0;
}
.correction-submit-btn[disabled] {
	opacity: 0.6;
}
@media (prefers-reduced-motion: reduce) {
	.detail-collapse,
	.split-card-pill-btn,
	.correction-chip,
	.correction-submit-btn,
	.correction-textarea,
	.correction-input {
		transition: none !important;
	}
}
</style>
