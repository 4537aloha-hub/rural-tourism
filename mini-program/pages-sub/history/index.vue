<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import FeedbackState from '../../components/FeedbackState.vue';
import HistoryVillageCard from '../../components/HistoryVillageCard.vue';
import LucideIcon from '../../components/LucideIcon.vue';
import SavedVillages from '../../components/SavedVillages.vue';
import SubPageNav from '../../components/SubPageNav.vue';
import { travelApi } from '../../api/travel';
import { DATA_SOURCE } from '../../api/runtime';
import { useSessionStore } from '../../stores/session';
import { explore, openVillage } from '../../utils/navigation';
import type { HistoryEntry } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';

const session = useSessionStore(),
	items = ref<HistoryEntry[]>([]),
	loading = ref(true),
	busy = ref(false),
	error = ref(''),
	page = ref(1),
	total = ref(0),
	clearDialogVisible = ref(false),
	clearDialogRendered = ref(false),
	clearDialogOpen = ref(false),
	pendingClear = ref<{ revision: number; lifetime: number } | null>(null);
let generation = 0;
let clearDialogTimer: ReturnType<typeof setTimeout> | undefined;

function clearConfirmTimer() {
	if (clearDialogTimer !== undefined) {
		clearTimeout(clearDialogTimer);
		clearDialogTimer = undefined;
	}
}

watch(
	clearDialogVisible,
	(next) => {
		clearConfirmTimer();
		if (next) {
			clearDialogRendered.value = true;
			clearDialogTimer = setTimeout(() => {
				clearDialogTimer = undefined;
				clearDialogOpen.value = true;
			}, 20);
		} else {
			clearDialogOpen.value = false;
			clearDialogTimer = setTimeout(() => {
				clearDialogTimer = undefined;
				clearDialogRendered.value = false;
			}, 220);
		}
	},
	{ flush: 'sync' },
);

onUnmounted(clearConfirmTimer);

const scope = usePageScope(
	() => session.authRevision,
	() => {
		generation++;
		items.value = [];
		total.value = 0;
		loading.value = false;
		busy.value = false;
		clearDialogVisible.value = false;
		pendingClear.value = null;
	},
);

function isSaved(id: number) {
	return (session.favoriteIds ?? []).includes(id);
}

function isFavoriteBusy(id: number) {
	return (session.pendingFavorites ?? []).includes(id);
}

async function toggleFavorite(villageId: number) {
	if (isFavoriteBusy(villageId) || typeof session.toggleFavorite !== 'function') return;
	try {
		const ok = await session.toggleFavorite(villageId);
		uni.showToast({
			title: ok
				? isSaved(villageId)
					? '已加入收藏'
					: '已取消收藏'
				: '已应用，暂未保存到本机',
			icon: 'none',
		});
	} catch (cause) {
		uni.showToast({
			title: cause instanceof Error ? cause.message : '收藏暂时无法更新',
			icon: 'none',
		});
	}
}

async function load(append = false) {
	if (DATA_SOURCE === 'mock') return;
	if (!append) {
		items.value = [];
		total.value = 0;
	}
	if (!scope.active) {
		loading.value = false;
		return;
	}
	const ticket = scope.begin();
	error.value = '';
	loading.value = true;
	const revision = session.authRevision,
		run = ++generation;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		if (!session.user) return;
		const result = await travelApi.history(page.value);
		if (!ticket.current() || run !== generation || revision !== session.authRevision) return;
		items.value = append ? [...items.value, ...result.items] : result.items;
		total.value = result.total;
	} catch (e) {
		if (
			ticket.current() &&
			run === generation &&
			revision === session.authRevision &&
			!isRequestCancelled(e)
		) {
			session.handleRemoteError(e);
			if (ticket.current()) error.value = e instanceof Error ? e.message : '加载失败';
		}
	} finally {
		if (ticket.current() && run === generation) loading.value = false;
		ticket.finish();
	}
}

function loadMore() {
	if (loading.value || busy.value || items.value.length >= total.value) return;
	page.value += 1;
	void load(true);
}

function clear() {
	if (busy.value || !scope.active) return;
	pendingClear.value = {
		revision: session.authRevision,
		lifetime: scope.lifetime,
	};
	clearDialogVisible.value = true;
}

function closeClearDialog() {
	if (busy.value) return;
	clearDialogVisible.value = false;
	pendingClear.value = null;
}

async function executeClear() {
	const task = pendingClear.value;
	if (!task || busy.value) return;
	if (!scope.active || task.lifetime !== scope.lifetime || task.revision !== session.authRevision) {
		clearDialogVisible.value = false;
		pendingClear.value = null;
		return;
	}
	busy.value = true;
	try {
		await travelApi.clearHistory();
		if (
			!scope.active ||
			task.lifetime !== scope.lifetime ||
			task.revision !== session.authRevision
		)
			return;
		clearDialogVisible.value = false;
		pendingClear.value = null;
		session.history = [];
		session.invalidateRemote();
		page.value = 1;
		await load();
		uni.showToast({ title: '已清空浏览记录', icon: 'none' });
	} catch (e) {
		if (
			scope.active &&
			task.lifetime === scope.lifetime &&
			task.revision === session.authRevision &&
			!isRequestCancelled(e)
		) {
			session.handleRemoteError(e);
			error.value = e instanceof Error ? e.message : '清空失败';
			clearDialogVisible.value = false;
			pendingClear.value = null;
		}
	} finally {
		if (
			scope.active &&
			task.lifetime === scope.lifetime &&
			task.revision === session.authRevision
		)
			busy.value = false;
	}
}

watch(
	() => session.authRevision,
	() => {
		page.value = 1;
		clearDialogVisible.value = false;
		pendingClear.value = null;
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
	<SavedVillages v-if="DATA_SOURCE === 'mock' || !session.user" collection="history" />
	<view v-else class="history-page">
		<SubPageNav title="最近浏览" />

		<view class="history-body" :class="{ 'is-empty': !loading && !error && !items.length }">
			<FeedbackState
				v-if="loading && !items.length || (error && !items.length)"
				:loading="loading && !items.length"
				:error="error && !items.length ? error : ''"
				error-title="加载失败"
				error-text="网络波动或服务繁忙，请稍后重试"
				:show-action="true"
				action-text="重新加载"
				@action="load()"
			/>

			<view v-else-if="!loading && !error && !items.length" class="history-empty" role="status">
				<text class="history-empty__title">还没有浏览记录</text>
				<text class="history-empty__desc">逛逛山野名录，你查看过的乡村会留在这里</text>
				<button class="history-empty__cta" @click="explore()">
					<text>去发现乡村</text>
					<LucideIcon name="arrow-right" :size="30" color="#FFFFFF" :stroke-width="1.75" />
				</button>
			</view>

			<template v-else>
				<view v-if="items.length" class="history-toolbar">
					<text class="history-toolbar__meta">共 {{ total || items.length }} 条浏览记录</text>
					<button
						class="history-toolbar__clear"
						:disabled="busy"
						aria-label="清空最近浏览"
						@click="clear"
					>
						<LucideIcon name="trash-2" :size="26" color="#5C6B62" />
						<text>清空</text>
					</button>
				</view>

				<view class="history-stack">
					<template v-for="entry in items" :key="entry.villageId">
						<HistoryVillageCard
							v-if="entry.available"
							:village="entry.village"
							:viewed-at="entry.viewedAt"
							:saved="isSaved(entry.village.id)"
							:favorite-busy="isFavoriteBusy(entry.village.id)"
							@open="openVillage(entry.village.id)"
							@favorite="toggleFavorite(entry.village.id)"
						/>
						<view v-else class="history-snapshot-card">
							<text class="history-snapshot-name">{{ entry.village.name }}</text>
							<text class="history-snapshot-note">该乡村暂已下线</text>
						</view>
					</template>
				</view>

				<view v-if="items.length < total" class="history-more-wrap">
					<button class="history-more-btn" :disabled="loading || busy" @click="loadMore">
						<text>{{ loading ? '加载中…' : '加载更早浏览' }}</text>
						<LucideIcon name="chevron-down" :size="26" color="#1E4D36" />
					</button>
				</view>
			</template>
		</view>

		<view
			v-if="clearDialogRendered"
			class="eco-dialog-mask"
			:class="{ 'is-open': clearDialogOpen }"
			@click="closeClearDialog"
		>
			<view
				class="eco-dialog-card"
				:class="{ 'is-open': clearDialogOpen }"
				role="alertdialog"
				aria-label="清空最近浏览？"
				@click.stop
			>
				<view class="eco-dialog-badge" aria-hidden="true">
					<LucideIcon name="trash-2" :size="42" color="#D94848" />
				</view>
				<text class="eco-dialog-title">清空最近浏览？</text>
				<text class="eco-dialog-content">清空后不会影响你的收藏、推荐历史和行程。</text>
				<view class="eco-dialog-actions">
					<button
						class="eco-dialog-btn eco-dialog-btn--cancel"
						:disabled="busy"
						@click="closeClearDialog"
					>
						取消
					</button>
					<button
						class="eco-dialog-btn eco-dialog-btn--confirm"
						:disabled="busy"
						@click="executeClear"
					>
						{{ busy ? '处理中…' : '清空' }}
					</button>
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.history-page {
	box-sizing: border-box;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f7f8f5;
	color: #1a241e;
	display: flex;
	flex-direction: column;
}

.history-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.history-toolbar__meta {
	min-width: 0;
	flex: 1;
	font-size: 24rpx;
	line-height: 1.4;
	color: #5c6b62;
}

.history-toolbar__clear {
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

.history-toolbar__clear::after {
	border: 0;
}

.history-toolbar__clear:active {
	background: #edf3ef;
	border-color: #d6e2da;
	color: #1e4d36;
}

.history-body {
	box-sizing: border-box;
	width: 100%;
	flex: 1;
	padding: 24rpx 40rpx calc(48rpx + env(safe-area-inset-bottom));
}

.history-body.is-empty {
	display: flex;
	flex-direction: column;
	justify-content: center;
	align-items: center;
}

.history-empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	padding: 40rpx 24rpx 140rpx;
}

.history-empty__title {
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.4;
	color: #1a241e;
}

.history-empty__desc {
	margin-top: 12rpx;
	font-size: 24rpx;
	line-height: 1.55;
	color: #5c6b62;
}

.history-empty__cta {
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

.history-empty__cta::after {
	border: 0;
}

.history-stack {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.history-snapshot-card {
	padding: 28rpx 30rpx;
	border-radius: 32rpx;
	border: 1rpx solid #eaece6;
	background: #ffffff;
}

.history-snapshot-name {
	display: block;
	font-size: 30rpx;
	font-weight: 600;
	color: #1a241e;
}

.history-snapshot-note {
	display: block;
	margin-top: 8rpx;
	font-size: 24rpx;
	color: #7d8a82;
}

.history-more-wrap {
	margin-top: 32rpx;
	display: flex;
	justify-content: center;
}

.history-more-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	margin: 0;
	padding: 14rpx 36rpx;
	border-radius: 999rpx;
	border: 1rpx solid #dde2da;
	background: #ffffff;
	color: #1e4d36;
	font-size: 25rpx;
	font-weight: 600;
	line-height: 1.3;
}

.history-more-btn::after {
	border: 0;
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
