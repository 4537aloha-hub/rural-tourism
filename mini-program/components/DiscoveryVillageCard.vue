<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Recommendation, Village } from '../types/tourism';
import { ecologyExplanation } from '../utils/recommendationExplanation';
import { displayScore } from '../utils/scoreDisplay';
import { costText, isDemoVillage, villageFallbackCover, villageLocationText } from '../utils/villageData';
import { tagNames } from '../config/tourism';
import { hasAverageCost } from '../utils/villageDetailPresentation';
import ContentImage from './ContentImage.vue';

const props = defineProps<{
	village: Village;
	recommendation?: Recommendation;
	saved: boolean;
	busy: boolean;
}>();
defineEmits<{ favorite: []; open: [] }>();
const imageFailed = ref(false);
watch(
	() => props.village.cover,
	() => {
		imageFailed.value = false;
	},
);
const ecology = computed(() => ecologyExplanation(props.village, props.recommendation));
const demo = computed(
	() => props.village.environment?.sourceType === 'demo' && !ecology.value.blockedDemo,
);
const location = computed(() => villageLocationText(props.village));
const ecologyLabel = computed(() =>
	ecology.value.score === null
		? ecology.value.blockedDemo
			? '暂无生态评价 · 演示已隔离'
			: demo.value
				? '暂无生态评价 · 演示资料'
				: '暂无生态评价'
		: ecology.value.blockedDemo
			? '演示已隔离'
			: demo.value
				? '演示生态评分'
				: ecology.value.score >= 90
					? '生态优选'
					: '生态',
);
const tags = computed(() => tagNames(props.village.tagIds).slice(0, 3));
const costKnown = computed(() => hasAverageCost(props.village.averageCost));
const fallbackCover = computed(() => villageFallbackCover(props.village));
</script>
<template>
	<view class="discovery-village-card">
		<view
			class="discovery-photo"
			:class="{ 'no-image': !village.cover || imageFailed }"
			@click="$emit('open')"
		>
			<ContentImage
				:src="village.cover"
				:label="`${village.name}封面${village.cover ? '' : '，暂无图片'}`"
				:show-placeholder-text="!village.cover || imageFailed"
				:placeholder-src="fallbackCover"
				@error="imageFailed = true"
			/>
			<button
				class="discovery-favorite"
				:disabled="busy"
				:aria-label="`${saved ? '取消收藏' : '收藏'}${village.name}`"
				:aria-pressed="saved"
				@click.stop="$emit('favorite')"
			>
				<image
					:src="
						saved ? '/static/discovery/heart-active.png' : '/static/discovery/heart.png'
					"
					mode="aspectFit"
				/>
			</button>
		</view>
		<view class="discovery-information" @click="$emit('open')">
			<view class="discovery-name-row">
				<view class="discovery-place">
					<text class="discovery-name">{{ village.name }}</text>
					<view v-if="location" class="discovery-address">
						<image src="/static/discovery/pin.png" mode="aspectFit" />
						<text>{{ location }}</text>
					</view>
				</view>
				<text v-if="tags.length" class="discovery-tag">{{ tags[0] }}</text>
			</view>
			<text v-if="village.subtitle?.trim()" class="discovery-subtitle">{{
				village.subtitle.trim()
			}}</text>
			<view v-if="tags.length > 1 || costKnown" class="discovery-meta">
				<text v-if="tags.length > 1" class="discovery-extra-tags">{{ tags.slice(1).join(' · ') }}</text>
				<view v-if="costKnown" class="discovery-cost">
					<text class="cost-value">{{ costText(village.averageCost) }}</text>
					<text class="cost-unit"
						>/{{ isDemoVillage(village) ? '人均示例' : '人均参考' }}</text
					>
				</view>
			</view>
		</view>
		<view class="discovery-rating" :aria-label="`${ecology.label}。${ecology.note}`" @click="$emit('open')">
			<image class="discovery-eco-icon" src="/static/discovery/leaf.png" mode="aspectFit" aria-hidden="true" />
			<text class="discovery-score-type">{{ ecologyLabel }}</text>
			<text v-if="ecology.score !== null" class="discovery-score">{{ displayScore(ecology.score, 1) }}</text>
			<text class="discovery-rating-arrow" aria-hidden="true">›</text>
		</view>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.discovery-village-card {
	background: t.$color-surface;
	border: t.$border;
	border-radius: t.$radius-card;
	overflow: hidden;
	margin-bottom: t.$space-2;
}
.discovery-photo {
	position: relative;
	height: 282rpx;
	background: t.$color-placeholder;
}
.discovery-favorite {
	position: absolute;
	right: 16rpx;
	top: 16rpx;
	width: 80rpx;
	height: 80rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 0;
	margin: 0;
	background: rgba(27, 52, 39, 0.66);
	border: 1rpx solid rgba(255, 255, 255, 0.28);
	border-radius: t.$radius-round;
}
.discovery-favorite::after {
	border: 0;
}
.discovery-favorite image {
	width: 42rpx;
	height: 42rpx;
}
.discovery-information {
	padding: 16rpx 26rpx 20rpx;
}
.discovery-name-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 16rpx;
}
.discovery-place {
	flex: 1;
	min-width: 0;
}
.discovery-name {
	display: block;
	font-size: 36rpx;
	font-weight: 600;
	color: t.$color-text;
	line-height: 1.4;
	overflow-wrap: anywhere;
}
.discovery-address {
	display: flex;
	align-items: flex-start;
	gap: 6rpx;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: 1.5;
	margin-top: 6rpx;
}
.discovery-address image {
	width: 24rpx;
	height: 28rpx;
	margin-top: 6rpx;
	flex-shrink: 0;
}
.discovery-address text {
	min-width: 0;
	overflow-wrap: anywhere;
}
.discovery-rating {
	display: flex;
	align-items: center;
	gap: 12rpx;
	padding: 8rpx 26rpx;
	min-height: 76rpx;
	box-sizing: border-box;
	border-top: t.$border;
	background: t.$color-page;
}
.discovery-eco-icon {
	width: 30rpx;
	height: 30rpx;
	flex: none;
}
.discovery-score {
	font-size: 32rpx;
	font-weight: 600;
	line-height: 1.25;
	color: t.$color-primary;
	font-variant-numeric: tabular-nums;
}
.discovery-score-type {
	flex: 1;
	min-width: 0;
	font-size: t.$font-small;
	line-height: 1.5;
	color: t.$color-text;
	overflow-wrap: anywhere;
}
.discovery-rating-arrow {
	color: t.$color-text-secondary;
	font-size: 34rpx;
	line-height: 1;
}
.discovery-tag {
	flex: none;
	background: t.$color-surface-soft;
	color: t.$color-primary;
	border-radius: 24rpx;
	font-size: t.$font-caption;
	line-height: 1.4;
	padding: 6rpx 12rpx;
}
.discovery-extra-tags {
	flex: 1;
	min-width: 0;
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
}
.discovery-subtitle {
	display: -webkit-box;
	margin-top: 10rpx;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: t.$line-body;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}
.discovery-meta {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 12rpx;
	margin-top: t.$space-1;
}
.discovery-cost {
	flex: none;
	text-align: right;
	color: t.$color-primary;
	font-variant-numeric: tabular-nums;
}
.cost-value {
	display: block;
	font-size: 28rpx;
	font-weight: t.$weight-semibold;
	line-height: 1.3;
}
.cost-unit {
	display: block;
	color: t.$color-text-secondary;
	font-size: t.$font-micro;
	line-height: 1.4;
}
</style>
