import type { Coordinates, Village } from '../types/tourism';
export function isDemoVillage(village: Village) {
	return village.provenance?.kind === 'demo' || village.sourceType === 'demo';
}
export function villageFieldIsPubliclyVerified(village: Village, fieldPath: string) {
	if (isDemoVillage(village)) return true;
	const provenance = village.provenance;
	if (provenance?.kind !== 'real' || provenance.reviewStatus === 'rejected') return false;
	const evidence = provenance.fieldEvidence?.find((field) => field.fieldPath === fieldPath);
	if (evidence)
		return evidence.verificationStatus === 'verified' && evidence.reviewStatus !== 'rejected';
	return provenance.reviewStatus === 'approved' && provenance.verificationStatus === 'recorded';
}
export function villageHasVerifiedLocation(village: Village) {
	if (isDemoVillage(village)) return true;
	const evidence = village.provenance?.fieldEvidence?.find(
		(field) => field.fieldPath === 'coordinates',
	);
	if (evidence)
		return (
			evidence.verificationStatus === 'verified' &&
			evidence.reviewStatus !== 'rejected' &&
			village.provenance?.kind === 'real' &&
			village.provenance.coordinateSystem !== 'unknown'
		);
	return (
		village.provenance?.kind === 'real' &&
		village.provenance.reviewStatus === 'approved' &&
		village.provenance.verificationStatus === 'recorded' &&
		village.provenance.coordinateSystem !== 'unknown'
	);
}
export function villageHasDisplayableLocation(village: Village) {
	if (isDemoVillage(village)) return true;
	const provenance = village.provenance;
	if (provenance?.reviewStatus === 'rejected') return false;
	const evidence = provenance?.fieldEvidence?.find(
		(field) => field.fieldPath === 'coordinates',
	);
	if (evidence?.reviewStatus === 'rejected') return false;
	return true;
}
export function villageLocationText(village: Village): string | null {
	if (isDemoVillage(village)) return '示例位置 · 非真实地址';
	const address = typeof village.address === 'string' ? village.address.trim() : '';
	return address && villageFieldIsPubliclyVerified(village, 'address') ? address : null;
}
export function locatedVillages(villages: Village[]): (Village & { coordinates: Coordinates })[] {
	return villages.filter(
		(v): v is Village & { coordinates: Coordinates } =>
			villageHasVerifiedLocation(v) &&
			v.coordinates !== null &&
			Number.isFinite(v.coordinates.longitude) &&
			Math.abs(v.coordinates.longitude) <= 180 &&
			Number.isFinite(v.coordinates.latitude) &&
			Math.abs(v.coordinates.latitude) <= 90,
	);
}
export function costText(cost: number | null) {
	return cost === null || !Number.isFinite(cost) ? '暂无消费信息' : `¥${cost}`;
}
// 相册缺失时复用已有封面，不用演示图片补齐真实乡村。
export function villageImageUrls(cover: unknown, gallery: unknown): string[] {
	const images = Array.isArray(gallery)
		? gallery.filter((value): value is string => typeof value === 'string' && !!value.trim())
		: [];
	const unique = [...new Set(images.map((value) => value.trim()))];
	return unique.length ? unique : typeof cover === 'string' && cover.trim() ? [cover.trim()] : [];
}

const SCENERY_FALLBACK_COVERS = [
	'/static/images/tea-village.jpg',
	'/static/images/lake-village.jpg',
	'/static/images/terrace-village.jpg',
] as const;

// 当乡村未收录授权实拍封面或图片加载失败时，按风貌特征或稳定编号提供 1080p 清晰自然风光兜底图（不修改原始 cover/provenance 字段）。
export function villageFallbackCover(
	village?: Pick<Village, 'id' | 'name' | 'subtitle' | 'introduction'> | null,
): string {
	if (!village) return SCENERY_FALLBACK_COVERS[0];
	const text = `${village.name ?? ''} ${village.subtitle ?? ''} ${village.introduction ?? ''}`;
	if (/水乡|湿地|桑基鱼塘|鱼桑|湖|溪|滨水|垂钓|荷/.test(text)) {
		return SCENERY_FALLBACK_COVERS[1];
	}
	if (/梯田|稻田|稻香|农耕|采摘|丰收|田园/.test(text)) {
		return SCENERY_FALLBACK_COVERS[2];
	}
	if (/余村|茶|竹|山|林|矿山修复|绿水青山/.test(text)) {
		return SCENERY_FALLBACK_COVERS[0];
	}
	const idx = Math.abs(Math.trunc(Number(village.id) || 0)) % SCENERY_FALLBACK_COVERS.length;
	return SCENERY_FALLBACK_COVERS[idx]!;
}
