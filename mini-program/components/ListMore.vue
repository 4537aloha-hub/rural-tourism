<script setup lang="ts">
defineProps<{ loading: boolean; error?: string; hasMore: boolean; count: number; total: number }>();
defineEmits<{ more: []; retry: [] }>();
</script>
<template>
	<view class="list-more" role="status" :aria-busy="loading">
		<text v-if="error" class="list-error">乡村列表暂时无法加载。</text>
		<button
			v-if="loading || error || hasMore"
			class="load-more-btn"
			:class="{ 'is-error': !!error, 'is-loading': loading }"
			:loading="loading"
			:disabled="loading"
			@click="error ? $emit('retry') : $emit('more')"
		>
			{{ loading ? '正在加载…' : error ? '重试加载' : '加载更多乡村' }}
		</button>
		<view v-else class="list-end">
			<view class="list-end__line" aria-hidden="true" />
			<text class="list-end__text">已显示全部乡村</text>
			<view class="list-end__line" aria-hidden="true" />
		</view>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.list-more {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 24rpx 0 32rpx;
}
.load-more-btn {
	margin: 0;
	padding: 0 48rpx;
	height: 80rpx;
	min-width: 280rpx;
	border-radius: 999rpx;
	border: 0;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease,
		opacity var(--dur-fast, 150ms) ease;
}
.load-more-btn:active {
	transform: scale(0.97);
	background: #e5e6eb;
}
.load-more-btn::after {
	border: 0;
}
.load-more-btn.is-loading {
	opacity: 0.72;
}
.load-more-btn.is-error {
	background: #fdf3f2;
	border-color: #f0cbc7;
	color: t.$color-error;
}
.list-error {
	display: block;
	margin-bottom: 16rpx;
	font-size: 24rpx;
	color: t.$color-error;
	line-height: 1.4;
}
.list-end {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 18rpx;
	width: 100%;
	padding: 8rpx 0;
}
.list-end__line {
	flex: 1;
	max-width: 100rpx;
	height: 1rpx;
	background: #e5e6eb;
}
.list-end__text {
	font-size: 23rpx;
	color: #7d8c83;
	line-height: 1.4;
	white-space: nowrap;
}
</style>
