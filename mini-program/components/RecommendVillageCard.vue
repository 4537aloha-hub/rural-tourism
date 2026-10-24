<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Preferences, Recommendation, Village } from '../types/tourism';
import { ecologyExplanation } from '../utils/recommendationExplanation';
import { displayScore } from '../utils/scoreDisplay';
import { costText } from '../utils/villageData';
import { imageLabel } from '../utils/provenance';
import { tagNames } from '../config/tourism';
import ContentImage from './ContentImage.vue';
import RecommendationExplanation from './RecommendationExplanation.vue';
import EcoBadge from './EcoBadge.vue';

const props = defineProps<{
	village: Village;
	recommendation?: Recommendation;
	preferences?: Preferences | null;
	saved: boolean;
	busy: boolean;
	compared: boolean;
}>();
defineEmits<{ favorite: []; open: []; compare: [] }>();
const imageFailed = ref(false);
const showExplanation = ref(false);
watch(
	() => props.village.cover,
	() => {
		imageFailed.value = false;
	},
);
const ecology = computed(() => ecologyExplanation(props.village, props.recommendation));
const badge = computed(() => {
	const eco = ecology.value;
	if (eco.blockedDemo) return '数据不足 · 演示已隔离';
	const demo = props.village.environment?.sourceType === 'demo';
	if (eco.score === null) return `${demo ? '演示生态' : '生态评价'} · 数据不足`;
	return `${demo ? '演示生态评分' : eco.sourcePending ? '生态参考（待核实）' : '生态参考评分'} ${displayScore(eco.score, 1)}`;
});
const costKnown = computed(
	() =>
		typeof props.village.averageCost === 'number' && Number.isFinite(props.village.averageCost),
);
const demoCost = computed(
	() => props.village.provenance?.kind === 'demo' || props.village.sourceType === 'demo',
);
</script>
<template>
	<view class="recommend-village-card">
		<view class="recommend-card-photo" @click="$emit('open')">
			<ContentImage
				:src="village.cover"
				:label="`${village.name}封面`"
				@error="imageFailed = true"
			/>
			<button
				class="recommend-eco-pill"
				:aria-label="`${badge}。${ecology.note} 点击查看推荐依据与生态评价`"
				@click.stop="showExplanation = true"
			>
				{{ badge }}
			</button>
			<button
				class="recommend-card-favorite photo-favorite"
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
			<text v-if="village.cover && !imageFailed" class="recommend-photo-credit">{{
				imageLabel(village.provenance, village.sourceType)
			}}</text>
		</view>
		<view class="recommend-card-info" @click="$emit('open')">
			<text class="recommend-card-name">{{ village.name }}</text>
			<button
				class="recommend-card-favorite body-favorite"
				:disabled="busy"
				:aria-label="`${saved ? '取消收藏' : '收藏'}${village.name}`"
				:aria-pressed="saved"
				@click.stop="$emit('favorite')"
			>
				<image
					:src="
						saved ? '/static/recommend/heart-active.png' : '/static/recommend/heart.png'
					"
					mode="aspectFit"
				/>
			</button>
			<view class="recommend-card-address"
				><image src="/static/discovery/pin.png" mode="aspectFit" /><text>{{
					village.address || '地区待补充'
				}}</text></view
			>
			<text v-if="village.subtitle" class="recommend-card-brief">{{ village.subtitle }}</text>
			<view class="recommend-card-footer">
				<view class="recommend-card-tags"
					><text v-for="tag in tagNames(village.tagIds).slice(0, 3)" :key="tag">{{
						tag
					}}</text></view
				>
				<view class="recommend-card-price" :class="{ unknown: !costKnown }"
					><text class="price-amount">{{ costText(village.averageCost) }}</text
					><text v-if="costKnown" class="price-unit"
						>/{{ demoCost ? '人均示例' : '人均参考' }}</text
					></view
				>
			</view>
		</view>
	</view>
	<view
		v-if="showExplanation"
		class="recommend-explanation-mask"
		@click="showExplanation = false"
	>
		<view
			class="recommend-explanation"
			role="dialog"
			:aria-label="`${village.name}推荐依据`"
			@click.stop
		>
			<view class="explanation-heading"
				><text>{{ village.name }} · 推荐依据</text
				><button aria-label="关闭推荐依据" @click="showExplanation = false">
					关闭
				</button></view
			>
			<scroll-view scroll-y class="explanation-scroll">
				<EcoBadge :village="village" :recommendation="recommendation" />
				<text class="ecology-note">{{ ecology.note }}</text>
				<RecommendationExplanation
					:village="village"
					:recommendation="recommendation"
					:preferences="preferences"
				/>
				<button class="explanation-action" @click="$emit('open')">
					查看详情与生态评价 →
				</button>
				<button
					class="explanation-action"
					:aria-pressed="compared"
					@click="$emit('compare')"
				>
					{{ compared ? '已加入对比 · 取消' : '加入乡村对比' }}
				</button>
			</scroll-view>
		</view>
	</view>
</template>
<style scoped lang="scss">
.recommend-village-card {
	border: 1rpx solid #edeee3;
	border-radius: 28rpx;
	overflow: hidden;
	background: #fffef9;
	margin-bottom: 32rpx;
}
.recommend-card-photo {
	height: 190rpx;
	position: relative;
}
.recommend-eco-pill {
	position: absolute;
	left: 28rpx;
	top: 22rpx;
	max-width: calc(100% - 132rpx);
	margin: 0;
	padding: 8rpx 20rpx;
	border-radius: 36rpx;
	background: #fffef9;
	color: #224832;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.4;
	text-align: left;
	overflow-wrap: anywhere;
}
.recommend-card-favorite {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 88rpx;
	height: 88rpx;
	padding: 0;
	margin: 0;
	background: transparent;
	position: absolute;
	right: 8rpx;
	border-radius: 0;
}
.recommend-card-favorite image {
	width: 44rpx;
	height: 44rpx;
}
.photo-favorite {
	top: 10rpx;
}
.photo-favorite image {
	filter: drop-shadow(0 1rpx 2rpx rgba(0, 0, 0, 0.24));
}
.body-favorite {
	top: 8rpx;
}
.recommend-photo-credit {
	position: absolute;
	left: 24rpx;
	right: 24rpx;
	bottom: 8rpx;
	font-size: 20rpx;
	line-height: 1.4;
	color: #fffef9;
	text-shadow: 0 1rpx 4rpx #193e2b;
}
.recommend-card-info {
	position: relative;
	display: flex;
	flex-direction: column;
	min-height: 252rpx;
	padding: 18rpx 32rpx 20rpx;
}
.recommend-card-name {
	display: block;
	padding-right: 60rpx;
	color: #182e21;
	font-size: 36rpx;
	font-weight: 600;
	line-height: 1.4;
	overflow-wrap: anywhere;
}
.recommend-card-address {
	display: flex;
	align-items: flex-start;
	gap: 6rpx;
	padding-right: 48rpx;
	font-size: 28rpx;
	line-height: 1.5;
	color: #8a9083;
}
.recommend-card-address image {
	width: 24rpx;
	height: 28rpx;
	margin-top: 6rpx;
	flex-shrink: 0;
}
.recommend-card-address text {
	min-width: 0;
	overflow-wrap: anywhere;
}
.recommend-card-brief {
	display: block;
	font-size: 28rpx;
	line-height: 1.5;
	color: #8a9083;
	margin-top: 2rpx;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.recommend-card-footer {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 12rpx;
	padding-top: 0;
	margin-top: auto;
}
.recommend-card-tags {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx;
}
.recommend-card-tags text {
	background: #e8eedc;
	color: #52634a;
	border-radius: 8rpx;
	padding: 6rpx 16rpx;
	font-size: 26rpx;
	line-height: 1.4;
}
.recommend-card-price {
	flex-shrink: 0;
	text-align: right;
	max-width: 42%;
	color: #24563e;
	font-variant-numeric: tabular-nums;
}
.price-amount {
	display: block;
	font-size: 34rpx;
	line-height: 1.3;
	font-weight: 600;
	overflow-wrap: anywhere;
}
.price-unit {
	display: block;
	font-size: 22rpx;
	line-height: 1.5;
	color: #8a9083;
}
.unknown .price-amount {
	font-size: 26rpx;
	font-weight: 400;
	color: #7e8778;
}
.recommend-explanation-mask {
	position: fixed;
	inset: 0;
	z-index: 1002;
	display: flex;
	align-items: flex-end;
	background: rgba(20, 40, 27, 0.3);
}
.recommend-explanation {
	width: 100%;
	max-height: 82vh;
	background: #fffef9;
	padding: 24rpx 32rpx calc(24rpx + env(safe-area-inset-bottom));
	border-radius: 28rpx 28rpx 0 0;
}
.explanation-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	color: #193e2b;
	font-size: 32rpx;
	font-weight: 600;
}
.explanation-heading button {
	background: transparent;
	margin: 0;
	padding: 12rpx 0 12rpx 24rpx;
	font-size: 28rpx;
	color: #24563e;
	flex-shrink: 0;
}
.explanation-scroll {
	height: 60vh;
	max-height: 65vh;
}
.ecology-note {
	display: block;
	margin: 16rpx 0;
	font-size: 26rpx;
	line-height: 1.6;
	color: #64715f;
}
.explanation-action {
	background: #edf1e4;
	color: #24563e;
	width: 100%;
	margin: 16rpx 0 0;
	padding: 16rpx 24rpx;
	border-radius: 16rpx;
	line-height: 1.5;
	font-size: 28rpx;
}
.recommend-card-favorite::after,
.recommend-eco-pill::after,
.explanation-heading button::after,
.explanation-action::after {
	border: 0;
}
</style>
