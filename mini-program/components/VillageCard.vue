<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { tagNames } from '../config/tourism';
import { useSessionStore } from '../stores/session';
import { openVillage } from '../utils/navigation';
import type { Preferences, Recommendation, Village } from '../types/tourism';
import RecommendationExplanation from './RecommendationExplanation.vue';
import ContentImage from './ContentImage.vue';
import { ecologyExplanation } from '../utils/recommendationExplanation';
import { imageLabel } from '../utils/provenance';
import { costText } from '../utils/villageData';
import { useComparisonStore } from '../stores/comparison';
const props = defineProps<{
	village: Village;
	recommendation?: Recommendation;
	recommendationPreferences?: Preferences | null;
	compact?: boolean;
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
const ecology = computed(() => ecologyExplanation(props.village, props.recommendation));
const imageFailed = ref(false);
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
	<view class="village-card" :class="{ compact }">
		<view class="card-photo" @click="openVillage(village.id)">
			<ContentImage
				v-if="village.cover && !imageFailed"
				:src="village.cover"
				:label="`${village.name}封面`"
				class="cover-image"
				@error="imageFailed = true"
			/>
			<view
				v-else
				class="image-fallback"
				role="img"
				:aria-label="`${village.name}暂无可用封面`"
				>{{ imageFailed ? '图片加载失败' : '暂无乡村图片' }}</view
			>
			<view v-if="village.cover && !imageFailed" class="photo-label">{{
				imageLabel(village.provenance, village.sourceType)
			}}</view>
			<view class="eco-pill">{{ ecology.label }}</view>
		</view>
		<view class="card-body">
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
			<text class="card-subtitle" @click="openVillage(village.id)">{{
				village.subtitle
			}}</text>
			<view class="tag-row"
				><text v-for="tag in tagNames(village.tagIds).slice(0, 3)" :key="tag" class="tag">{{
					tag
				}}</text></view
			>
			<view class="card-footer" @click="openVillage(village.id)"
				><text class="cost"
					>{{ costText(village.averageCost)
					}}<text v-if="village.averageCost !== null" class="cost-label">
						/
						{{
							village.provenance?.kind === 'demo' || village.sourceType === 'demo'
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
	</view>
</template>
<style scoped lang="scss">
.compare-choice {
	margin: 18rpx 0 0;
	padding: 12rpx;
	background: #eef2e6;
	color: #3f6746;
	font-size: 24rpx;
	line-height: 1.8;
}
.village-card {
	background: #fffefa;
	border: 1rpx solid #e8eadd;
	border-radius: 22rpx;
	overflow: hidden;
	margin-bottom: 28rpx;
}
.card-photo {
	position: relative;
	height: 330rpx;
	background: #dce7d7;
}
.cover-image,
.image-fallback {
	width: 100%;
	height: 100%;
}
.image-fallback {
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 24rpx;
	color: #607958;
}
.photo-label {
	position: absolute;
	left: 20rpx;
	bottom: 18rpx;
	font-size: 18rpx;
	color: white;
	opacity: 0.9;
}
.eco-pill {
	position: absolute;
	top: 20rpx;
	left: 20rpx;
	background: rgba(255, 254, 247, 0.93);
	padding: 9rpx 17rpx;
	border-radius: 24rpx;
	color: #3d664b;
	font-size: 22rpx;
	font-weight: 600;
}
.card-body {
	padding: 24rpx 28rpx;
}
.card-title {
	font-size: 36rpx;
	font-weight: 650;
}
.favorite-button {
	font-size: 46rpx;
	color: #63825f;
	background: none;
	line-height: 52rpx;
	padding: 0 8rpx;
	margin: 0;
}
.card-subtitle {
	color: #818775;
	font-size: 24rpx;
	display: block;
	margin: 5rpx 0 18rpx;
}
.card-footer {
	display: flex;
	justify-content: space-between;
	align-items: center;
	padding-top: 22rpx;
}
.cost {
	font-size: 30rpx;
	color: #43583b;
	font-weight: 650;
}
.cost-label {
	font-size: 20rpx;
	font-weight: 400;
	color: #969a88;
}
.card-link {
	font-size: 22rpx;
	color: #6e7c62;
}
.recommendation-info {
	margin-top: 22rpx;
	padding-top: 18rpx;
	border-top: 1rpx solid #e9eddf;
	font-size: 22rpx;
	color: #6b7a60;
}
.recommendation-score {
	font-size: 34rpx;
	font-weight: 600;
	color: #365f43;
}
.recommendation-reason {
	display: block;
	line-height: 1.7;
	padding-top: 8rpx;
}
.compact .card-photo {
	height: 270rpx;
}
</style>
