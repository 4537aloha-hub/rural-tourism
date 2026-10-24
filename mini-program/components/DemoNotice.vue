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
@use '../styles/tokens' as t;
.demo-notice {
	display: flex;
	align-items: baseline;
	gap: t.$space-half;
	font-size: t.$font-micro;
	line-height: t.$line-body;
	color: t.$color-text-secondary;
	padding: t.$space-half 0 t.$space-1;
	overflow-wrap: anywhere;
}
.demo-dot {
	width: t.$space-half;
	height: t.$space-half;
	border-radius: t.$radius-round;
	background: t.$color-gold;
	flex-shrink: 0;
}
.storage-warning {
	background: t.$color-warning-bg;
	color: t.$color-warning;
	font-size: t.$font-caption;
	line-height: t.$line-body;
	padding: t.$space-1;
	border-radius: t.$radius-control;
	margin-bottom: t.$space-1;
	overflow-wrap: anywhere;
}
</style>
