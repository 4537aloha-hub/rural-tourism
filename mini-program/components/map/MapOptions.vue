<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Village, Recommendation } from '../../types/tourism';
import type { Coordinates } from '../../utils/location';
import {
	PROVINCE_NAMES,
	getCitiesByProvince,
	shortProvinceLabel,
	type CityOrigin,
} from '../../utils/regionCatalog';
import LucideIcon from '../LucideIcon.vue';

const props = withDefaults(
	defineProps<{
		visible?: boolean;
		batch: { page: number; total: number; loading: boolean; hasMore: boolean; error: string };
		count: number;
		pinCount: number;
		originLabel: string;
		locationNote: string;
		hasOrigin: boolean;
		locating: boolean;
		recommending: boolean;
		recommendationNote: string;
		selectedVillage?: Village;
		selectedScore?: Recommendation;
		selectedDistance: number | null;
		selectedLocated: boolean;
		sortMode?: 'default' | 'distance';
		detectedProvince?: string;
		originCoordinates?: Coordinates | null;
	}>(),
	{
		visible: false,
		sortMode: 'default',
		detectedProvince: '',
		originCoordinates: null,
	},
);

const emit = defineEmits<{
	close: [];
	refresh: [];
	locate: [];
	clear: [];
	generate: [];
	previous: [];
	next: [];
	retry: [];
	sort: [mode: 'default' | 'distance'];
	sample: [event: { detail: { value: number | string } }];
	selectOrigin: [city: CityOrigin];
	open: [id: number];
}>();

const rendered = ref(props.visible);
const sheetOpen = ref(props.visible);
const panelView = ref<'main' | 'origin'>('main');
const activeProvince = ref('');
const showProvinceSwitcher = ref(false);
let animTimer: ReturnType<typeof setTimeout> | undefined;

function clearAnimTimer() {
	if (animTimer !== undefined) {
		clearTimeout(animTimer);
		animTimer = undefined;
	}
}

watch(
	() => props.visible,
	(next) => {
		clearAnimTimer();
		if (next) {
			panelView.value = 'main';
			rendered.value = true;
			// 下一帧触发进入动画：遮罩平滑淡入、底部面板自 translateY(100%) 顺滑上滑
			animTimer = setTimeout(() => {
				animTimer = undefined;
				sheetOpen.value = true;
			}, 20);
		} else {
			sheetOpen.value = false;
			// 等待 300ms 向下滑出动画完成后再卸载节点
			animTimer = setTimeout(() => {
				animTimer = undefined;
				rendered.value = false;
				panelView.value = 'main';
			}, 300);
		}
	},
	{ flush: 'sync' },
);

onUnmounted(clearAnimTimer);

watch(
	() => props.detectedProvince,
	(nextProvince) => {
		if (nextProvince && !showProvinceSwitcher.value) {
			activeProvince.value = nextProvince;
		}
	},
	{ immediate: true },
);

const displayOriginStatus = computed(() => {
	if (!props.hasOrigin) return '未设置';
	return (
		props.originLabel
			.replace(' · 示例出发地', '')
			.replace(' · 出发地', '')
			.replace('（仅本页）', '')
			.trim() || '已设置'
	);
});

const effectiveProvince = computed(() => activeProvince.value || props.detectedProvince || '浙江省');

const provinceChoices = computed(() => {
	const list = [...PROVINCE_NAMES];
	if (props.detectedProvince) {
		const idx = list.indexOf(props.detectedProvince);
		if (idx > 0) {
			list.splice(idx, 1);
			list.unshift(props.detectedProvince);
		}
	}
	return list;
});

const originChoices = computed(() =>
	getCitiesByProvince(
		effectiveProvince.value === 'ALL' ? '' : effectiveProvince.value,
		props.originCoordinates,
	),
);

function chooseSort(mode: 'default' | 'distance') {
	emit('sort', mode);
	emit('close');
}

function openOriginPicker() {
	if (props.detectedProvince) {
		activeProvince.value = props.detectedProvince;
		showProvinceSwitcher.value = false;
	} else {
		activeProvince.value = '浙江省';
		showProvinceSwitcher.value = true;
	}
	panelView.value = 'origin';
}

function chooseOriginCity(item: CityOrigin) {
	emit('selectOrigin', item);
	panelView.value = 'main';
	emit('close');
}

function selectProvince(province: string) {
	activeProvince.value = province;
}
</script>

<template>
	<view
		v-if="rendered"
		class="map-options-mask"
		:class="{ 'is-open': sheetOpen }"
		@click="emit('close')"
	>
		<view
			class="map-options"
			:class="{ 'is-open': sheetOpen }"
			role="dialog"
			aria-label="排序与出发地"
			@click.stop
		>
			<view class="map-options-handle" aria-hidden="true" />

			<!-- 主视图：排序与出发地 -->
			<template v-if="panelView === 'main'">
				<view class="map-options-heading">
					<text class="map-options-heading__title">排序与出发地</text>
					<button
						class="map-options-close"
						aria-label="关闭地图设置"
						@click="emit('close')"
					>
						关闭
					</button>
				</view>

				<!-- 排序方式 -->
				<view class="map-options-section">
					<text class="map-options-label">排序方式</text>
					<view class="map-sort-grid">
						<button
							class="map-sort-option"
							:class="{ 'is-selected': sortMode === 'default' }"
							:aria-pressed="sortMode === 'default'"
							@click="chooseSort('default')"
						>
							<text class="map-sort-option__text">综合排序</text>
							<LucideIcon
								v-if="sortMode === 'default'"
								name="check"
								:size="30"
								color="#1E4D36"
								:stroke-width="1.75"
							/>
						</button>

						<button
							class="map-sort-option"
							:class="{ 'is-selected': sortMode === 'distance' }"
							:aria-pressed="sortMode === 'distance'"
							@click="chooseSort('distance')"
						>
							<text class="map-sort-option__text">距离最近</text>
							<LucideIcon
								v-if="sortMode === 'distance'"
								name="check"
								:size="30"
								color="#1E4D36"
								:stroke-width="1.75"
							/>
						</button>
					</view>
				</view>

				<!-- 出发地 -->
				<view class="map-options-section map-options-section--origin">
					<view class="map-origin-head">
						<text class="map-options-label">出发地</text>
						<view class="map-origin-status">
							<text
								class="map-origin-status__text"
								:class="{ 'is-set': hasOrigin }"
							>
								{{ displayOriginStatus }}
							</text>
							<button
								v-if="hasOrigin"
								class="map-origin-clear"
								@click="emit('clear')"
							>
								清除
							</button>
						</view>
					</view>

					<view class="map-origin-actions">
						<button
							class="map-origin-btn"
							:loading="locating"
							:disabled="locating"
							@click="emit('locate')"
						>
							<LucideIcon name="locate-fixed" :size="30" color="#1E4D36" />
							<text>{{ locating ? '定位中…' : '使用当前位置' }}</text>
						</button>

						<button
							class="map-origin-btn"
							aria-label="选择出发地城市"
							@click="openOriginPicker"
						>
							<LucideIcon name="map-pin" :size="30" color="#1E4D36" />
							<text>选择出发地</text>
						</button>
					</view>
				</view>
			</template>

			<!-- 子视图：弹层内按实时定位省份筛选选择城市，支持切换其他省份兜底 -->
			<template v-else>
				<view class="map-options-heading">
					<view class="map-options-heading__left">
						<button
							class="map-options-back"
							aria-label="返回排序与出发地"
							@click="panelView = 'main'"
						>
							<LucideIcon name="arrow-left" :size="34" color="#1A241E" />
						</button>
						<text class="map-options-heading__title">选择出发地</text>
					</view>
					<button
						class="map-options-close"
						aria-label="关闭地图设置"
						@click="emit('close')"
					>
						关闭
					</button>
				</view>

				<view class="map-province-bar">
					<view class="map-province-bar__info">
						<LucideIcon name="locate-fixed" :size="24" color="#1E4D36" />
						<text class="map-province-bar__text">
							{{
								detectedProvince
									? activeProvince === detectedProvince
										? `当前定位省份：${detectedProvince}`
										: `当前查看：${effectiveProvince === 'ALL' ? '全部城市' : effectiveProvince}（定位在${shortProvinceLabel(detectedProvince)}）`
									: `当前查看：${effectiveProvince === 'ALL' ? '全部城市' : effectiveProvince}`
							}}
						</text>
					</view>
					<button
						class="map-province-toggle"
						@click="showProvinceSwitcher = !showProvinceSwitcher"
					>
						{{ showProvinceSwitcher ? '收起省份' : '切换省份' }}
					</button>
				</view>

				<scroll-view
					v-if="showProvinceSwitcher"
					scroll-x
					class="map-province-scroll"
					:show-scrollbar="false"
				>
					<view class="map-province-pills">
						<button
							class="map-province-pill"
							:class="{ 'is-selected': effectiveProvince === 'ALL' }"
							@click="selectProvince('ALL')"
						>
							全部
						</button>
						<button
							v-for="province in provinceChoices"
							:key="province"
							class="map-province-pill"
							:class="{ 'is-selected': effectiveProvince === province }"
							@click="selectProvince(province)"
						>
							{{ shortProvinceLabel(province) }}
						</button>
					</view>
				</scroll-view>

				<scroll-view scroll-y class="map-city-scroll">
					<view class="map-city-grid">
						<button
							v-for="item in originChoices"
							:key="item.id"
							class="map-city-option"
							:class="{ 'is-selected': hasOrigin && displayOriginStatus === item.city }"
							:aria-pressed="hasOrigin && displayOriginStatus === item.city"
							@click="chooseOriginCity(item)"
						>
							<view class="map-city-option__left">
								<LucideIcon
									name="map-pin"
									:size="28"
									:color="
										hasOrigin && displayOriginStatus === item.city
											? '#1E4D36'
											: '#5C6B62'
									"
								/>
								<text class="map-city-option__name">{{ item.city }}</text>
							</view>
							<LucideIcon
								v-if="hasOrigin && displayOriginStatus === item.city"
								name="check"
								:size="28"
								color="#1E4D36"
								:stroke-width="1.75"
							/>
						</button>
					</view>
				</scroll-view>
			</template>
		</view>
	</view>
</template>

<style scoped lang="scss">
.map-options-mask {
	position: fixed;
	inset: 0;
	z-index: 1200;
	display: flex;
	align-items: flex-end;
	justify-content: center;
	background: rgba(26, 36, 30, 0);
	transition: background-color 280ms ease;
}

.map-options-mask.is-open {
	background: rgba(26, 36, 30, 0.36);
}

.map-options {
	box-sizing: border-box;
	width: 100%;
	max-width: 750rpx;
	padding: 36rpx 40rpx 56rpx;
	padding-bottom: calc(56rpx + constant(safe-area-inset-bottom));
	padding-bottom: calc(56rpx + env(safe-area-inset-bottom));
	background: #ffffff;
	border-radius: 48rpx 48rpx 0 0;
	color: #1a241e;
	box-shadow: 0 -12rpx 36rpx rgba(26, 36, 30, 0.12);
	transform: translateY(100%);
	transition: transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
	will-change: transform;
}

.map-options.is-open {
	transform: translateY(0);
}

.map-options-handle {
	width: 72rpx;
	height: 8rpx;
	margin: 0 auto 28rpx;
	border-radius: 999rpx;
	background: #dcdfe6;
}

.map-options-heading {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 36rpx;
}

.map-options-heading__left {
	display: inline-flex;
	align-items: center;
	gap: 12rpx;
}

.map-options-back {
	margin: 0;
	padding: 6rpx 8rpx 6rpx 0;
	border: 0;
	background: transparent;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	line-height: 1;
	font-size: 0;
	flex-shrink: 0;
}

.map-options-back:active {
	opacity: 0.65;
}

.map-options-heading__title {
	font-size: 34rpx;
	font-weight: 700;
	line-height: 1.35;
	color: #1a241e;
}

.map-options-close {
	margin: 0;
	padding: 8rpx 4rpx 8rpx 20rpx;
	border: 0;
	background: transparent;
	color: #5c6b62;
	font-size: 26rpx;
	font-weight: 500;
	line-height: 1.3;
	flex-shrink: 0;
}

.map-options-close:active {
	color: #1e4d36;
}

.map-options-section {
	display: flex;
	flex-direction: column;
}

.map-options-section--origin {
	margin-top: 40rpx;
	padding-top: 36rpx;
	border-top: 1rpx solid #eceef2;
}

.map-options-label {
	display: block;
	font-size: 25rpx;
	font-weight: 600;
	color: #5c6b62;
	line-height: 1.4;
}

.map-sort-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 24rpx;
	margin-top: 22rpx;
}

.map-sort-option {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin: 0;
	padding: 24rpx 28rpx;
	border-radius: 24rpx;
	border: 2rpx solid transparent;
	background: #f5f6f8;
	color: #1d2129;
	font-size: 27rpx;
	font-weight: 500;
	line-height: 1.35;
	transition: background-color 140ms ease, border-color 140ms ease, transform 120ms ease;
}

.map-sort-option:active {
	transform: scale(0.98);
}

.map-sort-option.is-selected {
	border-color: #1e4d3b;
	background: #ffffff;
	color: #1e4d3b;
	font-weight: 600;
}

.map-sort-option__text {
	color: inherit;
	font-size: 27rpx;
	font-weight: inherit;
	line-height: 1.35;
}

.map-origin-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
}

.map-origin-status {
	display: inline-flex;
	align-items: center;
	gap: 14rpx;
}

.map-origin-status__text {
	font-size: 25rpx;
	font-weight: 500;
	color: #7d8a82;
}

.map-origin-status__text.is-set {
	color: #1e4d36;
	font-weight: 600;
}

.map-origin-clear {
	margin: 0;
	padding: 4rpx 14rpx;
	border: 0;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	line-height: 1.4;
}

.map-origin-actions {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 24rpx;
	margin-top: 22rpx;
}

.map-origin-picker {
	display: block;
	width: 100%;
}

.map-origin-btn {
	box-sizing: border-box;
	width: 100%;
	margin: 0;
	padding: 24rpx 28rpx;
	border-radius: 24rpx;
	border: 1rpx solid #eceef2;
	background: #ffffff;
	color: #1d2129;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1.35;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12rpx;
	transition: background-color 140ms ease, transform 120ms ease;
}

.map-origin-btn:active {
	background: #f2f3f5;
	transform: scale(0.98);
}

.map-origin-btn[disabled] {
	opacity: 0.6;
}

.map-province-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 20rpx;
	padding: 14rpx 20rpx;
	border-radius: 20rpx;
	background: #f5f6f8;
}

.map-province-bar__info {
	display: inline-flex;
	align-items: center;
	gap: 10rpx;
	min-width: 0;
	flex: 1;
}

.map-province-bar__text {
	font-size: 23rpx;
	font-weight: 500;
	color: #4e5969;
	line-height: 1.35;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.map-province-toggle {
	flex-shrink: 0;
	margin: 0;
	padding: 6rpx 16rpx;
	border: 0;
	border-radius: 999rpx;
	background: #ffffff;
	color: #1d2129;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.3;
}

.map-province-scroll {
	width: 100%;
	white-space: nowrap;
	margin-bottom: 20rpx;
}

.map-province-pills {
	display: inline-flex;
	align-items: center;
	gap: 12rpx;
	padding: 4rpx 2rpx;
}

.map-province-pill {
	flex: none;
	margin: 0;
	padding: 10rpx 22rpx;
	border: 0;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 23rpx;
	font-weight: 500;
	line-height: 1.25;
}

.map-province-pill.is-selected {
	border-color: #1e4d3b;
	background: #1e4d3b;
	color: #ffffff;
	font-weight: 600;
}

.map-city-scroll {
	max-height: 440rpx;
}

.map-city-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 20rpx;
}

.map-city-option {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin: 0;
	padding: 24rpx 28rpx;
	border-radius: 24rpx;
	border: 2rpx solid transparent;
	background: #f5f6f8;
	color: #1d2129;
	font-size: 27rpx;
	font-weight: 500;
	line-height: 1.35;
	transition: background-color 140ms ease, border-color 140ms ease, transform 120ms ease;
}

.map-city-option:active {
	transform: scale(0.98);
}

.map-city-option.is-selected {
	border-color: #1e4d3b;
	background: #ffffff;
	color: #1e4d3b;
	font-weight: 600;
}

.map-city-option__left {
	display: inline-flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
}

.map-city-option__name {
	color: inherit;
	font-size: 27rpx;
	font-weight: inherit;
	line-height: 1.35;
}

.map-options-back::after,
.map-options-close::after,
.map-sort-option::after,
.map-origin-clear::after,
.map-origin-btn::after,
.map-province-toggle::after,
.map-province-pill::after,
.map-city-option::after {
	border: 0;
}
</style>
