<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { resolveMediaUrl } from '../api/runtime';
import { onApiBaseUrlChange } from '../config/api';
const props = withDefaults(
	defineProps<{
		src?: string | null;
		label?: string;
		lazy?: boolean;
		showPlaceholderText?: boolean;
		mode?: 'aspectFill' | 'aspectFit' | 'widthFix';
		placeholderSrc?: string;
	}>(),
	{
		src: '',
		label: '乡村图片',
		lazy: true,
		showPlaceholderText: true,
		mode: 'aspectFill',
		placeholderSrc: '/static/ui/illustrations/village-placeholder.png',
	},
);
const endpointTick = ref(0);
const unsubscribeApiChange = onApiBaseUrlChange(() => {
	endpointTick.value += 1;
});
onUnmounted(unsubscribeApiChange);

const resolvedSrc = computed(() => {
	void endpointTick.value;
	return resolveMediaUrl(props.src);
});
const state = ref<'loading' | 'loaded' | 'failed'>('loading');
const emit = defineEmits<{ error: []; load: [] }>();
watch(
	() => resolvedSrc.value,
	(nextUrl) => {
		state.value = 'loading';
		if (nextUrl) {
			console.log('coverUrl:', props.src, '->', nextUrl);
		}
	},
	{ immediate: true },
);
function handleImageError(event: unknown) {
	console.error('cover image load error:', resolvedSrc.value, event);
	const isWechatRuntime =
		typeof wx !== 'undefined' && typeof wx.getSystemInfoSync === 'function';
	if (!isWechatRuntime) {
		state.value = 'failed';
	}
	emit('error');
}
</script>
<template>
	<view class="content-image" role="img" :aria-label="label">
		<view
			v-if="!src || state !== 'loaded'"
			class="image-placeholder"
			role="status"
			:aria-label="
				!src
					? '没有图片，显示乡村插画占位'
					: state === 'failed'
						? '图片加载失败'
						: '图片正在加载'
			"
		>
			<image
				v-if="!src || state === 'failed'"
				class="placeholder-landscape"
				:src="placeholderSrc"
				mode="aspectFill"
				:lazy-load="false"
				aria-hidden="true"
			/>
			<text v-if="showPlaceholderText" class="placeholder-caption">{{
				!src ? '暂无图片' : state === 'failed' ? '图片加载失败' : '图片加载中'
			}}</text>
		</view>
		<image
			v-if="src && state !== 'failed'"
			:key="resolvedSrc"
			:src="resolvedSrc"
			:mode="mode"
			:lazy-load="lazy"
			class="image-content"
			:alt="label"
			@load="
				state = 'loaded';
				emit('load');
			"
			@error="handleImageError"
		/>
	</view>
</template>
<style scoped lang="scss">
@use 'sass:map';
@use '../styles/design-system.tokens' as ds;
.content-image {
	position: relative;
	display: block;
	width: 100%;
	height: 100%;
	overflow: hidden;
	background: ds.rui-color(background);
}
.image-content,
.image-placeholder {
	position: absolute;
	inset: 0;
	display: block;
	width: 100%;
	height: 100%;
}
.image-placeholder {
	background: #f2f3f5;
}
.placeholder-landscape {
	position: absolute;
	inset: 0;
	display: block;
	width: 100%;
	height: 100%;
}
.placeholder-caption {
	position: absolute;
	z-index: 2;
	left: 16rpx;
	bottom: 14rpx;
	max-width: calc(100% - 32rpx);
	padding: 4rpx 14rpx;
	border: 1rpx solid rgba(255, 255, 255, 0.72);
	border-radius: map.get(ds.$rui-radii-rpx, pill);
	background: rgba(255, 255, 255, 0.88);
	color: ds.rui-color(text-secondary);
	font-size: 20rpx;
	font-weight: map.get(ds.$rui-font-weights, medium);
	line-height: 1.4;
}
</style>
