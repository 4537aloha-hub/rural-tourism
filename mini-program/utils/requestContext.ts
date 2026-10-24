export class RequestCancelledError extends Error {
	constructor() {
		super('请求已取消或上下文已变化');
		this.name = 'RequestCancelledError';
	}
}
export const isRequestCancelled = (error: unknown) => error instanceof RequestCancelledError;
// 页面往返复用的上限；不是生态指标的统计/更新时间。
export const PAGE_SNAPSHOT_TTL_MS = 30000;

export class Cancellation {
	cancelled = false;
	private listeners = new Set<() => void>();
	onCancel(listener: () => void) {
		if (this.cancelled) listener();
		else this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}
	cancel() {
		if (this.cancelled) return;
		this.cancelled = true;
		for (const listener of this.listeners) listener();
		this.listeners.clear();
	}
}

export function createPageScope(context: () => unknown = () => undefined) {
	let active = true,
		generation = 0,
		lifetime = 0;
	const pending = new Set<Cancellation>();
	return {
		enter() {
			active = true;
		},
		leave() {
			active = false;
			lifetime++;
			generation++;
			for (const signal of pending) signal.cancel();
			pending.clear();
		},
		begin() {
			const id = ++generation,
				identity = context(),
				signal = new Cancellation();
			for (const old of pending) old.cancel();
			pending.clear();
			pending.add(signal);
			return {
				signal,
				current: () => active && id === generation && identity === context(),
				finish: () => pending.delete(signal),
			};
		},
		get active() {
			return active;
		},
		get lifetime() {
			return lifetime;
		},
	};
}
