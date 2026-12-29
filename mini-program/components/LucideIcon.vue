<script setup lang="ts">
import DetailLineIcon, { type DetailIconName } from './DetailLineIcon.vue';

export type LucideIconName = DetailIconName;

withDefaults(
	defineProps<{
		name: LucideIconName;
		size?: number;
		color?: string;
		strokeWidth?: number;
		spin?: boolean;
	}>(),
	{
		size: 36,
		color: '#1E4D36',
		strokeWidth: 1.65,
		spin: false,
	},
);
</script>

<template>
	<DetailLineIcon
		:name="name"
		:size="size"
		:color="color"
		:stroke-width="strokeWidth"
		:spin="spin"
	/>
</template>

<style scoped lang="scss">
:host {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	font-size: 0;
	flex-shrink: 0;
	vertical-align: middle;
}
</style>
