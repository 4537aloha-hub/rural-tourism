export type SocketState = 'idle' | 'connecting' | 'open' | 'closing' | 'closed';

export interface SocketTaskLike {
	send(options: {
		data: string | ArrayBuffer;
		success?: () => void;
		fail?: (err: unknown) => void;
	}): void;
	close(options?: {
		code?: number;
		reason?: string;
		success?: () => void;
		fail?: (err: unknown) => void;
	}): void;
	onOpen(callback: (event?: unknown) => void): void;
	onMessage(callback: (event: { data: string | ArrayBuffer }) => void): void;
	onError(callback: (event?: unknown) => void): void;
	onClose(callback: (event?: { code?: number; reason?: string }) => void): void;
}

export type ConnectSocketFn = (options: {
	url: string;
	header?: Record<string, string>;
	protocols?: string[];
	multiple?: boolean;
	fail?: (err: unknown) => void;
}) => SocketTaskLike;

export interface ManagedSocketOptions {
	url: string | (() => string);
	header?: Record<string, string>;
	protocols?: string[];
	connectTimeoutMs?: number;
	autoReconnect?: boolean;
	maxReconnectAttempts?: number;
	reconnectBaseDelayMs?: number;
	reconnectMaxDelayMs?: number;
	connectSocket?: ConnectSocketFn;
	onOpen?: (event?: unknown) => void;
	onMessage?: (event: { data: string | ArrayBuffer }) => void;
	onError?: (error: unknown) => void;
	onClose?: (event: { code: number; reason: string; manual: boolean }) => void;
	onStateChange?: (state: SocketState) => void;
}

export function isValidWebSocketCloseCode(code: number): boolean {
	return Number.isInteger(code) && (code === 1000 || (code >= 3000 && code <= 4999));
}

export function sanitizeCloseCode(code?: number): number {
	return typeof code === 'number' && isValidWebSocketCloseCode(code) ? code : 1000;
}

function defaultConnectSocket(): ConnectSocketFn {
	return (options) =>
		uni.connectSocket({
			url: options.url,
			header: options.header,
			protocols: options.protocols,
			fail: options.fail,
		}) as unknown as SocketTaskLike;
}

export class ManagedSocket {
	private currentState: SocketState = 'idle';
	private task: SocketTaskLike | null = null;
	private generation = 0;
	private manualClose = false;
	private pendingClose: { code: number; reason: string } | null = null;
	private connectTimer: ReturnType<typeof setTimeout> | undefined;
	private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
	private reconnectAttempts = 0;
	private readonly connectFn: ConnectSocketFn;

	constructor(private readonly options: ManagedSocketOptions) {
		this.connectFn = options.connectSocket ?? defaultConnectSocket();
	}

	get state(): SocketState {
		return this.currentState;
	}

	get isConnected(): boolean {
		return this.currentState === 'open';
	}

	connect(): boolean {
		if (this.currentState === 'connecting' || this.currentState === 'open') {
			return false;
		}
		this.clearReconnectTimer();
		this.manualClose = false;
		this.pendingClose = null;
		const url = typeof this.options.url === 'function' ? this.options.url() : this.options.url;
		if (!url || !/^wss?:\/\//i.test(url.trim())) {
			this.transition('closed');
			this.options.onError?.(new Error('WebSocket 地址无效'));
			return false;
		}
		const runId = ++this.generation;
		this.transition('connecting');
		let socket: SocketTaskLike;
		try {
			socket = this.connectFn({
				url: url.trim(),
				header: this.options.header,
				protocols: this.options.protocols,
				multiple: true,
				fail: (err) => {
					this.handleTransportFailure(runId, err);
				},
			});
		} catch (error) {
			this.handleTransportFailure(runId, error);
			return false;
		}
		this.task = socket;
		const connectTimeoutMs = this.options.connectTimeoutMs ?? 8000;
		if (connectTimeoutMs > 0) {
			this.connectTimer = setTimeout(() => {
				if (runId !== this.generation || this.currentState !== 'connecting') return;
				// 连接尚未建立完成时不直接调用 close(1006)，避免小程序触发 closeSocket:fail 1006。
				this.pendingClose = { code: 1000, reason: 'connect timeout' };
				this.options.onError?.(new Error('WebSocket 连接超时'));
				this.finalizeClosed(runId, 1000, 'connect timeout');
			}, connectTimeoutMs);
		}
		socket.onOpen((event) => {
			if (runId !== this.generation || this.task !== socket) {
				this.safeCloseTask(socket, 1000, 'superseded');
				return;
			}
			this.clearConnectTimer();
			if (this.pendingClose) {
				const { code, reason } = this.pendingClose;
				this.pendingClose = null;
				this.transition('closing');
				this.safeCloseTask(socket, code, reason);
				this.finalizeClosed(runId, code, reason);
				return;
			}
			this.reconnectAttempts = 0;
			this.transition('open');
			this.options.onOpen?.(event);
		});
		socket.onMessage((event) => {
			if (runId !== this.generation || this.currentState !== 'open') return;
			this.options.onMessage?.(event);
		});
		socket.onError((event) => {
			if (runId !== this.generation || this.task !== socket) return;
			this.handleTransportFailure(runId, event);
		});
		socket.onClose((event) => {
			if (runId !== this.generation || this.task !== socket) return;
			const code = typeof event?.code === 'number' ? event.code : 1000;
			const reason = typeof event?.reason === 'string' ? event.reason : '';
			this.finalizeClosed(runId, code, reason);
		});
		return true;
	}

	send(data: string | ArrayBuffer): Promise<void> {
		if (this.currentState !== 'open' || !this.task) {
			return Promise.reject(new Error('WebSocket 尚未建立连接，无法发送数据'));
		}
		const activeTask = this.task;
		return new Promise<void>((resolve, reject) => {
			try {
				activeTask.send({
					data,
					success: () => resolve(),
					fail: (error) => reject(error instanceof Error ? error : new Error('发送消息失败')),
				});
			} catch (error) {
				reject(error instanceof Error ? error : new Error('发送消息失败'));
			}
		});
	}

	close(code = 1000, reason = 'normal closure'): void {
		const safeCode = sanitizeCloseCode(code);
		this.manualClose = true;
		this.clearReconnectTimer();
		this.clearConnectTimer();
		if (
			this.currentState === 'idle' ||
			this.currentState === 'closing' ||
			this.currentState === 'closed'
		) {
			return;
		}
		if (this.currentState === 'connecting') {
			// 握手尚未完成：仅记录挂起关闭，待 onOpen 后再安全关闭，避免触发 closeSocket:fail 1006。
			this.pendingClose = { code: safeCode, reason };
			this.transition('closing');
			return;
		}
		const activeTask = this.task;
		const runId = this.generation;
		this.transition('closing');
		if (activeTask) {
			this.safeCloseTask(activeTask, safeCode, reason);
		}
		this.finalizeClosed(runId, safeCode, reason);
	}

	reconnect(): boolean {
		this.clearReconnectTimer();
		if (this.currentState === 'open' || this.currentState === 'connecting') {
			const previousTask = this.task;
			const wasOpen = this.currentState === 'open';
			this.generation++;
			this.clearConnectTimer();
			this.task = null;
			this.pendingClose = null;
			this.transition('closed');
			if (previousTask && wasOpen) {
				this.safeCloseTask(previousTask, 1000, 'reconnect');
			}
		}
		return this.connect();
	}

	private handleTransportFailure(runId: number, error: unknown) {
		if (runId !== this.generation) return;
		this.clearConnectTimer();
		this.options.onError?.(error);
		if (this.currentState !== 'closed') {
			this.finalizeClosed(runId, 1000, 'transport error');
		}
	}

	private finalizeClosed(runId: number, code: number, reason: string) {
		if (runId !== this.generation) return;
		this.clearConnectTimer();
		const wasManual = this.manualClose;
		this.task = null;
		this.pendingClose = null;
		if (this.currentState !== 'closed') {
			this.transition('closed');
			this.options.onClose?.({ code, reason, manual: wasManual });
		}
		if (!wasManual) {
			this.scheduleReconnect();
		}
	}

	private scheduleReconnect() {
		if (!this.options.autoReconnect) return;
		const maxAttempts = this.options.maxReconnectAttempts ?? 3;
		if (this.reconnectAttempts >= maxAttempts) return;
		this.clearReconnectTimer();
		const baseDelay = this.options.reconnectBaseDelayMs ?? 1500;
		const maxDelay = this.options.reconnectMaxDelayMs ?? 10000;
		const delay = Math.min(baseDelay * 2 ** this.reconnectAttempts, maxDelay);
		this.reconnectAttempts++;
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = undefined;
			if (!this.manualClose && this.currentState === 'closed') {
				this.connect();
			}
		}, delay);
	}

	private safeCloseTask(socket: SocketTaskLike, code: number, reason: string) {
		try {
			socket.close({
				code: sanitizeCloseCode(code),
				reason,
				fail: () => {
					/* 底层连接若已断开，忽略 closeSocket:fail 重复报错。 */
				},
			});
		} catch {
			/* 忽略同步关闭异常。 */
		}
	}

	private clearConnectTimer() {
		if (this.connectTimer !== undefined) {
			clearTimeout(this.connectTimer);
			this.connectTimer = undefined;
		}
	}

	private clearReconnectTimer() {
		if (this.reconnectTimer !== undefined) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = undefined;
		}
	}

	private transition(next: SocketState) {
		if (this.currentState === next) return;
		this.currentState = next;
		this.options.onStateChange?.(next);
	}
}

export function createManagedSocket(options: ManagedSocketOptions): ManagedSocket {
	return new ManagedSocket(options);
}
