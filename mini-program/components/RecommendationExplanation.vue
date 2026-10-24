<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Preferences, Recommendation, Village } from '../types/tourism';
import { explainRecommendation } from '../utils/recommendationExplanation';
import { displayScore } from '../utils/scoreDisplay';

const props = defineProps<{
	village?: Village | null;
	recommendation?: Recommendation | null;
	preferences?: Preferences | null;
	concise?: boolean;
}>();
const expanded = ref(false);
const model = computed(() =>
	explainRecommendation(props.village, props.recommendation, props.preferences),
);
watch(
	() => [props.village?.id, props.recommendation],
	() => {
		expanded.value = false;
	},
);
const numberText = (value: number | null, digits = 1) => displayScore(value, digits);
</script>
<template>
	<view class="recommendation-explanation" :class="{ concise }">
		<view class="row-between"
			><text class="explanation-title">{{ concise ? '推荐理由' : '推荐总分' }}</text
			><text v-if="!concise" class="total">{{
				model.total === null ? '数据不足 / 未入选' : displayScore(model.total, 1) + ' / 100'
			}}</text></view
		>
		<text class="source-badge">{{ model.badge }}</text>
		<template v-if="model.available">
			<text
				v-for="reason in model.reasons.slice(0, 2)"
				:key="reason"
				class="reason"
				:class="{ preview: !expanded }"
				>{{ reason }}</text
			>
			<text v-if="!model.reasons.length" class="note"
				>后端未提供文字理由，可展开查看返回的评分依据。</text
			>
			<text v-if="!concise || expanded" class="note"
				>推荐总分反映本次偏好匹配，不等于旅游资源总分或生态总分。</text
			>
			<button
				class="explanation-toggle"
				:aria-expanded="expanded"
				@click.stop="expanded = !expanded"
			>
				{{ expanded ? '收起推荐依据 −' : '为什么推荐 · 查看依据 ＋' }}
			</button>
			<view v-if="expanded" class="expanded">
				<view v-if="concise" class="row-between concise-total"
					><text>本次推荐总分</text
					><text>{{
						model.total === null
							? '数据不足 / 未入选'
							: displayScore(model.total, 1) + ' / 100'
					}}</text></view
				>
				<text class="section-label">兴趣与预算</text>
				<text class="reason">{{ model.interest }}</text
				><text class="reason">{{ model.budget }}</text
				><text class="note">{{ model.cost }}</text>
				<text class="section-label">评分如何影响推荐</text>
				<view v-for="row in model.rows" :key="row.key" class="dimension">
					<view class="row-between"
						><text>{{ row.label }}</text
						><text>{{ numberText(row.score) }} 分</text></view
					>
					<text class="note"
						>权重
						{{ row.weight === null ? '缺失' : (row.weight * 100).toFixed(1) + '%' }} ·
						计入推荐总分 {{ numberText(row.contribution, 2) }} 分{{
							row.weight === 0 ? '（本次不计入总分）' : ''
						}}</text
					>
				</view>
				<text class="note"
					>生态综合分不是推荐总分；其贡献是本次计入推荐总分的分值。以上均为后端返回结果，未在前端重算，显示“约”表示舍入，分项贡献相加可能有尾数差异。</text
				>
				<text class="reason">{{ model.resource }}</text
				><text class="reason">{{ model.ecology }}</text>
				<text class="section-label">{{
					model.reasons.length > 2 ? '更多理由与距离' : '距离'
				}}</text>
				<text v-for="reason in model.reasons.slice(2)" :key="reason" class="reason">{{
					reason
				}}</text
				><text class="reason">{{ model.distance }}</text>
			</view>
		</template>
		<text v-else class="reason">{{ model.unavailable }}</text>
		<text v-if="!concise || expanded" class="note source-note">{{ model.sourceNote }}</text>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.recommendation-explanation {
	margin-top: 20rpx;
	padding-top: 18rpx;
	border-top: 1rpx solid #e5eadc;
	color: #3e5e45;
	font-size: 24rpx;
	overflow-wrap: anywhere;
}
.explanation-title {
	font-weight: 600;
}
.row-between {
	flex-wrap: wrap;
	gap: 12rpx;
}
.total {
	font-size: 28rpx;
	font-weight: 600;
	flex-shrink: 0;
}
.source-badge {
	display: inline-block;
	margin: 12rpx 0 4rpx;
	padding: 4rpx 12rpx;
	border-radius: 8rpx;
	background: #eef1e4;
	font-size: 20rpx;
}
.reason,
.note {
	display: block;
	margin-top: 12rpx;
	line-height: 1.7;
	white-space: normal;
	word-break: break-word;
}
.note {
	font-size: 21rpx;
	color: #737e69;
}
.preview {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow: hidden;
}
.explanation-toggle {
	margin: 14rpx 0 0;
	padding: 10rpx 0;
	text-align: left;
	background: transparent;
	color: #3e6547;
	font-size: 24rpx;
	line-height: 1.8;
}
.section-label {
	display: block;
	margin: 24rpx 0 12rpx;
	font-weight: 600;
}
.dimension {
	margin: 14rpx 0;
	padding: 12rpx;
	border-radius: 8rpx;
	background: #f5f6ef;
}
.source-note {
	padding-top: 8rpx;
}
.concise {
	color: t.$color-text;
	font-size: t.$font-small;
	margin-top: t.$space-1;
	padding-top: t.$space-1;
}
.concise .source-badge {
	background: transparent;
	color: t.$color-text-secondary;
	padding: 0;
	font-size: t.$font-caption;
	margin-top: 8rpx;
}
.concise .reason {
	margin-top: 8rpx;
	color: t.$color-text-secondary;
}
.concise .explanation-toggle {
	min-height: 80rpx;
	display: flex;
	align-items: center;
	padding: 8rpx 0;
	margin-top: 0;
	color: t.$color-primary;
}
.concise .explanation-toggle::after {
	border: 0;
}
.concise .note {
	font-size: t.$font-caption;
}
.concise-total {
	margin-top: 16rpx;
	font-weight: 600;
}
</style>
