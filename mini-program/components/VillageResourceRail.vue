<script setup lang="ts">
import ContentImage from './ContentImage.vue';
import type { VillageResourcePreview } from '../utils/villageDetailPresentation';

defineProps<{ items: VillageResourcePreview[] }>();
const emit = defineEmits<{
	open: [item: VillageResourcePreview];
	viewAll: [];
}>();
</script>

<template>
	<view class="resource-section">
		<view class="resource-heading">
			<view class="resource-title-wrap">
				<image
					class="mountain-icon"
					src="/static/recommend/mountains.png"
					mode="aspectFit"
				/>
				<text class="resource-title">值得去看</text>
			</view>
			<button v-if="items.length" class="view-all" @click="emit('viewAll')">
				查看全部 <text>›</text>
			</button>
		</view>

		<scroll-view v-if="items.length" class="resource-scroll" scroll-x enable-flex>
			<view
				v-for="item in items.slice(0, 3)"
				:key="`${item.kind}-${item.resource.id ?? item.index}`"
				class="resource-card"
				@click="emit('open', item)"
			>
				<ContentImage
					class="resource-image"
					:src="''"
					:label="`${item.resource.name}暂无专属图片`"
				/>
				<text class="resource-name">{{ item.resource.name }}</text>
				<text class="resource-description">{{ item.resource.description }}</text>
			</view>
		</scroll-view>
		<text v-else class="resource-empty">暂无已登记的景点、住宿或美食资源</text>
	</view>
</template>

<style scoped lang="scss">
@use '../styles/tokens' as t;

.resource-section {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
	padding: 26rpx 22rpx 22rpx;
	border: 1rpx solid t.$color-border;
	border-radius: t.$radius-card;
	background: t.$color-surface;
}
.resource-heading,
.resource-title-wrap {
	display: flex;
	align-items: center;
}
.resource-heading {
	justify-content: space-between;
	margin-bottom: 20rpx;
}
.resource-title-wrap {
	gap: 14rpx;
}
.mountain-icon {
	width: 42rpx;
	height: 42rpx;
}
.resource-title {
	color: t.$color-text;
	font-size: 34rpx;
	font-weight: 600;
}
.view-all {
	margin: 0;
	padding: 4rpx 0 4rpx 12rpx;
	border: 0;
	background: transparent;
	color: t.$color-text-secondary;
	font-size: 23rpx;
}
.view-all::after {
	border: 0;
}
.view-all text {
	padding-left: 6rpx;
	font-size: 30rpx;
}
.resource-scroll {
	width: 100%;
	white-space: nowrap;
}
.resource-card {
	display: inline-flex;
	width: 224rpx;
	margin-right: 14rpx;
	flex-direction: column;
	vertical-align: top;
}
.resource-card:last-child {
	margin-right: 0;
}
.resource-image {
	width: 100%;
	height: 190rpx;
	overflow: hidden;
	border-radius: 14rpx;
}
.resource-name,
.resource-description {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	white-space: normal;
	overflow: hidden;
}
.resource-name {
	margin-top: 10rpx;
	color: t.$color-text;
	font-size: 24rpx;
	font-weight: 600;
	line-height: 1.45;
}
.resource-description {
	margin-top: 4rpx;
	color: t.$color-text-secondary;
	font-size: 21rpx;
	line-height: 1.5;
}
.resource-empty {
	display: block;
	padding: 8rpx 0 2rpx;
	color: t.$color-text-secondary;
	font-size: 23rpx;
}
</style>
