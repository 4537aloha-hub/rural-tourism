import { tagNames } from '../../config/tourism';
import type { Village } from '../../types/tourism';
import type { Coordinates } from '../../utils/location';
import { levelColor } from '../../utils/location';
import { villageMapFeedback } from '../../utils/pageFeedback';
import { uniqueLocated } from '../../utils/pagedList';
import { isDemoVillage, villageHasDisplayableLocation } from '../../utils/villageData';

// 保留既有等级颜色映射供原生地图标点使用，不在展示层计算或更改等级边界。
export const MAP_LEVELS = [
	{ name: '优秀', icon: 'excellent' },
	{ name: '良好', icon: 'good' },
	{ name: '一般', icon: 'fair' },
	{ name: '较差', icon: 'weak' },
	{ name: '差', icon: 'poor' },
	{ name: '不足', icon: 'insufficient' },
].map((item) => ({
	...item,
	color: item.name === '不足' ? levelColor(null) : levelColor(0, item.name),
}));

// 面向游客的精简正向图例：仅保留“生态示范 / 生态优良 / 生态良好 / 资料收录中”。
export const MAP_LEGEND_ITEMS = [
	{ name: '生态示范', color: '#1E4D36' },
	{ name: '生态优良', color: '#3E7B59' },
	{ name: '生态良好', color: '#7FA689' },
	{ name: '资料收录中', color: '#9AA89F' },
] as const;

export function formatOrdinal(index: number): string {
	return String(Math.max(1, index)).padStart(2, '0');
}

export function compactRegionText(village: Village): string {
	const addressEvidence = village.provenance?.fieldEvidence?.find(
		(entry) => entry.fieldPath === 'address',
	);
	if (addressEvidence?.verificationStatus === 'rejected') return '';
	const raw = village.address?.trim();
	if (!raw) return '';
	const cityDistrict = raw.match(/([一-龥]{2,6}?)市([一-龥]{2,6}?)[区县市]/);
	if (cityDistrict) {
		const city = cityDistrict[1]!.replace(/^.+省/, '').replace(/^.+自治区/, '');
		return `${city} · ${cityDistrict[2]}`;
	}
	const cleaned = raw.replace(/周边（演示位置）|（演示位置）|\(演示位置\)/g, '').trim();
	if (cleaned.includes('·')) {
		const parts = cleaned
			.split('·')
			.map((part) => part.trim())
			.filter(Boolean);
		if (parts.length >= 2) return `${parts[0]} · ${parts[1]}`;
		return parts[0] ?? '';
	}
	const provCity = cleaned.match(/([一-龥]{2,6}?)省([一-龥]{2,6}?)市/);
	if (provCity) return `${provCity[1]} · ${provCity[2]}`;
	return cleaned.length > 10 ? cleaned.slice(0, 10) : cleaned;
}

export function villageFeatureTags(village: Village, max = 3): string[] {
	const fromSubtitle = (village.subtitle ?? '')
		.split(/[·•、,，/|｜]+/)
		.map((item) => item.trim())
		.filter(Boolean);
	const fromTags = tagNames(village.tagIds ?? []);
	return [...new Set([...fromSubtitle, ...fromTags])].slice(0, max);
}

export interface ProjectedMapPin {
	id: number;
	name: string;
	ordinal: string;
	xPercent: number;
	yPercent: number;
	color: string;
}

export function projectMapPins(
	villages: (Village & { coordinates: Coordinates })[],
	sequence: Map<number, number>,
): ProjectedMapPin[] {
	if (!villages.length) return [];
	const lngs = villages.map((v) => v.coordinates.longitude);
	const lats = villages.map((v) => v.coordinates.latitude);
	const minLng = Math.min(...lngs);
	const maxLng = Math.max(...lngs);
	const minLat = Math.min(...lats);
	const maxLat = Math.max(...lats);
	const spanLng = maxLng - minLng;
	const spanLat = maxLat - minLat;

	return villages.map((v, idx) => {
		const feedback = villageMapFeedback(v);
		const xRatio =
			spanLng > 0.0001
				? (v.coordinates.longitude - minLng) / spanLng
				: villages.length === 1
					? 0.48
					: (idx + 0.5) / villages.length;
		const yRatio =
			spanLat > 0.0001
				? 1 - (v.coordinates.latitude - minLat) / spanLat
				: 0.45 + ((idx % 3) - 1) * 0.12;
		return {
			id: v.id,
			name: v.name,
			ordinal: formatOrdinal(sequence.get(v.id) ?? idx + 1),
			xPercent: Math.round((16 + xRatio * 64) * 10) / 10,
			yPercent: Math.round((20 + yRatio * 48) * 10) / 10,
			color: feedback.color,
		};
	});
}

// 柔和矢量地形等高线与淡绿水系纹理 SVG（跨 H5 / 微信小程序通用）
const TERRAIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#EEF3EC"/>
      <stop offset="55%" stop-color="#E7EFE5"/>
      <stop offset="100%" stop-color="#E1EBE0"/>
    </linearGradient>
    <linearGradient id="river" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#CFE2D8" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#DCEBE3" stop-opacity="0.5"/>
    </linearGradient>
  </defs>
  <rect width="640" height="420" fill="url(#bg)"/>
  <path d="M-20,295 C95,258 175,335 288,285 C398,236 476,170 660,192 L660,218 C485,196 410,262 298,312 C180,362 96,284 -20,322 Z" fill="url(#river)"/>
  <path d="M-30,72 C70,40 162,92 252,58 C345,24 445,10 562,64 C600,82 628,88 665,78" fill="none" stroke="#CEDBC9" stroke-width="1.4" opacity="0.85"/>
  <path d="M-30,118 C82,82 178,136 276,98 C372,60 472,48 588,108 C622,126 645,126 665,120" fill="none" stroke="#CEDBC9" stroke-width="1.25" opacity="0.72"/>
  <path d="M-25,168 C90,132 194,186 294,144 C392,104 494,96 614,158" fill="none" stroke="#D3DFCF" stroke-width="1.1" opacity="0.65"/>
  <path d="M68,26 C118,52 146,112 96,154 C46,196 -12,174 -22,126" fill="none" stroke="#C8D7C4" stroke-width="1.15" opacity="0.68"/>
  <path d="M468,38 C538,20 606,58 594,116 C582,170 492,186 436,144 C394,112 414,52 468,38 Z" fill="none" stroke="#C8D7C4" stroke-width="1.2" opacity="0.65"/>
  <path d="M482,62 C528,50 572,76 564,112 C556,144 502,154 468,128 C442,108 452,70 482,62 Z" fill="none" stroke="#D1DEC9" stroke-width="1" opacity="0.6"/>
  <path d="M-20,356 C102,326 202,388 326,342 C442,298 532,272 662,312" fill="none" stroke="#C9D7C5" stroke-width="1.25" opacity="0.72"/>
  <path d="M126,396 C214,364 316,396 426,356 C512,324 584,316 660,348" fill="none" stroke="#D4DFCF" stroke-width="1.1" opacity="0.6"/>
  <circle cx="136" cy="96" r="2.2" fill="#B5C8B3" opacity="0.65"/>
  <circle cx="514" cy="102" r="2.2" fill="#B5C8B3" opacity="0.65"/>
  <circle cx="332" cy="236" r="2" fill="#B5C8B3" opacity="0.55"/>
</svg>`;

export const MAP_TERRAIN_BACKGROUND = `url("data:image/svg+xml,${encodeURIComponent(TERRAIN_SVG)}")`;

export const MAP_PIN_ICON_PATH = '/static/icons/map-pin.png';

export function mapMarkers(villages: Village[], selected: number | null) {
	return uniqueLocated(villages.filter(villageHasDisplayableLocation)).map((v) => {
		const isSelected = selected === v.id;
		return {
			id: v.id,
			longitude: v.coordinates!.longitude,
			latitude: v.coordinates!.latitude,
			iconPath: MAP_PIN_ICON_PATH,
			width: isSelected ? 36 : 32,
			height: isSelected ? 36 : 32,
			anchor: { x: 0.5, y: 1 },
			zIndex: isSelected ? 10 : 1,
			callout: {
				content: v.name,
				color: isSelected ? '#FFFFFF' : '#1E4D3B',
				bgColor: isSelected ? '#1E4D3B' : '#FFFFFF',
				borderColor: isSelected ? '#1E4D3B' : '#E2EAE5',
				borderWidth: 1,
				fontSize: 12,
				padding: 8,
				borderRadius: 12,
				display: isSelected ? ('ALWAYS' as const) : ('BYCLICK' as const),
			},
		};
	});
}
