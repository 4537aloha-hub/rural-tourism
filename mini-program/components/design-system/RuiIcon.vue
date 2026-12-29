<script setup lang="ts">
import { computed } from 'vue';
import {
	tryResolveRuiIconPath,
	type RuiIconName,
	type RuiIconSize,
	type RuiIconTone,
} from '../../utils/design-system/icon-registry';

const props = withDefaults(
	defineProps<{
		name: RuiIconName;
		tone?: RuiIconTone;
		size?: RuiIconSize;
		label?: string;
		disabled?: boolean;
		assetRoot?: string;
	}>(),
	{
		tone: 'brand',
		size: 'medium',
		label: '',
		disabled: false,
		assetRoot: '/static/ui',
	},
);

const source = computed(() => tryResolveRuiIconPath(props.name, props.tone, props.assetRoot));
</script>

<template>
	<image
		v-if="source"
		class="rui-icon"
		:class="[`rui-icon--${size}`, { 'rui-icon--disabled': disabled }]"
		:src="source"
		:alt="label"
		:aria-label="label || undefined"
		:aria-hidden="label ? undefined : 'true'"
		:aria-disabled="disabled ? 'true' : undefined"
		mode="aspectFit"
	/>
	<view
		v-else
		class="rui-icon rui-icon--unavailable"
		role="img"
		:aria-label="label ? `${label}图标不可用` : undefined"
		:aria-hidden="label ? undefined : 'true'"
	/>
</template>

<style lang="scss" scoped>
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

:host {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	font-size: 0;
	flex-shrink: 0;
	vertical-align: middle;
}

.rui-icon {
	display: block;
	flex: 0 0 auto;
	flex-shrink: 0;
	line-height: 1;
	vertical-align: middle;
}

.rui-icon--small {
	width: map.get(ds.$rui-icon-sizes-rpx, small);
	height: map.get(ds.$rui-icon-sizes-rpx, small);
}

.rui-icon--medium {
	width: map.get(ds.$rui-icon-sizes-rpx, medium);
	height: map.get(ds.$rui-icon-sizes-rpx, medium);
}

.rui-icon--large {
	width: map.get(ds.$rui-icon-sizes-rpx, large);
	height: map.get(ds.$rui-icon-sizes-rpx, large);
}

.rui-icon--disabled {
	opacity: 0.48;
}

.rui-icon--unavailable {
	box-sizing: border-box;
	border: 1rpx solid ds.rui-color(border);
	border-radius: map.get(ds.$rui-radii-rpx, small);
	background: ds.rui-color(disabled-background);
}
</style>
