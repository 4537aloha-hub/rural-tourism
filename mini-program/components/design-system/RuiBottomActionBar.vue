<script setup lang="ts">
import RuiButton from './RuiButton.vue';

withDefaults(
	defineProps<{
		primaryLabel: string;
		secondaryLabel?: string;
		primaryDisabled?: boolean;
		secondaryDisabled?: boolean;
		loading?: boolean;
		reserveSpace?: boolean;
	}>(),
	{
		secondaryLabel: '',
		primaryDisabled: false,
		secondaryDisabled: false,
		loading: false,
		reserveSpace: true,
	},
);
const emit = defineEmits<{ primary: []; secondary: [] }>();
</script>

<template>
	<view class="rui-bottom-action-shell">
		<view v-if="reserveSpace" class="rui-bottom-action-reserve" aria-hidden="true" />
		<view class="rui-bottom-action-bar">
			<slot v-if="$slots.secondary" name="secondary" />
			<RuiButton
				v-else-if="secondaryLabel"
				class="rui-bottom-action-bar__secondary"
				variant="secondary"
				:disabled="secondaryDisabled"
				@click="emit('secondary')"
				>{{ secondaryLabel }}</RuiButton
			>
			<slot v-if="$slots.primary" name="primary" />
			<RuiButton
				v-else
				class="rui-bottom-action-bar__primary"
				:disabled="primaryDisabled"
				:loading="loading"
				@click="emit('primary')"
				>{{ primaryLabel }}</RuiButton
			>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../../styles/design-system.tokens' as ds;

.rui-bottom-action-shell {
	width: 100%;
}
.rui-bottom-action-reserve {
	box-sizing: content-box;
					height: 112rpx;
	padding-bottom: constant(safe-area-inset-bottom);
	padding-bottom: env(safe-area-inset-bottom);
}
.rui-bottom-action-bar {
	box-sizing: border-box;
	position: fixed;
	z-index: 20;
	left: 0;
	right: 0;
	bottom: 0;
	display: flex;
	align-items: center;
	gap: 16rpx;
	padding: 12rpx 24rpx;
	padding-bottom: calc(12rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(12rpx + env(safe-area-inset-bottom));
	border-top: 1rpx solid rgba(25, 60, 43, 0.06);
	background: rgba(255, 255, 255, 0.88);
	backdrop-filter: blur(16px);
	-webkit-backdrop-filter: blur(16px);
	box-shadow: 0 -8rpx 28rpx rgba(25, 60, 43, 0.06);
}
.rui-bottom-action-bar__secondary {
	flex: 0 0 auto;
}
.rui-bottom-action-bar__primary {
	flex: 1;
}
</style>
