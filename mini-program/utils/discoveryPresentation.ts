import type { Recommendation, Village } from '../types/tourism';
import type { RuiVillageCardData } from './ui-components/types';
import { tagNames } from '../config/tourism';
import { ecologyExplanation } from './recommendationExplanation';
import { isDemoVillage, villageLocationText } from './villageData';
import { imageLabel } from './provenance';

/** Maps existing home API records onto the RUI card without changing their business meaning. */
export function discoveryCardData(
	village: Village,
	recommendation?: Recommendation,
): RuiVillageCardData {
	const ecology = ecologyExplanation(village, recommendation);
	const cover = typeof village.cover === 'string' ? village.cover.trim() : '';
	const ecologyLabel =
		ecology.score === null
			? ecology.blockedDemo
				? '演示已隔离'
				: '暂无生态评价'
			: ecology.blockedDemo
				? '演示已隔离'
				: village.environment?.sourceType === 'demo'
					? '演示生态评分'
					: village.environment?.level?.trim() || '生态';

	return {
		name: village.name,
		cover: cover || null,
		coverLabel: cover ? `${village.name}封面` : `${village.name}封面，暂无图片`,
		coverCredit: cover ? imageLabel(village.provenance, village.sourceType) : undefined,
		location: villageLocationText(village),
		subtitle: village.subtitle?.trim() || null,
		tags: tagNames(village.tagIds ?? []).slice(0, 3),
		ecology:
			ecology.score === null
				? {
						status: 'missing',
						label: ecologyLabel,
					}
				: {
						status: 'rated',
						score: ecology.score,
						label: ecologyLabel,
					},
		demoNotice: isDemoVillage(village) ? '演示资料 · 不代表真实目的地信息' : undefined,
	};
}
