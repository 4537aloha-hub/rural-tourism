import assert from 'node:assert/strict';
import test from 'node:test';
import type { RecommendationResponse, Village } from '../types/tourism';
import { createPartialRecommendationPreview } from '../mock/rui06-partial-preview';

const village: Village = {
	sourceType: 'demo',
	id: 7,
	name: '演示乡村',
	subtitle: '本地视觉验证 fixture',
	address: '演示位置',
	introduction: '仅用于开发预览。',
	cover: '/fixture.jpg',
	gallery: ['/fixture.jpg'],
	tagIds: [1],
	coordinates: { longitude: 120, latitude: 30 },
	averageCost: 120,
	tourismScore: 80,
	transportScore: 75,
	accommodationScore: 70,
	season: '演示',
	openingHours: '演示',
	environment: {
		scores: { air: 80, water: 80, soil: 80, ecology: 80, garbage: 80, agriculture: 80 },
		totalScore: 80,
		level: '良好',
		status: 'complete',
		missingItems: [],
		sourceType: 'demo',
		source: '本地 fixture',
		recordDate: '2026-01-01',
		updatedAt: '2026-01-01T00:00:00Z',
		ruleVersion: 'fixture',
	},
	scenicSpots: [],
	homestays: [],
	foods: [],
};

const response: RecommendationResponse = {
	items: [
		{
			villageId: village.id,
			totalScore: 70,
			scoreBreakdown: {
				preference: { score: 70, weight: 1, contribution: 70 },
				tourism: { score: 70, weight: 0, contribution: 0 },
				environment: { score: 70, weight: 0, contribution: 0 },
				transport: { score: 70, weight: 0, contribution: 0 },
				accommodation: { score: 70, weight: 0, contribution: 0 },
				price: { score: 70, weight: 0, contribution: 0 },
			},
			matchedTags: [],
			reasons: ['演示推荐理由'],
			distanceKm: 2,
		},
	],
	villages: [village],
	meta: {
		effectiveWeights: {
			preference: 1,
			tourism: 0,
			environment: 0,
			transport: 0,
			accommodation: 0,
			price: 0,
		},
		weightMode: 'default',
		ruleVersion: 'fixture',
		excludedInsufficientData: 0,
		filteredBudget: 0,
		filteredDistance: 0,
	},
};

test('RUI-06 preview fixture clones one row and leaves source response unchanged', () => {
	const preview = createPartialRecommendationPreview(response);
	assert.notEqual(preview, response);
	assert.notEqual(preview.villages?.[0], village);
	assert.equal(village.cover, '/fixture.jpg');
	assert.equal(village.environment.totalScore, 80);
	assert.equal(response.items[0]?.distanceKm, 2);
	assert.deepEqual(response.items[0]?.reasons, ['演示推荐理由']);
});

test('RUI-06 preview fixture represents missing fields without zero-value substitutes', () => {
	const preview = createPartialRecommendationPreview(response);
	const previewVillage = preview.villages?.[0];
	const previewItem = preview.items[0];
	assert.equal(previewVillage?.cover, '');
	assert.equal(previewVillage?.averageCost, village.averageCost);
	assert.equal(previewVillage?.coordinates, village.coordinates);
	assert.equal(previewVillage?.environment.totalScore, village.environment.totalScore);
	assert.equal(previewItem?.distanceKm, 2);
	assert.deepEqual(previewItem?.reasons, []);
});

test('RUI-06 preview fixture safely leaves empty recommendations unchanged', () => {
	const empty = { ...response, items: [], villages: [] };
	assert.equal(createPartialRecommendationPreview(empty), empty);
});
