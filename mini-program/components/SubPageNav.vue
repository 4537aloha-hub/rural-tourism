<script setup lang="ts">
import { computed, onMounted, ref, useSlots } from 'vue';
import LucideIcon from './LucideIcon.vue';
import { getCustomNavMetrics } from '../utils/navigationInset';

withDefaults(
	defineProps<{
		title: string;
		borderless?: boolean;
	}>(),
	{
		borderless: false,
	},
);

const slots = useSlots();
const hasRightSlot = computed(() => Boolean(slots.right));

function buildNavStyle(): Record<string, string> {
	const metrics = getCustomNavMetrics(0);
	return {
		paddingTop: `${metrics.statusBarHeight}px`,
		'--sub-nav-height': `${metrics.navBarHeight}px`,
		'--sub-nav-capsule-gap': `${metrics.capsuleRightGap}px`,
	};
}

const navStyle = ref<Record<string, string>>(buildNavStyle());

function readMetrics() {
	navStyle.value = buildNavStyle();
}

onMounted(readMetrics);

function goBack() {
	if (typeof uni === 'undefined') return;
	uni.navigateBack({
		delta: 1,
		fail: () => {
			uni.switchTab({ url: '/pages/user/index' });
		},
	});
}
</script>

<template>
	<view class="sub-nav" :class="{ 'sub-nav--borderless': borderless }" :style="navStyle">
		<view class="sub-nav__bar" :class="{ 'sub-nav__bar--with-right': hasRightSlot }">
			<view class="sub-nav__left">
				<button class="sub-nav__back" aria-label="返回" @click="goBack">
					<LucideIcon name="arrow-left" :size="38" color="#1A241E" />
				</button>
			</view>
			<text class="sub-nav__title">{{ title }}</text>
			<view class="sub-nav__right">
				<slot name="right" />
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.sub-nav {
	position: sticky;
	top: 0;
	z-index: 30;
	background: rgba(247, 248, 245, 0.94);
	backdrop-filter: blur(10px);
	-webkit-backdrop-filter: blur(10px);
	border-bottom: 1rpx solid rgba(234, 236, 230, 0.7);
}

.sub-nav--borderless {
	background: #f7f8f5;
	backdrop-filter: none;
	-webkit-backdrop-filter: none;
	border-bottom: 0;
}

.sub-nav__bar {
	--sub-nav-side: max(76rpx, calc(var(--sub-nav-capsule-gap, 0px) - 20rpx));
	display: grid;
	grid-template-columns: var(--sub-nav-side) minmax(0, 1fr) var(--sub-nav-side);
	align-items: center;
	gap: 8rpx;
	height: var(--sub-nav-height, 88rpx);
	padding: 0 20rpx;
	box-sizing: border-box;
}

.sub-nav__bar--with-right {
	grid-template-columns: 88rpx minmax(0, 1fr) auto;
	padding-right: calc(20rpx + var(--sub-nav-capsule-gap, 0px));
}

.sub-nav__left {
	display: flex;
	align-items: center;
	justify-content: flex-start;
}

.sub-nav__back {
	width: 72rpx;
	height: 72rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	font-size: 0;
	flex-shrink: 0;
}

.sub-nav__back::after {
	border: 0;
}

.sub-nav__back:active {
	background: #edf3ef;
}

.sub-nav__title {
	min-width: 0;
	text-align: center;
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1a241e;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.sub-nav__right {
	display: flex;
	align-items: center;
	justify-content: flex-end;
}
</style>
