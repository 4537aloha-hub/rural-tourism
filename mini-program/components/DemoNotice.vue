<script setup lang="ts">
import { DATA_SOURCE } from '../api/tourism';
import { useSessionStore } from '../stores/session';
const session = useSessionStore();
</script>
<template>
	<view v-if="DATA_SOURCE === 'mock' || session.storageWarning" class="demo-notice-group">
		<view v-if="DATA_SOURCE === 'mock'" class="demo-notice" role="note">
			<text class="demo-dot" />
			<text>演示资料 · 不代表真实目的地信息</text>
		</view>
		<view v-if="session.storageWarning" class="storage-warning">{{ session.storageWarning }}</view>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.demo-notice {
	display: flex;
	align-items: center;
	gap: t.$space-half;
	font-size: t.$font-micro;
	line-height: t.$line-body;
	color: t.$color-text-muted;
	padding: t.$space-half 0;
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
	margin: 0 0 t.$space-1;
	color: t.$color-warning;
	font-size: t.$font-caption;
	line-height: t.$line-body;
	overflow-wrap: anywhere;
}
</style>
