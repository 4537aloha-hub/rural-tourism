export function wechatLoginCode(): Promise<string> {
	// #ifdef MP-WEIXIN
	return new Promise((resolve, reject) => {
		uni.login({
			provider: 'weixin',
			timeout: 10000,
			success: (result) =>
				result.code
					? resolve(result.code)
					: reject(new Error('未获取微信登录凭证，请重试')),
			fail: () => reject(new Error('微信登录未完成，请重试')),
		});
	});
	// #endif
	// #ifndef MP-WEIXIN
	return Promise.reject(new Error('请在微信小程序中使用微信登录'));
	// #endif
}
