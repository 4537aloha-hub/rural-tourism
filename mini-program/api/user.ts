import { request } from '../utils/request';
import type { Preferences, Village } from '../types/tourism';
export interface ApiUser {
	id: number;
	nickname: string;
	avatar: string;
	role: 'tourist' | 'village_admin' | 'system_admin';
	authMode: 'demo' | 'password' | 'wechat';
}
export const userApi = {
	wechatLogin: (code: string) =>
		request<{ token: string; expiresIn: number; user: ApiUser }>('/auth/login', 'POST', {
			mode: 'wechat',
			code,
		}),
	login: (demoKey: 'visitor-a' | 'visitor-b') =>
		request<{ token: string; expiresIn: number; user: ApiUser }>('/auth/login', 'POST', {
			mode: 'demo',
			demoKey,
		}),
	profile: () => request<ApiUser>('/user/profile'),
	updateProfile: (payload: { nickname: string; avatar?: string }) =>
		request<ApiUser>('/user/profile', 'PUT', payload),
	uploadAvatar: (dataUrl: string) =>
		request<{ avatar: string; user: ApiUser }>('/user/avatar', 'POST', { dataUrl }),
	preferences: () => request<Preferences>('/user/preferences'),
	savePreferences: (value: Preferences) =>
		request<Preferences>('/user/preferences', 'PUT', value),
	favorites: () => request<{ items: Village[]; villageIds: number[] }>('/favorites'),
	favorite: (id: number, add: boolean) =>
		add
			? request('/favorites', 'POST', { villageId: id })
			: request(`/favorites/${id}`, 'DELETE'),
};
