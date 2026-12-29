<script setup lang="ts">
import { computed } from 'vue';
import type { RuiEcoMetricDisplay } from '../../utils/ui-components/types';
import { validRuiDisplayScore, visibleRuiEcoMetrics } from '../../utils/ui-components/presentation';
import RuiButton from './RuiButton.vue';
import RuiIcon from './RuiIcon.vue';
import RuiSkeleton from './RuiSkeleton.vue';
import RuiTag from './RuiTag.vue';

const props = withDefaults(
	defineProps<{
		status: 'complete' | 'partial' | 'empty' | 'loading' | 'error';
		score?: number | null;
		grade?: string | null;
		metrics?: readonly RuiEcoMetricDisplay[];
		sourceLabel?: string;
		note?: string;
		errorText?: string;
		detailsLabel?: string;
		retryLabel?: string;
		illustrationRoot?: string;
	}>(),
	{
		score: null,
		grade: '',
		metrics: () => [],
		sourceLabel: '',
		note: '',
		errorText: '当前生态评价暂时无法加载，请稍后重试。',
		detailsLabel: '查看生态评价明细',
		retryLabel: '重新加载',
		illustrationRoot: '/static/ui/illustrations',
	},
);
const emit = defineEmits<{ details: []; retry: [] }>();
const score = computed(() => validRuiDisplayScore(props.score));
const metrics = computed(() => visibleRuiEcoMetrics(props.metrics));
function metricToneClass(value: number): string {
	if (value >= 90) return 'is-excellent';
	if (value >= 80) return 'is-good';
	if (value >= 70) return 'is-fair';
	if (value >= 60) return 'is-poor';
	return 'is-bad';
}
const gradeTone = computed<'success' | 'warning' | 'error'>(() => {
	if (score.value === null || score.value >= 80) return 'success';
	if (score.value >= 60) return 'warning';
	return 'error';
});
const illustration = computed(() =>
	props.status === 'empty'
		? `${props.illustrationRoot.replace(/\/$/, '')}/empty-ecology.png`
		: '',
);
</script>

<template>
	<view
		class="rui-ecology-card"
		:class="`rui-ecology-card--${status}`"
		:aria-busy="status === 'loading'"
	>
		<view class="rui-ecology-card__heading">
			<view class="rui-ecology-card__title">
				<RuiIcon name="ecology" size="medium" />
				<text>生态评价</text>
			</view>
			<RuiButton
				v-if="status === 'empty' && detailsLabel"
				variant="text"
				size="compact"
				@click="emit('details')"
				>{{ detailsLabel }}</RuiButton
			>
			<RuiTag v-else-if="sourceLabel" tone="neutral">{{ sourceLabel }}</RuiTag>
		</view>
		<RuiSkeleton v-if="status === 'loading'" variant="lines" />
		<view
			v-else-if="status === 'error' || status === 'empty'"
			class="rui-ecology-card__state"
			role="status"
		>
			<image
				v-if="illustration"
				class="rui-ecology-card__illustration"
				:src="illustration"
				mode="aspectFit"
				alt=""
			/>
			<view class="rui-ecology-card__state-copy">
				<text class="rui-ecology-card__state-title">{{
					status === 'error' ? '暂时无法加载评价' : '暂无生态评价'
				}}</text>
				<text class="rui-ecology-card__note">{{
					status === 'error' ? errorText : note || '该乡村的生态评价资料尚未收录。'
				}}</text>
			</view>
			<RuiButton
				v-if="status === 'error'"
				variant="secondary"
				size="compact"
				@click="emit('retry')"
				>{{ retryLabel }}</RuiButton
			>
		</view>
		<view v-else class="rui-ecology-card__content">
			<view class="rui-ecology-card__score-block">
				<text v-if="score !== null" class="rui-ecology-card__score">{{
					score.toFixed(1)
				}}</text>
				<text v-else class="rui-ecology-card__score-missing">综合评分暂不可用</text>
				<text class="rui-ecology-card__score-caption">{{
					score !== null ? '综合评分 / 100' : '缺失指标不按 0 分处理'
				}}</text>
				<RuiTag v-if="grade && score !== null" :tone="gradeTone">{{ grade }}</RuiTag>
			</view>
			<view v-if="metrics.length" class="rui-ecology-card__metrics">
				<view v-for="metric in metrics" :key="metric.key" class="rui-ecology-card__metric">
					<text class="rui-ecology-card__metric-label">{{ metric.label }}</text>
					<view
						class="rui-ecology-card__track"
						role="img"
						:aria-label="`${metric.label} ${metric.score} 分`"
					>
						<view
							class="rui-ecology-card__fill"
							:class="metricToneClass(metric.score)"
							:style="{ width: `${metric.score}%` }"
						/>
					</view>
					<text class="rui-ecology-card__metric-value">{{
						metric.score.toFixed(0)
					}}</text>
				</view>
			</view>
			<text v-if="status === 'partial'" class="rui-ecology-card__note">{{
				note || '部分评价指标暂缺，缺失项不按零分处理。'
			}}</text>
			<text v-else-if="note" class="rui-ecology-card__note">{{ note }}</text>
			<RuiButton
				v-if="detailsLabel"
				class="rui-ecology-card__details"
				variant="text"
				size="compact"
				@click="emit('details')"
				>{{ detailsLabel }}</RuiButton
			>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-ecology-card {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	padding: 28rpx;
	border: 1rpx solid ds.$rui-hairline;
	border-radius: 28rpx;
	background: ds.rui-color(surface);
	box-shadow: map.get(ds.$rui-shadows, card);
}
.rui-ecology-card__heading,
.rui-ecology-card__title {
	display: flex;
	align-items: center;
	gap: 12rpx;
}
.rui-ecology-card__heading {
	justify-content: space-between;
	min-width: 0;
}
.rui-ecology-card__title {
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, section-title);
	font-weight: map.get(ds.$rui-font-weights, semibold);
}
.rui-ecology-card__content {
	display: grid;
	grid-template-columns: minmax(170rpx, 0.75fr) minmax(0, 1.25fr);
	gap: 20rpx;
	margin-top: 20rpx;
}
.rui-ecology-card__score-block {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	min-width: 0;
	padding: 16rpx 16rpx;
	border-radius: 20rpx;
	background: linear-gradient(160deg, rgba(120, 150, 111, 0.1) 0%, rgba(247, 248, 242, 0.85) 100%);
	text-align: center;
}
.rui-ecology-card__score {
	color: ds.rui-color(brand);
	font-size: 52rpx;
	font-weight: map.get(ds.$rui-font-weights, bold);
	line-height: 1.08;
	font-variant-numeric: tabular-nums;
}
.rui-ecology-card__score-missing {
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: 1.4;
}
.rui-ecology-card__score-caption,
.rui-ecology-card__note,
.rui-ecology-card__source {
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.rui-ecology-card__note {
	grid-column: 1 / -1;
}
.rui-ecology-card__metrics {
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 16rpx;
	min-width: 0;
}
.rui-ecology-card__metric {
	display: grid;
	grid-template-columns: minmax(90rpx, 0.8fr) minmax(70rpx, 1.2fr) 48rpx;
	align-items: center;
	gap: 10rpx;
	min-width: 0;
}
.rui-ecology-card__metric-label {
	min-width: 0;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: 1.3;
	overflow-wrap: anywhere;
}
.rui-ecology-card__track {
	height: 14rpx;
	overflow: hidden;
	border-radius: 999rpx;
	background: #edf0e8;
}
.rui-ecology-card__fill {
	height: 100%;
	border-radius: 999rpx;
	background: ds.rui-color(secondary);
}
.rui-ecology-card__fill.is-excellent {
	background: ds.rui-color(eco-excellent);
}
.rui-ecology-card__fill.is-good {
	background: ds.rui-color(eco-good);
}
.rui-ecology-card__fill.is-fair {
	background: ds.rui-color(eco-fair);
}
.rui-ecology-card__fill.is-poor {
	background: ds.rui-color(eco-poor);
}
.rui-ecology-card__fill.is-bad {
	background: ds.rui-color(eco-bad);
}
.rui-ecology-card__metric-value {
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	text-align: right;
	font-variant-numeric: tabular-nums;
}
.rui-ecology-card__state {
	display: flex;
	align-items: center;
	justify-content: flex-start;
	gap: 20rpx;
	margin-top: 16rpx;
	padding: 0;
}
.rui-ecology-card--empty .rui-ecology-card__state {
	justify-content: flex-start;
}
.rui-ecology-card--error .rui-ecology-card__state {
	padding: 16rpx;
	border-radius: 16rpx;
	background: ds.rui-color(background);
}
.rui-ecology-card__illustration {
	flex: none;
	width: 112rpx;
	height: 112rpx;
}
.rui-ecology-card__state-copy {
	flex: 1;
	min-width: 0;
}
.rui-ecology-card__state-title {
	display: block;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
}
.rui-ecology-card__note {
	display: block;
	margin-top: 8rpx;
}
.rui-ecology-card__source {
	grid-column: 1/-1;
}
.rui-ecology-card__details {
	grid-column: 1/-1;
	justify-self: start;
	min-height: 72rpx;
	margin-top: 4rpx;
}
.rui-ecology-card--partial .rui-ecology-card__score-block {
	justify-content: flex-start;
	padding-top: 12rpx;
}
@media (max-width: 360px) {
	.rui-ecology-card__content {
		grid-template-columns: minmax(0, 1fr);
	}
	.rui-ecology-card__score-block {
		border-right: 0;
		border-bottom: 1rpx solid ds.rui-color(border);
		padding: 0 0 16rpx;
	}
}
</style>
