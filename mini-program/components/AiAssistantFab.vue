<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getCustomNavMetrics } from '../utils/navigationInset';
import {
	FLOATING_BALL_SCROLL_RESTORE_MS,
	clampFloatingBallPosition,
	computeFloatingBallBounds,
	computeFloatingBallDisplayX,
	getInitialFloatingBallPosition,
	isFloatingBallTap,
	snapFloatingBallToEdge,
	type FloatingBallBounds,
} from '../utils/floatingBall';

const props = withDefaults(
	defineProps<{
		ariaLabel?: string;
		scrollSignal?: number;
	}>(),
	{
		ariaLabel: '打开 AI 生态旅游助手',
		scrollSignal: 0,
	},
);

const emit = defineEmits<{
	open: [];
}>();

const windowWidth = ref(375);
const bounds = ref<FloatingBallBounds>(
	computeFloatingBallBounds({
		windowWidth: 375,
		windowHeight: 667,
		topInsetPx: 64,
		bottomInsetPx: 0,
	}),
);

const initialPos = getInitialFloatingBallPosition(bounds.value);
const posX = ref(initialPos.x);
const posY = ref(initialPos.y);
const dragging = ref(false);
const tucked = ref(false);
const ready = ref(false);

let startClientX = 0;
let startClientY = 0;
let startPosX = 0;
let startPosY = 0;
let maxMoveDistance = 0;
let lastTouchEndAt = 0;
let restoreTimer: ReturnType<typeof setTimeout> | null = null;

function clearRestoreTimer() {
	if (restoreTimer !== null) {
		clearTimeout(restoreTimer);
		restoreTimer = null;
	}
}

watch(
	() => props.scrollSignal,
	(next, prev) => {
		if (!ready.value || next === prev || dragging.value) return;
		tucked.value = true;
		clearRestoreTimer();
		restoreTimer = setTimeout(() => {
			tucked.value = false;
			restoreTimer = null;
		}, FLOATING_BALL_SCROLL_RESTORE_MS);
	},
);

onBeforeUnmount(() => {
	clearRestoreTimer();
});

function syncViewportBounds(preservePosition: boolean) {
	if (typeof uni === 'undefined') {
		ready.value = true;
		return;
	}
	try {
		const info =
			typeof uni.getWindowInfo === 'function' ? uni.getWindowInfo() : uni.getSystemInfoSync?.();
		const width =
			typeof info?.windowWidth === 'number' && info.windowWidth > 0 ? info.windowWidth : 375;
		const height =
			typeof info?.windowHeight === 'number' && info.windowHeight > 0 ? info.windowHeight : 667;
		const metrics = getCustomNavMetrics(20);
		const topInsetPx = Math.max(
			metrics.statusBarHeight + metrics.navBarHeight,
			metrics.capsuleTop + metrics.capsuleHeight,
		);
		const windowBottom =
			typeof (info as { windowBottom?: number } | undefined)?.windowBottom === 'number'
				? Math.max(0, (info as { windowBottom?: number }).windowBottom ?? 0)
				: 0;

		windowWidth.value = width;
		const nextBounds = computeFloatingBallBounds({
			windowWidth: width,
			windowHeight: height,
			topInsetPx,
			bottomInsetPx: windowBottom > 0 ? 0 : 0,
		});
		bounds.value = nextBounds;

		if (preservePosition && ready.value) {
			const snapped = snapFloatingBallToEdge({ x: posX.value, y: posY.value }, nextBounds, width);
			posX.value = snapped.x;
			posY.value = snapped.y;
		} else {
			const init = getInitialFloatingBallPosition(nextBounds);
			posX.value = init.x;
			posY.value = init.y;
		}
	} catch {
		// Keep fallback bounds if viewport query fails
	} finally {
		ready.value = true;
	}
}

onMounted(() => {
	syncViewportBounds(false);
});

const fabStyle = computed<Record<string, string>>(() => {
	const displayX = computeFloatingBallDisplayX(
		posX.value,
		bounds.value,
		windowWidth.value,
		tucked.value && !dragging.value,
	);
	const opacity = !ready.value ? '0' : tucked.value && !dragging.value ? '0.45' : '1';
	return {
		transform: `translate3d(${displayX}px, ${posY.value}px, 0)`,
		opacity,
	};
});

function getTouchPoint(event: unknown): { clientX: number; clientY: number } | null {
	const touchEvent = event as {
		touches?: Array<{ clientX?: number; clientY?: number; pageX?: number; pageY?: number }>;
		changedTouches?: Array<{ clientX?: number; clientY?: number; pageX?: number; pageY?: number }>;
	};
	const touch = touchEvent?.touches?.[0] ?? touchEvent?.changedTouches?.[0];
	if (!touch) return null;
	const clientX = typeof touch.clientX === 'number' ? touch.clientX : touch.pageX;
	const clientY = typeof touch.clientY === 'number' ? touch.clientY : touch.pageY;
	if (typeof clientX !== 'number' || typeof clientY !== 'number') return null;
	return { clientX, clientY };
}

function handleTouchStart(event: unknown) {
	const point = getTouchPoint(event);
	if (!point) return;
	clearRestoreTimer();
	tucked.value = false;
	dragging.value = true;
	startClientX = point.clientX;
	startClientY = point.clientY;
	startPosX = posX.value;
	startPosY = posY.value;
	maxMoveDistance = 0;
}

function handleTouchMove(event: unknown) {
	if (!dragging.value) return;
	const point = getTouchPoint(event);
	if (!point) return;
	const dx = point.clientX - startClientX;
	const dy = point.clientY - startClientY;
	const dist = Math.hypot(dx, dy);
	if (dist > maxMoveDistance) {
		maxMoveDistance = dist;
	}
	const clamped = clampFloatingBallPosition(
		{ x: startPosX + dx, y: startPosY + dy },
		bounds.value,
	);
	posX.value = clamped.x;
	posY.value = clamped.y;
}

function finishDrag(triggerTap: boolean) {
	if (!dragging.value) return;
	dragging.value = false;
	lastTouchEndAt = Date.now();
	const snapped = snapFloatingBallToEdge(
		{ x: posX.value, y: posY.value },
		bounds.value,
		windowWidth.value,
	);
	posX.value = snapped.x;
	posY.value = snapped.y;

	if (triggerTap && isFloatingBallTap(maxMoveDistance)) {
		emit('open');
	}
}

function handleTouchEnd() {
	finishDrag(true);
}

function handleTouchCancel() {
	finishDrag(false);
}

function handleClick() {
	// 防止移动端 touchEnd 后紧随的合成 click 重复触发，同时保留桌面 H5 鼠标/键盘点击能力
	if (Date.now() - lastTouchEndAt < 450) return;
	emit('open');
}
</script>

<template>
	<view
		class="ai-fab"
		:class="{ 'is-dragging': dragging }"
		:style="fabStyle"
		role="button"
		:aria-label="props.ariaLabel"
		@touchstart.stop="handleTouchStart"
		@touchmove.stop.prevent="handleTouchMove"
		@touchend.stop="handleTouchEnd"
		@touchcancel.stop="handleTouchCancel"
		@click.stop="handleClick"
	>
		<view class="ai-fab__inner">
			<image
				class="ai-fab__icon"
				src="/static/icons/ai-assistant.png"
				mode="aspectFit"
				aria-hidden="true"
			/>
		</view>
	</view>
</template>

<style scoped lang="scss">
.ai-fab {
	position: fixed;
	left: 0;
	top: 0;
	z-index: 45;
	width: 84rpx;
	height: 84rpx;
	border-radius: 50%;
	padding: 0;
	margin: 0;
	box-sizing: border-box;
	touch-action: none;
	user-select: none;
	-webkit-user-select: none;
	will-change: transform, opacity;
	transition:
		transform 280ms cubic-bezier(0.22, 1, 0.36, 1),
		opacity 240ms ease;
}

.ai-fab.is-dragging {
	transition: none;
}

.ai-fab__inner {
	width: 100%;
	height: 100%;
	border-radius: 50%;
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	background: rgba(232, 245, 236, 0.86);
	backdrop-filter: blur(10px);
	-webkit-backdrop-filter: blur(10px);
	border: 1px solid rgba(52, 148, 92, 0.24);
	box-shadow: 0 8rpx 24rpx rgba(31, 111, 74, 0.14);
	transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}

.ai-fab.is-dragging .ai-fab__inner {
	transform: scale(0.95);
	box-shadow: 0 10rpx 28rpx rgba(31, 111, 74, 0.18);
}

.ai-fab__icon {
	display: block;
	width: 52rpx;
	height: 52rpx;
	pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
	.ai-fab,
	.ai-fab__inner {
		transition: none !important;
	}
}
</style>
