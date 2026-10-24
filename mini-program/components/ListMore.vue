<script setup lang="ts">
defineProps<{ loading: boolean; error?: string; hasMore: boolean; count: number; total: number }>();
defineEmits<{ more: []; retry: [] }>();
</script>
<template>
	<view class="list-more" role="status" :aria-busy="loading">
		<text>已展示 {{ count }} / {{ total }} 条</text>
		<text v-if="error" class="list-error">{{ error }}</text>
		<button
			v-if="loading || error || hasMore"
			class="chip"
			:loading="loading"
			:disabled="loading"
			@click="error ? $emit('retry') : $emit('more')"
		>
			{{ loading ? '正在加载…' : error ? '重试当前页' : '加载更多' }}
		</button>
		<text v-else>没有更多数据了</text>
		<text class="list-note">列表更新可能改变分页位置；发现资料变化可刷新重新获取。</text>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.list-more {
	padding: t.$space-2 0;
	text-align: center;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: t.$line-body;
}
.list-more text {
	display: block;
	margin: t.$space-half 0;
	overflow-wrap: anywhere;
}
.list-more .chip {
	width: 100%;
	margin: t.$space-1 0;
}
.list-error {
	color: t.$color-error;
}
.list-note {
	font-size: t.$font-micro;
	color: t.$color-text-muted;
}
</style>
