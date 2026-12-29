export type SseEvent =
	| { type: 'delta'; delta: string }
	| { type: 'done' }
	| { type: 'error'; message: string };

/**
 * 兼容无全局 TextDecoder 的微信小程序基础库的流式 UTF-8 解码器。
 * 维护跨 chunk 的残余字节缓冲，防止多字节中文/Emoji 在分片边界出现乱码。
 */
export class Utf8StreamDecoder {
	private readonly nativeDecoder: TextDecoder | null;
	private pendingBytes: number[] = [];

	constructor(options: { forceFallback?: boolean } = {}) {
		this.nativeDecoder =
			!options.forceFallback && typeof TextDecoder !== 'undefined'
				? new TextDecoder('utf-8')
				: null;
	}

	decode(input: ArrayBuffer | Uint8Array): string {
		const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
		if (bytes.length === 0) return '';

		if (this.nativeDecoder) {
			return this.nativeDecoder.decode(bytes, { stream: true });
		}

		return this.decodeManual(bytes, false);
	}

	flush(): string {
		if (this.nativeDecoder) {
			return this.nativeDecoder.decode();
		}
		return this.decodeManual(new Uint8Array(0), true);
	}

	private decodeManual(chunk: Uint8Array, final: boolean): string {
		const combined =
			this.pendingBytes.length > 0
				? (() => {
						const merged = new Uint8Array(this.pendingBytes.length + chunk.length);
						merged.set(this.pendingBytes, 0);
						merged.set(chunk, this.pendingBytes.length);
						this.pendingBytes = [];
						return merged;
					})()
				: chunk;

		let out = '';
		let i = 0;
		const len = combined.length;

		while (i < len) {
			const b0 = combined[i]!;

			if (b0 < 0x80) {
				out += String.fromCharCode(b0);
				i += 1;
				continue;
			}

			if ((b0 & 0xe0) === 0xc0) {
				if (i + 1 >= len) {
					if (!final) {
						this.pendingBytes = Array.from(combined.slice(i));
						break;
					}
					out += '\ufffd';
					i += 1;
					continue;
				}
				const b1 = combined[i + 1]!;
				if ((b1 & 0xc0) !== 0x80) {
					out += '\ufffd';
					i += 1;
					continue;
				}
				const codePoint = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
				out += codePoint >= 0x80 ? String.fromCharCode(codePoint) : '\ufffd';
				i += 2;
				continue;
			}

			if ((b0 & 0xf0) === 0xe0) {
				if (i + 2 >= len) {
					if (!final) {
						this.pendingBytes = Array.from(combined.slice(i));
						break;
					}
					out += '\ufffd';
					i += 1;
					continue;
				}
				const b1 = combined[i + 1]!;
				const b2 = combined[i + 2]!;
				if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) {
					out += '\ufffd';
					i += 1;
					continue;
				}
				const codePoint = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
				out += codePoint >= 0x800 ? String.fromCharCode(codePoint) : '\ufffd';
				i += 3;
				continue;
			}

			if ((b0 & 0xf8) === 0xf0) {
				if (i + 3 >= len) {
					if (!final) {
						this.pendingBytes = Array.from(combined.slice(i));
						break;
					}
					out += '\ufffd';
					i += 1;
					continue;
				}
				const b1 = combined[i + 1]!;
				const b2 = combined[i + 2]!;
				const b3 = combined[i + 3]!;
				if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) {
					out += '\ufffd';
					i += 1;
					continue;
				}
				const codePoint =
					((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
				if (codePoint >= 0x10000 && codePoint <= 0x10ffff) {
					const offset = codePoint - 0x10000;
					out += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
				} else {
					out += '\ufffd';
				}
				i += 4;
				continue;
			}

			out += '\ufffd';
			i += 1;
		}

		return out;
	}
}

/**
 * 跨 chunk SSE 事件拆包缓冲器。
 * 按 `\n\n` 切分完整事件，安全解析 `data:` 载荷，防止 JSON 截断报错。
 */
export class SseParser {
	private buffer = '';

	push(chunkText: string): SseEvent[] {
		if (!chunkText) return [];
		this.buffer += chunkText.replace(/\r\n?/g, '\n');

		const events: SseEvent[] = [];
		let boundary = this.buffer.indexOf('\n\n');
		while (boundary !== -1) {
			const rawBlock = this.buffer.slice(0, boundary);
			this.buffer = this.buffer.slice(boundary + 2);
			const parsed = this.parseBlock(rawBlock);
			if (parsed) events.push(parsed);
			boundary = this.buffer.indexOf('\n\n');
		}
		return events;
	}

	flush(): SseEvent[] {
		const remaining = this.buffer.trim();
		this.buffer = '';
		if (!remaining) return [];
		const parsed = this.parseBlock(remaining);
		return parsed ? [parsed] : [];
	}

	private parseBlock(rawBlock: string): SseEvent | null {
		const lines = rawBlock.split('\n');
		const dataLines: string[] = [];

		for (const line of lines) {
			if (!line || line.startsWith(':')) continue;
			if (line.startsWith('data:')) {
				const value = line.slice(5);
				dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
			}
		}

		if (dataLines.length === 0) return null;
		const payload = dataLines.join('\n').trim();
		if (!payload) return null;

		if (payload === '[DONE]') {
			return { type: 'done' };
		}

		try {
			const parsed = JSON.parse(payload) as {
				delta?: unknown;
				error?: unknown;
				message?: unknown;
			};
			if (typeof parsed?.error === 'string' && parsed.error.trim()) {
				return { type: 'error', message: parsed.error.trim() };
			}
			if (typeof parsed?.delta === 'string' && parsed.delta.length > 0) {
				return { type: 'delta', delta: parsed.delta };
			}
			return null;
		} catch {
			return null;
		}
	}
}
