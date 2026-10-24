<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import DemoNotice from '../../components/DemoNotice.vue';
import FeedbackState from '../../components/FeedbackState.vue';
import VillageCard from '../../components/VillageCard.vue';
import ContentImage from '../../components/ContentImage.vue';
import { tourismApi } from '../../api/tourism';
import { TAGS } from '../../config/tourism';
import { useSessionStore } from '../../stores/session';
import { explore, openPreferences, openVillageList } from '../../utils/navigation';
import type { Recommendation, Village } from '../../types/tourism';
import { ecologyExplanation } from '../../utils/recommendationExplanation';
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
const categories = TAGS.filter((tag) => [1, 5, 3, 7].includes(tag.id));
const featured = computed(() =>
	recommendations.value.slice(0, 2).flatMap((recommendation) => {
		const village = villages.value.find((item) => item.id === recommendation.villageId);
		return village ? [{ village, recommendation }] : [];
	}),
);
const ecoFriendly = computed(() =>
	villages.value
		.filter((village) => {
			const score = ecologyExplanation(village).score;
			return score !== null && score >= 90;
		})
		.slice(0, 2),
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
	<view class="page">
		<DemoNotice />
		<view class="row-between"
			><view
				><text class="eyebrow">COUNTRYSIDE ESCAPE</text
				><text class="brand">乡野，慢一点。</text></view
			><text class="brand-mark">野</text></view
		>
		<view class="search"
			><text class="search-symbol">⌕</text
			><input
				v-model="keyword"
				placeholder="寻找乡村、特色与风景"
				maxlength="100"
				confirm-type="search"
				@confirm="openVillageList(keyword.trim())"
			/><button class="search-action" @click="openVillageList(keyword.trim())">
				搜索
			</button></view
		>
		<view class="hero"
			><ContentImage
				class="hero-image"
				src="/static/images/tea-village.jpg"
				:lazy="false"
				label="AI 生成封面示意"
			/><view class="hero-shade" /><view class="hero-copy"
				><text class="hero-eyebrow">把周末，还给自然</text
				><view class="hero-title"
					><text>山野有风，</text><text style="display: block">乡村有你。</text></view
				><text class="hero-subtitle">选一份偏好，找到你的乡野时光</text
				><button class="hero-button" @click="openPreferences">定制我的推荐 ↗</button></view
			><text class="hero-note">AI 生成封面示意</text></view
		>
		<view class="categories"
			><button
				v-for="tag in categories"
				:key="tag.id"
				class="category"
				@click="explore('', tag.id)"
			>
				<text class="category-icon">{{ tag.symbol }}</text
				><text>{{
					tag.name === '亲子'
						? '亲子时光'
						: tag.name === '生态'
							? '生态自然'
							: tag.name === '民宿'
								? '乡间小住'
								: '田园采摘'
				}}</text>
			</button></view
		>
		<FeedbackState
			loading-title="正在加载首页"
			empty-title="暂无乡村资料"
			empty-text="资料暂未提供，可稍后重新加载。"
			:loading="loading"
			:error="error"
			:empty="!loading && !error && !villages.length"
			@action="retryLoad"
		/>
		<template v-if="!loading && !error && villages.length">
			<view class="section-heading row-between"
				><view
					><text class="eyebrow">JUST FOR YOU</text
					><text class="section-title">为你精选</text></view
				><text class="section-link" @click="explore()">查看全部 →</text></view
			>
			<VillageCard
				v-for="item in featured"
				:key="item.village.id"
				:village="item.village"
				:recommendation="item.recommendation"
			/>
			<view v-if="!featured.length" class="panel muted"
				>当前偏好下没有匹配乡村。<text class="section-link" @click="openPreferences">
					调整偏好 →</text
				></view
			>
			<view class="section-heading"
				><text class="eyebrow">BREATHE WITH NATURE</text
				><text class="section-title">当前精选中的生态友好乡村</text
				><text class="status-note"
					>仅展示本次加载资料，来源见详情；全部乡村可从列表浏览。</text
				></view
			>
			<VillageCard
				v-for="village in ecoFriendly"
				:key="village.id"
				:village="village"
				compact
			/>
			<view class="section-heading row-between"
				><text class="section-title">热门乡村 · 来源见详情</text
				><text class="section-link" @click="openVillageList()">全部乡村 →</text></view
			>
			<VillageCard
				v-for="village in villages.slice(1, 4)"
				:key="village.id"
				:village="village"
				compact
			/>
		</template>
		<text class="home-footer">好的旅行，从一次慢下来的选择开始。</text>
	</view>
</template>
<style scoped lang="scss">
.brand {
	font-size: 44rpx;
	font-weight: 650;
	display: block;
	margin-top: 8rpx;
}
.brand-mark {
	border: 1rpx solid #8a9c76;
	width: 68rpx;
	height: 68rpx;
	line-height: 68rpx;
	text-align: center;
	border-radius: 50%;
	font-size: 32rpx;
	font-family: serif;
	color: #70835d;
}
.hero {
	position: relative;
	height: 460rpx;
	border-radius: 22rpx;
	overflow: hidden;
	background: #56764d;
}
.hero-image,
.hero-shade {
	position: absolute;
	width: 100%;
	height: 100%;
}
.hero-shade {
	background: linear-gradient(90deg, rgba(18, 42, 29, 0.7), rgba(20, 39, 27, 0.06));
}
.hero-copy {
	position: relative;
	padding: 44rpx 34rpx;
	color: #fffef3;
}
.hero-eyebrow {
	font-size: 21rpx;
	letter-spacing: 4rpx;
}
.hero-title {
	display: block;
	font-size: 54rpx;
	font-family: 'Songti SC', 'SimSun', serif;
	white-space: pre-line;
	line-height: 1.45;
	margin: 20rpx 0 16rpx;
}
.hero-subtitle {
	display: block;
	font-size: 23rpx;
	opacity: 0.87;
}
.hero-button {
	width: fit-content;
	background: #faf8ea;
	color: #456145;
	margin: 30rpx 0 0;
	padding: 0 25rpx;
	height: 64rpx;
	line-height: 64rpx;
	border-radius: 10rpx;
	font-size: 23rpx;
}
.hero-note {
	position: absolute;
	right: 18rpx;
	bottom: 14rpx;
	color: #fff;
	font-size: 18rpx;
	opacity: 0.8;
}
.categories {
	display: flex;
	justify-content: space-between;
	margin: 30rpx 0 4rpx;
}
.category {
	flex: 1;
	background: none;
	display: flex;
	flex-direction: column;
	align-items: center;
	font-size: 23rpx;
	color: #6e7c5d;
	margin: 0;
	padding: 0;
	line-height: 1.5;
}
.category-icon {
	background: #e8edda;
	border-radius: 50%;
	width: 80rpx;
	height: 80rpx;
	line-height: 80rpx;
	font-size: 31rpx;
	color: #637a51;
	margin-bottom: 12rpx;
	font-family: serif;
}
.home-footer {
	display: block;
	text-align: center;
	font-size: 22rpx;
	margin: 35rpx 0 10rpx;
	color: #9aa28b;
}
</style>
