<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import FeedbackState from '../../components/FeedbackState.vue';
import LucideIcon from '../../components/LucideIcon.vue';
import SubPageNav from '../../components/SubPageNav.vue';
import { travelApi } from '../../api/travel';
import { DATA_SOURCE } from '../../api/runtime';
import { useSessionStore } from '../../stores/session';
import { explore, openRecommendationRun } from '../../utils/navigation';
import type { RecommendationRun } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
import { localDateText } from '../../utils/dateText';

const session = useSessionStore(),
	items = ref<RecommendationRun[]>([]),
	page = ref(1),
	total = ref(0),
	loading = ref(true),
	loadingMore = ref(false),
	deleting = ref(false),
	hasLoaded = ref(false),
	manageMode = ref(false),
	selectedIds = ref<number[]>([]),
	deleteDialogVisible = ref(false),
	deleteDialogRendered = ref(false),
	deleteDialogOpen = ref(false),
	pendingDelete = ref<{
		all: boolean;
		targetIds?: number[];
		revision: number;
		lifetime: number;
		content: string;
	} | null>(null),
	error = ref('');
let deleteDialogTimer: ReturnType<typeof setTimeout> | undefined;

function clearDeleteTimer() {
	if (deleteDialogTimer !== undefined) {
		clearTimeout(deleteDialogTimer);
		deleteDialogTimer = undefined;
	}
}

watch(
	deleteDialogVisible,
	(next) => {
		clearDeleteTimer();
		if (next) {
			deleteDialogRendered.value = true;
			deleteDialogTimer = setTimeout(() => {
				deleteDialogTimer = undefined;
				deleteDialogOpen.value = true;
			}, 20);
		} else {
			deleteDialogOpen.value = false;
			deleteDialogTimer = setTimeout(() => {
				deleteDialogTimer = undefined;
				deleteDialogRendered.value = false;
			}, 220);
		}
	},
	{ flush: 'sync' },
);

onUnmounted(clearDeleteTimer);

const scope = usePageScope(
	() => session.authRevision,
	() => {
		items.value = [];
		total.value = 0;
		loading.value = false;
		loadingMore.value = false;
		deleting.value = false;
		hasLoaded.value = false;
		manageMode.value = false;
		selectedIds.value = [];
		deleteDialogVisible.value = false;
		pendingDelete.value = null;
	},
);

const isGuestMode = computed(() => DATA_SOURCE === 'api' && !session.user);
const hasEarlier = computed(() => items.value.length < total.value);
const allSelected = computed(
	() => items.value.length > 0 && selectedIds.value.length === items.value.length,
);

function toggleManageMode() {
	if (deleting.value) return;
	manageMode.value = !manageMode.value;
	selectedIds.value = [];
}

function toggleSelect(id: number) {
	if (deleting.value) return;
	if (selectedIds.value.includes(id)) {
		selectedIds.value = selectedIds.value.filter((item) => item !== id);
	} else {
		selectedIds.value = [...selectedIds.value, id];
	}
}

function toggleSelectAll() {
	if (deleting.value) return;
	selectedIds.value = allSelected.value ? [] : items.value.map((run) => run.id);
}

function handleCardClick(run: RecommendationRun) {
	if (manageMode.value) {
		toggleSelect(run.id);
		return;
	}
	openRecommendationRun(run.id);
}

function confirmDelete(all = false) {
	if (deleting.value || !scope.active) return;
	const targetIds = all ? undefined : [...selectedIds.value];
	if (!all && !targetIds?.length) {
		uni.showToast?.({ title: '请先选择要删除的推荐记录', icon: 'none' });
		return;
	}
	const countLabel = all
		? `全部 ${total.value || items.value.length} 条`
		: `选中的 ${targetIds!.length} 条`;
	pendingDelete.value = {
		all,
		targetIds,
		revision: session.authRevision,
		lifetime: scope.lifetime,
		content: `确定要删除${countLabel}推荐记录吗？删除后将不再在历史列表中显示。`,
	};
	deleteDialogVisible.value = true;
}

function closeDeleteDialog() {
	if (deleting.value) return;
	deleteDialogVisible.value = false;
	pendingDelete.value = null;
}

async function executeDelete() {
	const task = pendingDelete.value;
	if (!task || deleting.value) return;
	if (!scope.active || task.lifetime !== scope.lifetime || task.revision !== session.authRevision) {
		deleteDialogVisible.value = false;
		pendingDelete.value = null;
		return;
	}
	deleting.value = true;
	try {
		if (task.targetIds && task.targetIds.length === 1) {
			await travelApi.deleteRun(task.targetIds[0]!, isGuestMode.value);
		} else {
			await travelApi.deleteRuns(task.targetIds, isGuestMode.value);
		}
		if (
			!scope.active ||
			task.lifetime !== scope.lifetime ||
			task.revision !== session.authRevision
		)
			return;
		deleteDialogVisible.value = false;
		pendingDelete.value = null;
		selectedIds.value = [];
		manageMode.value = false;
		page.value = 1;
		await load();
		uni.showToast?.({ title: '已删除推荐记录', icon: 'none' });
	} catch (e) {
		if (
			scope.active &&
			task.lifetime === scope.lifetime &&
			task.revision === session.authRevision &&
			!isRequestCancelled(e)
		) {
			session.handleRemoteError?.(e);
			uni.showToast?.({
				title: e instanceof Error ? e.message : '删除失败，请稍后重试',
				icon: 'none',
			});
		}
	} finally {
		if (
			scope.active &&
			task.lifetime === scope.lifetime &&
			task.revision === session.authRevision
		) {
			deleting.value = false;
		}
	}
}

async function load(append = false) {
	if (!append) {
		items.value = [];
		total.value = 0;
	}
	if (!scope.active) {
		loading.value = false;
		loadingMore.value = false;
		return;
	}
	const ticket = scope.begin();
	if (append) loadingMore.value = true;
	else loading.value = true;
	error.value = '';
	const revision = session.authRevision;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		const result = await travelApi.runs(page.value, isGuestMode.value);
		if (!ticket.current() || revision !== session.authRevision) return;
		items.value = append ? [...items.value, ...result.items] : result.items;
		total.value = result.total;
		hasLoaded.value = true;
	} catch (e) {
		if (ticket.current() && revision === session.authRevision && !isRequestCancelled(e)) {
			session.handleRemoteError(e);
			if (ticket.current()) error.value = e instanceof Error ? e.message : '加载失败';
		}
	} finally {
		if (ticket.current()) {
			loading.value = false;
			loadingMore.value = false;
		}
		ticket.finish();
	}
}

function loadEarlier() {
	if (loading.value || loadingMore.value || !hasEarlier.value) return;
	page.value += 1;
	void load(true);
}

watch(
	() => session.authRevision,
	() => {
		page.value = 1;
		hasLoaded.value = false;
		manageMode.value = false;
		selectedIds.value = [];
		deleteDialogVisible.value = false;
		pendingDelete.value = null;
		void load();
	},
	{ flush: 'sync' },
);

onShow(() => {
	page.value = 1;
	void load();
});
</script>

<template>
	<view class="runs-page" :class="{ 'has-manage-bar': manageMode && items.length }">
		<SubPageNav title="推荐历史" />

		<view class="runs-body" :class="{ 'is-empty': hasLoaded && !loading && !error && !items.length }">
			<FeedbackState
				v-if="loading || (error && !items.length)"
				:loading="loading"
				:error="error && !items.length ? error : ''"
				error-title="加载失败"
				error-text="网络波动或服务繁忙，请稍后重试"
				:show-action="true"
				action-text="重新加载"
				@action="load()"
			/>

			<view v-else-if="hasLoaded && !items.length" class="runs-empty" role="status">
				<text class="runs-empty__title">还没有推荐历史</text>
				<text class="runs-empty__desc">前往推荐页定制你的乡野偏好，生成专属推荐</text>
				<button class="runs-empty__cta" @click="explore()">
					<text>去生成推荐</text>
					<LucideIcon name="arrow-right" :size="28" color="#FFFFFF" :stroke-width="1.75" />
				</button>
			</view>

			<template v-else>
				<view v-if="items.length" class="runs-toolbar">
					<text class="runs-toolbar__meta">{{
						manageMode
							? selectedIds.length
								? `已选 ${selectedIds.length} 条记录`
								: '点选下方卡片进行批量删除'
							: `共 ${total || items.length} 条推荐记录`
					}}</text>
					<button
						class="runs-toolbar__action"
						:class="{ 'is-active': manageMode }"
						:disabled="deleting"
						:aria-label="manageMode ? '取消删除' : '删除推荐历史'"
						@click="toggleManageMode"
					>
						<LucideIcon
							v-if="!manageMode"
							name="trash-2"
							:size="26"
							color="#5C6B62"
						/>
						<text>{{ manageMode ? '取消' : '删除' }}</text>
					</button>
				</view>

				<view class="runs-list">
					<view
						v-for="run in items"
						:key="run.id"
						class="run-card"
						:class="{ 'is-selected': manageMode && selectedIds.includes(run.id) }"
						role="button"
						@click="handleCardClick(run)"
					>
						<view
							v-if="manageMode"
							class="run-card__check"
							:class="{ 'is-checked': selectedIds.includes(run.id) }"
							aria-hidden="true"
						>
							<LucideIcon
								v-if="selectedIds.includes(run.id)"
								name="check"
								:size="24"
								color="#FFFFFF"
								:stroke-width="2"
							/>
						</view>

						<view class="run-card__left">
							<view class="run-card__top">
								<text class="run-card__date">{{
									localDateText(run.createdAt) || '推荐记录'
								}}</text>
								<text
									class="run-card__badge"
									:class="run.items.length > 0 ? 'is-matched' : 'is-zero'"
								>
									{{ run.items.length }} 个结果
								</text>
							</view>
							<view class="run-card__strategy">
								<LucideIcon name="sliders-horizontal" :size="24" color="#5C6B62" />
								<text class="run-card__strategy-text">{{
									run.input.preferences.weightMode === 'custom'
										? '自定义关注权重'
										: '均衡推荐策略'
								}}</text>
							</view>
						</view>

						<LucideIcon
							v-if="!manageMode"
							name="chevron-right"
							:size="32"
							color="#7D8A82"
						/>
					</view>
				</view>

				<view v-if="hasEarlier" class="runs-more-wrap">
					<button
						class="runs-more-btn"
						:disabled="loadingMore || loading || deleting"
						@click="loadEarlier"
					>
						<text>{{ loadingMore ? '正在加载…' : '加载更早记录' }}</text>
						<LucideIcon name="chevron-down" :size="26" color="#1E4D36" />
					</button>
				</view>
			</template>
		</view>

		<!-- 删除管理模式底部操作栏 -->
		<view v-if="manageMode && items.length" class="runs-manage-bar">
			<view class="runs-manage-bar__inner">
				<button class="runs-manage-select" :disabled="deleting" @click="toggleSelectAll">
					<view class="run-card__check" :class="{ 'is-checked': allSelected }">
						<LucideIcon
							v-if="allSelected"
							name="check"
							:size="22"
							color="#FFFFFF"
							:stroke-width="2"
						/>
					</view>
					<text>{{ allSelected ? '取消全选' : '全选' }}</text>
				</button>

				<view class="runs-manage-actions">
					<button
						class="runs-manage-clear"
						:disabled="deleting"
						@click="confirmDelete(true)"
					>
						清空全部
					</button>
					<button
						class="runs-manage-confirm"
						:disabled="deleting || !selectedIds.length"
						:loading="deleting"
						@click="confirmDelete(false)"
					>
						删除{{ selectedIds.length ? ` (${selectedIds.length})` : '' }}
					</button>
				</view>
			</view>
		</view>

		<view
			v-if="deleteDialogRendered"
			class="eco-dialog-mask"
			:class="{ 'is-open': deleteDialogOpen }"
			@click="closeDeleteDialog"
		>
			<view
				class="eco-dialog-card"
				:class="{ 'is-open': deleteDialogOpen }"
				role="alertdialog"
				aria-label="确认删除推荐历史？"
				@click.stop
			>
				<view class="eco-dialog-badge" aria-hidden="true">
					<LucideIcon name="trash-2" :size="42" color="#D94848" />
				</view>
				<text class="eco-dialog-title">确认删除推荐历史？</text>
				<text class="eco-dialog-content">{{ pendingDelete?.content || '' }}</text>
				<view class="eco-dialog-actions">
					<button
						class="eco-dialog-btn eco-dialog-btn--cancel"
						:disabled="deleting"
						@click="closeDeleteDialog"
					>
						取消
					</button>
					<button
						class="eco-dialog-btn eco-dialog-btn--confirm"
						:disabled="deleting"
						@click="executeDelete"
					>
						{{ deleting ? '处理中…' : '删除' }}
					</button>
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.runs-page {
	box-sizing: border-box;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f7f8f5;
	color: #1a241e;
	display: flex;
	flex-direction: column;
}

.runs-page.has-manage-bar {
	padding-bottom: calc(148rpx + env(safe-area-inset-bottom));
}

.runs-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.runs-toolbar__meta {
	min-width: 0;
	flex: 1;
	font-size: 24rpx;
	line-height: 1.4;
	color: #5c6b62;
}

.runs-toolbar__action {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	flex-shrink: 0;
	height: 60rpx;
	margin: 0;
	padding: 0 24rpx;
	border: 1rpx solid #e3e7df;
	border-radius: 999rpx;
	background: #ffffff;
	color: #5c6b62;
	font-size: 25rpx;
	font-weight: 500;
	line-height: 1;
}

.runs-toolbar__action::after {
	border: 0;
}

.runs-toolbar__action:active {
	background: #edf3ef;
	border-color: #d6e2da;
	color: #1e4d36;
}

.runs-toolbar__action.is-active {
	background: #edf3ef;
	border-color: #cfe0d5;
	color: #1e4d36;
	font-weight: 600;
}

.runs-body {
	flex: 1;
	padding: 24rpx 32rpx calc(56rpx + env(safe-area-inset-bottom));
}

.runs-body.is-empty {
	display: flex;
	flex-direction: column;
	justify-content: center;
	align-items: center;
}

.runs-empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	padding: 40rpx 24rpx 140rpx;
}

.runs-empty__title {
	font-size: 32rpx;
	font-weight: 700;
	color: #1a241e;
}

.runs-empty__desc {
	margin-top: 12rpx;
	font-size: 24rpx;
	line-height: 1.55;
	color: #5c6b62;
}

.runs-empty__cta {
	margin: 40rpx 0 0;
	height: 84rpx;
	padding: 0 44rpx;
	border: 0;
	border-radius: 999rpx;
	background: #1e4d36;
	color: #ffffff;
	font-size: 28rpx;
	font-weight: 600;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	box-shadow: 0 8rpx 22rpx rgba(30, 77, 54, 0.2);
}

.runs-empty__cta::after {
	border: 0;
}

.runs-list {
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.run-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 20rpx;
	padding: 28rpx 30rpx;
	border: 1rpx solid #eaece6;
	border-radius: 32rpx;
	background: #ffffff;
	box-shadow: 0 6rpx 22rpx rgba(26, 36, 30, 0.04);
	transition: transform 140ms ease, border-color 140ms ease;
}

.run-card:active {
	transform: scale(0.992);
}

.run-card.is-selected {
	border-color: #1e4d36;
	background: #fbfcf9;
}

.run-card__check {
	width: 40rpx;
	height: 40rpx;
	border-radius: 50%;
	border: 2rpx solid #c8d0c8;
	background: #ffffff;
	flex-shrink: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	transition: background-color 140ms ease, border-color 140ms ease;
}

.run-card__check.is-checked {
	border-color: #1e4d36;
	background: #1e4d36;
}

.run-card__left {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 14rpx;
}

.run-card__top {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 14rpx;
}

.run-card__date {
	font-size: 30rpx;
	font-weight: 700;
	color: #1a241e;
	line-height: 1.3;
	font-variant-numeric: tabular-nums;
}

.run-card__badge {
	display: inline-flex;
	align-items: center;
	padding: 4rpx 16rpx;
	border-radius: 999rpx;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.35;
}

.run-card__badge.is-matched {
	background: #edf3ef;
	color: #1e4d36;
}

.run-card__badge.is-zero {
	background: #f3f4f1;
	color: #7d8a82;
	font-weight: 500;
}

.run-card__strategy {
	display: flex;
	align-items: center;
	gap: 10rpx;
}

.run-card__strategy-text {
	font-size: 24rpx;
	color: #5c6b62;
	line-height: 1.4;
}

.runs-more-wrap {
	margin-top: 32rpx;
	display: flex;
	justify-content: center;
}

.runs-more-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	margin: 0;
	padding: 16rpx 40rpx;
	border-radius: 999rpx;
	border: 1rpx solid #dde2da;
	background: #ffffff;
	color: #1e4d36;
	font-size: 25rpx;
	font-weight: 600;
	line-height: 1.25;
	box-shadow: 0 4rpx 14rpx rgba(26, 36, 30, 0.04);
}

.runs-more-btn::after {
	border: 0;
}

.runs-more-btn:active:not([disabled]) {
	background: #edf3ef;
}

/* 底部悬浮删除操作栏 */
.runs-manage-bar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 40;
	max-width: 750rpx;
	margin: 0 auto;
	background: rgba(255, 255, 255, 0.92);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	border-top: 1rpx solid #eaece6;
	box-shadow: 0 -6rpx 24rpx rgba(26, 36, 30, 0.06);
}

.runs-manage-bar__inner {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 18rpx 32rpx calc(18rpx + env(safe-area-inset-bottom));
}

.runs-manage-select {
	display: inline-flex;
	align-items: center;
	gap: 12rpx;
	margin: 0;
	padding: 8rpx 4rpx;
	border: 0;
	background: transparent;
	color: #1a241e;
	font-size: 26rpx;
	font-weight: 500;
	line-height: 1;
}

.runs-manage-select::after {
	border: 0;
}

.runs-manage-actions {
	display: flex;
	align-items: center;
	gap: 14rpx;
}

.runs-manage-clear {
	margin: 0;
	height: 72rpx;
	padding: 0 24rpx;
	border-radius: 999rpx;
	border: 1rpx solid #dde2da;
	background: #ffffff;
	color: #5c6b62;
	font-size: 25rpx;
	font-weight: 500;
	display: inline-flex;
	align-items: center;
	justify-content: center;
}

.runs-manage-confirm {
	margin: 0;
	height: 72rpx;
	padding: 0 32rpx;
	border: 0;
	border-radius: 999rpx;
	background: #c53b3b;
	color: #ffffff;
	font-size: 25rpx;
	font-weight: 600;
	display: inline-flex;
	align-items: center;
	justify-content: center;
}

.runs-manage-clear::after,
.runs-manage-confirm::after {
	border: 0;
}

.runs-manage-confirm[disabled],
.runs-manage-clear[disabled] {
	opacity: 0.45;
}

.eco-dialog-mask {
	position: fixed;
	inset: 0;
	z-index: 2000;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 0 40rpx;
	background: rgba(26, 36, 30, 0);
	transition: background-color 220ms ease;
}

.eco-dialog-mask.is-open {
	background: rgba(26, 36, 30, 0.42);
}

.eco-dialog-card {
	box-sizing: border-box;
	width: 100%;
	max-width: 620rpx;
	padding: 48rpx 40rpx 40rpx;
	border-radius: 40rpx;
	border: 1rpx solid #eaece6;
	background: #ffffff;
	box-shadow: 0 24rpx 64rpx rgba(26, 36, 30, 0.16);
	opacity: 0;
	transform: scale(0.94) translateY(12rpx);
	transition:
		opacity 220ms ease,
		transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.eco-dialog-card.is-open {
	opacity: 1;
	transform: scale(1) translateY(0);
}

.eco-dialog-badge {
	width: 88rpx;
	height: 88rpx;
	margin: 0 auto 28rpx;
	border-radius: 26rpx;
	background: #fef2f2;
	display: flex;
	align-items: center;
	justify-content: center;
}

.eco-dialog-title {
	display: block;
	text-align: center;
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.4;
	color: #1a241e;
}

.eco-dialog-content {
	display: block;
	margin-top: 16rpx;
	text-align: center;
	font-size: 26rpx;
	line-height: 1.65;
	color: #5c6b62;
	overflow-wrap: anywhere;
}

.eco-dialog-actions {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 20rpx;
	margin-top: 40rpx;
}

.eco-dialog-btn {
	box-sizing: border-box;
	width: 100%;
	margin: 0;
	padding: 20rpx 16rpx;
	border: 0;
	border-radius: 24rpx;
	font-size: 28rpx;
	font-weight: 600;
	line-height: 1.35;
	transition:
		background-color 140ms ease,
		transform 120ms ease;
}

.eco-dialog-btn:active:not([disabled]) {
	transform: scale(0.975);
}

.eco-dialog-btn[disabled] {
	opacity: 0.6;
}

.eco-dialog-btn--cancel {
	background: #f7f8f5;
	color: #5c6b62;
}

.eco-dialog-btn--cancel:active:not([disabled]) {
	background: #eaece6;
}

.eco-dialog-btn--confirm {
	background: #d94848;
	color: #ffffff;
}

.eco-dialog-btn--confirm:active:not([disabled]) {
	background: #c03b3b;
}

.eco-dialog-btn::after {
	border: 0;
}
</style>
