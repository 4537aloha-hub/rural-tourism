<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Village } from '../types/tourism';
import { environmentView } from '../utils/environmentPresentation';
import { displayScore } from '../utils/scoreDisplay';
import { imageLabel } from '../utils/provenance';
import { openVillage } from '../utils/navigation';
import ContentImage from './ContentImage.vue';
import EcoBadge from './EcoBadge.vue';

const props = defineProps<{ village: Village }>();
const imageFailed = ref(false);
watch(
	() => props.village.cover,
	() => {
		imageFailed.value = false;
	},
);
const evaluation = computed(() => environmentView(props.village, props.village.environment));
const evidence = computed(() => {
	if (evaluation.value.total === null) return '数据不足，暂不作生态推荐依据';
	const row = evaluation.value.rows.find((entry) => entry.key === 'ecology');
	return row?.score !== null && row?.score !== undefined
		? `${props.village.environment.sourceType === 'demo' ? '演示分项' : '参考分项'} · ${row.label} ${displayScore(row.score)} 分`
		: '分项依据见生态评价';
});
</script>
<template>
	<view class="eco-highlight">
		<view class="eco-photo" @click="openVillage(village.id)">
			<ContentImage
				:src="village.cover"
				:label="`${village.name}封面`"
				@error="imageFailed = true"
			/>
			<text v-if="village.cover && !imageFailed" class="image-credit">{{
				imageLabel(village.provenance, village.sourceType)
			}}</text>
		</view>
		<view class="eco-content">
			<text class="eco-name" @click="openVillage(village.id)">{{ village.name }}</text>
			<text class="eco-address">{{ village.address || '地区待补充' }}</text>
			<EcoBadge :village="village" />
			<text v-if="evaluation.level" class="eco-level">评价等级 · {{ evaluation.level }}</text>
			<text class="eco-evidence">{{ evidence }}</text>
			<button
				class="eco-entry"
				:aria-label="`查看${village.name}生态评价`"
				@click="openVillage(village.id)"
			>
				查看生态评价 <text>›</text>
			</button>
		</view>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.eco-highlight {
	background: t.$color-surface-soft;
	border-radius: t.$radius-card;
	overflow: hidden;
	height: 100%;
}
.eco-photo {
	height: 184rpx;
	position: relative;
}
.image-credit {
	position: absolute;
	bottom: 8rpx;
	left: 8rpx;
	right: 8rpx;
	padding: 2rpx 6rpx;
	width: auto;
	font-size: 20rpx;
	line-height: 1.5;
	color: white;
	background: rgba(38, 59, 48, 0.72);
	border-radius: 4rpx;
}
.eco-content {
	padding: t.$space-1;
}
.eco-name {
	display: block;
	font-size: t.$font-card;
	font-weight: 600;
	line-height: 1.4;
	overflow-wrap: anywhere;
}
.eco-address {
	display: block;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	margin: 4rpx 0 12rpx;
	overflow-wrap: anywhere;
}
.eco-level,
.eco-evidence {
	display: block;
	font-size: t.$font-caption;
	line-height: 1.6;
	margin-top: t.$space-half;
	overflow-wrap: anywhere;
}
.eco-level {
	color: t.$color-primary;
	font-weight: 500;
}
.eco-evidence {
	color: t.$color-text-secondary;
}
.eco-entry {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 4rpx;
	width: 100%;
	background: transparent;
	color: t.$color-primary;
	border-radius: 0;
	margin: 8rpx 0 0;
	padding: 8rpx 0 0;
	min-height: 80rpx;
	font-size: t.$font-caption;
	line-height: 1.5;
	text-align: left;
	border-top: 1rpx solid #dce4d4;
}
.eco-entry::after {
	border: 0;
}
.eco-entry text {
	font-size: 36rpx;
}
</style>
