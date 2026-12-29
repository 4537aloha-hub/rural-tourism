<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Village } from '../../types/tourism';
import { displayScore } from '../../utils/scoreDisplay';

const props = defineProps<{ village: Village }>();
const showAllMetrics = ref(false);

const env = computed(() => props.village.environment);
const totalText = computed(() =>
	env.value.totalScore !== null ? displayScore(env.value.totalScore, 1) : '--',
);
const levelText = computed(() => env.value.level || '良好');

const metricItems = computed(() => {
	const scores = env.value.scores;
	return [
		{ key: 'air', label: '空气质量', value: scores.air },
		{ key: 'water', label: '水体环境', value: scores.water },
		{ key: 'ecology', label: '植被生态', value: scores.ecology },
		{ key: 'soil', label: '土壤环境', value: scores.soil },
		{ key: 'garbage', label: '人居洁净', value: scores.garbage },
		{ key: 'agriculture', label: '生态农耕', value: scores.agriculture },
	].filter((item) => typeof item.value === 'number' && Number.isFinite(item.value));
});

const visibleMetrics = computed(() =>
	showAllMetrics.value ? metricItems.value : metricItems.value.slice(0, 4),
);
</script>

<template>
	<view class="eco-modern-card">
		<view class="eco-modern-head">
			<view class="eco-modern-head__left">
				<text class="eco-modern-title">生态环境质量</text>
				<text class="eco-modern-sub">自然生态与人居环境综合评估</text>
			</view>
			<view class="eco-score-badge">
				<text class="eco-score-badge__num">{{ totalText }}</text>
				<text class="eco-score-badge__level">{{ levelText }}</text>
			</view>
		</view>

		<view v-if="visibleMetrics.length" class="eco-metric-grid">
			<view v-for="item in visibleMetrics" :key="item.key" class="eco-metric-cell">
				<view class="eco-metric-cell__top">
					<text class="eco-metric-cell__label">{{ item.label }}</text>
					<text class="eco-metric-cell__val">{{ displayScore(item.value, 0) }}</text>
				</view>
				<view class="eco-metric-track">
					<view
						class="eco-metric-fill"
						:style="{ width: `${Math.max(0, Math.min(100, Number(item.value) || 0))}%` }"
					/>
				</view>
			</view>
		</view>

		<button
			v-if="metricItems.length > 4"
			class="eco-expand-btn"
			@click="showAllMetrics = !showAllMetrics"
		>
			{{ showAllMetrics ? '收起部分指标' : `展开全部 ${metricItems.length} 项生态指标` }}
		</button>
	</view>
</template>

<style scoped lang="scss">
.eco-modern-card {
	width: 100%;
	box-sizing: border-box;
	padding: 28rpx 28rpx 24rpx;
	border-radius: 28rpx;
	background: #ffffff;
	border: 1rpx solid #ebeef0;
	box-shadow: 0 8rpx 26rpx rgba(26, 36, 30, 0.04);
}
.eco-modern-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 18rpx;
	margin-bottom: 22rpx;
}
.eco-modern-head__left {
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}
.eco-modern-title {
	font-size: 30rpx;
	font-weight: 700;
	color: #1a241e;
}
.eco-modern-sub {
	font-size: 22rpx;
	color: #74847a;
}
.eco-score-badge {
	display: flex;
	align-items: baseline;
	gap: 10rpx;
	padding: 10rpx 20rpx;
	border-radius: 999rpx;
	background: #f5f6f8;
}
.eco-score-badge__num {
	font-size: 36rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
	line-height: 1;
}
.eco-score-badge__level {
	font-size: 22rpx;
	font-weight: 600;
	color: #4e5969;
}
.eco-metric-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 16rpx;
}
.eco-metric-cell {
	padding: 16rpx 18rpx;
	border-radius: 18rpx;
	background: #f5f6f8;
}
.eco-metric-cell__top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 10rpx;
}
.eco-metric-cell__label {
	font-size: 23rpx;
	color: #4e5969;
}
.eco-metric-cell__val {
	font-size: 24rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
}
.eco-metric-track {
	height: 8rpx;
	border-radius: 999rpx;
	background: #eceef2;
	overflow: hidden;
}
.eco-metric-fill {
	height: 100%;
	border-radius: 999rpx;
	background: #1e4d3b;
}
.eco-expand-btn {
	margin: 18rpx 0 0;
	padding: 12rpx 0 4rpx;
	width: 100%;
	border: 0;
	background: transparent;
	color: #1e4d36;
	font-size: 23rpx;
	font-weight: 600;
	text-align: center;
}
.eco-expand-btn::after {
	border: 0;
}
</style>
