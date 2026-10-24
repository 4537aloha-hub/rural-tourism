<script setup lang="ts">
import { nextTick, ref } from 'vue';
import ContentImage from './ContentImage.vue';

defineProps<{ modelValue: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: string]; search: [keyword?: string] }>();
const ready = ref(false);
const focused = ref(false);
// 原图有系统状态栏但没有微信胶囊。真实小程序需要为二者保留位置。
function statusInset() {
	try {
		if (typeof uni === 'undefined') return 20;
		const info =
			typeof uni.getWindowInfo === 'function'
				? uni.getWindowInfo()
				: uni.getSystemInfoSync?.();
		const status =
			typeof info?.statusBarHeight === 'number' && info.statusBarHeight > 0
				? info.statusBarHeight
				: 20;
		const capsule =
			typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function'
				? wx.getMenuButtonBoundingClientRect()
				: null;
		return Math.max(
			status,
			capsule && Number.isFinite(capsule.bottom) ? capsule.bottom - 36 : 0,
		);
	} catch {
		return 20;
	}
}
const inset = statusInset();
function updateInput(event: Event) {
	const input = event as Event & { detail?: { value?: unknown } };
	if (typeof input.detail?.value === 'string') emit('update:modelValue', input.detail.value);
}
async function focusSearch() {
	focused.value = false;
	await nextTick();
	focused.value = true;
}
</script>
<template>
	<view class="discovery-hero" :style="{ '--discovery-status': `${inset}px` }">
		<ContentImage
			class="discovery-landscape"
			src="/static/images/tea-village.jpg"
			label="乡村风景演示图，AI 生成，非实地照片"
			:lazy="false"
			@load="ready = true"
			@error="ready = false"
		/>
		<view v-if="ready" class="discovery-wash" />
		<view class="discovery-brand"
			><text class="discovery-brand-name">乡野游</text
			><text class="discovery-brand-copy">把周末，还给自然</text></view
		>
		<button class="discovery-search-circle" aria-label="聚焦乡村搜索" @click="focusSearch">
			<image src="/static/discovery/search.png" mode="aspectFit" />
		</button>
		<view v-if="ready" class="discovery-hero-copy"
			><text class="discovery-hero-title">山野有风，</text
			><text class="discovery-hero-title">乡村有你。</text
			><text class="discovery-hero-subtitle">发现不一样的乡村生活</text></view
		>
		<view class="discovery-search-field">
			<button
				class="discovery-search-submit"
				aria-label="搜索乡村"
				@click="emit('search', modelValue.trim())"
			>
				<image src="/static/discovery/search.png" mode="aspectFit" />
			</button>
			<input
				:value="modelValue"
				:focus="focused"
				placeholder="搜索乡村、特色、活动..."
				placeholder-style="color: #536151"
				maxlength="100"
				confirm-type="search"
				@input="updateInput"
				@confirm="emit('search', modelValue.trim())"
				@blur="focused = false"
			/>
		</view>
		<text v-if="ready" class="discovery-hero-credit">AI 示意 · 非实地照片</text>
	</view>
</template>
<style scoped lang="scss">
.discovery-hero {
	position: relative;
	width: 100%;
	height: calc(830rpx + var(--discovery-status));
	border-radius: 0 0 44rpx 44rpx;
	overflow: hidden;
	background: #e5ebdf;
}
.discovery-landscape,
.discovery-wash {
	position: absolute;
	top: 0;
	left: 0;
	width: 100%;
	height: 100%;
}
.discovery-wash {
	background: linear-gradient(
		180deg,
		rgba(249, 248, 239, 0.96) 0%,
		rgba(249, 248, 239, 0.87) 15%,
		rgba(249, 248, 239, 0.36) 32%,
		rgba(25, 56, 32, 0.03) 48%,
		rgba(10, 40, 23, 0.18) 70%,
		rgba(10, 39, 24, 0.62) 100%
	);
	pointer-events: none;
}
.discovery-brand {
	position: absolute;
	top: calc(var(--discovery-status) + 72rpx);
	left: 48rpx;
	right: 140rpx;
	color: #193e2b;
}
.discovery-brand-name {
	display: block;
	font-size: 80rpx;
	line-height: 1.15;
	font-weight: 700;
	font-family: 'STKaiti', 'KaiTi', 'Kaiti SC', 'Songti SC', 'STSong', serif;
}
.discovery-brand-copy {
	display: block;
	font-size: 28rpx;
	line-height: 1.5;
	margin-top: 16rpx;
	color: #4f604e;
}
.discovery-search-circle {
	position: absolute;
	top: calc(var(--discovery-status) + 80rpx);
	right: 40rpx;
	width: 80rpx;
	height: 80rpx;
	border-radius: 50%;
	padding: 0;
	margin: 0;
	background: #fffef8;
	display: flex;
	align-items: center;
	justify-content: center;
}
.discovery-search-circle image {
	width: 40rpx;
	height: 40rpx;
}
.discovery-search-circle::after,
.discovery-search-submit::after {
	border: 0;
}
.discovery-hero-copy {
	position: absolute;
	top: calc(var(--discovery-status) + 438rpx);
	left: 48rpx;
	right: 32rpx;
	color: #fffef8;
	text-shadow: 0 1rpx 5rpx rgba(12, 39, 23, 0.24);
}
.discovery-hero-title {
	display: block;
	font-size: 68rpx;
	line-height: 1.32;
	font-family: 'Songti SC', 'STSong', 'SimSun', serif;
	font-weight: 600;
}
.discovery-hero-subtitle {
	display: block;
	margin-top: 20rpx;
	font-size: 32rpx;
	line-height: 1.5;
}
.discovery-search-field {
	position: absolute;
	bottom: 32rpx;
	left: 48rpx;
	right: 48rpx;
	height: 92rpx;
	display: flex;
	align-items: center;
	border-radius: 52rpx;
	background: rgba(255, 254, 246, 0.96);
	padding: 0 24rpx 0 12rpx;
}
.discovery-search-submit {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 60rpx;
	height: 88rpx;
	padding: 0;
	margin: 0;
	background: transparent;
	flex-shrink: 0;
}
.discovery-search-submit image {
	width: 34rpx;
	height: 34rpx;
}
.discovery-search-field input {
	flex: 1;
	width: 0;
	min-width: 0;
	height: 60rpx;
	line-height: 60rpx;
	font-size: 28rpx;
	color: #344c37;
}
.discovery-hero-credit {
	position: absolute;
	bottom: 4rpx;
	right: 48rpx;
	font-size: 20rpx;
	line-height: 1.2;
	color: rgba(255, 254, 248, 0.9);
}
</style>
