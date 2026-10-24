<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import TripPlan from '../../components/TripPlan.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import { withBusyAction } from '../../utils/pageFeedback';
import { travelApi } from '../../api/travel';
import { DATA_SOURCE } from '../../api/runtime';
import { useSessionStore } from '../../stores/session';
import { openTrip, openUser, openPreferences } from '../../utils/navigation';
import type { TripPreview, TripRecord, TripInput } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
const session = useSessionStore(),
	startDate = ref(new Date().toISOString().slice(0, 10)),
	days = ref(2),
	people = ref(2),
	budget = ref('1200'),
	preview = ref<TripPreview | null>(null),
	trips = ref<TripRecord[]>([]),
	page = ref(1),
	total = ref(0),
	error = ref(''),
	listError = ref(''),
	busy = ref(false),
	loading = ref(false),
	notice = ref('');
let generation = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		generation++;
		preview.value = null;
		trips.value = [];
		total.value = 0;
		busy.value = false;
		loading.value = false;
	},
);
const input = computed<TripInput>(() => ({
	startDate: startDate.value,
	days: Number(days.value),
	peopleCount: Number(people.value),
	totalBudget: Number(budget.value),
	preferences: JSON.parse(JSON.stringify(session.preferences)),
}));
watch(
	() => JSON.stringify(input.value),
	() => {
		generation++;
		preview.value = null;
		notice.value = '';
	},
);
watch(
	() => session.authRevision,
	() => {
		generation++;
		trips.value = [];
		page.value = 1;
		busy.value = false;
		total.value = 0;
		preview.value = null;
		error.value = '';
		listError.value = '';
		notice.value = '';
		void load();
	},
	{ flush: 'sync' },
);
async function load() {
	trips.value = [];
	total.value = 0;
	if (!scope.active) {
		loading.value = false;
		return;
	}
	const ticket = scope.begin();
	listError.value = '';
	const revision = session.authRevision;
	loading.value = true;
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		if (DATA_SOURCE === 'api' && !session.user) return;
		const r = await travelApi.trips(page.value);
		if (!ticket.current() || revision !== session.authRevision) return;
		trips.value = r.items;
		total.value = r.total;
	} catch (e) {
		if (ticket.current() && revision === session.authRevision && !isRequestCancelled(e)) {
			session.handleRemoteError(e);
			if (ticket.current()) listError.value = e instanceof Error ? e.message : '行程加载失败';
		}
	} finally {
		if (ticket.current()) loading.value = false;
		ticket.finish();
	}
}
async function generate(save = false) {
	if (!scope.active) return;
	const ownerRevision = session.authRevision;
	const ownerLifetime = scope.lifetime;
	return withBusyAction(
		busy,
		async () => {
			const revision = session.authRevision,
				run = ++generation,
				value = input.value;
			error.value = '';
			notice.value = '';
			try {
				if (save && DATA_SOURCE === 'api' && !session.user) {
					openUser();
					return;
				}
				if (save) {
					const record = await travelApi.saveTrip(value);
					if (!scope.active || revision !== session.authRevision || run !== generation)
						return;
					notice.value =
						DATA_SOURCE === 'api' ? '行程已保存到当前账号' : '行程已保存在本机演示记录';
					page.value = 1;
					await load();
					if (
						scope.active &&
						ownerLifetime === scope.lifetime &&
						revision === session.authRevision &&
						run === generation
					)
						openTrip(record.id);
				} else {
					preview.value = null;
					const result = await travelApi.preview(value);
					if (scope.active && revision === session.authRevision && run === generation)
						preview.value = result;
				}
			} catch (e) {
				if (
					scope.active &&
					revision === session.authRevision &&
					run === generation &&
					!isRequestCancelled(e)
				) {
					session.handleRemoteError(e);
					error.value = e instanceof Error ? e.message : '行程操作失败';
				}
			}
		},
		() =>
			scope.active &&
			ownerLifetime === scope.lifetime &&
			ownerRevision === session.authRevision,
	);
}
function retryLoad() {
	if (!loading.value) return load();
}
onShow(load);
</script>
<template>
	<view class="page"
		><DemoNotice /><text class="eyebrow">SLOW DAYS IN THE COUNTRYSIDE</text
		><text class="page-title">把乡野，写进行程。</text
		><text class="page-subtitle"
			>按当前旅行偏好安排每天一个不同乡村，预算为全体同行人的参考费用。</text
		><view class="panel"
			><view class="row-between"
				><text class="section-title">出发前的小计划</text
				><text class="section-link" @click="openPreferences">调整偏好 →</text></view
			><text class="form-heading">开始日期</text
			><picker
				:disabled="busy"
				mode="date"
				:value="startDate"
				:start="new Date().toISOString().slice(0, 10)"
				@change="startDate = $event.detail.value"
				><view class="search">{{ startDate }} ›</view></picker
			><view class="row-between"
				><view
					><text class="form-heading">天数（1～7）</text
					><picker
						:disabled="busy"
						:range="[1, 2, 3, 4, 5, 6, 7]"
						:value="days - 1"
						@change="days = Number($event.detail.value) + 1"
						><view class="search">{{ days }} 天 ›</view></picker
					></view
				><view
					><text class="form-heading">人数（1～20）</text
					><picker
						:disabled="busy"
						:range="Array.from({ length: 20 }, (_, i) => i + 1)"
						:value="people - 1"
						@change="people = Number($event.detail.value) + 1"
						><view class="search">{{ people }} 人 ›</view></picker
					></view
				></view
			><text class="form-heading">全程总预算（元）</text
			><view class="search"
				><input
					v-model="budget"
					:disabled="busy"
					type="digit"
					placeholder="全体同行人的总预算" /></view
			><text class="muted"
				>费用按乡村人均参考费用×人数估算，额外活动、交通和价格波动需另行核实。</text
			><FeedbackState
				compact
				:loading="busy"
				:error="error"
				loading-title="正在处理行程"
				:show-action="false"
			/>
			<button class="button" :disabled="busy" :loading="busy" @click="generate()">
				{{ busy ? '正在处理…' : '生成参考行程' }}
			</button></view
		><template v-if="preview"
			><FeedbackState
				v-if="!preview.plan"
				compact
				empty
				empty-title="暂无可安排的行程"
				:empty-text="preview.reasons.join('；') || '试试调整日期、预算或旅行偏好。'"
				:show-action="false"
			/>
			<template v-else
				><TripPlan :plan="preview.plan" /><button
					class="button save"
					:disabled="busy"
					:loading="busy"
					@click="generate(true)"
				>
					{{
						DATA_SOURCE === 'api' && !session.user ? '连接账号后保存' : '保存参考行程'
					}}</button
				><text class="muted">保存时会重新计算，以保存结果为准。</text></template
			></template
		><text v-if="notice" class="muted">{{ notice }}</text
		><view class="section-heading"><text class="section-title">我的已保存行程</text></view
		><text class="muted">{{
			DATA_SOURCE === 'api' ? '属于当前账号，可跨设备查看' : '仅存本机的演示记录，最多20条'
		}}</text
		><FeedbackState
			compact
			:loading="loading"
			:error="listError"
			:empty="!trips.length && (DATA_SOURCE === 'mock' || !!session.user)"
			loading-title="正在加载已保存行程"
			empty-title="还没有保存行程"
			empty-text="先生成参考行程，确认后再保存。"
			:show-action="!!listError"
			@action="retryLoad"
		/>
		<button
			v-if="DATA_SOURCE === 'api' && !session.user"
			class="button secondary"
			@click="openUser"
		>
			连接账号查看行程
		</button>
		<view v-for="trip in trips" :key="trip.id" class="panel" @click="openTrip(trip.id)"
			><text class="section-title"
				>{{ trip.plan.input.startDate }} · {{ trip.plan.days.length }} 天 →</text
			><text class="page-subtitle">{{
				trip.plan.days.map((d) => d.village.name).join(' → ')
			}}</text
			><text class="muted"
				>{{ trip.plan.input.peopleCount }} 人 · ¥{{ trip.plan.estimatedCost.toFixed(2) }} ·
				{{ trip.createdAt.slice(0, 10) }}</text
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
.save {
	margin: 26rpx 0 16rpx;
}
.pager {
	margin-top: 26rpx;
}
.form-heading {
	margin-top: 24rpx;
}
.panel > .button {
	margin-top: 26rpx;
}
</style>
