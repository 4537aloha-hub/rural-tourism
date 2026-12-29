import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

const VIRTUAL_ADAPTER_PATTERN =
	/radmin|vmware|virtualbox|vbox|vethernet|hyper-v|zerotier|tailscale|wireguard|clash|tun|tap|loopback|本地连接\*\s*\d+/i;

const PREFERRED_ADAPTER_PATTERN = /wlan|wi-?fi|wireless|以太网|ethernet|en0/i;

function isPrivateLanIpv4(address: string): boolean {
	if (/^192\.168\./.test(address)) return true;
	if (/^10\./.test(address)) return true;
	const match = address.match(/^172\.(\d+)\./);
	if (match) {
		const second = Number(match[1]);
		return second >= 16 && second <= 31;
	}
	return false;
}

function scoreInterface(name: string, address: string): number {
	if (address.startsWith('169.254.')) return -100;
	let score = 0;
	if (isPrivateLanIpv4(address)) score += 40;
	if (PREFERRED_ADAPTER_PATTERN.test(name)) score += 30;
	if (VIRTUAL_ADAPTER_PATTERN.test(name)) score -= 60;
	// Windows 移动热点虚拟网关与 Radmin VPN 网段优先级下调
	if (address === '192.168.137.1' || address.startsWith('26.')) score -= 50;
	return score;
}

export function pickPreferredLanIpv4(
	interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): string | null {
	const candidates: Array<{ address: string; score: number }> = [];
	for (const [name, entries] of Object.entries(interfaces)) {
		if (!entries) continue;
		for (const entry of entries) {
			const family = String(entry.family);
			if (family !== 'IPv4' && family !== '4') continue;
			if (entry.internal || !entry.address) continue;
			candidates.push({
				address: entry.address,
				score: scoreInterface(name, entry.address),
			});
		}
	}
	candidates.sort((a, b) => b.score - a.score);
	const best = candidates[0];
	return best && best.score > 0 ? best.address : null;
}

export function resolveDeviceApiBaseUrl(
	raw: string | undefined,
	options: {
		port?: number;
		allowLoopbackFallback?: boolean;
		interfaces?: NodeJS.Dict<NetworkInterfaceInfo[]>;
	} = {},
): string {
	const port = options.port ?? 3000;
	const trimmed = (raw ?? '').trim();
	if (!trimmed || trimmed.toLowerCase() === 'auto') {
		const lanIp = pickPreferredLanIpv4(options.interfaces);
		if (lanIp) return `http://${lanIp}:${port}/api`;
		if (options.allowLoopbackFallback) return `http://127.0.0.1:${port}/api`;
		throw new Error(
			'真机模式未检测到可用的局域网 IPv4 地址：请确认电脑已接入热点/Wi-Fi，或在 .env.device.local 手动配置 VITE_API_BASE_URL',
		);
	}
	const url = new URL(trimmed);
	if (
		!['http:', 'https:'].includes(url.protocol) ||
		(!options.allowLoopbackFallback &&
			(['localhost', '[::1]', '0.0.0.0'].includes(url.hostname) ||
				/^127\./.test(url.hostname))) ||
		url.username ||
		url.password ||
		url.search ||
		url.hash
	) {
		throw new Error(
			'真机模式需要可达的 API 地址：请配置 .env.device.local 的 VITE_API_BASE_URL（可设为 auto 自动获取当前局域网 IP）',
		);
	}
	const path = url.pathname.replace(/\/+$/, '') || '/api';
	return `${url.origin}${path}`;
}

export function shouldBypassApiProxy(
	url: string | undefined,
	headers: Record<string, string | string[] | undefined> = {},
): boolean {
	const pathname = (url || '').split('?')[0] || '';
	if (/\.(?:[cm]?[jt]sx?|vue|scss|css|map)$/i.test(pathname)) {
		return true;
	}
	const fetchDest = headers['sec-fetch-dest'];
	return fetchDest === 'script';
}

/**
 * 修复 HBuilderX uni-console 注入的 tryConnectSocket：
 * 1) 未建立连接超时时不再直接调用 socket.close({ code: 1006 })，避免微信小程序触发 closeSocket:fail 1006；
 * 2) 仅在 onOpen 之后用合法关闭码 1000 关闭，且始终提供 fail 回调捕获异常；
 * 3) 对 onOpen/onError/onClose/timeout 去重结算，确保不会重复关闭或悬空。
 */
export function patchUniConsoleRuntimeSocket(code: string): string {
	if (!code.includes('tryConnectSocket') || !code.includes('code: 1006')) {
		return code;
	}
	const pattern =
		/function tryConnectSocket\(([^)]*)\)\s*\{\s*return new Promise\(\(resolve,\s*reject\)\s*=>\s*\{\s*const socket = ([\w$.]+)\.connectSocket\(\{([\s\S]*?)\}\);\s*const timer = setTimeout\(\(\)\s*=>\s*\{\s*socket\.close\(\{\s*code:\s*1006,\s*reason:\s*["']connect timeout["']\s*\}\);\s*resolve\(null\);\s*\},\s*SOCKET_TIMEOUT\);\s*socket\.onOpen\(\([^)]*\)\s*=>\s*\{\s*clearTimeout\(timer\);\s*resolve\(socket\);\s*\}\);\s*socket\.onClose\(\([^)]*\)\s*=>\s*\{\s*clearTimeout\(timer\);\s*resolve\(null\);\s*\}\);\s*socket\.onError\(\([^)]*\)\s*=>\s*\{\s*clearTimeout\(timer\);\s*resolve\(null\);\s*\}\);/;
	if (!pattern.test(code)) {
		return code.replace(
			/socket\.close\(\{\s*code:\s*1006,\s*reason:\s*["']connect timeout["']\s*\}\)/g,
			'socket.close({ code: 1000, reason: "connect timeout", fail() {} })',
		);
	}
	return code.replace(
		pattern,
		(_match, params: string, apiName: string, connectArgs: string) => `function tryConnectSocket(${params}) {
  return new Promise((resolve) => {
    let opened = false;
    let closed = false;
    let settled = false;
    let timedOut = false;
    let timer;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const safeClose = (socketInstance) => {
      if (!opened || closed) return;
      closed = true;
      try {
        socketInstance.close({
          code: 1000,
          reason: "connect timeout",
          fail() {}
        });
      } catch (_err) {}
    };
    const socket = ${apiName}.connectSocket({${connectArgs}});
    timer = setTimeout(() => {
      timedOut = true;
      safeClose(socket);
      finish(null);
    }, SOCKET_TIMEOUT);
    socket.onOpen(() => {
      opened = true;
      if (timedOut) {
        safeClose(socket);
        finish(null);
        return;
      }
      finish(socket);
    });
    socket.onClose(() => {
      closed = true;
      finish(null);
    });
    socket.onError(() => {
      closed = true;
      finish(null);
    });`,
	);
}
