<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { useComparisonStore } from '../../stores/comparison';
import { useSessionStore } from '../../stores/session';
import { comparisonColumn, copyComparisonPreferences } from '../../utils/comparison';
import { BUDGET_OPTIONS, TAGS, tagNames } from '../../config/tourism';
import { openVillage, openVillageList, explore } from '../../utils/navigation';
import { getCustomNavMetrics } from '../../utils/navigationInset';
import FeedbackState from '../../components/FeedbackState.vue';
import ContentImage from '../../components/ContentImage.vue';
import DetailLineIcon from '../../components/DetailLineIcon.vue';
import type { EnvironmentKey, Preferences } from '../../types/tourism';
import { displayScore } from '../../utils/scoreDisplay';
import { villageFallbackCover } from '../../utils/villageData';
import { usePageScope } from '../../utils/pageScope';

interface MetricCell {
	id: number;
	value: number | null;
	display: string;
	percent: number;
	isBest: boolean;
}

interface MetricRow {
	key: string;
	label: string;
	cells: MetricCell[];
}

const ECO_DISPLAY_KEYS: Array<{ key: EnvironmentKey; label: string }> = [
	{ key: 'air', label: '空气环境' },
	{ key: 'water', label: '水环境' },
	{ key: 'soil', label: '土壤环境' },
	{ key: 'garbage', label: '垃圾治理' },
];

const comparison = useComparisonStore();
const session = useSessionStore();

const scope = usePageScope(
	() => session.authRevision,
	() => {
		comparison.requestId++;
		comparison.loading = false;
	},
);

const failedImages = ref<Record<number, boolean>>({});
const showPrefModal = ref(false);
const draftTagIds = ref<number[]>([]);
const draftBudgetMin = ref<number | null>(null);
const draftBudgetMax = ref<number | null>(null);

const navStyle = (() => {
	const metrics = getCustomNavMetrics();
	return {
		paddingTop: `${metrics.statusBarHeight}px`,
		paddingRight: `${Math.max(12, metrics.capsuleRightGap + 12)}px`,
	};
})();

const activePreferences = computed<Preferences>(
	() => comparison.result?.preferences ?? comparison.preferences ?? session.preferences,
);

const preferencePillText = computed(() => {
	const prefs = activePreferences.value;
	const tags = tagNames(prefs.tagIds ?? []);
	if (tags.length) {
		return `偏好：${tags.slice(0, 2).join('、')}${tags.length > 2 ? '等' : ''}`;
	}
	if (typeof prefs.budgetMax === 'number' && typeof prefs.budgetMin === 'number') {
		return prefs.budgetMin === 0
			? `偏好：¥${prefs.budgetMax}内`
			: `偏好：¥${prefs.budgetMin}-${prefs.budgetMax}`;
	}
	if (typeof prefs.budgetMax === 'number') return `偏好：¥${prefs.budgetMax}内`;
	if (typeof prefs.budgetMin === 'number') return `偏好：¥${prefs.budgetMin}起`;
	return '偏好：综合';
});

function validNumber(value: unknown, min = 0, max = Infinity): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
		? value
		: null;
}

function formatPriceText(value: number | null): string {
	if (value === null) return '—';
	const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
	return `¥${formatted}/人`;
}

const columns = computed(() => {
	if (!comparison.result) return [];
	const list = comparison.entries.flatMap((selection) => {
		const item = comparison.result!.items.find((entry) => entry.id === selection.id);
		if (!item) return [];
		const col = comparisonColumn(item, comparison.result!.preferences);
		const priceValue = validNumber(item.village?.averageCost, 0);
		return [
			{
				...col,
				name: item.village?.name || selection.name,
				fallbackCover: villageFallbackCover(item.village),
				priceValue,
				priceText: formatPriceText(priceValue),
			},
		];
	});
	const validPrices = list
		.map((item) => item.priceValue)
		.filter((v): v is number => v !== null);
	const minPrice = validPrices.length >= 2 ? Math.min(...validPrices) : null;
	const maxPrice = validPrices.length >= 2 ? Math.max(...validPrices) : null;
	const hasPriceDiff = minPrice !== null && maxPrice !== null && minPrice !== maxPrice;
	return list.map((item) => ({
		...item,
		isBestPrice: hasPriceDiff && item.priceValue === minPrice,
	}));
});

const isThreeCols = computed(() => columns.value.length >= 3);

function buildScoreRow(
	key: string,
	label: string,
	rawValues: Array<{ id: number; value: number | null }>,
): MetricRow | null {
	const validValues = rawValues
		.map((entry) => entry.value)
		.filter((v): v is number => v !== null);
	if (!validValues.length) return null;

	const maxVal = Math.max(...validValues);
	const minVal = Math.min(...validValues);
	const hasSpread = validValues.length >= 2 && maxVal !== minVal;

	return {
		key,
		label,
		cells: rawValues.map((entry) => {
			if (entry.value === null) {
				return {
					id: entry.id,
					value: null,
					display: '—',
					percent: 0,
					isBest: false,
				};
			}
			return {
				id: entry.id,
				value: entry.value,
				display: `${displayScore(entry.value)} 分`,
				percent: Math.max(0, Math.min(100, entry.value)),
				isBest: hasSpread && entry.value === maxVal,
			};
		}),
	};
}

const coreRows = computed<MetricRow[]>(() => {
	const cols = columns.value;
	if (!cols.length) return [];
	const rows = [
		buildScoreRow(
			'total',
			'综合推荐总分',
			cols.map((col) => ({ id: col.id, value: validNumber(col.explanation.total, 0, 100) })),
		),
		buildScoreRow(
			'ecology',
			'生态综合分',
			cols.map((col) => ({ id: col.id, value: validNumber(col.ecology.score, 0, 100) })),
		),
		buildScoreRow(
			'resource',
			'旅游资源分',
			cols.map((col) => ({ id: col.id, value: validNumber(col.resourceScore, 0, 100) })),
		),
	].filter((row): row is MetricRow => row !== null);

	if (!rows.length) {
		return [
			{
				key: 'total',
				label: '综合推荐总分',
				cells: cols.map((col) => ({
					id: col.id,
					value: null,
					display: '—',
					percent: 0,
					isBest: false,
				})),
			},
		];
	}
	return rows;
});

const ecoRows = computed<MetricRow[]>(() => {
	const cols = columns.value;
	if (!cols.length) return [];
	return ECO_DISPLAY_KEYS.map(({ key, label }) =>
		buildScoreRow(
			`eco-${key}`,
			label,
			cols.map((col) => ({
				id: col.id,
				value: validNumber(
					col.ecoRows.find((row) => row.key === key)?.score ?? null,
					0,
					100,
				),
			})),
		),
	).filter((row): row is MetricRow => row !== null);
});

function goBack() {
	uni.navigateBack({
		delta: 1,
		fail: () => explore(),
	});
}

function openPrefModal() {
	const current = activePreferences.value;
	draftTagIds.value = [...(current.tagIds ?? [])];
	draftBudgetMin.value = current.budgetMin ?? null;
	draftBudgetMax.value = current.budgetMax ?? null;
	showPrefModal.value = true;
}

function toggleDraftTag(id: number) {
	if (draftTagIds.value.includes(id)) {
		draftTagIds.value = draftTagIds.value.filter((item) => item !== id);
	} else {
		draftTagIds.value = [...draftTagIds.value, id];
	}
}

function selectDraftBudget(min: number | null, max: number | null) {
	draftBudgetMin.value = min;
	draftBudgetMax.value = max;
}

function isBudgetSelected(min: number | null, max: number | null) {
	return draftBudgetMin.value === min && draftBudgetMax.value === max;
}

function resetDraftPreferences() {
	draftTagIds.value = [];
	draftBudgetMin.value = null;
	draftBudgetMax.value = null;
}

function applyDraftPreferences() {
	const next = copyComparisonPreferences(activePreferences.value);
	next.tagIds = [...draftTagIds.value];
	next.budgetMin = draftBudgetMin.value;
	next.budgetMax = draftBudgetMax.value;
	showPrefModal.value = false;
	comparison.usePreferences(next);
}

async function load() {
	if (!scope.active) return;
	failedImages.value = {};
	await comparison.load();
}

function retryLoad() {
	if (!comparison.loading) return load();
}

watch(() => comparison.revision, load);
onShow(load);
</script>

<template>
	<view
		class="compare-page"
		:class="{
			'compare-page--empty':
				!comparison.loading && !comparison.error && !comparison.canCompare,
		}"
	>
		<!-- 1. 顶部极简导航栏：返回 + 标题 + 偏好胶囊 -->
		<view class="compare-nav" :style="navStyle">
			<button class="compare-nav__back" aria-label="返回" @click="goBack">
				<DetailLineIcon name="arrow-left" :size="36" color="#1A241E" />
			</button>
			<text class="compare-nav__title">乡村对比</text>
			<button
				v-if="comparison.canCompare"
				class="compare-nav__pref"
				aria-label="修改对比偏好"
				@click="openPrefModal"
			>
				<text class="compare-nav__pref-text">{{ preferencePillText }}</text>
			</button>
			<view v-else class="compare-nav__placeholder" aria-hidden="true" />
		</view>

		<!-- 加载 / 错误态 -->
		<view v-if="comparison.loading || comparison.error" class="compare-feedback">
			<FeedbackState
				skeleton="comparison"
				loading-title="正在加载对比"
				:loading="comparison.loading"
				:error="comparison.error"
				:empty="false"
				action-text="重新加载"
				@action="retryLoad()"
			/>
		</view>

		<!-- 极简空白态：无图片插画，垂直水平居中 -->
		<view
			v-else-if="!comparison.canCompare"
			class="compare-empty"
		>
			<text class="compare-empty__text">还未选择乡村</text>
			<button class="compare-empty__btn" @click="openVillageList()">
				去选择
			</button>
		</view>

		<!-- 2. 首屏即见核心对比主体 -->
		<template v-if="comparison.result && !comparison.loading && !comparison.error && columns.length">
			<!-- 吸顶村落头卡片：严格 2 列（或 3 列）并排 -->
			<view class="sticky-head">
				<view
					class="village-grid"
					:class="isThreeCols ? 'village-grid--3' : 'village-grid--2'"
				>
					<view
						v-for="col in columns"
						:key="col.id"
						class="village-card"
						@click="col.village && openVillage(col.id)"
					>
						<button
							class="village-card__remove"
							:aria-label="`移除${col.name}`"
							@click.stop="comparison.remove(col.id)"
						>
							<DetailLineIcon name="x" :size="20" color="#FFFFFF" />
						</button>
						<view class="village-card__media">
							<ContentImage
								v-if="col.village?.cover && !failedImages[col.id]"
								class="village-card__cover"
								:src="col.village.cover"
								:placeholder-src="col.fallbackCover"
								:label="`${col.name}封面`"
								:show-placeholder-text="false"
								@error="failedImages[col.id] = true"
							/>
							<ContentImage
								v-else
								class="village-card__cover"
								:src="''"
								:placeholder-src="col.fallbackCover"
								:label="`${col.name}封面`"
								:show-placeholder-text="false"
							/>
						</view>
						<view class="village-card__info">
							<text class="village-card__name">{{ col.name }}</text>
							<text
								class="village-card__price"
								:class="{
									'is-best': col.isBestPrice,
									'is-empty': col.priceValue === null,
								}"
							>
								{{ col.priceText }}
							</text>
						</view>
					</view>
				</view>
			</view>

			<!-- 核心指标对比区：垂直分组，居中指标名 + 下方左右并排数值与 5px 细进度条 -->
			<view class="compare-body">
				<view class="metric-group">
					<view
						v-for="row in coreRows"
						:key="row.key"
						class="metric-item"
					>
						<text class="metric-item__title">{{ row.label }}</text>
						<view class="metric-values">
							<view
								v-for="(cell, idx) in row.cells"
								:key="cell.id"
								class="metric-col"
								:class="{
									'metric-col--right': !isThreeCols && idx === 1,
									'metric-col--center': isThreeCols,
								}"
							>
								<text
									class="metric-col__num"
									:class="{
										'is-best': cell.isBest,
										'is-empty': cell.value === null,
									}"
								>
									{{ cell.display }}
								</text>
								<view class="metric-bar-track">
									<view
										v-if="cell.value !== null"
										class="metric-bar-fill"
										:class="{ 'is-best': cell.isBest }"
										:style="{ width: `${cell.percent}%` }"
									/>
								</view>
							</view>
						</view>
					</view>
				</view>

				<view v-if="ecoRows.length" class="metric-group">
					<view
						v-for="row in ecoRows"
						:key="row.key"
						class="metric-item"
					>
						<text class="metric-item__title">{{ row.label }}</text>
						<view class="metric-values">
							<view
								v-for="(cell, idx) in row.cells"
								:key="cell.id"
								class="metric-col"
								:class="{
									'metric-col--right': !isThreeCols && idx === 1,
									'metric-col--center': isThreeCols,
								}"
							>
								<text
									class="metric-col__num"
									:class="{
										'is-best': cell.isBest,
										'is-empty': cell.value === null,
									}"
								>
									{{ cell.display }}
								</text>
								<view class="metric-bar-track">
									<view
										v-if="cell.value !== null"
										class="metric-bar-fill"
										:class="{ 'is-best': cell.isBest }"
										:style="{ width: `${cell.percent}%` }"
									/>
								</view>
							</view>
						</view>
					</view>
				</view>
			</view>

			<!-- 3. 底部固定栏：等宽小按钮直达详情 -->
			<view class="bottom-bar-spacer" aria-hidden="true" />
			<view class="bottom-bar">
				<view class="bottom-bar__inner">
					<button
						v-for="col in columns"
						:key="col.id"
						class="bottom-bar__btn"
						:disabled="!col.village"
						@click="col.village && openVillage(col.id)"
					>
						<text class="bottom-bar__btn-text">查看{{ col.name }}详情</text>
					</button>
				</view>
			</view>
		</template>

		<!-- 偏好修改弹窗 -->
		<view v-if="showPrefModal" class="pref-mask" @click="showPrefModal = false">
			<view
				class="pref-sheet"
				role="dialog"
				aria-label="调整对比偏好"
				@click.stop
			>
				<view class="pref-sheet__handle" aria-hidden="true" />
				<view class="pref-sheet__head">
					<text class="pref-sheet__title">调整对比偏好</text>
					<button
						class="pref-sheet__close"
						aria-label="关闭"
						@click="showPrefModal = false"
					>
						<DetailLineIcon name="x" :size="30" color="#5C6B62" />
					</button>
				</view>

				<view class="pref-sheet__group">
					<text class="pref-sheet__label">兴趣方向</text>
					<view class="pref-sheet__pills">
						<button
							v-for="tag in TAGS"
							:key="tag.id"
							class="pref-pill"
							:class="{ 'is-selected': draftTagIds.includes(tag.id) }"
							:aria-pressed="draftTagIds.includes(tag.id)"
							@click="toggleDraftTag(tag.id)"
						>
							{{ tag.name }}
						</button>
					</view>
				</view>

				<view class="pref-sheet__group">
					<text class="pref-sheet__label">人均预算</text>
					<view class="pref-sheet__pills">
						<button
							v-for="opt in BUDGET_OPTIONS"
							:key="opt.label"
							class="pref-pill"
							:class="{ 'is-selected': isBudgetSelected(opt.min, opt.max) }"
							:aria-pressed="isBudgetSelected(opt.min, opt.max)"
							@click="selectDraftBudget(opt.min, opt.max)"
						>
							{{ opt.label }}
						</button>
					</view>
				</view>

				<view class="pref-sheet__footer">
					<button class="pref-sheet__btn pref-sheet__btn--ghost" @click="resetDraftPreferences">
						重置
					</button>
					<button class="pref-sheet__btn pref-sheet__btn--primary" @click="applyDraftPreferences">
						应用偏好
					</button>
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.compare-page {
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	width: 100%;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f6f7f9;
	color: #1d2129;
}

.compare-page--empty,
.compare-page--empty .compare-nav {
	background: #f6f7f9;
}

/* 1. 顶部自定义导航栏 */
.compare-nav {
	box-sizing: border-box;
	display: flex;
	flex-direction: row;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	min-height: 88rpx;
	padding-left: 16rpx;
	padding-bottom: 10rpx;
	background: #f6f7f9;
}

.compare-nav__back {
	flex-shrink: 0;
	width: 72rpx;
	height: 72rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	display: inline-flex;
	align-items: center;
	justify-content: center;
}

.compare-nav__back::after {
	border: 0;
}

.compare-nav__title {
	flex-shrink: 0;
	color: #1a241e;
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.25;
	white-space: nowrap;
}

.compare-nav__pref {
	flex: 0 1 auto;
	min-width: 0;
	max-width: 320rpx;
	height: 56rpx;
	margin: 0;
	margin-left: auto;
	padding: 0 20rpx;
	border-radius: 999rpx;
	border: 0;
	background: #f2f3f5;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
}

.compare-nav__pref::after {
	border: 0;
}

.compare-nav__pref:active {
	background: #e5e6eb;
}

.compare-nav__pref-text {
	color: #1d2129;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.compare-nav__placeholder {
	width: 72rpx;
	flex-shrink: 0;
}

.compare-feedback {
	padding: 24rpx;
}

/* 极简空白态 */
.compare-empty {
	flex: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 48rpx 32rpx 120rpx;
	background: #f6f7f9;
}

.compare-empty__text {
	color: #86909c;
	font-size: 15px;
	font-weight: 500;
	line-height: 1.4;
	text-align: center;
}

.compare-empty__btn {
	margin: 20px 0 0;
	padding: 0 36px;
	height: 42px;
	line-height: 42px;
	border: 0;
	border-radius: 999px;
	background: #1e4d3b;
	color: #ffffff;
	font-size: 14px;
	font-weight: 500;
	box-shadow: 0 6px 16px rgba(30, 77, 59, 0.16);
	transition: transform 140ms ease, box-shadow 140ms ease;
}

.compare-empty__btn::after {
	border: 0;
}

.compare-empty__btn:active {
	transform: scale(0.97);
	box-shadow: 0 3px 10px rgba(30, 77, 59, 0.14);
}

/* 2. 吸顶村落头卡片（严格 2 列 / 3 列并排） */
.sticky-head {
	position: sticky;
	top: 0;
	z-index: 20;
	padding: 10rpx 24rpx 16rpx;
	background: rgba(246, 247, 249, 0.96);
	backdrop-filter: blur(10px);
	-webkit-backdrop-filter: blur(10px);
	border-bottom: 1rpx solid #f0f1f3;
}

.village-grid {
	display: grid;
	gap: 10px;
	width: 100%;
}

.village-grid--2 {
	grid-template-columns: 1fr 1fr;
}

.village-grid--3 {
	grid-template-columns: 1fr 1fr 1fr;
}

.village-card {
	position: relative;
	min-width: 0;
	border-radius: 20rpx;
	border: 1rpx solid #f0f1f3;
	background: #ffffff;
	overflow: hidden;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.village-card__remove {
	position: absolute;
	top: 10rpx;
	right: 10rpx;
	z-index: 3;
	width: 38rpx;
	height: 38rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: rgba(26, 36, 30, 0.45);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
}

.village-card__remove::after {
	border: 0;
}

.village-card__media {
	width: 100%;
	height: 132rpx;
	background: #f2f3f5;
	overflow: hidden;
}

.village-card__cover {
	width: 100%;
	height: 100%;
	display: block;
}

.village-card__info {
	display: flex;
	flex-direction: column;
	gap: 4rpx;
	padding: 14rpx 16rpx 16rpx;
	min-width: 0;
}

.village-card__name {
	display: block;
	color: #1a241e;
	font-size: 27rpx;
	font-weight: 700;
	line-height: 1.3;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.village-card__price {
	display: block;
	color: #5c6b62;
	font-size: 23rpx;
	font-weight: 500;
	line-height: 1.3;
	white-space: nowrap;
	font-variant-numeric: tabular-nums;
	overflow: hidden;
	text-overflow: ellipsis;
}

.village-card__price.is-best {
	color: #1e4d3b;
	font-weight: 700;
}

.village-card__price.is-empty {
	color: #9aa69f;
}

/* 核心指标对比区 */
.compare-body {
	padding: 20rpx 24rpx 12rpx;
	display: flex;
	flex-direction: column;
	gap: 20rpx;
}

.metric-group {
	padding: 8rpx 24rpx;
	border-radius: 24rpx;
	border: 1rpx solid #f0f1f3;
	background: #ffffff;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.metric-item {
	padding: 22rpx 0;
	border-top: 1rpx solid #f0f1f3;
}

.metric-item:first-child {
	border-top: 0;
}

.metric-item__title {
	display: block;
	margin-bottom: 14rpx;
	color: #5c6b62;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.3;
	text-align: center;
}

.metric-values {
	display: flex;
	flex-direction: row;
	justify-content: space-between;
	align-items: flex-start;
	gap: 24rpx;
	width: 100%;
}

.metric-col {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 10rpx;
}

.metric-col--right {
	align-items: flex-end;
}

.metric-col--center {
	align-items: center;
}

.metric-col__num {
	display: block;
	color: #46564d;
	font-size: 30rpx;
	font-weight: 600;
	line-height: 1.2;
	white-space: nowrap;
	font-variant-numeric: tabular-nums;
}

.metric-col__num.is-best {
	color: #1e4d3b;
	font-weight: 700;
}

.metric-col__num.is-empty {
	color: #9aa69f;
	font-weight: 400;
}

.metric-bar-track {
	width: 100%;
	height: 5px;
	border-radius: 999rpx;
	background: #eceef2;
	overflow: hidden;
	display: flex;
	flex-direction: row;
}

.metric-col--right .metric-bar-track {
	justify-content: flex-end;
}

.metric-bar-fill {
	height: 5px;
	border-radius: 999rpx;
	background: #c9cdd4;
	transition: width 240ms ease;
}

.metric-bar-fill.is-best {
	background: #1e4d3b;
}

/* 3. 底部固定栏 */
.bottom-bar-spacer {
	height: calc(128rpx + constant(safe-area-inset-bottom));
	height: calc(128rpx + env(safe-area-inset-bottom));
}

.bottom-bar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 35;
	background: rgba(255, 255, 255, 0.96);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	border-top: 1rpx solid #eceef2;
	padding: 18rpx 24rpx calc(18rpx + constant(safe-area-inset-bottom));
	padding: 18rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
}

.bottom-bar__inner {
	max-width: 702rpx;
	margin: 0 auto;
	display: flex;
	flex-direction: row;
	align-items: center;
	gap: 16rpx;
}

.bottom-bar__btn {
	flex: 1;
	min-width: 0;
	height: 76rpx;
	margin: 0;
	padding: 0 18rpx;
	border-radius: 999rpx;
	border: 1rpx solid #1e4d3b;
	background: #ffffff;
	color: #1e4d3b;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
}

.bottom-bar__btn::after {
	border: 0;
}

.bottom-bar__btn:active {
	background: #f2f3f5;
}

.bottom-bar__btn[disabled] {
	opacity: 0.45;
}

.bottom-bar__btn-text {
	font-size: 24rpx;
	font-weight: 600;
	line-height: 1.2;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

/* 偏好修改弹窗 */
.pref-mask {
	position: fixed;
	inset: 0;
	z-index: 60;
	background: rgba(20, 32, 25, 0.42);
	display: flex;
	align-items: flex-end;
	justify-content: center;
}

.pref-sheet {
	box-sizing: border-box;
	width: 100%;
	max-width: 750rpx;
	padding: 16rpx 28rpx calc(32rpx + constant(safe-area-inset-bottom));
	padding: 16rpx 28rpx calc(32rpx + env(safe-area-inset-bottom));
	border-radius: 32rpx 32rpx 0 0;
	background: #ffffff;
}

.pref-sheet__handle {
	width: 64rpx;
	height: 8rpx;
	margin: 0 auto 18rpx;
	border-radius: 999rpx;
	background: #dcdfe6;
}

.pref-sheet__head {
	display: flex;
	flex-direction: row;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 24rpx;
}

.pref-sheet__title {
	color: #1a241e;
	font-size: 32rpx;
	font-weight: 700;
}

.pref-sheet__close {
	width: 56rpx;
	height: 56rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: #f2f3f5;
	display: inline-flex;
	align-items: center;
	justify-content: center;
}

.pref-sheet__close::after {
	border: 0;
}

.pref-sheet__group {
	margin-bottom: 24rpx;
}

.pref-sheet__label {
	display: block;
	margin-bottom: 14rpx;
	color: #5c6b62;
	font-size: 24rpx;
	font-weight: 600;
}

.pref-sheet__pills {
	display: flex;
	flex-direction: row;
	flex-wrap: wrap;
	gap: 12rpx;
}

.pref-pill {
	margin: 0;
	padding: 12rpx 24rpx;
	border-radius: 999rpx;
	border: 0;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.25;
	white-space: nowrap;
}

.pref-pill::after {
	border: 0;
}

.pref-pill.is-selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
	font-weight: 600;
}

.pref-sheet__footer {
	display: flex;
	flex-direction: row;
	gap: 16rpx;
	margin-top: 28rpx;
}

.pref-sheet__btn {
	flex: 1;
	height: 84rpx;
	margin: 0;
	border-radius: 999rpx;
	font-size: 28rpx;
	font-weight: 600;
	line-height: 84rpx;
}

.pref-sheet__btn::after {
	border: 0;
}

.pref-sheet__btn--ghost {
	border: 0;
	background: #f2f3f5;
	color: #1d2129;
}

.pref-sheet__btn--primary {
	border: 0;
	background: #1e4d3b;
	color: #ffffff;
}
</style>
