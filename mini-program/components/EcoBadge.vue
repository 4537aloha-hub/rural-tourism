<script setup lang="ts">
import { computed } from 'vue';
import type { Recommendation, Village } from '../types/tourism';
import { ecologyExplanation } from '../utils/recommendationExplanation';
import { villageMapFeedback } from '../utils/pageFeedback';
import { levelColor } from '../utils/location';
import { isDemoVillage } from '../utils/villageData';

const props = defineProps<{ village: Village; recommendation?: Recommendation }>();
// 复用现有完整性、来源和演示隔离校验，绝不从裸分值推断等级。
const ecology = computed(() => ecologyExplanation(props.village, props.recommendation));
const color = computed(() =>
	ecology.value.score === null ? levelColor(null) : villageMapFeedback(props.village).color,
);
const label = computed(() =>
	ecology.value.score === null
		? `${isDemoVillage(props.village) ? '演示资料 · ' : ''}暂无生态评价`
		: ecology.value.label,
);
</script>
<template>
	<view
		class="eco-badge"
		:class="{
			warning: ecology.blockedDemo,
			missing: ecology.score === null,
		}"
		:aria-label="`${label}。${ecology.note}`"
	>
		<view class="eco-dot" :style="{ backgroundColor: color }" aria-hidden="true" />
		<text>{{ label }}</text>
	</view>
</template>
<style scoped lang="scss">
@use '../styles/tokens' as t;
.eco-badge {
	display: inline-flex;
	align-items: center;
	gap: t.$space-half;
	max-width: 100%;
	padding: t.$space-half 12rpx;
	border-radius: t.$radius-tag;
	background: t.$color-surface;
	color: t.$color-primary;
	font-size: t.$font-caption;
	font-weight: t.$weight-semibold;
	line-height: 1.5;
	white-space: normal;
	overflow-wrap: anywhere;
}
.eco-dot {
	width: 12rpx;
	height: 12rpx;
	border-radius: t.$radius-round;
	flex-shrink: 0;
}
.warning {
	background: t.$color-warning-bg;
	color: t.$color-warning;
}
.missing {
	color: t.$color-text-secondary;
}
</style>
