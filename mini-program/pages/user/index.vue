<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { DATA_SOURCE, AUTH_MODE, isTemporaryMediaPath, resolveMediaUrl } from '../../api/runtime';
import { travelApi } from '../../api/travel';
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
import { getCapsuleBottomInset } from '../../utils/navigationInset';
import LucideIcon from '../../components/LucideIcon.vue';

const session = useSessionStore();
const scope = usePageScope(() => session.authRevision);
const topSafeInset = getCapsuleBottomInset();
const tripCount = ref(0);

async function syncTripCount() {
	if (DATA_SOURCE === 'api' && !session.user) {
		tripCount.value = 0;
		return;
	}
	try {
		const res = await travelApi.trips(1);
		if (scope.active) tripCount.value = Number(res.total) || res.items.length || 0;
	} catch {
		if (scope.active) tripCount.value = 0;
	}
}

onShow(async () => {
	await session.ensureReady();
	if (scope.active && DATA_SOURCE === 'api') {
		await session.refreshRemote(false);
	}
	if (scope.active) void syncTripCount();
});

const displayName = computed(
	() => session.user?.nickname || (DATA_SOURCE === 'api' ? '点击微信授权登录' : '乡野旅人'),
);

function resolveAvatarUrl(raw: string | undefined) {
	if (!raw) return '';
	return typeof resolveMediaUrl === 'function' ? resolveMediaUrl(raw) : raw;
}

const avatarLoadFailed = ref(false);
const draftAvatarLoadFailed = ref(false);
const localSavedAvatarPreview = ref('');
const displayAvatar = computed(() => {
	if (!avatarLoadFailed.value) {
		const remote = resolveAvatarUrl(session.user?.avatar);
		if (remote) return remote;
	}
	return localSavedAvatarPreview.value || '';
});

watch(
	() => session.user?.avatar,
	() => {
		avatarLoadFailed.value = false;
	},
);

const accountDescription = computed(() => {
	if (DATA_SOURCE !== 'api') return '去山野间，遇见向往的风景';
	if (!session.user) return '授权微信登录，同步你的微信头像、昵称与收藏';
	return session.user.authMode === 'demo' ? '演示账号' : '';
});

const profileActionable = computed(() => DATA_SOURCE === 'api');

const showProfileModal = ref(false);
const profileDraftAvatar = ref('');
const profilePreviewAvatar = ref('');
const profileDraftNickname = ref('');
const profileUploading = ref(false);
const profileSaving = ref(false);

const modalAvatarSrc = computed(() => {
	if (profilePreviewAvatar.value) return profilePreviewAvatar.value;
	if (draftAvatarLoadFailed.value) return '';
	return resolveAvatarUrl(profileDraftAvatar.value);
});

function handleMainAvatarError(event: unknown) {
	console.error('avatar load error (main):', displayAvatar.value, event);
	avatarLoadFailed.value = true;
}

function handleDraftAvatarError(event: unknown) {
	console.error('avatar load error (modal):', modalAvatarSrc.value, event);
	if (profilePreviewAvatar.value) {
		profilePreviewAvatar.value = '';
		return;
	}
	draftAvatarLoadFailed.value = true;
}

watch(
	() => [profileDraftAvatar.value, profilePreviewAvatar.value],
	() => {
		draftAvatarLoadFailed.value = false;
	},
);

function openWechatProfileModal() {
	if (!session.user) return;
	profileDraftAvatar.value = session.user.avatar || '';
	profilePreviewAvatar.value = '';
	draftAvatarLoadFailed.value = false;
	profileDraftNickname.value =
		session.user.nickname && session.user.nickname !== '微信游客' ? session.user.nickname : '';
	showProfileModal.value = true;
}

function readLocalFileAsDataUrl(filePath: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const fs = typeof uni.getFileSystemManager === 'function' ? uni.getFileSystemManager() : null;
		if (!fs) {
			reject(new Error('当前运行环境不支持读取微信头像文件'));
			return;
		}
		const lower = filePath.toLowerCase();
		const mime = lower.endsWith('.png')
			? 'image/png'
			: lower.endsWith('.webp')
				? 'image/webp'
				: 'image/jpeg';
		fs.readFile({
			filePath,
			encoding: 'base64',
			success: (res) => {
				if (typeof res.data === 'string' && res.data.length > 0) {
					resolve(`data:${mime};base64,${res.data}`);
				} else {
					reject(new Error('读取头像内容为空'));
				}
			},
			fail: () => reject(new Error('读取微信头像失败，请重试')),
		});
	});
}

async function onChooseWechatAvatar(event: { detail?: { avatarUrl?: string } }) {
	const tempUrl = event?.detail?.avatarUrl;
	if (!tempUrl) return;
	console.log('[chooseAvatar] raw avatarUrl:', tempUrl);
	// 原样保留微信返回的临时路径作为立即预览，不做任何过滤或字符串替换
	profilePreviewAvatar.value = tempUrl;
	draftAvatarLoadFailed.value = false;
	profileUploading.value = true;
	try {
		const isPermanentRemote =
			/^https?:\/\//i.test(tempUrl) && !isTemporaryMediaPath(tempUrl);
		if (isPermanentRemote) {
			profileDraftAvatar.value = tempUrl;
		} else {
			const dataUrl = await readLocalFileAsDataUrl(tempUrl);
			const savedPath = await session.uploadAvatar(dataUrl);
			console.log('[chooseAvatar] uploaded permanent avatar path:', savedPath);
			profileDraftAvatar.value = savedPath;
			// 保留 profilePreviewAvatar，避免真机在局域网/未配 HTTPS 时切换远端地址后立即变灰
		}
		uni.showToast({ title: '已获取微信头像', icon: 'success' });
	} catch (error) {
		const msg = error instanceof Error ? error.message : String(error || '头像上传失败');
		console.error('[chooseAvatar] upload failed:', msg, error);
		uni.showModal({
			title: '头像上传失败',
			content: `${msg}（当前仅本地预览，请检查后端服务连接后重试）`,
			showCancel: false,
		});
	} finally {
		profileUploading.value = false;
	}
}

function onNicknameBlur(event: { detail?: { value?: string } }) {
	const value = event?.detail?.value;
	if (typeof value === 'string') {
		profileDraftNickname.value = value;
	}
}

async function saveWechatProfile() {
	const nickname = profileDraftNickname.value.trim();
	if (!nickname) {
		uni.showToast({ title: '请点击输入框获取或填写微信昵称', icon: 'none' });
		return;
	}
	profileSaving.value = true;
	try {
		const finalAvatar =
			profileDraftAvatar.value && !isTemporaryMediaPath(profileDraftAvatar.value)
				? profileDraftAvatar.value
				: '';
		await session.updateProfile({
			nickname,
			...(finalAvatar ? { avatar: finalAvatar } : {}),
		});
		if (profilePreviewAvatar.value) {
			localSavedAvatarPreview.value = profilePreviewAvatar.value;
		}
		showProfileModal.value = false;
		uni.showToast({ title: '已同步微信头像与昵称', icon: 'success' });
	} catch (error) {
		uni.showToast({
			title: error instanceof Error ? error.message : '保存失败，请重试',
			icon: 'none',
		});
	} finally {
		profileSaving.value = false;
	}
}

const interestTags = computed(() => tagNames(session.preferences.tagIds));

async function login() {
	if (session.remoteLoading || !scope.active) return;
	const expectedRevision = session.authRevision + 1;
	const lifetime = scope.lifetime;
	try {
		await session.login('wechat');
		if (
			!scope.active ||
			lifetime !== scope.lifetime ||
			expectedRevision !== session.authRevision
		)
			return;
		uni.showToast({
			title: '微信登录成功',
			icon: 'none',
		});
		void syncTripCount();
		if (
			session.user &&
			(!session.user.avatar || !session.user.nickname || session.user.nickname === '微信游客')
		) {
			openWechatProfileModal();
		}
	} catch (error) {
		if (
			!scope.active ||
			lifetime !== scope.lifetime ||
			expectedRevision !== session.authRevision ||
			isRequestCancelled(error)
		)
			return;
		uni.showToast({ title: '登录暂时无法完成，请稍后重试。', icon: 'none' });
	}
}

function handleProfileAction() {
	if (DATA_SOURCE !== 'api') return;
	if (!session.user) {
		// #ifdef MP-WEIXIN
		void login();
		// #endif
		// #ifndef MP-WEIXIN
		if (AUTH_MODE === 'wechat') {
			uni.showToast({ title: '请在微信小程序中完成微信授权登录', icon: 'none' });
		} else {
			uni.showToast({ title: '请在微信开发者工具或真机小程序中打开微信授权登录', icon: 'none' });
		}
		// #endif
		return;
	}
	uni.showActionSheet({
		itemList: ['同步账号资料', '退出当前账号', '设置微信头像与昵称'],
		success: ({ tapIndex }) => {
			if (tapIndex === 0) handleRefresh();
			if (tapIndex === 1) handleLogout();
			if (tapIndex === 2) openWechatProfileModal();
		},
	});
}

function handleLogout() {
	if (session.remoteLoading) return;
	session.logout();
	tripCount.value = 0;
}

function handleRefresh() {
	if (!session.user || session.remoteLoading) return;
	void session.refreshRemote(true);
	void syncTripCount();
}
</script>

<template>
	<view class="mine-screen">
		<view class="mine-status-safe" :style="{ height: `${topSafeInset}px` }" />

		<!-- 合并顶部名片与三项统计看板（纯白 20px 圆角卡片） -->
		<view class="mine-profile-card">
			<view
				class="mine-user"
				:class="{ 'mine-user-actionable': profileActionable }"
				@click="handleProfileAction"
			>
				<image
					v-if="displayAvatar"
					:src="displayAvatar"
					class="mine-avatar"
					mode="aspectFill"
					@error="handleMainAvatarError"
				/>
				<view v-else class="mine-avatar mine-avatar-placeholder">
					<image
						class="mine-avatar-default-icon"
						src="/static/icons/default-avatar.png"
						mode="aspectFit"
						aria-hidden="true"
					/>
				</view>
				<text v-if="profileActionable && !session.user" class="mine-wechat-login-pill">
					微信登录
				</text>
				<template v-else>
					<view class="mine-user-content">
						<text class="mine-user-name">{{ displayName }}</text>
						<text v-if="accountDescription" class="mine-user-subtitle">{{
							accountDescription
						}}</text>
					</view>
					<LucideIcon
						v-if="profileActionable"
						name="chevron-right"
						:size="32"
						color="#7D8A82"
					/>
				</template>
			</view>

			<view class="mine-card-divider" />

			<view class="mine-stats">
				<view class="mine-stat" @click="openFavorites">
					<text class="mine-stat-number">{{ session.favoriteIds.length }}</text>
					<text class="mine-stat-label">收藏乡村</text>
				</view>
				<view class="mine-stat" @click="openHistory">
					<text class="mine-stat-number">{{ session.history.length }}</text>
					<text class="mine-stat-label">最近浏览</text>
				</view>
				<view class="mine-stat" @click="openPreferences">
					<text class="mine-stat-number">{{ session.preferences.tagIds.length }}</text>
					<text class="mine-stat-label">旅行兴趣</text>
				</view>
			</view>
		</view>

		<!-- 微信官方头像与昵称授权弹窗 -->
		<view
			v-if="showProfileModal"
			class="wx-profile-mask"
			@click="showProfileModal = false"
			@touchmove.stop.prevent
		>
			<view class="wx-profile-sheet" @click.stop>
				<view class="wx-profile-handle" aria-hidden="true" />
				<view class="wx-profile-header">
					<text class="wx-profile-title">完善资料</text>
					<text class="wx-profile-desc">设置你的头像和昵称，用于评价与行程展示</text>
				</view>

				<view class="wx-avatar-stage">
					<button
						class="wx-avatar-trigger"
						open-type="chooseAvatar"
						:disabled="profileUploading"
						aria-label="选择微信头像"
						@chooseavatar="onChooseWechatAvatar"
					>
						<image
							v-if="modalAvatarSrc"
							:src="modalAvatarSrc"
							class="wx-avatar-circle"
							mode="aspectFill"
							@error="handleDraftAvatarError"
						/>
						<view v-else class="wx-avatar-circle wx-avatar-circle--empty">
							<image
								class="wx-avatar-default-icon"
								src="/static/icons/default-avatar.png"
								mode="aspectFit"
								aria-hidden="true"
							/>
						</view>
						<view class="wx-avatar-camera" aria-hidden="true">
							<image
								class="wx-avatar-camera-icon"
								src="/static/icons/camera.png"
								mode="aspectFit"
								aria-hidden="true"
							/>
						</view>
					</button>
					<text v-if="profileUploading" class="wx-avatar-status">正在上传头像…</text>
				</view>

				<view class="wx-nickname-field">
					<text class="wx-nickname-label">昵称</text>
					<input
						v-model="profileDraftNickname"
						type="nickname"
						class="wx-nickname-input"
						maxlength="50"
						placeholder="点击填入或输入昵称"
						placeholder-class="wx-nickname-placeholder"
						@blur="onNicknameBlur"
					/>
				</view>

				<view class="wx-profile-actions">
					<button class="wx-profile-cancel" @click="showProfileModal = false">稍后再说</button>
					<button
						class="wx-profile-confirm"
						:disabled="profileSaving || profileUploading"
						@click="saveWechatProfile"
					>
						{{ profileSaving ? '保存中...' : '确认同步' }}
					</button>
				</view>
			</view>
		</view>

		<!-- 我的旅行偏好横幅卡片（真实古村实景图 + 柔和森绿渐变遮罩） -->
		<view class="mine-preference-card" @click="openPreferences">
			<image
				src="/static/mine-ui/preference-village-real.jpg"
				class="mine-preference-image"
				mode="aspectFill"
			/>
			<view class="mine-preference-shade" aria-hidden="true" />
			<view class="mine-preference-text">
				<text class="mine-preference-title">我的旅行偏好</text>
				<view v-if="interestTags.length" class="mine-preference-tags">
					<text
						v-for="tag in interestTags"
						:key="tag"
						class="mine-preference-tag"
						>{{ tag }}</text
					>
				</view>
				<text v-else class="mine-preference-interest">还没有设置旅游兴趣</text>
			</view>
			<view class="mine-preference-arrow" aria-hidden="true">
				<LucideIcon
					name="chevron-right"
					:size="32"
					color="rgba(255, 255, 255, 0.9)"
					:stroke-width="1.75"
				/>
			</view>
		</view>

		<!-- 页面 A：“我的”入口菜单卡片（纯白 20px 大圆角 + #F0F1F3 细分割线） -->
		<view class="mine-menu-card">
			<view class="mine-menu-row" @click="openFavorites">
				<view class="mine-row-badge">
					<image class="mine-row-icon" src="/static/icons/favorite-active.png" mode="aspectFit" aria-hidden="true" />
				</view>
				<text class="mine-menu-label">我的收藏</text>
				<view class="mine-menu-trail">
					<LucideIcon name="chevron-right" :size="32" color="#86909C" />
				</view>
			</view>

			<view class="mine-menu-line" />

			<view class="mine-menu-row" @click="openHistory">
				<view class="mine-row-badge">
					<image class="mine-row-icon" src="/static/icons/history.png" mode="aspectFit" aria-hidden="true" />
				</view>
				<text class="mine-menu-label">浏览历史</text>
				<view class="mine-menu-trail">
					<LucideIcon name="chevron-right" :size="32" color="#86909C" />
				</view>
			</view>

			<view class="mine-menu-line" />

			<view class="mine-menu-row" @click="openTrips">
				<view class="mine-row-badge">
					<image class="mine-row-icon" src="/static/icons/trip.png" mode="aspectFit" aria-hidden="true" />
				</view>
				<text class="mine-menu-label">我的乡野行程</text>
				<view class="mine-menu-trail">
					<text v-if="tripCount > 0" class="mine-menu-badge">{{ tripCount }}</text>
					<LucideIcon name="chevron-right" :size="32" color="#86909C" />
				</view>
			</view>

			<view class="mine-menu-line" />

			<view class="mine-menu-row" @click="openRecommendationHistory">
				<view class="mine-row-badge">
					<image class="mine-row-icon" src="/static/icons/recommend-history.png" mode="aspectFit" aria-hidden="true" />
				</view>
				<text class="mine-menu-label">推荐历史</text>
				<view class="mine-menu-trail">
					<LucideIcon name="chevron-right" :size="32" color="#86909C" />
				</view>
			</view>
		</view>
	</view>
</template>

<style scoped lang="scss">
.mine-screen {
	box-sizing: border-box;
	max-width: 750rpx;
	min-height: 100vh;
	margin: 0 auto;
	padding: 0 32rpx calc(144rpx + env(safe-area-inset-bottom));
	background: #f7f8f9;
	color: #1d2129;
}

.mine-status-safe {
	width: 100%;
	min-height: env(safe-area-inset-top);
	flex-shrink: 0;
}

.mine-profile-card {
	box-sizing: border-box;
	margin: 28rpx 0 24rpx;
	border: 1rpx solid #f0f1f3;
	border-radius: 40rpx;
	background: #ffffff;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
	overflow: hidden;
}

.mine-user {
	display: flex;
	align-items: center;
	padding: 32rpx 28rpx 28rpx;
}

.mine-user-actionable {
	transition: opacity 140ms ease;
}

.mine-user-actionable:active {
	opacity: 0.78;
}

.mine-avatar {
	flex-shrink: 0;
	width: 56px;
	height: 56px;
	border-radius: 50%;
	margin-right: 12px;
	background: #f5f6f7;
}

.mine-avatar-placeholder {
	display: flex;
	align-items: center;
	justify-content: center;
}

.mine-avatar-default-icon {
	width: 30px;
	height: 30px;
	display: block;
}

.mine-user-content {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	justify-content: center;
}

.mine-user-name {
	display: block;
	font-size: 34rpx;
	font-weight: 700;
	color: #1d2129;
	line-height: 1.3;
}

.mine-user-subtitle {
	display: block;
	margin-top: 8rpx;
	font-size: 24rpx;
	line-height: 1.45;
	color: #86909c;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.mine-card-divider {
	height: 1rpx;
	margin: 0 28rpx;
	background: #f0f1f3;
}

.mine-stats {
	display: flex;
	align-items: center;
	justify-content: space-around;
	padding: 24rpx 0 28rpx;
}

.mine-stat {
	flex: 1;
	text-align: center;
	transition: opacity 120ms ease;
}

.mine-stat:active {
	opacity: 0.7;
}

.mine-stat + .mine-stat {
	border-left: 1rpx solid #f0f1f3;
}

.mine-stat-number {
	display: block;
	font-size: 40rpx;
	font-weight: 700;
	line-height: 1.25;
	color: #1e4d3b;
	font-variant-numeric: tabular-nums;
}

.mine-stat-label {
	display: block;
	margin-top: 8rpx;
	font-size: 24rpx;
	color: #86909c;
}

.mine-preference-card {
	position: relative;
	display: flex;
	align-items: center;
	overflow: hidden;
	box-sizing: border-box;
	width: 100%;
	min-height: 184rpx;
	border-radius: 40rpx;
	margin-bottom: 24rpx;
	background: #1e4d3b;
	box-shadow: 0 10rpx 26rpx rgba(30, 77, 59, 0.14);
	transition: transform 140ms ease;
}

.mine-preference-card:active {
	transform: scale(0.99);
}

.mine-preference-image {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	object-position: center;
}

.mine-preference-shade {
	position: absolute;
	inset: 0;
	background: linear-gradient(
		90deg,
		rgba(20, 42, 33, 0.72) 0%,
		rgba(20, 42, 33, 0.28) 55%,
		rgba(20, 42, 33, 0.08) 100%
	);
	pointer-events: none;
}

.mine-preference-text {
	position: relative;
	z-index: 1;
	flex: 1;
	padding: 28rpx 20rpx 28rpx 32rpx;
	min-width: 0;
}

.mine-preference-title {
	display: block;
	color: #ffffff;
	font-weight: 700;
	font-size: 32rpx;
	line-height: 1.3;
}

.mine-preference-tags {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
	margin-top: 8px;
}

.mine-preference-tag {
	display: inline-flex;
	align-items: center;
	padding: 3px 10px;
	border-radius: 999px;
	border: 0;
	background: rgba(255, 255, 255, 0.18);
	backdrop-filter: blur(6px);
	-webkit-backdrop-filter: blur(6px);
	color: rgba(255, 255, 255, 0.94);
	font-size: 11.5px;
	font-weight: 500;
	line-height: 1.3;
	white-space: nowrap;
}

.mine-preference-interest {
	display: block;
	margin-top: 12rpx;
	color: rgba(255, 255, 255, 0.94);
	font-size: 26rpx;
	font-weight: 500;
	line-height: 1.45;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.mine-preference-arrow {
	position: relative;
	z-index: 1;
	flex-shrink: 0;
	width: 28px;
	height: 28px;
	margin-right: 16px;
	border-radius: 50%;
	background: rgba(255, 255, 255, 0.14);
	backdrop-filter: blur(4px);
	-webkit-backdrop-filter: blur(4px);
	display: flex;
	align-items: center;
	justify-content: center;
}

/* 纯白 20px (40rpx) 大圆角功能入口卡片 */
.mine-menu-card {
	box-sizing: border-box;
	margin-bottom: 24rpx;
	padding: 8rpx 28rpx;
	border: 1rpx solid #f0f1f3;
	border-radius: 40rpx;
	background: #ffffff;
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04);
}

.mine-menu-row {
	display: flex;
	align-items: center;
	min-height: 112rpx;
	gap: 20rpx;
	transition: opacity 120ms ease;
}

.mine-menu-row:active {
	opacity: 0.72;
}

.mine-row-badge {
	flex-shrink: 0;
	width: 68rpx;
	height: 68rpx;
	border-radius: 20rpx;
	background: #f5f6f7;
	display: flex;
	align-items: center;
	justify-content: center;
}

.mine-row-icon {
	width: 38rpx;
	height: 38rpx;
	display: block;
}

.mine-menu-label {
	flex: 1;
	min-width: 0;
	font-size: 29rpx;
	font-weight: 600;
	color: #1d2129;
	line-height: 1.35;
}

.mine-menu-trail {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 12rpx;
}

.mine-menu-badge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 40rpx;
	height: 36rpx;
	padding: 0 12rpx;
	border-radius: 999rpx;
	background: #f2f3f5;
	color: #4e5969;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1;
	font-variant-numeric: tabular-nums;
	box-sizing: border-box;
}

.mine-menu-line {
	height: 1rpx;
	background: #f0f1f3;
}

.mine-wechat-login-pill {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	height: 35px;
	line-height: 35px;
	padding: 0 20px;
	border-radius: 999px;
	background: #1e4d3b;
	color: #ffffff;
	font-size: 13px;
	font-weight: 500;
	letter-spacing: 0.02em;
	box-shadow: 0 2px 8px rgba(30, 77, 59, 0.12);
}

.wx-profile-mask {
	position: fixed;
	inset: 0;
	z-index: 9999;
	background: rgba(18, 28, 22, 0.45);
	display: flex;
	align-items: flex-end;
	justify-content: center;
}

.wx-profile-sheet {
	width: 100%;
	max-width: 750rpx;
	background: #ffffff;
	border-radius: 24px 24px 0 0;
	padding: 12px 24px calc(24px + var(--window-bottom, 0px) + constant(safe-area-inset-bottom));
	padding: 12px 24px calc(24px + var(--window-bottom, 0px) + env(safe-area-inset-bottom));
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	align-items: stretch;
	box-shadow: 0 -8px 28px rgba(18, 28, 22, 0.12);
}

.wx-profile-handle {
	width: 36px;
	height: 4px;
	margin: 0 auto 18px;
	border-radius: 999px;
	background: #dce2de;
}

.wx-profile-header {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: 6px;
}

.wx-profile-title {
	font-size: 17px;
	font-weight: 600;
	color: #17211c;
	line-height: 1.35;
}

.wx-profile-desc {
	font-size: 12.5px;
	color: #7d8c84;
	line-height: 1.45;
	white-space: nowrap;
}

.wx-avatar-stage {
	display: flex;
	flex-direction: column;
	align-items: center;
	margin: 22px 0 20px;
}

.wx-avatar-trigger {
	position: relative;
	width: 72px;
	height: 72px;
	margin: 0;
	padding: 0;
	border: 0;
	border-radius: 50%;
	background: transparent;
	overflow: visible;
	line-height: 1;
	transition: transform 140ms ease;
}

.wx-avatar-trigger::after {
	border: 0;
}

.wx-avatar-trigger:active {
	transform: scale(0.96);
}

.wx-avatar-circle {
	width: 72px;
	height: 72px;
	border-radius: 50%;
	display: block;
	background: #f2f3f5;
}

.wx-avatar-circle--empty {
	display: flex;
	align-items: center;
	justify-content: center;
}

.wx-avatar-default-icon {
	width: 38px;
	height: 38px;
	display: block;
}

.wx-avatar-camera {
	position: absolute;
	right: 0;
	bottom: 0;
	width: 22px;
	height: 22px;
	border-radius: 50%;
	background: #ffffff;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
}

.wx-avatar-camera-icon {
	width: 12px;
	height: 12px;
	display: block;
	opacity: 0.78;
}

.wx-avatar-status {
	margin-top: 8px;
	font-size: 12px;
	color: #86909c;
}

.wx-nickname-field {
	display: flex;
	align-items: center;
	gap: 14px;
	height: 44px;
	padding: 0 16px;
	border-radius: 12px;
	background: #f5f6f8;
	box-sizing: border-box;
}

.wx-nickname-label {
	font-size: 14px;
	font-weight: 500;
	color: #17211c;
	flex-shrink: 0;
	white-space: nowrap;
}

.wx-nickname-input {
	flex: 1;
	min-width: 0;
	height: 44px;
	font-size: 14px;
	color: #17211c;
}

.wx-nickname-placeholder {
	color: #9aa7a0;
	font-size: 14px;
}

.wx-profile-actions {
	display: flex;
	flex-direction: row;
	gap: 12px;
	margin-top: 22px;
}

.wx-profile-cancel,
.wx-profile-confirm {
	flex: 1;
	height: 44px;
	line-height: 44px;
	border: 0;
	border-radius: 999px;
	font-size: 14px;
	font-weight: 500;
	margin: 0;
	transition: transform 140ms ease, opacity 140ms ease;
}

.wx-profile-cancel {
	background: #f4f6f5;
	color: #53635b;
}

.wx-profile-confirm {
	background: #1e4d3b;
	color: #ffffff;
	box-shadow: 0 6px 16px rgba(30, 77, 59, 0.16);
}

.wx-profile-cancel:active,
.wx-profile-confirm:active {
	transform: scale(0.97);
}

.wx-profile-confirm[disabled] {
	opacity: 0.6;
}

.wx-profile-cancel::after,
.wx-profile-confirm::after {
	border: 0;
}
</style>
