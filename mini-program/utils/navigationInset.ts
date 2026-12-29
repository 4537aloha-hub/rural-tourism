export interface CustomNavMetrics {
	statusBarHeight: number;
	navBarHeight: number;
	capsuleTop: number;
	capsuleHeight: number;
	capsuleRightGap: number;
}

// 统一计算系统状态栏与微信小程序右上角胶囊对齐尺寸，确保返回按钮与胶囊严格水平居中对齐。
export function getCustomNavMetrics(fallbackStatus = 20): CustomNavMetrics {
	const defaultBarHeight = 44;
	const defaultCapsuleHeight = 32;
	try {
		if (typeof uni === 'undefined') {
			return {
				statusBarHeight: fallbackStatus,
				navBarHeight: defaultBarHeight,
				capsuleTop: fallbackStatus + 6,
				capsuleHeight: defaultCapsuleHeight,
				capsuleRightGap: 0,
			};
		}
		const info =
			typeof uni.getWindowInfo === 'function'
				? uni.getWindowInfo()
				: uni.getSystemInfoSync?.();
		const statusBarHeight =
			typeof info?.statusBarHeight === 'number' && info.statusBarHeight >= 0
				? info.statusBarHeight
				: fallbackStatus;
		const windowWidth =
			typeof info?.windowWidth === 'number' && info.windowWidth > 0 ? info.windowWidth : 375;

		const capsule =
			typeof wx !== 'undefined' && typeof wx.getMenuButtonBoundingClientRect === 'function'
				? wx.getMenuButtonBoundingClientRect()
				: null;

		if (
			capsule &&
			Number.isFinite(capsule.top) &&
			Number.isFinite(capsule.height) &&
			capsule.height > 0 &&
			capsule.top >= statusBarHeight
		) {
			const topGap = Math.max(4, capsule.top - statusBarHeight);
			const navBarHeight = Math.round(capsule.height + topGap * 2);
			const capsuleRightGap =
				Number.isFinite(capsule.left) && capsule.left > 0
					? Math.max(0, Math.round(windowWidth - capsule.left + 8))
					: 0;
			return {
				statusBarHeight,
				navBarHeight,
				capsuleTop: capsule.top,
				capsuleHeight: capsule.height,
				capsuleRightGap,
			};
		}

		return {
			statusBarHeight,
			navBarHeight: defaultBarHeight,
			capsuleTop: statusBarHeight + 6,
			capsuleHeight: defaultCapsuleHeight,
			capsuleRightGap: 0,
		};
	} catch {
		return {
			statusBarHeight: fallbackStatus,
			navBarHeight: defaultBarHeight,
			capsuleTop: fallbackStatus + 6,
			capsuleHeight: defaultCapsuleHeight,
			capsuleRightGap: 0,
		};
	}
}

// 统一计算系统状态栏与微信小程序胶囊底部安全留白，避免各页面重复计算出现高度偏差。
export function getStatusBarInset(fallback = 20): number {
	const metrics = getCustomNavMetrics(fallback);
	return Math.max(metrics.statusBarHeight, metrics.capsuleTop + metrics.capsuleHeight - 36);
}

// 计算无自定义导航栏页面顶部避让状态栏与微信右上角胶囊的安全高度（px）。
// 微信小程序端从胶囊底边下方预留完整导航高度与底边距，H5 等无胶囊环境仅保留轻量顶部安全留白。
export function getCapsuleBottomInset(fallbackStatus = 20, minCapsuleGap = 6): number {
	const metrics = getCustomNavMetrics(fallbackStatus);
	const hasWechatCapsule = typeof wx !== 'undefined' || metrics.capsuleRightGap > 0;
	if (hasWechatCapsule) {
		return Math.max(
			metrics.statusBarHeight + metrics.navBarHeight,
			metrics.capsuleTop + metrics.capsuleHeight + Math.max(0, minCapsuleGap),
		);
	}
	return Math.max(metrics.statusBarHeight, 8);
}
