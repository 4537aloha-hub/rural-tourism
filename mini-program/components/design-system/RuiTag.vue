<script setup lang="ts">
import type { RuiTagTone } from '../../utils/ui-components/types';

withDefaults(
	defineProps<{
		tone?: RuiTagTone;
		variant?: 'tag' | 'filter';
		selected?: boolean;
		selectable?: boolean;
		disabled?: boolean;
		label?: string;
	}>(),
	{
		tone: 'neutral',
		variant: 'tag',
		selected: false,
		selectable: false,
		disabled: false,
		label: '',
	},
);
const emit = defineEmits<{ select: [] }>();
</script>

<template>
	<button
		v-if="selectable"
		class="rui-tag"
		:class="[`rui-tag--${tone}`, { 'rui-tag--filter': variant === 'filter', 'is-selected': selected }]"
		:disabled="disabled"
		:aria-pressed="selected"
		:aria-label="label || undefined"
		@click="!disabled && emit('select')"
	>
		<slot />
	</button>
	<view
		v-else
		class="rui-tag"
		:class="[`rui-tag--${tone}`, { 'rui-tag--filter': variant === 'filter', 'is-selected': selected }]"
		:aria-label="label || undefined"
	>
		<slot />
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-tag {
	box-sizing: border-box;
	min-height: 48rpx;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	margin: 0;
	padding: 6rpx 16rpx;
	border: 1rpx solid transparent;
	border-radius: map.get(ds.$rui-radii-rpx, pill);
	font-family: ds.$rui-font-family;
	font-size: map.get(ds.$rui-font-sizes-rpx, label);
	font-weight: map.get(ds.$rui-font-weights, regular);
	line-height: map.get(ds.$rui-line-heights, compact);
	white-space: normal;
}

button.rui-tag::after {
	border: 0;
	border-radius: map.get(ds.$rui-radii-rpx, pill);
}
.rui-tag--neutral {
	background: #f2f3f5;
	color: #4e5969;
}
.rui-tag--filter {
	min-height: 64rpx;
	height: 64rpx;
	padding: 0 24rpx;
	border: 1rpx solid #f0f1f3;
	border-radius: map.get(ds.$rui-radii-rpx, pill);
	background: #ffffff;
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
	color: #1d2129;
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	font-weight: map.get(ds.$rui-font-weights, medium);
	line-height: 1;
	white-space: nowrap;
}
.rui-tag--brand {
	background: #f2f3f5;
	color: #4e5969;
}
.rui-tag--accent {
	background: ds.rui-color(accent);
	color: #765700;
}
.rui-tag--success {
	background: #f2f3f5;
	color: #1e4d3b;
	font-weight: 600;
}
.rui-tag--warning {
	background: #fff0d6;
	color: ds.rui-color(warning);
}
.rui-tag--error {
	background: #faefeb;
	color: ds.rui-color(error);
}
.rui-tag.is-selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
}
.rui-tag:disabled {
	background: ds.rui-color(disabled-background);
	color: ds.rui-color(disabled-text);
}
</style>
