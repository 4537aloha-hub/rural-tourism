<script setup lang="ts">
import { computed } from 'vue';
import type { RuiInfoItem } from '../../utils/ui-components/types';
import { visibleRuiInfoItems } from '../../utils/ui-components/presentation';
import RuiIcon from './RuiIcon.vue';

const props = defineProps<{ items: readonly RuiInfoItem[]; columns?: 1 | 2 }>();
const visibleItems = computed(() => visibleRuiInfoItems(props.items));
const resolvedColumns = computed(() => props.columns ?? (visibleItems.value.length < 2 ? 1 : 2));
</script>

<template>
	<view class="rui-info-grid" :class="`rui-info-grid--${resolvedColumns}`">
		<view
			v-for="(item, index) in visibleItems"
			:key="item.key"
			class="rui-info-grid__item"
			:class="{
				'rui-info-grid__item--span':
					resolvedColumns === 2 &&
					visibleItems.length % 2 === 1 &&
					index === visibleItems.length - 1,
			}"
		>
			<RuiIcon v-if="item.icon" :name="item.icon" tone="brand" size="medium" />
			<view class="rui-info-grid__copy">
				<text class="rui-info-grid__label">{{ item.label }}</text>
				<text class="rui-info-grid__value">{{ item.value }}</text>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-info-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 16rpx;
	min-width: 0;
}
.rui-info-grid--1 {
	grid-template-columns: minmax(0, 1fr);
}
.rui-info-grid__item {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 16rpx;
	min-width: 0;
	min-height: 104rpx;
	padding: 16rpx;
	border-radius: 16rpx;
	background: ds.rui-color(background);
}
.rui-info-grid__item--span {
	grid-column: 1 / -1;
}
.rui-info-grid__copy {
	flex: 1;
	min-width: 0;
}
.rui-info-grid__label {
	display: block;
	color: ds.rui-color(text-secondary);
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, compact);
}
.rui-info-grid__value {
	display: block;
	margin-top: 6rpx;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
	overflow-wrap: anywhere;
}
</style>
