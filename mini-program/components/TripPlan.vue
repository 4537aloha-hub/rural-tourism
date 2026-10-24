<script setup lang="ts">
import type { TripPlan } from '../types/travel';
defineProps<{ plan: TripPlan; snapshot?: boolean }>();
</script>
<template>
	<view
		><view class="panel"
			><text class="section-title">{{
				snapshot ? '保存时的行程快照' : '你的乡野参考行程'
			}}</text
			><text class="summary"
				>{{ plan.input.days }} 天 · {{ plan.input.peopleCount }} 人 · 参考费用 ¥{{
					plan.estimatedCost.toFixed(2)
				}}</text
			><text class="muted block"
				>预算 ¥{{ plan.input.totalBudget.toFixed(2) }}，剩余 ¥{{
					plan.remainingBudget.toFixed(2)
				}}。</text
			><text class="muted block">{{ plan.notice }}</text
			><text class="muted block"
				>规则：{{ plan.ruleVersion }} · 按综合推荐前100个候选安排</text
			><text v-if="snapshot" class="muted block"
				>这是保存时的资料；后续价格、开放和评价变化不会改写此记录。</text
			></view
		><view v-for="day in plan.days" :key="day.day" class="panel"
			><text class="eyebrow">DAY {{ day.day }} · {{ day.date }}</text
			><text class="section-title block">{{ day.village.name }}</text
			><text class="muted block"
				>{{ day.village.address }} · {{ day.village.environment.level || '数据不足' }} ·
				推荐 {{ day.recommendationScore.toFixed(1) }} 分</text
			><text class="summary"
				>当日参考 ¥{{ day.estimatedCost.toFixed(2) }} /
				{{ plan.input.peopleCount }} 人</text
			><view v-for="item in day.schedule" :key="item.time" class="schedule"
				><text class="time">{{ item.time }}</text
				><view
					><text>{{ item.title }}</text
					><text class="muted block">{{ item.description }}</text></view
				></view
			></view
		></view
	>
</template>
<style scoped lang="scss">
.block {
	display: block;
	margin-top: 14rpx;
}
.summary {
	display: block;
	margin-top: 22rpx;
	color: #456543;
}
.schedule {
	display: flex;
	gap: 22rpx;
	border-top: 1rpx solid #e5e9dc;
	padding: 24rpx 0;
}
.schedule:first-of-type {
	margin-top: 24rpx;
}
.time {
	color: #6b835a;
	flex-shrink: 0;
}
.schedule > view {
	min-width: 0;
}
</style>
