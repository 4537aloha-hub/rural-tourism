<script setup lang="ts">
import { ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageCard from '../../components/VillageCard.vue';
import SavedVillages from '../../components/SavedVillages.vue';
import { travelApi } from '../../api/travel';
import { DATA_SOURCE } from '../../api/runtime';
import { useSessionStore } from '../../stores/session';
import { openUser } from '../../utils/navigation';
import type { HistoryEntry } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
const session = useSessionStore(),
	items = ref<HistoryEntry[]>([]),
	loading = ref(true),
	busy = ref(false),
	error = ref(''),
	page = ref(1),
	total = ref(0);
let generation = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		generation++;
		items.value = [];
		total.value = 0;
		loading.value = false;
		busy.value = false;
	},
);
async function load() {
	if (DATA_SOURCE === 'mock') return;
	items.value = [];
	total.value = 0;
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
		if (!session.user) throw new Error('请连接账号查看浏览记录');
		const result = await travelApi.history(page.value);
		if (!ticket.current() || run !== generation || revision !== session.authRevision) return;
		items.value = result.items;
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
function clear() {
	if (busy.value || !scope.active) return;
	busy.value = true;
	const revision = session.authRevision;
	const lifetime = scope.lifetime;
	uni.showModal({
		title: '清空当前账号浏览记录？',
		content: '不会影响收藏、推荐历史和行程。',
		success: async (r) => {
			if (!scope.active || lifetime !== scope.lifetime || revision !== session.authRevision)
				return;
			if (!r.confirm) {
				busy.value = false;
				return;
			}
			busy.value = true;
			try {
				await travelApi.clearHistory();
				if (
					!scope.active ||
					lifetime !== scope.lifetime ||
					revision !== session.authRevision
				)
					return;
				session.history = [];
				session.invalidateRemote();
				page.value = 1;
				await load();
			} catch (e) {
				if (
					scope.active &&
					lifetime === scope.lifetime &&
					revision === session.authRevision &&
					!isRequestCancelled(e)
				) {
					session.handleRemoteError(e);
					error.value = e instanceof Error ? e.message : '清空失败';
				}
			} finally {
				if (
					scope.active &&
					lifetime === scope.lifetime &&
					revision === session.authRevision
				)
					busy.value = false;
			}
		},
		fail: () => {
			if (scope.active && lifetime === scope.lifetime && revision === session.authRevision)
				busy.value = false;
		},
	});
}
watch(
	() => session.authRevision,
	() => {
		page.value = 1;
		void load();
	},
	{ flush: 'sync' },
);
onShow(load);
</script>
<template>
	<SavedVillages v-if="DATA_SOURCE === 'mock'" collection="history" /><view v-else class="page"
		><DemoNotice /><text class="eyebrow">YOUR RECENT COUNTRYSIDE</text
		><text class="page-title">那些刚刚遇见的风景。</text
		><text class="page-subtitle">属于当前账号的浏览记录，保留最近一次查看时的资料快照。</text
		><FeedbackState
			:loading="loading"
			:error="error"
			:empty="!loading && !error && !items.length"
			empty-title="暂无浏览记录"
			empty-text="查看一个乡村详情后，再回来看看。"
			:action-text="!session.user ? '连接账号' : '重新加载'"
			@action="!session.user ? openUser() : load()"
		/><template v-if="!loading && !error"
			><view class="row-between"
				><text class="muted">共 {{ total }} 个乡村</text
				><button v-if="total" class="chip" :disabled="busy" @click="clear">
					清空浏览记录
				</button></view
			><view v-for="entry in items" :key="entry.villageId"
				><text class="muted date"
					>最近查看 {{ entry.viewedAt.replace('T', ' ').slice(0, 19) }}（UTC）</text
				><VillageCard v-if="entry.available" :village="entry.village" /><view
					v-else
					class="panel"
					><text class="section-title">{{ entry.village.name }}</text
					><text class="page-subtitle">乡村已停用，仅保留浏览快照</text></view
				></view
			><view class="row-between pager"
				><button
					v-if="page > 1"
					class="chip"
					:disabled="busy || loading"
					@click="
						page--;
						load();
					"
				>
					上一页</button
				><button
					v-if="page * 20 < total"
					class="chip"
					:disabled="busy || loading"
					@click="
						page++;
						load();
					"
				>
					下一页
				</button></view
			></template
		></view
	>
</template>
<style scoped lang="scss">
.date {
	display: block;
	margin-top: 26rpx;
}
.pager {
	margin-top: 28rpx;
}
</style>
