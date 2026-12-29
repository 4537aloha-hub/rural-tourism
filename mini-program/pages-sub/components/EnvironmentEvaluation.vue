<script setup lang="ts">
import { computed, ref } from 'vue';
import type { EnvironmentScore, Village } from '../../types/tourism';
import {
	environmentDimensions,
	environmentView,
	scoreText,
} from '../../utils/environmentPresentation';
import { validRecordDate } from '../../utils/scoreDisplay';
import ScoreBars from './ScoreBars.vue';
import RuiButton from '../../components/design-system/RuiButton.vue';
import RuiIcon from '../../components/design-system/RuiIcon.vue';
import RuiSectionHeader from '../../components/design-system/RuiSectionHeader.vue';
import RuiTag from '../../components/design-system/RuiTag.vue';

const props = withDefaults(
	defineProps<{
		village: Village;
		record: EnvironmentScore;
		historical?: boolean;
		showHeading?: boolean;
	}>(),
	{ historical: false, showHeading: true },
);
const expanded = ref(false);
const model = computed(() => environmentView(props.village, props.record));
const availableRows = computed(() => model.value.rows.filter((row) => row.score !== null));
const missingRows = computed(() => model.value.rows.filter((row) => row.score === null));
const allMissing = computed(
	() => availableRows.value.length === 0 && model.value.metrics.length === 0,
);
const hasRecordDate = computed(() => validRecordDate(props.record.recordDate));
const hasSource = computed(() => {
	const source = model.value.source.trim();
	return !!source && !['未提供', '暂无评价记录', '暂无数据', '未知'].includes(source);
});
const sourceText = computed(() => {
	if (model.value.blocked) return '演示来源已隔离';
	return hasSource.value ? model.value.source : '未提供';
});
const emptyText = computed(() =>
	model.value.blocked
		? '演示评价已隔离，不能作为本村的生态评价依据。'
		: props.historical
			? '这条历史记录没有可展示的生态指标。'
			: '该乡村的生态评价资料尚未收录。',
);
const methodologyRows = computed(() =>
	environmentDimensions.map((dimension) => {
		const row = model.value.rows.find((item) => item.key === dimension.key);
		return { ...dimension, label: row?.label ?? dimension.key, weight: row?.weight };
	}),
);
function copySource(value: string) {
	uni.setClipboardData({
		data: value,
		fail: () => uni.showToast({ title: '复制失败，请重试', icon: 'none' }),
	});
}
</script>

<template>
	<view class="environment-evaluation" :class="{ 'is-historical': historical }">
		<RuiSectionHeader
			v-if="showHeading"
			:title="historical ? '历史评价详情' : '生态评价详情'"
			:description="historical ? '历史记录仅供查阅，不代表当前评价。' : ''"
			icon="ecology"
		/>

		<view v-if="allMissing" class="evaluation-empty" role="status">
			<image
				class="evaluation-empty__illustration"
				src="/static/ui/illustrations/empty-ecology.png"
				mode="aspectFit"
				alt=""
				aria-hidden="true"
			/>
			<text class="evaluation-empty__title">暂无生态评价</text>
			<text class="evaluation-empty__copy">{{ emptyText }}</text>
		</view>

		<template v-else>
			<view
				class="evaluation-score"
				:class="{ 'evaluation-score--unavailable': model.total === null }"
			>
				<view class="evaluation-score__top">
					<text class="evaluation-score__label">综合生态评分</text>
					<RuiTag
						v-if="
							model.blocked ||
							props.record.sourceType === 'demo' ||
							model.sourcePending
						"
						:tone="model.sourcePending ? 'warning' : 'neutral'"
					>
						{{ model.badge }}
					</RuiTag>
					<RuiTag v-else-if="model.level && model.total !== null" tone="success">
						{{ model.level }}
					</RuiTag>
				</view>
				<view v-if="model.total !== null" class="evaluation-score__number-row">
					<text class="evaluation-score__number">{{ scoreText(model.total) }}</text>
					<text class="evaluation-score__scale">/ 100</text>
				</view>
				<text v-else class="evaluation-score__missing">暂无综合评分</text>
				<text class="evaluation-score__note">
					{{
						model.total === null
							? availableRows.length
								? '当前仅收录部分生态指标，暂未形成综合评价。'
								: '当前记录未形成可展示的综合评分。'
							: model.notice
					}}
				</text>
				<view v-if="hasRecordDate || hasSource" class="evaluation-score__metadata">
					<text v-if="hasRecordDate">评价时间 {{ model.date }}</text>
					<text v-if="hasSource">来源 {{ sourceText }}</text>
				</view>
			</view>

			<view v-if="availableRows.length" class="evaluation-metrics">
				<view class="evaluation-section-heading">
					<text class="evaluation-section-heading__title">已收录指标</text>
					<text class="evaluation-section-heading__meta"
						>{{ availableRows.length }} 项 · 分数 / 100</text
					>
				</view>
				<ScoreBars :rows="availableRows" />
			</view>
			<view v-if="missingRows.length" class="evaluation-missing">
				<text class="evaluation-missing__label">暂未收录</text>
				<text class="evaluation-missing__items">{{
					missingRows.map((row) => row.label).join('、')
				}}</text>
				<text class="evaluation-missing__note">缺失指标不会按 0 分补齐。</text>
			</view>
		</template>

		<view class="evaluation-disclosure">
			<RuiButton
				class="evaluation-disclosure__button"
				variant="text"
				size="compact"
				:aria-expanded="expanded"
				@click="expanded = !expanded"
			>
				<template #icon>
					<RuiIcon name="ecology" size="small" tone="brand" />
				</template>
				{{ expanded ? '收起评价依据与资料' : '了解评价依据与资料' }}
			</RuiButton>
			<view v-if="expanded" class="evaluation-basis">
				<view class="basis-intro">
					<text class="basis-intro__title">评价体系</text>
					<text class="basis-intro__copy">{{ model.ruleNotice }}</text>
					<text v-if="model.total !== null" class="basis-intro__copy">
						{{ model.levelExplanation }}
					</text>
					<text class="basis-intro__disclaimer"
						>综合空气质量、水环境、土壤状况、生态植被、垃圾治理与农业面源六个维度进行评价。</text
					>
					<view class="basis-meta">
						<text>记录方式：{{ model.mode }}</text>
						<text>规则版本：{{ model.rule }}</text>
						<text v-if="model.total !== null"
							>判级原始总分：{{ model.gradingValue }}</text
						>
					</view>
				</view>

				<view class="basis-dimensions">
					<text class="basis-section-title">评价维度</text>
					<view
						v-for="dimension in methodologyRows"
						:key="dimension.key"
						class="basis-dimension"
					>
						<view class="basis-dimension__top">
							<text class="basis-dimension__name">{{ dimension.label }}</text>
							<text
								v-if="dimension.weight !== undefined"
								class="basis-dimension__weight"
							>
								权重 {{ (dimension.weight * 100).toFixed(0) }}%
							</text>
						</view>
						<text class="basis-dimension__meaning">{{ dimension.meaning }}</text>
					</view>
				</view>

				<view class="basis-sources">
					<text class="basis-section-title">数据来源与指标资料</text>
					<text v-if="!model.metrics.length" class="basis-empty"
						>当前记录未提供可展开的原始指标资料。</text
					>
					<view v-for="metric in model.metrics" :key="metric.key" class="metric-evidence">
						<view class="metric-evidence__heading">
							<text class="metric-evidence__title">{{ metric.label }}</text>
							<RuiTag tone="neutral">{{ metric.dimension }}</RuiTag>
						</view>
						<text class="metric-evidence__line"
							>原始指标：{{ metric.value
							}}{{ metric.unit ? ` ${metric.unit}` : '' }}</text
						>
						<text class="metric-evidence__line"
							>标准化分数：{{ scoreText(metric.score) }} ·
							{{ metric.direction }}</text
						>
						<text class="metric-evidence__line">评价依据：{{ metric.basis }}</text>
						<view class="metric-evidence__source">
							<text>资料来源：{{ metric.evidence.publisher }}</text>
							<text>资料名称：{{ metric.evidence.material }}</text>
							<text>统计时间：{{ metric.evidence.time }}</text>
							<text>空间范围：{{ metric.evidence.scope }}</text>
							<text
								>来源状态：{{ metric.evidence.verification
								}}<template v-if="metric.evidence.verifiedOn !== '未提供'">
									· {{ metric.evidence.verifiedOn }}</template
								></text
							>
							<RuiButton
								v-if="metric.evidence.link"
								variant="text"
								size="compact"
								class="metric-evidence__copy-link"
								@click="copySource(metric.evidence.link)"
							>
								<template #icon><RuiIcon name="resource" size="small" /></template>
								复制原文链接
							</RuiButton>
							<text v-else class="metric-evidence__no-link">未提供公开原文链接</text>
						</view>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.environment-evaluation {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	color: ds.rui-color(text-primary);
}
.evaluation-empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 32rpx 20rpx 24rpx;
	text-align: center;
}
.evaluation-empty__illustration {
	width: 184rpx;
	height: 148rpx;
	margin-bottom: 8rpx;
}
.evaluation-empty__title {
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, card-title);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
}
.evaluation-empty__copy {
	max-width: 520rpx;
	margin-top: 8rpx;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.evaluation-score {
	box-sizing: border-box;
	margin-top: 24rpx;
	padding: 24rpx;
	border-radius: map.get(ds.$rui-radii-rpx, control);
	background: ds.rui-color(background);
}
.evaluation-score__top,
.evaluation-score__number-row,
.evaluation-score__metadata,
.evaluation-section-heading,
.basis-dimension__top,
.metric-evidence__heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	min-width: 0;
}
.evaluation-score__label {
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
}
.evaluation-score__number-row {
	justify-content: flex-start;
	align-items: baseline;
	margin-top: 12rpx;
}
.evaluation-score__number {
	color: ds.rui-color(brand);
	font-size: 60rpx;
	font-weight: map.get(ds.$rui-font-weights, bold);
	line-height: 1.15;
	font-variant-numeric: tabular-nums;
}
.evaluation-score__scale {
	color: ds.rui-color(text-muted);
	font-size: map.get(ds.$rui-font-sizes-rpx, label);
}
.evaluation-score__missing {
	display: block;
	margin-top: 14rpx;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, card-title);
	font-weight: map.get(ds.$rui-font-weights, semibold);
}
.evaluation-score__note,
.evaluation-score__metadata {
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.evaluation-score__note {
	display: block;
	margin-top: 8rpx;
}
.evaluation-score__metadata {
	justify-content: flex-start;
	flex-wrap: wrap;
	margin-top: 16rpx;
	padding-top: 14rpx;
	border-top: 1rpx solid ds.rui-color(border);
}
.evaluation-score__metadata text + text::before {
	content: '·';
	margin: 0 10rpx;
	color: ds.rui-color(text-muted);
}
.evaluation-metrics {
	margin-top: 28rpx;
}
.evaluation-section-heading {
	margin-bottom: 4rpx;
}
.evaluation-section-heading__title,
.basis-section-title {
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
}
.evaluation-section-heading__meta {
	color: ds.rui-color(text-muted);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
}
.evaluation-missing {
	margin-top: 12rpx;
	padding: 18rpx 20rpx;
	border-radius: map.get(ds.$rui-radii-rpx, small);
	background: ds.rui-color(background);
}
.evaluation-missing__label,
.evaluation-missing__items,
.evaluation-missing__note {
	display: block;
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.evaluation-missing__label {
	color: ds.rui-color(text-primary);
	font-weight: map.get(ds.$rui-font-weights, medium);
}
.evaluation-missing__items,
.evaluation-missing__note {
	margin-top: 4rpx;
	color: ds.rui-color(text-secondary);
}
.evaluation-missing__note {
	color: ds.rui-color(text-muted);
}
.evaluation-disclosure {
	margin-top: 16rpx;
	border-top: 1rpx solid ds.rui-color(border);
}
.evaluation-disclosure__button {
	min-height: 80rpx;
	margin: 0;
	padding-left: 0;
}
.evaluation-basis {
	padding: 4rpx 0 8rpx;
}
.basis-intro {
	padding: 20rpx;
	border-radius: map.get(ds.$rui-radii-rpx, small);
	background: ds.rui-color(background);
}
.basis-intro__title,
.basis-intro__copy,
.basis-intro__disclaimer {
	display: block;
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.basis-intro__title {
	margin-bottom: 8rpx;
	color: ds.rui-color(text-primary);
	font-weight: map.get(ds.$rui-font-weights, semibold);
}
.basis-intro__copy {
	margin-top: 6rpx;
	color: ds.rui-color(text-secondary);
}
.basis-intro__disclaimer {
	margin-top: 12rpx;
	color: ds.rui-color(warning);
}
.basis-meta {
	display: flex;
	flex-direction: column;
	gap: 6rpx;
	margin-top: 14rpx;
	padding-top: 12rpx;
	border-top: 1rpx solid ds.rui-color(border);
	color: ds.rui-color(text-muted);
	font-size: map.get(ds.$rui-font-sizes-rpx, label);
	line-height: map.get(ds.$rui-line-heights, body);
}
.basis-dimensions,
.basis-sources {
	margin-top: 24rpx;
}
.basis-section-title {
	display: block;
	margin-bottom: 8rpx;
}
.basis-dimension {
	padding: 14rpx 0;
	border-bottom: 1rpx solid ds.rui-color(border);
}
.basis-dimension__name {
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	font-weight: map.get(ds.$rui-font-weights, medium);
}
.basis-dimension__weight,
.basis-dimension__meaning,
.basis-empty {
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, label);
	line-height: map.get(ds.$rui-line-heights, body);
}
.basis-dimension__meaning {
	display: block;
	margin-top: 6rpx;
	overflow-wrap: anywhere;
}
.basis-empty {
	display: block;
	margin: 10rpx 0;
}
.metric-evidence {
	padding: 18rpx 0;
	border-bottom: 1rpx solid ds.rui-color(border);
}
.metric-evidence__heading {
	justify-content: flex-start;
	flex-wrap: wrap;
}
.metric-evidence__title {
	min-width: 0;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	overflow-wrap: anywhere;
}
.metric-evidence__line,
.metric-evidence__source text,
.metric-evidence__no-link {
	display: block;
	margin-top: 6rpx;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, label);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.metric-evidence__source {
	margin-top: 10rpx;
	padding-top: 10rpx;
	border-top: 1rpx dashed ds.rui-color(border);
}
.metric-evidence__copy-link {
	margin: 8rpx 0 0;
	padding-left: 0;
}
.metric-evidence__no-link {
	color: ds.rui-color(text-muted);
}
@media (max-width: 360px) {
	.evaluation-score {
		padding: 20rpx;
	}
	.evaluation-score__number {
		font-size: 54rpx;
	}
}
</style>
