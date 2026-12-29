<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { tourismApi } from '../../api/tourism';
import type { Village } from '../../types/tourism';
import { EnvironmentHistoryState } from '../../utils/environmentHistory';
import { environmentComparison, environmentView } from '../../utils/environmentPresentation';
import { validRecordDate } from '../../utils/scoreDisplay';
import { usePageScope } from '../../utils/pageScope';
import * as lifecycle from '@dcloudio/uni-app';
import EnvironmentEvaluation from './EnvironmentEvaluation.vue';
import ScoreBars from './ScoreBars.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import RuiButton from '../../components/design-system/RuiButton.vue';
import RuiIcon from '../../components/design-system/RuiIcon.vue';
import RuiSectionHeader from '../../components/design-system/RuiSectionHeader.vue';
import RuiTag from '../../components/design-system/RuiTag.vue';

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
		dateAvailable: validRecordDate(record.recordDate),
		sourceAvailable:
			!!record.source?.trim() && !['暂无评价记录', '暂无数据'].includes(record.source.trim()),
		current: record.id === undefined ? null : record.id === props.village.environment.id,
	})),
);
const comparison = computed(() => environmentComparison(props.village, state.items));
const chartRows = computed(() =>
	[...rows.value].reverse().map((row) => ({
		label: row.dateAvailable ? row.view.date : '评价记录',
		score: row.view.total,
	})),
);
function load(refresh = false) {
	if (!scope.active) return;
	return state.load(tourismApi.environmentHistory, refresh);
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
		<RuiSectionHeader title="历史生态评价" icon="calendar" />
		<FeedbackState
			v-if="state.loading || state.error || (!rows.length && !state.loading)"
			:loading="state.loading"
			:error="state.error ? 'history-load-error' : ''"
			:error-title="state.error ? '历史评价暂时无法加载' : ''"
			error-text="请稍后重试，已加载的历史记录会保留。"
			:empty="!state.loading && !state.error && !rows.length"
			empty-title="暂无历史评价记录"
			empty-text=""
			loading-title="正在加载历史评价"
			loading-text="评价记录加载后将在这里显示。"
			:compact="true"
			:show-action="!!state.error"
			:action-disabled="state.loading"
			action-text="重新加载"
			:empty-illustration="'none'"
			@action="load(state.retryRefresh)"
		/>

		<view v-if="comparison.comparable" class="history-comparison">
			<RuiSectionHeader
				title="同口径记录对照"
				description="仅比较记录分数，不代表实测环境变化。"
			/>
			<ScoreBars :rows="chartRows" />
		</view>

		<view v-for="row in rows" :key="row.key" class="history-record">
			<view class="history-record__heading">
				<view class="history-record__identity">
					<text class="history-record__date">{{
						row.dateAvailable ? row.view.date : '生态评价记录'
					}}</text>
					<RuiTag v-if="row.current !== null" :tone="row.current ? 'brand' : 'neutral'">
						{{ row.current ? '当前记录' : '历史记录' }}
					</RuiTag>
				</view>
				<view class="history-record__score">
					<text class="history-record__score-value">
						{{ row.view.total !== null ? row.view.totalText : '暂无综合评分' }}
					</text>
					<RuiTag v-if="row.view.level && row.view.total !== null" tone="success">{{
						row.view.level
					}}</RuiTag>
				</view>
			</view>
			<text v-if="row.sourceAvailable" class="history-record__source"
				>来源：{{ row.view.source }}</text
			>
			<RuiButton
				class="history-record__details"
				variant="text"
				size="compact"
				:aria-expanded="!!expanded[row.key]"
				@click="expanded[row.key] = !expanded[row.key]"
			>
				<template #icon><RuiIcon name="ecology" size="small" /></template>
				{{ expanded[row.key] ? '收起评价详情' : '查看评价详情' }}
			</RuiButton>
			<EnvironmentEvaluation
				v-if="expanded[row.key]"
				class="history-record__expanded"
				:village="village"
				:record="row.record"
				:historical="row.current !== true"
			/>
		</view>

		<RuiButton
			v-if="state.hasMore"
			class="history-load-more"
			variant="secondary"
			size="compact"
			:loading="state.loading"
			:disabled="!!state.error"
			@click="load()"
		>
			加载更多历史
		</RuiButton>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.environment-history {
	margin-top: 32rpx;
	padding-top: 24rpx;
	border-top: 1rpx solid ds.rui-color(border);
}
.history-comparison {
	margin-top: 20rpx;
	padding: 20rpx;
	border-radius: map.get(ds.$rui-radii-rpx, control);
	background: ds.rui-color(background);
}
.history-comparison :deep(.score-row) {
	margin: 18rpx 0;
}
.history-record {
	margin-top: 16rpx;
	padding: 20rpx 0 8rpx;
	border-top: 1rpx solid ds.rui-color(border);
}
.history-record__heading,
.history-record__identity,
.history-record__score {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	min-width: 0;
}
.history-record__identity,
.history-record__score {
	justify-content: flex-start;
	flex-wrap: wrap;
}
.history-record__date {
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	font-variant-numeric: tabular-nums;
}
.history-record__score-value {
	color: ds.rui-color(brand);
	font-size: map.get(ds.$rui-font-sizes-rpx, label);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	font-variant-numeric: tabular-nums;
	text-align: right;
}
.history-record__source {
	display: block;
	margin-top: 8rpx;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.history-record__details {
	min-height: 76rpx;
	margin: 8rpx 0 0;
	padding-left: 0;
}
.history-record__expanded {
	margin: 4rpx 0 12rpx;
	padding: 20rpx;
	border-radius: map.get(ds.$rui-radii-rpx, control);
	background: ds.rui-color(background);
}
.history-load-more {
	margin-top: 16rpx;
}
</style>
