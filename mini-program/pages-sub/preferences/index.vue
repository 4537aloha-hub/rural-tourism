<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { DATA_SOURCE } from '../../api/runtime';
import { BUDGET_OPTIONS, DEMO_ORIGINS, FOCUS_ITEMS, TAGS } from '../../config/tourism';
import { validatePreferences } from '../../mock/recommendation';
import { useSessionStore } from '../../stores/session';
import type { FocusKey, Preferences } from '../../types/tourism';
import {
	demoOriginLabel,
	restoreFocusWeights,
	resetPreferences,
	setBudgetRange,
	setDemoOrigin,
	setDistanceLimit,
	togglePreferenceTag,
	updateFocusWeight,
} from '../../utils/preferenceEditor';

/*
 * 该文件专为“旅游偏好”重建布局，不依赖 PreferenceGlyph.vue 的内部尺寸，
 * 避免之前小程序中出现“图标与文字叠在一起”的问题。
 * 所有业务操作仍调用项目已有 Store 和偏好编辑器。
 */
const session = useSessionStore();
const clone = (value: Preferences) => JSON.parse(JSON.stringify(value)) as Preferences;
const form = reactive<Preferences>(clone(session.preferences));
const error = ref('');
const saving = ref(false);
const originExpanded = ref(false);
const distances: Array<number | null> = [null, 20, 50, 100, 200];
const selectedOrigin = computed(() =>
	demoOriginLabel(form.origin).replace(' · 示例出发地', '（示例）'),
);

const tagGlyphs: Record<string, string> = {
	生态: 'leaf',
	摄影: 'camera',
	民宿: 'home',
	美食: 'food',
	亲子: 'family',
	露营: 'tent',
	采摘: 'fruit',
	垂钓: 'fish',
	赏花: 'flower',
	徒步: 'walk',
	文化: 'culture',
	农家乐: 'farm',
};
const focusGlyphs: Record<FocusKey, string> = {
	environment: 'leaf',
	tourism: 'mountain',
	accommodation: 'home',
	transport: 'car',
	price: 'currency',
};
const icon = (name: string, selected = false) =>
	`/static/preference-ui/icons/${name}-${selected ? 'white' : 'green'}.png`;

function chooseTag(id: number) {
	togglePreferenceTag(form, id);
	error.value = '';
}
function chooseBudget(min: number | null, max: number | null) {
	setBudgetRange(form, min, max);
	error.value = '';
}
function chooseDistance(distance: number | null) {
	setDistanceLimit(form, distance);
	error.value = '';
	if (distance !== null && !form.origin) originExpanded.value = true;
}
function chooseOrigin(origin: (typeof DEMO_ORIGINS)[number] | null) {
	setDemoOrigin(form, origin);
	originExpanded.value = false;
	error.value = '';
}
function setFocus(key: FocusKey, event: { detail: { value: number } }) {
	updateFocusWeight(form, key, event.detail.value);
}
function resetWeights() {
	restoreFocusWeights(form);
}
function resetPage() {
	resetPreferences(form);
	error.value = '';
	originExpanded.value = false;
}
watch(
	() => session.authRevision,
	() => {
		Object.assign(form, clone(session.preferences));
		error.value = '';
		originExpanded.value = false;
	},
);

async function save() {
	if (saving.value) return;
	saving.value = true;
	error.value = '';
	try {
		const saved = await session.savePreferences(validatePreferences(clone(form)));
		uni.showToast({
			title: saved
				? DATA_SOURCE === 'api'
					? '偏好已保存在服务端'
					: '偏好已保存在本机'
				: '偏好已应用，暂未保存到本机',
			icon: 'none',
		});
		session.discovery = { keyword: '', tagId: null };
		uni.switchTab({
			url: '/pages/recommend/index',
			fail: () => {
				error.value = '偏好已应用，返回推荐页即可查看。';
			},
		});
	} catch (cause) {
		error.value = cause instanceof Error ? cause.message : '偏好保存失败';
	} finally {
		saving.value = false;
	}
}
</script>

<template>
	<view class="pref-page">
		<!-- pages.json 负责原生导航栏，不在页面内重复渲染返回按钮或标题 -->
		<view v-if="session.storageWarning || session.remoteError" class="pref-warning">
			<text v-if="session.storageWarning">{{ session.storageWarning }}</text>
			<text v-if="session.remoteError">{{ session.remoteError }}</text>
		</view>

		<view class="pref-hero">
			<image
				class="pref-hero-image"
				src="/static/preference-ui/countryside-hero.jpg"
				mode="aspectFill"
			/>
			<view class="pref-hero-copy">
				<text class="pref-hero-line">这次，</text>
				<text class="pref-hero-line">想怎样出发？</text>
				<text class="pref-hero-sub">选择喜欢的，发现更合适的乡村。</text>
			</view>
		</view>

		<view class="pref-body">
			<!-- 01：使用 view 而非原生 button，避免 button 自带行高/布局干扰图标与文字 -->
			<view class="pref-card">
				<view class="pref-heading">
					<view class="pref-heading-left">
						<image class="pref-heading-icon" :src="icon('leaf')" mode="aspectFit" />
						<text class="pref-heading-text">01 · 你喜欢的乡村体验</text>
					</view>
					<text class="pref-heading-side">可多选</text>
				</view>
				<view class="pref-tags">
					<view
						v-for="tag in TAGS"
						:key="tag.id"
						class="pref-tag"
						:class="{ 'pref-active': form.tagIds.includes(tag.id) }"
						role="button"
						:aria-label="tag.name"
						@tap="chooseTag(tag.id)"
					>
						<image
							class="pref-tag-icon"
							:src="icon(tagGlyphs[tag.name] || 'leaf', form.tagIds.includes(tag.id))"
							mode="aspectFit"
						/>
						<text class="pref-tag-label">{{ tag.name }}</text>
					</view>
				</view>
				<view class="pref-tip">
					<image class="pref-tip-icon" :src="icon('leaf')" mode="aspectFit" />
					<text class="pref-tip-text"
						>选择你感兴趣的体验，系统将推荐更符合你喜好的乡村。</text
					>
				</view>
			</view>

			<!-- 02：三列预算按钮 + 两列模式，底部说明不与按钮重叠 -->
			<view class="pref-card">
				<view class="pref-heading">
					<view class="pref-heading-left">
						<image class="pref-heading-icon" :src="icon('currency')" mode="aspectFit" />
						<text class="pref-heading-text">02 · 人均预算</text>
					</view>
				</view>
				<view class="pref-budget-grid">
					<view
						v-for="option in BUDGET_OPTIONS"
						:key="option.label"
						class="pref-choice"
						:class="{
							'pref-active':
								form.budgetMin === option.min && form.budgetMax === option.max,
						}"
						role="button"
						:aria-label="option.label"
						@tap="chooseBudget(option.min, option.max)"
						>{{ option.label }}</view
					>
				</view>
				<view class="pref-budget-modes">
					<view
						class="pref-budget-mode"
						:class="{ 'pref-mode-on': form.budgetMode === 'strict' }"
						role="button"
						@tap="form.budgetMode = 'strict'"
					>
						<image class="pref-mode-icon" :src="icon('tag')" mode="aspectFit" />
						<text>只看预算内</text>
					</view>
					<view
						class="pref-budget-mode"
						:class="{ 'pref-mode-on': form.budgetMode === 'soft' }"
						role="button"
						@tap="form.budgetMode = 'soft'"
					>
						<image class="pref-mode-icon" :src="icon('eye')" mode="aspectFit" />
						<text>也看看其他价位</text>
					</view>
				</view>
				<text class="pref-caption">{{
					form.budgetMode === 'soft'
						? '其他价位会降低价格匹配分，不会完全排除更优质的乡村。'
						: '按所选预算筛选；也可选择其他价位参与推荐。'
				}}</text>
			</view>

			<!-- 03：限制单行宽度，窄屏自动切为三列，永不裁切 -->
			<view class="pref-card">
				<view class="pref-heading">
					<view class="pref-heading-left">
						<image class="pref-heading-icon" :src="icon('location')" mode="aspectFit" />
						<text class="pref-heading-text">03 · 愿意走多远</text>
					</view>
				</view>
				<view class="pref-distance-grid">
					<view
						v-for="distance in distances"
						:key="String(distance)"
						class="pref-distance"
						:class="{ 'pref-active': form.distanceLimitKm === distance }"
						role="button"
						@tap="chooseDistance(distance)"
						>{{ distance === null ? '不限距离' : `${distance} km 内` }}</view
					>
				</view>
				<view
					class="pref-tip pref-origin-summary"
					role="button"
					@tap="originExpanded = !originExpanded"
				>
					<image class="pref-tip-icon" :src="icon('car')" mode="aspectFit" />
					<text class="pref-tip-text">出发地：{{ selectedOrigin }}</text>
					<text class="pref-origin-edit">{{ originExpanded ? '收起' : '更改' }} ›</text>
				</view>
				<view v-if="originExpanded" class="pref-origin-panel">
					<text class="pref-origin-help">使用示例出发地，不读取真实定位。</text>
					<view class="pref-origin-options">
						<view
							v-for="origin in DEMO_ORIGINS"
							:key="origin.label"
							class="pref-origin-choice"
							:class="{
								'pref-active':
									form.origin?.longitude === origin.longitude &&
									form.origin?.latitude === origin.latitude,
							}"
							role="button"
							@tap="chooseOrigin(origin)"
							>{{ origin.label }}</view
						>
						<view
							class="pref-origin-choice"
							:class="{ 'pref-active': form.origin === null }"
							role="button"
							@tap="chooseOrigin(null)"
							>不设出发地</view
						>
					</view>
				</view>
			</view>

			<!-- 04：图标/标题区域独立，滑块固定在真正的剩余宽度之内 -->
			<view class="pref-card">
				<view class="pref-heading">
					<view class="pref-heading-left">
						<image class="pref-heading-icon" :src="icon('mountain')" mode="aspectFit" />
						<text class="pref-heading-text">04 · 更在意什么</text>
					</view>
					<view class="pref-restore" role="button" @tap="resetWeights">恢复默认</view>
				</view>
				<view class="pref-weights">
					<view v-for="factor in FOCUS_ITEMS" :key="factor.key" class="pref-weight-row">
						<image
							class="pref-weight-icon"
							:src="icon(focusGlyphs[factor.key])"
							mode="aspectFit"
						/>
						<text class="pref-weight-name">{{ factor.label }}</text>
						<view class="pref-weight-slider-cell">
							<slider
								class="pref-weight-slider"
								:value="form.focusWeights[factor.key]"
								:min="0"
								:max="5"
								:step="1"
								:disabled="saving"
								active-color="#6d906d"
								background-color="#e4e8e1"
								block-color="#739572"
								:block-size="13"
								@changing="setFocus(factor.key, $event)"
								@change="setFocus(factor.key, $event)"
							/>
						</view>
						<text class="pref-weight-value"
							>{{ form.focusWeights[factor.key] }} / 5</text
						>
					</view>
				</view>
				<view class="pref-tip pref-weight-tip">
					<image class="pref-tip-icon" :src="icon('info')" mode="aspectFit" />
					<text class="pref-tip-text"
						>兴趣匹配固定占 30%，其余 70% 按五项关注权重分配。</text
					>
				</view>
			</view>

			<view class="pref-footer">
				<text v-if="error" class="pref-error" role="alert">{{ error }}</text>
				<view class="pref-footer-actions">
					<button class="pref-footer-reset" :disabled="saving" @click="resetPage">
						重置本页
					</button>
					<button
						class="pref-footer-save"
						:disabled="saving"
						:loading="saving"
						@click="save"
					>
						保存并查看推荐
					</button>
				</view>
				<text class="pref-footer-caption">{{
					DATA_SOURCE === 'api'
						? '偏好保存在当前账号；重置后需保存才会生效。'
						: '演示偏好保存在本机；重置后需保存才会生效。'
				}}</text>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
@use '../../styles/tokens' as t;

$bg: #f8f8f2;
$panel: #fffefb;
$green: #235b41;
$ink: #173d30;
$muted: #738778;
$border: #e4e8dc;
$chip: #f1f2eb;

// 字号、图标和滑块使用实际 CSS px；布局随容器宽度分配，不依赖 DPR。
.pref-page {
	box-sizing: border-box;
	width: 100%;
	min-height: 100vh;
	overflow-x: hidden;
	background: $bg;
	color: $ink;
	font-family: t.$font-family;
	font-size: 12px;
	line-height: 1.4;
	-webkit-text-size-adjust: 100%;
}
.pref-warning {
	padding: 8px 12px;
	background: #fff4df;
	color: #8d5738;
	font-size: 11px;
	line-height: 1.45;
}
.pref-warning text {
	display: block;
}
.pref-hero {
	position: relative;
	width: 100%;
	height: 100px;
	overflow: hidden;
	background: $bg;
}
.pref-hero-image {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}
.pref-hero-copy {
	position: relative;
	z-index: 1;
	padding: 8px 20px 0;
}
.pref-hero-line {
	display: block;
	color: $ink;
	font-size: 26px;
	font-weight: 700;
	line-height: 1.13;
	letter-spacing: 0.2px;
}
.pref-hero-sub {
	display: block;
	margin-top: 8px;
	color: #365b49;
	font-size: 12px;
	line-height: 1.4;
}
.pref-body {
	box-sizing: border-box;
	padding: 0 12px calc(16px + env(safe-area-inset-bottom));
}
.pref-card {
	box-sizing: border-box;
	width: 100%;
	margin-bottom: 10px;
	padding: 10px 12px;
	border: 1px solid $border;
	border-radius: 14px;
	background: $panel;
}
.pref-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	min-height: 20px;
	gap: 6px;
	margin-bottom: 6px;
}
.pref-heading-left {
	display: flex;
	align-items: center;
	min-width: 0;
	gap: 7px;
}
.pref-heading-icon {
	display: block;
	flex: 0 0 17px;
	width: 17px;
	height: 17px;
}
.pref-heading-text {
	color: $ink;
	font-size: 15px;
	font-weight: 700;
	line-height: 20px;
	white-space: nowrap;
}
.pref-heading-side {
	flex: 0 0 auto;
	color: #849789;
	font-size: 11px;
	line-height: 16px;
}

.pref-tags {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 6px;
}
.pref-tag,
.pref-choice,
.pref-distance,
.pref-origin-choice {
	box-sizing: border-box;
	border: 0;
	background: $chip;
	color: $green;
}
.pref-tag {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	min-width: 0;
	height: 28px;
	padding: 0 2px;
	gap: 4px;
	border-radius: 8px;
}
.pref-tag-icon {
	display: block;
	flex: 0 0 16px;
	width: 16px;
	height: 16px;
}
.pref-tag-label {
	display: block;
	flex: 0 0 auto;
	color: inherit;
	font-size: 12px;
	line-height: 16px;
	white-space: nowrap;
}
.pref-tip {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	width: 100%;
	min-height: 24px;
	gap: 7px;
	padding: 4px 8px;
	border-radius: 7px;
	background: #eef3e9;
}
.pref-tags + .pref-tip {
	margin-top: 6px;
}
.pref-tip-icon {
	display: block;
	flex: 0 0 14px;
	width: 14px;
	height: 14px;
}
.pref-tip-text {
	display: block;
	flex: 1;
	min-width: 0;
	color: #58705f;
	font-size: 11px;
	line-height: 15px;
	overflow-wrap: break-word;
}

.pref-budget-grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 6px;
}
.pref-choice {
	display: flex;
	align-items: center;
	justify-content: center;
	min-width: 0;
	height: 28px;
	padding: 0 4px;
	border-radius: 8px;
	font-size: 12px;
	line-height: 16px;
	white-space: nowrap;
}
.pref-budget-modes {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 6px;
	margin-top: 7px;
}
.pref-budget-mode {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	min-width: 0;
	height: 26px;
	padding: 0 4px;
	gap: 6px;
	border: 1px solid $border;
	border-radius: 7px;
	background: #f6f7f2;
	color: #839488;
	font-size: 12px;
	line-height: 16px;
	white-space: nowrap;
}
.pref-budget-mode text {
	display: block;
	color: inherit;
	font-size: 12px;
	line-height: 16px;
	white-space: nowrap;
}
.pref-mode-icon {
	display: block;
	flex: 0 0 14px;
	width: 14px;
	height: 14px;
	opacity: 0.75;
}
.pref-mode-on {
	border-color: #94ae98;
	background: $panel;
	color: $green;
}
.pref-caption {
	display: block;
	margin-top: 5px;
	color: #698271;
	font-size: 11px;
	line-height: 16px;
}

.pref-distance-grid {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 5px;
}
.pref-distance {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	min-width: 0;
	height: 28px;
	padding: 0 2px;
	border-radius: 8px;
	font-size: 11.5px;
	line-height: 16px;
	white-space: nowrap;
}
.pref-origin-summary {
	min-height: 26px;
	margin-top: 6px;
	padding-top: 4px;
	padding-bottom: 4px;
}
.pref-origin-edit {
	display: block;
	flex: 0 0 auto;
	margin-left: 4px;
	color: $green;
	font-size: 11px;
	line-height: 16px;
	white-space: nowrap;
}
.pref-origin-panel {
	padding: 8px 2px 0;
}
.pref-origin-help {
	display: block;
	margin-bottom: 6px;
	color: $muted;
	font-size: 11px;
	line-height: 16px;
}
.pref-origin-options {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}
.pref-origin-choice {
	display: flex;
	align-items: center;
	min-height: 30px;
	padding: 5px 8px;
	border-radius: 7px;
	font-size: 12px;
	line-height: 16px;
}

.pref-restore {
	display: flex;
	align-items: center;
	justify-content: center;
	flex: 0 0 auto;
	height: 24px;
	padding: 0 7px;
	border-radius: 6px;
	background: $chip;
	color: $green;
	font-size: 11px;
	line-height: 16px;
}
.pref-weights {
	margin-top: 2px;
}
// 轨道外留出 8px；13px 可见圆点及 28px 原生触摸区域均不进入数值列。
.pref-weight-row {
	box-sizing: border-box;
	display: grid;
	grid-template-columns: 18px 58px minmax(0, 1fr) 36px;
	align-items: center;
	width: 100%;
	min-height: 24px;
	column-gap: 7px;
}
.pref-weight-icon {
	display: block;
	width: 16px;
	height: 16px;
}
.pref-weight-name {
	display: block;
	color: #27543c;
	font-size: 12px;
	line-height: 16px;
	white-space: nowrap;
}
.pref-weight-slider-cell {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	min-width: 0;
	min-height: 24px;
	padding: 0 8px;
}
.pref-weight-slider {
	display: block;
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	margin: 0;
	padding: 0;
}
.pref-weight-value {
	display: block;
	color: #587462;
	font-size: 12px;
	line-height: 16px;
	text-align: right;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}
.pref-weight-tip {
	margin-top: 6px;
}

.pref-footer {
	padding: 2px 2px 8px;
}
.pref-footer-actions {
	display: flex;
	gap: 7px;
}
.pref-footer-reset,
.pref-footer-save {
	box-sizing: border-box;
	height: 36px;
	margin: 0;
	padding: 0 8px;
	border: 0;
	border-radius: 8px;
	font-size: 13px;
	font-weight: 600;
	line-height: 36px;
	text-align: center;
}
.pref-footer-reset {
	flex: 0.88;
	min-width: 0;
	background: #e9ede5;
	color: $green;
}
.pref-footer-save {
	flex: 1.35;
	min-width: 0;
	background: $green;
	color: white;
}
.pref-footer-reset::after,
.pref-footer-save::after {
	border: 0;
}
.pref-footer-caption {
	display: block;
	margin-top: 8px;
	color: #819585;
	font-size: 11px;
	line-height: 16px;
	text-align: center;
}
.pref-error {
	display: block;
	margin-bottom: 6px;
	color: #b94937;
	font-size: 11px;
	line-height: 16px;
}
.pref-footer-reset[disabled],
.pref-footer-save[disabled] {
	opacity: 0.55;
}
.pref-tag.pref-active,
.pref-choice.pref-active,
.pref-distance.pref-active,
.pref-origin-choice.pref-active {
	background: $green;
	color: #fffdf9;
}

@media screen and (max-width: 360px) {
	.pref-body {
		padding-right: 10px;
		padding-left: 10px;
	}
	.pref-card {
		padding-right: 10px;
		padding-left: 10px;
	}
	.pref-heading-text {
		font-size: 14px;
	}
	.pref-tags {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.pref-distance-grid {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 6px;
	}
	.pref-weight-row {
		grid-template-columns: 16px 54px minmax(0, 1fr) 34px;
		column-gap: 5px;
	}
	.pref-weight-slider-cell {
		padding-right: 10px;
		padding-left: 10px;
	}
	.pref-budget-mode,
	.pref-budget-mode text {
		font-size: 11px;
	}
}
</style>
