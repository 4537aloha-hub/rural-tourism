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
@use '../styles/tokens' as t;
.score-row {
	margin: 24rpx 0;
}
.labels {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	gap: t.$space-1;
	font-size: t.$font-caption;
	color: t.$color-text-secondary;
	overflow-wrap: anywhere;
}
.value {
	white-space: nowrap;
	color: t.$color-text;
	font-variant-numeric: tabular-nums;
}
.weight {
	color: t.$color-text-muted;
	font-size: t.$font-micro;
}
.track {
	height: 12rpx;
	border-radius: t.$radius-tag;
	background: t.$color-surface-soft;
	overflow: hidden;
	margin-top: t.$space-half;
}
.track.missing {
	background: t.$color-disabled;
}
.fill {
	height: 100%;
	border-radius: t.$radius-tag;
	background: t.$color-sage;
}
</style>
