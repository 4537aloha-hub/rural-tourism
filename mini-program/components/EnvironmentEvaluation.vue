<script setup lang="ts">
import { computed, ref } from 'vue';
import type { EnvironmentScore, Village } from '../types/tourism';
import { environmentView, scoreText } from '../utils/environmentPresentation';
import ScoreBars from './ScoreBars.vue';
const props = withDefaults(
	defineProps<{ village: Village; record: EnvironmentScore; historical?: boolean }>(),
	{ historical: false },
);
const expanded = ref(false);
const model = computed(() => environmentView(props.village, props.record));
function copySource(value: string) {
	uni.setClipboardData({
		data: value,
		fail: () => uni.showToast({ title: '复制失败，请重试', icon: 'none' }),
	});
}
</script>
<template>
	<view class="environment-evaluation">
		<view class="row-between"
			><text class="section-title">{{
				historical ? '历史生态评价详情' : '当前生态评价'
			}}</text
			><text class="tag">{{ model.badge }}</text></view
		>
		<view class="environment-summary"
			><text class="environment-total">{{ model.totalText }}</text
			><text v-if="model.level" class="environment-level">{{ model.level }}</text></view
		>
		<text
			class="environment-note"
			:class="{ warning: model.total === null || model.sourcePending }"
			>{{ model.notice }}</text
		>
		<text v-if="historical" class="environment-note"
			>以下为所选历史记录，不代表当前评分，不按现行规则重新计算。</text
		>
		<ScoreBars :rows="model.rows" />
		<view class="dimension-meanings"
			><text v-for="row in model.rows" :key="row.key"
				>{{ row.label }}：{{ row.meaning }}</text
			></view
		>
		<text v-if="model.missing" class="environment-note warning">缺失：{{ model.missing }}</text>
		<text class="environment-note">评价日期：{{ model.date }} · 规则：{{ model.rule }}</text>
		<text class="environment-note">更新时间：{{ model.updatedAt }}（接口日期按UTC记录）</text>
		<text class="environment-note">评分来源：{{ model.source }} · {{ model.mode }}</text>
		<button class="chip basis-toggle" @click="expanded = !expanded">
			{{ expanded ? '收起评分依据' : '查看指标、来源与评分依据' }}
		</button>
		<view v-if="expanded" class="evaluation-basis">
			<template v-if="model.total !== null"
				><text class="environment-note">{{ model.levelExplanation }}</text
				><text class="environment-note"
					>判级原始总分：{{
						model.gradingValue
					}}。显示“约”表示舍入，等级始终使用记录返回的结果。</text
				></template
			>
			<text class="environment-note">{{ model.ruleNotice }}</text>
			<text class="environment-note"
				>分项和总分均使用后端记录，前端仅展示。条形图长度为0的合法分值与标有“缺失”的空轨道含义不同。</text
			>
			<text class="environment-note"
				>来源审核：接口未提供独立审核结论；逐指标核实状态为录入时记录，不能视为权威认证。乡村资料审核不等于生态指标审核。</text
			>
			<text v-if="!model.metrics.length" class="environment-note"
				>暂无可展示的原始指标及逐指标来源。分项分数不是原始测量值，未提供的来源、单位及统计时间不作推测。</text
			>
			<view v-for="metric in model.metrics" :key="metric.key" class="metric-evidence">
				<text class="metric-title">{{ metric.label }} · {{ metric.dimension }}</text>
				<text>指标值：{{ metric.value }} {{ metric.unit }}</text>
				<text>对应分数：{{ scoreText(metric.score) }} · {{ metric.direction }}</text>
				<text>{{ metric.basis }}</text>
				<text>来源机构：{{ metric.evidence.publisher }}</text>
				<text>统计时间：{{ metric.evidence.time }}</text>
				<text>空间范围：{{ metric.evidence.scope }}</text>
				<text
					>核实状态：{{ metric.evidence.verification }} · 核实日期
					{{ metric.evidence.verifiedOn }}</text
				>
				<text>原始材料编号：{{ metric.evidence.material }}</text>
				<template v-if="metric.evidence.link"
					><text class="source-url">来源链接：{{ metric.evidence.link }}</text
					><text class="environment-note"
						>可复制到浏览器核对；本页未检测链接可访问性，失效不代表指标值为0。</text
					><button class="chip" @click="copySource(metric.evidence.link)">
						复制来源链接
					</button></template
				>
				<text v-else>来源链接：未提供可用的公开HTTP(S)链接</text>
			</view>
		</view>
	</view>
</template>
<style scoped lang="scss">
.environment-summary {
	display: flex;
	flex-wrap: wrap;
	gap: 18rpx;
	align-items: baseline;
	margin: 22rpx 0;
}
.environment-total {
	font-size: 43rpx;
	font-weight: 600;
	color: #4b693d;
}
.environment-level {
	font-size: 26rpx;
	color: #526b44;
}
.environment-note,
.dimension-meanings text {
	display: block;
	font-size: 23rpx;
	line-height: 1.85;
	color: #596c50;
	margin: 12rpx 0;
	overflow-wrap: anywhere;
}
.warning {
	padding: 16rpx;
	border-radius: 10rpx;
	background: #fff1db;
	color: #795522;
}
.dimension-meanings {
	border-top: 1rpx solid #e2e8d9;
	padding-top: 8rpx;
}
.basis-toggle {
	margin: 20rpx 0;
	white-space: normal;
}
.metric-evidence {
	padding: 22rpx 0;
	border-top: 1rpx solid #e2e8d9;
}
.metric-evidence > text {
	display: block;
	font-size: 23rpx;
	line-height: 1.85;
	color: #52674b;
	overflow-wrap: anywhere;
}
.metric-evidence .metric-title {
	font-weight: 600;
	font-size: 26rpx;
}
.metric-evidence .source-url {
	word-break: break-all;
}
.metric-evidence .chip {
	margin: 14rpx 0 0;
}
</style>
