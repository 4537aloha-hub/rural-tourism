import assert from 'node:assert/strict';
import test from 'node:test';
import {
	API_BASE_URL_STORAGE_KEY,
	clearStoredApiBaseUrl,
	getApiEndpointState,
	normalizeApiBaseUrl,
	resolveApiBaseUrl,
	setStoredApiBaseUrl,
	type ApiStorageLike,
} from '../config/api';
import {
	patchUniConsoleRuntimeSocket,
	pickPreferredLanIpv4,
	resolveDeviceApiBaseUrl,
	shouldBypassApiProxy,
} from '../config/devNetwork';
import { networkCode, networkReason } from '../utils/network';
import {
	friendlyRequestError,
	invalidateReads,
	NetworkError,
	probeApiHealth,
	request,
} from '../utils/request';
import {
	createManagedSocket,
	isValidWebSocketCloseCode,
	sanitizeCloseCode,
	type SocketTaskLike,
} from '../utils/socket';

function createMemoryStorage(): ApiStorageLike & { map: Map<string, string> } {
	const map = new Map<string, string>();
	return {
		map,
		getStorageSync: (key: string) => map.get(key) ?? '',
		setStorageSync: (key: string, value: string) => {
			map.set(key, value);
		},
		removeStorageSync: (key: string) => {
			map.delete(key);
		},
	};
}

test('动态 API 地址：H5 走同源代理，小程序支持缓存覆盖并自动补全 /api，生产禁止缓存覆盖', () => {
	const storage = createMemoryStorage();

	// H5 开发默认走专用前缀 /__api（避免与前端 api/*.ts 目录冲突），生产默认走 /api
	assert.equal(
		resolveApiBaseUrl({
			mode: 'development',
			platform: 'h5',
			envBaseUrl: 'http://127.0.0.1:3000/api',
			storage,
		}),
		'/__api',
	);
	assert.equal(
		resolveApiBaseUrl({
			mode: 'production',
			platform: 'h5',
			envBaseUrl: '',
			storage,
		}),
		'/api',
	);
	assert.equal(
		getApiEndpointState({
			mode: 'development',
			platform: 'h5',
			storage,
		}).source,
		'proxy',
	);

	// mp-weixin 无缓存时回退到 env 或默认开发地址
	assert.equal(
		resolveApiBaseUrl({
			mode: 'development',
			platform: 'mp-weixin',
			envBaseUrl: 'http://10.163.93.119:3000/api',
			storage,
		}),
		'http://10.163.93.119:3000/api',
	);
	assert.equal(
		resolveApiBaseUrl({
			mode: 'development',
			platform: 'mp-weixin',
			envBaseUrl: '',
			storage,
		}),
		'http://127.0.0.1:3000/api',
	);

	// 写入本地缓存覆盖，仅填 host:port 时自动补全 /api
	const saved = setStoredApiBaseUrl('http://192.168.43.88:3000', storage, {
		mode: 'development',
		platform: 'mp-weixin',
	});
	assert.equal(saved, 'http://192.168.43.88:3000/api');
	assert.equal(storage.map.get(API_BASE_URL_STORAGE_KEY), 'http://192.168.43.88:3000/api');
	assert.equal(
		resolveApiBaseUrl({
			mode: 'development',
			platform: 'mp-weixin',
			envBaseUrl: 'http://10.163.93.119:3000/api',
			storage,
		}),
		'http://192.168.43.88:3000/api',
	);

	// 生产环境忽略本地缓存覆盖且禁止写入
	assert.equal(
		resolveApiBaseUrl({
			mode: 'production',
			platform: 'mp-weixin',
			envBaseUrl: 'https://api.example.com/api',
			storage,
		}),
		'https://api.example.com/api',
	);
	assert.throws(
		() =>
			setStoredApiBaseUrl('http://192.168.1.2:3000/api', storage, {
				mode: 'production',
				platform: 'mp-weixin',
			}),
		/正式环境不允许修改接口地址/,
	);

	// 清除缓存后回退
	clearStoredApiBaseUrl(storage);
	assert.equal(
		resolveApiBaseUrl({
			mode: 'development',
			platform: 'mp-weixin',
			envBaseUrl: 'http://10.163.93.119:3000/api',
			storage,
		}),
		'http://10.163.93.119:3000/api',
	);

	// 拒绝含凭证/查询参数/非法协议的地址
	assert.equal(normalizeApiBaseUrl('ftp://192.168.1.2:3000/api'), null);
	assert.equal(normalizeApiBaseUrl('http://user:pass@192.168.1.2:3000/api'), null);
	assert.equal(normalizeApiBaseUrl('http://192.168.1.2:3000/api?foo=1'), null);
	assert.equal(normalizeApiBaseUrl('http://192.168.1.2:99999/api'), null);

	// 模拟微信小程序真机 JS 引擎缺少全局 URL 构造函数，仍能正确解析局域网地址而不回退 127.0.0.1
	const savedURL = globalThis.URL;
	try {
		(globalThis as unknown as { URL: unknown }).URL = undefined;
		assert.equal(
			resolveApiBaseUrl({
				mode: 'development',
				platform: 'mp-weixin',
				envBaseUrl: 'http://10.163.93.119:3000/api',
				storage,
			}),
			'http://10.163.93.119:3000/api',
		);
		assert.equal(
			normalizeApiBaseUrl('http://192.168.43.88:3000'),
			'http://192.168.43.88:3000/api',
		);
	} finally {
		globalThis.URL = savedURL;
	}
});

test('request() 实时读取最新缓存地址，ERR_CONNECTION_TIMED_OUT 正确识别为超时且同步异常不卡死', async () => {
	const runtime = globalThis as unknown as { uni?: typeof uni };
	const previous = runtime.uni;
	const storage = createMemoryStorage();
	const requestedUrls: string[] = [];
	let mode: 'ok' | 'timeout' | 'throw' = 'ok';
	runtime.uni = {
		getStorageSync: storage.getStorageSync,
		setStorageSync: storage.setStorageSync,
		removeStorageSync: storage.removeStorageSync,
		request: (options: UniApp.RequestOptions) => {
			requestedUrls.push(options.url);
			if (mode === 'throw') {
				throw new Error('request:fail net::ERR_CONNECTION_TIMED_OUT');
			}
			if (mode === 'timeout') {
				options.fail?.({ errMsg: 'request:fail net::ERR_CONNECTION_TIMED_OUT' });
				return;
			}
			options.success?.({
				statusCode: 200,
				data: { code: 0, message: 'success', data: { ok: true } },
				header: {},
				cookies: [],
			});
		},
	} as unknown as typeof uni;
	invalidateReads();
	try {
		setStoredApiBaseUrl('http://10.163.93.119:3000');
		await request('/villages');
		setStoredApiBaseUrl('http://192.168.43.10:3000/api');
		await request('/villages');
		assert.deepEqual(requestedUrls, [
			'http://10.163.93.119:3000/api/villages',
			'http://192.168.43.10:3000/api/villages',
		]);

		mode = 'timeout';
		await assert.rejects(request('/villages'), (error: unknown) => {
			assert.ok(error instanceof NetworkError);
			assert.equal(error.reason, 'timeout');
			assert.equal(error.platformCode, 'ERR_CONNECTION_TIMED_OUT');
			assert.match(error.message, /超时/);
			assert.equal(friendlyRequestError(error, '兜底文案'), error.message);
			return true;
		});
		assert.equal(friendlyRequestError(new Error('SQL secret'), '兜底文案'), '兜底文案');

		mode = 'throw';
		await assert.rejects(request('/villages'), (error: unknown) => {
			assert.ok(error instanceof NetworkError);
			assert.equal(error.reason, 'timeout');
			return true;
		});

		mode = 'ok';
		const probeOk = await probeApiHealth('http://192.168.43.10:3000');
		assert.equal(probeOk.ok, true);
		assert.equal(probeOk.url, 'http://192.168.43.10:3000/api/health');

		mode = 'timeout';
		const probeFail = await probeApiHealth('http://192.168.43.10:3000');
		assert.equal(probeFail.ok, false);
		assert.match(probeFail.message, /超时/);
	} finally {
		clearStoredApiBaseUrl(storage);
		invalidateReads();
		runtime.uni = previous;
	}
});

test('ERR_CONNECTION_TIMED_OUT 与 ETIMEDOUT 准确归类为 timeout', () => {
	assert.equal(networkReason('request:fail net::ERR_CONNECTION_TIMED_OUT'), 'timeout');
	assert.equal(networkReason('request:fail connect ETIMEDOUT'), 'timeout');
	assert.equal(
		networkCode('request:fail net::ERR_CONNECTION_TIMED_OUT'),
		'ERR_CONNECTION_TIMED_OUT',
	);
});

test('开发网卡挑选优先 WLAN 而非 Radmin VPN 或虚拟热点网关，并支持 auto 解析', () => {
	const mockInterfaces = {
		'Radmin VPN': [
			{
				address: '26.41.34.220',
				netmask: '255.0.0.0',
				family: 'IPv4' as const,
				mac: '02:50:4a:33:e6:5d',
				internal: false,
				cidr: '26.41.34.220/8',
			},
		],
		'本地连接* 2': [
			{
				address: '192.168.137.1',
				netmask: '255.255.255.0',
				family: 'IPv4' as const,
				mac: 'ca:e2:65:d0:58:40',
				internal: false,
				cidr: '192.168.137.1/24',
			},
		],
		WLAN: [
			{
				address: '10.163.93.119',
				netmask: '255.255.255.0',
				family: 'IPv4' as const,
				mac: 'c8:e2:65:d0:58:40',
				internal: false,
				cidr: '10.163.93.119/24',
			},
		],
	};
	assert.equal(pickPreferredLanIpv4(mockInterfaces), '10.163.93.119');
	assert.equal(
		resolveDeviceApiBaseUrl('auto', { interfaces: mockInterfaces }),
		'http://10.163.93.119:3000/api',
	);
});

test('H5 开发代理放行 /api/*.ts 等前端源码模块，仅代理后端 REST 接口', () => {
	assert.equal(shouldBypassApiProxy('/api/runtime.ts'), true);
	assert.equal(shouldBypassApiProxy('/api/user.ts?t=12345'), true);
	assert.equal(shouldBypassApiProxy('/api/travel.ts'), true);
	assert.equal(shouldBypassApiProxy('/api/tourism', { 'sec-fetch-dest': 'script' }), true);
	assert.equal(shouldBypassApiProxy('/api/health', { 'sec-fetch-dest': 'empty' }), false);
	assert.equal(shouldBypassApiProxy('/api/villages?page=1&pageSize=6'), false);
	assert.equal(shouldBypassApiProxy('/api/user/profile'), false);
	assert.equal(shouldBypassApiProxy('/api/recommendations'), false);
});

test('ManagedSocket：未连接完成时关闭不调用 closeSocket(1006)，规范关闭码并妥善处理 onError/onClose', async () => {
	assert.equal(isValidWebSocketCloseCode(1000), true);
	assert.equal(isValidWebSocketCloseCode(3001), true);
	assert.equal(isValidWebSocketCloseCode(1006), false);
	assert.equal(sanitizeCloseCode(1006), 1000);
	assert.equal(sanitizeCloseCode(1005), 1000);
	assert.equal(sanitizeCloseCode(4001), 4001);

	interface MockTask extends SocketTaskLike {
		closeCalls: Array<{ code?: number; reason?: string; hasFail: boolean }>;
		triggerOpen: () => void;
		triggerError: (err: unknown) => void;
		triggerClose: (code?: number, reason?: string) => void;
	}
	const tasks: MockTask[] = [];
	const createTask = (): MockTask => {
		let openCb: ((event?: unknown) => void) | undefined;
		let errorCb: ((event?: unknown) => void) | undefined;
		let closeCb: ((event?: { code?: number; reason?: string }) => void) | undefined;
		const closeCalls: Array<{ code?: number; reason?: string; hasFail: boolean }> = [];
		const task: MockTask = {
			closeCalls,
			send: ({ success }) => success?.(),
			close: (opts) => {
				closeCalls.push({
					code: opts?.code,
					reason: opts?.reason,
					hasFail: typeof opts?.fail === 'function',
				});
			},
			onOpen: (cb) => {
				openCb = cb;
			},
			onMessage: () => {},
			onError: (cb) => {
				errorCb = cb;
			},
			onClose: (cb) => {
				closeCb = cb;
			},
			triggerOpen: () => openCb?.({}),
			triggerError: (err) => errorCb?.(err),
			triggerClose: (code = 1000, reason = '') => closeCb?.({ code, reason }),
		};
		tasks.push(task);
		return task;
	};

	const events: string[] = [];
	const socket = createManagedSocket({
		url: 'ws://10.163.93.119:3000/ws',
		connectTimeoutMs: 0,
		autoReconnect: false,
		connectSocket: () => createTask(),
		onOpen: () => events.push('open'),
		onError: () => events.push('error'),
		onClose: ({ code, manual }) => events.push(`close:${code}:${manual}`),
	});

	// 场景1：idle 态 close 不触发底层 close
	socket.close(1006);
	assert.equal(tasks.length, 0);

	// 场景2：connecting 态主动关闭（传非法 1006），不立即调用 task.close；待 onOpen 后再安全以 1000 关闭
	assert.equal(socket.connect(), true);
	assert.equal(socket.state, 'connecting');
	socket.close(1006, 'leave page');
	assert.equal(socket.state, 'closing');
	assert.equal(tasks[0]!.closeCalls.length, 0);
	tasks[0]!.triggerOpen();
	assert.equal(tasks[0]!.closeCalls.length, 1);
	assert.deepEqual(tasks[0]!.closeCalls[0], {
		code: 1000,
		reason: 'leave page',
		hasFail: true,
	});
	assert.equal(socket.state, 'closed');
	assert.deepEqual(events, ['close:1000:true']);

	// 场景3：connecting 态先遇到 onError，直接进入 closed 且绝不调用 task.close
	assert.equal(socket.connect(), true);
	tasks[1]!.triggerError({ errMsg: 'connect fail' });
	assert.equal(socket.state, 'closed');
	assert.equal(tasks[1]!.closeCalls.length, 0);

	// 场景4：open 态可正常发送并安全关闭（过滤 1006 -> 1000）
	assert.equal(socket.connect(), true);
	await assert.rejects(socket.send('too-early'), /尚未建立连接/);
	tasks[2]!.triggerOpen();
	assert.equal(socket.isConnected, true);
	await socket.send('hello');
	socket.close(1006, 'bye');
	assert.equal(tasks[2]!.closeCalls.length, 1);
	assert.equal(tasks[2]!.closeCalls[0]!.code, 1000);
	assert.equal(tasks[2]!.closeCalls[0]!.hasFail, true);
});

test('patchUniConsoleRuntimeSocket 修复 HBuilderX 开发日志通道超时误用 1006 关闭问题', async () => {
	const rawVendorSnippet = `const SOCKET_TIMEOUT = 15;
function tryConnectSocket(host2, port, id) {
  return new Promise((resolve, reject) => {
    const socket = index.connectSocket({
      url: \`ws://\${host2}:\${port}/\${id}\`,
      multiple: true,
      fail() {
        resolve(null);
      }
    });
    const timer = setTimeout(() => {
      socket.close({
        code: 1006,
        reason: "connect timeout"
      });
      resolve(null);
    }, SOCKET_TIMEOUT);
    socket.onOpen((e2) => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.onClose((e2) => {
      clearTimeout(timer);
      resolve(null);
    });
    socket.onError((e2) => {
      clearTimeout(timer);
      resolve(null);
    });
    socket.onMessage(() => {});
  });
}`;
	const patched = patchUniConsoleRuntimeSocket(rawVendorSnippet);
	assert.doesNotMatch(patched, /code:\s*1006/);

	let openHandler: (() => void) | undefined;
	const closeCalls: Array<{ code?: number; reason?: string; fail?: () => void }> = [];
	const mockIndex = {
		connectSocket: () => ({
			close: (opts: { code?: number; reason?: string; fail?: () => void }) => {
				closeCalls.push(opts);
			},
			onOpen: (cb: () => void) => {
				openHandler = cb;
			},
			onClose: () => {},
			onError: () => {},
			onMessage: () => {},
		}),
	};

	const tryConnect = new Function('index', `${patched}; return tryConnectSocket;`)(mockIndex) as (
		host: string,
		port: string,
		id: string,
	) => Promise<unknown>;

	// 超时未连接完成：不应调用 socket.close，返回 null
	const result = await tryConnect('26.41.34.220', '8090', 'test');
	assert.equal(result, null);
	assert.equal(closeCalls.length, 0);

	// 迟到的 onOpen 才以合法 code: 1000 关闭并带 fail 回调
	openHandler?.();
	assert.equal(closeCalls.length, 1);
	assert.equal(closeCalls[0]!.code, 1000);
	assert.equal(typeof closeCalls[0]!.fail, 'function');
});
