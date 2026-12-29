<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import FeedbackState from '../../components/FeedbackState.vue';
import LucideIcon from '../../components/LucideIcon.vue';
import SubPageNav from '../../components/SubPageNav.vue';
import TripPlan from '../components/TripPlan.vue';
import { withBusyAction } from '../../utils/pageFeedback';
import { travelApi } from '../../api/travel';
import { AUTH_MODE, DATA_SOURCE } from '../../api/runtime';
import { useSessionStore } from '../../stores/session';
import { openTrip, openUser, openPreferences } from '../../utils/navigation';
import { isDemoVillage } from '../../utils/villageData';
import type { TripPreview, TripRecord, TripInput } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';

const session = useSessionStore(),
	startDate = ref(new Date().toISOString().slice(0, 10)),
	days = ref(2),
	people = ref(2),
	budget = ref(''),
	preview = ref<TripPreview | null>(null),
	trips = ref<TripRecord[]>([]),
	page = ref(1),
	total = ref(0),
	error = ref(''),
	listError = ref(''),
	busy = ref(false),
	loading = ref(false),
	notice = ref(''),
	formExpanded = ref(true);
let generation = 0;

const scope = usePageScope(
	() => session.authRevision,
	() => {
		generation++;
		preview.value = null;
		formExpanded.value = true;
		trips.value = [];
		total.value = 0;
		busy.value = false;
		loading.value = false;
	},
);

const todayText = new Date().toISOString().slice(0, 10);

const resolvedBudget = computed(() => {
	const raw = budget.value.trim();
	if (!raw) return Math.max(1000, Number(days.value) * Number(people.value) * 600);
	return Number(raw);
});

const showCompactSummary = computed(() => !!preview.value?.plan && !formExpanded.value);

const planSummaryText = computed(() => {
	const current = preview.value?.plan?.input ?? input.value;
	const shortDate = current.startDate.length >= 10 ? current.startDate.slice(5, 10) : current.startDate;
	const formattedBudget = Math.round(current.totalBudget).toLocaleString('en-US');
	return `${shortDate} 出发  ${current.days}天${current.peopleCount}人  预算 ¥${formattedBudget}`;
});

const input = computed<TripInput>(() => ({
	startDate: startDate.value,
	days: Number(days.value),
	peopleCount: Number(people.value),
	totalBudget: resolvedBudget.value,
	preferences: JSON.parse(JSON.stringify(session.preferences)),
}));

const canListSavedTrips = computed(() => DATA_SOURCE === 'mock' || !!session.user);
const hasGeneratedPlan = computed(() => !!preview.value?.plan);
const hasSavedTrips = computed(() => canListSavedTrips.value && trips.value.length > 0);
const showSavedTripsSection = computed(() => !hasGeneratedPlan.value || hasSavedTrips.value);

function stepDays(delta: number) {
	if (busy.value) return;
	const next = days.value + delta;
	if (next >= 1 && next <= 7) days.value = next;
}

function stepPeople(delta: number) {
	if (busy.value) return;
	const next = people.value + delta;
	if (next >= 1 && next <= 20) people.value = next;
}

watch(
	() => JSON.stringify(input.value),
	() => {
		generation++;
		preview.value = null;
		formExpanded.value = true;
		notice.value = '';
	},
);

watch(
	() => session.authRevision,
	() => {
		generation++;
		trips.value = [];
		page.value = 1;
		busy.value = false;
		total.value = 0;
		preview.value = null;
		formExpanded.value = true;
		error.value = '';
		listError.value = '';
		notice.value = '';
		void load();
	},
	{ flush: 'sync' },
);

async function load(append = false) {
	if (!append) {
		trips.value = [];
		total.value = 0;
	}
	if (!scope.active) {
		loading.value = false;
		return;
	}
	const ticket = scope.begin();
	listError.value = '';
	const revision = session.authRevision;
	loading.value = true;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		if (DATA_SOURCE === 'api' && !session.user) return;
		const r = await travelApi.trips(page.value);
		if (!ticket.current() || revision !== session.authRevision) return;
		trips.value = append ? [...trips.value, ...r.items] : r.items;
		total.value = r.total;
	} catch (e) {
		if (ticket.current() && revision === session.authRevision && !isRequestCancelled(e)) {
			session.handleRemoteError(e);
			if (ticket.current()) listError.value = e instanceof Error ? e.message : '行程加载失败';
		}
	} finally {
		if (ticket.current()) loading.value = false;
		ticket.finish();
	}
}

async function generate(save = false) {
	if (!scope.active) return;
	const rawBudget = budget.value.trim();
	if (rawBudget && (!Number.isFinite(Number(rawBudget)) || Number(rawBudget) <= 0)) {
		error.value = '请填写有效的正数总预算，或留空使用默认估算';
		return;
	}
	const ownerRevision = session.authRevision;
	const ownerLifetime = scope.lifetime;
	return withBusyAction(
		busy,
		async () => {
			const revision = session.authRevision,
				run = ++generation,
				value = input.value;
			error.value = '';
			notice.value = '';
			try {
				if (save && DATA_SOURCE === 'api' && !session.user) {
					openUser();
					return;
				}
				if (save) {
					const record = await travelApi.saveTrip(value);
					if (!scope.active || revision !== session.authRevision || run !== generation)
						return;
					notice.value = '行程已保存';
					page.value = 1;
					await load();
					if (
						scope.active &&
						ownerLifetime === scope.lifetime &&
						revision === session.authRevision &&
						run === generation
					)
						openTrip(record.id);
				} else {
					preview.value = null;
					const result = await travelApi.preview(value);
					if (scope.active && revision === session.authRevision && run === generation) {
						preview.value = result;
						formExpanded.value = !result.plan;
					}
				}
			} catch (e) {
				if (
					scope.active &&
					revision === session.authRevision &&
					run === generation &&
					!isRequestCancelled(e)
				) {
					session.handleRemoteError(e);
					error.value = e instanceof Error ? e.message : '行程操作失败';
				}
			}
		},
		() =>
			scope.active &&
			ownerLifetime === scope.lifetime &&
			ownerRevision === session.authRevision,
	);
}

function loadMoreTrips() {
	if (loading.value || trips.value.length >= total.value) return;
	page.value += 1;
	void load(true);
}

function retryLoad() {
	if (!loading.value) return load();
}

onShow(() => {
	page.value = 1;
	void load();
});
</script>

<template>
	<view class="trips-page">
		<SubPageNav class="trips-nav" title="乡野行程" borderless />

		<view class="trips-body">
			<!-- 生成成功后：顶部表单收起为 1 行极简摘要栏 -->
			<view v-if="showCompactSummary" class="plan-summary-bar">
				<text class="plan-summary-bar__text">{{ planSummaryText }}</text>
				<button class="plan-summary-bar__edit" @click="formExpanded = true">修改</button>
			</view>

			<!-- 未生成或点击修改时：展示完整「出发前的小计划」表单卡片 -->
			<view v-else class="plan-card">
				<view class="plan-card__head">
					<text class="plan-card__title">出发前的小计划</text>
					<button class="plan-card__pref-link" @click="openPreferences">
						<text>调整偏好</text>
						<LucideIcon name="chevron-right" :size="26" color="#1E4D3B" />
					</button>
				</view>

				<!-- 出发日期选择框 -->
				<view class="plan-field">
					<text class="plan-field__label">出发日期</text>
					<picker
						:disabled="busy"
						mode="date"
						:value="startDate"
						:start="todayText"
						@change="startDate = $event.detail.value"
					>
						<view class="plan-date-box">
							<view class="plan-date-box__left">
								<LucideIcon name="calendar" :size="30" color="#1E4D3B" />
								<text class="plan-date-box__value">{{ startDate }}</text>
							</view>
							<LucideIcon name="chevron-down" :size="28" color="#86909C" />
						</view>
					</picker>
				</view>

				<!-- 游玩天数与同行人数双列控件：上方纯文字标签 + 下方扁平浅灰步进条 -->
				<view class="plan-stepper-grid">
					<view class="plan-stepper-field">
						<text class="plan-stepper-field__label">游玩天数</text>
						<view class="plan-stepper-bar">
							<button
								class="plan-stepper__btn"
								:disabled="busy || days <= 1"
								aria-label="减少游玩天数"
								@click="stepDays(-1)"
							>
								<LucideIcon name="minus" :size="26" color="#1D2129" />
							</button>
							<text class="plan-stepper__val">{{ days }} 天</text>
							<button
								class="plan-stepper__btn"
								:disabled="busy || days >= 7"
								aria-label="增加游玩天数"
								@click="stepDays(1)"
							>
								<LucideIcon name="plus" :size="26" color="#1D2129" />
							</button>
						</view>
					</view>

					<view class="plan-stepper-field">
						<text class="plan-stepper-field__label">同行人数</text>
						<view class="plan-stepper-bar">
							<button
								class="plan-stepper__btn"
								:disabled="busy || people <= 1"
								aria-label="减少同行人数"
								@click="stepPeople(-1)"
							>
								<LucideIcon name="minus" :size="26" color="#1D2129" />
							</button>
							<text class="plan-stepper__val">{{ people }} 人</text>
							<button
								class="plan-stepper__btn"
								:disabled="busy || people >= 20"
								aria-label="增加同行人数"
								@click="stepPeople(1)"
							>
								<LucideIcon name="plus" :size="26" color="#1D2129" />
							</button>
						</view>
					</view>
				</view>

				<!-- 带 ¥ 前缀的全程总预算选填输入框 -->
				<view class="plan-field">
					<view class="plan-field__head">
						<text class="plan-field__label">全程总预算</text>
						<text class="plan-field__opt">选填</text>
					</view>
					<view class="plan-budget-box">
						<text class="plan-budget-box__prefix">¥</text>
						<input
							v-model="budget"
							class="plan-budget-box__input"
							:disabled="busy"
							type="digit"
							placeholder="如 1200"
							placeholder-class="plan-budget-box__placeholder"
						/>
					</view>
				</view>

				<text v-if="error" class="plan-error" role="alert">{{ error }}</text>

				<button
					class="plan-submit-btn"
					:disabled="busy"
					:loading="busy"
					@click="generate()"
				>
					<text>{{ busy ? '正在生成参考行程…' : '生成参考行程' }}</text>
					<LucideIcon
						v-if="!busy"
						name="arrow-right"
						:size="30"
						color="#FFFFFF"
						:stroke-width="1.75"
					/>
				</button>
			</view>

			<!-- 生成的参考行程预览 -->
			<view v-if="preview" class="plan-preview-wrap">
				<FeedbackState
					v-if="!preview.plan"
					compact
					empty
					empty-illustration="none"
					empty-title="暂无可安排的行程"
					:empty-text="preview.reasons.join('；') || '试试调整日期、预算或旅行偏好。'"
					:show-action="false"
				/>
				<template v-else>
					<TripPlan :plan="preview.plan" />
					<button
						v-if="DATA_SOURCE !== 'api' || session.user || AUTH_MODE === 'wechat'"
						class="plan-save-btn"
						:disabled="busy"
						:loading="busy"
						@click="generate(true)"
					>
						<text>{{
							DATA_SOURCE === 'api' && !session.user
								? '登录后保存行程'
								: '保存这份参考行程'
						}}</text>
						<LucideIcon
							v-if="!busy"
							name="arrow-right"
							:size="28"
							color="#FFFFFF"
							:stroke-width="1.75"
						/>
					</button>
				</template>
			</view>

			<text v-if="notice" class="plan-notice">{{ notice }}</text>

			<!-- 已保存行程区：仅在无当前生成结果，或存在至少 1 条历史已保存行程时展示 -->
			<view v-if="showSavedTripsSection" class="saved-trips-section">
				<view class="saved-trips-head">
					<text class="saved-trips-title">已保存行程</text>
					<text v-if="trips.length" class="saved-trips-count">{{ total || trips.length }} 条</text>
				</view>

				<FeedbackState
					v-if="loading || listError"
					compact
					:loading="loading"
					:error="listError"
					error-title="加载失败"
					error-text="网络波动或服务繁忙，请稍后重试"
					loading-title="正在加载已保存行程"
					:show-action="!!listError"
					@action="retryLoad"
				/>

				<!-- 空状态：仅在无当前生成结果时展示 -->
				<view
					v-else-if="!hasGeneratedPlan && (!canListSavedTrips || !trips.length)"
					class="saved-trips-empty"
				>
					<text class="saved-trips-empty__text"
						>还没有行程记录，点击上方按钮即可生成</text
					>
					<button
						v-if="!canListSavedTrips && AUTH_MODE === 'wechat'"
						class="saved-trips-empty__btn"
						@click="openUser"
					>
						<text>微信登录后同步</text>
						<LucideIcon name="chevron-right" :size="24" color="#1E4D3B" />
					</button>
				</view>

				<!-- 已保存行程卡片列表 -->
				<view v-else-if="hasSavedTrips" class="saved-trips-list">
					<view
						v-for="trip in trips"
						:key="trip.id"
						class="trip-item-card"
						role="button"
						@click="openTrip(trip.id)"
					>
						<view class="trip-item-card__main">
							<view class="trip-item-card__top">
								<text class="trip-item-card__title"
									>{{ trip.plan.days.length }} 日乡野行程</text
								>
								<text class="trip-item-card__date">{{ trip.plan.input.startDate }}</text>
							</view>

							<text class="trip-item-card__route">{{
								trip.plan.days.map((d) => d.village.name).join('、')
							}}</text>

							<view class="trip-item-card__meta">
								<text class="trip-item-card__chip"
									>{{ trip.plan.input.peopleCount }} 人同行</text
								>
								<text class="trip-item-card__chip">
									{{
										trip.plan.days.some((day) => isDemoVillage(day.village))
											? '估算 ¥'
											: '参考 ¥'
									}}{{ Math.round(trip.plan.estimatedCost) }}
								</text>
							</view>
						</view>
						<LucideIcon name="chevron-right" :size="32" color="#7D8A82" />
					</view>

					<view v-if="trips.length < total" class="trips-more-wrap">
						<button class="trips-more-btn" :disabled="loading" @click="loadMoreTrips">
							<text>加载更早行程</text>
							<LucideIcon name="chevron-down" :size="26" color="#1E4D36" />
						</button>
					</view>
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.trips-page {
	box-sizing: border-box;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f6f7f9;
	color: #1d2129;
}

.trips-nav :deep(.sub-nav) {
	border-bottom: 0;
	background: #f6f7f9;
	backdrop-filter: none;
	-webkit-backdrop-filter: none;
}

.trips-body {
	box-sizing: border-box;
	width: 100%;
	padding: 0 32rpx calc(56rpx + env(safe-area-inset-bottom));
}

.plan-summary-bar {
	margin-top: 20rpx;
	padding: 20rpx 24rpx;
	border: 1rpx solid #eceef2;
	border-radius: 24rpx;
	background: #ffffff;
	box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.04);
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
}

.plan-summary-bar__text {
	flex: 1;
	min-width: 0;
	font-size: 25rpx;
	font-weight: 600;
	color: #1d2129;
	font-variant-numeric: tabular-nums;
	line-height: 1.35;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.plan-summary-bar__edit {
	flex-shrink: 0;
	margin: 0;
	padding: 8rpx 22rpx;
	border: 0;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 23rpx;
	font-weight: 600;
	line-height: 1.35;
}

.plan-summary-bar__edit::after {
	border: 0;
}

.plan-summary-bar__edit:active {
	background: #e5e6eb;
}

.plan-card {
	margin-top: 20rpx;
	padding: 32rpx;
	border: 1rpx solid #eceef2;
	border-radius: 32rpx;
	background: #ffffff;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

.plan-card__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 26rpx;
}

.plan-card__title {
	font-size: 32rpx;
	font-weight: 700;
	color: #1a241e;
	line-height: 1.3;
}

.plan-card__pref-link {
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
	margin: 0;
	padding: 6rpx 4rpx;
	border: 0;
	border-radius: 0;
	background: transparent;
	color: #1e4d36;
	font-size: 25rpx;
	font-weight: 600;
	line-height: 1.2;
}

.plan-card__pref-link:active {
	opacity: 0.72;
}

.plan-card__pref-link::after {
	border: 0;
}

.plan-field {
	margin-bottom: 22rpx;
}

.plan-field__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 12rpx;
}

.plan-field__label {
	display: block;
	margin-bottom: 12rpx;
	font-size: 24rpx;
	font-weight: 500;
	color: #5c6b62;
}

.plan-field__head .plan-field__label {
	margin-bottom: 0;
}

.plan-field__opt {
	font-size: 22rpx;
	color: #7d8a82;
}

.plan-date-box {
	display: flex;
	align-items: center;
	justify-content: space-between;
	height: 84rpx;
	padding: 0 24rpx;
	border-radius: 22rpx;
	border: 1rpx solid #eceef2;
	background: #f5f6f8;
}

.plan-date-box__left {
	display: flex;
	align-items: center;
	gap: 14rpx;
}

.plan-date-box__value {
	font-size: 28rpx;
	font-weight: 600;
	color: #1a241e;
	font-variant-numeric: tabular-nums;
}

.plan-stepper-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 18rpx;
	margin-bottom: 22rpx;
}

.plan-stepper-field {
	min-width: 0;
}

.plan-stepper-field__label {
	display: block;
	margin-bottom: 12rpx;
	font-size: 24rpx;
	font-weight: 500;
	color: #5c6b62;
	line-height: 1.35;
}

.plan-stepper-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8rpx;
	padding: 12rpx;
	border-radius: 24rpx;
	background: #f5f6f8;
}

.plan-stepper__btn {
	width: 56rpx;
	height: 56rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 16rpx;
	background: #ffffff;
	box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.06);
	display: flex;
	align-items: center;
	justify-content: center;
}

.plan-stepper__btn::after {
	border: 0;
}

.plan-stepper__btn:active:not([disabled]) {
	background: #f2f3f5;
}

.plan-stepper__btn[disabled] {
	opacity: 0.38;
}

.plan-stepper__val {
	flex: 1;
	text-align: center;
	font-size: 28rpx;
	font-weight: 700;
	color: #1a241e;
	font-variant-numeric: tabular-nums;
}

.plan-budget-box {
	display: flex;
	align-items: center;
	gap: 12rpx;
	height: 84rpx;
	padding: 0 24rpx;
	border-radius: 22rpx;
	border: 1rpx solid #eceef2;
	background: #f5f6f8;
}

.plan-budget-box__prefix {
	font-size: 32rpx;
	font-weight: 700;
	color: #1e4d3b;
	line-height: 1;
}

.plan-budget-box__input {
	flex: 1;
	min-width: 0;
	height: 100%;
	font-size: 28rpx;
	color: #1a241e;
}

.plan-budget-box__placeholder {
	color: #7d8a82;
	font-size: 25rpx;
}

.plan-error {
	display: block;
	margin: 0 0 18rpx;
	font-size: 24rpx;
	color: #b94937;
	line-height: 1.45;
}

.plan-submit-btn,
.plan-save-btn {
	width: 100%;
	height: 88rpx;
	margin: 8rpx 0 0;
	border: 0;
	border-radius: 24rpx;
	background: #1e4d3b;
	color: #ffffff;
	font-size: 29rpx;
	font-weight: 600;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	box-shadow: 0 8rpx 22rpx rgba(30, 77, 54, 0.2);
	transition: background-color 140ms ease, transform 120ms ease;
}

.plan-submit-btn::after,
.plan-save-btn::after {
	border: 0;
}

.plan-submit-btn:active:not([disabled]),
.plan-save-btn:active:not([disabled]) {
	background: #173d2a;
	transform: scale(0.985);
}

.plan-submit-btn[disabled],
.plan-save-btn[disabled] {
	opacity: 0.6;
}

.plan-preview-wrap {
	margin-top: 28rpx;
}

.plan-save-btn {
	margin-top: 20rpx;
}

.plan-notice {
	display: block;
	margin-top: 18rpx;
	text-align: center;
	font-size: 24rpx;
	color: #1e4d36;
}

/* 已保存行程区 */
.saved-trips-section {
	margin-top: 36rpx;
}

.saved-trips-head {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	margin-bottom: 20rpx;
	padding: 0 4rpx;
}

.saved-trips-title {
	font-size: 30rpx;
	font-weight: 700;
	color: #1a241e;
}

.saved-trips-count {
	font-size: 23rpx;
	color: #7d8a82;
}

.saved-trips-empty {
	padding: 32rpx;
	border-radius: 28rpx;
	border: 2rpx dashed #e5e6eb;
	background: #ffffff;
	text-align: center;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
}

.saved-trips-empty__text {
	font-size: 25rpx;
	font-weight: 400;
	color: #5c6b62;
	line-height: 1.5;
}

.saved-trips-empty__btn {
	margin: 0;
	padding: 10rpx 24rpx;
	border-radius: 999rpx;
	border: 1rpx solid rgba(30, 77, 54, 0.24);
	background: #ffffff;
	color: #1e4d36;
	font-size: 24rpx;
	font-weight: 600;
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
}

.saved-trips-empty__btn::after {
	border: 0;
}

.saved-trips-list {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.trip-item-card {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 28rpx 28rpx;
	border-radius: 28rpx;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

.trip-item-card:active {
	transform: scale(0.992);
}

.trip-item-card__main {
	flex: 1;
	min-width: 0;
}

.trip-item-card__top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
}

.trip-item-card__title {
	font-size: 30rpx;
	font-weight: 700;
	color: #1a241e;
}

.trip-item-card__date {
	font-size: 23rpx;
	color: #7d8a82;
	font-variant-numeric: tabular-nums;
}

.trip-item-card__route {
	display: block;
	margin-top: 10rpx;
	font-size: 25rpx;
	color: #5c6b62;
	line-height: 1.45;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.trip-item-card__meta {
	margin-top: 14rpx;
	display: flex;
	flex-wrap: wrap;
	gap: 10rpx;
}

.trip-item-card__chip {
	padding: 6rpx 16rpx;
	border-radius: 10rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 500;
}

.trips-more-wrap {
	margin-top: 12rpx;
	display: flex;
	justify-content: center;
}

.trips-more-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	margin: 0;
	padding: 14rpx 36rpx;
	border-radius: 999rpx;
	border: 0;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 25rpx;
	font-weight: 600;
}

.trips-more-btn::after {
	border: 0;
}
</style>
