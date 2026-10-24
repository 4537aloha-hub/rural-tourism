<script setup lang="ts">
import { ref, watch } from 'vue';
import { travelApi } from '../api/travel';
import { DATA_SOURCE } from '../api/runtime';
import { useSessionStore } from '../stores/session';
import { openActivity, openUser } from '../utils/navigation';
import type { Activity, Review } from '../types/travel';
import { usePageScope } from '../utils/pageScope';
import { isRequestCancelled } from '../utils/requestContext';
const props = defineProps<{ villageId: number }>(),
	session = useSessionStore();
const activities = ref<Activity[]>([]),
	reviews = ref<Review[]>([]),
	mine = ref<Review | null>(null),
	rating = ref(5),
	content = ref(''),
	error = ref(''),
	notice = ref(''),
	busy = ref(false),
	loading = ref(false),
	page = ref(1),
	total = ref(0);
const status = {
	pending: '等待审核',
	approved: '已公开',
	rejected: '未通过审核，可修改后重提',
	withdrawn: '已撤回',
};
let revision = 0;
let writeRun = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		revision++;
		writeRun++;
		mine.value = null;
		content.value = '';
		activities.value = [];
		reviews.value = [];
		loading.value = false;
		busy.value = false;
	},
);
async function load() {
	const run = ++revision,
		authRevision = session.authRevision;
	activities.value = [];
	reviews.value = [];
	mine.value = null;
	content.value = '';
	if (!scope.active) {
		loading.value = false;
		return;
	}
	loading.value = true;
	error.value = '';
	try {
		await session.ensureReady();
		if (!scope.active || run !== revision || authRevision !== session.authRevision) return;
		const [a, r, m] = await Promise.all([
			travelApi.activities(props.villageId),
			travelApi.reviews(props.villageId, page.value),
			DATA_SOURCE === 'mock' || session.user
				? travelApi.ownReview(props.villageId)
				: Promise.resolve(null),
		]);
		if (!scope.active || run !== revision || authRevision !== session.authRevision) return;
		activities.value = a.items;
		reviews.value = r.items;
		total.value = r.total;
		mine.value = m;
		if (m) {
			rating.value = m.rating;
			content.value = m.content;
		}
	} catch (e) {
		if (scope.active && run === revision && authRevision === session.authRevision)
			session.handleRemoteError?.(e);
		if (
			scope.active &&
			run === revision &&
			authRevision === session.authRevision &&
			!isRequestCancelled(e)
		)
			error.value = e instanceof Error ? e.message : '社区资料加载失败';
	} finally {
		if (scope.active && run === revision && authRevision === session.authRevision)
			loading.value = false;
	}
}
async function submit(withdraw = false) {
	if (!scope.active || busy.value) return;
	const run = ++writeRun;
	if (DATA_SOURCE === 'api' && !session.user) {
		openUser();
		return;
	}
	const authRevision = session.authRevision;
	busy.value = true;
	error.value = '';
	notice.value = '';
	try {
		if (withdraw) await travelApi.withdraw(props.villageId);
		else await travelApi.review(props.villageId, Number(rating.value), content.value);
		if (!scope.active || run !== writeRun || authRevision !== session.authRevision) return;
		notice.value = withdraw
			? '评价已撤回'
			: DATA_SOURCE === 'mock'
				? '仅存本机演示，不会进入后台审核'
				: '评价已提交，审核后公开';
		await load();
	} catch (e) {
		if (
			scope.active &&
			run === writeRun &&
			authRevision === session.authRevision &&
			!isRequestCancelled(e)
		) {
			session.handleRemoteError(e);
			error.value = e instanceof Error ? e.message : '评价保存失败';
		}
	} finally {
		if (scope.active && run === writeRun && authRevision === session.authRevision)
			busy.value = false;
	}
}
watch(
	() => [props.villageId, session.authRevision],
	() => {
		page.value = 1;
		notice.value = '';
		void load();
	},
	{ immediate: true, flush: 'sync' },
);
</script>
<template>
	<view class="panel"
		><text class="section-title">乡野活动</text
		><text class="muted block">日期和费用仅供参考，活动详情不提供报名。</text
		><text v-if="loading" class="muted">正在加载…</text
		><view v-for="a in activities" :key="a.id" class="entry" @click="openActivity(a.id)"
			><text>{{ a.title }} →</text
			><text class="muted block"
				>{{ a.startDate }} 至 {{ a.endDate }} · ¥{{ a.price }} / {{ a.unit }}</text
			></view
		><text v-if="!loading && !activities.length" class="muted">暂无活动</text></view
	>
	<view class="panel"
		><text class="section-title">游客评价</text
		><text class="muted block">审核后公开，不自动修改旅游资源评分。请仅评价亲身体验。</text
		><view v-for="r in reviews" :key="r.id" class="entry"
			><text>{{ r.nickname }} · {{ r.rating }} / 5</text
			><text class="block review-content">{{ r.content }}</text
			><text class="muted">{{ r.updatedAt.slice(0, 10) }}</text></view
		><text v-if="!loading && !reviews.length" class="muted">暂无公开评价</text
		><view class="row-between"
			><button
				v-if="page > 1"
				class="chip"
				@click="
					page--;
					load();
				"
			>
				上一页</button
			><button
				v-if="page * 10 < total"
				class="chip"
				@click="
					page++;
					load();
				"
			>
				下一页
			</button></view
		>
		<view class="separator" /><text class="form-heading">{{
			mine ? '修改我的评价' : '写下我的体验'
		}}</text
		><text v-if="mine" class="muted block">{{ status[mine.status] }}</text
		><text v-if="DATA_SOURCE === 'mock'" class="muted block"
			>本机演示评价不会提交服务器，也不会公开。</text
		><template v-if="DATA_SOURCE === 'mock' || session.user"
			><picker
				:range="['1 分', '2 分', '3 分', '4 分', '5 分']"
				:value="rating - 1"
				@change="rating = Number($event.detail.value) + 1"
				><view class="search">评分：{{ rating }} / 5 ›</view></picker
			><textarea
				v-model="content"
				class="review-input"
				maxlength="1000"
				placeholder="请填写5～1000字的真实体验"
			/><button class="button" :disabled="busy || loading" @click="submit()">
				{{ busy ? '正在保存…' : '提交评价，等待审核' }}</button
			><button
				v-if="mine && mine.status !== 'withdrawn'"
				class="button secondary"
				:disabled="busy"
				@click="submit(true)"
			>
				撤回我的评价
			</button></template
		><button v-else class="button secondary" @click="openUser">连接账号后评价</button
		><text v-if="notice" class="muted block">{{ notice }}</text
		><view v-if="error" class="form-error"
			>{{ error }}<button class="chip" @click="load">重新加载</button></view
		></view
	>
</template>
<style scoped lang="scss">
.block {
	display: block;
	margin-top: 12rpx;
}
.entry {
	padding: 24rpx 0;
	border-bottom: 1rpx solid #e5e9dc;
}
.review-content {
	white-space: pre-wrap;
	line-height: 1.8;
}
.review-input {
	width: 100%;
	height: 200rpx;
	padding: 20rpx;
	background: #f6f5ed;
	border-radius: 12rpx;
	margin-bottom: 24rpx;
}
.secondary {
	margin-top: 16rpx;
}
</style>
