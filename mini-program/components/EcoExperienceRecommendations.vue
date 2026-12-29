<script setup lang="ts">
	import FeedbackState from './FeedbackState.vue';
	import type { EcoExperienceResponse } from '../types/ecoExperience';
import { visibleEcoExperiences } from '../utils/ecoExperiencePresentation';

	const props = defineProps<{
		result : EcoExperienceResponse | null;
		loading ?: boolean;
		error ?: string;
		themeCount?: number;
		themesExpanded?: boolean;
	}>();
	const emit = defineEmits<{
		retry: [];
		open: [resource: EcoExperienceResponse['recommendations'][number]];
		toggleThemes: [];
	}>();
	const recommendations = () => visibleEcoExperiences(props.result);
	const isDemo = () => props.result?.isDemo ?? false;
</script>

<template>
	<view class="eco-experience-section">
		<view class="section-heading">
			<view class="heading-copy">
				<text class="section-title">推荐体验</text>
			</view>
			<button v-if="themeCount" class="theme-more" :aria-expanded="themesExpanded" @click="emit('toggleThemes')">
				更多 <text aria-hidden="true">›</text>
			</button>
		</view>

		<FeedbackState v-if="loading || error" compact :loading="loading" :error="error" loading-title="正在读取生态体验"
			action-text="重新加载" @action="emit('retry')" />
		<template v-else-if="result && recommendations().length">
			<view v-if="isDemo()" class="demo-mark" role="note">演示生态资料 · 非真实监测结果</view>
			<view v-if="recommendations().length" class="experience-list">
				<view v-for="item in recommendations()" :key="`${item.resourceType}-${item.resourceId}`"
					class="experience-card">
					<view class="experience-copy">
						<view class="experience-title-row">
							<text class="experience-title">{{ item.experienceType.name }}</text>
							<text v-if="item.evidenceStatus === 'demo'" class="evidence-chip demo-evidence">演示资源</text>
						</view>

						<text class="resource-name">{{ item.resourceName }}</text>
						<text class="experience-reason">{{ item.recommendationReason }}</text>
						<button class="resource-link" @click="emit('open', item)">查看资源详情 <text>›</text></button>
					</view>
				</view>
			</view>
		</template>
		<text v-else class="experience-empty">暂无推荐体验</text>
	</view>
</template>

<style scoped lang="scss">
	@use '../styles/tokens' as t;

	.eco-experience-section {
		padding: 4rpx 0;
	}

	.section-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16rpx;
		margin-bottom: 14rpx;
	}

	.heading-copy {
		min-width: 0;
	}

	.theme-more {
		display: inline-flex;
		align-items: center;
		gap: 4rpx;
		flex: none;
		margin: 0;
		padding: 6rpx 0 6rpx 12rpx;
		border: 0;
		background: transparent;
		color: t.$color-text-secondary;
		font-size: 23rpx;
	}

	.theme-more::after {
		border: 0;
	}

	.theme-more text {
		font-size: 30rpx;
	}

	.section-title {
		display: block;
		color: #224832;
		font-size: 32rpx;
		font-weight: 600;
		line-height: 1.45;
	}


	.demo-mark {
		display: inline-flex;
		margin-bottom: 16rpx;
		padding: 6rpx 14rpx;
		border-radius: 999rpx;
		background: #f7eddb;
		color: #785b2d;
		font-size: 21rpx;
	}

	.experience-list {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12rpx;
	}

	.experience-empty {
		display: block;
		padding: 8rpx 0;
		color: t.$color-text-secondary;
		font-size: t.$font-caption;
		line-height: t.$line-body;
	}

	.experience-card {
		display: flex;
		min-width: 0;
		padding: 16rpx;
		border: t.$border;
		border-radius: t.$radius-control;
		background: t.$color-surface;
	}

	.experience-copy {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}

	.experience-title-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8rpx;
	}

	.experience-title {
		color: #224832;
		font-size: 29rpx;
		font-weight: 600;
		line-height: 1.4;
	}

	.evidence-chip {
		padding: 3rpx 10rpx;
		border-radius: 999rpx;
		background: #f2f3f5;
		color: #4e5969;
		font-size: 19rpx;
	}

	.demo-evidence {
		background: #f7eddb;
		color: #785b2d;
	}

	.pending-evidence {
		background: #f2eee5;
		color: #77694f;
	}

	.resource-name,
	.experience-reason {
		display: block;
		margin-top: 7rpx;
		color: #536457;
		font-size: 22rpx;
		line-height: 1.55;
		word-break: break-word;
	}

	.experience-reason {
		color: t.$color-text-secondary;
	}

	.resource-link {
		display: flex;
		align-items: center;
		align-self: flex-end;
		gap: 6rpx;
		flex-shrink: 0;
		margin: auto 0 0 auto;
		padding: 10rpx 0;
		background: transparent;
		color: #315d42;
		font-size: 22rpx;
		line-height: 1.4;
	}

	.resource-link::after {
		border: 0;
	}

	.resource-link text {
		font-size: 30rpx;
	}

</style>
