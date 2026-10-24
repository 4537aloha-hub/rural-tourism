import { defineStore } from 'pinia';
import { tourismApi } from '../api/tourism';
import type { Preferences } from '../types/tourism';
import type { ComparisonFetcher, ComparisonResult } from '../types/comparison';
import { assertComparisonResult, copyComparisonPreferences } from '../utils/comparison';
import { isRequestCancelled } from '../utils/requestContext';

export const useComparisonStore = defineStore('village-comparison', {
	state: () => ({
		entries: [] as { id: number; name: string }[],
		preferences: null as Preferences | null,
		result: null as ComparisonResult | null,
		loading: false,
		error: '',
		revision: 0,
		requestId: 0,
	}),
	getters: { canCompare: (state) => state.entries.length >= 2 && state.entries.length <= 3 },
	actions: {
		changed() {
			this.revision++;
			this.requestId++;
			this.result = null;
			this.error = '';
			this.loading = false;
		},
		add(village: { id: number; name: string }, preferences: Preferences) {
			if (!Number.isInteger(village.id) || village.id <= 0) return '乡村编号无效';
			if (this.entries.some((entry) => entry.id === village.id)) return '该乡村已在对比中';
			if (this.entries.length >= 3) return '最多对比3个乡村，请先移除一个';
			if (!this.entries.length) this.preferences = copyComparisonPreferences(preferences);
			this.entries.push({ id: village.id, name: village.name });
			this.changed();
			return '已加入对比';
		},
		remove(id: number) {
			this.entries = this.entries.filter((entry) => entry.id !== id);
			if (!this.entries.length) this.preferences = null;
			this.changed();
		},
		toggle(village: { id: number; name: string }, preferences: Preferences) {
			if (this.entries.some((entry) => entry.id === village.id)) {
				this.remove(village.id);
				return '已移出对比';
			}
			return this.add(village, preferences);
		},
		clear() {
			this.entries = [];
			this.preferences = null;
			this.changed();
		},
		usePreferences(preferences: Preferences) {
			this.preferences = copyComparisonPreferences(preferences);
			this.changed();
		},
		async load(fetcher: ComparisonFetcher = tourismApi.compare) {
			if (this.loading) return;
			const current = ++this.requestId;
			this.result = null;
			this.error = '';
			if (!this.canCompare || !this.preferences) {
				this.loading = false;
				return;
			}
			const ids = this.entries.map((entry) => entry.id),
				preferences = copyComparisonPreferences(this.preferences);
			this.loading = true;
			try {
				const result = await fetcher(ids, preferences);
				assertComparisonResult(result, ids, preferences);
				if (current === this.requestId) this.result = result;
			} catch (error) {
				if (current === this.requestId && !isRequestCancelled(error))
					this.error = error instanceof Error ? error.message : '对比暂时无法加载';
			} finally {
				if (current === this.requestId) this.loading = false;
			}
		},
	},
});
