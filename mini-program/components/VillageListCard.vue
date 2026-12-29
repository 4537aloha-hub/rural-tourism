<script setup lang="ts">
import { computed } from 'vue';
import type { Village } from '../types/tourism';
import { villageFallbackCover } from '../utils/villageData';
import ContentImage from './ContentImage.vue';
import DetailLineIcon from './DetailLineIcon.vue';
import { compactRegionText, villageFeatureTags } from './map/presentation';

const props = withDefaults(
	defineProps<{
		village: Village;
		saved?: boolean;
		favoriteBusy?: boolean;
		savedHeartColor?: string;
		compact?: boolean;
		showCompare?: boolean;
		compared?: boolean;
	}>(),
	{
		saved: false,
		favoriteBusy: false,
		savedHeartColor: '#1E4D3B',
		compact: false,
		showCompare: false,
		compared: false,
	},
);

const emit = defineEmits<{
	open: [];
	favorite: [];
	compare: [];
}>();

const regionLabel = computed(() => compactRegionText(props.village));
const featurePills = computed(() => villageFeatureTags(props.village, 3));
const fallbackCover = computed(() => villageFallbackCover(props.village));

function handleFavorite(event?: { stopPropagation?: () => void }) {
	event?.stopPropagation?.();
	if (!props.favoriteBusy) emit('favorite');
}

function handleCompare(event?: { stopPropagation?: () => void }) {
	event?.stopPropagation?.();
	emit('compare');
}
</script>

<template>
	<view
		class="village-list-card"
		:class="{ 'village-list-card--compact': compact }"
		role="button"
		:aria-label="`查看${village.name}详情`"
		@click="emit('open')"
	>
		<view class="village-list-card__cover">
			<ContentImage
				:src="village.cover"
				:placeholder-src="fallbackCover"
				:label="`${village.name}封面`"
				:show-placeholder-text="false"
				class="village-list-card__image"
			/>
		</view>

		<view class="village-list-card__body">
			<view class="village-list-card__top">
				<text class="village-list-card__name">{{ village.name }}</text>
				<button
					class="village-list-card__favorite"
					:class="{ 'is-saved': saved }"
					:disabled="favoriteBusy"
					:aria-pressed="saved"
					:aria-label="`${saved ? '取消收藏' : '收藏'}${village.name}`"
					@click.stop="handleFavorite"
				>
					<image
						class="village-list-card__favorite-icon"
						:src="saved ? '/static/icons/favorite-active.png' : '/static/icons/favorite.png'"
						mode="aspectFit"
						aria-hidden="true"
					/>
				</button>
			</view>

			<view v-if="regionLabel" class="village-list-card__location">
				<DetailLineIcon name="map-pin" :size="compact ? 22 : 24" color="#5C6B62" />
				<text class="village-list-card__location-text">{{ regionLabel }}</text>
			</view>

			<view v-if="featurePills.length || showCompare" class="village-list-card__footer">
				<view v-if="featurePills.length" class="village-list-card__pills">
					<text v-for="pill in featurePills" :key="pill" class="village-list-card__pill">
						{{ pill }}
					</text>
				</view>
				<button
					v-if="showCompare"
					class="village-list-card__compare"
					:class="{ 'is-selected': compared }"
					:aria-pressed="compared"
					:aria-label="`${compared ? '移出对比' : '加入对比'}${village.name}`"
					@click.stop="handleCompare"
				>
					{{ compared ? '已选' : '+ 对比' }}
				</button>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.village-list-card {
	display: flex;
	align-items: stretch;
	gap: 24rpx;
	padding: 24rpx;
	background: #ffffff;
	border: 1rpx solid #f0f1f3;
	border-radius: 32rpx;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
	transition: transform 140ms ease, box-shadow 140ms ease;
}

.village-list-card:active {
	transform: scale(0.992);
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.village-list-card__cover {
	width: 176rpx;
	height: 176rpx;
	flex-shrink: 0;
	border-radius: 24rpx;
	overflow: hidden;
	background: #f2f3f5;
}

.village-list-card__image {
	width: 100%;
	height: 100%;
}

.village-list-card__body {
	flex: 1;
	min-width: 0;
	min-height: 176rpx;
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	gap: 10rpx;
	padding: 2rpx 0;
}

.village-list-card__top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
}

.village-list-card__name {
	flex: 1;
	min-width: 0;
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1d2129;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.village-list-card__favorite {
	flex-shrink: 0;
	width: 56rpx;
	height: 56rpx;
	margin: -8rpx -8rpx -8rpx 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	font-size: 0;
	transition: transform 140ms ease, background-color 140ms ease;
}

.village-list-card__favorite::after {
	border: 0;
}

.village-list-card__favorite:active {
	transform: scale(0.9);
	background: #edf3ef;
}

.village-list-card__favorite[disabled] {
	opacity: 0.6;
}

.village-list-card__favorite-icon {
	width: 36rpx;
	height: 36rpx;
	display: block;
}

.village-list-card__location {
	display: flex;
	align-items: center;
	gap: 8rpx;
	min-width: 0;
}

.village-list-card__location-text {
	min-width: 0;
	font-size: 24rpx;
	font-weight: 400;
	line-height: 1.4;
	color: #86909c;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.village-list-card__footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	min-width: 0;
}

.village-list-card__pills {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-wrap: wrap;
	gap: 10rpx;
}

.village-list-card__compare {
	flex-shrink: 0;
	margin: 0;
	margin-left: auto;
	padding: 8rpx 20rpx;
	border-radius: 999rpx;
	border: 1rpx solid #c7d8ce;
	background: #ffffff;
	color: #1e4d3b;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.25;
	white-space: nowrap;
	transition:
		background-color 140ms ease,
		color 140ms ease,
		border-color 140ms ease;
}

.village-list-card__compare::after {
	border: 0;
}

.village-list-card__compare.is-selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
}

.village-list-card__pill {
	display: inline-flex;
	align-items: center;
	padding: 6rpx 16rpx;
	border-radius: 12rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 500;
	line-height: 1.35;
	white-space: nowrap;
}

/* 紧凑模式（用于“我的收藏”等侧重清爽留白的列表） */
.village-list-card--compact {
	gap: 20rpx;
	padding: 20rpx;
	border-radius: 28rpx;
}

.village-list-card--compact .village-list-card__cover {
	width: 136rpx;
	height: 136rpx;
	border-radius: 20rpx;
}

.village-list-card--compact .village-list-card__body {
	min-height: 136rpx;
	gap: 6rpx;
	padding: 0;
}

.village-list-card--compact .village-list-card__name {
	font-size: 30rpx;
	line-height: 1.3;
}

.village-list-card--compact .village-list-card__favorite {
	width: 48rpx;
	height: 48rpx;
	margin: -4rpx -6rpx -4rpx 0;
}

.village-list-card--compact .village-list-card__location {
	gap: 6rpx;
}

.village-list-card--compact .village-list-card__location-text {
	font-size: 22rpx;
	line-height: 1.35;
}

.village-list-card--compact .village-list-card__pills {
	gap: 8rpx;
}

.village-list-card--compact .village-list-card__pill {
	padding: 4rpx 16rpx;
	border-radius: 10rpx;
	font-size: 20rpx;
	line-height: 1.3;
}
</style>
