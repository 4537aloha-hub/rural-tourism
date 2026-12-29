export type NetworkReason = 'domain' | 'timeout' | 'tls' | 'dns' | 'connection' | 'unknown';

export function networkReason(message: string): NetworkReason {
	if (/not in domain list|url not in domain|domain.*(invalid|illegal)|合法域名/i.test(message))
		return 'domain';
	if (/timeout|timed[\s_-]?out|etimedout|超时/i.test(message)) return 'timeout';
	if (/ssl|tls|certificate|cert_|证书/i.test(message)) return 'tls';
	if (/name_not_resolved|dns|resolve host|域名解析/i.test(message)) return 'dns';
	if (/connection|connect|network|网络/i.test(message)) return 'connection';
	return 'unknown';
}

export function networkMessage(reason: NetworkReason): string {
	const messages: Record<NetworkReason, string> = {
		domain: '接口域名未获允许，请在微信开发者工具中勾选“不校验合法域名”或配置合法域名',
		timeout: '连接服务超时，请确认后端已启动且与当前网络在同一局域网后重试',
		tls: '无法建立安全连接，请检查服务的 HTTPS 证书',
		dns: '无法解析服务地址，请检查网络及域名配置',
		connection: '暂时无法连接服务，请检查当前局域网 IP、防火墙及服务地址后重试',
		unknown: '暂时无法连接服务，请检查网络后重试',
	};
	return messages[reason];
}

// 仅提取常见平台错误标识；日志不保留任意原文、URL 参数或凭证。
export function networkCode(message: string): string | undefined {
	return message.match(/\b(?:ERR_[A-Z0-9_]+|ECONNREFUSED|ENOTFOUND|ETIMEDOUT)\b/)?.[0];
}
