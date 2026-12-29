<script setup lang="ts">
import type { RuiIconName } from '../../utils/design-system/icon-registry';
import RuiIcon from './RuiIcon.vue';

withDefaults(
	defineProps<{
		title: string;
		description?: string;
		icon?: RuiIconName;
		actionLabel?: string;
	}>(),
	{ description: '', actionLabel: '' },
);
const emit = defineEmits<{ action: [] }>();
</script>

<template>
	<view class="rui-section-header">
		<view class="rui-section-header__copy">
			<view class="rui-section-header__title-row">
				<RuiIcon v-if="icon" :name="icon" size="medium" />
				<text class="rui-section-header__title">{{ title }}</text>
			</view>
			<text v-if="description" class="rui-section-header__description">{{
				description
			}}</text>
		</view>
		<view v-if="$slots.action || actionLabel" class="rui-section-header__action">
			<slot name="action">
				<button class="rui-section-header__action-button" @click="emit('action')">
					{{ actionLabel }}
					<RuiIcon name="forward" size="small" tone="muted" aria-hidden="true" />
				</button>
			</slot>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-section-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 24rpx;
	min-width: 0;
}
.rui-section-header__copy {
	flex: 1;
	min-width: 0;
}
.rui-section-header__title-row {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
}
.rui-section-header__title {
	min-width: 0;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, section-title);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
	overflow-wrap: anywhere;
}
.rui-section-header__description {
	display: block;
	margin-top: 8rpx;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	overflow-wrap: anywhere;
}
.rui-section-header__action {
	flex: none;
}
.rui-section-header__action-button {
	min-height: 88rpx;
	display: inline-flex;
	align-items: center;
	gap: 6rpx;
	margin: 0;
	padding: 0 4rpx 0 12rpx;
	background: transparent;
	color: ds.rui-color(brand);
	font-family: ds.$rui-font-family;
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, compact);
}
.rui-section-header__action-button::after {
	border: 0;
}
</style>
