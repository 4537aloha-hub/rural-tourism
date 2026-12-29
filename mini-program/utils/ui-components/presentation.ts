import type { RuiEcoMetricDisplay, RuiInfoItem } from './types';

export type RuiFeedbackActionState = 'loading' | 'error' | 'empty' | 'hidden';

export function canActivateRuiButton(disabled = false, loading = false): boolean {
	return !disabled && !loading;
}

export function validRuiDisplayScore(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
		? value
		: null;
}

export function canRunRuiFeedbackAction(state: RuiFeedbackActionState, disabled = false): boolean {
	return !disabled && (state === 'error' || state === 'empty');
}

export function readRuiTextInput(event: unknown): string {
	if (!event || typeof event !== 'object') return '';
	const candidate = event as { detail?: { value?: unknown }; target?: { value?: unknown } };
	if (typeof candidate.detail?.value === 'string') return candidate.detail.value;
	return typeof candidate.target?.value === 'string' ? candidate.target.value : '';
}

export function normalizeRuiSearchQuery(value: string): string {
	return value.trim();
}

export function visibleRuiEcoMetrics(metrics: readonly RuiEcoMetricDisplay[]) {
	return metrics.flatMap((metric) => {
		const score = validRuiDisplayScore(metric.score);
		return score === null ? [] : [{ ...metric, score }];
	});
}

export function visibleRuiInfoItems(items: readonly RuiInfoItem[]): RuiInfoItem[] {
	return items.filter(
		(item) =>
			item.value !== null && item.value !== undefined && String(item.value).trim() !== '',
	);
}
