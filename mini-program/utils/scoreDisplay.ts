import type { EnvironmentKey, EnvironmentScore, Village } from '../types/tourism';

export const ECO_COPY = {
	insufficient: '生态指标资料暂不完整，完善后将展示综合评分。',
	demo: '演示数据，仅供功能体验。',
	blockedDemo: '演示生态评分不用于真实乡村展示。',
	sourcePending: '综合空气、水、土壤、生态、垃圾治理与农业面源六个维度评价。',
	reference: '综合空气、水、土壤、生态、垃圾治理与农业面源六个维度评价。',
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
export function displayScore(value: unknown, digits = 1, missing = '缺失') {
	const number = validScore(value);
	if (number === null) return missing;
	return number.toFixed(digits);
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
