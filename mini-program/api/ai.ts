import { ApiError, NetworkError, request, resolveApiBaseUrl } from '../utils/request';
import { networkCode, networkReason } from '../utils/network';
import type { Cancellation } from '../utils/requestContext';
import { SseParser, Utf8StreamDecoder, type SseEvent } from '../utils/sse';

export interface AiChatResponse {
	runId: string;
	answer: string;
}

export interface AiChatStreamOptions {
	signal?: Cancellation;
	onDelta: (delta: string) => void;
	onDone?: () => void;
	onError?: (error: Error) => void;
}

export interface AiChatStreamHandle {
	abort: () => void;
	done: Promise<void>;
}

export const AI_CHAT_TIMEOUT_MS = 35000;
export const AI_CHAT_STREAM_TIMEOUT_MS = 60000;

interface ChunkedRequestTask {
	abort: () => void;
	onChunkReceived?: (listener: (res: { data: ArrayBuffer }) => void) => void;
}

function validateQuery(query: string): string {
	const trimmed = query.trim();
	if (!trimmed) throw new Error('请输入您想咨询的问题');
	if (trimmed.length > 1000) throw new Error('问题长度不能超过 1000 个字符');
	return trimmed;
}

function extractHttpErrorMessage(status: number, rawBody: string): string {
	if (rawBody) {
		try {
			const parsed = JSON.parse(rawBody) as { message?: unknown };
			if (typeof parsed?.message === 'string' && parsed.message.trim()) {
				return parsed.message.trim();
			}
		} catch {
			// ignore non-JSON body
		}
	}
	return `请求失败（${status}），请稍后重试`;
}

export const aiApi = {
	chat(query: string, options: { signal?: Cancellation } = {}): Promise<AiChatResponse> {
		let trimmed: string;
		try {
			trimmed = validateQuery(query);
		} catch (error) {
			return Promise.reject(error);
		}
		return request<AiChatResponse>(
			'/ai/chat',
			'POST',
			{ query: trimmed },
			{
				...options,
				anonymous: true,
				timeout: AI_CHAT_TIMEOUT_MS,
			},
		);
	},

	chatStream(query: string, options: AiChatStreamOptions): AiChatStreamHandle {
		let trimmed: string;
		try {
			trimmed = validateQuery(query);
		} catch (error) {
			const err = error instanceof Error ? error : new Error('请输入您想咨询的问题');
			options.onError?.(err);
			return {
				abort: () => {},
				done: Promise.resolve(),
			};
		}

		let aborted = false;
		let finished = false;
		let cleanupAbort: (() => void) | null = null;

		const emitDone = () => {
			if (finished) return;
			finished = true;
			options.onDone?.();
		};

		const emitError = (error: Error) => {
			if (finished || aborted) return;
			finished = true;
			options.onError?.(error);
		};

		const dispatchEvents = (events: SseEvent[]): boolean => {
			for (const event of events) {
				if (aborted || finished) return true;
				if (event.type === 'delta') {
					options.onDelta(event.delta);
				} else if (event.type === 'error') {
					emitError(new ApiError(event.message, 502));
					return true;
				} else if (event.type === 'done') {
					emitDone();
					return true;
				}
			}
			return false;
		};

		const abort = () => {
			if (aborted) return;
			aborted = true;
			cleanupAbort?.();
			cleanupAbort = null;
			emitDone();
		};

		const offCancel = options.signal?.onCancel(abort);
		if (options.signal?.cancelled) {
			abort();
			return { abort, done: Promise.resolve() };
		}

		const url = `${resolveApiBaseUrl()}/ai/chat/stream`;

		// #ifdef H5
		const done = (async () => {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), AI_CHAT_STREAM_TIMEOUT_MS);
			cleanupAbort = () => {
				clearTimeout(timer);
				controller.abort();
			};

			const decoder = new Utf8StreamDecoder();
			const parser = new SseParser();

			try {
				const response = await fetch(url, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Accept: 'text/event-stream',
					},
					body: JSON.stringify({ query: trimmed }),
					signal: controller.signal,
				});

				if (!response.ok) {
					const rawText = await response.text().catch(() => '');
					emitError(
						new ApiError(
							extractHttpErrorMessage(response.status, rawText),
							response.status,
						),
					);
					return;
				}

				if (!response.body) {
					const rawText = await response.text().catch(() => '');
					const stopped = dispatchEvents([
						...parser.push(rawText),
						...parser.flush(),
					]);
					if (!stopped) emitDone();
					return;
				}

				const reader = response.body.getReader();
				try {
					while (!aborted && !finished) {
						const { value, done: readerDone } = await reader.read();
						if (aborted || finished) break;
						if (readerDone) {
							const tail = decoder.flush();
							const stopped = dispatchEvents([
								...(tail ? parser.push(tail) : []),
								...parser.flush(),
							]);
							if (!stopped) emitDone();
							break;
						}
						if (value && value.byteLength > 0) {
							const text = decoder.decode(value);
							const stopped = dispatchEvents(parser.push(text));
							if (stopped) {
								void reader.cancel().catch(() => {});
								break;
							}
						}
					}
				} finally {
					try {
						reader.releaseLock();
					} catch {
						// ignore
					}
				}
			} catch (error) {
				if (aborted) return;
				const message = error instanceof Error ? error.message : String(error ?? '');
				if (error instanceof Error && error.name === 'AbortError') {
					emitError(new NetworkError('timeout'));
				} else {
					emitError(new NetworkError(networkReason(message), networkCode(message)));
				}
			} finally {
				clearTimeout(timer);
				offCancel?.();
			}
		})();

		return { abort, done };
		// #endif

		// #ifdef MP-WEIXIN
		const done = new Promise<void>((resolve) => {
			const decoder = new Utf8StreamDecoder();
			const parser = new SseParser();
			let settled = false;
			let receivedChunk = false;

			const finish = () => {
				if (settled) return;
				settled = true;
				offCancel?.();
				resolve();
			};

			try {
				const requestTask = uni.request({
					url,
					method: 'POST',
					header: {
						'Content-Type': 'application/json',
						Accept: 'text/event-stream',
					},
					data: { query: trimmed },
					enableChunked: true,
					responseType: 'arraybuffer',
					timeout: AI_CHAT_STREAM_TIMEOUT_MS,
					success: (response) => {
						if (aborted || finished) {
							finish();
							return;
						}
						if (response.statusCode < 200 || response.statusCode >= 300) {
							let rawText = '';
							if (response.data instanceof ArrayBuffer) {
								const errDecoder = new Utf8StreamDecoder();
								rawText = errDecoder.decode(response.data) + errDecoder.flush();
							} else if (typeof response.data === 'string') {
								rawText = response.data;
							} else if (response.data && typeof response.data === 'object') {
								rawText = JSON.stringify(response.data);
							}
							emitError(
								new ApiError(
									extractHttpErrorMessage(response.statusCode, rawText),
									response.statusCode,
								),
							);
							finish();
							return;
						}

						if (!receivedChunk && response.data) {
							const text =
								response.data instanceof ArrayBuffer
									? decoder.decode(response.data)
									: typeof response.data === 'string'
										? response.data
										: '';
							if (text) {
								dispatchEvents(parser.push(text));
							}
						}

						const tail = decoder.flush();
						const stopped = dispatchEvents([
							...(tail ? parser.push(tail) : []),
							...parser.flush(),
						]);
						if (!stopped) emitDone();
						finish();
					},
					fail: (failure) => {
						if (aborted || finished) {
							finish();
							return;
						}
						const message = failure?.errMsg || '';
						if (/abort|cancel/i.test(message)) {
							emitDone();
						} else {
							emitError(new NetworkError(networkReason(message), networkCode(message)));
						}
						finish();
					},
				} as UniApp.RequestOptions & { enableChunked?: boolean }) as unknown as ChunkedRequestTask;

				cleanupAbort = () => {
					try {
						requestTask?.abort?.();
					} catch {
						// ignore
					}
					finish();
				};

				requestTask?.onChunkReceived?.((res) => {
					if (aborted || finished || !res?.data) return;
					receivedChunk = true;
					const text = decoder.decode(res.data);
					const stopped = dispatchEvents(parser.push(text));
					if (stopped) {
						try {
							requestTask.abort();
						} catch {
							// ignore
						}
						finish();
					}
				});
			} catch (error) {
				if (!aborted) {
					const message = error instanceof Error ? error.message : String(error ?? '');
					emitError(new NetworkError(networkReason(message), networkCode(message)));
				}
				finish();
			}
		});

		return { abort, done };
		// #endif

		// #ifndef H5 || MP-WEIXIN
		const done = this.chat(trimmed, { signal: options.signal })
			.then((res) => {
				if (!aborted && res.answer) {
					options.onDelta(res.answer);
				}
				emitDone();
			})
			.catch((error) => {
				if (!aborted) {
					emitError(error instanceof Error ? error : new Error('AI 助手暂时无法回应，请稍后重试'));
				}
			})
			.finally(() => {
				offCancel?.();
			});

		return { abort, done };
		// #endif
	},
};
