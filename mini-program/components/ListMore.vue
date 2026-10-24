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
<style scoped>
.list-more {
	padding: 28rpx 0;
	text-align: center;
	color: #78876d;
	font-size: 24rpx;
}
.list-more text {
	display: block;
	margin: 12rpx 0;
	overflow-wrap: anywhere;
}
.list-error {
	color: #995d43;
}
.list-note {
	font-size: 21rpx;
}
</style>
