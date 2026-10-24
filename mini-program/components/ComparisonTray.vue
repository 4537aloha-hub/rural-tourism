<script setup lang="ts">
import { useComparisonStore } from '../stores/comparison';
import { openComparison } from '../utils/navigation';
const comparison = useComparisonStore();
</script>
<template>
	<view v-if="comparison.entries.length" class="comparison-tray">
		<text class="tray-title">已选 {{ comparison.entries.length }} / 3 个乡村</text>
		<view class="tray-items"
			><button
				v-for="entry in comparison.entries"
				:key="entry.id"
				class="chip"
				:aria-label="`移除${entry.name}`"
				@click="comparison.remove(entry.id)"
			>
				{{ entry.name }} ×
			</button></view
		>
		<text class="tray-note"
			>使用首次选择时的共同偏好；对比页可统一更新。选择会在返回列表后保留。</text
		>
		<view class="tray-actions"
			><button class="chip" @click="comparison.clear()">清空选择</button
			><button
				class="chip primary"
				:disabled="!comparison.canCompare"
				@click="openComparison"
			>
				开始对比
			</button></view
		>
	</view>
</template>
<style scoped lang="scss">
.comparison-tray {
	margin: 24rpx 0;
	padding: 22rpx;
	background: #edf1e1;
	border-radius: 16rpx;
}
.tray-title {
	font-size: 26rpx;
	font-weight: 600;
}
.tray-items,
.tray-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 16rpx;
}
.tray-items .chip,
.tray-actions .chip {
	margin: 0;
}
.tray-note {
	display: block;
	font-size: 21rpx;
	line-height: 1.7;
	color: #65765e;
	margin-top: 12rpx;
}
</style>
