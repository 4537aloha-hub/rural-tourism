<script setup lang="ts">
import DetailLineIcon from './DetailLineIcon.vue';

withDefaults(
	defineProps<{
		loading?: boolean;
		error?: string;
		empty?: boolean;
		retrying?: boolean;
	}>(),
	{
		loading: false,
		error: '',
		empty: false,
		retrying: false,
	},
);

const emit = defineEmits<{
	retry: [];
}>();

const skeletonItems = [1, 2] as const;
</script>

<template>
	<!-- 骨架加载屏：严格对齐新版乡村卡片几何尺寸 -->
	<view
		v-if="loading"
		class="discovery-skeleton-list"
		role="status"
		aria-live="polite"
		aria-label="正在发现乡村"
	>
		<text class="discovery-sr-only">正在发现乡村</text>
		<view
			v-for="item in skeletonItems"
			:key="item"
			class="discovery-skeleton-card"
			aria-hidden="true"
		>
			<view class="discovery-skeleton-cover discovery-shimmer" />
			<view class="discovery-skeleton-body">
				<view class="discovery-skeleton-head">
					<view class="discovery-skeleton-title discovery-shimmer" />
					<view class="discovery-skeleton-location discovery-shimmer" />
				</view>
				<view class="discovery-skeleton-pills">
					<view class="discovery-skeleton-pill discovery-skeleton-pill--md discovery-shimmer" />
					<view class="discovery-skeleton-pill discovery-skeleton-pill--lg discovery-shimmer" />
					<view class="discovery-skeleton-pill discovery-skeleton-pill--sm discovery-shimmer" />
				</view>
			</view>
		</view>
	</view>

	<!-- 极简加载失败态：无图标，同色浅底居中平铺 -->
	<view v-else-if="error" class="discovery-error-state" role="alert">
		<text class="discovery-error-title">加载失败</text>
		<text class="discovery-error-subtitle">请检查网络后重试</text>
		<button
			class="discovery-retry-button"
			:class="{ 'is-retrying': retrying }"
			:disabled="retrying"
			@click="emit('retry')"
		>
			重新加载
		</button>
	</view>

	<!-- 极简空列表态 -->
	<view v-else-if="empty" class="discovery-empty-state" role="status">
		<view class="discovery-empty-badge" aria-hidden="true">
			<DetailLineIcon name="compass" :size="42" color="#1E4D3B" />
		</view>
		<text class="discovery-empty-title">暂时没有可展示的乡村</text>
		<text class="discovery-empty-subtitle">稍后再来看看</text>
	</view>
</template>

<style scoped lang="scss">
.discovery-sr-only {
	position: absolute;
	width: 1px;
	height: 1px;
	padding: 0;
	margin: -1px;
	overflow: hidden;
	clip: rect(0, 0, 0, 0);
	white-space: nowrap;
	border: 0;
}

.discovery-skeleton-list {
	position: relative;
	display: flex;
	flex-direction: column;
	gap: 32rpx;
}

.discovery-skeleton-card {
	background: #ffffff;
	border: 1rpx solid #eaece6;
	border-radius: 32rpx;
	overflow: hidden;
	box-shadow: 0 8rpx 28rpx rgba(26, 36, 30, 0.04);
}

.discovery-skeleton-cover {
	width: 100%;
	height: 336rpx;
}

.discovery-skeleton-body {
	padding: 32rpx;
}

.discovery-skeleton-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 20rpx;
}

.discovery-skeleton-title {
	width: 196rpx;
	height: 44rpx;
	border-radius: 10rpx;
}

.discovery-skeleton-location {
	width: 138rpx;
	height: 28rpx;
	border-radius: 8rpx;
}

.discovery-skeleton-pills {
	display: flex;
	align-items: center;
	gap: 12rpx;
	margin-top: 20rpx;
}

.discovery-skeleton-pill {
	height: 48rpx;
	border-radius: 12rpx;
}

.discovery-skeleton-pill--md {
	width: 120rpx;
}

.discovery-skeleton-pill--lg {
	width: 136rpx;
}

.discovery-skeleton-pill--sm {
	width: 108rpx;
}

.discovery-shimmer {
	background-color: #eaece6;
	background-image: linear-gradient(90deg, #eaece6 25%, #f4f6f1 50%, #eaece6 75%);
	background-size: 200% 100%;
	animation: discovery-shimmer-wave 1.5s ease-in-out infinite;
}

@keyframes discovery-shimmer-wave {
	0% {
		background-position: 200% 0;
	}
	100% {
		background-position: -200% 0;
	}
}

.discovery-error-state,
.discovery-empty-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	text-align: center;
	padding: 56px 24px 64px;
	background: #f7f8f9;
	border: 0;
}

.discovery-empty-badge {
	width: 48px;
	height: 48px;
	border-radius: 50%;
	background: #f2f3f5;
	display: flex;
	align-items: center;
	justify-content: center;
}

.discovery-error-title {
	margin-top: 0;
	font-size: 15px;
	font-weight: 500;
	line-height: 1.4;
	color: #1d2129;
}

.discovery-empty-title {
	margin-top: 16px;
	font-size: 15px;
	font-weight: 500;
	line-height: 1.4;
	color: #1d2129;
}

.discovery-error-subtitle,
.discovery-empty-subtitle {
	margin-top: 6px;
	font-size: 12.5px;
	font-weight: 400;
	line-height: 1.45;
	color: #86909c;
	white-space: nowrap;
}

.discovery-retry-button {
	margin: 20px 0 0;
	padding: 0 36px;
	height: 42px;
	line-height: 42px;
	border: 0;
	border-radius: 999px;
	background: #1e4d3b;
	color: #ffffff;
	font-size: 14px;
	font-weight: 500;
	box-shadow: 0 6px 16px rgba(30, 77, 59, 0.16);
	transition: transform 140ms ease, box-shadow 140ms ease, opacity 140ms ease;
}

.discovery-retry-button::after {
	border: 0;
}

.discovery-retry-button:active {
	transform: scale(0.97);
	box-shadow: 0 3px 10px rgba(30, 77, 59, 0.14);
}

.discovery-retry-button.is-retrying {
	opacity: 0.72;
}
</style>
