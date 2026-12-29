<script setup lang="ts">
import { ref } from 'vue';
import ContentImage from './ContentImage.vue';
import DetailLineIcon from './DetailLineIcon.vue';
import RuiSearchBar from './design-system/RuiSearchBar.vue';
import { getStatusBarInset } from '../utils/navigationInset';

const props = withDefaults(
	defineProps<{
		modelValue: string;
		locationLabel?: string;
		locationStatus?: 'locating' | 'ready' | 'error';
	}>(),
	{
		locationLabel: '获取位置失败',
		locationStatus: 'error',
	},
);
const emit = defineEmits<{
	'update:modelValue': [value: string];
	search: [keyword?: string];
	anchorTap: [];
}>();
const ready = ref(false);
const inset = getStatusBarInset();
</script>
<template>
	<view class="discovery-hero" :style="{ '--discovery-status': `${inset}px` }">
		<ContentImage
			class="discovery-landscape"
			src="/static/images/hero-village-real.jpg"
			label="古村风景实景图"
			:lazy="false"
			@load="ready = true"
			@error="ready = false"
		/>
		<view class="discovery-wash" :class="{ 'is-ready': ready }" aria-hidden="true" />

		<!-- 左上角真实定位锚点，右侧预留小程序胶囊安全区 -->
		<view class="discovery-top-bar">
			<button
				class="discovery-anchor"
				:class="{ 'is-error': props.locationStatus === 'error' }"
				:aria-label="
					props.locationStatus === 'error'
						? '获取位置失败，点击重试定位'
						: `当前位置：${props.locationLabel}`
				"
				@click="emit('anchorTap')"
			>
				<DetailLineIcon
					name="map-pin"
					:size="26"
					:color="props.locationStatus === 'error' ? '#6b7a71' : '#1E4D3B'"
					:stroke-width="1.8"
				/>
				<text class="discovery-anchor__text">{{ props.locationLabel }}</text>
				<DetailLineIcon
					:name="props.locationStatus === 'error' ? 'refresh-cw' : 'chevron-right'"
					:size="22"
					color="#5C6B62"
					:stroke-width="1.8"
				/>
			</button>
		</view>

		<!-- 底部悬浮圆角胶囊搜索栏 -->
		<view class="discovery-search-dock">
			<RuiSearchBar
				class="discovery-search-field"
				:model-value="modelValue"
				placeholder="搜索乡村、古村或玩法"
				@update:model-value="emit('update:modelValue', $event)"
				@search="emit('search', $event)"
			/>
		</view>
	</view>
</template>
<style scoped lang="scss">
@use 'sass:map';
@use '../styles/design-system.tokens' as ds;

.discovery-hero {
	position: relative;
	width: 100%;
	height: calc(456rpx + var(--discovery-status));
	border-radius: 0 0 36rpx 36rpx;
	overflow: hidden;
	background: #edf3ee;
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
		rgba(241, 246, 242, 0.92) 0%,
		rgba(241, 246, 242, 0.52) 22%,
		rgba(241, 246, 242, 0.04) 46%,
		rgba(21, 52, 38, 0.18) 66%,
		rgba(19, 48, 35, 0.62) 86%,
		rgba(17, 44, 32, 0.82) 100%
	);
	pointer-events: none;
	opacity: 0.72;
	transition: opacity var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1));
}

.discovery-wash.is-ready {
	opacity: 1;
}

.discovery-top-bar {
	position: absolute;
	top: calc(var(--discovery-status) + 18rpx);
	left: 32rpx;
	right: 220rpx;
	z-index: 2;
	display: flex;
	align-items: center;
	animation: heroSoftReveal 240ms var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)) both;
}

.discovery-anchor {
	margin: 0;
	padding: 0 18rpx 0 16rpx;
	height: 56rpx;
	border-radius: 999rpx;
	border: 1rpx solid rgba(255, 255, 255, 0.42);
	background: rgba(255, 255, 255, 0.36);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	line-height: 1;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease;
}

.discovery-anchor:active {
	transform: scale(0.97);
	background: rgba(255, 255, 255, 0.54);
}

.discovery-anchor::after {
	border: 0;
}

.discovery-anchor__text {
	font-size: 24rpx;
	font-weight: 600;
	color: #1e4d3b;
	letter-spacing: 0.02em;
	white-space: nowrap;
}

.discovery-anchor.is-error .discovery-anchor__text {
	color: #5c6b62;
	font-weight: 500;
}

.discovery-search-dock {
	position: absolute;
	bottom: 32rpx;
	left: 32rpx;
	right: 32rpx;
	z-index: 2;
	display: flex;
	align-items: center;
	animation: heroSoftReveal 240ms var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)) 30ms both;
}

.discovery-search-field {
	width: 100%;
	min-width: 0;
}

.discovery-search-field :deep(.rui-search) {
	min-height: 86rpx;
	height: 86rpx;
	padding: 0 20rpx 0 16rpx;
	border: 1rpx solid rgba(255, 255, 255, 0.76);
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.95);
	backdrop-filter: blur(14px);
	-webkit-backdrop-filter: blur(14px);
	box-shadow: 0 12rpx 30rpx rgba(16, 40, 27, 0.14);
}

.discovery-search-field :deep(.rui-search__search-button) {
	width: 56rpx;
	height: 72rpx;
}

.discovery-search-field :deep(.rui-search__input) {
	height: 68rpx;
	line-height: 68rpx;
	font-size: 26rpx;
	color: ds.rui-color(text-primary);
}

@keyframes heroSoftReveal {
	from {
		opacity: 0;
		transform: translate3d(0, 16rpx, 0);
	}
	to {
		opacity: 1;
		transform: translate3d(0, 0, 0);
	}
}

@media (prefers-reduced-motion: reduce) {
	.discovery-top-bar,
	.discovery-search-dock {
		animation: none !important;
	}
	.discovery-wash,
	.discovery-anchor {
		transition: none !important;
	}
}
</style>
