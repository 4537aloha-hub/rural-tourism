<script setup lang="ts">
import { computed } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { DATA_SOURCE, AUTH_MODE } from '../../api/runtime';
import DemoNotice from '../../components/DemoNotice.vue';
import { useSessionStore } from '../../stores/session';
import { tagNames } from '../../config/tourism';
import { usePageScope } from '../../utils/pageScope';
import { isRequestCancelled } from '../../utils/requestContext';
import {
	openFavorites,
	openHistory,
	openPreferences,
	openTrips,
	openRecommendationHistory,
} from '../../utils/navigation';
const session = useSessionStore();
const scope = usePageScope(() => session.authRevision);
onShow(async () => {
	await session.ensureReady();
	if (scope.active && DATA_SOURCE === 'api') await session.refreshRemote(false);
});
async function login(key: 'visitor-a' | 'visitor-b' | 'wechat') {
	if (session.remoteLoading || !scope.active) return;
	const expectedRevision = session.authRevision + 1,
		lifetime = scope.lifetime;
	try {
		await session.login(key);
		if (
			!scope.active ||
			lifetime !== scope.lifetime ||
			expectedRevision !== session.authRevision
		)
			return;
		uni.showToast({
			title: key === 'wechat' ? '微信登录成功' : '演示账号已连接',
			icon: 'none',
		});
	} catch (error) {
		if (
			!scope.active ||
			lifetime !== scope.lifetime ||
			expectedRevision !== session.authRevision ||
			isRequestCancelled(error)
		)
			return;
		uni.showToast({ title: error instanceof Error ? error.message : '连接失败', icon: 'none' });
	}
}
const interests = computed(
	() => tagNames(session.preferences.tagIds).join(' · ') || '还没有设置旅游兴趣',
);
</script>
<template>
	<view class="page"
		><DemoNotice /><view class="profile"
			><view class="avatar">野</view
			><view
				><text class="profile-name">{{
					DATA_SOURCE === 'api' ? session.user?.nickname || '访客' : '乡野旅人'
				}}</text
				><text class="profile-mode">{{
					DATA_SOURCE === 'api'
						? session.user
							? session.user.authMode === 'wechat'
								? '微信游客 · 账号记录已连接服务端'
								: '开发演示游客 · 账号记录已连接服务端'
							: 'API 模式 · 尚未连接账号'
						: '本地演示身份 · 普通游客'
				}}</text></view
			></view
		><view class="stats"
			><view @click="openFavorites"
				><text class="stat-number">{{ session.favoriteIds.length }}</text
				><text>收藏乡村</text></view
			><view @click="openHistory"
				><text class="stat-number">{{ session.history.length }}</text
				><text>最近浏览</text></view
			><view @click="openPreferences"
				><text class="stat-number">{{ session.preferences.tagIds.length }}</text
				><text>旅行兴趣</text></view
			></view
		>
		<view v-if="DATA_SOURCE === 'api'" class="panel">
			<text v-if="session.user" class="status-note"
				>账号资料为最近同步快照；自动同步最多复用5秒，收藏或偏好操作后失效。乡村、生态评分及来源审核不使用此缓存。</text
			>
			<text v-if="session.remoteError" class="status-note">{{ session.remoteError }}</text>
			<button
				v-if="session.user"
				class="chip"
				:disabled="session.remoteLoading"
				:loading="session.remoteLoading"
				@click="session.refreshRemote(true)"
			>
				立即同步账号资料
			</button>
			<text class="field-hint"
				>公开乡村无需登录；个人记录属于当前账号。{{
					AUTH_MODE === 'wechat'
						? '微信登录用于识别账号，不获取手机号、微信昵称或头像。'
						: '演示身份只能用于开发。'
				}}</text
			>
			<template v-if="!session.user">
				<!-- #ifdef MP-WEIXIN -->
				<button
					v-if="AUTH_MODE === 'wechat'"
					class="button"
					:disabled="session.remoteLoading"
					@click="login('wechat')"
				>
					{{ session.remoteLoading ? '正在登录…' : '微信登录' }}
				</button>
				<!-- #endif -->
				<!-- #ifndef MP-WEIXIN -->
				<text v-if="AUTH_MODE === 'wechat'" class="field-hint"
					>请在微信小程序中登录；网页仍可浏览公开资料。</text
				>
				<!-- #endif -->
				<button
					v-if="AUTH_MODE === 'demo'"
					class="button"
					:disabled="session.remoteLoading"
					@click="login('visitor-a')"
				>
					{{ session.remoteLoading ? '正在连接…' : '连接演示游客 A' }}
				</button>
				<button
					v-if="AUTH_MODE === 'demo'"
					class="button secondary"
					:disabled="session.remoteLoading"
					@click="login('visitor-b')"
				>
					连接演示游客 B
				</button>
			</template>
			<button
				v-else
				class="button secondary"
				:disabled="session.remoteLoading"
				@click="session.logout()"
			>
				退出当前账号
			</button>
		</view>
		<view class="preference-summary" @click="openPreferences"
			><text class="eyebrow">MY TRAVEL NOTES</text
			><view class="row-between"
				><text class="section-title">我的旅行偏好</text><text>↗</text></view
			><text class="profile-interests">{{ interests }}</text
			><text class="muted"
				>{{ session.preferences.weightMode === 'custom' ? '自定义关注因素' : '均衡推荐' }} ·
				{{
					session.preferences.distanceLimitKm === null
						? '不限距离'
						: `${session.preferences.distanceLimitKm} km 内（示例出发地）`
				}}</text
			></view
		>
		<view class="panel"
			><button class="button" @click="openTrips">我的乡野行程 →</button
			><button class="button secondary" @click="openRecommendationHistory">
				推荐历史 →
			</button></view
		>
		<view class="menu"
			><view class="menu-row" @click="openFavorites"
				><text>♡ 我的收藏</text
				><text class="menu-arrow">{{ session.favoriteIds.length }} ›</text></view
			><view class="menu-row" @click="openHistory"
				><text>◷ 最近浏览</text
				><text class="menu-arrow">{{ session.history.length }} ›</text></view
			><view class="menu-row" @click="openPreferences"
				><text>☷ 偏好设置</text><text class="menu-arrow">›</text></view
			></view
		>
		<view class="about-note"
			><text>关于这段乡野体验</text
			><text class="about-copy">{{
				DATA_SOURCE === 'api'
					? '偏好、收藏、浏览和推荐历史及行程保存在当前账号。资料和评分的来源请查看各页面说明，不提供预订与支付。'
					: '当前为演示版本，偏好、收藏和最近浏览只保存在本机。未进行微信登录，不提供预订与支付。'
			}}</text></view
		>
	</view>
</template>
<style scoped lang="scss">
.profile {
	display: flex;
	align-items: center;
	gap: 26rpx;
	padding: 20rpx 0 40rpx;
}
.avatar {
	width: 112rpx;
	height: 112rpx;
	border-radius: 50%;
	line-height: 112rpx;
	text-align: center;
	background: #e3ead5;
	font-size: 50rpx;
	color: #6c8355;
	font-family: serif;
}
.profile-name {
	font-size: 40rpx;
	font-weight: 600;
	display: block;
}
.profile-mode {
	font-size: 22rpx;
	color: #98a085;
	display: block;
	margin-top: 14rpx;
}
.stats {
	display: flex;
	padding-bottom: 36rpx;
}
.stats > view {
	flex: 1;
	text-align: center;
	font-size: 23rpx;
	color: #89967a;
}
.stats > view + view {
	border-left: 1rpx solid #dfe6d2;
}
.stat-number {
	font-size: 42rpx;
	color: #456543;
	display: block;
	margin-bottom: 9rpx;
}
.preference-summary {
	padding: 30rpx;
	border: 1rpx solid #dfe6d1;
	border-radius: 22rpx;
	background: #eaf0dd;
}
.preference-summary .row-between {
	margin: 17rpx 0;
}
.profile-interests {
	display: block;
	font-size: 26rpx;
	color: #677e57;
	margin-bottom: 16rpx;
}
.menu {
	background: #fffef7;
	border: 1rpx solid #e5e9d8;
	margin-top: 28rpx;
	border-radius: 22rpx;
	padding: 0 28rpx;
}
.menu-row {
	padding: 31rpx 0;
	display: flex;
	justify-content: space-between;
	font-size: 28rpx;
}
.menu-row + .menu-row {
	border-top: 1rpx solid #e9eddf;
}
.menu-arrow {
	color: #96a382;
}
.about-note {
	text-align: center;
	color: #9ba48b;
	font-size: 24rpx;
	margin-top: 60rpx;
}
.about-copy {
	display: block;
	font-size: 22rpx;
	line-height: 1.9;
	margin-top: 16rpx;
	padding: 0 28rpx;
}
</style>
