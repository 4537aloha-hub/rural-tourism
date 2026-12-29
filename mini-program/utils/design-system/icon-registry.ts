export const RUI_ICON_REGISTRY = {
	recommendation: { brand: 'compass-green' },
	search: { brand: 'search-green' },
	clear: { muted: 'close-gray' },
	forward: { muted: 'chevron-right-gray' },
	resource: { brand: 'image-green' },
	filter: { brand: 'filter-green' },
	route: { brand: 'route-green' },
} as const satisfies Record<string, Partial<Record<RuiIconTone, string>>>;

export type RuiIconName =
	| keyof typeof RUI_ICON_REGISTRY
	| 'ecology'
	| 'lodging'
	| 'family'
	| 'harvest'
	| 'favorite'
	| 'favorite-filled'
	| 'back'
	| 'calendar'
	| 'clock';
export type RuiIconTone = 'brand' | 'muted' | 'accent' | 'inverse';
export type RuiIconSize = 'small' | 'medium' | 'large';

export function isRuiIconName(value: unknown): value is RuiIconName {
	return typeof value === 'string' && Object.prototype.hasOwnProperty.call(RUI_ICON_REGISTRY, value);
}

const toneFallback: Record<RuiIconTone, RuiIconTone[]> = {
	brand: ['brand', 'muted'],
	muted: ['muted', 'brand'],
	accent: ['accent', 'brand', 'muted'],
	inverse: ['inverse', 'brand', 'muted'],
};

export function resolveRuiIconStem(name: RuiIconName, tone: RuiIconTone = 'brand'): string {
	const icon = (RUI_ICON_REGISTRY as Record<string, Partial<Record<RuiIconTone, string>>>)[
		name as string
	];
	if (!icon) throw new Error(`Unknown RUI icon "${name}".`);
	for (const candidate of toneFallback[tone]) {
		const stem = icon[candidate];
		if (stem) return stem;
	}
	throw new Error(`RUI icon "${name}" has no compatible pre-colored asset.`);
}

export function resolveRuiIconPath(
	name: RuiIconName,
	tone: RuiIconTone = 'brand',
	assetRoot = '/static/ui',
): string {
	const root = assetRoot.replace(/\/$/, '');
	return `${root}/icons/${resolveRuiIconStem(name, tone)}-72.png`;
}

export function tryResolveRuiIconPath(
	name: unknown,
	tone: RuiIconTone = 'brand',
	assetRoot = '/static/ui',
): string | null {
	if (!isRuiIconName(name)) return null;
	try {
		return resolveRuiIconPath(name, tone, assetRoot);
	} catch {
		return null;
	}
}
