import type { RuiIconName } from '../design-system/icon-registry';

export type RuiTagTone = 'neutral' | 'brand' | 'accent' | 'success' | 'warning' | 'error';
export type RuiActionSize = 'regular' | 'compact';

export interface RuiInfoItem {
	key: string;
	label: string;
	value: string | number | null | undefined;
	icon?: RuiIconName;
}

export type RuiVillageEcoDisplay =
	| {
			status: 'rated';
			score: number;
			label: string;
			note?: string;
	  }
	| {
			status: 'missing' | 'pending';
			label?: string;
			note?: string;
	  };

export interface RuiVillageCardData {
	name: string;
	cover?: string | null;
	coverLabel?: string;
	coverCredit?: string;
	location?: string | null;
	subtitle?: string | null;
	tags?: readonly string[];
	ecology?: RuiVillageEcoDisplay;
	price?: { value: string; meaning: string } | null;
	demoNotice?: string;
}

export interface RuiEcoMetricDisplay {
	key: string;
	label: string;
	score: number | null;
}
