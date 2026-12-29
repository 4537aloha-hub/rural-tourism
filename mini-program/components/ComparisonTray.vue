<script setup lang="ts">
import { computed } from 'vue';
import { useComparisonStore } from '../stores/comparison';
import { openComparison } from '../utils/navigation';
import DetailLineIcon from './DetailLineIcon.vue';

const comparison = useComparisonStore();
const visible = computed(() => comparison.entries.length > 0);
const selectedNames = computed(() =>
	comparison.entries.map((entry) => entry.name).join('、'),
);
</script>

<template>
	<view
		class="compare-float-wrap"
		:class="{ 'is-visible': visible }"
		:aria-hidden="!visible"
	>
		<view class="compare-float-bar">
			<view class="compare-float-bar__left">
				<text class="compare-float-bar__count">{{ comparison.entries.length }}/3</text>
				<text class="compare-float-bar__names">{{ selectedNames }}</text>
				<button
					class="compare-float-bar__clear"
					aria-label="清空已选对比乡村"
					@click="comparison.clear()"
				>
					<DetailLineIcon name="x" :size="24" color="#5C6B62" />
				</button>
			</view>
			<button
				class="compare-float-bar__cta"
				:class="{ 'is-ready': comparison.canCompare }"
				:disabled="!comparison.canCompare"
				@click="openComparison"
			>
				{{ comparison.canCompare ? '开始对比' : '再选1个' }}
			</button>
		</view>
	</view>
</template>

<style scoped lang="scss">
.compare-float-wrap {
	position: fixed;
	left: 24rpx;
	right: 24rpx;
	bottom: calc(24rpx + var(--window-bottom, 0px) + constant(safe-area-inset-bottom));
	bottom: calc(24rpx + var(--window-bottom, 0px) + env(safe-area-inset-bottom));
	z-index: 45;
	max-width: 702rpx;
	margin: 0 auto;
	transform: translateY(150%);
	opacity: 0;
	pointer-events: none;
	transition:
		transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
		opacity 200ms ease;
}

.compare-float-wrap.is-visible {
	transform: translateY(0);
	opacity: 1;
	pointer-events: auto;
}

.compare-float-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 14rpx 16rpx 14rpx 22rpx;
	border-radius: 999rpx;
	border: 1rpx solid #eceef2;
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	box-shadow: 0 12rpx 32rpx rgba(0, 0, 0, 0.08);
}

.compare-float-bar__left {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.compare-float-bar__count {
	flex-shrink: 0;
	padding: 4rpx 14rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.compare-float-bar__names {
	flex: 1;
	min-width: 0;
	color: #1d2129;
	font-size: 25rpx;
	font-weight: 500;
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.compare-float-bar__clear {
	flex-shrink: 0;
	width: 44rpx;
	height: 44rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: #f2f3f5;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
}

.compare-float-bar__clear::after {
	border: 0;
}

.compare-float-bar__cta {
	flex-shrink: 0;
	height: 64rpx;
	margin: 0;
	padding: 0 28rpx;
	border: 0;
	border-radius: 999rpx;
	background: #e5e6eb;
	color: #86909c;
	font-size: 25rpx;
	font-weight: 600;
	line-height: 64rpx;
	white-space: nowrap;
	transition:
		background-color 160ms ease,
		color 160ms ease,
		transform 120ms ease;
}

.compare-float-bar__cta::after {
	border: 0;
}

.compare-float-bar__cta.is-ready {
	background: #1e4d3b;
	color: #ffffff;
}

.compare-float-bar__cta.is-ready:active {
	transform: scale(0.97);
}
</style>
