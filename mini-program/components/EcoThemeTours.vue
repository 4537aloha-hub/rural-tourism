<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ContentImage from './ContentImage.vue';
import type { EcoThemeStation, EcoThemeTourResponse } from '../types/ecoExperience';
import { visibleEcoThemes } from '../utils/ecoExperiencePresentation';

const props = withDefaults(defineProps<{
	result: EcoThemeTourResponse | null;
	showHeading?: boolean;
}>(), { showHeading: true });
const emit = defineEmits<{ open: [station: EcoThemeStation] }>();
const selectedThemeId = ref('');
const themes = computed(() => visibleEcoThemes(props.result));
watch(
	() => themes.value.map((theme) => theme.id).join('|'),
	(value) => {
		const ids = value ? value.split('|') : [];
		if (!ids.includes(selectedThemeId.value)) selectedThemeId.value = ids[0] ?? '';
	},
	{ immediate: true },
);
const selectedTheme = computed(
	() => themes.value.find((theme) => theme.id === selectedThemeId.value) ?? null,
);
function resourceTypeName(value: string) {
	return (
		(
			{
				'scenic-spots': '景点',
				activities: '活动',
				homestays: '民宿',
				foods: '美食',
			} as Record<string, string>
		)[value] ?? '旅游资源'
	);
}
function sourceText(values: Array<{ title: string; publisher: string; collectedOn: string }>) {
	return values
		.map((source) => `${source.publisher} · ${source.title}（${source.collectedOn}）`)
		.join('；');
}
</script>

<template>
	<view class="theme-section">
		<view v-if="props.showHeading" class="section-heading">
			<view>
				<text class="section-title">生态主题游览</text>
			</view>
		</view>

		<view v-if="result?.isDemo" class="demo-badge">演示生态资料 · 非真实监测结果</view>
		<view v-if="themes.length" class="theme-tabs">
			<button
				v-for="theme in themes"
				:key="theme.id"
				class="theme-tab"
				:class="{ selected: selectedThemeId === theme.id }"
				@click="selectedThemeId = theme.id"
			>
				{{ theme.name }}
				<text class="station-count">{{ theme.stations.length }}</text>
			</button>
		</view>

		<view v-if="selectedTheme" class="station-list">
			<view
				v-for="station in selectedTheme.stations"
				:key="`${station.resourceType}-${station.resourceId}`"
				class="station-card"
			>
				<view v-if="station.imageUrl" class="station-image">
					<ContentImage :src="station.imageUrl" :label="station.resourceName" />
				</view>
				<view class="station-copy">
					<view class="station-heading">
						<text class="station-order">第 {{ station.stationOrder }} 站</text>
						<text
							v-if="station.evidenceStatus === 'demo'"
							class="evidence demo-evidence"
							>演示资源</text
						>
					</view>
					<text class="station-name">{{ station.resourceName }}</text>
						<text class="resource-type"
						>{{ station.experienceType.name }} ·
						{{ resourceTypeName(station.resourceType) }}</text
					>
					<text class="station-reason">{{ station.recommendationReason }}</text>
					<text v-if="station.dataSource.sources.length" class="source-note">
						资料来源 · {{ sourceText(station.dataSource.sources) }}
					</text>
					<view class="dimension-row">
						<text
							v-for="dimension in station.relatedDimensions"
							:key="dimension.dimension"
							class="dimension-chip"
						>
							{{ dimension.label }}
						</text>
					</view>
					<button class="resource-link" @click="emit('open', station)">
						查看资源详情 ›
					</button>
				</view>
			</view>
			<text v-if="result?.isDemo" class="route-note demo-limit"
				>演示资源不代表真实开放或实际举办。</text
			>
		</view>
		<text v-else class="theme-empty">暂无主题游览建议</text>
	</view>
</template>

<style scoped lang="scss">
@use '../styles/tokens' as t;
.theme-section {
	padding: 12rpx 0 0;
	border-top: t.$border;
}
.section-heading {
	display: flex;
	align-items: center;
	gap: 16rpx;
	margin-bottom: 18rpx;
}
.section-title {
	display: block;
	color: #224832;
	font-size: 30rpx;
	font-weight: 600;
	line-height: 1.45;
}
.theme-tabs {
	display: flex;
	flex-wrap: wrap;
	gap: 10rpx;
	margin: 10rpx 0 18rpx;
}
.theme-empty {
	display: block;
	padding: 8rpx 0 2rpx;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: t.$line-body;
}
.theme-tab {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	margin: 0;
	padding: 8rpx 14rpx;
	border: 0;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	line-height: 1.5;
}
.theme-tab::after,
.resource-link::after {
	border: 0;
}
.theme-tab.selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
}
.station-count {
	min-width: 28rpx;
	padding: 0 6rpx;
	border-radius: 999rpx;
	background: rgba(255, 255, 255, 0.38);
	text-align: center;
	font-size: 19rpx;
}
.station-list {
	display: flex;
	flex-direction: column;
	gap: 14rpx;
}
.station-card {
	display: flex;
	gap: 14rpx;
	padding: 10rpx 0 10rpx 18rpx;
	border-left: 4rpx solid t.$color-sage;
}
.station-image {
	width: 142rpx;
	height: 178rpx;
	flex: none;
	overflow: hidden;
	border-radius: 14rpx;
	background: #f2f3f5;
}
.station-copy {
	flex: 1;
	min-width: 0;
}
.station-heading {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8rpx;
}
.station-order {
	color: #315d42;
	font-size: 21rpx;
	font-weight: 600;
}
.evidence,
.demo-badge {
	padding: 4rpx 10rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 19rpx;
}
.demo-evidence,
.demo-badge {
	background: #f7eddb;
	color: #785b2d;
}
.demo-badge {
	display: inline-block;
	margin-bottom: 12rpx;
}
.station-name {
	display: block;
	margin-top: 4rpx;
	color: #224832;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.45;
}
.resource-type,
.station-reason,
.location-note,
.source-note {
	display: block;
	margin-top: 5rpx;
	color: #737e69;
	font-size: 21rpx;
	line-height: 1.5;
	overflow-wrap: anywhere;
}
.station-reason {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 3;
	overflow: hidden;
}
.source-note {
	color: #788373;
}
.dimension-row {
	display: flex;
	flex-wrap: wrap;
	gap: 7rpx;
	margin-top: 8rpx;
}
.dimension-chip {
	padding: 4rpx 10rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 19rpx;
}
.resource-link {
	margin: 6rpx 0 0;
	padding: 3rpx 0;
	background: transparent;
	color: #315d42;
	font-size: 21rpx;
	text-align: left;
}
.route-note {
	display: block;
	color: #778073;
	font-size: 20rpx;
	line-height: 1.5;
}
.demo-limit {
	color: #785b2d;
}
</style>
