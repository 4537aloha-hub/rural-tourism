<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { tagNames } from '../config/tourism';
import { useSessionStore } from '../stores/session';
import { openVillage } from '../utils/navigation';
import type { Preferences, Recommendation, Village } from '../types/tourism';
import RecommendationExplanation from './RecommendationExplanation.vue';
import ContentImage from './ContentImage.vue';
import EcoBadge from './EcoBadge.vue';
import { costText, isDemoVillage, villageFallbackCover, villageLocationText } from '../utils/villageData';
import { useComparisonStore } from '../stores/comparison';
import { hasAverageCost } from '../utils/villageDetailPresentation';
import DiscoveryVillageCard from './DiscoveryVillageCard.vue';
import RecommendVillageCard from './RecommendVillageCard.vue';
import RuiVillageCard from './design-system/RuiVillageCard.vue';
import { discoveryCardData } from '../utils/discoveryPresentation';
const props = defineProps<{
	village: Village;
	recommendation?: Recommendation;
	recommendationPreferences?: Preferences | null;
	compact?: boolean;
	// 仅发现/推荐页显式启用；其他页面维持原有结构。
	presentation?: 'discover' | 'recommend' | 'reference-discover' | 'reference-recommend' | 'home';
}>();
const emit = defineEmits<{
	explain: [payload: { village: Village; recommendation?: Recommendation }];
}>();
const session = useSessionStore();
const comparison = useComparisonStore();
function toggleComparison() {
	uni.showToast({
		title: comparison.toggle(
			props.village,
			props.recommendationPreferences ?? session.preferences,
		),
		icon: 'none',
	});
}
const imageFailed = ref(false);
const location = computed(() => villageLocationText(props.village));
const tags = computed(() => tagNames(props.village.tagIds).slice(0, 3));
const hasCost = computed(() => hasAverageCost(props.village.averageCost));
const homeCardData = computed(() => discoveryCardData(props.village, props.recommendation));
const fallbackCover = computed(() => villageFallbackCover(props.village));
watch(
	() => props.village.cover,
	() => {
		imageFailed.value = false;
	},
);
async function favorite() {
	try {
		const saved = await session.toggleFavorite(props.village.id);
		uni.showToast({
			title: saved
				? session.favoriteIds.includes(props.village.id)
					? '已加入收藏'
					: '已取消收藏'
				: '已应用，暂未保存到本机',
			icon: 'none',
		});
	} catch (error) {
		uni.showToast({
			title: error instanceof Error ? error.message : '收藏保存失败',
			icon: 'none',
		});
	}
}
</script>
<template>
	<RuiVillageCard
		v-if="presentation === 'home'"
		:village="homeCardData"
		:saved="session.favoriteIds.includes(village.id)"
		:favorite-busy="session.pendingFavorites.includes(village.id)"
		:placeholder-src="fallbackCover"
		@favorite="favorite"
		@open="openVillage(village.id)"
	/>
	<DiscoveryVillageCard
		v-else-if="presentation === 'reference-discover'"
		:village="village"
		:recommendation="recommendation"
		:saved="session.favoriteIds.includes(village.id)"
		:busy="session.pendingFavorites.includes(village.id)"
		@favorite="favorite"
		@open="openVillage(village.id)"
	/>
	<RecommendVillageCard
		v-else-if="presentation === 'reference-recommend'"
		:village="village"
		:recommendation="recommendation"
		:preferences="recommendationPreferences"
		:saved="session.favoriteIds.includes(village.id)"
		:busy="session.pendingFavorites.includes(village.id)"
		:compared="comparison.entries.some((entry) => entry.id === village.id)"
		@favorite="favorite"
		@open="openVillage(village.id)"
		@compare="toggleComparison"
		@explain="emit('explain', { village, recommendation })"
	/>
	<view v-else class="village-card" :class="{ compact, 'travel-card': presentation }">
		<view class="card-photo" :class="{ 'no-image': !village.cover || imageFailed }" @click="openVillage(village.id)">
			<ContentImage
				:src="village.cover"
				:label="`${village.name}封面`"
				:show-placeholder-text="false"
				:placeholder-src="fallbackCover"
				class="cover-image"
				@error="imageFailed = true"
			/>
		</view>
		<view v-if="!presentation" class="card-body">
			<view class="row-between"
				><text class="card-title" @click="openVillage(village.id)">{{ village.name }}</text
				><button
					class="favorite-button"
					:disabled="session.pendingFavorites.includes(village.id)"
					:aria-label="`${session.favoriteIds.includes(village.id) ? '取消收藏' : '收藏'}${village.name}`"
					@click="favorite"
				>
					{{ session.favoriteIds.includes(village.id) ? '♥' : '♡' }}
				</button></view
			>
			<view class="card-eco"><EcoBadge :village="village" :recommendation="recommendation" /></view>
			<text v-if="village.subtitle?.trim()" class="card-subtitle" @click="openVillage(village.id)">{{
				village.subtitle.trim()
			}}</text>
			<view v-if="tags.length" class="tag-row"
				><text v-for="tag in tags" :key="tag" class="tag">{{
					tag
				}}</text></view
			>
			<view class="card-footer" @click="openVillage(village.id)"
				><text v-if="hasCost" class="cost"
					>{{ costText(village.averageCost)
					}}<text class="cost-label">
						/
						{{
							isDemoVillage(village)
								? '人均示例'
								: '人均参考'
						}}</text
					></text
				><text class="card-link">查看详情 ↗</text></view
			>
			<RecommendationExplanation
				v-if="recommendation"
				:village="village"
				:recommendation="recommendation"
				:preferences="recommendationPreferences"
			/>
			<button
				class="compare-choice"
				:aria-pressed="comparison.entries.some((entry) => entry.id === village.id)"
				@click.stop="toggleComparison"
			>
				{{
					comparison.entries.some((entry) => entry.id === village.id)
						? '已加入对比 · 取消'
						: '加入对比 ＋'
				}}
			</button>
		</view>
		<view v-else class="travel-body">
			<view class="row-between">
				<text class="card-title" @click="openVillage(village.id)">{{ village.name }}</text>
				<button
					class="favorite-button"
					:disabled="session.pendingFavorites.includes(village.id)"
					:aria-label="`${session.favoriteIds.includes(village.id) ? '取消收藏' : '收藏'}${village.name}`"
					@click="favorite"
				>
					{{ session.favoriteIds.includes(village.id) ? '♥' : '♡' }}
				</button>
			</view>
			<text v-if="location" class="travel-address">{{ location }}</text>
			<text v-if="village.subtitle?.trim()" class="travel-brief">{{ village.subtitle.trim() }}</text>
			<view class="travel-ecology"
				><EcoBadge :village="village" :recommendation="recommendation"
			/></view>
			<RecommendationExplanation
				v-if="presentation === 'recommend' && recommendation"
				:village="village"
				:recommendation="recommendation"
				:preferences="recommendationPreferences"
				concise
			/>
			<text v-if="presentation === 'recommend' && hasCost" class="travel-price"
				>{{ costText(village.averageCost)
				}}<text class="travel-price-unit">
					/
					{{
						isDemoVillage(village)
							? '人均示例'
							: '人均参考'
					}}</text
				></text
			>
			<view class="travel-actions">
				<button class="travel-action" @click="openVillage(village.id)">
					查看详情 <text>›</text>
				</button>
				<button
					class="travel-action"
					:aria-label="`查看${village.name}生态评价`"
					@click="openVillage(village.id)"
				>
					生态评价 <text>›</text>
				</button>
				<button
					class="travel-action compare-action"
					:aria-pressed="comparison.entries.some((entry) => entry.id === village.id)"
					@click.stop="toggleComparison"
				>
					{{
						comparison.entries.some((entry) => entry.id === village.id)
							? '已选对比'
							: '加入对比'
					}}
				</button>
			</view>
		</view>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.compare-choice {
	margin: t.$space-1 0 0;
	padding: t.$space-half t.$space-1;
	min-height: t.$control-height;
	display: flex;
	align-items: center;
	justify-content: center;
	border: t.$border;
	border-radius: t.$radius-control;
	background: t.$color-surface;
	color: t.$color-primary;
	font-size: t.$font-caption;
	line-height: t.$line-body;
	white-space: normal;
}
.compare-choice[aria-pressed='true'] {
	background: t.$color-surface-soft;
	border-color: t.$color-sage;
}
.village-card {
	background: t.$color-surface-white;
	border: t.$border;
	border-radius: t.$radius-card;
	overflow: hidden;
	margin-bottom: t.$space-2;
}
.card-photo {
	position: relative;
	height: 330rpx; // 11R-A 保留已有比例，后续阶段逐页确认。
	background: t.$color-placeholder;
}
.card-photo.no-image,
.travel-card .card-photo.no-image {
	height: 176rpx;
}
.cover-image {
	width: 100%;
	height: 100%;
}
.card-eco {
	margin-top: t.$space-half;
}
.card-body {
	padding: 24rpx;
}
.card-title {
	min-width: 0;
	flex: 1;
	font-size: t.$font-card;
	line-height: t.$line-heading;
	font-weight: t.$weight-semibold;
	overflow-wrap: anywhere;
}
.favorite-button {
	flex-shrink: 0;
	width: t.$control-height;
	height: t.$control-height;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 44rpx;
	color: t.$color-primary;
	background: none;
	line-height: 1;
	padding: 0;
	margin: 0;
}
.card-subtitle {
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: t.$line-body;
	display: block;
	margin: t.$space-half 0 t.$space-1;
	overflow-wrap: anywhere;
}
.card-footer {
	display: flex;
	flex-wrap: wrap;
	gap: t.$space-half;
	justify-content: space-between;
	align-items: center;
	padding-top: t.$space-1;
}
.cost {
	font-size: t.$font-card;
	color: t.$color-primary;
	font-weight: t.$weight-semibold;
	font-variant-numeric: tabular-nums;
}
.cost-label {
	font-size: t.$font-micro;
	font-weight: 400;
	color: t.$color-text-muted;
}
.card-link {
	font-size: t.$font-caption;
	color: t.$color-primary;
}
.compact .card-photo {
	height: 270rpx;
}
.travel-card .card-photo {
	height: 340rpx;
}
.travel-body {
	padding: 8rpx 24rpx 0;
}
.travel-address {
	display: block;
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
	margin-top: -8rpx;
	overflow-wrap: anywhere;
}
.travel-brief {
	display: block;
	font-size: t.$font-small;
	line-height: 1.6;
	margin-top: 12rpx;
	color: t.$color-text-secondary;
	overflow-wrap: anywhere;
}
.travel-ecology {
	margin-top: 16rpx;
}
.travel-price {
	display: block;
	margin-top: 16rpx;
	color: t.$color-primary;
	font-size: t.$font-body;
	font-weight: 600;
}
.travel-price-unit {
	font-size: t.$font-caption;
	font-weight: 400;
	color: t.$color-text-muted;
}
.travel-actions {
	display: flex;
	flex-wrap: wrap;
	column-gap: 24rpx;
	border-top: t.$border;
	margin-top: 16rpx;
}
.travel-action {
	display: flex;
	align-items: center;
	gap: 8rpx;
	min-height: t.$control-height;
	margin: 0;
	padding: 12rpx 0;
	background: transparent;
	color: t.$color-primary;
	font-size: t.$font-caption;
	line-height: 1.5;
	border-radius: 0;
}
.travel-action::after {
	border: 0;
}
.travel-action text {
	font-size: 32rpx;
}
.compare-action {
	margin-left: auto;
	color: t.$color-text-secondary;
}
.compare-action[aria-pressed='true'] {
	color: t.$color-primary;
	font-weight: 600;
}
</style>
