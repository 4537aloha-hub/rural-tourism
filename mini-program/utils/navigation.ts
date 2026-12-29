import { useSessionStore } from '../stores/session';
import { useComparisonStore } from '../stores/comparison';

function failed() {
	uni.showToast({ title: '页面暂时无法打开，请重试', icon: 'none' });
}
export function openResource(kind: string, villageId: number, index: number, resourceId?: number) {
	uni.navigateTo({
		url: `/pages-sub/resource/detail?kind=${encodeURIComponent(kind)}&villageId=${villageId}&index=${index}${resourceId ? `&resourceId=${resourceId}` : ''}`,
		fail: failed,
	});
}
export function openActivity(id: number) {
	uni.navigateTo({ url: `/pages-sub/activity/detail?id=${id}`, fail: failed });
}
export function openTrips() {
	uni.navigateTo({ url: '/pages-sub/trips/index', fail: failed });
}
export function openTrip(id: number) {
	uni.navigateTo({ url: `/pages-sub/trips/detail?id=${id}`, fail: failed });
}
export function openRecommendationHistory() {
	uni.navigateTo({ url: '/pages-sub/recommendation/history', fail: failed });
}
export function openRecommendationRun(id: number) {
	uni.navigateTo({ url: `/pages-sub/recommendation/detail?id=${id}`, fail: failed });
}
export function openVillage(id: number) {
	uni.navigateTo({ url: `/pages-sub/village/detail?id=${id}`, fail: failed });
}
export function openComparison() {
	if (!useComparisonStore().canCompare) {
		uni.showToast({ title: '至少选择2个乡村才能对比', icon: 'none' });
		return;
	}
	uni.navigateTo({ url: '/pages-sub/comparison/index', fail: failed });
}
export function openVillageList(keyword = '') {
	uni.navigateTo({
		url: `/pages-sub/village/list?keyword=${encodeURIComponent(keyword)}`,
		fail: failed,
	});
}
export async function openPreferences() {
	await useSessionStore().ensureReady();
	uni.navigateTo({ url: '/pages-sub/preferences/index', fail: failed });
}
export function openUser() {
	uni.switchTab({ url: '/pages/user/index', fail: failed });
}
export function openFavorites() {
	uni.navigateTo({ url: '/pages-sub/favorites/index', fail: failed });
}
export function openHistory() {
	uni.navigateTo({ url: '/pages-sub/history/index', fail: failed });
}
export function openAiAssistant() {
	uni.navigateTo({ url: '/pages-sub/ai-assistant/index', fail: failed });
}
export function explore(keyword = '', tagId: number | null = null) {
	useSessionStore().discovery = { keyword, tagId };
	uni.switchTab({ url: '/pages/recommend/index', fail: failed });
}
