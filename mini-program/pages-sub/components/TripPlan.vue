<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { TripDay, TripPlan } from '../../types/travel';
import { villageFallbackCover } from '../../utils/villageData';
import ContentImage from '../../components/ContentImage.vue';

const props = defineProps<{ plan: TripPlan; snapshot?: boolean }>();

const activeDay = ref<'all' | number>('all');

watch(
	() => props.plan,
	() => {
		activeDay.value = 'all';
	},
);

const visibleDays = computed(() =>
	activeDay.value === 'all'
		? props.plan.days
		: props.plan.days.filter((day) => day.day === activeDay.value),
);

function formatCurrency(amount: number): string {
	const value = Math.round(Number.isFinite(amount) ? amount : 0);
	return `¥${value.toLocaleString('en-US')}`;
}

function formatShortDate(date: string): string {
	if (!date) return '';
	return date.length >= 10 ? date.slice(5, 10) : date;
}

function cleanNodeTitle(title: string, villageName: string, isLastDay: boolean): string {
	const text = (title || '').trim();
	if (text === `探索${villageName}`) return `抵达${villageName}`;
	if (text === '自行安排住宿') return '入住特色民宿';
	if (text === '返程或自由安排') return isLastDay ? '返程休整' : '自由漫步';
	return text || '乡村漫步';
}

const DISCLAIMER_PATTERN =
	/自行安排交通|到达时间仅为参考|不保证开放|不提供预订|请自行确认营业|自行核实|向主办方核实|根据当地实际情况|可按实际行程安排住宿/;

function cleanNodeDescription(
	item: TripDay['schedule'][number],
	index: number,
	day: TripDay,
	isLastDay: boolean,
): string {
	const raw = (item.description || '').trim();
	if (raw && !DISCLAIMER_PATTERN.test(raw)) return raw;
	const name = day.village.name;
	if (index === 0 || item.time.startsWith('09')) return `抵达${name}，开启古村漫步`;
	if (item.time.startsWith('11')) return '探访古建筑与特色街巷';
	if (item.time.startsWith('12')) return '品尝当地农家风味';
	if (item.time.startsWith('14')) return '感受村落特色体验与田园风光';
	return isLastDay ? '整理行囊，悠然踏上归途' : '入住特色民宿，静享乡野夜色';
}

function isKeyNode(index: number, total: number): boolean {
	return index === 0 || index === 1 || index === total - 1;
}
</script>

<template>
	<view class="trip-plan">
		<!-- 行程总览卡：三列数字概览 -->
		<view class="overview-card">
			<view class="overview-grid">
				<view class="overview-cell">
					<text class="overview-cell__label">参考总费用</text>
					<text class="overview-cell__value overview-cell__value--brand">{{
						formatCurrency(plan.estimatedCost)
					}}</text>
				</view>
				<view class="overview-divider" aria-hidden="true" />
				<view class="overview-cell">
					<text class="overview-cell__label">设定预算</text>
					<text class="overview-cell__value">{{
						formatCurrency(plan.input.totalBudget)
					}}</text>
				</view>
				<view class="overview-divider" aria-hidden="true" />
				<view class="overview-cell">
					<text class="overview-cell__label">预计结余</text>
					<text class="overview-cell__value">{{
						formatCurrency(plan.remainingBudget)
					}}</text>
				</view>
			</view>
		</view>

		<!-- Day 切换栏 -->
		<scroll-view
			v-if="plan.days.length > 1"
			scroll-x
			class="day-tabs-scroll"
			:show-scrollbar="false"
		>
			<view class="day-tabs">
				<button
					class="day-tab"
					:class="{ 'is-active': activeDay === 'all' }"
					@click="activeDay = 'all'"
				>
					全部
				</button>
				<button
					v-for="day in plan.days"
					:key="day.day"
					class="day-tab"
					:class="{ 'is-active': activeDay === day.day }"
					@click="activeDay = day.day"
				>
					D{{ day.day }} {{ day.village.name }}
				</button>
			</view>
		</scroll-view>

		<!-- 每日纵向时间轴卡片 -->
		<view class="day-list">
			<view v-for="day in visibleDays" :key="day.day" class="day-card">
				<view class="day-card__head">
					<view class="day-card__left">
						<view class="day-card__thumb">
							<ContentImage
								:src="day.village.cover"
								:placeholder-src="villageFallbackCover(day.village)"
								:label="`${day.village.name}封面`"
								:show-placeholder-text="false"
								class="day-card__img"
							/>
						</view>
						<view class="day-card__title-group">
							<text class="day-card__eyebrow"
								>DAY {{ day.day }}  {{ formatShortDate(day.date) }}</text
							>
							<text class="day-card__village">{{ day.village.name }}</text>
						</view>
					</view>
					<view class="day-card__right">
						<text class="day-card__cost"
							>{{ formatCurrency(day.estimatedCost) }} / {{ plan.input.peopleCount }}人</text
						>
						<text class="day-card__score"
							>推荐 {{ day.recommendationScore.toFixed(1) }}</text
						>
					</view>
				</view>

				<view class="timeline">
					<view
						v-for="(item, idx) in day.schedule"
						:key="`${day.day}-${item.time}-${idx}`"
						class="timeline-node"
						:class="{ 'is-last': idx === day.schedule.length - 1 }"
					>
						<text class="timeline-node__time">{{ item.time }}</text>
						<view class="timeline-node__axis" aria-hidden="true">
							<view
								class="timeline-node__dot"
								:class="{ 'is-key': isKeyNode(idx, day.schedule.length) }"
							/>
							<view
								v-if="idx < day.schedule.length - 1"
								class="timeline-node__line"
							/>
						</view>
						<view class="timeline-node__body">
							<text class="timeline-node__title">{{
								cleanNodeTitle(
									item.title,
									day.village.name,
									day.day === plan.days.length,
								)
							}}</text>
							<text class="timeline-node__desc">{{
								cleanNodeDescription(
									item,
									idx,
									day,
									day.day === plan.days.length,
								)
							}}</text>
						</view>
					</view>
				</view>
			</view>
		</view>

		<!-- 页面最底部极简轻提示 -->
		<text class="trip-footnote">行程与费用仅供参考</text>
	</view>
</template>

<style scoped lang="scss">
.trip-plan {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.overview-card {
	padding: 20rpx;
	border-radius: 28rpx;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

.overview-grid {
	display: flex;
	align-items: center;
	padding: 24rpx 12rpx;
	border-radius: 20rpx;
	background: #f5f6f8;
}

.overview-cell {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8rpx;
}

.overview-divider {
	width: 1rpx;
	height: 56rpx;
	background: #e5e6eb;
	flex-shrink: 0;
}

.overview-cell__label {
	font-size: 22rpx;
	color: #86909c;
	line-height: 1.3;
	white-space: nowrap;
}

.overview-cell__value {
	font-size: 34rpx;
	font-weight: 700;
	color: #1d2129;
	font-variant-numeric: tabular-nums;
	line-height: 1.15;
	white-space: nowrap;
}

.overview-cell__value--brand {
	color: #1e4d3b;
}

/* 横向 Day 切换栏 */
.day-tabs-scroll {
	width: 100%;
	white-space: nowrap;
}

.day-tabs {
	display: inline-flex;
	align-items: center;
	gap: 14rpx;
	padding: 2rpx 0;
}

.day-tab {
	flex: none;
	margin: 0;
	padding: 12rpx 26rpx;
	border: 1rpx solid #eceef2;
	border-radius: 999rpx;
	background: #ffffff;
	color: #4e5969;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.3;
	white-space: nowrap;
	transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.day-tab::after {
	border: 0;
}

.day-tab.is-active {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
	font-weight: 600;
}

/* 每日卡片 */
.day-list {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.day-card {
	padding: 28rpx;
	border-radius: 28rpx;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

.day-card__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding-bottom: 24rpx;
	margin-bottom: 24rpx;
	border-bottom: 1rpx solid #f2f3f5;
}

.day-card__left {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 18rpx;
}

.day-card__thumb {
	width: 88rpx;
	height: 88rpx;
	flex-shrink: 0;
	border-radius: 18rpx;
	overflow: hidden;
	background: #f2f3f5;
}

.day-card__img {
	width: 100%;
	height: 100%;
	display: block;
}

.day-card__title-group {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.day-card__eyebrow {
	font-size: 21rpx;
	font-weight: 600;
	color: #86909c;
	letter-spacing: 0.04em;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
}

.day-card__village {
	font-size: 32rpx;
	font-weight: 700;
	color: #1d2129;
	line-height: 1.3;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.day-card__right {
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 8rpx;
}

.day-card__cost {
	font-size: 25rpx;
	font-weight: 600;
	color: #1d2129;
	font-variant-numeric: tabular-nums;
	line-height: 1.2;
	white-space: nowrap;
}

.day-card__score {
	display: inline-flex;
	align-items: center;
	padding: 4rpx 14rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 21rpx;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	line-height: 1.3;
	white-space: nowrap;
}

/* 优雅纵向时间轴 */
.timeline {
	display: flex;
	flex-direction: column;
}

.timeline-node {
	display: flex;
	align-items: stretch;
	gap: 18rpx;
}

.timeline-node__time {
	width: 78rpx;
	flex-shrink: 0;
	padding-top: 2rpx;
	font-size: 23rpx;
	font-weight: 500;
	color: #86909c;
	font-variant-numeric: tabular-nums;
	line-height: 1.4;
}

.timeline-node__axis {
	width: 20rpx;
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
}

.timeline-node__dot {
	width: 16rpx;
	height: 16rpx;
	margin-top: 8rpx;
	border-radius: 50%;
	background: #c9cdd4;
	flex-shrink: 0;
}

.timeline-node__dot.is-key {
	background: #1e4d3b;
}

.timeline-node__line {
	width: 2rpx;
	flex: 1;
	min-height: 36rpx;
	margin: 8rpx 0 4rpx;
	background: #e5e7eb;
}

.timeline-node__body {
	flex: 1;
	min-width: 0;
	padding-bottom: 28rpx;
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}

.timeline-node.is-last .timeline-node__body {
	padding-bottom: 4rpx;
}

.timeline-node__title {
	font-size: 27rpx;
	font-weight: 600;
	color: #1d2129;
	line-height: 1.4;
}

.timeline-node__desc {
	font-size: 23rpx;
	color: #86909c;
	line-height: 1.5;
	overflow-wrap: anywhere;
}

.trip-footnote {
	display: block;
	padding: 8rpx 0 4rpx;
	text-align: center;
	font-size: 21rpx;
	color: #9aa0a6;
	line-height: 1.4;
}
</style>
