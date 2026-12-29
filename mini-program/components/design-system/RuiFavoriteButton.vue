<script setup lang="ts">
const props = withDefaults(
	defineProps<{
		saved: boolean;
		busy?: boolean;
		disabled?: boolean;
		label?: string;
		tone?: 'brand' | 'inverse';
		overlay?: boolean;
	}>(),
	{ busy: false, disabled: false, label: '乡村', tone: 'brand', overlay: false },
);
const emit = defineEmits<{ toggle: [] }>();

function handleToggle() {
	if (!props.disabled && !props.busy) {
		emit('toggle');
	}
}
</script>

<template>
	<button
		class="rui-favorite-button"
		:class="{
			'rui-favorite-button--overlay': overlay || tone === 'inverse',
			'is-saved': saved,
		}"
		:disabled="disabled || busy"
		:aria-label="`${saved ? '取消收藏' : '收藏'}${label}`"
		:aria-pressed="saved"
		@click.stop="handleToggle"
	>
		<image
			class="rui-favorite-button__icon"
			:src="saved ? '/static/icons/favorite-active.png' : '/static/icons/favorite.png'"
			mode="aspectFit"
			:alt="saved ? '已收藏' : '未收藏'"
		/>
	</button>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-favorite-button {
	box-sizing: border-box;
	flex: 0 0 72rpx;
	width: 72rpx;
	height: 72rpx;
	min-width: 72rpx;
	min-height: 72rpx;
	margin: 0;
	padding: 0;
	border: 1rpx solid rgba(36, 83, 62, 0.12);
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.94);
	box-shadow: map.get(ds.$rui-shadows, card);
	display: flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	font-size: 0;
	transition: transform 140ms ease, background-color 160ms ease;
}

.rui-favorite-button::after {
	border: 0;
}

.rui-favorite-button:active:not(:disabled) {
	transform: scale(0.92);
}

.rui-favorite-button--overlay {
	background: rgba(18, 42, 30, 0.36);
	border-color: rgba(255, 255, 255, 0.34);
	backdrop-filter: blur(10px);
	-webkit-backdrop-filter: blur(10px);
	box-shadow: 0 6rpx 16rpx rgba(16, 38, 27, 0.16);
}

.rui-favorite-button--overlay.is-saved {
	background: rgba(255, 255, 255, 0.92);
	border-color: rgba(30, 77, 59, 0.14);
}

.rui-favorite-button:disabled {
	opacity: 0.55;
}

.rui-favorite-button__icon {
	width: 36rpx;
	height: 36rpx;
	display: block;
	flex-shrink: 0;
}
</style>
