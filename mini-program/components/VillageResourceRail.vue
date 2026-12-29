<script setup lang="ts">
import { computed } from 'vue';
import type { VillageResourcePreview } from '../utils/villageDetailPresentation';
import RuiListItem from './design-system/RuiListItem.vue';
import RuiTag from './design-system/RuiTag.vue';

const props = defineProps<{ items: VillageResourcePreview[]; villageIsDemo?: boolean }>();
const categorySummary = computed(() => {
	const labels = [...new Set(props.items.map((item) => item.kind))].map((kind) =>
		kind === 'scenic-spots' ? '景点' : kind === 'homestays' ? '住宿' : '美食',
	);
	return labels.length > 2 ? `${labels.join(' · ')}等` : labels.join(' · ');
});
const containsDemo = computed(() => props.items.some((item) => item.isDemo));
const emit = defineEmits<{
	open: [item: VillageResourcePreview];
	viewAll: [];
}>();
</script>

<template>
	<view v-if="items.length" class="resource-section">
		<RuiListItem
			title="旅游资源"
			:description="categorySummary"
			icon="resource"
			:clickable="true"
			:show-arrow="true"
			:divider="false"
			@click="emit('viewAll')"
		>
			<template #trailing>
				<RuiTag v-if="containsDemo && !villageIsDemo" tone="warning">演示</RuiTag>
			</template>
		</RuiListItem>
	</view>
</template>

<style scoped lang="scss">
@use 'sass:map';
@use '../styles/design-system.tokens' as ds;

.resource-section {
	width: 100%;
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
	padding: 4rpx 24rpx;
	border: 1rpx solid ds.$rui-hairline;
	border-radius: 28rpx;
	background: ds.rui-color(surface);
	box-shadow: map.get(ds.$rui-shadows, card);
}
.resource-section :deep(.rui-list-item) {
	padding-left: 0;
	padding-right: 0;
}
</style>
