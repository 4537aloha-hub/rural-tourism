import { defineStore } from 'pinia';
import { defaultPreferences } from '../config/tourism';
import { validatePreferences } from '../utils/preferences';
import { loadLocalState, saveLocalState, uniStorage, type StorageAdapter } from '../utils/storage';
import type { BrowsingEntry, Preferences } from '../types/tourism';
import { DATA_SOURCE } from '../api/runtime';
import { userApi, type ApiUser } from '../api/user';
import { ApiError, invalidateReads, isRequestCancelled } from '../utils/request';
import { getToken, getIdentityRevision, restoreToken, setToken } from '../utils/identity';
import { travelApi } from '../api/travel';
import { wechatLoginCode } from '../utils/wechat-login';
import { useComparisonStore } from './comparison';
let initialization: Promise<void> = Promise.resolve();
export const SESSION_SYNC_TTL_MS = 5000;
const remotePending = new WeakMap<
	object,
	{ revision: number; write: number; promise: Promise<void> }
>();

export const useSessionStore = defineStore('demo-session', {
	state: () => ({
		preferences: defaultPreferences(),
		favoriteIds: [] as number[],
		history: [] as BrowsingEntry[],
		initialized: false,
		user: null as ApiUser | null,
		authRevision: 0,
		remoteRevision: 0,
		remoteSyncedAt: 0,
		remoteLoading: false,
		remoteError: '',
		pendingFavorites: [] as number[],
		storageWarning: '',
		discovery: null as { keyword: string; tagId: number | null } | null,
	}),
	actions: {
		loadLocalGuestState(storage: StorageAdapter = uniStorage) {
			const result = loadLocalState(storage);
			this.preferences = result.state.preferences;
			this.favoriteIds = result.state.favoriteIds;
			this.history = result.state.history;
			this.storageWarning = result.warning;
			this.initialized = true;
		},
		hydrate(storage: StorageAdapter = uniStorage) {
			if (this.initialized) return;
			if (DATA_SOURCE === 'api') {
				restoreToken();
				if (getToken()) {
					this.initialized = true;
					initialization = this.refreshRemote();
				} else {
					this.loadLocalGuestState(storage);
					initialization = Promise.resolve();
				}
				return;
			}
			this.loadLocalGuestState(storage);
		},
		async ensureReady() {
			await initialization;
		},
		async refreshRemote(force = true) {
			if (DATA_SOURCE !== 'api' || !getToken()) return;
			const revision = this.authRevision;
			const write = this.remoteRevision;
			if (
				!force &&
				this.user &&
				this.remoteSyncedAt > 0 &&
				Date.now() - this.remoteSyncedAt < SESSION_SYNC_TTL_MS
			)
				return;
			const pending = remotePending.get(this);
			if (pending?.revision === revision && pending.write === write) return pending.promise;
			this.remoteLoading = true;
			this.remoteError = '';
			const promise = (async () => {
				try {
					const [user, preferences, favorites, history] = await Promise.all([
						userApi.profile(),
						userApi.preferences(),
						userApi.favorites(),
						travelApi.history(),
					]);
					if (revision !== this.authRevision || write !== this.remoteRevision) return;
					this.user = user;
					this.preferences = validatePreferences(preferences);
					this.favoriteIds = favorites.villageIds;
					this.history = history.items.map(({ villageId, viewedAt }) => ({
						villageId,
						viewedAt,
					}));
					this.remoteSyncedAt = Date.now();
				} catch (error) {
					if (revision === this.authRevision && write === this.remoteRevision)
						this.handleRemoteError(error);
				} finally {
					if (revision === this.authRevision && write === this.remoteRevision)
						this.remoteLoading = false;
				}
			})();
			remotePending.set(this, { revision, write, promise });
			try {
				await promise;
			} finally {
				if (remotePending.get(this)?.promise === promise) remotePending.delete(this);
			}
		},
		handleRemoteError(error: unknown) {
			if (
				isRequestCancelled(error) ||
				(error instanceof ApiError && error.identityRevision !== getIdentityRevision())
			)
				return;
			if (error instanceof ApiError && error.status === 401) this.logout();
			this.remoteError = error instanceof Error ? error.message : '账号资料暂时无法同步';
		},
		async login(demoKey: 'visitor-a' | 'visitor-b' | 'wechat') {
			this.logout();
			const revision = this.authRevision;
			this.remoteLoading = true;
			try {
				const result =
					demoKey === 'wechat'
						? await userApi.wechatLogin(await wechatLoginCode())
						: await userApi.login(demoKey);
				if (revision !== this.authRevision) return;
				setToken(result.token);
				await this.refreshRemote();
				if (this.remoteError) throw new Error(this.remoteError);
			} catch (error) {
				if (revision === this.authRevision) this.handleRemoteError(error);
				throw error;
			} finally {
				if (revision === this.authRevision) this.remoteLoading = false;
			}
		},
		logout() {
			invalidateReads();
			this.remoteRevision++;
			this.remoteSyncedAt = 0;
			useComparisonStore().clear();
			this.authRevision++;
			setToken('');
			this.user = null;
			this.preferences = defaultPreferences();
			this.favoriteIds = [];
			this.history = [];
			this.remoteError = '';
			this.remoteLoading = false;
			this.pendingFavorites = [];
			this.discovery = null;
			this.loadLocalGuestState();
		},
		persist(storage: StorageAdapter = uniStorage) {
			const saved = saveLocalState(storage, {
				version: 1,
				preferences: this.preferences,
				favoriteIds: this.favoriteIds,
				history: this.history,
			});
			this.storageWarning = saved ? '' : '本地保存失败，当前改动仅在本次使用中保留。';
			return saved;
		},
		clearLocalHistory(storage: StorageAdapter = uniStorage) {
			this.history = [];
			return this.persist(storage);
		},
		async savePreferences(preferences: Preferences, storage: StorageAdapter = uniStorage) {
			if (DATA_SOURCE === 'api') {
				await this.ensureReady();
				if (this.user) return this.saveRemotePreferences(preferences);
			}
			this.preferences = validatePreferences(preferences);
			return this.persist(storage);
		},
		async saveRemotePreferences(preferences: Preferences) {
			if (!this.user) throw new Error('请先在“我的”登录账号');
			const revision = this.authRevision;
			this.invalidateRemote();
			try {
				const saved = await userApi.savePreferences(validatePreferences(preferences));
				if (revision !== this.authRevision) throw new Error('账号已切换，请重新操作');
				this.preferences = saved;
				this.invalidateRemote();
				return true;
			} catch (error) {
				if (revision === this.authRevision) this.handleRemoteError(error);
				throw error;
			}
		},
		async toggleFavorite(id: number, storage: StorageAdapter = uniStorage) {
			if (!Number.isInteger(id) || id <= 0) throw new Error('乡村编号无效');
			if (DATA_SOURCE === 'api') {
				await this.ensureReady();
				if (this.user) return this.toggleRemoteFavorite(id);
			}
			this.favoriteIds = this.favoriteIds.includes(id)
				? this.favoriteIds.filter((item) => item !== id)
				: [...this.favoriteIds, id];
			return this.persist(storage);
		},
		async toggleRemoteFavorite(id: number) {
			if (!this.user) throw new Error('请先在“我的”登录账号');
			if (this.pendingFavorites.includes(id)) return false;
			const revision = this.authRevision,
				add = !this.favoriteIds.includes(id);
			this.pendingFavorites.push(id);
			this.invalidateRemote();
			try {
				await userApi.favorite(id, add);
				if (revision !== this.authRevision) throw new Error('账号已切换，请重新操作');
				this.favoriteIds = add
					? [...new Set([...this.favoriteIds, id])]
					: this.favoriteIds.filter((value) => value !== id);
				this.invalidateRemote();
				return true;
			} catch (error) {
				if (revision === this.authRevision) this.handleRemoteError(error);
				throw error;
			} finally {
				if (revision === this.authRevision)
					this.pendingFavorites = this.pendingFavorites.filter((value) => value !== id);
			}
		},
		async recordVisit(id: number, storage: StorageAdapter = uniStorage) {
			if (DATA_SOURCE === 'api') await this.ensureReady();
			if (DATA_SOURCE === 'api' && this.user) {
				const revision = this.authRevision;
				this.invalidateRemote();
				try {
					await travelApi.visit(id);
					if (revision !== this.authRevision) return;
					this.history = [
						{ villageId: id, viewedAt: new Date().toISOString() },
						...this.history.filter((e) => e.villageId !== id),
					].slice(0, 20);
					this.storageWarning = '';
					this.invalidateRemote();
				} catch (error) {
					if (revision === this.authRevision) {
						this.handleRemoteError(error);
						this.storageWarning = '浏览记录同步失败，请重试';
					}
				}
				return;
			}
			this.history = [
				{ villageId: id, viewedAt: new Date().toISOString() },
				...this.history.filter((e) => e.villageId !== id),
			].slice(0, 20);
			this.persist(storage);
		},
		invalidateRemote() {
			this.remoteRevision++;
			this.remoteSyncedAt = 0;
			this.remoteLoading = false;
			invalidateReads();
		},
		async updateProfile(payload: { nickname: string; avatar?: string }) {
			if (DATA_SOURCE !== 'api' || !this.user) {
				throw new Error('请先完成微信登录后再设置头像和昵称');
			}
			const updated = await userApi.updateProfile(payload);
			this.user = updated;
			this.remoteSyncedAt = Date.now();
			return updated;
		},
		async uploadAvatar(dataUrl: string) {
			if (DATA_SOURCE !== 'api' || !this.user) {
				throw new Error('请先完成微信登录后再上传头像');
			}
			const result = await userApi.uploadAvatar(dataUrl);
			this.user = result.user;
			this.remoteSyncedAt = Date.now();
			return result.avatar;
		},
	},
});
