<script setup lang="ts">
import { ref, watch } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
const { onLoad, onReachBottom, onUnload } = lifecycle;
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageCard from '../../components/VillageCard.vue';
import ListMore from '../../components/ListMore.vue';
import { tourismApi } from '../../api/tourism';
import { TAGS } from '../../config/tourism';
import { createPagedList } from '../../utils/pagedList';
import { PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import type { Village } from '../../types/tourism';
const keyword = ref(''),
	tagId = ref<number | null>(null);
const pager = createPagedList<Village>((page, size, query) =>
	tourismApi.villagesPage(page, size, query),
);
const state = pager.state;
function load() {
	return pager.reset({ keyword: keyword.value.trim(), tagId: tagId.value ?? undefined });
}
let ready = false;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
function search() {
	clearTimeout(searchTimer);
	if (ready) void load();
}
watch(
	[keyword, tagId],
	() => {
		if (!ready) return;
		clearTimeout(searchTimer);
		pager.invalidate();
		searchTimer = setTimeout(() => void load(), 300);
	},
	{ flush: 'sync' },
);
function clear() {
	keyword.value = '';
	tagId.value = null;
}
onLoad((query) => {
	keyword.value = String(query?.keyword || '').slice(0, 100);
	ready = true;
	void load();
});
onReachBottom(() => pager.next());
lifecycle.onHide?.(() => {
	clearTimeout(searchTimer);
	pager.pause();
});
lifecycle.onShow?.(() => {
	pager.resume();
	if (
		ready &&
		!state.loading &&
		(!state.initialized || Date.now() - state.receivedAt >= PAGE_SNAPSHOT_TTL_MS)
	)
		void load();
});
onUnload(() => {
	ready = false;
	clearTimeout(searchTimer);
	pager.pause();
});
</script>
<template>
	<view class="page"
		><DemoNotice /><text class="eyebrow">EVERY VILLAGE, A NEW STORY</text
		><text class="page-title">走进更多乡野。</text
		><text class="page-subtitle">全部乡村均可浏览，包括暂缺生态数据的乡村。</text
		><view class="search"
			><text class="search-symbol">⌕</text
			><input
				v-model="keyword"
				placeholder="搜索乡村或旅游特色"
				maxlength="100"
				confirm-type="search"
				@confirm="search"
			/><button v-if="keyword" class="search-action" @click="keyword = ''">清除</button></view
		><scroll-view scroll-x class="tag-scroll"
			><view class="tag-options"
				><button class="chip" :class="{ selected: tagId === null }" @click="tagId = null">
					全部</button
				><button
					v-for="tag in TAGS"
					:key="tag.id"
					class="chip"
					:class="{ selected: tagId === tag.id }"
					@click="tagId = tag.id"
				>
					{{ tag.name }}
				</button></view
			></scroll-view
		><view class="row-between"
			><text class="list-count">找到 {{ state.total }} 个乡村 · 来源见详情</text
			><button class="inline-action" :disabled="state.loading" @click="load">
				刷新
			</button></view
		><FeedbackState
			:loading="state.loading && !state.items.length"
			:error="!state.items.length ? state.error : ''"
			:empty="!state.loading && !state.error && !state.items.length"
			empty-title="没有找到这个乡村"
			empty-text="试试其他关键词，或查看全部乡村。"
			:action-text="state.error ? '重试当前页' : '清除搜索与分类'"
			@action="state.error ? pager.retry() : clear()" /><template v-if="state.items.length"
			><VillageCard v-for="village in state.items" :key="village.id" :village="village" />
			<ListMore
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
.tag-scroll {
	white-space: nowrap;
	margin-bottom: 26rpx;
}
.tag-options {
	display: inline-flex;
	gap: 14rpx;
}
.list-count {
	display: block;
	color: #879676;
	font-size: 24rpx;
	margin: 25rpx 0;
}
</style>
