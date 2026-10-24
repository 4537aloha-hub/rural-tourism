<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageCard from '../../components/VillageCard.vue';
import DiscoveryHero from '../../components/DiscoveryHero.vue';
import { tourismApi } from '../../api/tourism';
import { useSessionStore } from '../../stores/session';
import { explore, openVillageList } from '../../utils/navigation';
import type { Recommendation, Village } from '../../types/tourism';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
const session = useSessionStore();
const villages = ref<Village[]>([]),
	recommendations = ref<Recommendation[]>([]);
const loading = ref(true),
	error = ref(''),
	keyword = ref('');
let running = false;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		running = false;
		loading.value = false;
	},
);
watch(
	() => session.authRevision,
	() => {
		recommendations.value = [];
		villages.value = [];
		running = false;
		loading.value = false;
		if (scope.active) void load();
	},
	{ flush: 'sync' },
);
const categories = [
	{ id: 1, label: '生态自然', icon: 'leaf' },
	{ id: 3, label: '乡间小住', icon: 'home' },
	{ id: 5, label: '亲子时光', icon: 'family' },
	{ id: 7, label: '田园采摘', icon: 'basket' },
] as const;
const featured = computed(() =>
	recommendations.value.slice(0, 2).flatMap((recommendation) => {
		const village = villages.value.find((item) => item.id === recommendation.villageId);
		return village ? [{ village, recommendation }] : [];
	}),
);
async function load() {
	if (running || !scope.active) return;
	running = true;
	const ticket = scope.begin();
	loading.value = true;
	error.value = '';
	try {
		await session.ensureReady();
		if (!ticket.current()) return;
		const [list, result] = await Promise.all([
			tourismApi.villagesPage(1, 6),
			tourismApi.recommendPreview(session.preferences, 'recommended', 2),
		]);
		if (!ticket.current()) return;
		villages.value = [
			...new Map(
				[...list.items, ...(result.villages ?? [])].map((village) => [village.id, village]),
			).values(),
		];
		recommendations.value = result.items;
	} catch (cause) {
		if (ticket.current() && !isRequestCancelled(cause))
			error.value = cause instanceof Error ? cause.message : '加载失败，请重试';
	} finally {
		if (ticket.current()) {
			loading.value = false;
			running = false;
		}
		ticket.finish();
	}
}
function retryLoad() {
	if (!loading.value) return load();
}
onShow(load);
</script>
<template>
	<view class="discovery-page">
		<DiscoveryHero v-model="keyword" @search="openVillageList" />
		<view class="discovery-body">
			<view class="discovery-categories">
				<button
					v-for="tag in categories"
					:key="tag.id"
					class="discovery-category"
					@click="explore('', tag.id)"
				>
					<view class="discovery-category-circle" :class="`category-${tag.icon}`"
						><image :src="`/static/discovery/${tag.icon}.png`" mode="aspectFit"
					/></view>
					<text>{{ tag.label }}</text>
				</button>
			</view>
			<view v-if="session.storageWarning" class="discovery-warning">{{
				session.storageWarning
			}}</view>
			<view v-if="session.remoteError" class="discovery-warning">{{
				session.remoteError
			}}</view>
			<view class="discovery-section-heading">
				<text>为你精选</text>
				<button @click="openVillageList()">查看全部 →</button>
			</view>
			<FeedbackState
				:loading="loading"
				:error="error"
				:empty="!loading && !error && !featured.length"
				loading-title="正在加载乡村资料"
				:empty-title="villages.length ? '暂无匹配乡村' : '暂无乡村资料'"
				empty-text="暂时没有可展示的精选，可查看全部乡村资料。"
				:action-text="error || !villages.length ? '重新加载' : '查看全部乡村'"
				@action="error || !villages.length ? retryLoad() : openVillageList()"
			/>
			<template v-if="!loading && !error">
				<VillageCard
					v-for="item in featured"
					:key="item.village.id"
					:village="item.village"
					:recommendation="item.recommendation"
					presentation="reference-discover"
				/>
			</template>
		</view>
	</view>
</template>
<style scoped lang="scss">
.discovery-page {
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	background: #f9f8ef;
	color: #193e2b;
}
.discovery-body {
	padding: 0 40rpx 32rpx;
	padding-bottom: calc(32rpx + env(safe-area-inset-bottom));
}
.discovery-categories {
	display: flex;
	justify-content: space-between;
	padding-top: 48rpx;
	margin: 0 -8rpx;
}
.discovery-category {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 16rpx;
	padding: 0;
	margin: 0;
	background: transparent;
	color: #253b2b;
	line-height: 40rpx;
	font-size: 28rpx;
	border-radius: 0;
}
.discovery-category::after {
	border: 0;
}
.discovery-category-circle {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 112rpx;
	height: 112rpx;
	background: #e6edd9;
	border-radius: 50%;
}
.discovery-category-circle image {
	width: 52rpx;
	height: 52rpx;
}
.category-family {
	background: #f5eacd;
}
.category-basket {
	background: #f0e3ac;
}
.discovery-section-heading {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 16rpx;
	margin: 60rpx 8rpx 32rpx;
	min-height: 56rpx;
}
.discovery-section-heading > text {
	font-family: 'Songti SC', 'STSong', 'SimSun', serif;
	font-size: 44rpx;
	font-weight: 600;
	line-height: 1.3;
}
.discovery-section-heading button {
	background: transparent;
	color: #2d4e35;
	font-size: 28rpx;
	line-height: 1.5;
	padding: 12rpx 0;
	margin: -12rpx 0;
	min-height: 80rpx;
	flex-shrink: 0;
	border-radius: 0;
}
.discovery-section-heading button::after {
	border: 0;
}
.discovery-warning {
	margin-top: 24rpx;
	padding: 16rpx;
	color: #805b26;
	background: #f7efdd;
	border-radius: 12rpx;
	font-size: 24rpx;
	overflow-wrap: anywhere;
}
</style>
