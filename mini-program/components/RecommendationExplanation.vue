<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Preferences, Recommendation, Village } from '../types/tourism';
import { ecologyExplanation, explainRecommendation } from '../utils/recommendationExplanation';
import DetailLineIcon from './DetailLineIcon.vue';

const props = defineProps<{
	village?: Village | null;
	recommendation?: Recommendation | null;
	preferences?: Preferences | null;
	concise?: boolean;
	hideTopSummary?: boolean;
}>();

const expanded = ref(false);
const panelMounted = ref(false);
const panelOpen = ref(false);
const barsFilled = ref(false);
let panelTimer: ReturnType<typeof setTimeout> | undefined;
let barTimer: ReturnType<typeof setTimeout> | undefined;

function clearTimers() {
	if (panelTimer !== undefined) {
		clearTimeout(panelTimer);
		panelTimer = undefined;
	}
	if (barTimer !== undefined) {
		clearTimeout(barTimer);
		barTimer = undefined;
	}
}

watch(
	expanded,
	(next) => {
		clearTimers();
		if (next) {
			panelMounted.value = true;
			barsFilled.value = false;
			panelTimer = setTimeout(() => {
				panelTimer = undefined;
				panelOpen.value = true;
			}, 16);
			barTimer = setTimeout(() => {
				barTimer = undefined;
				barsFilled.value = true;
			}, 110);
		} else {
			panelOpen.value = false;
			barsFilled.value = false;
			panelTimer = setTimeout(() => {
				panelTimer = undefined;
				panelMounted.value = false;
			}, 260);
		}
	},
	{ flush: 'sync' },
);

onUnmounted(clearTimers);

const model = computed(() =>
	explainRecommendation(props.village, props.recommendation, props.preferences),
);
const ecology = computed(() => ecologyExplanation(props.village, props.recommendation));
watch(
	() => [props.village?.id, props.recommendation],
	() => {
		clearTimers();
		expanded.value = false;
		panelOpen.value = false;
		panelMounted.value = false;
		barsFilled.value = false;
	},
);

function cleanScore(value: number | null | undefined, digits = 1): string {
	if (typeof value !== 'number' || !Number.isFinite(value)) return '--';
	return value.toFixed(digits);
}

// 统一与下方六维「生态综合分」数值保持一致
const alignedEcoScore = computed<number | null>(() => {
	const ecoRow = model.value.rows.find((row) => row.key === 'environment');
	if (typeof ecoRow?.score === 'number' && Number.isFinite(ecoRow.score)) return ecoRow.score;
	return ecology.value.score;
});

const ecoSummaryHint = computed(() => {
	if (props.village?.environment?.sourceType === 'demo') return '演示生态资料';
	return '';
});

function sanitizeReason(raw: string): string {
	return raw
		.replace(/[（(][^）)]*\d+(?:\.\d+)?\s*分[^）)]*[）)]/g, '')
		.replace(/(\d+\.\d{2,})/g, (match) => Number(match).toFixed(1))
		.trim();
}

const reasonTags = computed(() => {
	const tags: string[] = [];
	const pushUnique = (text: string) => {
		const clean = text.trim();
		if (!clean || tags.includes(clean)) return;
		tags.push(clean);
	};

	if (props.concise) {
		for (const tag of props.recommendation?.matchedTags ?? []) {
			if (tag) pushUnique(`${tag}偏好`);
		}
		if (alignedEcoScore.value !== null) {
			pushUnique(`生态 ${cleanScore(alignedEcoScore.value, 1)}`);
		}
		const cost = props.village?.averageCost;
		if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0) {
			pushUnique(`参考人均 ¥${Math.round(cost)}`);
		}
		if (!props.recommendation?.matchedTags?.length) {
			for (const reason of model.value.reasons.slice(0, 1)) {
				const clean = sanitizeReason(reason).replace(/^符合/, '').trim();
				if (clean && clean.length <= 24) pushUnique(clean);
			}
		}
		return tags.slice(0, 4);
	}

	for (const reason of model.value.reasons) {
		const clean = sanitizeReason(reason);
		if (clean && clean.length <= 24) pushUnique(clean);
	}
	if (!tags.length) {
		for (const tag of props.recommendation?.matchedTags ?? []) {
			if (tag) pushUnique(`符合${tag}偏好`);
		}
	}
	return tags.slice(0, 6);
});

function rowDelay(index: number): string {
	return `${Math.min(index * 35, 180)}ms`;
}
</script>
<template>
	<view class="recommendation-explanation" :class="{ concise }">
		<template v-if="model.available">
			<view v-if="!concise && !hideTopSummary" class="score-summary-card">
				<view class="score-summary-metrics">
					<view class="score-metric score-metric--primary">
						<text class="score-metric__label">综合推荐总分</text>
						<view class="score-metric__value-row">
							<text class="total">{{ cleanScore(model.total, 1) }}</text>
							<text class="total-unit">/ 100</text>
						</view>
					</view>
					<view class="score-metric-divider" aria-hidden="true" />
					<view class="score-metric score-metric--secondary">
						<text class="score-metric__label">生态</text>
						<text class="eco-score-value">{{ cleanScore(alignedEcoScore, 1) }}</text>
					</view>
				</view>
				<text v-if="ecoSummaryHint" class="score-summary-hint">{{ ecoSummaryHint }}</text>
			</view>
			<text v-if="concise && !hideTopSummary" class="concise-summary">{{ model.summary }}</text>
			<view v-if="recommendation?.ecoExperienceMatch" class="eco-match-note">
				<text class="eco-match-heading">
					生态体验匹配
					{{ recommendation.ecoExperienceMatch.isDemo ? ' · 演示依据' : '' }}
				</text>
				<text class="eco-match-reason">{{ recommendation.ecoExperienceMatch.reason }}</text>
			</view>
			<view v-if="reasonTags.length" class="reason-tag-row">
				<text v-for="tag in reasonTags" :key="tag" class="reason-tag">{{ tag }}</text>
			</view>
		</template>

		<!-- 柔和森系待完善空态 -->
		<view v-else class="pending-state">
			<view class="pending-state__head">
				<text class="pending-badge">综合评分待完善</text>
			</view>
			<text class="pending-desc">
				{{
					concise
						? '该村部分生态监测或人均费用仍在补充中，完善后将自动参与六维加权推荐评分。'
						: model.unavailable
				}}
			</text>
		</view>

		<!-- 折叠触发条：concise 卡片模式使用轻量左右交互条；弹窗模式使用完整圆角卡片行 -->
		<button
			v-if="concise"
			class="explanation-bar-toggle"
			:class="{ 'is-expanded': expanded }"
			:aria-expanded="expanded"
			@click.stop="expanded = !expanded"
		>
			<text class="explanation-bar-toggle__title">六维评分与权重拆解</text>
			<view class="explanation-bar-toggle__right">
				<text class="explanation-bar-toggle__action">{{ expanded ? '收起' : '展开' }}</text>
				<view class="toggle-arrow" :class="{ 'is-expanded': expanded }">
					<DetailLineIcon
						name="chevron-down"
						:size="24"
						color="#1E4D3B"
						:stroke-width="1.8"
					/>
				</view>
			</view>
		</button>
		<button
			v-else-if="model.available"
			class="explanation-toggle"
			:class="{ 'is-expanded': expanded }"
			:aria-expanded="expanded"
			@click.stop="expanded = !expanded"
		>
			<text class="explanation-toggle__title">{{
				expanded ? '收起六维评分拆解' : '查看六维评分拆解'
			}}</text>
			<view class="toggle-arrow" :class="{ 'is-expanded': expanded }">
				<DetailLineIcon name="chevron-down" :size="26" color="#6b7a71" :stroke-width="1.8" />
			</view>
		</button>

		<view v-if="panelMounted" class="collapse-wrap" :class="{ 'is-open': panelOpen }">
			<view class="collapse-inner">
				<view class="expanded">
					<template v-if="model.available">
						<view v-if="concise && !hideTopSummary" class="row-between concise-total">
							<text>本次推荐总分</text>
							<text class="concise-total__val">{{ cleanScore(model.total, 1) }} / 100</text>
						</view>
						<text v-if="!concise" class="section-label">六维评分与权重拆解</text>
						<view class="dimension-list">
							<view
								v-for="(row, index) in model.rows"
								:key="row.key"
								class="dimension-item"
								:class="{ 'is-visible': panelOpen }"
								:style="{ transitionDelay: panelOpen ? rowDelay(index) : '0ms' }"
							>
								<view class="dimension-item__head">
									<text class="dimension__label">{{ row.label }}</text>
									<text class="dimension__score">{{ cleanScore(row.score, 1) }}</text>
								</view>
								<view class="dimension__track">
									<view
										class="dimension__fill"
										:style="{
											width: barsFilled
												? `${Math.max(0, Math.min(100, Number(row.score) || 0))}%`
												: '0%',
											transitionDelay: barsFilled ? rowDelay(index) : '0ms',
										}"
									/>
								</view>
								<text class="dimension__meta"
									>权重 {{ row.weight === null ? '--' : (row.weight * 100).toFixed(0) + '%' }} ·
									贡献 {{ cleanScore(row.contribution, 1) }}</text
								>
							</view>
						</view>
					</template>
					<view v-else class="dimension-list">
						<text class="reason">{{ model.interest }}</text>
						<text class="reason">{{ model.budget }}</text>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.recommendation-explanation {
	color: #2f4b39;
	font-size: 24rpx;
	overflow-wrap: anywhere;
}
.score-summary-card {
	padding: 26rpx 28rpx 22rpx;
	border-radius: 24rpx;
	background: #f5f6f8;
	border: 0;
}
.score-summary-metrics {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 24rpx;
}
.score-metric {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
	min-width: 0;
}
.score-metric--primary {
	flex: 1;
}
.score-metric--secondary {
	align-items: flex-end;
	flex-shrink: 0;
}
.score-metric__label {
	font-size: 23rpx;
	font-weight: 500;
	color: #4f6659;
	line-height: 1.3;
}
.score-metric__value-row {
	display: flex;
	align-items: baseline;
	gap: 8rpx;
}
.total {
	font-size: 52rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
	line-height: 1;
	letter-spacing: -0.5rpx;
}
.total-unit {
	font-size: 24rpx;
	font-weight: 500;
	color: #6b7d72;
}
.score-metric-divider {
	width: 1rpx;
	height: 56rpx;
	background: #e5e6eb;
	align-self: center;
	flex-shrink: 0;
}
.eco-score-value {
	font-size: 36rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
	line-height: 1.05;
}
.score-summary-hint {
	display: block;
	margin-top: 18rpx;
	padding-top: 14rpx;
	border-top: 1rpx solid #eceef2;
	font-size: 22rpx;
	color: #86909c;
	line-height: 1.4;
}
.row-between {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 12rpx;
}
.reason-tag-row {
	display: flex;
	flex-wrap: wrap;
	gap: 10rpx;
	margin-top: 18rpx;
}
.reason-tag {
	padding: 7rpx 18rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 500;
	line-height: 1.35;
	border: 0;
	font-variant-numeric: tabular-nums;
}
.explanation-bar-toggle {
	width: 100%;
	box-sizing: border-box;
	margin: 18rpx 0 0;
	padding: 20rpx 4rpx 6rpx;
	border: 0;
	border-top: 1rpx solid #eceef2;
	border-radius: 0;
	background: transparent;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	line-height: 1.3;
	transition: opacity var(--dur-fast, 150ms) ease;
}
.explanation-bar-toggle:active {
	opacity: 0.72;
}
.explanation-bar-toggle::after {
	border: 0;
}
.explanation-bar-toggle__title {
	font-size: 25rpx;
	font-weight: 600;
	color: #1a241e;
}
.explanation-bar-toggle__right {
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	flex-shrink: 0;
}
.explanation-bar-toggle__action {
	font-size: 23rpx;
	font-weight: 500;
	color: #1e4d3b;
}
.explanation-toggle {
	width: 100%;
	box-sizing: border-box;
	margin: 22rpx 0 0;
	padding: 24rpx 32rpx;
	border: 0;
	border-radius: 20rpx;
	background: #f2f3f5;
	color: #1d2129;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	line-height: 1.3;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease;
}
.explanation-toggle:active {
	transform: scale(0.985);
	background: #e5e6eb;
}
.explanation-toggle::after {
	border: 0;
}
.explanation-toggle__title {
	font-size: 26rpx;
	font-weight: 600;
	color: #1a241e;
}
.toggle-arrow {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	transform: rotate(0deg);
	transition: transform var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1));
}
.toggle-arrow.is-expanded {
	transform: rotate(180deg);
}
.collapse-wrap {
	max-height: 0;
	opacity: 0;
	overflow: hidden;
	transition:
		max-height var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		opacity var(--dur-fast, 150ms) ease;
}
.collapse-wrap.is-open {
	max-height: 1200rpx;
	opacity: 1;
}
.collapse-inner {
	min-height: 0;
	overflow: hidden;
}
@supports (grid-template-rows: 0fr) {
	.collapse-wrap {
		display: grid;
		grid-template-rows: 0fr;
		max-height: none;
		transition:
			grid-template-rows var(--dur-base, 260ms)
				var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
			opacity var(--dur-fast, 150ms) ease;
	}
	.collapse-wrap.is-open {
		grid-template-rows: 1fr;
		max-height: none;
	}
}
.expanded {
	margin-top: 14rpx;
	padding: 14rpx 22rpx;
	border-radius: 20rpx;
	background: #f5f6f8;
}
.section-label {
	display: block;
	margin: 2rpx 0 8rpx;
	font-size: 23rpx;
	font-weight: 600;
	color: #1d2129;
}
.dimension-list {
	display: flex;
	flex-direction: column;
}
.dimension-item {
	padding: 12rpx 0;
	border-bottom: 1rpx solid #eceef2;
	opacity: 0;
	transform: translate3d(0, 10rpx, 0);
	transition:
		opacity var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		transform var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1));
}
.dimension-item.is-visible {
	opacity: 1;
	transform: translate3d(0, 0, 0);
}
.dimension-item:first-child {
	padding-top: 2rpx;
}
.dimension-item:last-child {
	padding-bottom: 2rpx;
	border-bottom: 0;
}
.dimension-item__head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12rpx;
}
.dimension__label {
	font-size: 24rpx;
	font-weight: 500;
	color: #1a241e;
	line-height: 1.3;
}
.dimension__score {
	font-size: 25rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
	line-height: 1.2;
}
.dimension__track {
	height: 8rpx;
	margin: 8rpx 0 6rpx;
	border-radius: 999rpx;
	background: #eceef2;
	overflow: hidden;
}
.dimension__fill {
	height: 100%;
	border-radius: 999rpx;
	background: #1e4d3b;
	transition: width 360ms var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1));
}
.dimension__meta {
	display: block;
	font-size: 22rpx;
	color: #7d8c83;
	line-height: 1.25;
	font-variant-numeric: tabular-nums;
}
.pending-state {
	padding: 20rpx 22rpx;
	border-radius: 20rpx;
	background: #f5f6f8;
	display: flex;
	flex-direction: column;
	gap: 10rpx;
}
.pending-state__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
}
.pending-badge {
	padding: 6rpx 16rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 600;
}
.pending-desc {
	font-size: 24rpx;
	color: #55665c;
	line-height: 1.6;
}
.concise-total {
	margin-bottom: 10rpx;
	font-size: 24rpx;
	font-weight: 600;
}
.concise-total__val {
	color: #1e4d3b;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}
.reason {
	display: block;
	margin-top: 8rpx;
	line-height: 1.6;
	color: #55665c;
	white-space: normal;
	word-break: break-word;
}
.eco-match-note {
	margin-top: 14rpx;
	padding: 12rpx 16rpx;
	border-radius: 14rpx;
	background: #f5f6f8;
	color: #4e5969;
}
.eco-match-heading {
	display: block;
	font-size: 23rpx;
	font-weight: 600;
}
.eco-match-reason {
	display: block;
	margin-top: 4rpx;
	font-size: 22rpx;
	line-height: 1.5;
	word-break: break-word;
}
.concise {
	color: t.$color-text;
	font-size: t.$font-small;
	margin-top: 4rpx;
	padding-top: 0;
}
.concise .reason {
	margin-top: 8rpx;
	color: t.$color-text-secondary;
}
.concise-summary {
	display: block;
	margin-top: 12rpx;
	color: t.$color-text;
	font-size: t.$font-body;
	font-weight: 600;
	line-height: t.$line-body;
}
@media (prefers-reduced-motion: reduce) {
	.toggle-arrow,
	.collapse-wrap,
	.dimension-item,
	.dimension__fill,
	.explanation-toggle,
	.explanation-bar-toggle {
		transition: none !important;
	}
	.dimension-item {
		opacity: 1;
		transform: none;
	}
}
</style>
