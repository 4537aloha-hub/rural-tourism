<script setup lang="ts">
import type { RuiIconName } from '../../utils/design-system/icon-registry';
import RuiIcon from './RuiIcon.vue';

withDefaults(
	defineProps<{
		title: string;
		description?: string;
		value?: string;
		icon?: RuiIconName;
		clickable?: boolean;
		showArrow?: boolean;
		divider?: boolean;
	}>(),
	{ description: '', value: '', clickable: false, showArrow: false, divider: true },
);
const emit = defineEmits<{ click: [] }>();
</script>

<template>
	<button
		v-if="clickable"
		class="rui-list-item rui-list-item--interactive"
		:class="{ 'has-divider': divider }"
		@click="emit('click')"
	>
		<RuiIcon v-if="icon" class="rui-list-item__icon" :name="icon" tone="brand" />
		<slot name="leading" />
		<view class="rui-list-item__copy">
			<text class="rui-list-item__title">{{ title }}</text>
			<text v-if="description" class="rui-list-item__description">{{ description }}</text>
		</view>
		<slot name="trailing">
			<text v-if="value" class="rui-list-item__value">{{ value }}</text>
		</slot>
		<RuiIcon
			v-if="showArrow"
			class="rui-list-item__arrow"
			name="forward"
			tone="muted"
			size="small"
		/>
	</button>
	<view v-else class="rui-list-item" :class="{ 'has-divider': divider }">
		<RuiIcon v-if="icon" class="rui-list-item__icon" :name="icon" tone="brand" />
		<slot name="leading" />
		<view class="rui-list-item__copy">
			<text class="rui-list-item__title">{{ title }}</text>
			<text v-if="description" class="rui-list-item__description">{{ description }}</text>
		</view>
		<slot name="trailing">
			<text v-if="value" class="rui-list-item__value">{{ value }}</text>
		</slot>
		<RuiIcon
			v-if="clickable && showArrow"
			class="rui-list-item__arrow"
			name="forward"
			tone="muted"
			size="small"
		/>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-list-item {
	box-sizing: border-box;
	min-width: 0;
	min-height: 96rpx;
	width: 100%;
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin: 0;
	padding: 16rpx 8rpx;
	border: 0;
	border-radius: 0;
	background: transparent;
	color: ds.rui-color(text-primary);
	font-family: ds.$rui-font-family;
	text-align: left;
}
button.rui-list-item::after {
	border: 0;
}
.rui-list-item.has-divider {
	border-bottom: 1rpx solid ds.rui-color(border);
}
.rui-list-item__icon {
	flex: none;
}
.rui-list-item__copy {
	flex: 1;
	min-width: 0;
}
.rui-list-item__title {
	display: block;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	line-height: map.get(ds.$rui-line-heights, heading);
	overflow-wrap: anywhere;
}
.rui-list-item__description {
	display: block;
	margin-top: 4rpx;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.rui-list-item__value {
	flex: none;
	max-width: 42%;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	text-align: right;
	overflow-wrap: anywhere;
}
.rui-list-item__arrow {
	flex: none;
}
.rui-list-item--interactive:active {
	background: ds.rui-color(background);
}
</style>
