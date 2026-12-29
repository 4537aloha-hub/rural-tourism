<script setup lang="ts">
import { computed } from 'vue';
import type { Village } from '../../types/tourism';
import { villageFallbackCover } from '../../utils/villageData';
import ContentImage from '../ContentImage.vue';
import DetailLineIcon from '../DetailLineIcon.vue';
import { compactRegionText, formatOrdinal, villageFeatureTags } from './presentation';

const props = defineProps<{
	village: Village;
	ordinal: number;
	selected: boolean;
	located: boolean;
	distance: number | null;
}>();

const emit = defineEmits<{ select: []; open: [] }>();

const badgeText = computed(() => formatOrdinal(props.ordinal));
const featureTags = computed(() => villageFeatureTags(props.village, 3));
const regionLabel = computed(() => compactRegionText(props.village));
const fallbackCover = computed(() => villageFallbackCover(props.village));
const metaLocation = computed(() => {
	const parts: string[] = [];
	if (regionLabel.value) parts.push(regionLabel.value);
	if (props.distance !== null && Number.isFinite(props.distance)) {
		parts.push(`${props.distance.toFixed(1)} km`);
	}
	return parts.join(' · ');
});

function handleOpen(event?: { stopPropagation?: () => void }) {
	event?.stopPropagation?.();
	emit('open');
}
</script>

<template>
	<view
		:id="`map-village-${village.id}`"
		class="map-village-row"
		:class="{ selected }"
		:aria-label="`${village.name}${regionLabel ? `，${regionLabel}` : ''}`"
		@click="emit('select')"
	>
		<view class="map-row-thumb">
			<ContentImage
				:src="village.cover"
				:placeholder-src="fallbackCover"
				:label="`${village.name}缩略图`"
				:show-placeholder-text="false"
				class="map-row-image"
			/>
			<view class="map-row-ordinal" :class="{ 'is-selected': selected }">
				<text class="map-row-ordinal-text">{{ badgeText }}</text>
			</view>
		</view>

		<view class="map-row-content">
			<text class="map-row-name">{{ village.name }}</text>

			<view v-if="featureTags.length" class="map-row-pills">
				<text v-for="tag in featureTags" :key="tag" class="map-row-pill">
					{{ tag }}
				</text>
			</view>

			<view v-if="metaLocation" class="map-row-location">
				<DetailLineIcon name="map-pin" :size="24" color="#5C6B62" />
				<text class="map-row-location-text">{{ metaLocation }}</text>
			</view>
		</view>

		<button
			class="map-row-detail"
			:aria-label="`查看${village.name}详情`"
			@click="handleOpen"
		>
			<DetailLineIcon name="chevron-right" :size="32" color="#5C6B62" />
		</button>
	</view>
</template>

<style scoped lang="scss">
.map-village-row {
	display: flex;
	align-items: center;
	gap: 24rpx;
	margin: 0 32rpx 20rpx;
	padding: 24rpx;
	background: #ffffff;
	border: 1rpx solid #eceef2;
	border-radius: 28rpx;
	box-shadow: 0 4rpx 18rpx rgba(0, 0, 0, 0.04);
	transition: border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease;
}

.map-village-row:active {
	transform: scale(0.99);
}

.map-village-row.selected {
	border-color: #1e4d3b;
	box-shadow: 0 8rpx 24rpx rgba(30, 77, 59, 0.08);
}

.map-row-thumb {
	position: relative;
	width: 128rpx;
	height: 128rpx;
	flex-shrink: 0;
	border-radius: 20rpx;
	overflow: hidden;
	background: #f2f3f5;
}

.map-row-image {
	width: 100%;
	height: 100%;
}

.map-row-ordinal {
	position: absolute;
	top: 8rpx;
	left: 8rpx;
	z-index: 2;
	min-width: 38rpx;
	height: 32rpx;
	padding: 0 8rpx;
	border-radius: 8rpx;
	background: rgba(26, 36, 30, 0.72);
	backdrop-filter: blur(4px);
	-webkit-backdrop-filter: blur(4px);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
}

.map-row-ordinal.is-selected {
	background: #1e4d36;
}

.map-row-ordinal-text {
	color: #ffffff;
	font-size: 20rpx;
	font-weight: 600;
	line-height: 1;
	font-variant-numeric: tabular-nums;
}

.map-row-content {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}

.map-row-name {
	display: block;
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1a241e;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.map-row-pills {
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx;
}

.map-row-pill {
	display: inline-flex;
	align-items: center;
	padding: 4rpx 14rpx;
	border-radius: 10rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 500;
	line-height: 1.35;
	white-space: nowrap;
}

.map-row-location {
	display: flex;
	align-items: center;
	gap: 6rpx;
	min-width: 0;
}

.map-row-location-text {
	min-width: 0;
	font-size: 24rpx;
	font-weight: 400;
	line-height: 1.4;
	color: #5c6b62;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.map-row-detail {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 56rpx;
	height: 88rpx;
	padding: 0;
	margin: 0 -8rpx 0 0;
	background: transparent;
	border: 0;
}

.map-row-detail::after {
	border: 0;
}
</style>
