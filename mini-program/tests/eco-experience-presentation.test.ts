import assert from 'node:assert/strict';
import test from 'node:test';
import type { EcoExperienceResponse, EcoThemeTourResponse } from '../types/ecoExperience';
import { visibleEcoExperiences, visibleEcoThemes } from '../utils/ecoExperiencePresentation';

function response(patch: Partial<EcoExperienceResponse> = {}): EcoExperienceResponse {
	return {
		villageId: 11,
		evaluationStatus: 'ready',
		isDemo: false,
		evaluation: {
			id: 3,
			recordDate: '2026-10-01',
			updatedAt: '2026-10-01T00:00:00.000Z',
			sourceType: 'manual',
			source: '公开资料',
			ruleVersion: 'eco-project-raw-v1',
			evidenceStatus: 'verified',
		},
		strengths: [{ dimension: 'water', label: '水环境', score: 90, leadOverOtherDimensions: 25 }],
		recommendations: Array.from({ length: 4 }, (_, index) => ({
			experienceType: { id: `type-${index}`, name: `体验${index}` },
			resourceId: index + 1,
			resourceType: 'scenic-spots' as const,
			resourceName: `已登记景点${index}`,
			relatedDimensions: [],
			recommendationReason: '来自生态匹配服务的说明。',
			evidenceStatus: 'verified' as const,
			dataSource: { status: 'verified' as const, sources: [], reviewStatus: 'approved' as const },
			availability: 'active' as const,
		})),
		resourceEvidenceSummary: {
			active: 4,
			unavailable: 0,
			verified: 4,
			demo: 0,
			unverified: 0,
			missingSource: 0,
			needsReverification: 0,
			truncated: false,
		},
		generatedAt: '2026-11-01T00:00:00.000Z',
		...patch,
	};
}

function themeResponse(stations = response().recommendations): EcoThemeTourResponse {
	return {
		...response(),
		themes: [
			{
				id: 'water',
				name: '水环境体验',
				stations: stations.map((station, index) => ({
					...station,
					stationOrder: index + 1,
					coordinates: null,
					imageUrl: null,
					locationStatus: 'resource-coordinates-not-recorded' as const,
				})),
			},
		],
		route: {
			available: false,
			mode: 'ordered-stops-only',
			limitation: '仅列站点顺序，不提供导航路线、路程和游览时长。',
		},
		limitations: [],
	};
}

test('只展示有效、来源状态允许公开的体验结果，最多三项', () => {
	const items = visibleEcoExperiences(response());
	assert.equal(items.length, 3);
	assert.deepEqual(items.map((item) => item.resourceName), ['已登记景点0', '已登记景点1', '已登记景点2']);
	assert.equal(items[0]!.evidenceStatus, 'verified');
	assert.deepEqual(visibleEcoExperiences(null), []);
});

test('无效字段、未核实来源和非活动资源不会显示为推荐体验', () => {
	const valid = response().recommendations[0]!;
	const hidden = [
		{ ...valid, availability: 'inactive' as 'active' },
		{ ...valid, evidenceStatus: 'unverified' as 'verified' },
		{ ...valid, dataSource: { ...valid.dataSource, status: 'source-missing' as 'verified' } },
		{ ...valid, resourceName: ' ' },
		{ ...valid, recommendationReason: '' },
	];
	assert.deepEqual(visibleEcoExperiences(response({ recommendations: hidden })), []);
});

test('演示资源仅保留明确演示标识，生态评价真实性状态独立处理', () => {
	const valid = response().recommendations[0]!;
	const demo = {
		...valid,
		evidenceStatus: 'demo' as const,
		dataSource: { status: 'demo' as const, sources: [], reviewStatus: null },
	};
	const result = response({ recommendations: [demo] });
	assert.equal(result.isDemo, false);
	assert.equal(visibleEcoExperiences(result)[0]!.evidenceStatus, 'demo');
});

test('没有有效站点时不输出主题内容，有站点时按主题展示', () => {
	const base = themeResponse();
	assert.equal(visibleEcoThemes(base).length, 1);
	assert.equal(visibleEcoThemes({ ...base, themes: [{ ...base.themes[0]!, stations: [] }] }).length, 0);
	const invalidStation = {
		...base.themes[0]!.stations[0]!,
		evidenceStatus: 'unverified' as const,
	};
	const mixed = visibleEcoThemes({ ...base, themes: [{ ...base.themes[0]!, stations: [invalidStation, base.themes[0]!.stations[1]!] }] });
	assert.equal(mixed.length, 1);
	assert.equal(mixed[0]!.stations.length, 1);
	assert.equal(mixed[0]!.stations[0]!.evidenceStatus, 'verified');
});
