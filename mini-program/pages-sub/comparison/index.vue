<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { useComparisonStore } from '../../stores/comparison';
import { useSessionStore } from '../../stores/session';
import { comparisonColumn, comparisonDate } from '../../utils/comparison';
import { SCORE_LABELS, tagNames } from '../../config/tourism';
import { openVillage, explore } from '../../utils/navigation';
import ComparisonTray from '../../components/ComparisonTray.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import ContentImage from '../../components/ContentImage.vue';
import DataProvenance from '../../components/DataProvenance.vue';
import RecommendationExplanation from '../../components/RecommendationExplanation.vue';
import { imageLabel } from '../../utils/provenance';
import type { ScoreKey } from '../../types/tourism';
import { displayScore, recordDateText, ruleText } from '../../utils/scoreDisplay';
import { withBusyAction } from '../../utils/pageFeedback';
import { usePageScope } from '../../utils/pageScope';

const comparison = useComparisonStore(),
	session = useSessionStore();
const scope = usePageScope(
	() => session.authRevision,
	() => {
		comparison.requestId++;
		comparison.loading = false;
		preferencesLoading.value = false;
	},
);
const failedImages = ref<Record<number, boolean>>({}),
	showSources = ref<Record<number, boolean>>({});
const preferencesLoading = ref(false);
const columns = computed(() =>
	comparison.result
		? comparison.entries.flatMap((selection) => {
				const item = comparison.result!.items.find((entry) => entry.id === selection.id);
				return item
					? [
							{
								...comparisonColumn(item, comparison.result!.preferences),
								name: item.village?.name || selection.name,
							},
						]
					: [];
			})
		: [],
);
const ecoLabels = computed(() => columns.value[0]?.ecoRows ?? []);
const versionsDiffer = computed(
	() =>
		new Set(
			columns.value
				.filter((column) => column.ecology.score !== null)
				.map((column) => column.village?.environment.ruleVersion)
				.filter(Boolean),
		).size > 1,
);
const weightText = computed(() =>
	comparison.result
		? Object.entries(comparison.result.effectiveWeights)
				.map(
					([key, weight]) =>
						`${SCORE_LABELS[key as ScoreKey]} ${(weight * 100).toFixed(1)}%`,
				)
				.join(' · ')
		: '',
);
const textScore = (value: number | null) =>
	value === null ? '数据不足' : `${displayScore(value)} / 100`;
async function load() {
	if (!scope.active) return;
	failedImages.value = {};
	showSources.value = {};
	await comparison.load();
}
async function useCurrentPreferences() {
	if (comparison.loading || !scope.active) return;
	const revision = session.authRevision,
		lifetime = scope.lifetime;
	const current = () =>
		scope.active && lifetime === scope.lifetime && revision === session.authRevision;
	return withBusyAction(
		preferencesLoading,
		async () => {
			try {
				await session.ensureReady();
				if (!current()) return;
				comparison.usePreferences(session.preferences);
			} catch (error) {
				if (!current()) return;
				uni.showToast({
					title: error instanceof Error ? error.message : '偏好暂时无法读取',
					icon: 'none',
				});
			}
		},
		current,
	);
}
function retryLoad() {
	if (!comparison.loading && !preferencesLoading.value) return load();
}
watch(() => comparison.revision, load);
onShow(load);
</script>
<template>
	<view class="page comparison-page">
		<text class="page-title">把心仪的乡村，放在一起看。</text>
		<text class="page-subtitle"
			>保留选择顺序，不计算优劣排名。所有推荐分使用同一份偏好和权重。</text
		>
		<ComparisonTray />
		<view v-if="comparison.canCompare" class="comparison-actions"
			><button
				class="chip"
				:disabled="comparison.loading || preferencesLoading"
				@click="retryLoad"
			>
				刷新当前资料</button
			><button
				class="chip"
				:disabled="comparison.loading || preferencesLoading"
				:loading="preferencesLoading"
				@click="useCurrentPreferences"
			>
				统一使用当前保存偏好
			</button></view
		>
		<FeedbackState
			skeleton="comparison"
			loading-title="正在加载乡村对比"
			:loading="comparison.loading"
			:error="comparison.error"
			:empty="!comparison.loading && !comparison.error && !comparison.canCompare"
			empty-title="至少选择2个不同乡村"
			empty-text="可从推荐卡片或乡村详情加入，最多对比3个。"
			:action-text="comparison.error ? '重新加载' : '去选择乡村'"
			@action="comparison.error ? retryLoad() : explore()"
		/>
		<template v-if="comparison.result && !comparison.loading && !comparison.error">
			<view class="panel context-panel"
				><text class="section-title">本次共同对比条件</text
				><text
					>兴趣：{{
						tagNames(comparison.result.preferences.tagIds).join('、') ||
						'未设置（采用原规则中性匹配）'
					}}</text
				><text
					>人均预算：{{ comparison.result.preferences.budgetMin ?? '不限下限' }} ～
					{{ comparison.result.preferences.budgetMax ?? '不限上限' }} 元 ·
					{{
						comparison.result.preferences.budgetMode === 'strict'
							? '严格筛选'
							: '柔性匹配'
					}}</text
				><text>{{ weightText }}</text
				><text
					>推荐规则：{{ comparison.result.ruleVersion }} · 本次资料读取
					{{ comparisonDate(comparison.result.generatedAt) }} UTC</text
				><text
					>本页读取当前资料，不覆盖历史推荐。生态评价日期单独展示，不代表实时监测。</text
				></view
			>
			<text v-if="versionsDiffer" class="notice"
				>乡村生态评分规则版本不同，不能据此直接判断环境优劣。</text
			>
			<text class="comparison-note"
				>左右滑动查看全部乡村；演示资料单独标记，不能当作真实乡村实测依据。</text
			>
			<scroll-view scroll-x class="comparison-scroll">
				<view
					class="comparison-table"
					:style="{ width: `${164 + columns.length * 370}rpx` }"
				>
					<view class="comparison-row heading-row"
						><view class="axis-cell">对比维度</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><text class="village-title">{{ column.name }}</text
							><text>#{{ column.id }} · {{ column.source }}</text
							><button class="chip" @click="comparison.remove(column.id)">移除</button
							><text
								v-if="column.village"
								class="section-link"
								@click="openVillage(column.id)"
								>查看乡村详情 →</text
							><text v-else>{{ column.notice }}</text></view
						></view
					>
					<view class="comparison-row"
						><view class="axis-cell">地区与封面</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><ContentImage
								v-if="column.village?.cover && !failedImages[column.id]"
								class="compare-cover"
								:src="column.village.cover"
								:label="`${column.name}封面`"
								@error="failedImages[column.id] = true"
							/><view v-else class="compare-cover image-placeholder">{{
								failedImages[column.id] ? '图片加载失败' : '暂无乡村图片'
							}}</view
							><text v-if="column.village?.cover && !failedImages[column.id]">{{
								imageLabel(column.village.provenance, column.village.sourceType)
							}}</text
							><text>{{ column.village?.address || '暂无地区资料' }}</text></view
						></view
					>
					<view class="comparison-row"
						><view class="axis-cell">特色与资源</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><text>{{ column.tags }}</text
							><text v-for="resource in column.resources" :key="resource">{{
								resource
							}}</text></view
						></view
					>
					<view class="comparison-row"
						><view class="axis-cell">人均费用</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><text>{{ column.cost }}</text
							><text>人均参考，非门票报价；未知不视为免费。</text></view
						></view
					>
					<view class="comparison-row"
						><view class="axis-cell">推荐匹配与理由</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><RecommendationExplanation
								:village="column.village"
								:recommendation="column.recommendation"
								:preferences="comparison.result.preferences"
							/><text v-if="!column.recommendation">{{ column.notice }}</text></view
						></view
					>
					<view class="comparison-row"
						><view class="axis-cell">旅游资源总分</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><text>{{ textScore(column.resourceScore) }}</text
							><text>{{
								column.village?.resourceEvaluation?.sourceType === 'demo' ||
								column.village?.sourceType === 'demo'
									? '演示资源评价'
									: '资源参考评价，不等于推荐总分'
							}}</text></view
						></view
					>
					<view class="comparison-row"
						><view class="axis-cell">生态综合分</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><text>{{ textScore(column.ecology.score) }}</text
							><text>{{ column.ecology.note }}</text></view
						></view
					>
					<view v-for="metric in ecoLabels" :key="metric.key" class="comparison-row"
						><view class="axis-cell">{{ metric.label }}</view
						><view v-for="column in columns" :key="column.id" class="value-cell">{{
							displayScore(
								column.ecoRows.find((row) => row.key === metric.key)?.score ?? null,
							)
						}}</view></view
					>
					<view class="comparison-row"
						><view class="axis-cell">直线距离</view
						><view v-for="column in columns" :key="column.id" class="value-cell">{{
							column.explanation.distance
						}}</view></view
					>
					<view class="comparison-row"
						><view class="axis-cell">来源与审核</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><text>{{ column.source }}</text
							><text>{{ column.review }}</text
							><button
								v-if="column.village"
								class="chip"
								@click="showSources[column.id] = !showSources[column.id]"
							>
								{{ showSources[column.id] ? '收起来源' : '展开来源详情' }}</button
							><DataProvenance
								v-if="column.village && showSources[column.id]"
								:value="column.village.provenance"
								:source-type="column.village.sourceType" /></view
					></view>
					<view class="comparison-row"
						><view class="axis-cell">数据时间与版本</view
						><view v-for="column in columns" :key="column.id" class="value-cell"
							><text
								>村情更新：{{ comparisonDate(column.updatedAt)
								}}{{ column.updatedAt ? ' UTC' : '' }}</text
							><text
								>生态评价：{{
									recordDateText(column.village?.environment.recordDate)
								}}</text
							><text
								>生态更新：{{
									comparisonDate(column.village?.environment.updatedAt)
								}}</text
							><text
								>生态规则：{{
									ruleText(column.village?.environment.ruleVersion)
								}}</text
							><text>资料采集/审核日期见来源详情，不与本次读取时间混用。</text></view
						></view
					>
				</view>
			</scroll-view>
		</template>
	</view>
</template>
<style scoped lang="scss">
.comparison-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin: 20rpx 0;
}
.comparison-actions .chip {
	margin: 0;
}
.context-panel text {
	display: block;
	line-height: 1.8;
	font-size: 23rpx;
	overflow-wrap: anywhere;
}
.comparison-note,
.notice {
	display: block;
	font-size: 23rpx;
	line-height: 1.8;
	color: #66795e;
	margin: 18rpx 0;
}
.comparison-scroll {
	width: 100%;
	margin-top: 16rpx;
}
.comparison-table {
	border-top: 1rpx solid #dfe6d8;
	border-left: 1rpx solid #dfe6d8;
}
.comparison-row {
	display: flex;
	align-items: stretch;
}
.axis-cell,
.value-cell {
	box-sizing: border-box;
	flex-shrink: 0;
	padding: 20rpx 16rpx;
	border-bottom: 1rpx solid #dfe6d8;
	border-right: 1rpx solid #dfe6d8;
	font-size: 23rpx;
	line-height: 1.8;
	overflow-wrap: anywhere;
	white-space: normal;
}
.axis-cell {
	width: 164rpx;
	background: #edf1e5;
	font-weight: 600;
}
.value-cell {
	width: 370rpx;
	background: #fffefa;
	min-width: 0;
}
.value-cell > text {
	display: block;
	margin-bottom: 10rpx;
}
.village-title {
	font-size: 30rpx;
	font-weight: 600;
}
.compare-cover {
	display: block;
	width: 100%;
	height: 190rpx;
	border-radius: 10rpx;
	margin-bottom: 12rpx;
}
.image-placeholder {
	display: flex;
	justify-content: center;
	align-items: center;
	background: #e4eadb;
	color: #687c5f;
}
.value-cell .chip {
	margin: 12rpx 0;
	white-space: normal;
}
</style>
