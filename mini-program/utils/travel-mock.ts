import type { Activity } from '../types/travel';
import { DEMO_VILLAGES } from '../mock/villages';
export {
	readTravel,
	writeTravel,
	nextLocalId,
	saveLocalRecommendationRun,
	type LocalTravelState,
} from './travel-storage';

export const DEMO_ACTIVITIES: Activity[] = DEMO_VILLAGES.map((v) => ({
	id: v.id,
	villageId: v.id,
	title: `${v.name}乡野体验（演示）`,
	description: '虚构活动，用于界面与规则演示；不接受报名，不代表真实举办。',
	startDate: '2026-11-01',
	endDate: '2026-12-01',
	price: 30,
	unit: '参考费用 / 人',
	sourceType: 'demo',
	status: 'active',
}));
