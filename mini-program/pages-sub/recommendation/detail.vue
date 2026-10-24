<script setup lang="ts">
import { ref, watch } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import RecommendationExplanation from '../../components/RecommendationExplanation.vue';
import { travelApi } from '../../api/travel';
import { useSessionStore } from '../../stores/session';
import { DATA_SOURCE } from '../../api/runtime';
import { openUser } from '../../utils/navigation';
import { tagNames } from '../../config/tourism';
import type { RecommendationRun } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
const session = useSessionStore(),
	record = ref<RecommendationRun | null>(null),
	loading = ref(true),
	error = ref('');
let id = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		record.value = null;
		loading.value = false;
	},
);
async function load() {
	record.value = null;
	if (!scope.active) {
		loading.value = false;
		return;
	}
	const ticket = scope.begin();
	error.value = '';
	loading.value = true;
	const revision = session.authRevision;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		if (DATA_SOURCE === 'api' && !session.user) throw new Error('请连接账号查看推荐记录');
		const r = await travelApi.run(id);
		if (ticket.current() && revision === session.authRevision) record.value = r;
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
watch(() => session.authRevision, load, { flush: 'sync' });
onLoad((q) => {
	id = Number(q?.id);
});
onShow(load);
</script>
<template>
	<view class="page"
		><DemoNotice /><FeedbackState
			:loading="loading"
			:error="error"
			:action-text="DATA_SOURCE === 'api' && !session.user ? '连接账号' : '重新加载'"
			@action="DATA_SOURCE === 'api' && !session.user ? openUser() : load()" /><template
			v-if="record && !loading && !error"
			><text class="page-title">那一刻的推荐</text
			><text class="page-subtitle"
				>{{ record.createdAt.replace('T', ' ').slice(0, 19) }} ·
				{{ record.meta.ruleVersion }}</text
			><view class="panel"
				><text class="section-title">生成时的偏好</text
				><text class="page-subtitle"
					>{{ tagNames(record.input.preferences.tagIds).join('、') || '未选兴趣' }} ·
					{{
						record.input.preferences.weightMode === 'custom' ? '自定义权重' : '默认权重'
					}}</text
				><text class="muted"
					>人均预算 {{ record.input.preferences.budgetMin ?? '不限' }} ～
					{{ record.input.preferences.budgetMax ?? '不限' }}，{{
						record.input.preferences.budgetMode === 'strict' ? '严格筛选' : '柔性匹配'
					}}；距离上限 {{ record.input.preferences.distanceLimitKm ?? '不限' }} km。</text
				><text class="page-subtitle"
					>此页展示保存快照，历史乡村名称和分数可能与当前资料不同。</text
				></view
			><text v-if="!record.items.length" class="muted">本次推荐没有符合条件的乡村。</text
			><view v-for="item in record.items" :key="item.villageId" class="panel"
				><text class="section-title"
					>{{
						record.villages?.find((v) => v.id === item.villageId)?.name ||
						`乡村 #${item.villageId}`
					}}
				</text>
				<RecommendationExplanation
					:village="record.villages?.find((v) => v.id === item.villageId)"
					:recommendation="item"
					:preferences="record.input.preferences" /></view></template
	></view>
</template>
