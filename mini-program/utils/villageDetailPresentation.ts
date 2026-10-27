import { environmentView } from './environmentPresentation';
import { realVillage } from './scoreDisplay';
import { tagNames } from '../config/tourism';
import type { Resource, Village } from '../types/tourism';

export type VillageResourceKind = 'scenic-spots' | 'homestays' | 'foods';
export interface VillageResourcePreview {
	kind: VillageResourceKind;
	label: string;
	index: number;
	resource: Resource;
}

export function coreEnvironmentRows(village: Village) {
	return environmentView(village, village.environment)
		.rows.filter((row) => row.score !== null)
		.slice(0, 4);
}

export function galleryEcologyTag(village: Village): string | null {
	const view = environmentView(village, village.environment);
	return realVillage(village) &&
		village.environment.sourceType !== 'demo' &&
		village.environment.status === 'complete' &&
		view.total !== null &&
		!view.sourcePending &&
		village.environment.level === '优秀'
		? '生态优选'
		: null;
}

export function hasAverageCost(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function safeText(value: unknown) {
	return typeof value === 'string' && value.trim() ? value.trim() : '暂无信息';
}

export function villageKeyFacts(village: Village) {
	const tags = tagNames(village.tagIds);
	return [
		{ key: 'season', label: '推荐季节', value: safeText(village.season), icon: 'calendar' },
		{
			key: 'audience',
			label: '适合人群',
			value: tags.includes('亲子') ? '亲子' : '暂无信息',
			icon: 'users',
		},
		{
			key: 'hours',
			label: '开放时间',
			value: safeText(village.openingHours),
			icon: 'clock',
		},
		{
			key: 'experience',
			label: '特色体验',
			value: tags.length ? tags.join(' / ') : '暂无信息',
			icon: 'leaf',
		},
	];
}

export function villageResourcePreviews(village: Village): VillageResourcePreview[] {
	const groups: {
		kind: VillageResourceKind;
		label: string;
		items: Resource[];
	}[] = [
		{ kind: 'scenic-spots', label: '景点与风景', items: village.scenicSpots },
		{ kind: 'homestays', label: '乡间住宿', items: village.homestays },
		{ kind: 'foods', label: '乡土风味', items: village.foods },
	];
	return groups.flatMap(({ kind, label, items }) =>
		items.map((resource, index) => ({ kind, label, index, resource })),
	);
}
