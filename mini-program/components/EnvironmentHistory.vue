<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { tourismApi } from '../api/tourism';
import type { Village } from '../types/tourism';
import { EnvironmentHistoryState } from '../utils/environmentHistory';
import { environmentComparison, environmentView } from '../utils/environmentPresentation';
import EnvironmentEvaluation from './EnvironmentEvaluation.vue';
import ScoreBars from './ScoreBars.vue';
import { ruleText } from '../utils/scoreDisplay';
import { usePageScope } from '../utils/pageScope';
import * as lifecycle from '@dcloudio/uni-app';
const props = defineProps<{ village: Village }>();
const state = reactive(new EnvironmentHistoryState(props.village.id));
const scope = usePageScope(undefined, () => state.reset(props.village.id));
lifecycle.onShow?.(() => {
	if (!state.page && !state.loading) void load();
});
const expanded = ref<Record<string, boolean>>({});
const recordKey = (id: number | undefined, index: number) =>
	id === undefined ? `legacy-${index}` : String(id);
const rows = computed(() =>
	state.items.map((record, index) => ({
		record,
		index,
		key: recordKey(record.id, index),
		view: environmentView(props.village, record),
		current: record.id !== undefined && record.id === props.village.environment.id,
	})),
);
const comparison = computed(() => environmentComparison(props.village, state.items));
const chartRows = computed(() =>
	[...rows.value].reverse().map((row) => ({
		label: `${row.view.date}${row.record.id === undefined ? '' : ` · #${row.record.id}`}`,
		score: row.view.total,
	})),
);
function load(refresh = false) {
	if (!scope.active) return;
	return state.load(tourismApi.environmentHistory, refresh);
}
function refresh() {
	expanded.value = {};
	return load(true);
}
watch(
	() => props.village.id,
	(id) => {
		state.reset(id);
		expanded.value = {};
		void load();
	},
	{ immediate: true },
);
</script>
<template>
	<view class="environment-history">
		<view class="row-between"
			><text class="section-title">生态评价历史</text
			><button class="chip" :disabled="state.loading" @click="refresh">刷新历史</button></view
		>
		<text class="history-note"
			>按评价日期、记录编号从新到旧排列。已加载 {{ state.items.length }} 条，共
			{{ state.total }} 条。日期是评价记录日期，不一定是指标观测时间。</text
		>
		<text v-if="state.loading" class="history-note" :aria-busy="true">正在加载评价记录…</text>
		<view v-if="state.error" class="history-error"
			><text>{{ state.error }}</text
			><button class="chip" :disabled="state.loading" @click="load(state.retryRefresh)">
				重试加载记录
			</button></view
		>
		<text v-if="!state.loading && !state.error && !state.items.length" class="history-note"
			>暂无生态评价历史，可信指标补充后才会形成记录；不使用演示记录填补。</text
		>
		<text v-if="state.items.length" class="history-note">{{ comparison.message }}</text>
		<view v-if="comparison.comparable" class="history-chart"
			><text class="history-note"
				>已加载记录的分数对照（由旧到新），不是实测环境变化曲线。</text
			><ScoreBars :rows="chartRows"
		/></view>
		<view v-for="row in rows" :key="row.key" class="history-record">
			<view class="row-between"
				><text class="record-title"
					>{{ row.view.date
					}}{{ row.record.id === undefined ? '' : ` · #${row.record.id}` }}</text
				><text class="tag">{{ row.current ? '当前记录' : '历史记录' }}</text></view
			>
			<text class="history-value">{{ row.view.totalText }} · {{ row.view.badge }}</text>
			<text class="history-note"
				>状态：{{
					row.view.total === null ? 'insufficient-data · 数据不足' : 'complete · 分项完整'
				}}
				· 规则 {{ row.view.rule }}</text
			>
			<text class="history-note">来源：{{ row.view.source }}</text>
			<button class="chip" @click="expanded[row.key] = !expanded[row.key]">
				{{ expanded[row.key] ? '收起记录详情' : '查看记录详情' }}
			</button>
			<EnvironmentEvaluation
				v-if="expanded[row.key]"
				:village="village"
				:record="row.record"
				:historical="!row.current"
			/>
		</view>
		<button
			v-if="state.hasMore"
			class="button secondary load-more"
			:disabled="state.loading || !!state.error"
			@click="load()"
		>
			{{ state.loading ? '正在加载…' : '加载更多历史' }}
		</button>
		<text v-else-if="state.items.length && !state.loading" class="history-note"
			>已加载全部记录。{{
				ruleText(village.environment.ruleVersion)
			}}
			为当前评价记录的版本；历史详情保留各自版本。</text
		>
	</view>
</template>
<style scoped lang="scss">
.history-note {
	display: block;
	color: #5d7054;
	font-size: 23rpx;
	line-height: 1.85;
	margin: 14rpx 0;
	overflow-wrap: anywhere;
}
.history-record,
.history-chart {
	border-top: 1rpx solid #e1e8d8;
	padding: 24rpx 0;
}
.record-title {
	font-size: 26rpx;
	font-weight: 600;
}
.history-value {
	display: block;
	margin-top: 16rpx;
	font-size: 27rpx;
	color: #48623c;
}
.history-record .chip {
	margin: 18rpx 0;
}
.history-error {
	background: #fff1db;
	color: #795522;
	padding: 18rpx;
	font-size: 24rpx;
	line-height: 1.8;
	border-radius: 10rpx;
}
.history-error .chip {
	margin: 16rpx 0 0;
}
.load-more {
	margin-top: 20rpx;
}
</style>
