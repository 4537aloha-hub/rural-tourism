<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { DATA_SOURCE } from '../../api/runtime';
import PreferenceGlyph from '../../components/PreferenceGlyph.vue';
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

type PreferenceGlyphName =
	| 'leaf'
	| 'camera'
	| 'home'
	| 'food'
	| 'family'
	| 'tent'
	| 'fruit'
	| 'fish'
	| 'flower'
	| 'walk'
	| 'culture'
	| 'farm'
	| 'currency'
	| 'location'
	| 'car'
	| 'tag'
	| 'eye'
	| 'mountain'
	| 'info';
const session = useSessionStore();
const copyPreferences = (value: Preferences) => JSON.parse(JSON.stringify(value)) as Preferences;
const form = reactive<Preferences>(copyPreferences(session.preferences));
const error = ref('');
const saving = ref(false);
const originExpanded = ref(false);
const distances: (number | null)[] = [null, 20, 50, 100, 200];

const selectedOrigin = computed(() => demoOriginLabel(form.origin));
const selectedTagNames = computed(() =>
	TAGS.filter((tag) => form.tagIds.includes(tag.id)).map((tag) => tag.name),
);

const tagGlyphs: Record<string, PreferenceGlyphName> = {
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
const focusGlyphs: Record<FocusKey, PreferenceGlyphName> = {
	environment: 'leaf',
	tourism: 'mountain',
	accommodation: 'home',
	transport: 'car',
	price: 'currency',
};

function toggleTag(id: number) {
	togglePreferenceTag(form, id);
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
		Object.assign(form, copyPreferences(session.preferences));
		error.value = '';
		originExpanded.value = false;
	},
);

async function save() {
	if (saving.value) return;
	error.value = '';
	saving.value = true;
	try {
		const saved = await session.savePreferences(validatePreferences(copyPreferences(form)));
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
	<view class="preferences-page">
		<view v-if="session.storageWarning || session.remoteError" class="session-warning">
			<text v-if="session.storageWarning">{{ session.storageWarning }}</text>
			<text v-if="session.remoteError">{{ session.remoteError }}</text>
		</view>

		<view class="preference-hero">
			<image class="hero-landscape" src="/static/images/lake-village.jpg" mode="aspectFill" />
			<view class="hero-shade" />
			<view class="hero-copy">
				<text class="hero-title">这次，</text>
				<text class="hero-title">想怎样出发？</text>
				<text class="hero-subtitle">选择喜欢的，发现更合适的乡村。</text>
			</view>
		</view>

		<view class="preference-card experience-card">
			<view class="section-heading">
				<view class="section-title-wrap">
					<PreferenceGlyph name="leaf" />
					<text class="section-title">01 · 你喜欢的乡村体验</text>
				</view>
				<text class="section-note">可多选</text>
			</view>
			<view class="tag-list">
				<button
					v-for="tag in TAGS"
					:key="tag.id"
					class="tag-option"
					:class="{ selected: form.tagIds.includes(tag.id) }"
					:aria-pressed="form.tagIds.includes(tag.id)"
					@click="toggleTag(tag.id)"
				>
					<PreferenceGlyph :name="tagGlyphs[tag.name] || 'leaf'" />
					<text>{{ tag.name }}</text>
				</button>
			</view>
			<view class="hint-strip">
				<PreferenceGlyph name="leaf" />
				<text>{{
					selectedTagNames.length
						? `已选择${selectedTagNames.slice(0, 3).join('、')}${selectedTagNames.length > 3 ? '等体验' : ''}，推荐将结合这些兴趣。`
						: '选择你感兴趣的体验，系统将推荐更符合你喜好的乡村。'
				}}</text>
			</view>
		</view>

		<view class="preference-card">
			<view class="section-heading">
				<view class="section-title-wrap">
					<PreferenceGlyph name="currency" />
					<text class="section-title">02 · 人均预算</text>
				</view>
			</view>
			<view class="budget-options">
				<button
					v-for="option in BUDGET_OPTIONS"
					:key="option.label"
					class="budget-option"
					:class="{
						selected: form.budgetMin === option.min && form.budgetMax === option.max,
					}"
					:aria-pressed="form.budgetMin === option.min && form.budgetMax === option.max"
					@click="chooseBudget(option.min, option.max)"
				>
					{{ option.label }}
				</button>
			</view>
			<view class="budget-modes">
				<button
					class="mode-option"
					:class="{ selected: form.budgetMode === 'strict' }"
					:aria-pressed="form.budgetMode === 'strict'"
					@click="form.budgetMode = 'strict'"
				>
					<PreferenceGlyph name="tag" />
					<text>只看预算内</text>
				</button>
				<button
					class="mode-option"
					:class="{ selected: form.budgetMode === 'soft' }"
					:aria-pressed="form.budgetMode === 'soft'"
					@click="form.budgetMode = 'soft'"
				>
					<PreferenceGlyph name="eye" />
					<text>也看看其他价位</text>
				</button>
			</view>
			<text class="card-hint">
				严格模式会筛除预算外目的地；弹性模式保留结果，但降低价格匹配分。
			</text>
		</view>

		<view class="preference-card distance-card">
			<view class="section-heading">
				<view class="section-title-wrap">
					<PreferenceGlyph name="location" />
					<text class="section-title">03 · 愿意走多远</text>
				</view>
			</view>
			<view class="distance-options">
				<button
					v-for="distance in distances"
					:key="String(distance)"
					class="distance-option"
					:class="{ selected: form.distanceLimitKm === distance }"
					:aria-pressed="form.distanceLimitKm === distance"
					@click="chooseDistance(distance)"
				>
					{{ distance === null ? '不限距离' : `${distance} km 内` }}
				</button>
			</view>
			<view class="origin-control">
				<button class="origin-summary" @click="originExpanded = !originExpanded">
					<view class="origin-copy">
						<PreferenceGlyph name="location" />
						<text>出发地：{{ selectedOrigin }}</text>
					</view>
					<text class="origin-edit">{{ originExpanded ? '收起' : '更改' }} ›</text>
				</button>
				<view v-if="originExpanded" class="origin-picker">
					<text class="origin-caption">选择示例出发地，不会读取实时定位</text>
					<view class="origin-options">
						<button
							v-for="origin in DEMO_ORIGINS"
							:key="origin.label"
							class="origin-option"
							:class="{
								selected:
									form.origin?.longitude === origin.longitude &&
									form.origin?.latitude === origin.latitude,
							}"
							@click="chooseOrigin(origin)"
						>
							{{ origin.label }}
						</button>
						<button
							class="origin-option"
							:class="{ selected: form.origin === null }"
							@click="chooseOrigin(null)"
						>
							不设出发地
						</button>
					</view>
				</view>
			</view>
			<view class="hint-strip distance-hint">
				<PreferenceGlyph name="car" />
				<text>根据所选示例出发地筛选周边乡村；无法计算的距离按原规则处理。</text>
			</view>
		</view>

		<view class="preference-card weights-card">
			<view class="section-heading">
				<view class="section-title-wrap">
					<PreferenceGlyph name="mountain" />
					<text class="section-title">04 · 更在意什么</text>
				</view>
				<button class="reset-weights" :disabled="saving" @click="resetWeights">
					恢复默认
				</button>
			</view>
			<view class="weight-list">
				<view v-for="factor in FOCUS_ITEMS" :key="factor.key" class="weight-row">
					<PreferenceGlyph :name="focusGlyphs[factor.key]" />
					<text class="weight-label">{{ factor.label }}</text>
					<slider
						class="weight-slider"
						:value="form.focusWeights[factor.key]"
						:min="0"
						:max="5"
						:step="1"
						:disabled="saving"
						active-color="#78916f"
						background-color="#e2e5dc"
						block-color="#78916f"
						:block-size="20"
						@changing="setFocus(factor.key, $event)"
						@change="setFocus(factor.key, $event)"
					/>
					<text class="weight-value">{{ form.focusWeights[factor.key] }} / 5</text>
				</view>
			</view>
			<view class="hint-strip weight-hint">
				<PreferenceGlyph name="info" />
				<text>兴趣匹配固定占 30%，其余 70% 按以上五项关注权重分配。</text>
			</view>
		</view>
	</view>

	<view class="preference-footer">
		<text v-if="error" class="save-error" role="alert">{{ error }}</text>
		<view class="footer-actions">
			<button class="reset-page-button" :disabled="saving" @click="resetPage">
				重置本页
			</button>
			<button class="save-button" :disabled="saving" :loading="saving" @click="save">
				保存并查看推荐
			</button>
		</view>
		<text class="footer-hint">
			{{
				DATA_SOURCE === 'api'
					? '偏好保存到当前账号；重置后需保存才会生效。'
					: '演示模式保存在本机；重置后需保存才会生效。'
			}}
		</text>
	</view>
</template>

<style scoped lang="scss">
@use '../../styles/tokens' as t;

.preferences-page {
	box-sizing: border-box;
	width: 100%;
	max-width: 100%;
	min-height: 100vh;
	padding: 0 24rpx calc(154rpx + env(safe-area-inset-bottom));
	overflow-x: hidden;
	background: t.$color-page;
	color: t.$color-text;
}
.session-warning {
	display: flex;
	flex-direction: column;
	gap: 6rpx;
	margin: 16rpx 0 0;
	padding: 12rpx 16rpx;
	border: 1rpx solid #e9d8b4;
	border-radius: 12rpx;
	background: #fbf5e9;
	color: t.$color-warning;
	font-size: 21rpx;
	line-height: 1.5;
	word-break: break-word;
}
.preference-hero {
	position: relative;
	width: calc(100% + 48rpx);
	height: 220rpx;
	margin: 0 -24rpx 22rpx;
	overflow: hidden;
	background: #edf0e5;
}
.hero-landscape,
.hero-shade {
	position: absolute;
	top: 0;
	right: 0;
	bottom: 0;
	left: 0;
	width: 100%;
	height: 100%;
}
.hero-landscape {
	opacity: 1;
}
.hero-shade {
	background:
		linear-gradient(0deg, rgba(247, 247, 239, 0.3), transparent 32%),
		linear-gradient(
			90deg,
			rgba(247, 247, 239, 0.98) 0%,
			rgba(247, 247, 239, 0.9) 28%,
			rgba(247, 247, 239, 0.58) 52%,
			rgba(247, 247, 239, 0.08) 86%,
			transparent 100%
		);
}
.hero-copy {
	position: absolute;
	left: 42rpx;
	top: 14rpx;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
}
.hero-title {
	color: #173e2c;
	font-family: Georgia, 'Songti SC', STSong, serif;
	font-size: 62rpx;
	font-weight: 700;
	line-height: 1.12;
}
.hero-subtitle {
	margin-top: 12rpx;
	color: t.$color-text-secondary;
	font-size: 25rpx;
	line-height: 1.5;
}
.preference-card {
	box-sizing: border-box;
	width: 100%;
	min-width: 0;
	margin: 0 0 20rpx;
	padding: 30rpx 28rpx;
	border: 1rpx solid t.$color-border;
	border-radius: 26rpx;
	background: t.$color-surface;
}
.section-heading,
.section-title-wrap {
	display: flex;
	align-items: center;
}
.section-heading {
	justify-content: space-between;
	min-height: 46rpx;
	margin-bottom: 20rpx;
}
.section-title-wrap {
	min-width: 0;
	gap: 12rpx;
	color: t.$color-primary;
}
.section-title-wrap .preference-glyph {
	width: 40rpx;
	height: 40rpx;
	flex-basis: 40rpx;
}
.section-title {
	color: #173e2c;
	font-size: 33rpx;
	font-weight: 650;
	line-height: 1.35;
}
.section-note {
	flex-shrink: 0;
	color: t.$color-text-muted;
	font-size: 22rpx;
}
.tag-list {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 14rpx 12rpx;
}
.tag-option,
.budget-option,
.distance-option,
.mode-option,
.origin-option {
	box-sizing: border-box;
	margin: 0;
	border: 1rpx solid transparent;
	background: #f1f1ea;
	color: #3d5145;
}
.tag-option::after,
.budget-option::after,
.distance-option::after,
.mode-option::after,
.origin-option::after,
.reset-weights::after,
.origin-summary::after,
.reset-page-button::after,
.save-button::after {
	border: 0;
}
.tag-option {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 7rpx;
	width: 100%;
	min-width: 0;
	min-height: 64rpx;
	padding: 4rpx 4rpx;
	border-radius: 18rpx;
	font-size: 25rpx;
	line-height: 1.25;
}
.tag-option .preference-glyph {
	width: 34rpx;
	height: 34rpx;
	flex-basis: 34rpx;
}
.tag-option.selected,
.budget-option.selected,
.distance-option.selected {
	border-color: t.$color-primary;
	background: t.$color-primary;
	color: #fffef9;
}
.tag-option.selected .preference-glyph {
	color: #fffef9;
}
.hint-strip {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-height: 56rpx;
	margin-top: 18rpx;
	padding: 10rpx 16rpx;
	border-radius: 13rpx;
	background: #eff3e8;
	color: #5d725d;
	font-size: 23rpx;
	line-height: 1.45;
}
.hint-strip .preference-glyph {
	width: 34rpx;
	height: 34rpx;
	flex-basis: 34rpx;
	color: t.$color-sage;
}
.budget-options {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
}
.budget-option {
	width: calc((100% - 24rpx) / 3);
	min-width: 0;
	height: 62rpx;
	padding: 0 8rpx;
	border-radius: 16rpx;
	font-size: 25rpx;
	line-height: 62rpx;
	white-space: nowrap;
}
.budget-modes {
	display: flex;
	gap: 12rpx;
	margin-top: 20rpx;
}
.mode-option {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	flex: 1;
	min-width: 0;
	min-height: 62rpx;
	padding: 6rpx 10rpx;
	border-color: #e7e9e0;
	border-radius: 16rpx;
	background: #f5f5ef;
	color: t.$color-text-muted;
	font-size: 24rpx;
	line-height: 1.3;
}
.mode-option .preference-glyph {
	width: 32rpx;
	height: 32rpx;
	flex-basis: 32rpx;
}
.mode-option.selected {
	border-color: #91a78b;
	background: #fffef9;
	color: t.$color-primary;
}
.card-hint {
	display: block;
	margin: 16rpx 2rpx 0;
	color: t.$color-text-secondary;
	font-size: 23rpx;
	line-height: 1.55;
}
.distance-options {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 8rpx;
}
.distance-option {
	width: 100%;
	min-width: 0;
	height: 58rpx;
	padding: 0 2rpx;
	border-radius: 15rpx;
	font-size: 21rpx;
	line-height: 58rpx;
	white-space: nowrap;
}
.origin-control {
	margin-top: 8rpx;
}
.origin-summary {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	min-height: 44rpx;
	margin: 0;
	padding: 0 3rpx;
	border: 0;
	background: transparent;
	color: t.$color-text-secondary;
	text-align: left;
}
.origin-copy {
	display: flex;
	align-items: center;
	min-width: 0;
	gap: 8rpx;
	font-size: 22rpx;
}
.origin-copy .preference-glyph {
	width: 30rpx;
	height: 30rpx;
	flex-basis: 30rpx;
	color: t.$color-sage;
}
.origin-edit {
	flex-shrink: 0;
	margin-left: 8rpx;
	color: t.$color-primary;
	font-size: 22rpx;
}
.origin-picker {
	margin-top: 4rpx;
	padding: 14rpx 14rpx 12rpx;
	border-radius: 13rpx;
	background: #f4f5ef;
}
.origin-caption {
	display: block;
	margin-bottom: 10rpx;
	color: t.$color-text-muted;
	font-size: 21rpx;
}
.origin-options {
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx;
}
.origin-option {
	min-height: 44rpx;
	padding: 6rpx 12rpx;
	border-radius: 12rpx;
	font-size: 21rpx;
}
.origin-option.selected {
	border-color: #90a58a;
	background: #eaf0e4;
	color: t.$color-primary;
}
.distance-hint {
	min-height: 48rpx;
	margin-top: 8rpx;
	padding-top: 8rpx;
	padding-bottom: 8rpx;
	font-size: 21rpx;
}
.reset-weights {
	flex-shrink: 0;
	margin: 0;
	min-height: 44rpx;
	padding: 6rpx 12rpx;
	border: 0;
	border-radius: 10rpx;
	background: #eff2e8;
	color: t.$color-primary;
	font-size: 21rpx;
}
.reset-weights[disabled] {
	opacity: 0.5;
}
.weight-list {
	display: flex;
	flex-direction: column;
	gap: 8rpx;
}
.weight-row {
	display: grid;
	grid-template-columns: 36rpx 108rpx minmax(0, 1fr) 58rpx;
	align-items: center;
	min-width: 0;
	min-height: 56rpx;
	column-gap: 9rpx;
	color: t.$color-primary;
}
.weight-row .preference-glyph {
	width: 34rpx;
	height: 34rpx;
	flex-basis: 34rpx;
}
.weight-label {
	width: 108rpx;
	flex: 0 0 108rpx;
	color: t.$color-text;
	font-size: 23rpx;
	white-space: nowrap;
}
.weight-slider {
	display: block;
	width: 100%;
	min-width: 0;
	box-sizing: border-box;
	height: 56rpx;
	margin: 0;
	padding: 0;
}
.weight-value {
	width: 58rpx;
	color: t.$color-text-secondary;
	font-size: 21rpx;
	text-align: right;
	font-variant-numeric: tabular-nums;
}
.weight-hint {
	margin-top: 12rpx;
}
.weight-hint .preference-glyph {
	color: t.$color-sage;
}
.preference-footer {
	position: fixed;
	z-index: 20;
	left: 0;
	right: 0;
	bottom: 0;
	box-sizing: border-box;
	width: auto;
	padding: 10rpx 24rpx calc(12rpx + env(safe-area-inset-bottom));
	border-top: 1rpx solid rgba(227, 231, 220, 0.9);
	background: rgba(247, 247, 239, 0.98);
}
.footer-actions {
	display: flex;
	gap: 12rpx;
}
.reset-page-button,
.save-button {
	box-sizing: border-box;
	height: 72rpx;
	margin: 0;
	padding: 0 12rpx;
	border: 0;
	border-radius: 16rpx;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 72rpx;
}
.reset-page-button {
	flex: 0.75;
	background: #e9ede3;
	color: t.$color-primary;
}
.save-button {
	flex: 1.25;
	background: t.$color-primary;
	color: #fffef9;
}
.save-button[disabled],
.reset-page-button[disabled] {
	opacity: 0.56;
}
.footer-hint {
	display: block;
	margin-top: 8rpx;
	color: t.$color-text-muted;
	font-size: 21rpx;
	line-height: 1.3;
	text-align: center;
}
.save-error {
	display: block;
	margin: 0 0 10rpx;
	color: t.$color-error;
	font-size: 22rpx;
	line-height: 1.4;
}
@media screen and (max-width: 360px) {
	.preferences-page {
		padding-right: 18rpx;
		padding-left: 18rpx;
	}
	.preference-hero {
		width: calc(100% + 36rpx);
		margin-right: -18rpx;
		margin-left: -18rpx;
	}
	.tag-list {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.budget-option {
		font-size: 22rpx;
	}
	.distance-options {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
	.distance-option {
		font-size: 22rpx;
	}
	.weight-label {
		width: 96rpx;
		flex-basis: 96rpx;
		font-size: 22rpx;
	}
	.weight-row {
		grid-template-columns: 36rpx 96rpx minmax(0, 1fr) 54rpx;
	}
	.weight-value {
		width: 54rpx;
		flex-basis: 54rpx;
		font-size: 20rpx;
	}
}
</style>
