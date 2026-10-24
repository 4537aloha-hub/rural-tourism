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
@use '../styles/tokens' as t;
.comparison-tray {
	margin: 24rpx 0;
	padding: 24rpx;
	background: t.$color-surface-soft;
	border: t.$border;
	border-radius: t.$radius-card;
}
.tray-title {
	font-size: t.$font-small;
	font-weight: t.$weight-semibold;
}
.tray-items,
.tray-actions {
	display: flex;
	flex-wrap: wrap;
	gap: t.$space-half;
	margin-top: t.$space-1;
}
.tray-items .chip,
.tray-actions .chip {
	margin: 0;
	max-width: 100%;
	overflow-wrap: anywhere;
}
.tray-note {
	display: block;
	font-size: t.$font-caption;
	line-height: t.$line-body;
	color: t.$color-text-secondary;
	margin-top: t.$space-half;
}
</style>
