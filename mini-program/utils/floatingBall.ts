export interface FloatingBallViewport {
	windowWidth: number;
	windowHeight: number;
	topInsetPx: number;
	bottomInsetPx?: number;
}

export interface FloatingBallBounds {
	ballSize: number;
	edgeMargin: number;
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
}

export interface FloatingBallPoint {
	x: number;
	y: number;
}

export type FloatingBallEdge = 'left' | 'right';

export const FLOATING_BALL_SIZE_RPX = 84;
export const FLOATING_BALL_EDGE_MARGIN_RPX = 24;
export const FLOATING_BALL_TOP_GAP_RPX = 12;
export const FLOATING_BALL_CLICK_THRESHOLD_PX = 5;
export const FLOATING_BALL_SCROLL_RESTORE_MS = 800;

export function rpxToPx(rpx: number, windowWidth: number): number {
	const safeWidth = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 375;
	return (rpx * safeWidth) / 750;
}

export function computeFloatingBallBounds(viewport: FloatingBallViewport): FloatingBallBounds {
	const windowWidth =
		Number.isFinite(viewport.windowWidth) && viewport.windowWidth > 0 ? viewport.windowWidth : 375;
	const windowHeight =
		Number.isFinite(viewport.windowHeight) && viewport.windowHeight > 0
			? viewport.windowHeight
			: 667;
	const ballSize = Math.round(rpxToPx(FLOATING_BALL_SIZE_RPX, windowWidth));
	const edgeMargin = Math.round(rpxToPx(FLOATING_BALL_EDGE_MARGIN_RPX, windowWidth));
	const topGap = Math.round(rpxToPx(FLOATING_BALL_TOP_GAP_RPX, windowWidth));
	const topInset = Number.isFinite(viewport.topInsetPx) && viewport.topInsetPx > 0 ? viewport.topInsetPx : 0;
	const bottomInset =
		typeof viewport.bottomInsetPx === 'number' &&
		Number.isFinite(viewport.bottomInsetPx) &&
		viewport.bottomInsetPx > 0
			? viewport.bottomInsetPx
			: 0;

	const minX = edgeMargin;
	const maxX = Math.max(minX, Math.round(windowWidth - ballSize - edgeMargin));
	const minY = Math.round(topInset + topGap);
	const maxY = Math.max(minY, Math.round(windowHeight - ballSize - edgeMargin - bottomInset));

	return {
		ballSize,
		edgeMargin,
		minX,
		maxX,
		minY,
		maxY,
	};
}

export function getInitialFloatingBallPosition(bounds: FloatingBallBounds): FloatingBallPoint {
	const defaultLift = Math.round(bounds.edgeMargin * 1.15);
	return {
		x: bounds.maxX,
		y: clampValue(bounds.maxY - defaultLift, bounds.minY, bounds.maxY),
	};
}

export function clampFloatingBallPosition(
	point: FloatingBallPoint,
	bounds: FloatingBallBounds,
): FloatingBallPoint {
	return {
		x: clampValue(point.x, bounds.minX, bounds.maxX),
		y: clampValue(point.y, bounds.minY, bounds.maxY),
	};
}

export function snapFloatingBallToEdge(
	point: FloatingBallPoint,
	bounds: FloatingBallBounds,
	windowWidth: number,
): FloatingBallPoint {
	const safeWidth = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 375;
	const clamped = clampFloatingBallPosition(point, bounds);
	const edge = resolveFloatingBallDockedEdge(clamped.x, bounds, safeWidth);
	return {
		x: edge === 'left' ? bounds.minX : bounds.maxX,
		y: clamped.y,
	};
}

export function resolveFloatingBallDockedEdge(
	x: number,
	bounds: FloatingBallBounds,
	windowWidth: number,
): FloatingBallEdge {
	const safeWidth = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 375;
	const centerX = x + bounds.ballSize / 2;
	return centerX < safeWidth / 2 ? 'left' : 'right';
}

export function computeFloatingBallDisplayX(
	x: number,
	bounds: FloatingBallBounds,
	windowWidth: number,
	tucked: boolean,
): number {
	if (!tucked) return x;
	const safeWidth = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 375;
	const edge = resolveFloatingBallDockedEdge(x, bounds, safeWidth);
	const halfBall = Math.round(bounds.ballSize / 2);
	return edge === 'left' ? -halfBall : Math.round(safeWidth - halfBall);
}

export function isFloatingBallTap(
	distancePx: number,
	thresholdPx = FLOATING_BALL_CLICK_THRESHOLD_PX,
): boolean {
	return Number.isFinite(distancePx) && distancePx < thresholdPx;
}

function clampValue(value: number, min: number, max: number): number {
	if (!Number.isFinite(value)) return min;
	if (value < min) return min;
	if (value > max) return max;
	return value;
}
