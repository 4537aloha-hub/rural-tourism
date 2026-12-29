import type { RecommendationResponse, Village } from '../types/tourism';

/**
 * Development-only visual fixture: keep the existing algorithm result and clone one result row
 * with missing presentation fields. It never changes DEMO_VILLAGES or persisted business data.
 */
export function createPartialRecommendationPreview(
	response: RecommendationResponse,
): RecommendationResponse {
	const firstId = response.items[0]?.villageId;
	if (firstId === undefined || !response.villages?.some((village) => village.id === firstId))
		return response;

	const villages: Village[] = response.villages.map((village) =>
		village.id === firstId ? { ...village, cover: '' } : village,
	);
	const items = response.items.map((item) =>
		item.villageId === firstId ? { ...item, reasons: [] } : item,
	);

	return { ...response, villages, items };
}
