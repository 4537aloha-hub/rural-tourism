<script setup lang="ts">
import { computed } from 'vue';
import type { Village } from '../types/tourism';
import { villageKeyFacts } from '../utils/villageDetailPresentation';

const props = defineProps<{ village: Village }>();
const facts = computed(() => villageKeyFacts(props.village));
</script>

<template>
	<view class="quick-card">
		<view class="quick-heading">
			<image class="heading-icon" src="/static/mine-ui/badge-info.png" mode="aspectFit" />
			<text>关键信息</text>
		</view>
		<view class="facts-grid">
			<view v-for="fact in facts" :key="fact.key" class="fact-item">
				<view class="fact-icon" :class="`icon-${fact.icon}`" aria-hidden="true">
					<view class="icon-part" />
					<view class="icon-part icon-part-two" />
				</view>
				<view class="fact-copy">
					<text class="fact-label">{{ fact.label }}</text>
					<text class="fact-value">{{ fact.value }}</text>
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use '../styles/tokens' as t;

.quick-card {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
	padding: 26rpx;
	border: 1rpx solid t.$color-border;
	border-radius: t.$radius-card;
	background: t.$color-surface;
}
.quick-heading {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin-bottom: 22rpx;
	color: t.$color-text;
	font-size: 34rpx;
	font-weight: 600;
}
.heading-icon {
	width: 42rpx;
	height: 42rpx;
}
.facts-grid {
	display: flex;
	width: 100%;
	min-width: 0;
	flex-wrap: wrap;
	gap: 16rpx;
}
.fact-item {
	display: flex;
	align-items: center;
	min-width: 0;
	gap: 18rpx;
	width: calc(50% - 8rpx);
	min-height: 114rpx;
	box-sizing: border-box;
	padding: 16rpx 18rpx;
	border-radius: 16rpx;
	background: #f2f4eb;
}
.fact-icon {
	position: relative;
	width: 44rpx;
	height: 44rpx;
	flex-shrink: 0;
	color: t.$color-primary;
}
.fact-icon .icon-part,
.fact-icon .icon-part-two {
	position: absolute;
	box-sizing: border-box;
}
.icon-calendar .icon-part {
	left: 5rpx;
	top: 10rpx;
	width: 34rpx;
	height: 29rpx;
	border: 3rpx solid currentColor;
	border-radius: 5rpx;
}
.icon-calendar .icon-part::before,
.icon-calendar .icon-part::after {
	position: absolute;
	top: -8rpx;
	width: 3rpx;
	height: 10rpx;
	border-radius: 3rpx;
	background: currentColor;
	content: '';
}
.icon-calendar .icon-part::before {
	left: 7rpx;
}
.icon-calendar .icon-part::after {
	right: 7rpx;
}
.icon-calendar .icon-part-two {
	left: 9rpx;
	top: 21rpx;
	width: 26rpx;
	border-top: 2rpx solid currentColor;
}
.icon-users .icon-part,
.icon-users .icon-part-two {
	left: 8rpx;
	top: 4rpx;
	width: 15rpx;
	height: 15rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.icon-users .icon-part-two {
	left: 24rpx;
	top: 8rpx;
	width: 12rpx;
	height: 12rpx;
}
.icon-users::after {
	position: absolute;
	left: 2rpx;
	bottom: 2rpx;
	width: 30rpx;
	height: 16rpx;
	border: 3rpx solid currentColor;
	border-bottom: 0;
	border-radius: 20rpx 20rpx 0 0;
	content: '';
}
.icon-clock .icon-part {
	left: 3rpx;
	top: 3rpx;
	width: 38rpx;
	height: 38rpx;
	border: 3rpx solid currentColor;
	border-radius: 50%;
}
.icon-clock .icon-part-two {
	left: 21rpx;
	top: 11rpx;
	width: 11rpx;
	height: 14rpx;
	border-left: 3rpx solid currentColor;
	border-bottom: 3rpx solid currentColor;
}
.icon-leaf .icon-part {
	left: 10rpx;
	top: 4rpx;
	width: 25rpx;
	height: 34rpx;
	border: 3rpx solid currentColor;
	border-radius: 26rpx 0 26rpx 0;
	transform: rotate(-14deg);
}
.icon-leaf .icon-part-two {
	left: 21rpx;
	top: 17rpx;
	width: 3rpx;
	height: 23rpx;
	background: currentColor;
	transform: rotate(17deg);
}
.fact-copy {
	display: flex;
	flex: 1;
	min-width: 0;
	flex-direction: column;
	gap: 6rpx;
}
.fact-label {
	color: t.$color-text-secondary;
	font-size: 22rpx;
}
.fact-value {
	color: t.$color-primary;
	font-size: 24rpx;
	font-weight: 600;
	line-height: 1.45;
	word-break: break-all;
}
</style>
