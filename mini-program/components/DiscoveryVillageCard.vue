<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Recommendation, Village } from '../types/tourism';
import { ecologyExplanation } from '../utils/recommendationExplanation';
import { displayScore } from '../utils/scoreDisplay';
import { imageLabel } from '../utils/provenance';
import { tagNames } from '../config/tourism';
import ContentImage from './ContentImage.vue';

const props = defineProps<{
	village: Village;
	recommendation?: Recommendation;
	saved: boolean;
	busy: boolean;
}>();
defineEmits<{ favorite: []; open: [] }>();
const imageFailed = ref(false);
watch(
	() => props.village.cover,
	() => {
		imageFailed.value = false;
	},
);
const ecology = computed(() => ecologyExplanation(props.village, props.recommendation));
const demo = computed(
	() => props.village.environment?.sourceType === 'demo' && !ecology.value.blockedDemo,
);
const badge = computed(() =>
	ecology.value.score === null ? '数据不足' : ecology.value.score >= 90 ? '生态优选' : '生态参考',
);
const scoreType = computed(() =>
	ecology.value.blockedDemo
		? '演示数据已隔离'
		: demo.value
			? '演示生态评分'
			: ecology.value.sourcePending
				? '来源待核实'
				: '生态参考评分',
);
</script>
<template>
	<view class="discovery-village-card">
		<view class="discovery-photo" @click="$emit('open')">
			<ContentImage
				:src="village.cover"
				:label="`${village.name}封面`"
				@error="imageFailed = true"
			/>
			<text
				class="discovery-eco-label"
				:class="{ unavailable: ecology.score === null }"
				:aria-label="ecology.note"
				>{{ badge }}</text
			>
			<button
				class="discovery-favorite"
				:disabled="busy"
				:aria-label="`${saved ? '取消收藏' : '收藏'}${village.name}`"
				:aria-pressed="saved"
				@click.stop="$emit('favorite')"
			>
				<image
					:src="
						saved ? '/static/discovery/heart-active.png' : '/static/discovery/heart.png'
					"
					mode="aspectFit"
				/>
			</button>
			<text v-if="village.cover && !imageFailed" class="discovery-credit">{{
				imageLabel(village.provenance, village.sourceType)
			}}</text>
		</view>
		<view class="discovery-information" @click="$emit('open')">
			<view class="discovery-name-row">
				<view class="discovery-place">
					<text class="discovery-name">{{ village.name }}</text>
					<view class="discovery-address"
						><image src="/static/discovery/pin.png" mode="aspectFit" /><text>{{
							village.address || '地区待补充'
						}}</text></view
					>
				</view>
				<view class="discovery-rating" :aria-label="`${ecology.label}。${ecology.note}`">
					<text class="discovery-score" :class="{ missing: ecology.score === null }">{{
						ecology.score === null ? '数据不足' : displayScore(ecology.score, 1)
					}}</text>
					<text class="discovery-score-type">{{ scoreType }}</text>
				</view>
			</view>
			<view class="discovery-tags"
				><text v-for="tag in tagNames(village.tagIds).slice(0, 3)" :key="tag">{{
					tag
				}}</text></view
			>
		</view>
	</view>
</template>
<style scoped lang="scss">
.discovery-village-card {
	background: #fffef8;
	border: 1rpx solid #eeeee3;
	border-radius: 24rpx;
	overflow: hidden;
	margin-bottom: 28rpx;
}
.discovery-photo {
	position: relative;
	height: 304rpx;
}
.discovery-eco-label {
	position: absolute;
	top: 24rpx;
	left: 24rpx;
	background: #84a844;
	color: #fff;
	border-radius: 32rpx;
	font-size: 28rpx;
	padding: 8rpx 24rpx;
	line-height: 1.4;
	font-weight: 500;
}
.discovery-eco-label.unavailable {
	background: #778571;
}
.discovery-favorite {
	position: absolute;
	right: 8rpx;
	top: 8rpx;
	width: 88rpx;
	height: 88rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 0;
	margin: 0;
	background: transparent;
	border-radius: 0;
}
.discovery-favorite::after {
	border: 0;
}
.discovery-favorite image {
	width: 48rpx;
	height: 48rpx;
	filter: drop-shadow(0 1rpx 2rpx rgba(0, 0, 0, 0.24));
}
.discovery-credit {
	position: absolute;
	bottom: 10rpx;
	left: 20rpx;
	right: 20rpx;
	font-size: 20rpx;
	line-height: 1.4;
	color: #fffef8;
	text-shadow: 0 1rpx 4rpx #193e2b;
}
.discovery-information {
	padding: 24rpx 24rpx 32rpx;
}
.discovery-name-row {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 16rpx;
}
.discovery-place {
	flex: 1;
	min-width: 0;
}
.discovery-name {
	display: block;
	font-size: 36rpx;
	font-weight: 600;
	color: #182e21;
	line-height: 1.4;
	overflow-wrap: anywhere;
}
.discovery-address {
	display: flex;
	align-items: flex-start;
	gap: 6rpx;
	color: #8a9083;
	font-size: 28rpx;
	line-height: 1.5;
	margin-top: 6rpx;
}
.discovery-address image {
	width: 24rpx;
	height: 28rpx;
	margin-top: 6rpx;
	flex-shrink: 0;
}
.discovery-address text {
	min-width: 0;
	overflow-wrap: anywhere;
}
.discovery-rating {
	text-align: right;
	flex-shrink: 0;
	max-width: 200rpx;
}
.discovery-score {
	display: block;
	font-size: 44rpx;
	font-weight: 600;
	line-height: 1.25;
	color: #285d3d;
	font-variant-numeric: tabular-nums;
}
.discovery-score.missing {
	font-size: 28rpx;
	line-height: 1.7;
	color: #737c70;
}
.discovery-score-type {
	display: block;
	font-size: 22rpx;
	line-height: 1.5;
	margin-top: 8rpx;
	color: #8b9083;
	overflow-wrap: anywhere;
}
.discovery-tags {
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx;
	margin-top: 20rpx;
}
.discovery-tags text {
	background: #e8eedc;
	color: #5d7056;
	border-radius: 8rpx;
	font-size: 26rpx;
	line-height: 1.4;
	padding: 6rpx 16rpx;
}
</style>
