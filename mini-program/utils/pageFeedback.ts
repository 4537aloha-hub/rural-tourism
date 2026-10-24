import type { Village } from '../types/tourism';
import { ecologyExplanation } from './recommendationExplanation';
import { levelColor } from './location';

export type FeedbackKind = 'loading' | 'error' | 'empty' | 'hidden';
export function feedbackKind(loading = false, error = '', empty = false): FeedbackKind {
	return loading ? 'loading' : error.trim() ? 'error' : empty ? 'empty' : 'hidden';
}
// 仅用于按钮提交互斥，不合并网络请求、不缓存结果、不自动重试。
export async function withBusyAction(
	busy: { value: boolean },
	action: () => Promise<void>,
	current: () => boolean = () => true,
) {
	if (busy.value) return false;
	busy.value = true;
	try {
		await action();
		return true;
	} finally {
		if (current()) busy.value = false;
	}
}
export function villageMapFeedback(village: Village) {
	const ecology = ecologyExplanation(village);
	const level = ecology.score === null ? null : village.environment.level;
	return {
		label: ecology.label,
		note: ecology.note,
		// 缺少返回等级时用中性颜色，不在此处推断新等级。
		color: level ? levelColor(ecology.score, level) : levelColor(null),
	};
}
