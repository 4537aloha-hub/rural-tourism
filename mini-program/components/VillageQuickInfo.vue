<script setup lang="ts">
import { computed } from 'vue';
import type { Village } from '../types/tourism';
import { villageKeyFacts } from '../utils/villageDetailPresentation';

const props = defineProps<{ village: Village }>();
const facts = computed(() => villageKeyFacts(props.village));
</script>

<template>
	<view v-if="facts.length" class="quick-modern-card">
		<text class="quick-modern-title">实用出行贴士</text>
		<view class="quick-modern-grid">
			<view v-for="fact in facts" :key="fact.key" class="quick-modern-item">
				<text class="quick-modern-label">{{ fact.label }}</text>
				<text class="quick-modern-val">{{ fact.value }}</text>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.quick-modern-card {
	width: 100%;
	box-sizing: border-box;
	padding: 28rpx 28rpx 24rpx;
	border-radius: 28rpx;
	background: #ffffff;
	border: 1rpx solid #ebeef0;
	box-shadow: 0 8rpx 26rpx rgba(26, 36, 30, 0.04);
}
.quick-modern-title {
	display: block;
	font-size: 30rpx;
	font-weight: 700;
	color: #1a241e;
	margin-bottom: 18rpx;
}
.quick-modern-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 14rpx;
}
.quick-modern-item {
	padding: 16rpx 18rpx;
	border-radius: 18rpx;
	background: #f5f6f8;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}
.quick-modern-label {
	font-size: 21rpx;
	color: #86909c;
	line-height: 1.3;
}
.quick-modern-val {
	font-size: 25rpx;
	font-weight: 600;
	color: #1d2129;
	line-height: 1.4;
}
</style>
