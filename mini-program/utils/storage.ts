import { defaultPreferences } from '../config/tourism';
import { validatePreferences } from '../mock/recommendation';
import type { LocalState } from '../types/tourism';

export const LOCAL_STATE_KEY = 'rural-tourism:demo:v1';
export interface StorageAdapter {
	get(key: string): unknown;
	set(key: string, value: string): void;
}
export const uniStorage: StorageAdapter = {
	get: (key) => uni.getStorageSync(key),
	set: (key, value) => uni.setStorageSync(key, value),
};
export function emptyLocalState(): LocalState {
	return { version: 1, preferences: defaultPreferences(), favoriteIds: [], history: [] };
}
export function loadLocalState(storage: StorageAdapter): { state: LocalState; warning: string } {
	try {
		const raw = storage.get(LOCAL_STATE_KEY);
		if (raw === undefined || raw === null || raw === '')
			return { state: emptyLocalState(), warning: '' };
		const value = (typeof raw === 'string' ? JSON.parse(raw) : raw) as LocalState;
		const isId = (id: unknown) => Number.isInteger(id) && Number(id) > 0;
		if (
			!value ||
			value.version !== 1 ||
			!Array.isArray(value.favoriteIds) ||
			!value.favoriteIds.every(isId) ||
			!Array.isArray(value.history) ||
			!value.history.every(
				(entry) =>
					entry &&
					isId(entry.villageId) &&
					typeof entry.viewedAt === 'string' &&
					Number.isFinite(Date.parse(entry.viewedAt)),
			)
		)
			throw new Error('Invalid local state');
		return {
			state: {
				version: 1,
				preferences: validatePreferences(value.preferences),
				favoriteIds: [...new Set(value.favoriteIds)].slice(0, 100),
				history: value.history.slice(0, 20),
			},
			warning: '',
		};
	} catch {
		return { state: emptyLocalState(), warning: '本地记录暂时无法读取，已使用默认设置。' };
	}
}
export function saveLocalState(storage: StorageAdapter, state: LocalState): boolean {
	try {
		storage.set(LOCAL_STATE_KEY, JSON.stringify(state));
		return true;
	} catch {
		return false;
	}
}
