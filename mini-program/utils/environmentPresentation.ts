import { ENVIRONMENT_LABELS } from '../config/tourism';
import { ecologyExplanation, realVillage } from './recommendationExplanation';
import type { EnvironmentKey, EnvironmentScore, MetricEvidence, Village } from '../types/tourism';
import {
	ECO_COPY,
	ECO_METRIC_KEYS,
	displayScore,
	validScore,
	validWeight,
	validRecordDate,
	recordDateText,
	ruleText,
} from './scoreDisplay';

export const environmentDimensions = [
	{ key: 'air', meaning: '关注空气环境；原始指标模式采用PM2.5浓度。' },
	{ key: 'water', meaning: '关注污水处理情况；不等于饮用水水质检测。' },
	{ key: 'soil', meaning: '关注土壤有机质；不能单凭此项判断土壤污染。' },
	{ key: 'ecology', meaning: '关注森林覆盖情况；不代表完整生物多样性评价。' },
	{ key: 'garbage', meaning: '关注垃圾无害化处理情况。' },
	{ key: 'agriculture', meaning: '关注农膜回收情况；不代表全部农业环境指标。' },
] as const;
const keys = environmentDimensions.map((entry) => entry.key);
const metricKeys = ECO_METRIC_KEYS;
export const validEnvironmentScore = validScore;
export const environmentText = (value: unknown, fallback = '未提供') =>
	typeof value === 'string' && value.trim() ? value.trim() : fallback;
export function sourceLink(value: unknown) {
	const link = environmentText(value, '');
	// 微信小程序不依赖浏览器URL全局对象；只提供复制公开HTTP(S)来源。
	return /^https?:\/\/[^\s/@]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(link) ? link : '';
}
export const scoreText = (value: unknown) =>
	validEnvironmentScore(value) === null ? '缺失' : `${displayScore(value)} 分`;
const scopeNames: Record<MetricEvidence['spatialScope'], string> = {
	village: '村级',
	town: '乡镇级',
	county: '县级',
	other: '其他范围',
	unknown: '范围待核实',
};
export function evidenceView(evidence?: MetricEvidence) {
	const verified =
		evidence?.verificationStatus === 'verified' && validRecordDate(evidence.verifiedOn);
	return {
		publisher: environmentText(evidence?.publisher),
		link: sourceLink(evidence?.sourceUrl),
		material: environmentText(evidence?.materialRef),
		time:
			[
				Number.isInteger(evidence?.statisticalYear) &&
				Number(evidence?.statisticalYear) >= 1900
					? `${evidence!.statisticalYear}年统计`
					: '',
				validRecordDate(evidence?.observationDate)
					? `观测 ${evidence.observationDate}`
					: '',
			]
				.filter(Boolean)
				.join('；') || '统计时间未提供',
		scope: `${evidence ? (scopeNames[evidence.spatialScope] ?? '范围待核实') : '范围未提供'} · ${environmentText(evidence?.areaName)}`,
		verification: verified
			? '有录入时核实记录（非独立审核结论）'
			: evidence?.verificationStatus === 'rejected'
				? '来源核实未通过'
				: '来源待核实',
		verifiedOn: validRecordDate(evidence?.verifiedOn) ? evidence.verifiedOn : '未提供',
		trusted: verified && evidence?.spatialScope === 'village',
	};
}
export function environmentView(village: Village, record: EnvironmentScore) {
	const ecology = ecologyExplanation({ ...village, environment: record });
	const blocked = ecology.blockedDemo;
	const rows = environmentDimensions.map(({ key, meaning }) => ({
		key,
		label: ENVIRONMENT_LABELS[key],
		meaning,
		score: blocked ? null : validEnvironmentScore(record.scores?.[key]),
		weight: validWeight(record.details?.weights?.[key]),
	}));
	const metrics = blocked
		? []
		: Object.entries(record.details?.metrics ?? {})
				.filter(
					([key, metric]) =>
						metric &&
						typeof metric === 'object' &&
						metricKeys.includes(key as (typeof metricKeys)[number]),
				)
				.map(([key, metric]) => ({
					key,
					label: environmentText(metric.label),
					unit: environmentText(metric.unit),
					value:
						metric.state === 'valid' &&
						typeof metric.value === 'number' &&
						Number.isFinite(metric.value) &&
						metric.value >= 0
							? String(metric.value)
							: metric.state === 'invalid'
								? '异常（不作有效指标展示）'
								: '缺失',
					score: metric.state === 'valid' ? validEnvironmentScore(metric.score) : null,
					dimension:
						ENVIRONMENT_LABELS[metric.dimension as EnvironmentKey] ?? '未提供维度',
					basis:
						typeof metric.best === 'number' &&
						Number.isFinite(metric.best) &&
						typeof metric.worst === 'number' &&
						Number.isFinite(metric.worst)
							? `${metric.worst} → 0分，${metric.best} → 100分（项目参考阈值）`
							: '转换依据未提供',
					direction:
						metric.direction === 'lower'
							? '越低越好'
							: metric.direction === 'higher'
								? '越高越好'
								: '方向未提供',
					evidence: evidenceView(record.metricEvidence?.[key]),
				}));
	const sourcePending = ecology.sourcePending;
	return {
		rows,
		metrics,
		sourcePending,
		total: ecology.score,
		totalText: ecology.score === null ? '数据不足' : `${displayScore(ecology.score)} / 100`,
		level: ecology.score === null ? '' : environmentText(record.level, '等级未提供'),
		levelExplanation:
			ecology.score === null
				? ''
				: environmentText(
						record.levelExplanation,
						'此记录未提供等级区间说明，保留返回等级，不在本机推算。',
					),
		gradingValue:
			ecology.score === null
				? ''
				: validScore(record.details?.unroundedTotal) !== null
					? String(record.details!.unroundedTotal)
					: '未提供未舍入总分',
		badge: blocked
			? '演示数据已隔离'
			: record.sourceType === 'demo'
				? '演示数据'
				: ecology.score === null
					? '数据不足'
					: sourcePending
						? '来源待核实'
						: '项目参考评价',
		notice: blocked
			? ECO_COPY.blockedDemo
			: ecology.score === null
				? ECO_COPY.insufficient
				: record.sourceType === 'demo'
					? ECO_COPY.demo
					: sourcePending
						? ECO_COPY.sourcePending
						: ECO_COPY.reference,
		missing: rows
			.filter((row) => row.score === null)
			.map((row) => row.label)
			.join('、'),
		source: blocked ? '演示来源不可作为本村依据' : environmentText(record.source),
		mode:
			record.inputMode === 'raw'
				? '原始指标转换'
				: record.inputMode === 'scores'
					? '人工分项评价（非原始测量）'
					: '分项记录（未提供原始测量）',
		rule: ruleText(record.ruleVersion),
		date: recordDateText(record.recordDate),
		updatedAt: environmentText(record.updatedAt),
		ruleNotice: environmentText(record.details?.notice, '评分依据未完整提供，不推测原始指标。'),
		blocked,
	};
}

// 比较只判断已提供的口径是否一致，不重算分数或推导环境改善/恶化。
export function environmentComparison(village: Village, records: EnvironmentScore[]) {
	if (records.length < 2)
		return { comparable: false, message: '至少需要两条完整且口径一致的记录，暂不绘制对照图。' };
	const reference = records[0]!;
	const fingerprint = (record: EnvironmentScore) =>
		JSON.stringify([
			record.ruleVersion,
			record.sourceType,
			record.source,
			record.inputMode,
			keys.map((key) => record.details?.weights?.[key] ?? null),
			metricKeys.map((key) => {
				const metric = record.details?.metrics?.[key],
					evidence = record.metricEvidence?.[key];
				return [
					metric?.unit,
					metric?.best,
					metric?.worst,
					metric?.direction,
					evidence?.publisher,
					evidence?.sourceUrl,
					evidence?.materialRef,
					evidence?.spatialScope,
					evidence?.villageId,
					evidence?.areaName,
					evidence?.statisticalYear,
					evidence?.observationDate,
				];
			}),
		]);
	const known = (record: EnvironmentScore) =>
		validRecordDate(record.recordDate) &&
		ruleText(record.ruleVersion) !== '未提供' &&
		!!environmentText(record.source, '') &&
		environmentView(village, record).total !== null;
	if (!records.every(known))
		return {
			comparable: false,
			message:
				'存在数据不足、日期/规则/来源未提供或不适用的演示记录，仅展示各条记录，不绘制对照图。',
		};
	if (records.some((record) => fingerprint(record) !== fingerprint(reference)))
		return {
			comparable: false,
			message: '规则版本、来源或统计口径不一致，不能连成环境变化趋势；请分别查看记录详情。',
		};
	if (
		realVillage(village) &&
		!records.every(
			(record) =>
				record.inputMode === 'raw' &&
				metricKeys.every((key) => {
					const metric = record.details?.metrics?.[key],
						evidence = record.metricEvidence?.[key];
					return (
						metric?.state === 'valid' &&
						!!metric.unit &&
						evidenceView(evidence).trusted &&
						evidence?.villageId === village.id &&
						evidence?.areaName === village.address
					);
				}),
		)
	)
		return {
			comparable: false,
			message: '缺少可确认的逐指标村级来源和核实口径，仅展示记录，不推断变化趋势。',
		};
	return {
		comparable: true,
		message:
			reference.sourceType === 'demo'
				? '演示记录分数对照，不代表真实环境变化。'
				: '已加载的同口径记录分数对照，不代表真实环境改善或恶化；重复统计资料也不是新增观测。',
	};
}
