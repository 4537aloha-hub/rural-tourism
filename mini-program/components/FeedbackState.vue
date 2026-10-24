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
		:class="{ compact }"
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
		<view class="state-symbol">{{
			state === 'loading' ? '…' : state === 'error' ? '!' : '叶'
		}}</view>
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
.feedback-state {
	padding: 44rpx 24rpx;
	text-align: center;
	display: flex;
	flex-direction: column;
	align-items: center;
}
.state-symbol {
	color: #76906a;
	background: #e9efdf;
	width: 80rpx;
	height: 80rpx;
	line-height: 80rpx;
	border-radius: 50%;
	font-size: 40rpx;
}
.state-title {
	font-size: 32rpx;
	margin-top: 26rpx;
	font-weight: 600;
}
.state-copy {
	font-size: 25rpx;
	line-height: 1.8;
	margin-top: 14rpx;
	color: #607055;
	overflow-wrap: anywhere;
}
.state-action {
	margin-top: 30rpx;
	width: auto;
	padding: 0 40rpx;
	height: auto;
	min-height: 80rpx;
	line-height: 1.7;
	padding-top: 16rpx;
	padding-bottom: 16rpx;
	white-space: normal;
}
.compact {
	padding: 22rpx 12rpx;
}
.compact .state-symbol {
	display: none;
}
.compact .state-title {
	font-size: 27rpx;
	margin-top: 12rpx;
}
.compact .state-copy {
	font-size: 23rpx;
}
.skeleton {
	width: 100%;
	max-width: 700rpx;
	margin-bottom: 18rpx;
	text-align: left;
}
.skeleton-picture,
.skeleton-line {
	background: #e5ebdd;
	border-radius: 10rpx;
}
.skeleton-picture {
	height: 200rpx;
	margin-bottom: 20rpx;
}
.skeleton-line {
	height: 22rpx;
	width: 75%;
	margin: 14rpx 0;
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
	background: linear-gradient(90deg, #e5ebdd 48%, transparent 48%, transparent 52%, #e5ebdd 52%);
}
.skeleton-lines .skeleton-picture {
	display: none;
}
</style>
