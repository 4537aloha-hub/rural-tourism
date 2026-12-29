<script setup lang="ts">
import { computed } from 'vue';
import { canRunRuiFeedbackAction } from '../utils/ui-components/presentation';
import { feedbackKind } from '../utils/pageFeedback';

const props = withDefaults(
	defineProps<{
		loading?: boolean;
		error?: string;
		errorTitle?: string;
		errorText?: string;
		empty?: boolean;
		emptyTitle?: string;
		emptyText?: string;
		actionText?: string;
		secondaryActionText?: string;
		retrying?: boolean;
		loadingTitle?: string;
		loadingText?: string;
		skeleton?: 'cards' | 'detail' | 'map' | 'comparison' | 'lines';
		compact?: boolean;
		showAction?: boolean;
		actionDisabled?: boolean;
		hideEmptyText?: boolean;
		emptyIllustration?: 'villages' | 'ecology' | 'none';
		illustrationRoot?: string;
	}>(),
	{
		loading: false,
		error: '',
		errorTitle: '暂时无法加载',
		errorText: '当前内容暂时无法加载，请稍后重试。',
		empty: false,
		emptyTitle: '暂时没有内容',
		emptyText: '试试调整条件，发现更多乡村。',
		actionText: '重新加载',
		secondaryActionText: '',
		retrying: false,
		loadingTitle: '正在加载乡村资料',
		loadingText: '请稍候，资料加载后将在这里显示。',
		skeleton: 'cards',
		compact: false,
		showAction: true,
		actionDisabled: false,
		hideEmptyText: false,
		emptyIllustration: 'villages',
		illustrationRoot: '/static/ui/illustrations',
	},
);
const emit = defineEmits<{ action: []; secondaryAction: [] }>();
const state = computed(() => feedbackKind(props.loading, props.error, props.empty));
const illustration = computed(() => {
	if (state.value === 'empty' && props.emptyIllustration !== 'none')
		return `${props.illustrationRoot.replace(/\/$/, '')}/empty-${props.emptyIllustration}.png`;
	return '';
});
function action() {
	if (canRunRuiFeedbackAction(state.value, props.actionDisabled)) emit('action');
}
function secondaryAction() {
	if (state.value === 'error' && !props.actionDisabled) emit('secondaryAction');
}
</script>
<template>
	<view
		v-if="state !== 'hidden'"
		class="feedback-state"
		:class="[{ compact }, `state-${state}`]"
		:aria-busy="state === 'loading'"
		:role="state === 'error' ? 'alert' : 'status'"
	>
		<view
			v-if="state === 'loading'"
			class="skeleton"
			:class="`skeleton-${compact ? 'lines' : skeleton}`"
			aria-hidden="true"
		>
			<view v-if="!compact && skeleton !== 'lines'" class="skeleton-picture" />
			<view class="skeleton-line wide" />
			<view class="skeleton-line" />
			<view class="skeleton-line short" />
		</view>

		<slot v-if="state === 'empty'" name="empty-visual" />
		<image
			v-if="illustration"
			class="state-illustration"
			:src="illustration"
			mode="aspectFit"
			alt=""
			aria-hidden="true"
		/>
		<text class="state-title">{{
			state === 'loading' ? loadingTitle : state === 'error' ? errorTitle : emptyTitle
		}}</text>
		<text
			v-if="
				state === 'error' ||
				(state === 'loading' ? loadingText : !hideEmptyText && emptyText)
			"
			class="state-copy"
			>{{
				state === 'loading'
					? loadingText
					: state === 'error'
						? errorText
						: emptyText
			}}</text
		>
		<button
			v-if="state === 'error' && showAction"
			class="state-action error-retry-button"
			:class="{ 'is-retrying': retrying }"
			:disabled="actionDisabled || retrying"
			:aria-label="actionText"
			@click="action"
		>
			{{ actionText }}
		</button>
		<button
			v-else-if="state === 'empty' && showAction"
			class="state-action button secondary"
			:disabled="actionDisabled"
			:aria-label="actionText"
			@click="action"
		>
			{{ actionText }}
		</button>
		<button
			v-if="state === 'error' && secondaryActionText"
			class="error-secondary-action"
			@click="secondaryAction"
		>
			{{ secondaryActionText }}
		</button>
	</view>
</template>
<style scoped lang="scss">
@use 'sass:map';
@use '../styles/design-system.tokens' as ds;
.feedback-state {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	padding: 48rpx 24rpx;
	text-align: center;
	display: flex;
	flex-direction: column;
	align-items: center;
}
.feedback-state.state-error {
	padding: 56px 24px 64px;
	background: transparent;
	border: 0;
	box-shadow: none;
}
.state-illustration {
	width: 200rpx;
	height: 160rpx;
	margin-bottom: 8rpx;
}
.state-title {
	font-size: map.get(ds.$rui-font-sizes-rpx, body);
	margin-top: 12rpx;
	font-weight: map.get(ds.$rui-font-weights, semibold);
	line-height: map.get(ds.$rui-line-heights, heading);
	color: ds.rui-color(text-primary);
}
.state-error .state-title {
	margin-top: 0;
	font-size: 15px;
	font-weight: 500;
	line-height: 1.4;
	color: #1d2129;
}
.state-copy {
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	line-height: map.get(ds.$rui-line-heights, body);
	margin-top: 8rpx;
	color: #86909c;
	max-width: 100%;
	overflow-wrap: anywhere;
}
.state-error .state-copy {
	margin-top: 6px;
	max-width: 280px;
	font-size: 12.5px;
	font-weight: 400;
	line-height: 1.45;
	color: #86909c;
}
.state-action {
	margin-top: 24rpx;
	max-width: 100%;
}
.error-retry-button {
	margin: 20px 0 0;
	padding: 0 36px;
	height: 42px;
	line-height: 42px;
	border: 0;
	border-radius: 999px;
	background: #1e4d3b;
	color: #ffffff;
	font-size: 14px;
	font-weight: 500;
	box-shadow: 0 6px 16px rgba(30, 77, 59, 0.16);
	transition: transform 140ms ease, box-shadow 140ms ease, opacity 140ms ease;
}
.error-retry-button:active:not(:disabled) {
	transform: scale(0.97);
	box-shadow: 0 3px 10px rgba(30, 77, 59, 0.14);
}
.error-retry-button.is-retrying {
	opacity: 0.72;
}
.error-secondary-action {
	margin: 20rpx 0 0;
	padding: 8rpx 20rpx;
	border: 0;
	background: transparent;
	color: #5c6b62;
	font-size: 26rpx;
	font-weight: 500;
	line-height: 1.4;
}
.error-secondary-action::after {
	border: 0;
}
.error-secondary-action:active {
	color: #1e4d36;
}
.compact {
	padding: 12rpx 8rpx;
}
.compact.state-error {
	padding: 28px 16px;
}
.compact .state-illustration {
	width: 112rpx;
	height: 88rpx;
	margin: 0;
}
.compact .state-title {
	font-size: map.get(ds.$rui-font-sizes-rpx, caption);
	margin-top: 8rpx;
}
.compact .state-copy {
	font-size: 22rpx;
}
.skeleton {
	width: 100%;
	max-width: 700rpx;
	margin-bottom: 16rpx;
	text-align: left;
}
.skeleton-picture,
.skeleton-line {
	background: #eaece6;
	border-radius: 16rpx;
}
.skeleton-picture {
	height: 200rpx;
	margin-bottom: 16rpx;
}
.skeleton-line {
	height: 24rpx;
	width: 75%;
	margin: 16rpx 0;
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
.skeleton-lines .skeleton-line {
	margin-top: 8rpx;
	margin-bottom: 8rpx;
}

.state-action::after {
	border: 0;
}
.state-action:disabled {
	background: ds.rui-color(disabled-background);
	color: ds.rui-color(disabled-text);
}
.error-retry-button:disabled {
	background: #1e4d3b;
	color: #ffffff;
	opacity: 0.55;
}
</style>
