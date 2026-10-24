const TOKEN_KEY = 'rural-tourism:api:token:v1';
let token = '';
let identityRevision = 0;
export const getIdentityRevision = () => identityRevision;
export const getToken = () => token;
export function setToken(value: string) {
	identityRevision++;
	token = value;
	try {
		if (value) uni.setStorageSync(TOKEN_KEY, value);
		else uni.removeStorageSync(TOKEN_KEY);
	} catch {
		/* 未能缓存时身份仍可用于当前会话，不自动换用本地游客。 */
	}
}
export function restoreToken() {
	identityRevision++;
	try {
		const saved = uni.getStorageSync(TOKEN_KEY);
		token = typeof saved === 'string' ? saved : '';
	} catch {
		token = '';
	}
	return token;
}
export function readUserHistory(id: number) {
	try {
		const saved = uni.getStorageSync(`rural-tourism:api:history:${id}`);
		return typeof saved === 'string' ? (JSON.parse(saved) as unknown) : null;
	} catch {
		return null;
	}
}
export function writeUserHistory(id: number, value: unknown) {
	try {
		uni.setStorageSync(`rural-tourism:api:history:${id}`, JSON.stringify(value));
		return true;
	} catch {
		return false;
	}
}
