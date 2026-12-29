<script setup lang="ts">
import type { RuiActionSize } from '../../utils/ui-components/types';
import { canActivateRuiButton } from '../../utils/ui-components/presentation';

export type RuiButtonVariant = 'primary' | 'secondary' | 'text' | 'icon';
export type RuiOpenType =
	| 'contact'
	| 'share'
	| 'getPhoneNumber'
	| 'getUserInfo'
	| 'launchApp'
	| 'openSetting'
	| 'feedback'
	| 'chooseAvatar'
	| 'agreePrivacyAuthorization';

const props = withDefaults(
	defineProps<{
		variant?: RuiButtonVariant;
		size?: RuiActionSize;
		disabled?: boolean;
		loading?: boolean;
		openType?: RuiOpenType;
		formType?: 'submit' | 'reset';
		label?: string;
	}>(),
	{ variant: 'primary', size: 'regular', disabled: false, loading: false, label: '' },
);
const emit = defineEmits<{ click: [event: unknown] }>();

function activate(event: unknown) {
	if (!canActivateRuiButton(props.disabled, props.loading)) return;
	emit('click', event);
}
</script>

<template>
	<button
		class="rui-button"
		:class="[`rui-button--${variant}`, `rui-button--${size}`, { 'is-loading': loading }]"
		:disabled="disabled || loading"
		:open-type="openType"
		:form-type="formType"
		:aria-label="label || undefined"
		:aria-busy="loading ? 'true' : undefined"
		@click="activate"
	>
		<view v-if="loading" class="rui-button__spinner" aria-hidden="true" />
		<slot v-else name="icon" />
		<slot />
	</button>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-button {
	box-sizing: border-box;
	min-width: ds.$rui-hit-target-min;
	min-height: 88rpx;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	margin: 0;
	padding: 0 32rpx;
	border: 1rpx solid transparent;
	border-radius: map.get(ds.$rui-radii-rpx, button);
	font-family: ds.$rui-font-family;
	font-size: map.get(ds.$rui-font-sizes-rpx, button);
	font-weight: map.get(ds.$rui-font-weights, medium);
	line-height: map.get(ds.$rui-line-heights, compact);
	text-align: center;
	white-space: normal;
	transition:
		background-color 120ms ease,
		color 120ms ease,
		transform 120ms ease;
}

.rui-button::after {
	border: 0;
}

.rui-button:focus-visible {
	@include ds.rui-focus-ring;
}

.rui-button:active:not(:disabled) {
	transform: scale(0.985);
}

.rui-button--primary {
	background: linear-gradient(135deg, #2b634a 0%, #204a37 100%);
	color: ds.rui-color(surface);
	box-shadow: 0 8rpx 20rpx rgba(36, 83, 62, 0.2);
}

.rui-button--primary:active:not(:disabled) {
	background: ds.rui-color(pressed);
	box-shadow: 0 3rpx 10rpx rgba(25, 60, 43, 0.16);
}

.rui-button--secondary {
	background: ds.rui-color(surface);
	border-color: rgba(36, 83, 62, 0.14);
	color: ds.rui-color(brand);
	box-shadow: 0 2rpx 8rpx rgba(25, 60, 43, 0.04);
}

.rui-button--text {
	padding-right: 16rpx;
	padding-left: 16rpx;
	background: transparent;
	color: ds.rui-color(brand);
}

.rui-button--icon {
	width: 88rpx;
	padding: 0;
	background: transparent;
	color: ds.rui-color(brand);
}

.rui-button--compact {
	padding-right: 24rpx;
	padding-left: 24rpx;
	font-size: map.get(ds.$rui-font-sizes-rpx, label);
}

.rui-button--icon.rui-button--compact {
	width: 88rpx;
	padding: 0;
}

.rui-button:disabled {
	background: ds.rui-color(disabled-background);
	color: ds.rui-color(disabled-text);
	opacity: 1;
}

.rui-button--text:disabled,
.rui-button--icon:disabled {
	background: transparent;
}

.rui-button__spinner {
	width: 28rpx;
	height: 28rpx;
	border: 3rpx solid currentColor;
	border-right-color: transparent;
	border-radius: 50%;
	animation: rui-spin 800ms linear infinite;
}

.is-loading {
	cursor: progress;
}

@keyframes rui-spin {
	to {
		transform: rotate(360deg);
	}
}

@media (prefers-reduced-motion: reduce) {
	.rui-button {
		transition: none;
	}
	.rui-button__spinner {
		animation-duration: 1600ms;
	}
}
</style>
