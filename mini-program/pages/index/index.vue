<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onPageScroll, onShow } from '@dcloudio/uni-app';
import HomeDiscoveryCard from '../../components/HomeDiscoveryCard.vue';
import HomeDiscoveryStatus from '../../components/HomeDiscoveryStatus.vue';
import DiscoveryHero from '../../components/DiscoveryHero.vue';
import DemoNotice from '../../components/DemoNotice.vue';
import AiAssistantFab from '../../components/AiAssistantFab.vue';
import RuiSectionHeader from '../../components/design-system/RuiSectionHeader.vue';
import { tourismApi } from '../../api/tourism';
import { useSessionStore } from '../../stores/session';
import { explore, openAiAssistant, openVillage, openVillageList } from '../../utils/navigation';
import type { Recommendation, Village } from '../../types/tourism';
import { usePageScope } from '../../utils/pageScope';
import { locate, type Coordinates } from '../../utils/location';
import { resolveRegionFromCoordinates } from '../../utils/regionCatalog';
import { friendlyRequestError } from '../../utils/request';
import { isRequestCancelled } from '../../utils/requestContext';

const session = useSessionStore();
const villages = ref<Village[]>([]),
	publishedVillages = ref<Village[]>([]),
	recommendations = ref<Recommendation[]>([]);
const loading = ref(true),
	retrying = ref(false),
	error = ref(''),
	keyword = ref(''),
	scrollSignal = ref(0);
let running = false;

const scope = usePageScope(
	() => session.authRevision,
	() => {
		running = false;
		loading.value = false;
		retrying.value = false;
	},
);

watch(
	() => session.authRevision,
	() => {
		recommendations.value = [];
		villages.value = [];
		publishedVillages.value = [];
		running = false;
		loading.value = false;
		retrying.value = false;
		if (scope.active) void load();
	},
	{ flush: 'sync' },
);

const categories = [
	{ id: 1, label: '生态自然', icon: '/static/layout-icons/叶子.png' },
	{ id: 3, label: '乡间小住', icon: '/static/layout-icons/民宿.png' },
	{ id: 5, label: '亲子时光', icon: '/static/layout-icons/亲子.png' },
	{ id: 7, label: '田园采摘', icon: '/static/layout-icons/新鲜采摘.png' },
] as const;

const locationStatus = ref<'locating' | 'ready' | 'error'>('locating');
const locationLabel = ref('定位中…');
let locationRun = 0;

function formatCityName(raw?: string | null): string {
	if (typeof raw !== 'string') return '';
	const clean = raw.trim().replace(/市$/, '');
	return clean;
}

async function refreshHomeLocation() {
	const run = ++locationRun;
	locationStatus.value = 'locating';
	locationLabel.value = '定位中…';
	let rawCity = '';
	let rawProvince = '';
	const result = await locate(
		() =>
			new Promise<Coordinates>((resolve, reject) => {
				const fallbackBrowserGeo = (reason: unknown) => {
					// #ifdef H5
					const nav =
						typeof navigator !== 'undefined'
							? (navigator as {
									geolocation?: {
										getCurrentPosition?: (
											ok: (pos: {
												coords: { longitude: number; latitude: number };
											}) => void,
											err: (error: unknown) => void,
											opts?: {
												enableHighAccuracy?: boolean;
												timeout?: number;
												maximumAge?: number;
											},
										) => void;
									};
								})
							: undefined;
					if (typeof nav?.geolocation?.getCurrentPosition === 'function') {
						nav.geolocation.getCurrentPosition(
							(pos) =>
								resolve({
									longitude: pos.coords.longitude,
									latitude: pos.coords.latitude,
								}),
							(err) => reject(err),
							{ enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
						);
						return;
					}
					// #endif
					reject(reason);
				};
				if (typeof uni !== 'undefined' && typeof uni.getLocation === 'function') {
					uni.getLocation({
						type: 'gcj02',
						geocode: true,
						success: (res) => {
							const addr = (
								res as { address?: { city?: string; province?: string } }
							).address;
							if (typeof addr?.city === 'string') rawCity = addr.city;
							if (typeof addr?.province === 'string') rawProvince = addr.province;
							resolve({ longitude: res.longitude, latitude: res.latitude });
						},
						fail: fallbackBrowserGeo,
					});
					return;
				}
				fallbackBrowserGeo(new Error('location unavailable'));
			}),
		8000,
	);
	if (run !== locationRun || !scope.active) return;
	if (!result.coordinates) {
		locationStatus.value = 'error';
		locationLabel.value = '获取位置失败';
		return;
	}
	const explicitCity = formatCityName(rawCity);
	const resolvedCity =
		explicitCity ||
		formatCityName(resolveRegionFromCoordinates(result.coordinates, rawProvince).nearestCity?.city);
	if (resolvedCity) {
		locationStatus.value = 'ready';
		locationLabel.value = resolvedCity;
	} else {
		locationStatus.value = 'error';
		locationLabel.value = '获取位置失败';
	}
}

function handleAnchorTap() {
	if (locationStatus.value === 'locating') return;
	if (locationStatus.value === 'error') {
		void refreshHomeLocation();
		return;
	}
	uni.switchTab({
		url: '/pages/map/index',
		fail: () => openVillageList(),
	});
}

const featured = computed(() =>
	recommendations.value.slice(0, 2).flatMap((recommendation) => {
		const village = villages.value.find((item) => item.id === recommendation.villageId);
		return village ? [{ village, recommendation }] : [];
	}),
);

const page = ref(1);
const totalVillages = ref(0);
const loadingMore = ref(false);
const hasMoreVillages = computed(
	() => totalVillages.value > publishedVillages.value.length,
);

const displayItems = computed(() => {
	const result: Array<{ village: Village; recommendation: Recommendation | undefined }> = [
		...featured.value,
	];
	const seen = new Set(result.map((item) => item.village.id));
	for (const village of publishedVillages.value) {
		if (!seen.has(village.id)) {
			seen.add(village.id);
			result.push({ village, recommendation: undefined });
		}
	}
	return result;
});

function isSaved(villageId: number) {
	return (session.favoriteIds ?? []).includes(villageId);
}

function isFavoriteBusy(villageId: number) {
	return (session.pendingFavorites ?? []).includes(villageId);
}

async function toggleFavorite(villageId: number) {
	if (typeof session.toggleFavorite !== 'function') return;
	try {
		const saved = await session.toggleFavorite(villageId);
		uni.showToast({
			title: saved
				? isSaved(villageId)
					? '已加入收藏'
					: '已取消收藏'
				: '已应用，暂未保存到本机',
			icon: 'none',
		});
	} catch (cause) {
		uni.showToast({
			title: cause instanceof Error ? cause.message : '收藏保存失败',
			icon: 'none',
		});
	}
}

async function load() {
	if (running || !scope.active) return;
	running = true;
	const ticket = scope.begin();
	loading.value = true;
	error.value = '';
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		const [listResult, recommendationResult] = await Promise.allSettled([
			tourismApi.villagesPage(1, 12),
			tourismApi.recommendPreview(session.preferences, 'recommended', 2),
		]);
		if (!ticket.current()) return;
		const published = listResult.status === 'fulfilled' ? listResult.value.items : [];
		page.value = 1;
		totalVillages.value = listResult.status === 'fulfilled' ? listResult.value.total : 0;
		const result =
			recommendationResult.status === 'fulfilled' ? recommendationResult.value : null;
		publishedVillages.value = published;
		villages.value = [
			...new Map(
				[...published, ...(result?.villages ?? [])].map((village) => [village.id, village]),
			).values(),
		];
		recommendations.value = result?.items ?? [];
		const availableIds = new Set(villages.value.map((village) => village.id));
		const hasFeatured = recommendations.value.some((item) => availableIds.has(item.villageId));
		if (listResult.status === 'rejected' && !hasFeatured) {
			error.value = friendlyRequestError(listResult.reason, '请检查网络后重试');
		}
	} catch (cause) {
		if (ticket.current() && !isRequestCancelled(cause)) {
			error.value = friendlyRequestError(cause, '请检查网络后重试');
		}
	} finally {
		if (ticket.current()) {
			loading.value = false;
			retrying.value = false;
			running = false;
		}
		ticket.finish();
	}
}

function retryLoad() {
	if (loading.value) return;
	retrying.value = true;
	return load();
}

async function loadMoreVillages() {
	if (loadingMore.value || !hasMoreVillages.value) return;
	loadingMore.value = true;
	try {
		const nextPage = page.value + 1;
		const res = await tourismApi.villagesPage(nextPage, 12);
		const existing = new Set(publishedVillages.value.map((v) => v.id));
		const appended = res.items.filter((v) => !existing.has(v.id));
		publishedVillages.value = [...publishedVillages.value, ...appended];
		villages.value = [
			...new Map([...villages.value, ...appended].map((v) => [v.id, v])).values(),
		];
		page.value = nextPage;
		totalVillages.value = res.total;
	} catch {
		uni.showToast({ title: '加载更多失败，请稍后重试', icon: 'none' });
	} finally {
		loadingMore.value = false;
	}
}

onShow(() => {
	void load();
	if (locationStatus.value !== 'ready') {
		void refreshHomeLocation();
	}
});

onPageScroll(() => {
	scrollSignal.value += 1;
});
</script>

<template>
	<view class="discovery-page">
		<DiscoveryHero
			v-model="keyword"
			:location-label="locationLabel"
			:location-status="locationStatus"
			@search="openVillageList"
			@anchor-tap="handleAnchorTap"
		/>
		<view class="discovery-body">
			<view class="discovery-categories discovery-reveal-1">
				<button
					v-for="tag in categories"
					:key="tag.id"
					class="discovery-category"
					:aria-label="`浏览${tag.label}乡村`"
					@click="explore('', tag.id)"
				>
					<view class="discovery-category-icon">
						<image
							class="discovery-category-icon-img"
							:src="tag.icon"
							mode="aspectFit"
							aria-hidden="true"
						/>
					</view>
					<text class="discovery-category-label">{{ tag.label }}</text>
				</button>
			</view>

			<DemoNotice class="discovery-demo-notice" />

			<RuiSectionHeader
				class="discovery-section-heading"
				title="发现乡村"
				action-label="全部乡村"
				@action="openVillageList()"
			/>

			<HomeDiscoveryStatus
				:loading="loading"
				:error="error"
				:empty="!loading && !error && !displayItems.length"
				:retrying="retrying"
				@retry="retryLoad()"
			/>

			<view v-if="!loading && !error && displayItems.length" class="discovery-village-list">
				<HomeDiscoveryCard
					v-for="(item, index) in displayItems"
					:key="item.village.id"
					class="discovery-village-item"
					:class="index < 4 ? 'motion-card-enter' : ''"
					:style="index < 4 ? { '--motion-stagger': `${index * 45}ms` } : undefined"
					:village="item.village"
					:saved="isSaved(item.village.id)"
					:favorite-busy="isFavoriteBusy(item.village.id)"
					@open="openVillage(item.village.id)"
					@favorite="toggleFavorite(item.village.id)"
				/>
				<view v-if="hasMoreVillages" class="discovery-load-more">
					<button
						class="discovery-load-more-btn"
						:class="{ 'is-loading': loadingMore }"
						:loading="loadingMore"
						:disabled="loadingMore"
						@click="loadMoreVillages"
					>
						{{ loadingMore ? '正在加载…' : '加载更多乡村' }}
					</button>
				</view>
			</view>
		</view>

		<AiAssistantFab :scroll-signal="scrollSignal" @open="openAiAssistant" />
	</view>
</template>

<style scoped lang="scss">
.discovery-page {
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f7f8f9;
	color: #1d2129;
}

.discovery-body {
	padding: 0 32rpx 48rpx;
	padding-bottom: calc(48rpx + env(safe-area-inset-bottom));
}

.discovery-categories {
	display: flex;
	justify-content: space-between;
	gap: 16rpx;
	margin-top: 26rpx;
}

.discovery-category {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 12rpx;
	padding: 4rpx 0;
	margin: 0;
	background: transparent;
	color: #1a241e;
	line-height: 1.35;
	white-space: nowrap;
	transition: transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1));
}

.discovery-category:active {
	transform: scale(0.96);
}

.discovery-category::after {
	border: 0;
}

.discovery-reveal-1 {
	animation: discoverySoftEnter 240ms var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)) 40ms both;
}

@keyframes discoverySoftEnter {
	from {
		opacity: 0;
		transform: translate3d(0, 16rpx, 0);
	}
	to {
		opacity: 1;
		transform: translate3d(0, 0, 0);
	}
}

.discovery-load-more {
	display: flex;
	justify-content: center;
	padding: 24rpx 0 16rpx;
}

.discovery-load-more-btn {
	margin: 0;
	padding: 0 48rpx;
	height: 80rpx;
	min-width: 280rpx;
	border-radius: 999rpx;
	border: 1rpx solid #d4e2d9;
	background: #eef5f0;
	color: #1e4d36;
	font-size: 26rpx;
	font-weight: 600;
	line-height: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	transition:
		transform var(--dur-fast, 150ms) var(--ease-out-expo, cubic-bezier(0.22, 1, 0.36, 1)),
		background-color var(--dur-fast, 150ms) ease,
		opacity var(--dur-fast, 150ms) ease;
}
.discovery-load-more-btn:active {
	transform: scale(0.97);
	background: #e4efe8;
}
.discovery-load-more-btn.is-loading {
	opacity: 0.72;
}

.discovery-load-more-btn::after {
	border: 0;
}

.discovery-category-icon {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 92rpx;
	height: 92rpx;
	border: 0;
	border-radius: 50%;
	background: #ffffff;
	box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
}

.discovery-category-icon-img {
	display: block;
	width: 52rpx;
	height: 52rpx;
}

.discovery-category-label {
	max-width: 100%;
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1.35;
	letter-spacing: 0.02em;
	color: #1d2129;
}

.discovery-section-heading {
	margin: 28rpx 0 22rpx;
}

.discovery-demo-notice {
	margin-top: 24rpx;
}

.discovery-village-list {
	display: flex;
	flex-direction: column;
	gap: 32rpx;
}

@media (prefers-reduced-motion: reduce) {
	.discovery-reveal-1 {
		animation: none !important;
	}
	.discovery-category,
	.discovery-load-more-btn {
		transition: none !important;
	}
}
</style>
