<script setup lang="ts">
import type { Provenance } from '../types/provenance';
defineProps<{ value?: Provenance | null; sourceType?: string }>();
</script>
<template>
	<view class="source-note">
		<text v-if="!value"
			>{{ sourceType === 'demo' ? '演示资料' : '来源未独立记录' }} · 尚无独立核实记录</text
		>
		<template v-else>
			<text
				>{{ value.kind === 'demo' ? '演示资料' : '真实资料录入' }} ·
				{{
					value.verificationStatus === 'recorded'
						? '有核实记录（非审核结论）'
						: value.verificationStatus === 'needs-reverification'
							? '资料变化，需重新核实'
							: '待核实'
				}}</text
			>
			<text v-for="(source, index) in value.sources" :key="index" selectable
				>来源：{{ source.publisher }} · {{ source.title }}（采集 {{ source.collectedOn }}）
				{{ source.url || source.materialRef }}</text
			>
			<text v-if="value.verifiedOn">核实日期：{{ value.verifiedOn }}</text>
			<text v-if="value.verificationNote">核实说明：{{ value.verificationNote }}</text>
			<text
				>坐标系：{{
					value.coordinateSystem === 'unknown'
						? '待核实'
						: value.coordinateSystem.toUpperCase()
				}}</text
			>
			<text v-if="value.coordinateNote">坐标说明：{{ value.coordinateNote }}</text>
			<text
				>图片：{{
					{
						'ai-illustration': 'AI 示意',
						'field-photo': '实地照片（录入声明）',
						licensed: '授权素材（录入声明）',
						placeholder: '占位图',
						unknown: '类型待说明',
					}[value.imageType]
				}}</text
			>
			<text v-if="value.imageCredit">图片来源：{{ value.imageCredit }}</text>
			<text v-if="value.imageLicense">授权依据：{{ value.imageLicense }}</text>
			<text v-if="value.priceNote">价格说明：{{ value.priceNote }}</text>
		</template>
	</view>
</template>
<style scoped lang="scss">
.source-note {
	padding: 18rpx 0;
	color: #68725e;
	font-size: 22rpx;
	line-height: 1.8;
}
.source-note text {
	display: block;
	overflow-wrap: anywhere;
}
</style>
