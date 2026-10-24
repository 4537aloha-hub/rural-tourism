<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
const { onShow, onHide } = lifecycle;
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import { tourismApi } from '../../api/tourism';
import { useSessionStore } from '../../stores/session';
import { DEMO_ORIGINS } from '../../config/tourism';
import { openVillage } from '../../utils/navigation';
import { locate, type Coordinates } from '../../utils/location';
import { realVillage } from '../../utils/scoreDisplay';
import { villageMapFeedback } from '../../utils/pageFeedback';
import { createPagedList, uniqueLocated } from '../../utils/pagedList';
import { isRequestCancelled, PAGE_SNAPSHOT_TTL_MS } from '../../utils/requestContext';
import { distanceKm as straightLineDistanceKm } from '../../mock/recommendation';
import type { Village, Recommendation } from '../../types/tourism';
const pager = createPagedList<Village>(
	(page, size) => tourismApi.villagesPage(page, size),
	20,
	false,
);
const pageState = pager.state;
const villages = computed(() => pageState.items);
const session = useSessionStore(),
	recommendations = ref<Recommendation[]>([]),
	selected = ref<number | null>(null),
	origin = ref<Coordinates | null>(null),
	originLabel = ref('未选出发地'),
	locationNote = ref('无需定位也能浏览全部乡村。示例坐标不作为真实导航依据。'),
	locating = ref(false),
	recommending = ref(false),
	recommendationNote = ref('');
const mapFocus = ref<Coordinates | null>(null);
const loading = computed(() => pageState.loading && !villages.value.length);
const error = computed(() => (!villages.value.length ? pageState.error : ''));
let active = true;
let recommendationRun = 0,
	locationRun = 0;
watch(
	() => session.authRevision,
	() => {
		recommendationRun++;
		recommendations.value = [];
		recommendationNote.value = '';
		recommending.value = false;
	},
	{ flush: 'sync' },
);
const selectedVillage = computed(() => villages.value.find((v) => v.id === selected.value)),
	selectedScore = computed(() =>
		recommendations.value.find((v) => v.villageId === selected.value),
	);
const markers = computed(() =>
	located.value.map((v) => ({
		id: v.id,
		longitude: v.coordinates.longitude,
		latitude: v.coordinates.latitude,
		iconPath: '/static/tabs/home-active.png',
		width: 26,
		height: 26,
		callout: {
			content: `${realVillage(v) ? '' : '示例位置 · '}${v.name} · ${villageMapFeedback(v).label}`,
			color: '#fff',
			bgColor: villageMapFeedback(v).color,
			fontSize: 12,
			padding: 8,
			borderRadius: 8,
			display: 'ALWAYS' as const,
		},
	})),
);
const located = computed(() =>
	uniqueLocated(villages.value).filter(
		(v): v is Village & { coordinates: Coordinates } => v.coordinates !== null,
	),
);
const center = computed(
	() => mapFocus.value ?? origin.value ?? located.value[0]?.coordinates ?? null,
);
const ordered = computed(() => {
	const entries = villages.value.map((v) => {
		const coordinates = coordinatesFor(v.id);
		return {
			v,
			distance:
				origin.value && coordinates
					? straightLineDistanceKm(origin.value, coordinates)
					: null,
		};
	});
	return entries.sort((a, b) => {
		if (a.distance === null && b.distance !== null) return 1;
		if (a.distance !== null && b.distance === null) return -1;
		return (a.distance ?? 0) - (b.distance ?? 0) || a.v.id - b.v.id;
	});
});
const pins = computed(() => {
	if (!located.value.length) return [];
	const xs = located.value.map((v) => v.coordinates.longitude),
		ys = located.value.map((v) => v.coordinates.latitude),
		minX = Math.min(...xs),
		maxX = Math.max(...xs),
		minY = Math.min(...ys),
		maxY = Math.max(...ys);
	return located.value.map((v) => ({
		v,
		left: 10 + (80 * (v.coordinates.longitude - minX)) / (maxX - minX || 1),
		top: 12 + (70 * (maxY - v.coordinates.latitude)) / (maxY - minY || 1),
	}));
});
const selectedDistance = computed(
	() => ordered.value.find((entry) => entry.v.id === selected.value)?.distance ?? null,
);
function coordinatesFor(id: number) {
	return located.value.find((village) => village.id === id)?.coordinates ?? null;
}
function selectVillage(id: number) {
	if (!villages.value.some((village) => village.id === id)) return;
	selected.value = id;
	const coordinates = coordinatesFor(id);
	// 无坐标乡村只显示资料，不改变地图视野或借用其他乡村的位置。
	if (coordinates) mapFocus.value = coordinates;
}
function changeBatch(direction: 'previous' | 'next') {
	if (pageState.loading) return;
	selected.value = null;
	mapFocus.value = null;
	return pager[direction]();
}
async function load() {
	if (pageState.loading) return;
	selected.value = null;
	mapFocus.value = null;
	await pager.reset();
}
async function loadRecommendations() {
	if (recommending.value) return;
	recommending.value = true;
	recommendations.value = [];
	recommendationNote.value = '';
	const run = ++recommendationRun;
	const revision = session.authRevision;
	try {
		await session.ensureReady();
		if (!active || run !== recommendationRun || revision !== session.authRevision) return;
		const r = await tourismApi.recommend(session.preferences, 'recommended');
		if (active && run === recommendationRun && revision === session.authRevision) {
			recommendations.value = r.items;
			recommendationNote.value = '已生成当前偏好的推荐参考；未入选不代表生态评价为零。';
		}
	} catch (e) {
		if (active && run === recommendationRun && revision === session.authRevision)
			session.handleRemoteError?.(e);
		if (
			active &&
			run === recommendationRun &&
			revision === session.authRevision &&
			!isRequestCancelled(e)
		)
			recommendationNote.value = e instanceof Error ? e.message : '推荐暂不可用';
	} finally {
		if (active && run === recommendationRun && revision === session.authRevision)
			recommending.value = false;
	}
}
function sample(event: { detail: { value: string | number } }) {
	const item = DEMO_ORIGINS[Number(event.detail.value)];
	if (item) {
		origin.value = { longitude: item.longitude, latitude: item.latitude };
		mapFocus.value = origin.value;
		originLabel.value = item.label;
		locationNote.value = '按示例出发地计算直线距离；不代表道路里程或导航。';
	}
}
async function locateNow() {
	if (locating.value) return;
	locating.value = true;
	const run = ++locationRun;
	// #ifdef MP-WEIXIN
	const result = await locate(
		() =>
			new Promise((resolve, reject) =>
				uni.getLocation({
					type: 'gcj02',
					success: (r) => resolve({ longitude: r.longitude, latitude: r.latitude }),
					fail: reject,
				}),
			),
	);
	if (active && run === locationRun) {
		origin.value = result.coordinates;
		if (result.coordinates) mapFocus.value = result.coordinates;
		originLabel.value = result.coordinates ? '当前位置（仅本页）' : '未选出发地';
		locationNote.value = result.message;
	}
	// #endif
	// #ifndef MP-WEIXIN
	locationNote.value = '当前位置需在微信小程序中使用；网页仍可选择示例出发地和浏览列表。';
	// #endif
	if (active && run === locationRun) locating.value = false;
}
function markerTap(event: { detail: { markerId: number } }) {
	selectVillage(Number(event.detail.markerId));
}
function retryLoad() {
	if (!pageState.loading) return pageState.error ? pager.retry() : load();
}
onShow(() => {
	active = true;
	pager.resume();
	if (
		!pageState.loading &&
		(!pageState.initialized || Date.now() - pageState.receivedAt >= PAGE_SNAPSHOT_TTL_MS)
	)
		void load();
});
onHide(() => {
	active = false;
	pager.pause();
	recommendationRun++;
	locationRun++;
	recommending.value = false;
	locating.value = false;
	recommendations.value = [];
	recommendationNote.value = '';
	origin.value = null;
	mapFocus.value = selected.value === null ? null : coordinatesFor(selected.value);
	originLabel.value = '未选出发地';
	locationNote.value = '无需定位也能浏览全部乡村。';
});
lifecycle.onUnload?.(() => {
	active = false;
	pager.pause();
	recommendationRun++;
	locationRun++;
});
</script>
<template>
	<view class="page"
		><DemoNotice /><text class="eyebrow">PLACES TO SLOW DOWN</text
		><text class="page-title">远方，也可以很近。</text
		><text class="page-subtitle">点选乡村，看看那里的风景与生态。</text
		><FeedbackState
			skeleton="map"
			loading-title="正在加载乡村地图"
			:loading="loading"
			:error="error"
			:empty="!loading && !error && !villages.length"
			empty-title="暂无乡村资料"
			@action="retryLoad"
		/><template v-if="!loading && !error && villages.length">
			<view class="panel"
				><text class="status-note"
					>第 {{ pageState.page }} 批 · 本批 {{ villages.length }} / 共
					{{ pageState.total }} 个乡村；{{
						markers.length
					}}
					个有位置标记。拖动、缩放或定位只改变视图，不自动加载全库；直线距离仅在本批排序。</text
				>
				<button class="inline-action" :disabled="pageState.loading" @click="load">
					刷新首批
				</button></view
			>
			<!-- #ifdef MP-WEIXIN -->
			<map
				v-if="center"
				class="map-board"
				:longitude="center.longitude"
				:latitude="center.latitude"
				:scale="8"
				:markers="markers"
				@markertap="markerTap"
			/>
			<!-- #endif -->
			<!-- #ifndef MP-WEIXIN -->
			<view v-if="located.length" class="map-board schematic"
				><view
					v-for="pin in pins"
					:key="pin.v.id"
					class="pin"
					:style="{
						left: pin.left + '%',
						top: pin.top + '%',
						background: villageMapFeedback(pin.v).color,
					}"
					@click="selectVillage(pin.v.id)"
					><text>{{ pin.v.id }}</text></view
				><text class="map-label">坐标示意 · 微信小程序内显示地图底图</text></view
			>
			<!-- #endif -->
			<view v-if="!located.length" class="panel">未提供位置，待核实后显示乡村地图。</view>
			<view class="legend"
				><text
					v-for="item in [
						{ name: '优秀', color: '#315d44' },
						{ name: '良好', color: '#71914e' },
						{ name: '一般', color: '#b29245' },
						{ name: '较差', color: '#ac6951' },
						{ name: '差', color: '#a24b4b' },
						{ name: '不足', color: '#8c9488' },
					]"
					:key="item.name"
					:style="{ color: item.color }"
					>● {{ item.name }}</text
				></view
			>
			<view v-if="selectedVillage" class="panel selected"
				><view class="row-between"
					><text class="section-title">{{ selectedVillage.name }}</text
					><text class="section-link" @click="selected = null">收起 ×</text></view
				><text class="page-subtitle">{{ villageMapFeedback(selectedVillage).label }}</text
				><text class="muted"
					>推荐
					{{
						selectedScore
							? selectedScore.totalScore.toFixed(1) + ' 分'
							: recommendationNote
								? '本次结果未入选或资料不足'
								: '尚未生成推荐参考'
					}}
					·
					{{
						!coordinatesFor(selectedVillage.id)
							? '未提供位置'
							: selectedDistance !== null
								? '直线 ' + selectedDistance.toFixed(1) + ' km'
								: '尚未选择出发地'
					}}</text
				><button class="button" @click="openVillage(selectedVillage.id)">
					查看乡村详情 →
				</button></view
			>
			<view class="panel"
				><text class="section-title">从哪里出发</text
				><text class="page-subtitle">{{ originLabel }}</text
				><view class="controls"
					><picker :range="DEMO_ORIGINS.map((v) => v.label)" @change="sample"
						><button class="chip">选择示例出发地</button></picker
					><button
						class="chip"
						:disabled="locating"
						:loading="locating"
						@click="locateNow"
					>
						{{ locating ? '定位中…' : '使用当前位置' }}</button
					><button
						v-if="origin"
						class="chip"
						@click="
							origin = null;
							originLabel = '未选出发地';
							locationNote = '已清除本页出发地，仍可浏览全部乡村。';
						"
					>
						清除
					</button></view
				><text class="muted">{{ locationNote }}</text
				><text v-if="recommendationNote" class="muted"
					>推荐说明：{{ recommendationNote }}</text
				><button
					class="chip"
					:loading="recommending"
					:disabled="recommending"
					@click="loadRecommendations"
				>
					{{ recommending ? '正在生成…' : '生成推荐参考' }}</button
				><text class="status-note"
					>仅主动生成时请求推荐；已登录时可能保存推荐历史。</text
				></view
			><view class="section-heading"
				><text class="section-title">{{
					origin ? '本批按直线距离浏览' : '本批乡村'
				}}</text></view
			><view
				v-for="entry in ordered"
				:key="entry.v.id"
				class="map-item"
				@click="selectVillage(entry.v.id)"
				><view
					><text>{{ entry.v.name }}</text
					><text
						class="muted block"
						:style="{
							color: villageMapFeedback(entry.v).color,
						}"
						>{{ villageMapFeedback(entry.v).label }}</text
					></view
				><text class="section-link"
					>{{
						!coordinatesFor(entry.v.id)
							? '未提供位置'
							: entry.distance === null
								? '查看'
								: entry.distance.toFixed(1) + ' km'
					}}
					›</text
				></view
			>
			<view class="panel"
				><text v-if="pageState.error" class="status-note">{{ pageState.error }}</text>
				<button
					v-if="pageState.error"
					class="chip"
					:disabled="pageState.loading"
					@click="pager.retry"
				>
					重试目标批次
				</button>
				<view class="controls"
					><button
						class="chip"
						:disabled="pageState.loading || pageState.page <= 1"
						@click="changeBatch('previous')"
					>
						上一批
					</button>
					<button
						class="chip"
						:loading="pageState.loading"
						:disabled="pageState.loading || !pageState.hasMore || !!pageState.error"
						@click="changeBatch('next')"
					>
						{{
							pageState.loading
								? '加载中…'
								: pageState.hasMore
									? '下一批'
									: '已是最后一批'
						}}
					</button></view
				></view
			></template
		></view
	>
</template>
<style scoped lang="scss">
.map-board {
	width: 100%;
	height: 440rpx;
	margin-top: 30rpx;
	border-radius: 22rpx;
}
.schematic {
	position: relative;
	overflow: hidden;
	background: repeating-linear-gradient(
		35deg,
		#e8eedc,
		#e8eedc 45rpx,
		#e0e8d3 45rpx,
		#e0e8d3 90rpx
	);
}
.pin {
	position: absolute;
	width: 48rpx;
	height: 48rpx;
	border-radius: 50% 50% 50% 0;
	transform: translate(-50%, -50%);
	color: #fff;
	text-align: center;
	line-height: 48rpx;
	font-size: 24rpx;
	border: 3rpx solid #fff;
}
.map-label {
	position: absolute;
	bottom: 16rpx;
	left: 20rpx;
	font-size: 21rpx;
	color: #617354;
}
.legend {
	display: flex;
	flex-wrap: wrap;
	gap: 20rpx;
	font-size: 22rpx;
	margin-top: 18rpx;
}
.controls {
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
	margin: 24rpx 0;
}
.map-item {
	display: flex;
	justify-content: space-between;
	align-items: center;
	padding: 24rpx 0;
	border-bottom: 1rpx solid #e1e5d7;
}
.block {
	display: block;
}
.selected .button {
	margin-top: 24rpx;
}
</style>
