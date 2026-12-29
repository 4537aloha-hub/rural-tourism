<script setup lang="ts">
import type { Provenance } from '../../types/provenance';
defineProps<{ value?: Provenance | null; sourceType?: string }>();
</script>
<template>
	<view v-if="value?.sources?.length || value?.kind === 'demo' || sourceType === 'demo'" class="source-note">
		<text v-if="!value">{{ sourceType === 'demo' ? '演示资料' : '' }}</text>
		<template v-else>
			<text v-if="value.kind === 'demo'">演示资料</text>
			<text v-for="(source, index) in value.sources" :key="index" selectable
				>出处：{{ source.publisher }} · {{ source.title }}（收录 {{ source.collectedOn }}）
				{{ source.url || source.materialRef }}</text
			>
			<text v-if="value.imageCredit">图片来源：{{ value.imageCredit }}</text>
			<text v-if="value.imageLicense">授权说明：{{ value.imageLicense }}</text>
		</template>
	</view>
</template>
<style scoped lang="scss">
@use '../../styles/tokens' as t;
.source-note {
	padding: t.$space-1 0;
	color: t.$color-text-secondary;
	font-size: t.$font-caption;
	line-height: t.$line-body;
}
.source-note text {
	display: block;
	overflow-wrap: anywhere;
}
</style>
