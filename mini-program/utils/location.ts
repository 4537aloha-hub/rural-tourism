export type Coordinates = { longitude: number; latitude: number };
export type LocationResult = { coordinates: Coordinates | null; message: string };
export async function locate(
	getLocation: () => Promise<Coordinates>,
	timeoutMs = 10000,
): Promise<LocationResult> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let timedOut = false;
	try {
		const coordinates = await Promise.race([
			getLocation(),
			new Promise<never>((_resolve, reject) => {
				timer = setTimeout(() => {
					timedOut = true;
					reject(new Error('location timeout'));
				}, timeoutMs);
			}),
		]);
		if (
			!Number.isFinite(coordinates.longitude) ||
			!Number.isFinite(coordinates.latitude) ||
			Math.abs(coordinates.longitude) > 180 ||
			Math.abs(coordinates.latitude) > 90
		)
			throw new Error('invalid coordinates');
		return { coordinates, message: '当前位置仅在此页用于直线距离，不写入账号或发送给后端。' };
	} catch {
		return {
			coordinates: null,
			message: timedOut
				? '定位超时，可重试或选择示例出发地；仍可浏览乡村列表。'
				: '定位未授权或暂不可用；仍可浏览全部乡村，也可选择示例出发地。',
		};
	} finally {
		clearTimeout(timer);
	}
}
export function levelColor(total: number | null, level?: string | null) {
	if (total !== null && level) {
		const colors: Record<string, string> = {
			优秀: '#315d44',
			良好: '#71914e',
			一般: '#b29245',
			较差: '#ac6951',
			差: '#a24b4b',
		};
		if (colors[level]) return colors[level];
	}
	return total === null
		? '#8c9488'
		: total >= 90
			? '#315d44'
			: total >= 80
				? '#71914e'
				: total >= 70
					? '#b29245'
					: total >= 60
						? '#ac6951'
						: '#a24b4b';
}
