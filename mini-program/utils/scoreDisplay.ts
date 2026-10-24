import type { EnvironmentKey, EnvironmentScore, Village } from '../types/tourism';

export const ECO_COPY = {
	insufficient: '数据不足，暂无法形成可靠生态评分。缺失维度不按0分处理。',
	demo: '演示数据，不代表真实环境。',
	blockedDemo: '演示生态评分不能作为真实乡村的评价依据。',
	sourcePending: '来源核实资料不完整，仅供参考，不能视为已审核或权威生态评价。',
	reference: '生态分来自后端评价，不等同于权威监测认证。',
} as const;
export const ECO_KEYS: EnvironmentKey[] = [
	'air',
	'water',
	'soil',
	'ecology',
	'garbage',
	'agriculture',
];
export const ECO_METRIC_KEYS = [
	'pm25',
	'sewageTreatmentRate',
	'soilOrganicMatter',
	'forestCoverageRate',
	'harmlessWasteTreatmentRate',
	'agriculturalFilmRecoveryRate',
] as const;
export const validScore = (value: unknown): number | null =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
		? value
		: null;
export const validWeight = (value: unknown): number | undefined =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
		? value
		: undefined;
export function displayScore(value: unknown, digits = 2, missing = '缺失') {
	const number = validScore(value);
	if (number === null) return missing;
	const formatted = number.toFixed(digits);
	return `${Number(formatted) !== number ? '约' : ''}${formatted}`;
}
export function realVillage(village: Village) {
	return village.provenance?.kind
		? village.provenance.kind === 'real'
		: village.sourceType !== 'demo';
}
export function validRecordDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export const recordDateText = (value: unknown) =>
	validRecordDate(value) ? value : '未提供有效日期';
export const ruleText = (value: unknown) =>
	typeof value === 'string' && value.trim() && value.trim() !== 'unavailable'
		? value.trim()
		: '未提供';
export function ecologySourcePending(village: Village, record: EnvironmentScore) {
	if (!realVillage(village) || record.sourceType === 'demo') return false;
	return (
		record.inputMode !== 'raw' ||
		!ECO_METRIC_KEYS.every((key) => {
			const metric = record.details?.metrics?.[key],
				evidence = record.metricEvidence?.[key];
			return (
				metric?.state === 'valid' &&
				typeof metric.value === 'number' &&
				Number.isFinite(metric.value) &&
				!!metric.unit &&
				evidence?.verificationStatus === 'verified' &&
				validRecordDate(evidence.verifiedOn) &&
				evidence.spatialScope === 'village' &&
				evidence.villageId === village.id &&
				evidence.areaName === village.address &&
				!!evidence.publisher?.trim() &&
				(!!evidence.sourceUrl?.trim() || !!evidence.materialRef?.trim()) &&
				(validRecordDate(evidence.observationDate) ||
					(Number.isInteger(evidence.statisticalYear) &&
						Number(evidence.statisticalYear) >= 1900))
			);
		})
	);
}
export function scoreBarRows(rows: { label: string; score: number | null; weight?: number }[]) {
	return rows.map((row) => {
		const score = validScore(row.score);
		return { ...row, score, weight: score === null ? undefined : validWeight(row.weight) };
	});
}
