<script setup lang="ts">
import { computed } from 'vue';
import type { Preferences, Recommendation, Village } from '../types/tourism';
import type { RuiVillageCardData } from '../utils/ui-components/types';
import { discoveryCardData } from '../utils/discoveryPresentation';
import { displayScore } from '../utils/scoreDisplay';
import { isDemoVillage, villageFallbackCover } from '../utils/villageData';
import RuiVillageCard from './design-system/RuiVillageCard.vue';

const props = defineProps<{
	village: Village;
	recommendation?: Recommendation;
	preferences?: Preferences | null;
	saved: boolean;
	busy: boolean;
	compared: boolean;
}>();
const emit = defineEmits<{ favorite: []; open: []; compare: []; explain: [] }>();

const cardData = computed<RuiVillageCardData>(() => {
	const base = discoveryCardData(props.village, props.recommendation);
	const averageCost = props.village.averageCost;
	const costKnown =
		typeof averageCost === 'number' && Number.isFinite(averageCost) && averageCost >= 0;
	return {
		...base,
		price: costKnown
			? {
					value: `¥${averageCost}`,
					meaning: isDemoVillage(props.village) ? '人均示例' : '人均参考',
				}
			: null,
	};
});
const fallbackCover = computed(() => villageFallbackCover(props.village));
const matchScore = computed(() => {
	const score = props.recommendation?.totalScore;
	return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100
		? displayScore(score, 1)
		: null;
});
const reasonSummary = computed(() => {
	const summary =
		props.recommendation?.reasons
			?.find((reason) => typeof reason === 'string' && !!reason.trim())
			?.trim() ?? '';
	if (!summary) return '';
	if (!props.preferences?.tagIds.length && summary === '尚未设置兴趣，按综合条件推荐') return '';
	// 避免与卡片上方已展示的乡村副标题完全重复
	if (props.village.subtitle?.trim() && summary === props.village.subtitle.trim()) return '';
	return summary;
});
</script>

<template>
	<view class="recommend-card-shell">
		<RuiVillageCard
			:village="cardData"
			variant="featured"
			:placeholder-src="fallbackCover"
			:saved="saved"
			:favorite-busy="busy"
			:compared="compared"
			@favorite="emit('favorite')"
			@open="emit('open')"
		>
			<template #details>
				<view class="recommend-card-detail">
					<view class="recommend-card-bar">
						<view class="recommend-card-bar__left">
							<view v-if="matchScore !== null" class="recommend-score-pill">
								<text class="recommend-card-score__label">推荐参考</text>
								<text class="recommend-card-score__value">{{ matchScore }} 分</text>
							</view>
							<text v-if="reasonSummary" class="recommend-card-bar__reason">
								{{ reasonSummary }}
							</text>
						</view>
						<view class="recommend-card-bar__actions">
							<button
								class="recommend-compare-btn"
								:class="{ 'is-selected': compared }"
								:aria-pressed="compared"
								:aria-label="`${compared ? '移出对比' : '加入对比'}${village.name}`"
								@click.stop="emit('compare')"
							>
								{{ compared ? '已选' : '+ 对比' }}
							</button>
							<button
								class="recommend-basis-btn"
								aria-label="查看推荐依据"
								@click.stop="emit('explain')"
							>
								<text>推荐依据 ›</text>
							</button>
						</view>
					</view>
				</view>
			</template>
		</RuiVillageCard>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../styles/design-system.tokens' as ds;

.recommend-card-shell {
	margin-bottom: map.get(ds.$rui-spacing-rpx, 32);
}
.recommend-card-detail {
	min-width: 0;
}
.recommend-card-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 14rpx;
	padding: 4rpx 0 0;
	background: transparent;
}
.recommend-card-bar__left {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
}
.recommend-score-pill {
	flex-shrink: 0;
	display: inline-flex;
	align-items: baseline;
	gap: 6rpx;
	padding: 4rpx 14rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
}
.recommend-card-score__label {
	font-size: 21rpx;
	color: #86909c;
}
.recommend-card-score__value {
	font-size: 25rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
}
.recommend-card-bar__reason {
	flex: 1;
	min-width: 0;
	font-size: 23rpx;
	color: #86909c;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.recommend-card-bar__actions {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 10rpx;
}
.recommend-compare-btn {
	flex-shrink: 0;
	margin: 0;
	padding: 6rpx 16rpx;
	border: 0;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.3;
	white-space: nowrap;
	transition:
		background-color var(--dur-fast, 150ms) ease,
		color var(--dur-fast, 150ms) ease,
		border-color var(--dur-fast, 150ms) ease;
}
.recommend-compare-btn::after {
	border: 0;
}
.recommend-compare-btn.is-selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
}
.recommend-basis-btn {
	flex-shrink: 0;
	margin: 0;
	padding: 6rpx 12rpx;
	border: 0;
	border-radius: 999rpx;
	background: transparent;
	color: #1e4d3b;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.3;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease;
}
.recommend-basis-btn:active {
	transform: scale(0.97);
}
.recommend-basis-btn::after {
	border: 0;
}
@media (prefers-reduced-motion: reduce) {
	.recommend-basis-btn {
		transition: none !important;
	}
}
</style>
