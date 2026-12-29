<script setup lang="ts">
import { computed } from 'vue';
import type { Village } from '../types/tourism';
import { villageFallbackCover } from '../utils/villageData';
import ContentImage from './ContentImage.vue';
import LucideIcon from './LucideIcon.vue';
import { compactRegionText, villageFeatureTags } from './map/presentation';

const props = withDefaults(
	defineProps<{
		village: Village;
		viewedAt?: string;
		saved?: boolean;
		favoriteBusy?: boolean;
	}>(),
	{
		viewedAt: '',
		saved: false,
		favoriteBusy: false,
	},
);

const emit = defineEmits<{
	open: [];
	favorite: [];
}>();

const regionLabel = computed(() => compactRegionText(props.village));
const featurePills = computed(() => villageFeatureTags(props.village, 3));
const fallbackCover = computed(() => villageFallbackCover(props.village));

const relativeTimeLabel = computed(() => {
	const raw = props.viewedAt?.trim();
	if (!raw) return '最近浏览';
	const time = new Date(raw).getTime();
	if (!Number.isFinite(time)) return '最近浏览';
	const diffMs = Math.max(0, Date.now() - time);
	const diffMin = Math.floor(diffMs / 60000);
	if (diffMin < 1) return '刚刚';
	if (diffMin < 60) return `${diffMin} 分钟前`;
	const diffHour = Math.floor(diffMin / 60);
	if (diffHour < 24) return `${diffHour} 小时前`;
	const diffDay = Math.floor(diffHour / 24);
	if (diffDay < 7) return `${diffDay} 天前`;
	const d = new Date(time);
	return `${d.getMonth() + 1}月${d.getDate()}日`;
});

function handleFavorite(event?: { stopPropagation?: () => void }) {
	event?.stopPropagation?.();
	if (!props.favoriteBusy) emit('favorite');
}

function handleDetail(event?: { stopPropagation?: () => void }) {
	event?.stopPropagation?.();
	emit('open');
}
</script>

<template>
	<view
		class="history-card"
		role="button"
		:aria-label="`查看${village.name}详情`"
		@click="emit('open')"
	>
		<view class="history-card__cover">
			<ContentImage
				:src="village.cover"
				:placeholder-src="fallbackCover"
				:label="`${village.name}封面`"
				:show-placeholder-text="false"
				class="history-card__image"
			/>
			<view class="history-card__time-pill">
				<LucideIcon name="clock" :size="20" color="#FFFFFF" />
				<text class="history-card__time-text">{{ relativeTimeLabel }}</text>
			</view>
			<button
				class="history-card__favorite"
				:class="{ 'is-saved': saved }"
				:disabled="favoriteBusy"
				:aria-pressed="saved"
				:aria-label="`${saved ? '取消收藏' : '收藏'}${village.name}`"
				@click="handleFavorite"
			>
				<LucideIcon
					:name="saved ? 'heart-filled' : 'heart'"
					:size="28"
					:color="saved ? '#D94B4B' : '#FFFFFF'"
				/>
			</button>
		</view>

		<view class="history-card__body">
			<view class="history-card__head">
				<text class="history-card__name">{{ village.name }}</text>
				<view v-if="regionLabel" class="history-card__location">
					<LucideIcon name="map-pin" :size="24" color="#5C6B62" />
					<text class="history-card__location-text">{{ regionLabel }}</text>
				</view>
			</view>

			<view class="history-card__foot">
				<view class="history-card__pills">
					<text v-for="pill in featurePills" :key="pill" class="history-card__pill">
						{{ pill }}
					</text>
				</view>
				<button
					class="history-card__detail-btn"
					:aria-label="`进入${village.name}详情`"
					@click="handleDetail"
				>
					<text>详情</text>
					<LucideIcon name="arrow-up-right" :size="22" color="#1E4D36" :stroke-width="1.75" />
				</button>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.history-card {
	box-sizing: border-box;
	width: 100%;
	background: #ffffff;
	border: 1rpx solid #eaece6;
	border-radius: 28rpx;
	overflow: hidden;
	box-shadow: 0 6rpx 20rpx rgba(26, 36, 30, 0.045);
	transition: transform 140ms ease, box-shadow 140ms ease;
}

.history-card:active {
	transform: scale(0.992);
	box-shadow: 0 3rpx 12rpx rgba(26, 36, 30, 0.05);
}

.history-card__cover {
	position: relative;
	width: 100%;
	height: 224rpx;
	background: #edf3ef;
	overflow: hidden;
}

.history-card__image {
	width: 100%;
	height: 100%;
}

.history-card__time-pill {
	position: absolute;
	top: 16rpx;
	left: 16rpx;
	z-index: 3;
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	padding: 6rpx 14rpx;
	border-radius: 999rpx;
	border: 1rpx solid rgba(255, 255, 255, 0.28);
	background: rgba(26, 36, 30, 0.42);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
}

.history-card__time-text {
	color: #ffffff;
	font-size: 20rpx;
	font-weight: 500;
	line-height: 1.25;
}

.history-card__favorite {
	position: absolute;
	top: 16rpx;
	right: 16rpx;
	z-index: 3;
	width: 56rpx;
	height: 56rpx;
	margin: 0;
	padding: 0;
	border-radius: 50%;
	border: 1rpx solid rgba(255, 255, 255, 0.34);
	background: rgba(26, 36, 30, 0.34);
	backdrop-filter: blur(6px);
	-webkit-backdrop-filter: blur(6px);
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 140ms ease, background-color 150ms ease;
}

.history-card__favorite::after {
	border: 0;
}

.history-card__favorite:active {
	transform: scale(0.92);
}

.history-card__favorite.is-saved {
	background: rgba(255, 255, 255, 0.94);
	border-color: rgba(217, 75, 75, 0.16);
}

.history-card__body {
	padding: 20rpx 24rpx 22rpx;
}

.history-card__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 14rpx;
}

.history-card__name {
	flex: 1;
	min-width: 0;
	font-size: 30rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1a241e;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.history-card__location {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	max-width: 48%;
}

.history-card__location-text {
	font-size: 22rpx;
	color: #5c6b62;
	line-height: 1.35;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.history-card__foot {
	margin-top: 16rpx;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 14rpx;
}

.history-card__pills {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx;
}

.history-card__pill {
	display: inline-flex;
	align-items: center;
	padding: 4rpx 14rpx;
	border-radius: 10rpx;
	background: #edf3ef;
	color: #1e4d36;
	font-size: 21rpx;
	font-weight: 500;
	line-height: 1.35;
	white-space: nowrap;
}

.history-card__detail-btn {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
	margin: 0;
	padding: 8rpx 16rpx;
	border-radius: 999rpx;
	border: 1rpx solid rgba(30, 77, 54, 0.16);
	background: #f7f8f5;
	color: #1e4d36;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.2;
}

.history-card__detail-btn::after {
	border: 0;
}

.history-card__detail-btn:active {
	background: #edf3ef;
}
</style>
