<script setup lang="ts">
import { computed } from 'vue';
import { displayScore, scoreBarRows } from '../utils/scoreDisplay';
const props = defineProps<{ rows: { label: string; score: number | null; weight?: number }[] }>();
const safeRows = computed(() => scoreBarRows(props.rows));
</script>
<template>
	<view class="score-chart">
		<view
			v-for="row in safeRows"
			:key="row.label"
			class="score-row"
			:aria-label="`${row.label}：${row.score === null ? '数据缺失' : displayScore(row.score) + '分'}`"
		>
			<view class="labels"
				><text>{{ row.label }}</text
				><text class="value"
					>{{ displayScore(row.score)
					}}<text v-if="row.weight !== undefined" class="weight">
						· {{ (row.weight * 100).toFixed(0) }}%</text
					></text
				></view
			>
			<view class="track" :class="{ missing: row.score === null }"
				><view v-if="row.score !== null" class="fill" :style="{ width: `${row.score}%` }"
			/></view>
		</view>
	</view>
</template>
<style scoped lang="scss">
.score-row {
	margin: 24rpx 0;
}
.labels {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	gap: 16rpx;
	font-size: 24rpx;
	color: #6d815d;
	overflow-wrap: anywhere;
}
.value {
	white-space: nowrap;
}
.weight {
	color: #98a38a;
	font-size: 20rpx;
}
.track {
	height: 12rpx;
	border-radius: 8rpx;
	background: #ecf0e2;
	overflow: hidden;
	margin-top: 12rpx;
}
.track.missing {
	background: #eee6d7;
}
.fill {
	height: 100%;
	border-radius: 8rpx;
	background: #91a47b;
}
</style>
