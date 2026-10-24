<script setup lang="ts">
import { ref, watch } from 'vue';
const props = withDefaults(defineProps<{ src?: string | null; label?: string; lazy?: boolean }>(), {
	src: '',
	label: '乡村图片',
	lazy: true,
});
const state = ref<'loading' | 'loaded' | 'failed'>('loading');
const emit = defineEmits<{ error: []; load: [] }>();
watch(
	() => props.src,
	() => {
		state.value = 'loading';
	},
);
</script>
<template>
	<view class="content-image" role="img" :aria-label="label">
		<view v-if="!src || state !== 'loaded'" class="image-placeholder" role="status">
			<view class="placeholder-symbol" aria-hidden="true" />
			<text>{{
				!src ? '暂无图片' : state === 'failed' ? '图片加载失败' : '图片加载中'
			}}</text>
		</view>
		<image
			v-if="src && state !== 'failed'"
			:key="src"
			:src="src"
			mode="aspectFill"
			:lazy-load="lazy"
			class="image-content"
			@load="
				state = 'loaded';
				emit('load');
			"
			@error="
				state = 'failed';
				emit('error');
			"
		/>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.content-image {
	position: relative;
	display: block;
	width: 100%;
	height: 100%;
	overflow: hidden;
	background: t.$color-placeholder;
}
.image-content,
.image-placeholder {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}
.image-placeholder {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-direction: column;
	gap: t.$space-half;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	padding: t.$space-half;
	box-sizing: border-box;
	text-align: center;
}
.placeholder-symbol {
	width: 80rpx;
	height: 64rpx;
	flex-shrink: 1;
	min-height: 0;
	background: url('/static/images/village-placeholder.png') center / contain no-repeat;
}
</style>
