<script setup lang="ts">
import { ref, watch } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import TripPlan from '../components/TripPlan.vue';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import { travelApi } from '../../api/travel';
import { useSessionStore } from '../../stores/session';
import { AUTH_MODE, DATA_SOURCE } from '../../api/runtime';
import { openUser } from '../../utils/navigation';
import type { TripRecord } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
const session = useSessionStore(),
	record = ref<TripRecord | null>(null),
	error = ref(''),
	loading = ref(true),
	busy = ref(false);
const deleteError = ref('');
let id = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		record.value = null;
		loading.value = false;
		busy.value = false;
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
	deleteError.value = '';
	loading.value = true;
	const revision = session.authRevision;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		if (DATA_SOURCE === 'api' && !session.user)
			throw new Error(
				AUTH_MODE === 'wechat'
					? '请登录后查看行程'
					: '当前未提供可用登录方式，无法查看行程',
			);
		const r = await travelApi.trip(id);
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
function remove() {
	if (busy.value || !scope.active) return;
	const revision = session.authRevision;
	const lifetime = scope.lifetime;
	busy.value = true;
	deleteError.value = '';
	uni.showModal({
		title: '删除此行程？',
		content: '将从当前账号或本机行程列表移除。',
		success: async (r) => {
			if (!scope.active || lifetime !== scope.lifetime || revision !== session.authRevision)
				return;
			if (!r.confirm) {
				busy.value = false;
				return;
			}
			try {
				await travelApi.deleteTrip(id);
				if (
					!scope.active ||
					lifetime !== scope.lifetime ||
					revision !== session.authRevision
				)
					return;
				record.value = null;
				uni.navigateBack({
					fail: () => uni.showToast({ title: '已删除，请返回行程列表', icon: 'none' }),
				});
			} catch (e) {
				if (
					scope.active &&
					lifetime === scope.lifetime &&
					revision === session.authRevision &&
					!isRequestCancelled(e)
				) {
					session.handleRemoteError(e);
					deleteError.value = e instanceof Error ? e.message : '删除失败';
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
			if (!scope.active || lifetime !== scope.lifetime || revision !== session.authRevision)
				return;
			busy.value = false;
			deleteError.value = '确认窗口暂时无法打开，请重试';
		},
	});
}
function retryLoad() {
	if (!loading.value && !busy.value) return load();
}
watch(
	() => session.authRevision,
	() => {
		busy.value = false;
		void load();
	},
	{ flush: 'sync' },
);
onLoad((q) => {
	id = Number(q?.id);
});
onShow(load);
</script>
<template>
	<view class="page"
		><DemoNotice /><FeedbackState
			skeleton="detail"
			loading-title="正在加载行程快照"
			:loading="loading"
			:error="error"
			:show-action="DATA_SOURCE !== 'api' || !!session.user || AUTH_MODE === 'wechat'"
			:action-text="DATA_SOURCE === 'api' && !session.user ? '微信登录' : '重新加载'"
			@action="DATA_SOURCE === 'api' && !session.user && AUTH_MODE === 'wechat' ? openUser() : retryLoad()"
		/><template v-if="record && !loading && !error"
			><TripPlan :plan="record.plan" snapshot />
			<FeedbackState compact :error="deleteError" :show-action="false" />
			<button
				class="button secondary remove"
				:disabled="busy"
				:loading="busy"
				@click="remove"
			>
				{{ busy ? '正在处理…' : '删除此行程' }}
			</button></template
		></view
	>
</template>
<style scoped lang="scss">
.page {
	box-sizing: border-box;
	min-height: 100vh;
	padding-top: 12px;
	background: #f6f7f9;
}
.remove {
	margin-top: 28rpx;
}
</style>
