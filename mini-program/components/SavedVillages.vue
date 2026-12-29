<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import FeedbackState from './FeedbackState.vue';
import HistoryVillageCard from './HistoryVillageCard.vue';
import ListMore from './ListMore.vue';
import LucideIcon from './LucideIcon.vue';
import SubPageNav from './SubPageNav.vue';
import VillageListCard from './VillageListCard.vue';
import { createPagedList } from '../utils/pagedList';
import { ApiError } from '../utils/request';
import { isRequestCancelled } from '../utils/requestContext';
import { usePageScope } from '../utils/pageScope';
import { tourismApi } from '../api/tourism';
import { useSessionStore } from '../stores/session';
import { explore, openVillage } from '../utils/navigation';
import { DATA_SOURCE } from '../api/runtime';
import type { Village } from '../types/tourism';

const props = defineProps<{ collection: 'favorites' | 'history' }>();
const session = useSessionStore();
const loading = ref(true),
	error = ref(''),
	clearDialogVisible = ref(false),
	clearDialogRendered = ref(false),
	clearDialogOpen = ref(false);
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
let ids: number[] = [];
let loadRun = 0;

const pager = createPagedList<{ id: number; village: Village | null }>(async (page, size) => {
	const selected = ids.slice((page - 1) * size, page * size);
	const items: { id: number; village: Village | null }[] = [];
	// 只读取当前收藏/浏览批次，最多4个详情并发；不再扫描所有乡村。
	for (let offset = 0; offset < selected.length; offset += 4) {
		items.push(
			...(await Promise.all(
				selected.slice(offset, offset + 4).map(async (id) => {
					try {
						return { id, village: await tourismApi.village(id) };
					} catch (cause) {
						if (cause instanceof ApiError && cause.status === 401)
							session.handleRemoteError?.(cause);
						if (cause instanceof ApiError && cause.status === 404)
							return { id, village: null };
						throw cause;
					}
				}),
			)),
		);
	}
	return { items, total: ids.length };
});

const state = pager.state;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		loadRun++;
		pager.pause();
		loading.value = false;
	},
);

watch(
	() => session.authRevision,
	() => {
		loadRun++;
		pager.invalidate();
		pager.pause();
		error.value = '';
		loading.value = false;
		if (scope.active) void load();
	},
	{ flush: 'sync' },
);

const viewedAtMap = computed(
	() => new Map((session.history ?? []).map((entry) => [entry.villageId, entry.viewedAt])),
);

const saved = computed(() => {
	const selectedIds =
		props.collection === 'favorites'
			? [...(session.favoriteIds ?? [])].reverse()
			: (session.history ?? []).map((entry) => entry.villageId);
	return selectedIds.flatMap((id) => {
		const village = state.items.find((item) => item.id === id)?.village;
		return village ? [village] : [];
	});
});

const isEmpty = computed(
	() =>
		!loading.value &&
		!error.value &&
		!state.loading &&
		!state.error &&
		saved.value.length === 0,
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

function clearLocalHistory() {
	if (!saved.value.length && !(session.history ?? []).length) return;
	clearDialogVisible.value = true;
}

function executeClearLocalHistory() {
	clearDialogVisible.value = false;
	if (typeof session.clearLocalHistory === 'function') {
		session.clearLocalHistory();
	} else {
		session.history = [];
	}
	ids = [];
	pager.invalidate();
	state.items = [];
	state.total = 0;
	uni.showToast({ title: '已清空浏览记录', icon: 'none' });
}

async function load() {
	if (!scope.active) return;
	pager.resume();
	const run = ++loadRun;
	const revision = session.authRevision;
	pager.invalidate();
	loading.value = true;
	error.value = '';
	try {
		await session.ensureReady();
		if (DATA_SOURCE === 'api' && session.user) {
			await session.refreshRemote(false);
			if (session.remoteError) throw new Error(session.remoteError);
		}
		if (run !== loadRun || revision !== session.authRevision || !scope.active) return;
		ids = [
			...new Set(
				props.collection === 'favorites'
					? [...(session.favoriteIds ?? [])].reverse()
					: (session.history ?? []).map((entry) => entry.villageId),
			),
		];
		await pager.reset();
	} catch (cause) {
		if (
			run === loadRun &&
			revision === session.authRevision &&
			scope.active &&
			!isRequestCancelled(cause)
		) {
			state.loading = false;
			error.value = cause instanceof Error ? cause.message : '加载失败';
		}
	} finally {
		if (run === loadRun && revision === session.authRevision && scope.active)
			loading.value = false;
	}
}

onShow(load);
</script>

<template>
	<view class="saved-page">
		<SubPageNav :title="collection === 'favorites' ? '我的收藏' : '最近浏览'" />

		<view class="saved-body" :class="{ 'is-empty': isEmpty }">
			<!-- 加载中或加载失败 -->
			<FeedbackState
				v-if="loading || (state.loading && !state.items.length) || error || (!state.items.length && state.error)"
				:loading="loading || (state.loading && !state.items.length)"
				:error="error || (!state.items.length ? state.error : '')"
				error-title="加载失败"
				error-text="网络波动或服务繁忙，请稍后重试"
				:show-action="true"
				action-text="重新加载"
				@action="error ? load() : pager.retry()"
			/>

			<!-- 空状态：极简纯文字版（无任何占位图标或插画方块） -->
			<view v-else-if="isEmpty" class="saved-empty" role="status">
				<text class="saved-empty__title">{{
					collection === 'favorites' ? '还没有收藏的乡村' : '还没有浏览记录'
				}}</text>
				<text class="saved-empty__desc">{{
					collection === 'favorites'
						? '遇到心仪的乡村，点亮红心即可收藏在这里'
						: '逛逛山野名录，你查看过的乡村会留在这里'
				}}</text>
				<button class="saved-empty__cta" @click="explore()">
					<text>去发现乡村</text>
					<LucideIcon name="arrow-right" :size="30" color="#FFFFFF" :stroke-width="1.75" />
				</button>
			</view>

			<!-- 有数据态 -->
			<template v-else>
				<view v-if="collection === 'favorites'" class="saved-stack saved-stack--favorites">
					<VillageListCard
						v-for="village in saved"
						:key="village.id"
						:village="village"
						:saved="isSaved(village.id)"
						:favorite-busy="isFavoriteBusy(village.id)"
						saved-heart-color="#D94B4B"
						compact
						@open="openVillage(village.id)"
						@favorite="toggleFavorite(village.id)"
					/>
				</view>

				<template v-else>
					<view v-if="saved.length" class="saved-toolbar">
						<text class="saved-toolbar__meta"
							>共 {{ state.total || saved.length }} 条浏览记录</text
						>
						<button
							class="saved-toolbar__clear"
							aria-label="清空最近浏览"
							@click="clearLocalHistory"
						>
							<LucideIcon name="trash-2" :size="26" color="#5C6B62" />
							<text>清空</text>
						</button>
					</view>

					<view class="saved-stack saved-stack--history">
						<HistoryVillageCard
							v-for="village in saved"
							:key="village.id"
							:village="village"
							:viewed-at="viewedAtMap.get(village.id)"
							:saved="isSaved(village.id)"
							:favorite-busy="isFavoriteBusy(village.id)"
							@open="openVillage(village.id)"
							@favorite="toggleFavorite(village.id)"
						/>
					</view>
				</template>

				<!-- 仅在存在更多页或加载异常时提供分页组件，去掉底部重复结果计数 -->
				<ListMore
					v-if="state.hasMore || state.error || state.loading"
					:loading="state.loading"
					:error="state.error"
					:has-more="state.hasMore"
					:count="state.items.length"
					:total="state.total"
					@more="pager.next"
					@retry="pager.retry"
				/>
			</template>
		</view>

		<view
			v-if="collection === 'history' && clearDialogRendered"
			class="eco-dialog-mask"
			:class="{ 'is-open': clearDialogOpen }"
			@click="clearDialogVisible = false"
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
				<text class="eco-dialog-content">清空后不会影响你的收藏和行程。</text>
				<view class="eco-dialog-actions">
					<button
						class="eco-dialog-btn eco-dialog-btn--cancel"
						@click="clearDialogVisible = false"
					>
						取消
					</button>
					<button
						class="eco-dialog-btn eco-dialog-btn--confirm"
						@click="executeClearLocalHistory"
					>
						清空
					</button>
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.saved-page {
	box-sizing: border-box;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f7f8f5;
	color: #1a241e;
	display: flex;
	flex-direction: column;
}

.saved-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 20rpx;
}

.saved-toolbar__meta {
	min-width: 0;
	flex: 1;
	font-size: 24rpx;
	line-height: 1.4;
	color: #5c6b62;
}

.saved-toolbar__clear {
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

.saved-toolbar__clear::after {
	border: 0;
}

.saved-toolbar__clear:active {
	background: #edf3ef;
	border-color: #d6e2da;
	color: #1e4d36;
}

.saved-body {
	box-sizing: border-box;
	width: 100%;
	flex: 1;
	padding: 24rpx 40rpx 48rpx;
	padding-bottom: calc(48rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(48rpx + env(safe-area-inset-bottom));
}

.saved-body.is-empty {
	display: flex;
	flex-direction: column;
	justify-content: center;
	align-items: center;
}

/* 极简纯文字空状态：无占位图标、无插画方块 */
.saved-empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	padding: 40rpx 24rpx 140rpx;
}

.saved-empty__title {
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.4;
	color: #1a241e;
}

.saved-empty__desc {
	margin-top: 12rpx;
	font-size: 24rpx;
	font-weight: 400;
	line-height: 1.55;
	color: #5c6b62;
}

.saved-empty__cta {
	margin: 40rpx 0 0;
	height: 84rpx;
	padding: 0 44rpx;
	border: 0;
	border-radius: 999rpx;
	background: #1e4d36;
	color: #ffffff;
	font-size: 28rpx;
	font-weight: 600;
	line-height: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	box-shadow: 0 8rpx 22rpx rgba(30, 77, 54, 0.2);
	transition: background-color 140ms ease, transform 140ms ease;
}

.saved-empty__cta::after {
	border: 0;
}

.saved-empty__cta:active {
	background: #173d2a;
	transform: scale(0.97);
}

.saved-stack {
	display: flex;
	flex-direction: column;
	gap: 24rpx;
}

.saved-stack--favorites {
	margin-top: 8rpx;
	gap: 24rpx;
}

.saved-stack--history {
	gap: 24rpx;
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

.eco-dialog-btn:active {
	transform: scale(0.975);
}

.eco-dialog-btn--cancel {
	background: #f7f8f5;
	color: #5c6b62;
}

.eco-dialog-btn--cancel:active {
	background: #eaece6;
}

.eco-dialog-btn--confirm {
	background: #d94848;
	color: #ffffff;
}

.eco-dialog-btn--confirm:active {
	background: #c03b3b;
}

.eco-dialog-btn::after {
	border: 0;
}
</style>
