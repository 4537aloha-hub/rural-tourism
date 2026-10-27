<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
const { onLoad } = lifecycle;
import VillageCommunity from '../../components/VillageCommunity.vue';
import VillageEcoOverview from '../../components/VillageEcoOverview.vue';
import VillageQuickInfo from '../../components/VillageQuickInfo.vue';
import VillageResourceRail from '../../components/VillageResourceRail.vue';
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
import { tourismApi } from '../../api/tourism';
import { tagNames, formatScore } from '../../config/tourism';
import { useSessionStore } from '../../stores/session';
import { explore, openPreferences, openResource, openTrips } from '../../utils/navigation';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled, PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import {
	galleryEcologyTag,
	hasAverageCost,
	villageResourcePreviews,
	type VillageResourcePreview,
} from '../../utils/villageDetailPresentation';
import type { Recommendation, Preferences, Village } from '../../types/tourism';

const session = useSessionStore();
const comparison = useComparisonStore();
const village = ref<Village | null>(null);
const recommendation = ref<Recommendation | null>(null);
const recommendationPreferences = ref<Preferences | null>(null);
const recommendationSnapshot = ref<Village | null>(null);
const galleryImages = computed(() =>
	villageImageUrls(village.value?.cover, village.value?.gallery),
);
const galleryIndex = ref(0);
const failedImages = ref<Record<string, boolean>>({});
watch(galleryImages, () => {
	failedImages.value = {};
	galleryIndex.value = 0;
});
const galleryTags = computed(() => {
	if (!village.value) return [];
	const ecology = galleryEcologyTag(village.value);
	const interests = tagNames(village.value.tagIds).filter((tag) => tag !== '生态');
	return [...(ecology ? [ecology] : []), ...interests].slice(0, 3);
});
const resources = computed(() => (village.value ? villageResourcePreviews(village.value) : []));
const loading = ref(true);
const error = ref('');
const recommendationError = ref('');
const recommendationLoading = ref(false);
const showMore = ref(false);
const showAllResources = ref(false);
let detailPending = false;
let pendingId = 0;
let recommendationRun = 0;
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
const showAverageCost = computed(() => hasAverageCost(village.value?.averageCost));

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

async function favorite() {
	if (!village.value) return;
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
	showMore.value = true;
	showAllResources.value = true;
}
function toggleComparison() {
	if (village.value)
		uni.showToast({
			title: comparison.toggle(village.value, session.preferences),
			icon: 'none',
		});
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
	<view class="detail-page">
		<view class="detail-navbar">
			<button class="nav-action" aria-label="返回" @click="back">
				<view class="back-icon" aria-hidden="true" />
			</button>
			<text class="nav-title">{{ village?.name || '乡村详情' }}</text>
			<button
				class="nav-action"
				:disabled="!village || session.pendingFavorites.includes(village.id)"
				:aria-label="
					village && session.favoriteIds.includes(village.id) ? '取消收藏' : '收藏乡村'
				"
				@click="favorite"
			>
				<image
					:src="
						village && session.favoriteIds.includes(village.id)
							? '/static/recommend/heart-active.png'
							: '/static/recommend/heart.png'
					"
					mode="aspectFit"
				/>
			</button>
		</view>

		<view v-if="loading || error" class="detail-state">
			<DemoNotice />
			<FeedbackState
				:loading="loading"
				:error="error"
				skeleton="detail"
				loading-title="正在加载乡村详情"
				@action="load()"
			/>
			<button v-if="error" class="button secondary" @click="explore()">返回推荐页</button>
		</view>

		<template v-if="village && !loading && !error">
			<view class="gallery">
				<swiper
					v-if="galleryImages.length"
					class="gallery-swiper"
					:autoplay="false"
					@change="onGalleryChange"
				>
					<swiper-item v-for="image in galleryImages" :key="image" class="gallery-slide">
						<ContentImage
							v-if="!failedImages[image]"
							:src="image"
							:label="`${village.name}相册`"
							class="gallery-image"
							:lazy="false"
							@error="failedImages[image] = true"
						/>
						<view
							v-else
							class="image-fallback"
							role="img"
							:aria-label="`${village.name}图片加载失败`"
						>
							暂无可用图片
						</view>
						<text v-if="!failedImages[image]" class="gallery-note">{{
							imageLabel(village.provenance, village.sourceType)
						}}</text>
					</swiper-item>
				</swiper>
				<view
					v-else
					class="image-fallback"
					role="img"
					:aria-label="`${village.name}暂无乡村图片`"
				>
					暂无乡村图片
				</view>

				<view v-if="galleryTags.length" class="gallery-tags">
					<text v-for="tag in galleryTags" :key="tag" class="gallery-tag">{{ tag }}</text>
				</view>
				<text v-if="galleryImages.length" class="gallery-count">
					{{ galleryIndex + 1 }} / {{ galleryImages.length }}
				</text>
			</view>

			<view class="detail-main">
				<view class="village-heading">
					<view class="village-primary">
						<text class="village-name">{{ village.name }}</text>
						<view class="village-location">
							<image src="/static/discovery/pin.png" mode="aspectFit" />
							<text>{{ village.address || '地点信息待补充' }}</text>
						</view>
					</view>
					<view v-if="showAverageCost" class="village-cost">
						<text class="cost-value">{{ costText(village.averageCost) }}</text>
						<text class="cost-caption">
							/{{
								village.provenance?.kind === 'demo' || village.sourceType === 'demo'
									? '人均示例'
									: '人均参考'
							}}
						</text>
					</view>
				</view>
				<text class="village-subtitle">{{ village.subtitle || '乡村特色信息待补充' }}</text>
				<DemoNotice class="detail-demo-notice" />

				<VillageEcoOverview :village="village" />
				<VillageQuickInfo :village="village" />
				<VillageResourceRail
					:items="resources"
					@open="openResourcePreview"
					@view-all="openAllResources"
				/>

				<view class="more-section">
					<button class="more-toggle" @click="showMore = !showMore">
						<view class="more-copy">
							<text class="more-title">更多乡村信息</text>
							<text class="more-subtitle">介绍、资料来源、推荐解释与游客评价</text>
						</view>
						<text class="more-arrow">{{ showMore ? '⌃' : '›' }}</text>
					</button>

					<view v-if="showMore" class="more-content">
						<button
							class="button secondary comparison-action"
							@click="toggleComparison"
						>
							{{
								comparison.entries.some((entry) => entry.id === village?.id)
									? '已加入对比 · 取消'
									: '加入乡村对比 ＋'
							}}
						</button>
						<ComparisonTray />

						<view class="more-block">
							<text class="more-block-title">乡村介绍</text>
							<text class="introduction">{{
								village.introduction || '暂无详细介绍'
							}}</text>
						</view>

						<view class="more-block">
							<text class="more-block-title">资料来源</text>
							<DataProvenance
								:value="village.provenance"
								:source-type="village.sourceType"
							/>
						</view>

						<view v-if="village.resourceEvaluation" class="more-block">
							<view class="resource-score-heading">
								<text class="more-block-title">旅游资源评价</text>
								<text class="resource-total">{{
									formatScore(village.resourceEvaluation.totalScore)
								}}</text>
							</view>
							<ScoreBars :rows="resourceRows" />
							<text class="source-note">
								来源：{{ village.resourceEvaluation.source }} ·
								{{
									village.resourceEvaluation.sourceType === 'demo'
										? '演示'
										: '人工录入'
								}}；评价日期 {{ village.resourceEvaluation.recordDate }}
							</text>
						</view>

						<view class="more-block">
							<view class="resource-score-heading">
								<text class="more-block-title">当前偏好下的推荐解释</text>
								<text class="preference-link" @click="openPreferences"
									>调整偏好</text
								>
							</view>
							<FeedbackState
								compact
								:loading="recommendationLoading"
								:error="recommendationError"
								loading-title="正在生成推荐解释"
								action-text="重新生成推荐"
								@action="loadRecommendation()"
							/>
							<text v-if="recommendationError" class="more-note">
								乡村资料仍可浏览；重新生成不会重复登记浏览。
							</text>
							<RecommendationExplanation
								v-if="!recommendationLoading && !recommendationError"
								:village="recommendationSnapshot ?? village"
								:recommendation="recommendation"
								:preferences="recommendationPreferences"
							/>
						</view>

						<view class="more-block resource-list-block">
							<view class="resource-score-heading">
								<text class="more-block-title">更多景点、住宿与乡土风味</text>
								<button
									class="expand-resources"
									@click="showAllResources = !showAllResources"
								>
									{{ showAllResources ? '收起' : '展开' }}
								</button>
							</view>
							<template v-if="showAllResources">
								<view
									v-for="section in sections"
									:key="section.kind"
									class="resource-group"
								>
									<text class="resource-group-title">{{ section.label }}</text>
									<view
										v-for="(resource, index) in section.items"
										:key="resource.id ?? `${section.kind}-${index}`"
										class="resource-row"
										@click="
											openResource(
												section.kind,
												village.id,
												index,
												resource.id,
											)
										"
									>
										<view class="resource-row-copy">
											<text class="resource-name">{{ resource.name }}</text>
											<text class="resource-description">{{
												resource.description
											}}</text>
											<text class="resource-unit">
												{{ resource.unit }} ·
												{{
													resource.provenance?.kind === 'real'
														? '参考资料'
														: resource.provenance?.kind === 'demo'
															? '演示资料'
															: '来源未独立记录'
												}}
											</text>
										</view>
										<text class="resource-price">{{
											resource.price === 0 ? '免费' : `¥${resource.price}`
										}}</text>
										<text class="resource-arrow">›</text>
									</view>
								</view>
							</template>
							<text v-else class="more-note">展开后查看已登记资源及来源。</text>
						</view>

						<VillageCommunity :village-id="village.id" />
						<button class="button secondary trip-action" @click="openTrips">
							规划我的行程 →
						</button>
						<text class="detail-footer"> 出行前请确认实际价格、地点和开放情况。 </text>
					</view>
				</view>
			</view>

			<view class="detail-bottom">
				<button
					class="favorite-primary"
					:disabled="session.pendingFavorites.includes(village.id)"
					:loading="session.pendingFavorites.includes(village.id)"
					@click="favorite"
				>
					<image
						:src="
							session.favoriteIds.includes(village.id)
								? '/static/recommend/heart-active.png'
								: '/static/recommend/heart.png'
						"
						mode="aspectFit"
					/>
					{{
						session.favoriteIds.includes(village.id)
							? '已收藏 · 点击取消'
							: '收藏这个乡村'
					}}
				</button>
			</view>
		</template>
	</view>
</template>

<style scoped lang="scss">
@use '../../styles/tokens' as t;

.detail-page {
	width: 100vw;
	min-width: 0;
	min-height: 100vh;
	padding-bottom: calc(150rpx + env(safe-area-inset-bottom));
	box-sizing: border-box;
	overflow-x: hidden;
	background: t.$color-page;
	color: t.$color-text;
}
.detail-navbar {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	height: calc(88rpx + env(safe-area-inset-top));
	padding: env(safe-area-inset-top) 20rpx 0;
	box-sizing: border-box;
	background: t.$color-page;
}
.nav-action {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 72rpx;
	height: 72rpx;
	margin: 0;
	padding: 12rpx;
	border: 0;
	background: transparent;
}
.nav-action::after {
	border: 0;
}
.back-icon {
	width: 22rpx;
	height: 22rpx;
	border-top: 4rpx solid t.$color-text;
	border-left: 4rpx solid t.$color-text;
	transform: translateX(5rpx) rotate(-45deg);
}
.nav-title {
	position: absolute;
	left: 50%;
	max-width: calc(100% - 168rpx);
	overflow: hidden;
	color: t.$color-text;
	font-size: 32rpx;
	font-weight: 600;
	transform: translateX(-50%);
	text-overflow: ellipsis;
	white-space: nowrap;
}
.detail-state {
	padding: 24rpx 32rpx 56rpx;
}
.detail-state .button {
	margin-top: 24rpx;
}
.gallery {
	position: relative;
	width: 100%;
	height: 450rpx;
	overflow: hidden;
	border-radius: 0 0 30rpx 30rpx;
	background: t.$color-placeholder;
}
.gallery-swiper,
.gallery-slide,
.gallery-image,
.image-fallback {
	width: 100%;
	height: 100%;
}
.gallery-slide {
	position: relative;
}
.image-fallback {
	display: flex;
	align-items: center;
	justify-content: center;
	background: t.$color-placeholder;
	color: t.$color-text-secondary;
	font-size: 25rpx;
}
.gallery-note {
	position: absolute;
	left: 24rpx;
	top: 22rpx;
	padding: 6rpx 12rpx;
	border-radius: 8rpx;
	background: rgba(27, 49, 36, 0.56);
	color: #fff;
	font-size: 19rpx;
}
.gallery-tags {
	position: absolute;
	left: 28rpx;
	bottom: 24rpx;
	display: flex;
	max-width: 72%;
	gap: 10rpx;
}
.gallery-tag {
	max-width: 170rpx;
	padding: 8rpx 18rpx;
	border-radius: 28rpx;
	background: rgba(255, 254, 249, 0.94);
	color: t.$color-primary;
	font-size: 22rpx;
	font-weight: 600;
	text-overflow: ellipsis;
	white-space: nowrap;
	overflow: hidden;
}
.gallery-count {
	position: absolute;
	right: 26rpx;
	bottom: 24rpx;
	min-width: 74rpx;
	padding: 9rpx 18rpx;
	border-radius: 30rpx;
	background: rgba(27, 49, 36, 0.72);
	color: #fff;
	font-size: 22rpx;
	text-align: center;
	font-variant-numeric: tabular-nums;
}
.detail-main {
	display: flex;
	flex-direction: column;
	align-items: stretch;
	width: 100%;
	min-width: 0;
	gap: 24rpx;
	padding: 28rpx 28rpx 10rpx;
	box-sizing: border-box;
}
.village-heading,
.village-location,
.resource-score-heading {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
}
.village-primary {
	flex: 1;
	min-width: 0;
}
.village-name {
	display: block;
	color: t.$color-primary;
	font-size: 48rpx;
	font-weight: 650;
	line-height: 1.25;
	word-break: break-all;
}
.village-location {
	justify-content: flex-start;
	align-items: center;
	gap: 10rpx;
	margin-top: 10rpx;
	color: t.$color-text-secondary;
	font-size: 24rpx;
}
.village-location image {
	width: 30rpx;
	height: 30rpx;
	flex-shrink: 0;
}
.village-cost {
	display: flex;
	flex-shrink: 0;
	flex-direction: column;
	align-items: flex-end;
	padding: 8rpx 0 0 14rpx;
}
.cost-value {
	color: t.$color-primary;
	font-size: 35rpx;
	font-weight: 650;
	font-variant-numeric: tabular-nums;
}
.cost-caption {
	margin-top: 4rpx;
	color: t.$color-text-muted;
	font-size: 21rpx;
}
.village-subtitle {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
	color: t.$color-text-secondary;
	font-size: 27rpx;
	line-height: 1.55;
}
.detail-demo-notice {
	margin-top: -10rpx;
	padding: 0;
}
.more-section {
	border: 1rpx solid t.$color-border;
	border-radius: t.$radius-card;
	background: t.$color-surface;
}
.more-toggle {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	min-height: 100rpx;
	margin: 0;
	padding: 20rpx 26rpx;
	border: 0;
	background: transparent;
	text-align: left;
}
.more-toggle::after {
	border: 0;
}
.more-copy {
	display: flex;
	min-width: 0;
	flex-direction: column;
	gap: 5rpx;
}
.more-title {
	color: t.$color-text;
	font-size: 29rpx;
	font-weight: 600;
}
.more-subtitle {
	color: t.$color-text-muted;
	font-size: 21rpx;
}
.more-arrow {
	margin-left: 18rpx;
	color: t.$color-text-secondary;
	font-size: 36rpx;
}
.more-content {
	padding: 0 24rpx 24rpx;
	border-top: 1rpx solid t.$color-border;
}
.comparison-action {
	margin: 18rpx 0;
}
.more-block {
	padding: 24rpx 0;
	border-bottom: 1rpx solid t.$color-border;
}
.more-block:last-of-type {
	border-bottom: 0;
}
.more-block-title {
	color: t.$color-text;
	font-size: 27rpx;
	font-weight: 600;
}
.introduction {
	display: block;
	margin-top: 12rpx;
	color: t.$color-text-secondary;
	font-size: 24rpx;
	line-height: 1.8;
	white-space: pre-wrap;
}
.resource-score-heading {
	align-items: center;
}
.resource-total {
	color: t.$color-primary;
	font-size: 30rpx;
	font-weight: 600;
}
.source-note,
.more-note {
	display: block;
	margin-top: 12rpx;
	color: t.$color-text-secondary;
	font-size: 21rpx;
	line-height: 1.6;
}
.preference-link {
	color: t.$color-primary;
	font-size: 22rpx;
}
.expand-resources {
	margin: 0;
	padding: 4rpx 0 4rpx 16rpx;
	border: 0;
	background: transparent;
	color: t.$color-primary;
	font-size: 22rpx;
}
.expand-resources::after {
	border: 0;
}
.resource-group {
	margin-top: 18rpx;
}
.resource-group-title {
	display: block;
	margin-bottom: 4rpx;
	color: t.$color-text-secondary;
	font-size: 22rpx;
}
.resource-row {
	display: flex;
	align-items: center;
	gap: 14rpx;
	padding: 18rpx 0;
	border-bottom: 1rpx solid t.$color-border;
}
.resource-row-copy {
	flex: 1;
	min-width: 0;
}
.resource-name,
.resource-description,
.resource-unit {
	display: block;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.resource-name {
	color: t.$color-text;
	font-size: 24rpx;
	font-weight: 600;
}
.resource-description {
	margin-top: 5rpx;
	color: t.$color-text-secondary;
	font-size: 21rpx;
}
.resource-unit {
	margin-top: 5rpx;
	color: t.$color-text-muted;
	font-size: 19rpx;
}
.resource-price {
	flex-shrink: 0;
	color: t.$color-primary;
	font-size: 22rpx;
}
.resource-arrow {
	color: t.$color-text-muted;
	font-size: 34rpx;
}
.trip-action {
	width: 100%;
	margin-top: 24rpx;
}
.detail-footer {
	display: block;
	padding: 22rpx 8rpx 4rpx;
	color: t.$color-text-muted;
	font-size: 21rpx;
	line-height: 1.6;
	text-align: center;
}
.detail-bottom {
	position: fixed;
	z-index: 20;
	left: 0;
	right: 0;
	bottom: 0;
	width: 100%;
	padding: 16rpx 28rpx calc(16rpx + env(safe-area-inset-bottom));
	border-top: 1rpx solid t.$color-border;
	background: rgba(247, 247, 239, 0.97);
}
.favorite-primary {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 16rpx;
	width: 100%;
	max-width: 790rpx;
	min-height: 92rpx;
	margin: 0 auto;
	border: 0;
	border-radius: 18rpx;
	background: t.$color-primary;
	color: #fff;
	font-size: 30rpx;
	font-weight: 600;
}
.favorite-primary::after {
	border: 0;
}
.favorite-primary image {
	width: 38rpx;
	height: 38rpx;
	filter: brightness(0) invert(1);
}
</style>
