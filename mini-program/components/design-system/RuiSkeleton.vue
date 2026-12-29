<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
	defineProps<{
		variant?: 'hero' | 'horizontal' | 'detail' | 'lines';
		count?: number;
	}>(),
	{ variant: 'lines', count: 1 },
);
const rows = computed(() =>
	Array.from({ length: Math.min(6, Math.max(1, props.count)) }, (_, index) => index),
);
</script>

<template>
	<view class="rui-skeleton-list" role="status" aria-label="内容正在加载" aria-busy="true">
		<view
			v-for="row in rows"
			:key="row"
			class="rui-skeleton"
			:class="`rui-skeleton--${variant}`"
			aria-hidden="true"
		>
			<view v-if="variant !== 'lines'" class="rui-skeleton__media" />
			<view class="rui-skeleton__content">
				<view class="rui-skeleton__line is-wide" />
				<view class="rui-skeleton__line" />
				<view class="rui-skeleton__line is-short" />
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use '../../styles/design-system.tokens' as ds;

.rui-skeleton-list {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}
.rui-skeleton {
	box-sizing: border-box;
	display: flex;
	gap: 20rpx;
	width: 100%;
	min-width: 0;
	padding: 20rpx;
	border: 1rpx solid ds.rui-color(border);
	border-radius: 24rpx;
	background: ds.rui-color(surface);
}
.rui-skeleton--hero,
.rui-skeleton--detail {
	display: block;
}
.rui-skeleton__media,
.rui-skeleton__line {
	background: #e9ede5;
	animation: rui-skeleton-pulse 1.4s ease-in-out infinite;
}
.rui-skeleton__media {
	flex: none;
	width: 100%;
	height: 250rpx;
	border-radius: 16rpx;
}
.rui-skeleton--horizontal .rui-skeleton__media {
	width: 200rpx;
	height: 160rpx;
}
.rui-skeleton--detail .rui-skeleton__media {
	height: 420rpx;
	margin-bottom: 20rpx;
}
.rui-skeleton__content {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 16rpx;
}
.rui-skeleton__line {
	width: 72%;
	height: 24rpx;
	border-radius: 999rpx;
}
.rui-skeleton__line.is-wide {
	width: 92%;
	height: 30rpx;
}
.rui-skeleton__line.is-short {
	width: 48%;
}
@keyframes rui-skeleton-pulse {
	50% {
		opacity: 0.55;
	}
}
@media (prefers-reduced-motion: reduce) {
	.rui-skeleton__media,
	.rui-skeleton__line {
		animation: none;
	}
}
</style>
