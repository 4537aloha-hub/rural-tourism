<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageCard from '../../components/VillageCard.vue';
import ContentImage from '../../components/ContentImage.vue';
import { tourismApi } from '../../api/tourism';
import EcoHighlightCard from '../../components/EcoHighlightCard.vue';
import TravelGlyph from '../../components/TravelGlyph.vue';
import { useSessionStore } from '../../stores/session';
import { explore, openPreferences, openVillageList } from '../../utils/navigation';
import type { Recommendation, Village } from '../../types/tourism';
import { ecologyExplanation } from '../../utils/recommendationExplanation';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
const session = useSessionStore();
const villages = ref<Village[]>([]),
	recommendations = ref<Recommendation[]>([]);
const loading = ref(true),
	error = ref(''),
	keyword = ref('');
let running = false;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		running = false;
		loading.value = false;
	},
);
watch(
	() => session.authRevision,
	() => {
		recommendations.value = [];
		villages.value = [];
		running = false;
		loading.value = false;
		if (scope.active) void load();
	},
	{ flush: 'sync' },
);
const categories = [
	{ id: 1, label: '生态自然', icon: 'leaf' },
	{ id: 3, label: '乡村民宿', icon: 'home' },
	{ id: 5, label: '亲子体验', icon: 'family' },
	{ id: 7, label: '田园采摘', icon: 'basket' },
] as const;
const heroReady = ref(false);
const featured = computed(() =>
	recommendations.value.slice(0, 2).flatMap((recommendation) => {
		const village = villages.value.find((item) => item.id === recommendation.villageId);
		return village ? [{ village, recommendation }] : [];
	}),
);
const ecoFriendly = computed(() =>
	villages.value
		.filter((village) => {
			const score = ecologyExplanation(village).score;
			return score !== null && score >= 90;
		})
		.slice(0, 2),
);
async function load() {
	if (running || !scope.active) return;
	running = true;
	const ticket = scope.begin();
	loading.value = true;
	error.value = '';
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		const [list, result] = await Promise.all([
			tourismApi.villagesPage(1, 6),
			tourismApi.recommendPreview(session.preferences, 'recommended', 2),
		]);
		if (!ticket.current()) return;
		villages.value = [
			...new Map(
				[...list.items, ...(result.villages ?? [])].map((village) => [village.id, village]),
			).values(),
		];
		recommendations.value = result.items;
	} catch (cause) {
		if (ticket.current() && !isRequestCancelled(cause))
			error.value = cause instanceof Error ? cause.message : '加载失败，请重试';
	} finally {
		if (ticket.current()) {
			loading.value = false;
			running = false;
		}
		ticket.finish();
	}
}
function retryLoad() {
	if (!loading.value) return load();
}
onShow(load);
</script>
<template>
	<view class="page discovery-page">
		<view class="brand-header">
			<text class="brand-name">乡野游</text>
			<text class="brand-line">把周末，还给自然</text>
		</view>
		<view class="search discovery-search">
			<TravelGlyph name="search" />
			<input
				v-model="keyword"
				placeholder="搜索乡村、景点或特色体验"
				maxlength="100"
				confirm-type="search"
				@confirm="openVillageList(keyword.trim())"
			/>
			<button class="search-action" @click="openVillageList(keyword.trim())">搜索</button>
		</view>
		<view class="hero">
			<ContentImage
				class="hero-image"
				src="/static/images/tea-village.jpg"
				:lazy="false"
				label="乡村风景演示图，AI 生成，非实地照片"
				@load="heroReady = true"
				@error="heroReady = false"
			/>
			<template v-if="heroReady">
				<view class="hero-tint" />
				<view class="hero-copy">
					<text class="hero-title">走进山野之间</text>
					<button class="hero-button" @click="openPreferences">
						按偏好找乡村 <text>›</text>
					</button>
				</view>
				<text class="hero-note">演示图片 · AI 示意</text>
			</template>
		</view>
		<view class="categories">
			<button
				v-for="tag in categories"
				:key="tag.id"
				class="category"
				@click="explore('', tag.id)"
			>
				<view
					class="category-icon"
					:class="['family', 'basket'].includes(tag.icon) ? 'warm' : ''"
					><TravelGlyph :name="tag.icon"
				/></view>
				<text>{{ tag.label }}</text>
			</button>
		</view>
		<view class="discovery-source"><DemoNotice /></view>
		<FeedbackState
			loading-title="正在寻找乡野好去处"
			empty-title="暂无乡村资料"
			empty-text="资料暂未提供，可稍后重新加载。"
			:loading="loading"
			:error="error"
			:empty="!loading && !error && !villages.length"
			@action="retryLoad"
		/>
		<template v-if="!loading && !error && villages.length">
			<view class="discovery-heading">
				<view class="heading-title"
					><view class="heading-leaf"><TravelGlyph name="leaf" /></view
					><text class="section-title">生态好去处</text></view
				>
				<button class="heading-link" @click="openVillageList()">
					看更多 <text>›</text>
				</button>
			</view>
			<text class="section-note">本次已加载评价 · 综合评分 90 分及以上</text>
			<view v-if="ecoFriendly.length" class="eco-grid">
				<EcoHighlightCard
					v-for="village in ecoFriendly"
					:key="village.id"
					:village="village"
				/>
			</view>
			<FeedbackState
				v-else
				empty
				compact
				empty-title="暂无可展示的生态好去处"
				empty-text="数据不足的记录不参与筛选，其他乡村资料仍可浏览。"
				:show-action="false"
			/>
			<view class="discovery-heading">
				<text class="section-title">为你精选</text>
				<button class="heading-link" @click="explore()">全部推荐 <text>›</text></button>
			</view>
			<VillageCard
				v-for="item in featured"
				:key="item.village.id"
				:village="item.village"
				:recommendation="item.recommendation"
				presentation="discover"
			/>
			<view v-if="!featured.length" class="no-match">
				<text>当前偏好下暂无匹配乡村</text>
				<button class="heading-link" @click="openPreferences">
					调整旅行偏好 <text>›</text>
				</button>
			</view>
			<button class="browse-all" @click="openVillageList()">
				浏览全部乡村 <text>›</text>
			</button>
		</template>
	</view>
</template>
<style scoped lang="scss">
@use '../../styles/tokens' as t;
.discovery-page {
	padding-top: 24rpx;
}
.brand-header {
	display: flex;
	align-items: baseline;
	flex-wrap: wrap;
	gap: 8rpx 24rpx;
}
.brand-name {
	font-size: 48rpx;
	line-height: 1.4;
	font-weight: 600;
	color: t.$color-primary;
}
.brand-line {
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
}
.discovery-search {
	margin: 24rpx 0;
	padding-left: 16rpx;
	gap: 12rpx;
}
.discovery-search .travel-glyph {
	color: t.$color-text-muted;
}
.hero {
	position: relative;
	height: 360rpx;
	border-radius: t.$radius-hero;
	overflow: hidden;
	background: t.$color-placeholder;
}
.hero-image,
.hero-tint {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}
.hero-tint {
	background: rgba(18, 42, 29, 0.18);
}
.hero-copy {
	position: absolute;
	left: 32rpx;
	bottom: 32rpx;
	right: 32rpx;
}
.hero-title {
	display: block;
	color: white;
	font-size: 40rpx;
	font-weight: 600;
	line-height: 1.4;
	text-shadow: 0 2rpx 8rpx rgba(0, 0, 0, 0.28);
}
.hero-button {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 24rpx;
	background: t.$color-surface;
	color: t.$color-primary;
	margin: 16rpx 0 0;
	padding: 12rpx 24rpx;
	min-height: 80rpx;
	line-height: 1.5;
	font-size: t.$font-caption;
	border-radius: t.$radius-control;
}
.hero-button text {
	font-size: 32rpx;
}
.hero-note {
	position: absolute;
	top: 16rpx;
	right: 16rpx;
	color: white;
	background: rgba(38, 59, 48, 0.65);
	padding: 4rpx 8rpx;
	border-radius: 4rpx;
	font-size: 22rpx;
}
.categories {
	display: flex;
	gap: 8rpx;
	margin: 32rpx 0 16rpx;
}
.category {
	flex: 1;
	min-width: 0;
	background: transparent;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12rpx;
	margin: 0;
	padding: 0 0 8rpx;
	font-size: t.$font-caption;
	color: t.$color-text;
	line-height: 1.5;
	border-radius: 0;
}
.category-icon {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 96rpx;
	height: 96rpx;
	border-radius: 32rpx;
	background: #e8eedf;
	color: t.$color-primary;
}
.category-icon.warm {
	background: t.$color-warning-bg;
	color: t.$color-gold;
}
.discovery-source {
	margin-bottom: 8rpx;
}
.discovery-source :deep(.demo-notice) {
	padding-bottom: 0;
}
.discovery-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin: 40rpx 0 16rpx;
}
.heading-title {
	display: flex;
	align-items: center;
	gap: 8rpx;
}
.heading-leaf {
	width: 36rpx;
	height: 40rpx;
	color: t.$color-primary;
	overflow: hidden;
}
.heading-leaf :deep(.travel-glyph) {
	transform: scale(0.75);
	transform-origin: left center;
}
.section-title {
	font-size: 36rpx;
}
.heading-link {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	flex-shrink: 0;
	min-height: 80rpx;
	padding: 8rpx 0;
	margin: -16rpx 0;
	background: transparent;
	color: t.$color-primary;
	font-size: t.$font-caption;
	line-height: 1.5;
	border-radius: 0;
}
.heading-link::after,
.browse-all::after {
	border: 0;
}
.heading-link text {
	font-size: 32rpx;
}
.section-note {
	display: block;
	margin: -4rpx 0 20rpx;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: 1.6;
}
.eco-grid {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	gap: 16rpx;
	align-items: stretch;
}
.no-match {
	border-top: t.$border;
	padding: 24rpx 0;
	color: t.$color-text-secondary;
	font-size: t.$font-small;
}
.no-match .heading-link {
	display: flex;
	margin: 8rpx 0 0;
}
.browse-all {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 32rpx;
	width: 100%;
	min-height: 88rpx;
	background: transparent;
	color: t.$color-primary;
	border: t.$border;
	border-radius: t.$radius-control;
	font-size: t.$font-small;
	line-height: 1.5;
	padding: 16rpx;
	margin: 0;
}
</style>
