<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { DATA_SOURCE } from '../../api/runtime';
import { BUDGET_OPTIONS, DEMO_ORIGINS, FOCUS_ITEMS, TAGS } from '../../config/tourism';
import { validatePreferences } from '../../utils/preferences';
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

const session = useSessionStore();
const clone = (value: Preferences) => JSON.parse(JSON.stringify(value)) as Preferences;
const form = reactive<Preferences>(clone(session.preferences));
const error = ref('');
const saving = ref(false);
const originExpanded = ref(false);
const weightInfoOpen = ref(false);
const simulatedLocationLabel = ref('');
const navStyle = ref<Record<string, string>>({
	paddingTop: '0px',
	'--pref-nav-space': '44px',
});

const distances: Array<number | null> = [null, 20, 50, 100, 200];
const hasInitialCustomDistance =
	form.distanceLimitKm !== null && !distances.includes(form.distanceLimitKm);
const customDistanceOpen = ref(hasInitialCustomDistance);
const customDistanceInput = ref(
	hasInitialCustomDistance ? String(form.distanceLimitKm) : '',
);
const customDistanceFocused = ref(false);
const isCustomDistanceActive = computed(
	() =>
		customDistanceOpen.value ||
		(form.distanceLimitKm !== null && !distances.includes(form.distanceLimitKm)),
);
const customSliderValue = computed(() => {
	const num = Number(customDistanceInput.value);
	if (Number.isFinite(num) && num >= 10) return Math.min(500, num);
	return 150;
});

function selectPresetDistance(distance: number | null) {
	customDistanceOpen.value = false;
	customDistanceFocused.value = false;
	customDistanceInput.value = '';
	chooseDistance(distance);
}

function toggleCustomDistance() {
	customDistanceOpen.value = true;
	if (!customDistanceInput.value) {
		const fallback =
			form.distanceLimitKm !== null && !distances.includes(form.distanceLimitKm)
				? form.distanceLimitKm
				: 150;
		customDistanceInput.value = String(fallback);
		setDistanceLimit(form, fallback);
	}
	error.value = '';
}

function onCustomDistanceInput(event: unknown) {
	const detail = (event as { detail?: { value?: string } } | null)?.detail;
	const target = (event as { target?: { value?: string } } | null)?.target;
	const raw = String(detail?.value ?? target?.value ?? '').replace(/[^\d]/g, '');
	customDistanceInput.value = raw;
	if (!raw) {
		setDistanceLimit(form, null);
		return;
	}
	const num = Math.min(5000, Math.max(1, Number(raw)));
	if (Number.isFinite(num)) {
		setDistanceLimit(form, num);
	}
}

function onCustomDistanceSliderChange(event: unknown) {
	const detail = (event as { detail?: { value?: number } } | null)?.detail;
	const val = Number(detail?.value);
	if (!Number.isFinite(val)) return;
	const clamped = Math.min(5000, Math.max(1, Math.round(val)));
	customDistanceInput.value = String(clamped);
	setDistanceLimit(form, clamped);
	error.value = '';
}

const SIMULATED_LOCATIONS = [
	{ label: '杭州 · 西湖区（当前模拟定位）', longitude: 120.1302, latitude: 30.2596 },
	{ label: '上海 · 静安区', longitude: 121.4472, latitude: 31.2286 },
	{ label: '南京 · 玄武区', longitude: 118.7977, latitude: 32.0485 },
] as const;

const selectedTagCount = computed(() => form.tagIds.length);
const hasSpecificBudget = computed(() => form.budgetMin !== null || form.budgetMax !== null);
const selectedOrigin = computed(() => {
	if (simulatedLocationLabel.value && form.origin) return simulatedLocationLabel.value;
	return demoOriginLabel(form.origin).replace(' · 示例出发地', '');
});

function readNavigationMetrics() {
	try {
		const info =
			typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync();
		const statusBar = Number(info.statusBarHeight) || 0;
		const windowWidth = Number(info.windowWidth) || 390;
		let rightSpace = 44;
		if (typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function') {
			const capsule = wx.getMenuButtonBoundingClientRect();
			if (Number.isFinite(capsule.left) && capsule.left > 0)
				rightSpace = Math.max(44, windowWidth - capsule.left + 8);
		}
		navStyle.value = {
			paddingTop: `${statusBar}px`,
			'--pref-nav-space': `${rightSpace}px`,
		};
	} catch {
		navStyle.value = { paddingTop: '20px', '--pref-nav-space': '44px' };
	}
}

onMounted(readNavigationMetrics);

function goBack() {
	uni.navigateBack({
		delta: 1,
		fail: () => {
			uni.switchTab({ url: '/pages/recommend/index' });
		},
	});
}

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

function chooseOrigin(
	origin: { label: string; longitude: number; latitude: number } | null,
	customLabel = '',
) {
	setDemoOrigin(
		form,
		origin
			? {
					label: customLabel || origin.label,
					longitude: origin.longitude,
					latitude: origin.latitude,
				}
			: null,
	);
	simulatedLocationLabel.value = customLabel;
	originExpanded.value = false;
	error.value = '';
}

function useSimulatedGps() {
	const current = SIMULATED_LOCATIONS[0];
	chooseOrigin(current, '当前位置 · 杭州西湖');
	uni.showToast({ title: '已定位至杭州西湖（模拟）', icon: 'none' });
}

function setFocus(key: FocusKey, event: { detail: { value: number } }) {
	updateFocusWeight(form, key, event.detail.value);
}

function resetWeights() {
	restoreFocusWeights(form);
	uni.showToast({ title: '已恢复默认权重', icon: 'none' });
}

function resetPage() {
	resetPreferences(form);
	simulatedLocationLabel.value = '';
	customDistanceOpen.value = false;
	customDistanceInput.value = '';
	customDistanceFocused.value = false;
	error.value = '';
	originExpanded.value = false;
	weightInfoOpen.value = false;
	uni.showToast({ title: '已重置偏好选项', icon: 'none' });
}

watch(
	() => session.authRevision,
	() => {
		Object.assign(form, clone(session.preferences));
		simulatedLocationLabel.value = '';
		error.value = '';
		originExpanded.value = false;
		weightInfoOpen.value = false;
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
					? '偏好已保存，正在为你更新推荐'
					: '偏好已保存，正在为你更新推荐'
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
	} catch {
		error.value = '偏好设置暂时无法保存，请稍后重试。';
	} finally {
		saving.value = false;
	}
}
</script>

<template>
	<view class="pref-page" @click="weightInfoOpen = false">
		<!-- 顶部导航栏：返回 + 居中标题 -->
		<view class="pref-nav" :style="navStyle">
			<button class="pref-nav__back" aria-label="返回" @click="goBack">
				<text class="pref-nav__back-glyph">‹</text>
			</button>
			<text class="pref-nav__title">旅游偏好</text>
			<view class="pref-nav__space" aria-hidden="true" />
		</view>

		<view v-if="session.storageWarning" class="pref-warning">
			<text>{{ session.storageWarning }}</text>
		</view>

		<view class="pref-body" style="padding-top: 20rpx">
			<!-- 卡片 01：你喜欢的乡村体验 -->
			<view class="pref-card">
				<view class="pref-card__head">
					<view class="pref-card__title-group">
						<text class="pref-card__title">你喜欢的乡村体验</text>
					</view>
					<text
						class="pref-card__side"
						:class="{ 'is-selected': selectedTagCount > 0 }"
					>
						{{ selectedTagCount > 0 ? `已选 ${selectedTagCount} 项` : '可多选' }}
					</text>
				</view>

				<view class="pref-tag-grid">
					<view
						v-for="tag in TAGS"
						:key="tag.id"
						class="pref-tag-chip"
						:class="{ 'is-active': form.tagIds.includes(tag.id) }"
						role="button"
						:aria-pressed="form.tagIds.includes(tag.id)"
						:aria-label="tag.name"
						@tap="chooseTag(tag.id)"
					>
						<text class="pref-tag-chip__label">{{ tag.name }}</text>
					</view>
				</view>
			</view>

			<!-- 卡片 02：人均预算（联动显隐精度分段控制器） -->
			<view class="pref-card">
				<view class="pref-card__head">
					<view class="pref-card__title-group">
						<text class="pref-card__title">人均预算</text>
					</view>
				</view>

				<view class="pref-option-grid pref-option-grid--budget">
					<view
						v-for="option in BUDGET_OPTIONS"
						:key="option.label"
						class="pref-option-pill"
						:class="{
							'is-active':
								form.budgetMin === option.min && form.budgetMax === option.max,
						}"
						role="button"
						:aria-pressed="
							form.budgetMin === option.min && form.budgetMax === option.max
						"
						@tap="chooseBudget(option.min, option.max)"
					>
						{{ option.label }}
					</view>
				</view>

				<view
					class="pref-segment-collapse"
					:class="{ 'is-open': hasSpecificBudget }"
					:aria-hidden="!hasSpecificBudget"
				>
					<view class="pref-segment-track">
						<view
							class="pref-segment-item"
							:class="{ 'is-active': form.budgetMode === 'strict' }"
							role="button"
							:aria-pressed="form.budgetMode === 'strict'"
							@tap="form.budgetMode = 'strict'"
						>
							仅看预算内
						</view>
						<view
							class="pref-segment-item"
							:class="{ 'is-active': form.budgetMode === 'soft' }"
							role="button"
							:aria-pressed="form.budgetMode === 'soft'"
							@tap="form.budgetMode = 'soft'"
						>
							放宽至相近价位
						</view>
					</view>
				</view>
			</view>

			<!-- 卡片 03：愿意走多远 -->
			<view class="pref-card">
				<view class="pref-card__head">
					<view class="pref-card__title-group">
						<text class="pref-card__title">愿意走多远</text>
					</view>
				</view>

				<view class="pref-option-grid pref-option-grid--distance">
					<view
						v-for="distance in distances"
						:key="String(distance)"
						class="pref-option-pill pref-distance-pill"
						:class="{
							'is-active': !isCustomDistanceActive && form.distanceLimitKm === distance,
						}"
						role="button"
						:aria-pressed="!isCustomDistanceActive && form.distanceLimitKm === distance"
						@tap="selectPresetDistance(distance)"
					>
						{{ distance === null ? '不限' : `${distance} km` }}
					</view>
					<view
						class="pref-option-pill pref-distance-pill"
						:class="{ 'is-active': isCustomDistanceActive }"
						role="button"
						:aria-pressed="isCustomDistanceActive"
						@tap="toggleCustomDistance"
					>
						自定义
					</view>
				</view>

				<view class="pref-custom-collapse" :class="{ 'is-open': customDistanceOpen }">
					<view class="pref-custom-collapse__inner">
						<view class="pref-custom-distance">
							<view class="pref-custom-distance__row">
								<text class="pref-custom-distance__label">自定义距离</text>
								<view
									class="pref-custom-distance__box"
									:class="{ 'is-focused': customDistanceFocused }"
								>
									<input
										:value="customDistanceInput"
										type="number"
										class="pref-custom-distance__input"
										maxlength="4"
										:placeholder="customDistanceFocused ? '' : '150'"
										placeholder-class="pref-custom-distance__placeholder"
										@focus="customDistanceFocused = true"
										@blur="customDistanceFocused = false"
										@input="onCustomDistanceInput"
									/>
									<text class="pref-custom-distance__unit">km</text>
								</view>
							</view>
							<view class="pref-custom-slider">
								<slider
									class="pref-custom-slider__control"
									:min="10"
									:max="500"
									:step="10"
									:value="customSliderValue"
									activeColor="#1E4D3B"
									backgroundColor="#E3ECE6"
									block-color="#1E4D3B"
									:block-size="18"
									@changing="onCustomDistanceSliderChange"
									@change="onCustomDistanceSliderChange"
								/>
								<view class="pref-custom-slider__scale">
									<text>10 km</text>
									<text>500 km</text>
								</view>
							</view>
						</view>
					</view>
				</view>
			</view>

			<!-- 卡片 04：更在意什么（权重滑块 + Info 气泡说明） -->
			<view class="pref-card pref-card--weights">
				<view class="pref-card__head">
					<view class="pref-card__title-group">
						<text class="pref-card__title">更在意什么</text>
						<view class="pref-info-anchor" @click.stop>
							<button
								class="pref-info-btn"
								aria-label="查看权重分配规则"
								:aria-expanded="weightInfoOpen"
								@click="weightInfoOpen = !weightInfoOpen"
							>
								<text class="pref-info-btn__text">说明</text>
							</button>
							<view v-if="weightInfoOpen" class="pref-info-popover" role="tooltip">
								<text class="pref-info-popover__title">推荐权重说明</text>
								<text class="pref-info-popover__copy">
									兴趣匹配固定占 30%，其余 70% 按以下五项关注度比例动态分配；调至 0 表示暂不侧重该项。
								</text>
							</view>
						</view>
					</view>

					<button class="pref-restore-btn" @click="resetWeights">
						<text>恢复默认</text>
					</button>
				</view>

				<view class="pref-weights">
					<view v-for="factor in FOCUS_ITEMS" :key="factor.key" class="pref-weight-row">
						<view class="pref-weight-label">
							<text class="pref-weight-name">{{ factor.label }}</text>
						</view>
						<view class="pref-weight-slider-wrap">
							<slider
								class="pref-weight-slider"
								:value="form.focusWeights[factor.key]"
								:min="0"
								:max="5"
								:step="1"
								:disabled="saving"
								active-color="#1E4D36"
								background-color="#E4E8E0"
								block-color="#1E4D36"
								:block-size="16"
								@changing="setFocus(factor.key, $event)"
								@change="setFocus(factor.key, $event)"
							/>
						</view>
						<text class="pref-weight-value">{{ form.focusWeights[factor.key] }}/5</text>
					</view>
				</view>
			</view>

			<text v-if="error" class="pref-error" role="alert">{{ error }}</text>
		</view>

		<!-- 底部悬浮固定操作栏（毛玻璃 Sticky Footer） -->
		<view class="pref-sticky-footer">
			<view class="pref-sticky-footer__inner">
				<button class="pref-footer-reset" :disabled="saving" @click="resetPage">
					<text>重置</text>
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
		</view>
	</view>
</template>

<style scoped lang="scss">
.pref-page {
	box-sizing: border-box;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f7f8f9;
	color: #1d2129;
	padding-bottom: calc(184rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(184rpx + env(safe-area-inset-bottom));
}

/* 顶部导航栏 */
.pref-nav {
	position: sticky;
	top: 0;
	z-index: 30;
	box-sizing: content-box;
	display: grid;
	grid-template-columns: 88rpx minmax(0, 1fr) var(--pref-nav-space);
	align-items: center;
	gap: 8rpx;
	min-height: 92rpx;
	padding-right: 24rpx;
	padding-left: 20rpx;
	background: rgba(247, 248, 245, 0.92);
	backdrop-filter: blur(10px);
	-webkit-backdrop-filter: blur(10px);
}

.pref-nav__back {
	width: 76rpx;
	height: 76rpx;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	display: flex;
	align-items: center;
	justify-content: center;
}

.pref-nav__back:active {
	background: #f2f3f5;
}

.pref-nav__title {
	min-width: 0;
	text-align: center;
	font-size: 32rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1d2129;
}

.pref-nav__space {
	width: 100%;
	min-height: 76rpx;
}

.pref-warning {
	margin: 8rpx 32rpx 0;
	padding: 16rpx 20rpx;
	border-radius: 20rpx;
	background: #fdf3e7;
	color: #9a5b13;
	font-size: 24rpx;
	line-height: 1.5;
}

/* Hero 引导区 */
.pref-hero {
	position: relative;
	margin: 8rpx 32rpx 28rpx;
	min-height: 176rpx;
	border-radius: 32rpx;
	overflow: hidden;
	background: #f2f3f5;
	display: flex;
	align-items: center;
}

.pref-hero__art {
	position: absolute;
	top: 0;
	right: 0;
	bottom: 0;
	width: 68%;
	pointer-events: none;
}

.pref-hero__image {
	width: 100%;
	height: 100%;
	opacity: 0.78;
}

.pref-hero__fade {
	position: absolute;
	inset: 0;
	background: linear-gradient(
		90deg,
		#f2f3f5 0%,
		rgba(237, 243, 239, 0.92) 32%,
		rgba(237, 243, 239, 0.25) 72%,
		rgba(237, 243, 239, 0.08) 100%
	);
}

.pref-hero__copy {
	position: relative;
	z-index: 2;
	padding: 32rpx 36rpx;
	max-width: 78%;
}

.pref-hero__title {
	display: block;
	font-size: 40rpx;
	font-weight: 700;
	line-height: 1.3;
	color: #1d2129;
	letter-spacing: 0.4rpx;
}

.pref-hero__subtitle {
	display: block;
	margin-top: 10rpx;
	font-size: 25rpx;
	font-weight: 400;
	line-height: 1.45;
	color: #5c6b62;
}

/* 卡片容器 */
.pref-body {
	padding: 0 32rpx;
	display: flex;
	flex-direction: column;
	gap: 28rpx;
}

.pref-card {
	position: relative;
	box-sizing: border-box;
	width: 100%;
	padding: 32rpx;
	border: 1rpx solid #f0f1f3;
	border-radius: 32rpx;
	background: #ffffff;
	box-shadow: 0 6rpx 24rpx rgba(26, 36, 30, 0.04);
}

.pref-card__head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 24rpx;
}

.pref-card__title-group {
	display: flex;
	align-items: center;
	gap: 14rpx;
	min-width: 0;
}

.pref-card__badge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 44rpx;
	height: 36rpx;
	padding: 0 10rpx;
	border-radius: 10rpx;
	background: #f2f3f5;
	color: #1e4d36;
	font-size: 22rpx;
	font-weight: 700;
	line-height: 1;
	font-variant-numeric: tabular-nums;
}

.pref-card__title {
	font-size: 30rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1d2129;
}

.pref-card__side {
	flex-shrink: 0;
	font-size: 23rpx;
	font-weight: 500;
	color: #5c6b62;
	line-height: 1.3;
	transition: background-color 160ms ease, color 160ms ease;
}

.pref-card__side.is-selected {
	padding: 6rpx 16rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #1e4d36;
	font-weight: 600;
}

/* 01：12 项体验胶囊网格 */
.pref-tag-grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 16rpx;
}

.pref-tag-chip {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 10rpx;
	height: 76rpx;
	padding: 0 14rpx;
	border-radius: 20rpx;
	border: 1rpx solid #f0f1f3;
	background: #f7f8f9;
	color: #1d2129;
	transition: background-color 150ms ease, border-color 150ms ease, transform 120ms ease;
}

.pref-tag-chip:active {
	transform: scale(0.96);
}

.pref-tag-chip.is-active {
	border-color: #1e4d36;
	background: #1e4d36;
	color: #ffffff;
	box-shadow: 0 6rpx 16rpx rgba(30, 77, 54, 0.18);
}

.pref-tag-chip__label {
	font-size: 25rpx;
	font-weight: 500;
	line-height: 1;
	color: inherit;
	white-space: nowrap;
}

/* 02 & 03：预算与距离选项胶囊 */
.pref-option-grid {
	display: grid;
	gap: 14rpx;
}

.pref-option-grid--budget {
	grid-template-columns: repeat(3, minmax(0, 1fr));
}

.pref-option-grid--distance {
	grid-template-columns: repeat(3, minmax(0, 1fr));
}

.pref-option-pill {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	height: 72rpx;
	padding: 0 12rpx;
	border-radius: 20rpx;
	border: 1rpx solid #f0f1f3;
	background: #f7f8f9;
	color: #1d2129;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.25;
	white-space: nowrap;
	transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
}

.pref-option-pill:active {
	transform: scale(0.97);
}

.pref-option-pill.is-active {
	border-color: #1e4d36;
	background: #1e4d36;
	color: #ffffff;
	font-weight: 600;
	box-shadow: 0 6rpx 16rpx rgba(30, 77, 54, 0.16);
}

/* 02：预算精度分段控制器平滑展开/收起 */
.pref-segment-collapse {
	max-height: 0;
	opacity: 0;
	overflow: hidden;
	margin-top: 0;
	transition: max-height 220ms ease, opacity 180ms ease, margin-top 220ms ease;
}

.pref-segment-collapse.is-open {
	max-height: 112rpx;
	opacity: 1;
	margin-top: 22rpx;
}

.pref-segment-track {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8rpx;
	padding: 8rpx;
	border-radius: 22rpx;
	background: #f2f3f5;
}

.pref-segment-item {
	display: flex;
	align-items: center;
	justify-content: center;
	height: 64rpx;
	border-radius: 16rpx;
	color: #5c6b62;
	font-size: 24rpx;
	font-weight: 500;
	transition: background-color 160ms ease, color 160ms ease, box-shadow 160ms ease;
}

.pref-segment-item.is-active {
	background: #ffffff;
	color: #1e4d36;
	font-weight: 600;
	box-shadow: 0 4rpx 12rpx rgba(26, 36, 30, 0.08);
}

/* 03：轻量浅绿出发地条 */
.pref-origin-bar {
	margin-top: 22rpx;
	padding: 20rpx 24rpx;
	border-radius: 20rpx;
	background: #f2f3f5;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
}

.pref-origin-bar__left {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 12rpx;
}

.pref-origin-bar__text {
	min-width: 0;
	font-size: 25rpx;
	font-weight: 500;
	color: #1d2129;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.pref-origin-bar__action {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
}

.pref-origin-bar__action-text {
	font-size: 24rpx;
	font-weight: 600;
	color: #1e4d36;
}

.pref-origin-drawer {
	margin-top: 16rpx;
	padding-top: 16rpx;
	border-top: 1rpx solid #f0f1f3;
}

.pref-origin-list {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}

.pref-origin-chip {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	padding: 12rpx 22rpx;
	border-radius: 16rpx;
	border: 1rpx solid #f0f1f3;
	background: #f7f8f9;
	color: #1d2129;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.3;
}

.pref-origin-chip--gps {
	border-color: rgba(30, 77, 54, 0.24);
	background: #f2f3f5;
	color: #1e4d36;
	font-weight: 600;
}

.pref-origin-chip.is-active {
	border-color: #1e4d36;
	background: #1e4d36;
	color: #ffffff;
}

/* 04：权重滑块与 Info 气泡说明 */
.pref-card--weights {
	overflow: visible;
}

.pref-info-anchor {
	position: relative;
	display: inline-flex;
	align-items: center;
}

.pref-info-btn {
	width: auto;
	height: 42rpx;
	margin: 0;
	padding: 0 16rpx;
	border: 0;
	border-radius: 999rpx;
	background: #f2f3f5;
	display: inline-flex;
	align-items: center;
	justify-content: center;
}

.pref-info-btn:active {
	background: #f2f3f5;
}

.pref-info-popover {
	position: absolute;
	top: calc(100% + 12rpx);
	left: -120rpx;
	z-index: 25;
	width: 460rpx;
	padding: 20rpx 24rpx;
	border: 1rpx solid #f0f1f3;
	border-radius: 20rpx;
	background: #ffffff;
	box-shadow: 0 14rpx 36rpx rgba(26, 36, 30, 0.14);
}

.pref-info-popover__title {
	display: block;
	font-size: 24rpx;
	font-weight: 700;
	color: #1d2129;
	margin-bottom: 6rpx;
}

.pref-info-popover__copy {
	display: block;
	font-size: 23rpx;
	line-height: 1.55;
	color: #5c6b62;
}

.pref-restore-btn {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
	margin: 0;
	padding: 10rpx 18rpx;
	border-radius: 999rpx;
	border: 1rpx solid rgba(30, 77, 54, 0.14);
	background: #f2f3f5;
	color: #1e4d36;
	font-size: 23rpx;
	font-weight: 600;
	line-height: 1;
}

.pref-restore-btn:active {
	opacity: 0.8;
}

.pref-weights {
	display: flex;
	flex-direction: column;
	gap: 18rpx;
}

.pref-weight-row {
	display: grid;
	grid-template-columns: 164rpx minmax(0, 1fr) 64rpx;
	align-items: center;
	column-gap: 14rpx;
	min-height: 60rpx;
}

.pref-weight-label {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
}

.pref-weight-name {
	font-size: 26rpx;
	font-weight: 500;
	color: #1d2129;
	line-height: 1.3;
	white-space: nowrap;
}

.pref-weight-slider-wrap {
	min-width: 0;
	padding: 0 8rpx;
}

.pref-weight-slider {
	width: 100%;
	margin: 0;
}

.pref-weight-value {
	text-align: right;
	font-size: 24rpx;
	font-weight: 600;
	color: #1e4d36;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.pref-error {
	display: block;
	padding: 0 8rpx;
	font-size: 24rpx;
	color: #b94937;
	line-height: 1.5;
}

/* 底部悬浮固定操作栏（毛玻璃 Sticky Footer） */
.pref-sticky-footer {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 40;
	max-width: 750rpx;
	margin: 0 auto;
	background: rgba(255, 255, 255, 0.88);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	border-top: 1rpx solid #f0f1f3;
	box-shadow: 0 -6rpx 24rpx rgba(26, 36, 30, 0.05);
}

.pref-sticky-footer__inner {
	display: flex;
	align-items: center;
	gap: 20rpx;
	padding: 20rpx 32rpx;
	padding-bottom: calc(20rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(20rpx + env(safe-area-inset-bottom));
}

.pref-footer-reset,
.pref-footer-save {
	box-sizing: border-box;
	height: 88rpx;
	margin: 0;
	border-radius: 24rpx;
	font-size: 28rpx;
	font-weight: 600;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 140ms ease, opacity 140ms ease;
}

.pref-footer-reset {
	flex: 0.72;
	gap: 8rpx;
	border: 1rpx solid #dde2da;
	background: #ffffff;
	color: #1e4d36;
}

.pref-footer-reset:active:not([disabled]) {
	background: #f2f3f5;
	transform: scale(0.98);
}

.pref-footer-save {
	flex: 1.65;
	border: 0;
	background: #1e4d36;
	color: #ffffff;
	box-shadow: 0 8rpx 20rpx rgba(30, 77, 54, 0.22);
}

.pref-footer-save:active:not([disabled]) {
	transform: scale(0.985);
	opacity: 0.94;
}

.pref-footer-reset[disabled],
.pref-footer-save[disabled] {
	opacity: 0.55;
}

.pref-nav__back-glyph {
	font-size: 44rpx;
	line-height: 1;
	color: #1d2129;
	font-weight: 400;
}

.pref-info-btn__text {
	font-size: 22rpx;
	line-height: 1;
	color: #1e4d36;
	font-weight: 500;
	white-space: nowrap;
}

.pref-distance-pill {
	border: 0;
	background: #f4f6f5;
	color: #2b3b31;
	font-variant-numeric: tabular-nums;
	box-shadow: none;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease,
		color var(--dur-fast, 150ms) ease;
}

.pref-distance-pill:active {
	transform: scale(0.97);
}

.pref-distance-pill.is-active {
	border: 0;
	background: #1e4d3b;
	color: #ffffff;
	font-weight: 600;
	box-shadow: none;
}

.pref-custom-collapse {
	max-height: 0;
	opacity: 0;
	overflow: hidden;
	transition:
		max-height var(--dur-base, 260ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		opacity var(--dur-fast, 150ms) ease;
}

.pref-custom-collapse.is-open {
	max-height: 360rpx;
	opacity: 1;
}

.pref-custom-collapse__inner {
	min-height: 0;
	overflow: hidden;
}

@supports (grid-template-rows: 0fr) {
	.pref-custom-collapse {
		display: grid;
		grid-template-rows: 0fr;
		max-height: none;
		transition:
			grid-template-rows var(--dur-base, 260ms)
				var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
			opacity var(--dur-fast, 150ms) ease;
	}
	.pref-custom-collapse.is-open {
		grid-template-rows: 1fr;
		max-height: none;
	}
}

.pref-custom-distance {
	margin-top: 20rpx;
	padding: 20rpx 22rpx 16rpx;
	border-radius: 20rpx;
	border: 0;
	background: #f4f7f5;
	display: flex;
	flex-direction: column;
	gap: 14rpx;
}

.pref-custom-distance__row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
}

.pref-custom-distance__label {
	font-size: 25rpx;
	font-weight: 600;
	color: #1d2129;
	line-height: 1.3;
	flex-shrink: 0;
}

.pref-custom-distance__box {
	width: 210rpx;
	height: 68rpx;
	padding: 0 20rpx;
	box-sizing: border-box;
	border-radius: 16rpx;
	border: 1.5rpx solid #dde6e0;
	background: #ffffff;
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8rpx;
	transition:
		border-color var(--dur-fast, 150ms) ease,
		box-shadow var(--dur-fast, 150ms) ease;
}

.pref-custom-distance__box.is-focused {
	border-color: #1e4d3b;
	box-shadow: 0 0 0 4rpx rgba(30, 77, 59, 0.1);
}

.pref-custom-distance__input {
	flex: 1;
	min-width: 0;
	height: 100%;
	text-align: right;
	font-size: 28rpx;
	font-weight: 700;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
}

.pref-custom-distance__placeholder {
	color: #a1afa6;
	font-weight: 400;
	font-size: 25rpx;
}

.pref-custom-distance__unit {
	font-size: 23rpx;
	font-weight: 500;
	color: #6b7a71;
	flex-shrink: 0;
}

.pref-custom-slider {
	display: flex;
	flex-direction: column;
	gap: 4rpx;
}

.pref-custom-slider__control {
	margin: 0 6rpx;
}

.pref-custom-slider__scale {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-size: 20rpx;
	color: #829288;
	font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
	.pref-distance-pill,
	.pref-custom-collapse,
	.pref-custom-distance__box {
		transition: none !important;
	}
}

.pref-nav__back::after,
.pref-info-btn::after,
.pref-restore-btn::after,
.pref-footer-reset::after,
.pref-footer-save::after {
	border: 0;
}
</style>
