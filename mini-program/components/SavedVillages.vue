<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from './DemoNotice.vue';
import FeedbackState from './FeedbackState.vue';
import VillageCard from './VillageCard.vue';
import ListMore from './ListMore.vue';
import { createPagedList } from '../utils/pagedList';
import { ApiError } from '../utils/request';
import { isRequestCancelled } from '../utils/requestContext';
import { usePageScope } from '../utils/pageScope';
import { tourismApi } from '../api/tourism';
import { useSessionStore } from '../stores/session';
import { explore } from '../utils/navigation';
import { DATA_SOURCE } from '../api/runtime';
import { openUser } from '../utils/navigation';
import type { Village } from '../types/tourism';
const props = defineProps<{ collection: 'favorites' | 'history' }>();
const session = useSessionStore();
const loading = ref(true),
	error = ref('');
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
const saved = computed(() => {
	const selectedIds =
		props.collection === 'favorites'
			? [...session.favoriteIds].reverse()
			: session.history.map((entry) => entry.villageId);
	return selectedIds.flatMap((id) => {
		const village = state.items.find((item) => item.id === id)?.village;
		return village ? [village] : [];
	});
});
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
		if (DATA_SOURCE === 'api') {
			if (!session.user) throw new Error('请先在“我的”连接演示账号');
			await session.refreshRemote(false);
			if (session.remoteError) throw new Error(session.remoteError);
		}
		if (run !== loadRun || revision !== session.authRevision || !scope.active) return;
		ids = [
			...new Set(
				props.collection === 'favorites'
					? [...session.favoriteIds].reverse()
					: session.history.map((entry) => entry.villageId),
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
	<view class="page"
		><DemoNotice /><text class="eyebrow">MY COUNTRYSIDE COLLECTION</text
		><text class="page-title">{{
			collection === 'favorites' ? '把喜欢的风景，留下。' : '那些刚刚遇见的风景。'
		}}</text
		><text class="page-subtitle">{{
			collection === 'favorites'
				? '收藏的乡村都在这里，随时再次出发。'
				: '保留最近浏览的 20 个乡村，仅存在本机。'
		}}</text
		><text v-if="!loading && !error" class="saved-count"
			>已加载 {{ saved.length }} 个{{
				collection === 'favorites' ? '收藏' : '浏览记录'
			}}；已失效的乡村会跳过。</text
		><FeedbackState
			:loading="loading || (state.loading && !state.items.length)"
			:error="error || (!state.items.length ? state.error : '')"
			:empty="!loading && !error && !state.loading && !state.error && !saved.length"
			:empty-title="collection === 'favorites' ? '还没有收藏的乡村' : '还没有浏览记录'"
			empty-text="去推荐页发现乡村，再回来看看。"
			:action-text="
				DATA_SOURCE === 'api' && !session.user
					? '连接演示账号'
					: error || state.error
						? '重新加载'
						: '去发现乡村'
			"
			@action="
				DATA_SOURCE === 'api' && !session.user
					? openUser()
					: error
						? load()
						: state.error
							? pager.retry()
							: explore()
			" /><template v-if="!loading && !error"
			><VillageCard v-for="village in saved" :key="village.id" :village="village" />
			<ListMore
				v-if="state.items.length"
				:loading="state.loading"
				:error="state.error"
				:has-more="state.hasMore"
				:count="state.items.length"
				:total="state.total"
				@more="pager.next"
				@retry="pager.retry" /></template
	></view>
</template>
<style scoped lang="scss">
.saved-count {
	display: block;
	margin: 28rpx 0;
	color: #8f9a7e;
	font-size: 24rpx;
}
</style>
