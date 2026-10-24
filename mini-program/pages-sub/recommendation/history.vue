<script setup lang="ts">
import { ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import { travelApi } from '../../api/travel';
import { DATA_SOURCE } from '../../api/runtime';
import { useSessionStore } from '../../stores/session';
import { openUser, openRecommendationRun } from '../../utils/navigation';
import type { RecommendationRun } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
const session = useSessionStore(),
	items = ref<RecommendationRun[]>([]),
	page = ref(1),
	total = ref(0),
	loading = ref(true),
	error = ref('');
const scope = usePageScope(
	() => session.authRevision,
	() => {
		items.value = [];
		total.value = 0;
		loading.value = false;
	},
);
async function load() {
	items.value = [];
	total.value = 0;
	if (!scope.active) {
		loading.value = false;
		return;
	}
	const ticket = scope.begin();
	loading.value = true;
	error.value = '';
	const revision = session.authRevision;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		if (DATA_SOURCE === 'api' && !session.user) throw new Error('请连接账号查看推荐历史');
		const result = await travelApi.runs(page.value);
		if (!ticket.current() || revision !== session.authRevision) return;
		items.value = result.items;
		total.value = result.total;
	} catch (e) {
		if (ticket.current() && revision === session.authRevision && !isRequestCancelled(e)) {
			session.handleRemoteError(e);
			if (ticket.current()) error.value = e instanceof Error ? e.message : '加载失败';
		}
	} finally {
		if (ticket.current()) loading.value = false;
		ticket.finish();
	}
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
	<view class="page"
		><DemoNotice /><text class="eyebrow">YOUR TRAVEL RECOMMENDATIONS</text
		><text class="page-title">每一次选择，都有记录。</text
		><text class="page-subtitle"
			>{{
				DATA_SOURCE === 'api'
					? '按账号保留生成时的偏好、分数与规则快照'
					: '最多20次本机演示快照'
			}}，查看历史不会重新推荐。</text
		><FeedbackState
			:loading="loading"
			:error="error"
			:empty="!loading && !error && !items.length"
			empty-title="暂无推荐历史"
			empty-text="先到推荐页生成一份推荐。"
			:action-text="DATA_SOURCE === 'api' && !session.user ? '连接账号' : '重新加载'"
			@action="DATA_SOURCE === 'api' && !session.user ? openUser() : load()"
		/><view
			v-for="run in items"
			:key="run.id"
			class="panel"
			@click="openRecommendationRun(run.id)"
			><text class="section-title"
				>{{ run.createdAt.slice(0, 10) }} · {{ run.items.length }} 个结果 →</text
			><text class="page-subtitle">{{ run.meta.ruleVersion }}</text
			><text class="muted"
				>{{ run.input.preferences.weightMode === 'custom' ? '自定义关注' : '均衡推荐' }} ·
				#{{ run.id }}</text
			></view
		><view class="row-between pager"
			><button
				v-if="page > 1"
				class="chip"
				:disabled="loading"
				@click="
					page--;
					load();
				"
			>
				上一页</button
			><button
				v-if="page * 10 < total"
				class="chip"
				:disabled="loading"
				@click="
					page++;
					load();
				"
			>
				下一页
			</button></view
		></view
	>
</template>
<style scoped lang="scss">
.pager {
	margin-top: 28rpx;
}
</style>
