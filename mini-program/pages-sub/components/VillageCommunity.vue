<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { travelApi } from '../../api/travel';
import { AUTH_MODE, DATA_SOURCE } from '../../api/runtime';
import { useSessionStore } from '../../stores/session';
import { openActivity, openUser } from '../../utils/navigation';
import type { Activity, Review } from '../../types/travel';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
import DetailLineIcon from '../../components/DetailLineIcon.vue';

const props = withDefaults(
	defineProps<{
		villageId: number;
		villageName?: string;
	}>(),
	{ villageName: '乡村' },
);
const session = useSessionStore();
const activities = ref<Activity[]>([]);
const reviews = ref<Review[]>([]);
const previewReviews = ref<
	Array<{ id: string; nickname: string; rating: number; content: string; date: string }>
>([]);
const mine = ref<Review | null>(null);
const rating = ref(5);
const content = ref('');
const composerOpen = ref(false);
const error = ref('');
const notice = ref('');
const busy = ref(false);
const loading = ref(false);
const page = ref(1);
const total = ref(0);

const status: Record<string, string> = {
	pending: '等待审核',
	approved: '已公开',
	rejected: '未通过审核，可修改后重提',
	withdrawn: '已撤回',
};
const canRemoteSubmit = computed(() => DATA_SOURCE === 'mock' || !!session.user);
const placeholderText = computed(() => `分享你的${props.villageName || '乡村'}漫步体验…`);

let revision = 0;
let writeRun = 0;
const scope = usePageScope(
	() => session.authRevision,
	() => {
		revision++;
		writeRun++;
		mine.value = null;
		content.value = '';
		activities.value = [];
		reviews.value = [];
		loading.value = false;
		busy.value = false;
	},
);

async function load() {
	const run = ++revision;
	const authRevision = session.authRevision;
	activities.value = [];
	reviews.value = [];
	mine.value = null;
	if (!scope.active) {
		loading.value = false;
		return;
	}
	loading.value = true;
	error.value = '';
	try {
		await session.ensureReady();
		if (!scope.active || run !== revision || authRevision !== session.authRevision) return;
		const [a, r, m] = await Promise.all([
			travelApi.activities(props.villageId),
			travelApi.reviews(props.villageId, page.value),
			DATA_SOURCE === 'mock' || session.user
				? travelApi.ownReview(props.villageId)
				: Promise.resolve(null),
		]);
		if (!scope.active || run !== revision || authRevision !== session.authRevision) return;
		activities.value = a.items;
		reviews.value = r.items;
		total.value = r.total;
		mine.value = m;
		if (m) {
			rating.value = m.rating;
			content.value = m.content;
		}
	} catch (e) {
		if (scope.active && run === revision && authRevision === session.authRevision)
			session.handleRemoteError?.(e);
		if (
			scope.active &&
			run === revision &&
			authRevision === session.authRevision &&
			!isRequestCancelled(e)
		)
			error.value = '游客评价暂时无法加载，请稍后重试。';
	} finally {
		if (scope.active && run === revision && authRevision === session.authRevision)
			loading.value = false;
	}
}

async function submit(withdraw = false) {
	if (!scope.active || busy.value) return;
	const trimmed = content.value.trim();
	if (!withdraw && !trimmed) {
		uni.showToast({ title: '请先写下你的体验感受', icon: 'none' });
		return;
	}
	if (!canRemoteSubmit.value) {
		if (!withdraw) {
			const today = new Date().toISOString().slice(0, 10);
			previewReviews.value.unshift({
				id: `preview-${Date.now()}`,
				nickname: '我的体验预览',
				rating: rating.value || 5,
				content: trimmed,
				date: today,
			});
			content.value = '';
			composerOpen.value = false;
			notice.value = '已生成体验预览（仅本页展示）';
			uni.showToast({ title: '体验预览已发布', icon: 'none' });
		}
		return;
	}
	const run = ++writeRun;
	const authRevision = session.authRevision;
	busy.value = true;
	error.value = '';
	notice.value = '';
	try {
		if (withdraw) await travelApi.withdraw(props.villageId);
		else await travelApi.review(props.villageId, Number(rating.value || 5), trimmed);
		if (!scope.active || run !== writeRun || authRevision !== session.authRevision) return;
		notice.value = withdraw
			? '评价已撤回'
			: DATA_SOURCE === 'mock'
				? '评价已保存到本机'
				: '评价已提交，审核后公开';
		composerOpen.value = false;
		await load();
	} catch (e) {
		if (
			scope.active &&
			run === writeRun &&
			authRevision === session.authRevision &&
			!isRequestCancelled(e)
		) {
			session.handleRemoteError(e);
			error.value = '评价暂时无法保存，请稍后重试。';
		}
	} finally {
		if (scope.active && run === writeRun && authRevision === session.authRevision)
			busy.value = false;
	}
}

watch(
	() => [props.villageId, session.authRevision],
	() => {
		page.value = 1;
		notice.value = '';
		previewReviews.value = [];
		composerOpen.value = false;
		void load();
	},
	{ immediate: true, flush: 'sync' },
);
</script>

<template>
	<view class="community-wrap">
		<view v-if="activities.length" class="community-card">
			<view class="card-header">
				<view class="card-title-row">
					<DetailLineIcon name="calendar" :size="34" color="#1E4D36" />
					<text class="card-title">乡野活动</text>
				</view>
				<text class="card-sub">日期与费用以活动详情为准</text>
			</view>
			<view
				v-for="a in activities"
				:key="a.id"
				class="activity-row"
				@click="openActivity(a.id)"
			>
				<view class="activity-copy">
					<text class="activity-title">{{ a.title }}</text>
					<text class="activity-note">{{
						a.sourceType === 'demo' || a.provenance?.kind === 'demo'
							? '演示活动'
							: '查看活动详情'
					}}</text>
				</view>
				<DetailLineIcon name="chevron-right" :size="30" color="#5C6B62" />
			</view>
		</view>

		<view class="community-card">
			<view class="card-header">
				<view class="card-title-row">
					<DetailLineIcon name="message-square" :size="34" color="#1E4D36" />
					<text class="card-title">游客体验与评价</text>
				</view>
				<text v-if="total + previewReviews.length > 0" class="card-count"
					>{{ total + previewReviews.length }} 条</text
				>
			</view>

			<!-- 优雅的游客输入引导框（点击展开完整评分与输入提交） -->
			<view
				v-if="!composerOpen"
				class="composer-trigger"
				role="button"
				tabindex="0"
				@click="composerOpen = true"
			>
				<text class="composer-placeholder">{{ placeholderText }}</text>
				<view class="composer-trigger-action">
					<text>写体验</text>
					<DetailLineIcon name="chevron-right" :size="26" color="#1E4D36" />
				</view>
			</view>

			<view v-else class="composer-box">
				<view class="composer-rating-row">
					<text class="composer-label">整体感受</text>
					<view class="star-group">
						<button
							v-for="n in 5"
							:key="n"
							class="star-btn"
							:aria-label="`${n}星`"
							@click="rating = n"
						>
							<DetailLineIcon
								:name="n <= rating ? 'star-filled' : 'star'"
								:size="34"
								:color="n <= rating ? '#1E4D36' : '#C2CCC5'"
							/>
						</button>
					</view>
					<text class="composer-score">{{ rating }}.0</text>
				</view>
				<textarea
					v-model="content"
					class="composer-input"
					maxlength="1000"
					:placeholder="placeholderText"
				/>
				<view class="composer-actions">
					<button
						v-if="!canRemoteSubmit && AUTH_MODE === 'wechat'"
						class="composer-link"
						@click="openUser"
					>
						微信登录同步
					</button>
					<button class="composer-cancel" @click="composerOpen = false">取消</button>
					<button
						class="composer-submit"
						:disabled="busy || loading || !content.trim()"
						@click="submit(false)"
					>
						{{
							busy
								? '提交中…'
								: canRemoteSubmit
									? '提交体验'
									: '发布'
						}}
					</button>
				</view>
				<button
					v-if="mine && mine.status !== 'withdrawn' && canRemoteSubmit"
					class="composer-withdraw"
					:disabled="busy"
					@click="submit(true)"
				>
					撤回我的评价（{{ status[mine.status] }}）
				</button>
			</view>

			<text v-if="notice" class="community-notice">{{ notice }}</text>
			<view v-if="error" class="community-error">
				<text>{{ error }}</text>
				<button class="retry-btn" @click="load">重试</button>
			</view>

			<!-- 本地提交预览列表 -->
			<view v-for="item in previewReviews" :key="item.id" class="review-item">
				<view class="review-head">
					<view class="review-author-row">
						<text class="review-author">{{ item.nickname }}</text>
						<text class="review-preview-tag">预览</text>
					</view>
					<view class="review-stars">
						<DetailLineIcon
							v-for="n in item.rating"
							:key="n"
							name="star-filled"
							:size="22"
							color="#1E4D36"
						/>
					</view>
				</view>
				<text class="review-text">{{ item.content }}</text>
				<text class="review-date">{{ item.date }}</text>
			</view>

			<!-- 真实/演示已公开评价列表 -->
			<view v-for="r in reviews" :key="r.id" class="review-item">
				<view class="review-head">
					<text class="review-author">{{ r.nickname }}</text>
					<view class="review-stars">
						<DetailLineIcon
							v-for="n in Math.min(5, Math.max(1, Math.round(r.rating)))"
							:key="n"
							name="star-filled"
							:size="22"
							color="#1E4D36"
						/>
					</view>
				</view>
				<text class="review-text">{{ r.content }}</text>
				<text class="review-date">{{ r.updatedAt.slice(0, 10) }}</text>
			</view>

			<view v-if="page > 1 || page * 10 < total" class="review-pager">
				<button
					v-if="page > 1"
					class="pager-btn"
					@click="
						page--;
						load();
					"
				>
					上一页
				</button>
				<button
					v-if="page * 10 < total"
					class="pager-btn"
					@click="
						page++;
						load();
					"
				>
					下一页
				</button>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.community-wrap {
	display: flex;
	flex-direction: column;
	gap: 32rpx;
}
.community-card {
	box-sizing: border-box;
	width: 100%;
	padding: 32rpx;
	border: 1px solid #eceef2;
	border-radius: 32rpx;
	background: #ffffff;
	box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}
.card-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	margin-bottom: 24rpx;
}
.card-title-row {
	display: flex;
	align-items: center;
	gap: 12rpx;
}
.card-title {
	color: #1a241e;
	font-size: 32rpx;
	font-weight: 600;
	line-height: 1.35;
}
.card-sub,
.card-count {
	color: #5c6b62;
	font-size: 24rpx;
}
.activity-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 20rpx 0;
	border-top: 1px solid #eceef2;
}
.activity-row:first-of-type {
	border-top: 0;
	padding-top: 4rpx;
}
.activity-copy {
	flex: 1;
	min-width: 0;
}
.activity-title {
	display: block;
	color: #1a241e;
	font-size: 28rpx;
	font-weight: 500;
	line-height: 1.4;
}
.activity-note {
	display: block;
	margin-top: 6rpx;
	color: #5c6b62;
	font-size: 23rpx;
}
.composer-trigger {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16rpx;
	padding: 24rpx 28rpx;
	border-radius: 22rpx;
	background: #f5f6f8;
	border: 1px solid #eceef2;
}
.composer-placeholder {
	flex: 1;
	min-width: 0;
	color: #86909c;
	font-size: 26rpx;
	line-height: 1.4;
}
.composer-trigger-action {
	flex: none;
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
	color: #1e4d3b;
	font-size: 25rpx;
	font-weight: 600;
}
.composer-box {
	padding: 24rpx;
	border-radius: 24rpx;
	background: #f5f6f8;
}
.composer-rating-row {
	display: flex;
	align-items: center;
	gap: 12rpx;
	margin-bottom: 18rpx;
}
.composer-label {
	color: #5c6b62;
	font-size: 25rpx;
}
.star-group {
	display: flex;
	align-items: center;
	gap: 6rpx;
}
.star-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 52rpx;
	height: 52rpx;
	margin: 0;
	padding: 0;
	background: transparent;
}
.star-btn::after,
.composer-cancel::after,
.composer-submit::after,
.composer-link::after,
.composer-withdraw::after,
.retry-btn::after,
.pager-btn::after {
	border: 0;
}
.composer-score {
	margin-left: auto;
	color: #1e4d36;
	font-size: 26rpx;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}
.composer-input {
	box-sizing: border-box;
	width: 100%;
	height: 176rpx;
	padding: 20rpx;
	border: 1px solid #eceef2;
	border-radius: 20rpx;
	background: #ffffff;
	color: #1d2129;
	font-size: 26rpx;
	line-height: 1.6;
}
.composer-actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 14rpx;
	margin-top: 18rpx;
}
.composer-link {
	margin: 0 auto 0 0;
	padding: 0;
	background: transparent;
	color: #1e4d36;
	font-size: 24rpx;
}
.composer-cancel {
	margin: 0;
	padding: 0 24rpx;
	height: 68rpx;
	line-height: 68rpx;
	border-radius: 20rpx;
	background: #f2f3f5;
	border: 0;
	color: #1d2129;
	font-size: 25rpx;
}
.composer-submit {
	margin: 0;
	padding: 0 32rpx;
	height: 68rpx;
	line-height: 68rpx;
	border-radius: 20rpx;
	background: #1e4d3b;
	color: #ffffff;
	font-size: 25rpx;
	font-weight: 600;
}
.composer-submit:disabled {
	opacity: 0.45;
}
.composer-withdraw {
	margin-top: 14rpx;
	padding: 0;
	background: transparent;
	color: #5c6b62;
	font-size: 23rpx;
	text-align: left;
}
.community-notice {
	display: block;
	margin-top: 16rpx;
	color: #1e4d36;
	font-size: 24rpx;
}
.community-error {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin-top: 16rpx;
	color: #9e352d;
	font-size: 24rpx;
}
.retry-btn {
	margin: 0;
	padding: 0 20rpx;
	height: 56rpx;
	line-height: 56rpx;
	border-radius: 16rpx;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 23rpx;
}
.review-item {
	margin-top: 24rpx;
	padding-top: 24rpx;
	border-top: 1px solid #eceef2;
}
.review-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
}
.review-author-row {
	display: flex;
	align-items: center;
	gap: 10rpx;
}
.review-author {
	color: #1a241e;
	font-size: 26rpx;
	font-weight: 600;
}
.review-preview-tag {
	padding: 2rpx 12rpx;
	border-radius: 12rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 20rpx;
}
.review-stars {
	display: flex;
	align-items: center;
	gap: 4rpx;
}
.review-text {
	display: block;
	margin-top: 12rpx;
	color: #1a241e;
	font-size: 26rpx;
	line-height: 1.65;
	white-space: pre-wrap;
}
.review-date {
	display: block;
	margin-top: 10rpx;
	color: #5c6b62;
	font-size: 22rpx;
}
.review-pager {
	display: flex;
	justify-content: flex-end;
	gap: 16rpx;
	margin-top: 20rpx;
}
.pager-btn {
	margin: 0;
	padding: 0 24rpx;
	height: 60rpx;
	line-height: 60rpx;
	border-radius: 18rpx;
	background: #f2f3f5;
	color: #1d2129;
	font-size: 24rpx;
}
</style>
