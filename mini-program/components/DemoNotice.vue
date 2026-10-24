<script setup lang="ts">
import { useSessionStore } from '../stores/session';
import { DATA_SOURCE } from '../api/tourism';
const session = useSessionStore();
</script>
<template>
	<view class="demo-notice"
		><text class="demo-dot" /><text>{{
			DATA_SOURCE === 'mock'
				? '演示体验 · 资料、价格与评分均为示例'
				: '服务端规则推荐 · 资料与评分来源见详情'
		}}</text></view
	>
	<view v-if="session.storageWarning" class="storage-warning">{{ session.storageWarning }}</view>
	<view v-if="session.remoteError" class="storage-warning">{{ session.remoteError }}</view>
</template>
<style scoped lang="scss">
.demo-notice {
	display: flex;
	align-items: center;
	gap: 12rpx;
	font-size: 21rpx;
	color: #798274;
	padding: 8rpx 0 24rpx;
}
.demo-dot {
	width: 8rpx;
	height: 8rpx;
	border-radius: 50%;
	background: #96a783;
	flex-shrink: 0;
}
.storage-warning {
	background: #fff1da;
	color: #865921;
	font-size: 24rpx;
	padding: 20rpx;
	border-radius: 12rpx;
	margin-bottom: 24rpx;
}
</style>
