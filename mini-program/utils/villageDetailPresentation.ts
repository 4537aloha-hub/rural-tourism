import { environmentView } from './environmentPresentation';
import { realVillage, validRecordDate } from './scoreDisplay';
import { isDemoVillage, villageFieldIsPubliclyVerified } from './villageData';
import { tagNames } from '../config/tourism';
import type { Resource, Village } from '../types/tourism';
import type { RuiEcoMetricDisplay } from './ui-components/types';

export type VillageEcoCardPresentation = {
	status: 'complete' | 'partial' | 'empty';
	score: number | null;
	grade: string;
	metrics: RuiEcoMetricDisplay[];
	sourceLabel: string;
	note: string;
	detailsLabel: string;
};

const environmentDimensionCount = 6;

export type VillageDetailFailurePresentation = { title: string; text: string };

export function villageDetailFailurePresentation(error: unknown): VillageDetailFailurePresentation {
	const details =
		error && typeof error === 'object'
			? (error as { status?: unknown; name?: unknown; message?: unknown })
			: {};
	const status = details.status;
	const message = typeof details.message === 'string' ? details.message : '';
	const name = typeof details.name === 'string' ? details.name : '';
	if (status === 404 || /未找到这个乡村|乡村不存在|尚未发布|不可访问/.test(message))
		return {
			title: '乡村暂不可用',
			text: '这条乡村可能不存在、尚未公开或已下线，请返回后重新选择。',
		};
	if (status === 401)
		return {
			title: '登录状态已失效',
			text: '请返回并重新登录，再查看这条乡村。',
		};
	if (status === 403)
		return {
			title: '当前无法访问',
			text: '当前账号没有查看这条乡村的权限。',
		};
	if (status === 0 || name === 'NetworkError' || /network|网络连接/i.test(message))
		return {
			title: '网络连接失败',
			text: '暂时无法连接乡村详情服务，请检查网络后重试。',
		};
	return {
		title: '暂时无法加载',
		text: '乡村详情暂时无法加载，请稍后重试。',
	};
}

export function villageEcoCardPresentation(village: Village): VillageEcoCardPresentation {
	const view = environmentView(village, village.environment);
	const rows = coreEnvironmentRows(village);
	const scoreAvailable = view.total !== null;
	const status: VillageEcoCardPresentation['status'] =
		!scoreAvailable && !rows.length
			? 'empty'
			: scoreAvailable && rows.length === environmentDimensionCount
				? 'complete'
				: 'partial';
	const sourceLabel = status === 'empty'
		? ''
		: view.blocked
			? '演示隔离'
			: village.environment.sourceType === 'demo'
				? '演示数据'
				: '';
	const provenance = [
		!view.blocked ? village.environment.source?.trim() : '',
		!view.blocked && validRecordDate(village.environment.recordDate) ? view.date : '',
	].filter(Boolean).join(' · ');
	let note: string;
	if (view.blocked) note = '演示资料暂不用于本村生态评价。';
	else if (status === 'empty') note = '该乡村的生态评价资料尚未收录。';
	else if (!scoreAvailable) note = '部分指标暂缺，综合评分不作估算。';
	else if (status === 'partial') note = '仍有评价指标暂缺，仅展示已登记项目。';
	else note = '';
	return {
		status,
		score: view.total,
		grade: view.total === null ? '' : village.environment.level?.trim() ?? '',
		metrics: rows.slice(0, 3).map((row) => ({ key: row.key, label: row.label, score: row.score })),
		sourceLabel,
		note: status === 'empty' ? note : [note, provenance].filter(Boolean).join(' · '),
		detailsLabel: '查看详情',
	};
}

export type VillageDetailAddress = {
	text: string;
	status: 'verified' | 'pending' | 'demo';
};

export function villageDetailAddress(village: Village): VillageDetailAddress | null {
	if (isDemoVillage(village)) return { text: '示例位置 · 非真实地址', status: 'demo' };
	const address = typeof village.address === 'string' ? village.address.trim() : '';
	if (!address) return null;
	const evidence = village.provenance?.fieldEvidence?.find((field) => field.fieldPath === 'address');
	if (
		village.provenance?.reviewStatus === 'rejected' ||
		evidence?.verificationStatus === 'rejected' ||
		evidence?.reviewStatus === 'rejected'
	)
		return null;
	return {
		text: address,
		status: villageFieldIsPubliclyVerified(village, 'address') ? 'verified' : 'pending',
	};
}

export type VillageResourceKind = 'scenic-spots' | 'homestays' | 'foods';
export interface VillageResourcePreview {
	kind: VillageResourceKind;
	label: string;
	index: number;
	resource: Resource;
	isDemo: boolean;
}

export function coreEnvironmentRows(village: Village) {
	return environmentView(village, village.environment)
		.rows.filter((row) => row.score !== null);
}

export function galleryEcologyTag(village: Village): string | null {
	const view = environmentView(village, village.environment);
	return realVillage(village) &&
		village.environment.sourceType !== 'demo' &&
		village.environment.status === 'complete' &&
		view.total !== null &&
		!view.sourcePending &&
		village.environment.level === '优秀'
		? '生态优选'
		: null;
}

export function hasAverageCost(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function publicText(village: Village, fieldPath: string, value: unknown) {
	if (typeof value !== 'string' || !value.trim()) return null;
	return villageFieldIsPubliclyVerified(village, fieldPath) ? value.trim() : null;
}

export function villageKeyFacts(village: Village) {
	const tags = tagNames(village.tagIds);
	const facts = [
		{
			key: 'season',
			label: '推荐季节',
			value: publicText(village, 'season', village.season),
			icon: 'calendar',
		},
		{
			key: 'audience',
			label: '适合人群',
			value: tags.includes('亲子') ? '亲子家庭' : null,
			icon: 'users',
		},
		{
			key: 'hours',
			label: '开放时间',
			value: publicText(village, 'openingHours', village.openingHours),
			icon: 'clock',
		},
		{
			key: 'experience',
			label: '特色体验',
			value: tags.length ? tags.join(' / ') : null,
			icon: 'leaf',
		},
	];
	return facts.filter((fact) => fact.value !== null);
}

export function villageResourcePreviews(village: Village): VillageResourcePreview[] {
	const groups: {
		kind: VillageResourceKind;
		label: string;
		items: Resource[];
	}[] = [
		{ kind: 'scenic-spots', label: '景点与风景', items: village.scenicSpots },
		{ kind: 'homestays', label: '乡间住宿', items: village.homestays },
		{ kind: 'foods', label: '乡土风味', items: village.foods },
	];
	const realNameIsPublic = (resource: Resource) => {
		const provenance = resource.provenance;
		const nameEvidence = provenance?.fieldEvidence?.find((field) => field.fieldPath === 'name');
		if (nameEvidence)
			return nameEvidence.verificationStatus === 'verified' && nameEvidence.reviewStatus !== 'rejected';
		return (
			provenance?.kind === 'real' &&
			provenance.reviewStatus === 'approved' &&
			provenance.verificationStatus === 'recorded'
		);
	};
	return groups.flatMap(({ kind, label, items }) =>
		items.flatMap((resource, index) =>
			(
				typeof resource.name === 'string' &&
				resource.name.trim() &&
				(resource.provenance?.kind === 'demo' || village.provenance?.kind === 'demo' || village.sourceType === 'demo' || realNameIsPublic(resource))
			)
				? [{
			kind,
			label,
			index,
			resource,
			isDemo:
				resource.provenance?.kind === 'demo' ||
				village.provenance?.kind === 'demo' ||
				village.sourceType === 'demo',
					}]
				: [],
		),
	);
}
