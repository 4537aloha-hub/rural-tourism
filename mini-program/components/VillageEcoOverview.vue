<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Village } from '../types/tourism';
import { environmentView } from '../utils/environmentPresentation';
import { displayScore } from '../utils/scoreDisplay';
import { coreEnvironmentRows } from '../utils/villageDetailPresentation';
import EnvironmentEvaluation from './EnvironmentEvaluation.vue';
import EnvironmentHistory from './EnvironmentHistory.vue';

const props = defineProps<{ village: Village }>();
const expanded = ref(false);
const model = computed(() => environmentView(props.village, props.village.environment));
const rows = computed(() => coreEnvironmentRows(props.village));
const scoreText = computed(() =>
	model.value.total === null ? '数据不足' : displayScore(model.value.total, 1),
);
const levelTone = computed(() => {
	const tones: Record<string, string> = {
		优秀: 'excellent',
		良好: 'good',
		一般: 'fair',
		较差: 'poor',
		差: 'bad',
	};
	return tones[model.value.level] ?? 'missing';
});
const shortNotice = computed(() => {
	if (model.value.blocked) return '演示评分与真实评价分开展示';
	if (model.value.total === null) return '缺失维度不按 0 分补齐';
	if (props.village.environment.sourceType === 'demo') return '演示数据，不代表真实环境';
	if (model.value.sourcePending) return '来源待核实，不代表权威监测';
	return '评价结果来自现有记录，非实时监测';
});
</script>

<template>
	<view class="eco-card">
		<view class="eco-heading">
			<view class="eco-title-group">
				<image class="eco-leaf" src="/static/discovery/leaf.png" mode="aspectFit" />
				<text class="eco-title">生态评价</text>
			</view>
			<text class="eco-badge" :class="`tone-${levelTone}`">{{ model.badge }}</text>
		</view>

		<view class="eco-score-row">
			<text class="eco-score" :class="{ insufficient: model.total === null }">{{
				scoreText
			}}</text>
			<text v-if="model.total !== null" class="eco-scale">/ 100</text>
			<text v-if="model.level" class="eco-level" :class="`tone-${levelTone}`">{{
				model.level
			}}</text>
		</view>

		<view v-if="rows.length" class="eco-metrics">
			<view v-for="row in rows" :key="row.key" class="eco-metric">
				<view class="metric-labels">
					<text class="metric-name">{{ row.label }}</text>
					<text class="metric-score">{{ displayScore(row.score, 1) }}</text>
				</view>
				<view class="metric-track">
					<view class="metric-fill" :style="{ width: `${row.score}%` }" />
				</view>
			</view>
		</view>
		<text v-else class="eco-empty">暂无可展示的有效分项</text>
		<text class="eco-notice">{{ shortNotice }}</text>

		<button class="eco-expand" @click="expanded = !expanded">
			{{ expanded ? '收起完整评价与来源' : '查看完整六维评价与数据来源' }}
			<text class="expand-arrow">{{ expanded ? '⌃' : '›' }}</text>
		</button>
		<view v-if="expanded" class="eco-details">
			<EnvironmentEvaluation :village="village" :record="village.environment" />
			<EnvironmentHistory :village="village" />
		</view>
	</view>
</template>

<style scoped lang="scss">
@use '../styles/tokens' as t;

.eco-card {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
	padding: 28rpx;
	border: 1rpx solid t.$color-border;
	border-radius: t.$radius-card;
	background: t.$color-surface;
}
.eco-heading,
.eco-title-group,
.eco-score-row,
.metric-labels {
	display: flex;
	align-items: center;
}
.eco-heading,
.metric-labels {
	justify-content: space-between;
}
.eco-title-group {
	gap: 16rpx;
}
.eco-leaf {
	width: 48rpx;
	height: 48rpx;
}
.eco-title {
	font-size: 34rpx;
	font-weight: 600;
	color: t.$color-text;
}
.eco-badge,
.eco-level {
	padding: 8rpx 18rpx;
	border-radius: 10rpx;
	background: t.$color-surface-soft;
	color: t.$color-primary;
	font-size: 23rpx;
	font-weight: 600;
}
.eco-score-row {
	gap: 12rpx;
	min-width: 0;
	min-height: 104rpx;
	margin-top: 8rpx;
}
.eco-score {
	color: t.$color-primary;
	font-size: 76rpx;
	font-weight: 650;
	line-height: 1.1;
	font-variant-numeric: tabular-nums;
}
.eco-score.insufficient {
	font-size: 38rpx;
	font-weight: 600;
}
.eco-scale {
	align-self: flex-end;
	padding-bottom: 12rpx;
	color: t.$color-text-secondary;
	font-size: 27rpx;
}
.eco-level {
	margin-left: auto;
}
.tone-excellent {
	background: rgba(49, 93, 68, 0.1);
	color: t.$eco-excellent;
}
.tone-good {
	background: rgba(113, 145, 78, 0.12);
	color: t.$eco-good;
}
.tone-fair {
	background: rgba(178, 146, 69, 0.13);
	color: t.$eco-fair;
}
.tone-poor {
	background: rgba(172, 105, 81, 0.12);
	color: t.$eco-poor;
}
.tone-bad {
	background: rgba(162, 75, 75, 0.1);
	color: t.$eco-bad;
}
.tone-missing {
	background: t.$color-disabled;
	color: t.$color-text-muted;
}
.eco-metrics {
	display: flex;
	width: 100%;
	min-width: 0;
	flex-wrap: wrap;
	margin: 4rpx -10rpx 0;
}
.eco-metric {
	width: 50%;
	min-width: 0;
	box-sizing: border-box;
	padding: 12rpx 10rpx;
}
.metric-labels {
	gap: 12rpx;
	color: t.$color-text-secondary;
	font-size: 23rpx;
}
.metric-name {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.metric-score {
	flex-shrink: 0;
	color: t.$color-text;
	font-variant-numeric: tabular-nums;
}
.metric-track {
	height: 12rpx;
	margin-top: 12rpx;
	border-radius: 20rpx;
	background: t.$color-surface-soft;
	overflow: hidden;
}
.metric-fill {
	height: 100%;
	border-radius: inherit;
	background: t.$color-sage;
}
.eco-empty,
.eco-notice {
	display: block;
	color: t.$color-text-secondary;
	font-size: 22rpx;
	line-height: 1.6;
}
.eco-notice {
	margin-top: 10rpx;
}
.eco-expand {
	width: 100%;
	margin-top: 18rpx;
	padding: 18rpx 0 0;
	border: 0;
	border-top: 1rpx solid t.$color-border;
	border-radius: 0;
	background: transparent;
	color: t.$color-primary;
	font-size: 24rpx;
	line-height: 1.6;
	text-align: left;
}
.eco-expand::after {
	border: 0;
}
.expand-arrow {
	float: right;
	font-size: 30rpx;
}
.eco-details {
	margin-top: 22rpx;
	padding-top: 22rpx;
	border-top: 1rpx solid t.$color-border;
}
</style>
