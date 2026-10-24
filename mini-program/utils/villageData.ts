import type { Coordinates, Village } from '../types/tourism';
export function locatedVillages(villages: Village[]): (Village & { coordinates: Coordinates })[] {
	return villages.filter(
		(v): v is Village & { coordinates: Coordinates } =>
			v.coordinates !== null &&
			Number.isFinite(v.coordinates.longitude) &&
			Math.abs(v.coordinates.longitude) <= 180 &&
			Number.isFinite(v.coordinates.latitude) &&
			Math.abs(v.coordinates.latitude) <= 90,
	);
}
export function costText(cost: number | null) {
	return cost === null || !Number.isFinite(cost) ? '费用待核实' : `¥${cost}`;
}
// 相册缺失时复用已有封面，不用演示图片补齐真实乡村。
export function villageImageUrls(cover: unknown, gallery: unknown): string[] {
	const images = Array.isArray(gallery)
		? gallery.filter((value): value is string => typeof value === 'string' && !!value.trim())
		: [];
	const unique = [...new Set(images.map((value) => value.trim()))];
	return unique.length ? unique : typeof cover === 'string' && cover.trim() ? [cover.trim()] : [];
}
