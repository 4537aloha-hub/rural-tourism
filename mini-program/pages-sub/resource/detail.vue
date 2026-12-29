<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import DataProvenance from '../components/DataProvenance.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import ContentImage from '../../components/ContentImage.vue';
import { imageLabel } from '../../utils/provenance';
import { villageLocationText } from '../../utils/villageData';
import { travelApi } from '../../api/travel';
import { tourismApi } from '../../api/tourism';
import { openVillage } from '../../utils/navigation';
import type { Resource, Village } from '../../types/tourism';
const resource = ref<Resource | null>(null),
	village = ref<Village | null>(null),
	loading = ref(true),
	error = ref('');
let kind = '',
	id = 0,
	index = 0,
	resourceId = 0;
const priceDisplay = computed(() => {
	if (!resource.value || !village.value) return '暂无价格信息';
	if (
		resource.value.provenance?.kind === 'demo' ||
		village.value.provenance?.kind === 'demo' ||
		village.value.sourceType === 'demo'
	)
		return '演示数据';
	return resource.value.price > 0 ? `¥${resource.value.price}` : '免费开放';
});
const openingDisplay = computed(() => {
	if (!village.value?.openingHours?.trim()) return '';
	return `开放时间：${village.value.openingHours.trim()}`;
});
async function load() {
	loading.value = true;
	error.value = '';
	try {
		const value = await travelApi.resource(kind, id, index, resourceId);
		resource.value = value.resource;
		village.value = await tourismApi.village(value.villageId);
	} catch (e) {
		error.value = e instanceof Error ? e.message : '加载失败';
	} finally {
		loading.value = false;
	}
}
onLoad((q) => {
	kind = String(q?.kind ?? '');
	id = Number(q?.villageId);
	index = Number(q?.index);
	resourceId = Number(q?.resourceId);
	void load();
});
</script>
<template>
	<view class="page"
		><DemoNotice /><FeedbackState :loading="loading" :error="error" @action="load" /><template
			v-if="!loading && !error && resource && village"
			><text class="eyebrow">资源详情</text
			><text class="page-title">{{ resource.name }}</text
			><text class="page-subtitle"
				>{{ village.name }} ·
				{{
					kind === 'homestays' ? '乡间住宿' : kind === 'foods' ? '乡土风味' : '景点与风景'
				}}</text
			><ContentImage
				:src="village.cover"
				class="cover"
				:label="`${village.name}乡村封面`"
				:lazy="false"
			/><view class="panel"
				><text class="section-title">{{ priceDisplay }}</text
				><text v-if="resource.unit" class="muted block">{{ resource.unit }}</text
				><text class="copy">{{ resource.description }}</text
				><text v-if="villageLocationText(village)" class="muted block">地址：{{ villageLocationText(village) }}</text
				><text class="muted block">{{ openingDisplay }}</text
				></view
			><DataProvenance :value="resource.provenance" /><button
				class="button secondary"
				@click="openVillage(village.id)"
			>
				查看所属乡村 →
			</button></template
		></view
	>
</template>
<style scoped lang="scss">
.cover {
	width: 100%;
	height: 350rpx;
	border-radius: 20rpx;
	margin-top: 28rpx;
}
.block {
	display: block;
	margin-top: 16rpx;
}
.copy {
	display: block;
	line-height: 1.9;
	margin: 28rpx 0;
	white-space: pre-wrap;
}
.button {
	margin-top: 24rpx;
}
</style>
