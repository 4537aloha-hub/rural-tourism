<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import DataProvenance from '../components/DataProvenance.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import { travelApi } from '../../api/travel';
import { openVillage } from '../../utils/navigation';
import type { Activity } from '../../types/travel';
const activity = ref<Activity | null>(null),
	loading = ref(true),
	error = ref('');
const priceDisplay = computed(() =>
	activity.value?.sourceType === 'demo' || activity.value?.provenance?.kind === 'demo'
		? '演示数据'
		: '以现场为准',
);
const dateDisplay = computed(() =>
	activity.value?.sourceType === 'demo' || activity.value?.provenance?.kind === 'demo'
		? '演示活动时间'
		: '具体时间以现场安排为准',
);
let id = 0;
async function load() {
	loading.value = true;
	error.value = '';
	try {
		activity.value = await travelApi.activity(id);
	} catch (e) {
		error.value = e instanceof Error ? e.message : '加载失败';
	} finally {
		loading.value = false;
	}
}
onLoad((q) => {
	id = Number(q?.id);
	void load();
});
</script>
<template>
	<view class="page"
		><DemoNotice /><FeedbackState :loading="loading" :error="error" @action="load" /><template
			v-if="activity && !loading && !error"
			><text class="eyebrow">COUNTRYSIDE ACTIVITIES</text
			><text class="page-title">{{ activity.title }}</text
			><text class="page-subtitle">{{
				activity.sourceType === 'demo' ? '虚构演示活动' : '人工维护活动资料'
			}}</text
			><view class="panel"
				><text class="section-title">{{ priceDisplay }}</text
				><text class="copy">{{ dateDisplay }}</text
				><text class="copy">{{ activity.description }}</text></view
			><DataProvenance
				:value="activity.provenance"
				:source-type="activity.sourceType"
			/><button class="button secondary" @click="openVillage(activity.villageId)">
				查看所属乡村 →
			</button></template
		></view
	>
</template>
<style scoped lang="scss">
.copy {
	display: block;
	margin: 24rpx 0;
	white-space: pre-wrap;
	line-height: 1.9;
}
.button {
	margin-top: 28rpx;
}
</style>
