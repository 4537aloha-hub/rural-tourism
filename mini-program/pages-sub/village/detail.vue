<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
const { onLoad } = lifecycle;
import VillageCommunity from '../../components/VillageCommunity.vue';
import { openResource, openTrips } from '../../utils/navigation';
import DemoNotice from '../../components/DemoNotice.vue';
import DataProvenance from '../../components/DataProvenance.vue';
import { imageLabel } from '../../utils/provenance';
import { costText, villageImageUrls } from '../../utils/villageData';
import FeedbackState from '../../components/FeedbackState.vue';
import ContentImage from '../../components/ContentImage.vue';
import ScoreBars from '../../components/ScoreBars.vue';
import RecommendationExplanation from '../../components/RecommendationExplanation.vue';
import ComparisonTray from '../../components/ComparisonTray.vue';
import { useComparisonStore } from '../../stores/comparison';
import EnvironmentEvaluation from '../../components/EnvironmentEvaluation.vue';
import EnvironmentHistory from '../../components/EnvironmentHistory.vue';
import { tourismApi } from '../../api/tourism';
import { tagNames, formatScore } from '../../config/tourism';
import { useSessionStore } from '../../stores/session';
import { explore, openPreferences } from '../../utils/navigation';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled, PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import type { Recommendation, Preferences, Village } from '../../types/tourism';
const session = useSessionStore();
const comparison = useComparisonStore();
function toggleComparison() {
	if (village.value)
		uni.showToast({
			title: comparison.toggle(village.value, session.preferences),
			icon: 'none',
		});
}
const village = ref<Village | null>(null),
	recommendation = ref<Recommendation | null>(null);
const recommendationPreferences = ref<Preferences | null>(null),
	recommendationSnapshot = ref<Village | null>(null);
const galleryImages = computed(() =>
	villageImageUrls(village.value?.cover, village.value?.gallery),
);
const failedImages = ref<Record<string, boolean>>({});
watch(galleryImages, () => {
	failedImages.value = {};
});
const loading = ref(true),
	error = ref('');
const recommendationError = ref(''),
	recommendationLoading = ref(false);
let detailPending = false;
let pendingId = 0,
	recommendationRun = 0;
let villageId = 0;
let receivedAt = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		detailPending = false;
		recommendationRun++;
		loading.value = false;
		recommendationLoading.value = false;
	},
);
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
	village.value
		? [
				{ kind: 'scenic-spots', label: '景点与风景', items: village.value.scenicSpots },
				{ kind: 'homestays', label: '乡间住宿', items: village.value.homestays },
				{ kind: 'foods', label: '乡土风味', items: village.value.foods },
			]
		: [],
);
async function load(recordVisit = true) {
	if (!scope.active || (detailPending && pendingId === villageId)) return;
	pendingId = villageId;
	const ticket = scope.begin();
	detailPending = true;
	loading.value = true;
	error.value = '';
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
		uni.setNavigationBarTitle({ title: detail.name });
		// 主资料先显示；保留浏览记录→当前偏好推荐的顺序，补充区独立反馈。
		loading.value = false;
		await loadRecommendation(recordVisit);
	} catch (cause) {
		if (ticket.current() && !isRequestCancelled(cause))
			error.value = cause instanceof Error ? cause.message : '详情暂时无法加载';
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
	const run = ++recommendationRun,
		revision = session.authRevision,
		id = detail.id;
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
async function favorite() {
	if (!village.value) return;
	const revision = session.authRevision,
		lifetime = scope.lifetime;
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
	} catch (error) {
		if (!current() || isRequestCancelled(error)) return;
		uni.showToast({
			title: error instanceof Error ? error.message : '收藏保存失败',
			icon: 'none',
		});
	}
}
watch(
	() => session.authRevision,
	() => {
		detailPending = false;
		recommendationRun++;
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
	}
});
</script>
<template>
	<view class="detail-page"
		><view v-if="loading || error" class="page"
			><DemoNotice /><FeedbackState
				:loading="loading"
				:error="error"
				skeleton="detail"
				loading-title="正在加载乡村详情"
				@action="load()"
			/><button v-if="error" class="button secondary" @click="explore()">
				返回推荐页
			</button></view
		>
		<template v-if="village && !loading && !error"
			><view class="gallery"
				><swiper
					v-if="galleryImages.length"
					indicator-dots
					:autoplay="false"
					class="gallery-swiper"
					><swiper-item v-for="image in galleryImages" :key="image" class="gallery-slide"
						><ContentImage
							v-if="!failedImages[image]"
							:src="image"
							:label="`${village.name}相册`"
							class="gallery-image"
							@error="failedImages[image] = true"
						/>
						<view
							v-else
							class="image-fallback"
							role="img"
							:aria-label="`${village.name}图片加载失败`"
							>图片加载失败</view
						>
						<text v-if="!failedImages[image]" class="gallery-note">{{
							imageLabel(village.provenance, village.sourceType)
						}}</text></swiper-item
					></swiper
				><view
					v-else
					class="image-fallback"
					role="img"
					:aria-label="`${village.name}暂无乡村图片`"
					>暂无乡村图片</view
				></view
			><view class="page detail-content"
				><DemoNotice /><view class="row-between"
					><text class="detail-title">{{ village.name }}</text
					><text class="detail-cost"
						>{{ costText(village.averageCost)
						}}<text v-if="village.averageCost !== null">
							/
							{{
								village.provenance?.kind === 'demo' || village.sourceType === 'demo'
									? '人均示例'
									: '人均参考'
							}}</text
						></text
					></view
				><text class="detail-subtitle">{{ village.subtitle }}</text
				><text class="detail-address">{{ village.address }}</text
				><view class="tag-row"
					><text v-for="tag in tagNames(village.tagIds)" :key="tag" class="tag">{{
						tag
					}}</text></view
				>
				<button class="button secondary" @click="toggleComparison">
					{{
						comparison.entries.some((entry) => entry.id === village?.id)
							? '已加入对比 · 取消'
							: '加入乡村对比 ＋'
					}}
				</button>
				<ComparisonTray />
				<view class="panel"
					><text class="section-title">一处乡野，一种生活</text
					><text class="intro">{{ village.introduction }}</text
					><view class="info-row"
						><text>推荐季节</text><text>{{ village.season }}</text></view
					><view class="info-row"
						><text>开放时间</text><text>{{ village.openingHours }}</text></view
					></view
				>
				<view class="panel"
					><text class="section-title">资料来源</text
					><DataProvenance :value="village.provenance" :source-type="village.sourceType"
				/></view>
				<view class="panel"
					><EnvironmentEvaluation :village="village" :record="village.environment"
				/></view>
				<view class="panel"><EnvironmentHistory :village="village" /></view>
				<view v-if="village.resourceEvaluation" class="panel"
					><view class="row-between"
						><text class="section-title">旅游资源评价</text
						><text class="match-score">{{
							formatScore(village.resourceEvaluation.totalScore)
						}}</text></view
					><ScoreBars :rows="resourceRows" /><view class="source-note"
						><text
							>来源：{{ village.resourceEvaluation.source }} ·
							{{
								village.resourceEvaluation.sourceType === 'demo'
									? '演示'
									: '人工录入'
							}}</text
						><text
							>评价：{{ village.resourceEvaluation.recordDate }} ·
							{{ village.resourceEvaluation.ruleVersion }}</text
						><text
							>八项均为人工输入的 0～100
							分评价；资源总分、住宿和交通分项用于推荐。</text
						></view
					></view
				>
				<view class="panel"
					><text class="section-title">当前偏好下的推荐解释</text>
					<text class="field-note"
						>按当前保存偏好重新生成，可能与快捷分类或历史推荐不同。</text
					>
					<FeedbackState
						compact
						:loading="recommendationLoading"
						:error="recommendationError"
						loading-title="正在生成推荐解释"
						action-text="重新生成推荐"
						@action="loadRecommendation()"
					/>
					<text v-if="recommendationError" class="status-note"
						>乡村资料仍可浏览；这里生成的是不保存历史的推荐预览，不会重复登记浏览。</text
					>
					<RecommendationExplanation
						v-if="!recommendationLoading && !recommendationError"
						:village="recommendationSnapshot ?? village"
						:recommendation="recommendation"
						:preferences="recommendationPreferences"
					/>
					<text class="section-link" @click="openPreferences">调整旅行偏好 →</text></view
				>
				<view v-for="section in sections" :key="section.label" class="panel"
					><text class="section-title">{{ section.label }}</text
					><view
						v-for="(resource, index) in section.items"
						@click="openResource(section.kind, village.id, index, resource.id)"
						:key="resource.name"
						class="resource"
						><view class="row-between"
							><text class="resource-name">{{ resource.name }}</text
							><text class="resource-price">{{
								resource.price === 0 ? '免费' : `¥${resource.price}`
							}}</text></view
						><text class="resource-description">{{ resource.description }}</text
						><text class="resource-unit"
							>{{ resource.unit }} ·
							{{
								resource.provenance?.kind === 'real'
									? '参考资料'
									: resource.provenance?.kind === 'demo'
										? '演示资料'
										: '来源未独立记录'
							}}</text
						></view
					></view
				>
				<VillageCommunity :village-id="village.id" /><button
					class="button secondary"
					@click="openTrips"
				>
					规划我的行程 →
				</button>
				<text class="detail-footer"
					>资料来源与评分来源分别核实；出行前请确认实际价格、地点和开放情况。</text
				></view
			><view class="detail-bottom"
				><button
					class="button"
					:disabled="session.pendingFavorites.includes(village.id)"
					:loading="session.pendingFavorites.includes(village.id)"
					@click="favorite"
				>
					{{
						session.favoriteIds.includes(village.id)
							? '♥ 已收藏 · 点击取消'
							: '♡ 收藏这个乡村'
					}}
				</button></view
			></template
		>
	</view>
</template>
<style scoped lang="scss">
.gallery {
	height: 450rpx;
	position: relative;
	background: #dce7d7;
}
.gallery-swiper,
.gallery-image,
.image-fallback {
	height: 100%;
	width: 100%;
}
.gallery-slide {
	position: relative;
}
.image-fallback {
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 24rpx;
	color: #607958;
}
.gallery-note {
	position: absolute;
	bottom: 35rpx;
	left: 24rpx;
	color: #fff;
	font-size: 20rpx;
	text-shadow: 0 1rpx 8rpx #384b36;
}
.detail-content {
	padding-bottom: calc(160rpx + env(safe-area-inset-bottom));
}
.detail-title {
	font-size: 49rpx;
	font-weight: 650;
}
.detail-cost {
	font-size: 33rpx;
	color: #586f4a;
}
.detail-cost text {
	font-size: 20rpx;
	color: #919a80;
}
.detail-subtitle {
	display: block;
	font-size: 27rpx;
	color: #7d8a6b;
	margin: 15rpx 0;
}
.detail-address {
	display: block;
	font-size: 23rpx;
	color: #99a28b;
	margin-bottom: 22rpx;
}
.intro {
	display: block;
	font-size: 27rpx;
	color: #79866c;
	line-height: 1.9;
	margin: 22rpx 0;
}
.info-row {
	display: flex;
	justify-content: space-between;
	gap: 20rpx;
	color: #8d997c;
	font-size: 23rpx;
	margin-top: 17rpx;
}
.eco-summary {
	display: flex;
	align-items: center;
	gap: 28rpx;
	padding: 20rpx 0 26rpx;
}
.eco-total {
	font-size: 80rpx;
	font-weight: 550;
	color: #5f7d4f;
}
.eco-level {
	display: block;
	font-size: 29rpx;
	color: #6e865b;
}
.eco-scale {
	display: block;
	font-size: 21rpx;
	color: #a1ab91;
	margin-top: 10rpx;
}
.metric-row {
	margin-top: 18rpx;
}
.source-note {
	padding-top: 12rpx;
	font-size: 21rpx;
	color: #a0aa90;
	line-height: 1.9;
}
.source-note text {
	display: block;
}
.missing-note {
	display: block;
	padding: 18rpx;
	font-size: 24rpx;
	background: #fff1db;
	color: #946b35;
	border-radius: 10rpx;
}
.match-score {
	font-size: 44rpx;
	color: #5f7e4e;
}
.reason {
	display: block;
	color: #7d8d69;
	font-size: 25rpx;
	line-height: 1.9;
	margin-top: 17rpx;
}
.breakdown-toggle {
	font-size: 24rpx;
	background: #edf1e4;
	color: #688150;
	padding: 10rpx 24rpx;
	margin: 22rpx 0;
	line-height: 1.8;
	border-radius: 10rpx;
}
.breakdown-row {
	display: flex;
	justify-content: space-between;
	gap: 20rpx;
	font-size: 22rpx;
	color: #8d9b7a;
	padding: 12rpx 0;
}
.field-note {
	display: block;
	font-size: 20rpx;
	color: #a8b099;
	line-height: 1.8;
	margin: 14rpx 0 25rpx;
}
.resource {
	margin-top: 25rpx;
}
.resource + .resource {
	border-top: 1rpx solid #e9eddf;
	padding-top: 24rpx;
}
.resource-name {
	font-size: 27rpx;
}
.resource-price {
	color: #76925e;
	font-size: 25rpx;
}
.resource-description {
	display: block;
	font-size: 24rpx;
	color: #8f9b80;
	line-height: 1.8;
	margin: 12rpx 0;
}
.resource-unit {
	color: #a3ad95;
	font-size: 21rpx;
}
.detail-footer {
	display: block;
	color: #9ca58e;
	font-size: 22rpx;
	line-height: 1.8;
	text-align: center;
	padding: 35rpx 10rpx;
}
.detail-bottom {
	position: fixed;
	z-index: 10;
	left: 0;
	right: 0;
	bottom: 0;
	padding: 18rpx 32rpx calc(18rpx + env(safe-area-inset-bottom));
	background: #faf9f3;
	border-top: 1rpx solid #e5e9d9;
}
.detail-bottom .button {
	max-width: 790rpx;
	margin: 0 auto;
}
</style>
