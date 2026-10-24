import { onBeforeUnmount } from 'vue';
import * as lifecycle from '@dcloudio/uni-app';
import { createPageScope } from './requestContext';
export function usePageScope(context?: () => unknown, onLeave?: () => void) {
	const scope = createPageScope(context);
	const leave = () => {
		scope.leave();
		onLeave?.();
	};
	lifecycle.onShow?.(() => scope.enter());
	lifecycle.onHide?.(leave);
	lifecycle.onUnload?.(leave);
	onBeforeUnmount(leave);
	return scope;
}
