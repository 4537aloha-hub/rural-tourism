export function localDateTimeText(value: unknown) {
	if (typeof value !== 'string' || !value.trim()) return '';
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return '';
	const pad = (part: number) => String(part).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function localDateText(value: unknown) {
	return localDateTimeText(value).slice(0, 10);
}
