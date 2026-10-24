<script setup lang="ts">
import { computed } from 'vue';
import { feedbackKind } from '../utils/pageFeedback';
const props = withDefaults(
	defineProps<{
		loading?: boolean;
		error?: string;
		empty?: boolean;
		emptyTitle?: string;
		emptyText?: string;
		actionText?: string;
		loadingTitle?: string;
		loadingText?: string;
		skeleton?: 'cards' | 'detail' | 'map' | 'comparison' | 'lines';
		compact?: boolean;
		showAction?: boolean;
		actionDisabled?: boolean;
	}>(),
	{
		loading: false,
		error: '',
		empty: false,
		emptyTitle: '暂时没有内容',
		emptyText: '试试调整条件，发现更多乡村。',
		actionText: '重新加载',
		loadingTitle: '正在加载乡村资料',
		loadingText: '请稍候，资料加载后将在这里显示。',
		skeleton: 'cards',
		compact: false,
		showAction: true,
		actionDisabled: false,
	},
);
const emit = defineEmits<{ action: [] }>();
const state = computed(() => feedbackKind(props.loading, props.error, props.empty));
function action() {
	if (!props.actionDisabled && (state.value === 'error' || state.value === 'empty'))
		emit('action');
}
</script>
<template>
	<view
		v-if="state !== 'hidden'"
		class="feedback-state"
		:class="[{ compact }, `state-${state}`]"
		:aria-busy="state === 'loading'"
		role="status"
	>
		<view
			v-if="state === 'loading'"
			class="skeleton"
			:class="`skeleton-${compact ? 'lines' : skeleton}`"
			aria-hidden="true"
		>
			<view class="skeleton-picture" /><view class="skeleton-line wide" /><view
				class="skeleton-line"
			/><view class="skeleton-line short" />
		</view>
		<view class="state-symbol" aria-hidden="true">
			<view v-if="state === 'empty'" class="state-leaf" />
			<text v-else>{{ state === 'loading' ? '…' : '!' }}</text>
		</view>
		<text class="state-title">{{
			state === 'loading' ? loadingTitle : state === 'error' ? '暂时无法加载' : emptyTitle
		}}</text>
		<text class="state-copy">{{
			state === 'loading' ? loadingText : state === 'error' ? error : emptyText
		}}</text>
		<button
			v-if="state !== 'loading' && showAction"
			class="button secondary state-action"
			:disabled="actionDisabled"
			:aria-label="actionText"
			@click="action"
		>
			{{ actionText }}
		</button>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.feedback-state {
	padding: t.$space-3 24rpx;
	text-align: center;
	display: flex;
	flex-direction: column;
	align-items: center;
}
.state-symbol {
	display: flex;
	align-items: center;
	justify-content: center;
	color: t.$color-primary;
	background: t.$color-surface-soft;
	width: t.$space-5;
	height: t.$space-5;
	border-radius: t.$radius-round;
	font-size: 40rpx;
}
.state-leaf {
	width: 28rpx;
	height: 40rpx;
	background: t.$color-sage;
	border-radius: 28rpx 0 28rpx 0;
	transform: rotate(-20deg);
}
.state-error .state-symbol {
	color: t.$color-error;
	background: t.$color-error-bg;
}
.state-title {
	font-size: t.$font-card;
	margin-top: 24rpx;
	font-weight: t.$weight-semibold;
	line-height: t.$line-heading;
}
.state-copy {
	font-size: t.$font-small;
	line-height: t.$line-body;
	margin-top: t.$space-half;
	color: t.$color-text-secondary;
	max-width: 100%;
	overflow-wrap: anywhere;
}
.state-action {
	margin-top: 24rpx;
	width: auto;
	max-width: 100%;
	padding: t.$space-1 t.$space-2;
	height: auto;
	min-height: t.$control-height;
	line-height: t.$line-body;
	white-space: normal;
}
.compact {
	padding: t.$space-1 t.$space-half;
}
.compact .state-symbol {
	display: none;
}
.compact .state-title {
	font-size: t.$font-body;
	margin-top: t.$space-half;
}
.compact .state-copy {
	font-size: t.$font-caption;
}
.skeleton {
	width: 100%;
	max-width: 700rpx;
	margin-bottom: t.$space-1;
	text-align: left;
}
.skeleton-picture,
.skeleton-line {
	background: t.$color-placeholder;
	border-radius: t.$radius-tag;
}
.skeleton-picture {
	height: 200rpx;
	margin-bottom: t.$space-1;
}
.skeleton-line {
	height: 24rpx;
	width: 75%;
	margin: t.$space-1 0;
}
.skeleton-line.wide {
	width: 95%;
}
.skeleton-line.short {
	width: 45%;
}
.skeleton-detail .skeleton-picture {
	height: 300rpx;
}
.skeleton-map .skeleton-picture {
	height: 360rpx;
}
.skeleton-comparison .skeleton-picture {
	height: 240rpx;
}
.skeleton-lines .skeleton-picture {
	display: none;
}
</style>
