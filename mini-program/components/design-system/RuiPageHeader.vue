<script setup lang="ts">
import RuiButton from './RuiButton.vue';
import RuiIcon from './RuiIcon.vue';

withDefaults(
	defineProps<{
		title: string;
		backLabel?: string;
		showBack?: boolean;
		safeArea?: boolean;
	}>(),
	{ backLabel: '返回', showBack: true, safeArea: true },
);
const emit = defineEmits<{ back: [] }>();
</script>

<template>
	<view class="rui-page-header" :class="{ 'uses-safe-area': safeArea }">
		<RuiButton
			v-if="showBack"
			class="rui-page-header__back"
			variant="icon"
			:label="backLabel"
			@click="emit('back')"
		>
			<template #icon
				><RuiIcon name="back" tone="brand" size="medium" :label="backLabel"
			/></template>
		</RuiButton>
		<view v-else class="rui-page-header__side" aria-hidden="true" />
		<text class="rui-page-header__title">{{ title }}</text>
		<view class="rui-page-header__side"><slot name="actions" /></view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-page-header {
	box-sizing: border-box;
	width: 100%;
	min-height: 96rpx;
	display: grid;
	grid-template-columns: 88rpx minmax(0, 1fr) 88rpx;
	align-items: center;
	gap: 8rpx;
	padding: 8rpx 24rpx;
	background: ds.rui-color(background);
}
.rui-page-header.uses-safe-area {
	padding-top: calc(8rpx + constant(safe-area-inset-top));
	padding-top: calc(8rpx + env(safe-area-inset-top));
}
.rui-page-header__back {
	width: 88rpx;
	height: 88rpx;
	min-width: 88rpx;
	min-height: 88rpx;
}
.rui-page-header__title {
	min-width: 0;
	color: ds.rui-color(text-primary);
	font-size: map.get(ds.$rui-font-sizes-rpx, page-title);
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
	text-align: center;
	overflow-wrap: anywhere;
}
.rui-page-header__side {
	width: 88rpx;
	min-height: 88rpx;
	display: flex;
	align-items: center;
	justify-content: flex-end;
}
</style>
