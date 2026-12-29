<script setup lang="ts">
import { computed } from 'vue';
import { tagNames } from '../config/tourism';
import type { Village } from '../types/tourism';
import { villageFallbackCover } from '../utils/villageData';
import ContentImage from './ContentImage.vue';
import DetailLineIcon from './DetailLineIcon.vue';

const props = withDefaults(
	defineProps<{
		village: Village;
		saved?: boolean;
		favoriteBusy?: boolean;
	}>(),
	{
		saved: false,
		favoriteBusy: false,
	},
);

const emit = defineEmits<{
	open: [];
	favorite: [];
}>();

const locationLabel = computed(() => {
	const addressEvidence = props.village.provenance?.fieldEvidence?.find(
		(entry) => entry.fieldPath === 'address',
	);
	if (addressEvidence?.verificationStatus === 'rejected') return '';
	const raw = props.village.address?.trim();
	if (!raw) return '';
	const cityDistrict = raw.match(/([一-龥]{2,6}?)市([一-龥]{2,6}?)[区县市]/);
	if (cityDistrict) {
		const city = cityDistrict[1]!.replace(/^.+省/, '').replace(/^.+自治区/, '');
		return `${city} · ${cityDistrict[2]}`;
	}
	const cleaned = raw
		.replace(/周边（演示位置）|（演示位置）|\(演示位置\)/g, '')
		.trim();
	if (cleaned.includes('·')) {
		const parts = cleaned
			.split('·')
			.map((part) => part.trim())
			.filter(Boolean);
		if (parts.length >= 2) return `${parts[0]} · ${parts[1]}`;
		return parts[0] ?? '';
	}
	const provCity = cleaned.match(/([一-龥]{2,6}?)省([一-龥]{2,6}?)市/);
	if (provCity) return `${provCity[1]} · ${provCity[2]}`;
	return cleaned.length > 10 ? cleaned.slice(0, 10) : cleaned;
});

const featurePills = computed(() => {
	const fromSubtitle = (props.village.subtitle ?? '')
		.split(/[·•、,，/|｜]+/)
		.map((item) => item.trim())
		.filter(Boolean);
	const fromTags = tagNames(props.village.tagIds ?? []);
	return [...new Set([...fromSubtitle, ...fromTags])].slice(0, 4);
});

const fallbackCover = computed(() => villageFallbackCover(props.village));

function handleFavoriteClick(event?: { stopPropagation?: () => void }) {
	event?.stopPropagation?.();
	if (!props.favoriteBusy) emit('favorite');
}
</script>

<template>
	<view
		class="home-discovery-card"
		role="button"
		:aria-label="`查看${village.name}详情`"
		@click="emit('open')"
	>
		<view class="home-card-cover">
			<ContentImage
				:src="village.cover"
				:placeholder-src="fallbackCover"
				:label="`${village.name}风景`"
				:show-placeholder-text="false"
				class="home-card-image"
			/>
			<button
				class="home-card-favorite"
				:class="{ 'is-saved': saved }"
				:disabled="favoriteBusy"
				:aria-pressed="saved"
				:aria-label="`${saved ? '取消收藏' : '收藏'}${village.name}`"
				@click.stop="handleFavoriteClick"
			>
				<image
					class="home-card-favorite-icon"
					:src="saved ? '/static/icons/favorite-active.png' : '/static/icons/favorite.png'"
					mode="aspectFit"
					aria-hidden="true"
				/>
			</button>
		</view>

		<view class="home-card-body">
			<view class="home-card-head">
				<text class="home-card-name">{{ village.name }}</text>
				<view v-if="locationLabel" class="home-card-location">
					<DetailLineIcon name="map-pin" :size="26" color="#5C6B62" />
					<text class="home-card-location-text">{{ locationLabel }}</text>
				</view>
			</view>

			<view v-if="featurePills.length" class="home-card-pills">
				<text v-for="pill in featurePills" :key="pill" class="home-card-pill">
					{{ pill }}
				</text>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.home-discovery-card {
	background: #ffffff;
	border: 1rpx solid #f0f1f3;
	border-radius: 32rpx;
	overflow: hidden;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
	transition: transform 140ms ease, box-shadow 140ms ease;
}

.home-discovery-card:active {
	transform: scale(0.992);
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.home-card-cover {
	position: relative;
	width: 100%;
	height: 336rpx;
	background: #f2f3f5;
	overflow: hidden;
}

.home-card-image {
	width: 100%;
	height: 100%;
}

.home-card-favorite {
	position: absolute;
	top: 24rpx;
	right: 24rpx;
	z-index: 3;
	width: 72rpx;
	height: 72rpx;
	margin: 0;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	font-size: 0;
	flex-shrink: 0;
	border-radius: 50%;
	border: 1rpx solid rgba(255, 255, 255, 0.34);
	background: rgba(26, 36, 30, 0.32);
	backdrop-filter: blur(6px);
	-webkit-backdrop-filter: blur(6px);
	transition: transform 140ms ease, background-color 160ms ease;
}

.home-card-favorite::after {
	border: 0;
}

.home-card-favorite:active {
	transform: scale(0.92);
}

.home-card-favorite.is-saved {
	background: rgba(255, 255, 255, 0.92);
	border-color: rgba(30, 77, 54, 0.14);
}

.home-card-favorite[disabled] {
	opacity: 0.7;
}

.home-card-favorite-icon {
	width: 36rpx;
	height: 36rpx;
	display: block;
}

.home-card-body {
	padding: 32rpx;
}

.home-card-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 20rpx;
}

.home-card-name {
	flex: 1;
	min-width: 0;
	font-size: 36rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1d2129;
	letter-spacing: 0.4rpx;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.home-card-location {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	max-width: 48%;
}

.home-card-location-text {
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.35;
	color: #86909c;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.home-card-pills {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 20rpx;
}

.home-card-pill {
	display: inline-flex;
	align-items: center;
	padding: 8rpx 20rpx;
	border-radius: 12rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.35;
	white-space: nowrap;
}
</style>
