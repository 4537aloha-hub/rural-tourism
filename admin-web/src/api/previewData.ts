import type {
  Audit,
  EnvironmentScore,
  ManagedUser,
  Page,
  Resource,
  ResourceEvaluation,
  ResourceForm,
  ResourceKind,
  Rules,
  State,
  Statistics,
  User,
  Village,
  VillageDetail,
  VillageForm,
} from '../types/admin';
import type { QualityResponse } from '../types/dataQuality';
import type { Provenance, ProvenanceInput } from '../types/provenance';
import type { SourceReviews } from '../types/provenanceReview';
import { normalizeRawMetricScore } from '../utils/formatters';

export interface PreviewActivity {
  id: number;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  price: number;
  unit: string;
  sourceType: 'demo' | 'manual';
  status: 'active' | 'disabled';
  provenance?: Provenance | null;
  provenanceVersion?: string;
}

export interface PreviewReview {
  id: number;
  rating: number;
  content: string;
  nickname: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  updatedAt: string;
  version: string;
}

export interface RichAudit extends Audit {
  targetName?: string;
  summary?: string;
  changes?: { field: string; before?: string; after: string }[];
}

interface StoredVillage extends Village {
  kind: 'real' | 'demo';
  provenanceEnabled?: boolean;
  resources: Record<ResourceKind, Resource[]>;
  environmentHistory: EnvironmentScore[];
  resourceEvaluation: ResourceEvaluation | null;
  activities: PreviewActivity[];
  reviews: PreviewReview[];
  favorites: number;
  recommendations: number;
}

const PREVIEW_FLAG_KEY = 'rural-admin-preview';

export const previewSession = {
  isEnabled: () => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(PREVIEW_FLAG_KEY) === '1';
    } catch {
      return false;
    }
  },
  enable: () => {
    try {
      sessionStorage.setItem(PREVIEW_FLAG_KEY, '1');
    } catch {
      // ignore
    }
  },
  disable: () => {
    try {
      sessionStorage.removeItem(PREVIEW_FLAG_KEY);
    } catch {
      // ignore
    }
  },
};

export const PREVIEW_ADMIN_USER: User = {
  id: 1,
  nickname: '林清禾',
  avatar: '',
  role: 'system_admin',
  authMode: 'password',
};

const TAGS = [
  { id: 1, name: '山水田园' },
  { id: 2, name: '森林康养' },
  { id: 3, name: '古村人文' },
  { id: 4, name: '茶旅研学' },
  { id: 5, name: '亲子农耕' },
  { id: 6, name: '精品民宿' },
  { id: 7, name: '溪涧露营' },
  { id: 8, name: '非遗手作' },
];

const RULES_DATA: Rules = {
  weights: {
    air: 0.2,
    water: 0.2,
    soil: 0.15,
    ecology: 0.15,
    garbage: 0.15,
    agriculture: 0.15,
  },
  raw: {
    version: 'eco-project-raw-v1',
    notice: '依据生态六项核心参考阈值进行线性归一化核算，结果区间为 0–100 分。',
    metrics: {
      pm25: {
        dimension: 'air',
        label: 'PM2.5',
        unit: 'µg/m³',
        direction: 'lower',
        best: 0,
        worst: 100,
        minimum: 0,
        maximum: 500,
      },
      sewageTreatmentRate: {
        dimension: 'water',
        label: '污水处理率',
        unit: '%',
        direction: 'higher',
        best: 100,
        worst: 0,
        minimum: 0,
        maximum: 100,
      },
      soilOrganicMatter: {
        dimension: 'soil',
        label: '土壤有机质质量分数',
        unit: '%',
        direction: 'higher',
        best: 4,
        worst: 0,
        minimum: 0,
        maximum: 10,
      },
      forestCoverageRate: {
        dimension: 'ecology',
        label: '森林覆盖率',
        unit: '%',
        direction: 'higher',
        best: 100,
        worst: 0,
        minimum: 0,
        maximum: 100,
      },
      harmlessWasteTreatmentRate: {
        dimension: 'garbage',
        label: '垃圾无害化处理率',
        unit: '%',
        direction: 'higher',
        best: 100,
        worst: 0,
        minimum: 0,
        maximum: 100,
      },
      agriculturalFilmRecoveryRate: {
        dimension: 'agriculture',
        label: '农膜回收率',
        unit: '%',
        direction: 'higher',
        best: 100,
        worst: 0,
        minimum: 0,
        maximum: 100,
      },
    },
  },
  scores: { version: 'eco-entered-scores-v1' },
  resource: {
    version: 'tourism-entered-scores-v1',
    weights: {
      landscape: 0.2,
      culture: 0.15,
      activities: 0.15,
      accommodation: 0.15,
      dining: 0.1,
      transport: 0.1,
      facilities: 0.1,
      visitorRating: 0.05,
    },
  },
};

const RECOMMENDATION_RULE = {
  version: 'recommendation-v1',
  weights: {
    preference: 0.3,
    tourism: 0.25,
    environment: 0.2,
    transport: 0.1,
    accommodation: 0.05,
    price: 0.1,
  },
};

function makeEnvScore(
  id: number,
  recordDate: string,
  sourceType: string,
  source: string,
  rawVals: {
    pm25: number;
    sewageTreatmentRate: number;
    soilOrganicMatter: number;
    forestCoverageRate: number;
    harmlessWasteTreatmentRate: number;
    agriculturalFilmRecoveryRate: number;
  },
): EnvironmentScore {
  const metrics: NonNullable<EnvironmentScore['details']>['metrics'] = {};
  const dimScores: Record<string, number | null> = {};
  for (const [key, rule] of Object.entries(RULES_DATA.raw.metrics)) {
    const val = rawVals[key as keyof typeof rawVals];
    const score = normalizeRawMetricScore(val, rule);
    metrics[key] = { label: rule.label, value: val, unit: rule.unit, score };
    dimScores[rule.dimension] = score;
  }
  const total =
    Math.round(
      Object.entries(RULES_DATA.weights).reduce(
        (acc, [dim, w]) => acc + (dimScores[dim] ?? 0) * w,
        0,
      ) * 100,
    ) / 100;
  const level =
    total >= 90 ? '优秀' : total >= 80 ? '良好' : total >= 70 ? '一般' : total >= 60 ? '较差' : '差';
  return {
    id,
    rawDataId: id + 100,
    inputMode: 'raw',
    scores: dimScores,
    totalScore: total,
    level,
    status: 'complete',
    sourceType,
    source,
    recordDate,
    ruleVersion: RULES_DATA.raw.version,
    details: { notice: RULES_DATA.raw.notice, metrics },
  };
}

let nextVillageId = 22;
let nextResourceId = 200;
let nextActivityId = 300;
let nextEnvId = 500;
let nextUserId = 15;
let nextAuditId = 120;

const state: {
  villages: StoredVillage[];
  users: ManagedUser[];
  audits: RichAudit[];
} = {
  villages: [
    {
      id: 16,
      name: '松野村',
      subtitle: '高山松林与云海茶梯交织的森氧秘境',
      address: '浙江省湖州市安吉县天荒坪镇松野村',
      introduction:
        '松野村坐落于海拔 620 米的缓坡山谷，全村保留 89% 以上原生针阔混交林，春季可采高山白茶，夏夜可观萤火溪谷，配备精品夯土民宿与森林康养步道。',
      cover:
        'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=960&q=80',
      gallery: [
        'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=960&q=80',
        'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=960&q=80',
      ],
      longitude: 119.6824,
      latitude: 30.5318,
      averageCost: 380,
      season: '3月–11月（春茶与夏秋避暑最佳）',
      openingHours: '全天开放（景点 08:30–17:30）',
      tagIds: [1, 2, 4, 6],
      status: 'active',
      kind: 'real',
      sourceType: 'manual',
      tourismScore: 91.25,
      transportScore: 84,
      accommodationScore: 92,
      updatedAt: '2026-12-10T10:25:00.000Z',
      provenanceEnabled: true,
      provenanceVersion: 'v-16-1',
      provenance: {
        kind: 'real',
        verificationStatus: 'recorded',
        reviewStatus: 'approved',
        verifiedOn: '2026-11-28',
        verificationNote: '已完成县文旅局公开名录与实地踏勘双重核对。',
        coordinateSystem: 'gcj02',
        coordinateNote: '村委游客中心实测坐标',
        imageType: 'licensed',
        imageCredit: '县域文旅公共图库',
        imageLicense: 'CC-BY 公开授权',
        priceNote: '2026 年秋季景区公示与民宿均价',
        sources: [
          {
            title: '安吉县美丽乡村示范村名录（2026）',
            publisher: '安吉县文化和广电旅游体育局',
            url: 'https://example.org/anji-villages',
            materialRef: 'AJ-2026-016',
            collectedOn: '2026-11-20',
          },
        ],
      },
      resources: {
        'scenic-spots': [
          {
            id: 101,
            name: '云海松涛观景栈道',
            description: '全长 2.4 公里全木质悬空栈道，串联古松群落与山顶观云平台。',
            price: 45,
            unit: '元 / 人',
            status: 'active',
            provenanceVersion: 'r-101-1',
            provenance: {
              kind: 'real',
              verificationStatus: 'recorded',
              reviewStatus: 'approved',
              verifiedOn: '2026-11-28',
              verificationNote: '景区门市公示价',
              coordinateSystem: 'gcj02',
              coordinateNote: '栈道入口处',
              imageType: 'field-photo',
              imageCredit: '松野村运营部',
              imageLicense: '内部授权',
              priceNote: '旺季通用票价',
              sources: [
                {
                  title: '松野村景区票务公示',
                  publisher: '松野村文旅合作社',
                  url: '',
                  materialRef: 'SY-TICKET-2026',
                  collectedOn: '2026-11-20',
                },
              ],
            },
          },
          {
            id: 102,
            name: '古茶梯田研学园',
            description: '百年高山有机茶园，提供春茶采摘与传统炒青观摩体验。',
            price: 68,
            unit: '元 / 人',
            status: 'active',
            provenanceVersion: 'r-102-1',
          },
        ],
        homestays: [
          {
            id: 103,
            name: '听松小筑山景民宿',
            description: '14 间全景落地窗客房，配备茶室与山泉私汤泡池。',
            price: 560,
            unit: '元 / 晚',
            status: 'active',
            provenanceVersion: 'r-103-1',
          },
        ],
        foods: [
          {
            id: 104,
            name: '竹林土鸡煲与鲜笋宴',
            description: '选用本村散养走地鸡与当季雷笋，农家柴火慢炖。',
            price: 128,
            unit: '元 / 份',
            status: 'active',
            provenanceVersion: 'r-104-1',
          },
        ],
      },
      environmentHistory: [
        makeEnvScore(501, '2026-11-25', 'monitor', '县生态环境监测站秋季采样报告', {
          pm25: 14,
          sewageTreatmentRate: 96,
          soilOrganicMatter: 3.7,
          forestCoverageRate: 89,
          harmlessWasteTreatmentRate: 98,
          agriculturalFilmRecoveryRate: 94,
        }),
        makeEnvScore(492, '2026-08-18', 'manual', '夏季乡村生态巡检记录', {
          pm25: 16,
          sewageTreatmentRate: 94,
          soilOrganicMatter: 3.5,
          forestCoverageRate: 88,
          harmlessWasteTreatmentRate: 96,
          agriculturalFilmRecoveryRate: 92,
        }),
      ],
      resourceEvaluation: {
        id: 801,
        totalScore: 91.25,
        scores: {
          landscape: 95,
          culture: 88,
          activities: 90,
          accommodation: 92,
          dining: 90,
          transport: 84,
          facilities: 92,
          visitorRating: 95,
        },
        recordDate: '2026-11-26',
        source: '秋季文旅资源综合踏勘评估',
        sourceType: 'manual',
        ruleVersion: RULES_DATA.resource.version,
      },
      activities: [
        {
          id: 301,
          title: '高山白茶手工炒制体验日',
          description: '由非遗制茶师傅现场示范摊青、杀青与揉捻工艺，成品可随身带回。',
          startDate: '2026-12-15',
          endDate: '2027-04-30',
          price: 98,
          unit: '元 / 人',
          sourceType: 'manual',
          status: 'active',
        },
        {
          id: 302,
          title: '森林晨间自然观察徒步',
          description: '3 公里轻徒步路线，专业自然导师带领认识山谷植物与溪流生态。',
          startDate: '2026-12-01',
          endDate: '2027-06-30',
          price: 60,
          unit: '元 / 人',
          sourceType: 'manual',
          status: 'active',
        },
      ],
      reviews: [
        {
          id: 901,
          rating: 5,
          content: '清晨云海非常震撼，栈道维护得很干净，民宿老板准备的笋干土鸡煲味道很地道！',
          nickname: '山风行者',
          status: 'pending',
          updatedAt: '2026-12-10T09:12:00.000Z',
          version: 'rv-901-1',
        },
        {
          id: 902,
          rating: 4,
          content: '生态空气极佳，适合带老人孩子住两晚，周末进村山路略窄需要提前错峰。',
          nickname: '清溪旅人',
          status: 'approved',
          updatedAt: '2026-12-06T16:40:00.000Z',
          version: 'rv-902-1',
        },
      ],
      favorites: 186,
      recommendations: 312,
    },
    {
      id: 17,
      name: '青溪古村',
      subtitle: '明清徽派水口古建筑与溪畔古樟群落',
      address: '浙江省杭州市桐庐县富春江镇青溪村',
      introduction:
        '青溪古村始建于明末，青石板巷沿溪而建，完整保存宗祠、古戏台与十二座石拱桥，兼具静谧水乡风韵与手工蓝染文创工坊。',
      cover:
        'https://images.unsplash.com/photo-1518173946687-a4c8892bbd9f?auto=format&fit=crop&w=960&q=80',
      gallery: [
        'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=960&q=80',
      ],
      longitude: 119.5892,
      latitude: 29.7426,
      averageCost: 260,
      season: '四季皆宜（春秋古巷写生与赏枫最美）',
      openingHours: '08:00–20:00',
      tagIds: [1, 3, 8],
      status: 'active',
      kind: 'real',
      sourceType: 'manual',
      tourismScore: 87.4,
      transportScore: 89,
      accommodationScore: 85,
      updatedAt: '2026-12-09T15:10:00.000Z',
      provenanceEnabled: true,
      provenanceVersion: 'v-17-1',
      provenance: {
        kind: 'real',
        verificationStatus: 'recorded',
        reviewStatus: 'pending',
        verifiedOn: '2026-12-02',
        verificationNote: '已上传古村保护规划与票务清单，等待终审。',
        coordinateSystem: 'gcj02',
        coordinateNote: '古村石牌坊坐标',
        imageType: 'field-photo',
        imageCredit: '青溪村委会',
        imageLicense: '官方授权使用',
        priceNote: '2026 年度商户均价统计',
        sources: [
          {
            title: '桐庐县传统村落保护名录',
            publisher: '桐庐县文旅局',
            url: 'https://example.org/tonglu-qingxi',
            materialRef: 'TL-2026-017',
            collectedOn: '2026-12-01',
          },
        ],
      },
      resources: {
        'scenic-spots': [
          {
            id: 105,
            name: '青溪古戏台与百年樟树广场',
            description: '保留清代木雕藻井与石砌水埠头，周末常有越剧折子戏展演。',
            price: 0,
            unit: '免费开放',
            status: 'active',
            provenanceVersion: 'r-105-1',
          },
        ],
        homestays: [
          {
            id: 106,
            name: '枕溪书院精品客栈',
            description: '百年老宅修旧如旧改造，含临水露台与手作茶空间。',
            price: 420,
            unit: '元 / 晚',
            status: 'active',
            provenanceVersion: 'r-106-1',
          },
        ],
        foods: [
          {
            id: 107,
            name: '富春江清蒸白鱼与米粿',
            description: '当地鲜捕江鱼配现磨艾草米粿，口感鲜嫩清香。',
            price: 88,
            unit: '元 / 份',
            status: 'active',
            provenanceVersion: 'r-107-1',
          },
        ],
      },
      environmentHistory: [
        makeEnvScore(502, '2026-11-30', 'manual', '乡镇环保所季度采样汇总', {
          pm25: 22,
          sewageTreatmentRate: 91,
          soilOrganicMatter: 3.1,
          forestCoverageRate: 78,
          harmlessWasteTreatmentRate: 95,
          agriculturalFilmRecoveryRate: 88,
        }),
      ],
      resourceEvaluation: {
        id: 802,
        totalScore: 87.4,
        scores: {
          landscape: 86,
          culture: 94,
          activities: 84,
          accommodation: 85,
          dining: 86,
          transport: 89,
          facilities: 86,
          visitorRating: 91,
        },
        recordDate: '2026-12-01',
        source: '古村文旅专项调研',
        sourceType: 'manual',
        ruleVersion: RULES_DATA.resource.version,
      },
      activities: [
        {
          id: 303,
          title: '植物蓝染方巾非遗手作',
          description: '使用本地蓼蓝染缸体验扎染与夹染工艺，适合亲子与文创爱好者。',
          startDate: '2026-12-01',
          endDate: '2027-05-31',
          price: 75,
          unit: '元 / 人',
          sourceType: 'manual',
          status: 'active',
        },
      ],
      reviews: [
        {
          id: 903,
          rating: 5,
          content: '古村商业化不重，晚上沿着溪边散步很安静，蓝染体验小朋友玩得很开心。',
          nickname: '禾风手作',
          status: 'pending',
          updatedAt: '2026-12-09T20:15:00.000Z',
          version: 'rv-903-1',
        },
      ],
      favorites: 142,
      recommendations: 248,
    },
    {
      id: 18,
      name: '竹海坪村',
      subtitle: '万亩毛竹林海环抱的生态避暑山村',
      address: '浙江省丽水市遂昌县高坪乡竹海坪村',
      introduction:
        '竹海坪村地处浙西南生态屏障核心带，负氧离子常年充沛，村内竹编工艺历史悠久，正处于生态监测资料补录与路线升级阶段。',
      cover: '',
      gallery: [],
      longitude: null,
      latitude: null,
      averageCost: 220,
      season: '5月–10月（避暑与观竹海）',
      openingHours: '全天开放',
      tagIds: [2, 5, 7],
      status: 'active',
      kind: 'real',
      sourceType: 'manual',
      tourismScore: 81.5,
      transportScore: 76,
      accommodationScore: 80,
      updatedAt: '2026-12-08T14:20:00.000Z',
      provenanceEnabled: true,
      provenanceVersion: 'v-18-1',
      provenance: null,
      resources: {
        'scenic-spots': [
          {
            id: 108,
            name: '千阶竹林氧吧步道',
            description: '贯穿连片万亩竹海的生态慢行道，沿途设三处竹亭休憩点。',
            price: 20,
            unit: '元 / 人',
            status: 'active',
            provenanceVersion: 'r-108-1',
          },
        ],
        homestays: [],
        foods: [
          {
            id: 109,
            name: '炭烤竹筒饭与高山野菜',
            description: '新鲜嫩竹装入糯米与腊肉炭火炙烤，竹香扑鼻。',
            price: 48,
            unit: '元 / 份',
            status: 'active',
            provenanceVersion: 'r-109-1',
          },
        ],
      },
      environmentHistory: [],
      resourceEvaluation: {
        id: 803,
        totalScore: 81.5,
        scores: {
          landscape: 89,
          culture: 78,
          activities: 79,
          accommodation: 80,
          dining: 82,
          transport: 76,
          facilities: 78,
          visitorRating: 86,
        },
        recordDate: '2026-11-18',
        source: '县文旅普查初评',
        sourceType: 'manual',
        ruleVersion: RULES_DATA.resource.version,
      },
      activities: [],
      reviews: [],
      favorites: 74,
      recommendations: 129,
    },
    {
      id: 19,
      name: '白鹭湾村',
      subtitle: '湿地稻田与候鸟栖息交映的水乡聚落',
      address: '浙江省嘉兴市嘉善县西塘镇白鹭湾村',
      introduction:
        '白鹭湾村依托千亩生态湿地与有机稻田，构建“湿地观鸟 + 农耕研学”轻度假体验，水系清澈、交通便捷，适合周末亲子微度假。',
      cover:
        'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=960&q=80',
      gallery: [
        'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=960&q=80',
      ],
      longitude: 120.8921,
      latitude: 30.9452,
      averageCost: 310,
      season: '4月–11月（观鸟与稻田丰收季）',
      openingHours: '08:30–18:00',
      tagIds: [1, 5, 6, 7],
      status: 'active',
      kind: 'real',
      sourceType: 'manual',
      tourismScore: 88.9,
      transportScore: 93,
      accommodationScore: 88,
      updatedAt: '2026-12-07T11:05:00.000Z',
      provenanceEnabled: true,
      provenanceVersion: 'v-19-1',
      provenance: {
        kind: 'real',
        verificationStatus: 'recorded',
        reviewStatus: 'approved',
        verifiedOn: '2026-11-29',
        verificationNote: '湿地公园管理处与镇农办联合核实',
        coordinateSystem: 'gcj02',
        coordinateNote: '湿地观鸟塔南门',
        imageType: 'licensed',
        imageCredit: '湿地自然教育中心',
        imageLicense: '合作共建授权',
        priceNote: '2026 年湿地门票与周边均价',
        sources: [
          {
            title: '白鹭湾生态湿地旅游导览手册',
            publisher: '白鹭湾湿地管委会',
            url: 'https://example.org/bailuwan',
            materialRef: 'JS-BLW-2026',
            collectedOn: '2026-11-25',
          },
        ],
      },
      resources: {
        'scenic-spots': [
          {
            id: 110,
            name: '白鹭湿地生态观鸟长廊',
            description: '木质亲水栈桥配备望远镜观鸟屋，可近距离观测白鹭与野鸭群。',
            price: 35,
            unit: '元 / 人',
            status: 'active',
            provenanceVersion: 'r-110-1',
          },
        ],
        homestays: [
          {
            id: 111,
            name: '稻香里野奢帐篷营地',
            description: '面朝千亩稻田的独立卫浴轻奢帐篷，含星空烧烤与早茶。',
            price: 490,
            unit: '元 / 晚',
            status: 'active',
            provenanceVersion: 'r-111-1',
          },
        ],
        foods: [
          {
            id: 112,
            name: '荷香八宝鸭与水乡菱角宴',
            description: '采用湿地鲜采莲藕与水红菱，清甜爽口。',
            price: 110,
            unit: '元 / 份',
            status: 'active',
            provenanceVersion: 'r-112-1',
          },
        ],
      },
      environmentHistory: [
        makeEnvScore(503, '2026-11-22', 'monitor', '湿地生态环境季度监测简报', {
          pm25: 28,
          sewageTreatmentRate: 93,
          soilOrganicMatter: 3.3,
          forestCoverageRate: 62,
          harmlessWasteTreatmentRate: 97,
          agriculturalFilmRecoveryRate: 90,
        }),
      ],
      resourceEvaluation: {
        id: 804,
        totalScore: 88.9,
        scores: {
          landscape: 89,
          culture: 85,
          activities: 91,
          accommodation: 88,
          dining: 87,
          transport: 93,
          facilities: 90,
          visitorRating: 92,
        },
        recordDate: '2026-11-24',
        source: '长三角周末微度假调研评估',
        sourceType: 'manual',
        ruleVersion: RULES_DATA.resource.version,
      },
      activities: [
        {
          id: 304,
          title: '亲子稻田收割与自然科普营',
          description: '体验传统镰刀割稻、脱粒与湿地鸟类观察日记绘制。',
          startDate: '2026-10-15',
          endDate: '2026-12-30',
          price: 120,
          unit: '元 / 组家庭',
          sourceType: 'manual',
          status: 'active',
        },
      ],
      reviews: [
        {
          id: 904,
          rating: 5,
          content: '交通很方便，湿地木栈道非常出片，带孩子认识了好几种水鸟！',
          nickname: '南湖小筑',
          status: 'approved',
          updatedAt: '2026-12-04T12:18:00.000Z',
          version: 'rv-904-1',
        },
      ],
      favorites: 164,
      recommendations: 276,
    },
    {
      id: 20,
      name: '栖霞茶村',
      subtitle: '云雾丘陵与宋韵茶文化体验村落',
      address: '浙江省绍兴市新昌县东茗乡栖霞村',
      introduction:
        '栖霞茶村拥有连绵 3000 亩大佛龙井生态茶园，正有序推进老茶厂改造与生态指标数据采集，目前已启用基础游览服务。',
      cover:
        'https://images.unsplash.com/photo-1523712999610-f77fbcfc3843?auto=format&fit=crop&w=960&q=80',
      gallery: [],
      longitude: 120.9145,
      latitude: 29.4231,
      averageCost: 290,
      season: '3月–10月（春茶与秋桂飘香）',
      openingHours: '08:30–17:30',
      tagIds: [4, 6, 8],
      status: 'disabled',
      kind: 'real',
      sourceType: 'manual',
      tourismScore: 76.8,
      transportScore: 78,
      accommodationScore: 75,
      updatedAt: '2026-12-03T09:40:00.000Z',
      provenanceEnabled: true,
      provenanceVersion: 'v-20-1',
      provenance: {
        kind: 'real',
        verificationStatus: 'needs-reverification',
        reviewStatus: 'pending',
        verifiedOn: '2026-09-12',
        verificationNote: '道路整修后开放时间已调整，需重新核验。',
        coordinateSystem: 'gcj02',
        coordinateNote: '茶山观景台入口',
        imageType: 'field-photo',
        imageCredit: '新昌文旅采风组',
        imageLicense: '内部授权',
        priceNote: '茶事体验参考价',
        sources: [],
      },
      resources: {
        'scenic-spots': [
          {
            id: 113,
            name: '栖霞云雾茶山观景台',
            description: '360 度俯瞰千亩茶垄与霞光日出。',
            price: 30,
            unit: '元 / 人',
            status: 'disabled',
            provenanceVersion: 'r-113-1',
          },
        ],
        homestays: [],
        foods: [],
      },
      environmentHistory: [
        makeEnvScore(504, '2026-10-15', 'manual', '秋季茶园生态巡检', {
          pm25: 34,
          sewageTreatmentRate: 82,
          soilOrganicMatter: 2.6,
          forestCoverageRate: 68,
          harmlessWasteTreatmentRate: 86,
          agriculturalFilmRecoveryRate: 79,
        }),
      ],
      resourceEvaluation: {
        id: 805,
        totalScore: 76.8,
        scores: {
          landscape: 83,
          culture: 80,
          activities: 76,
          accommodation: 75,
          dining: 74,
          transport: 78,
          facilities: 72,
          visitorRating: 82,
        },
        recordDate: '2026-10-16',
        source: '乡村提升改造前基线评分',
        sourceType: 'manual',
        ruleVersion: RULES_DATA.resource.version,
      },
      activities: [],
      reviews: [],
      favorites: 52,
      recommendations: 84,
    },
    {
      id: 21,
      name: '云栖示范样本村',
      subtitle: '用于展示推荐算法与多维评分体系的完整样板村',
      address: '浙江省杭州市余杭区径山镇云栖样本片区',
      introduction: '完整配置生态六项与旅游资源八项评分的演示样本村，便于业务培训与规则联调。',
      cover:
        'https://images.unsplash.com/photo-1472214103451-9374bd1c798e?auto=format&fit=crop&w=960&q=80',
      gallery: [],
      longitude: 119.865,
      latitude: 30.391,
      averageCost: 340,
      season: '全年适宜',
      openingHours: '08:00–18:00',
      tagIds: [1, 2, 4],
      status: 'active',
      kind: 'demo',
      sourceType: 'demo',
      tourismScore: 89.6,
      transportScore: 88,
      accommodationScore: 90,
      updatedAt: '2026-12-01T08:00:00.000Z',
      provenanceEnabled: true,
      provenanceVersion: 'v-21-1',
      provenance: {
        kind: 'demo',
        verificationStatus: 'recorded',
        reviewStatus: 'approved',
        verifiedOn: '2026-11-01',
        verificationNote: '标准教学演示样板档案',
        coordinateSystem: 'gcj02',
        coordinateNote: '演示坐标',
        imageType: 'licensed',
        imageCredit: '演示素材库',
        imageLicense: '开源演示素材',
        priceNote: '标准样本参考价',
        sources: [],
      },
      resources: {
        'scenic-spots': [
          {
            id: 114,
            name: '云栖翠谷森林步道',
            description: '环谷生态步道与溪畔科普牌廊。',
            price: 40,
            unit: '元 / 人',
            status: 'active',
            provenanceVersion: 'r-114-1',
          },
        ],
        homestays: [
          {
            id: 115,
            name: '云栖山居民宿',
            description: '生态夯土与原木风融合山居客房。',
            price: 460,
            unit: '元 / 晚',
            status: 'active',
            provenanceVersion: 'r-115-1',
          },
        ],
        foods: [
          {
            id: 116,
            name: '径山茶香素斋',
            description: '融合径山禅茶风味的时令素宴。',
            price: 96,
            unit: '元 / 份',
            status: 'active',
            provenanceVersion: 'r-116-1',
          },
        ],
      },
      environmentHistory: [
        makeEnvScore(505, '2026-11-15', 'demo', '标准生态演示样本', {
          pm25: 12,
          sewageTreatmentRate: 97,
          soilOrganicMatter: 3.8,
          forestCoverageRate: 91,
          harmlessWasteTreatmentRate: 98,
          agriculturalFilmRecoveryRate: 95,
        }),
      ],
      resourceEvaluation: {
        id: 806,
        totalScore: 89.6,
        scores: {
          landscape: 92,
          culture: 88,
          activities: 89,
          accommodation: 90,
          dining: 88,
          transport: 88,
          facilities: 90,
          visitorRating: 93,
        },
        recordDate: '2026-11-15',
        source: '演示样本标准评估',
        sourceType: 'demo',
        ruleVersion: RULES_DATA.resource.version,
      },
      activities: [],
      reviews: [],
      favorites: 98,
      recommendations: 195,
    },
  ],
  users: [
    {
      id: 1,
      username: 'linqinghe',
      nickname: '林清禾',
      avatar: '',
      role: 'system_admin',
      authMode: 'password',
      status: 'active',
      createdAt: '2026-08-12T08:30:00.000Z',
      villages: [],
    },
    {
      id: 8,
      username: 'zhouming',
      nickname: '周明远',
      avatar: '',
      role: 'village_admin',
      authMode: 'password',
      status: 'active',
      createdAt: '2026-09-20T10:15:00.000Z',
      villages: [
        { id: 16, name: '松野村', status: 'active' },
        { id: 17, name: '青溪古村', status: 'active' },
      ],
    },
    {
      id: 9,
      username: 'chenxi',
      nickname: '陈溪月',
      avatar: '',
      role: 'village_admin',
      authMode: 'password',
      status: 'active',
      createdAt: '2026-10-05T14:20:00.000Z',
      villages: [
        { id: 18, name: '竹海坪村', status: 'active' },
        { id: 19, name: '白鹭湾村', status: 'active' },
      ],
    },
    {
      id: 10,
      username: 'sulin',
      nickname: '苏林致',
      avatar: '',
      role: 'village_admin',
      authMode: 'password',
      status: 'disabled',
      createdAt: '2026-10-18T09:00:00.000Z',
      villages: [{ id: 20, name: '栖霞茶村', status: 'disabled' }],
    },
    {
      id: 11,
      username: null,
      nickname: '山风行者',
      avatar: '',
      role: 'tourist',
      authMode: 'wechat',
      status: 'active',
      createdAt: '2026-11-11T19:42:00.000Z',
      villages: [],
    },
    {
      id: 12,
      username: null,
      nickname: '清溪旅人',
      avatar: '',
      role: 'tourist',
      authMode: 'wechat',
      status: 'active',
      createdAt: '2026-11-22T12:10:00.000Z',
      villages: [],
    },
  ],
  audits: [
    {
      id: 119,
      actor: '林清禾',
      action: 'environment.record',
      entityType: 'village',
      entityId: 16,
      targetName: '松野村',
      summary: '录入秋季生态六项原始指标，核算生态综合分 94.08（优秀）',
      changes: [
        { field: '生态综合评分', before: '92.15', after: '94.08（优秀）' },
        { field: 'PM2.5 浓度', before: '16 µg/m³', after: '14 µg/m³' },
        { field: '污水处理率', before: '94%', after: '96%' },
      ],
      createdAt: '2026-12-10T10:25:00.000Z',
    },
    {
      id: 118,
      actor: '周明远',
      action: 'activity.save',
      entityType: 'activity',
      entityId: 301,
      targetName: '高山白茶手工炒制体验日',
      summary: '更新松野村冬季至春季茶旅体验活动档期与参考价',
      changes: [
        { field: '活动状态', before: '筹备中', after: '已启用' },
        { field: '参考费用', before: '¥88 / 人', after: '¥98 / 人' },
      ],
      createdAt: '2026-12-10T08:40:00.000Z',
    },
    {
      id: 117,
      actor: '林清禾',
      action: 'grant.add',
      entityType: 'user',
      entityId: 8,
      targetName: '周明远',
      summary: '为乡村管理员「周明远」分配「青溪古村」管理权限',
      changes: [{ field: '授权乡村', before: '松野村', after: '松野村、青溪古村' }],
      createdAt: '2026-12-09T17:12:00.000Z',
    },
    {
      id: 116,
      actor: '陈溪月',
      action: 'provenance.save',
      entityType: 'village',
      entityId: 19,
      targetName: '白鹭湾村',
      summary: '补充湿地旅游导览手册与官方坐标系核实记录',
      changes: [
        { field: '资料来源', before: '待补充', after: '白鹭湾湿地管委会' },
        { field: '核实状态', before: '待核实', after: '已通过审核' },
      ],
      createdAt: '2026-12-08T15:30:00.000Z',
    },
    {
      id: 115,
      actor: '林清禾',
      action: 'user.status',
      entityType: 'user',
      entityId: 10,
      targetName: '苏林致',
      summary: '临时停用「苏林致」账号访问权限',
      changes: [{ field: '账号状态', before: '已启用', after: '已停用' }],
      createdAt: '2026-12-07T11:08:00.000Z',
    },
  ],
};

function recordAudit(
  action: string,
  entityType: string,
  entityId: number,
  targetName: string,
  summary: string,
  changes?: { field: string; before?: string; after: string }[],
) {
  state.audits.unshift({
    id: nextAuditId++,
    actor: PREVIEW_ADMIN_USER.nickname,
    action,
    entityType,
    entityId,
    targetName,
    summary,
    changes,
    createdAt: new Date().toISOString(),
  });
}

function buildQualityForVillage(v: StoredVillage): QualityResponse['items'][number] {
  const checks: QualityResponse['items'][number]['checks'] = [];

  if (v.longitude === null || v.latitude === null) {
    checks.push({
      key: `${v.id}-coord`,
      type: 'coordinates',
      state: 'missing',
      fields: ['longitude', 'latitude'],
      message: '缺少地理经纬度坐标',
    });
  } else {
    checks.push({
      key: `${v.id}-coord`,
      type: 'coordinates',
      state: 'verified',
      fields: ['longitude', 'latitude'],
      message: '坐标已完整录入',
    });
  }

  if (!v.cover) {
    checks.push({
      key: `${v.id}-img`,
      type: 'images',
      state: 'missing',
      fields: ['cover', 'gallery'],
      message: '缺少展示封面主图',
    });
  } else {
    checks.push({
      key: `${v.id}-img`,
      type: 'images',
      state: 'verified',
      fields: ['cover'],
      message: '封面已配置',
    });
  }

  if (v.kind === 'demo') {
    checks.push({
      key: `${v.id}-prov`,
      type: 'provenance',
      state: 'not-applicable',
      fields: ['data_provenance'],
      message: '演示样本不参与真实来源核审',
    });
  } else if (!v.provenance || !v.provenance.sources.length) {
    checks.push({
      key: `${v.id}-prov`,
      type: 'provenance',
      state: 'missing',
      fields: ['data_provenance.sources'],
      message: '缺少可追溯的来源凭证材料',
      reviewStatus: v.provenance?.reviewStatus ?? 'pending',
    });
  } else if (v.provenance.reviewStatus !== 'approved') {
    checks.push({
      key: `${v.id}-prov`,
      type: 'provenance',
      state: 'pending-review',
      fields: ['reviewStatus'],
      message: '已提交来源凭证，等待管理员审核确认',
      reviewStatus: v.provenance.reviewStatus,
    });
  } else {
    checks.push({
      key: `${v.id}-prov`,
      type: 'provenance',
      state: 'verified',
      fields: ['data_provenance'],
      message: '资料来源已核验通过',
      reviewStatus: 'approved',
    });
  }

  const latestEnv = v.environmentHistory[0];
  if (!latestEnv) {
    checks.push({
      key: `${v.id}-eco`,
      type: 'environment-data',
      state: 'incomplete',
      fields: ['environmental_data.raw_metrics', 'environmental_scores.total_score'],
      message: '尚未录入生态六项监测指标与综合评分',
    });
  } else if (latestEnv.totalScore === null) {
    checks.push({
      key: `${v.id}-eco`,
      type: 'environment-score',
      state: 'incomplete',
      fields: ['environmental_scores.total_score'],
      message: '生态指标存在缺项，未能生成综合评分',
    });
  } else {
    checks.push({
      key: `${v.id}-eco`,
      type: 'environment-score',
      state: 'verified',
      fields: ['environmental_scores.total_score'],
      message: '生态综合评分已完整核算',
    });
  }

  return {
    id: v.id,
    name: v.name,
    address: v.address,
    kind: v.kind,
    reviewStatus: v.provenance?.reviewStatus ?? 'pending',
    checks,
  };
}

function summarizeQuality(allItems: QualityResponse['items']): QualityResponse['summary'] {
  const makeBucket = (kind: 'real' | 'demo') => {
    const group = allItems.filter((item) => item.kind === kind);
    const byStatus = {
      missing: 0,
      'pending-review': 0,
      incomplete: 0,
      verified: 0,
      'not-applicable': 0,
    };
    let issues = 0;
    for (const v of group) {
      for (const c of v.checks) {
        byStatus[c.state]++;
        if (c.state !== 'verified' && c.state !== 'not-applicable') issues++;
      }
    }
    return { villages: group.length, issues, byStatus };
  };
  return { real: makeBucket('real'), demo: makeBucket('demo') };
}

export async function handlePreviewRequest<T>(
  rawPath: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  // Subtle micro-delay for smooth loading UX
  await new Promise((r) => setTimeout(r, 90));

  const [pathname, queryStr = ''] = rawPath.split('?');
  const params = new URLSearchParams(queryStr);
  const path = pathname.replace(/^\/admin\/management/, '');

  // Tags & Rules
  if (path === '/tags' && method === 'GET') {
    return TAGS as T;
  }
  if (path === '/environment/rules' && method === 'GET') {
    return RULES_DATA as T;
  }
  if (path === '/recommendation-rule' && method === 'GET') {
    return RECOMMENDATION_RULE as T;
  }

  // Overview Statistics
  if (path === '/statistics' && method === 'GET') {
    const items = state.villages.map((v) => {
      const latest = v.environmentHistory[0];
      return {
        id: v.id,
        name: v.name,
        status: v.status,
        tourismScore: v.tourismScore,
        resourceScorePending: !v.resourceEvaluation,
        sourceType: v.sourceType,
        environment: {
          totalScore: latest?.totalScore ?? null,
          status: latest?.totalScore != null ? 'complete' : 'insufficient-data',
          sourceType: latest?.sourceType ?? v.sourceType,
          recordDate: latest?.recordDate ?? '',
        },
        counts: {
          'scenic-spots': v.resources['scenic-spots'].filter((r) => r.status === 'active').length,
          homestays: v.resources.homestays.filter((r) => r.status === 'active').length,
          foods: v.resources.foods.filter((r) => r.status === 'active').length,
        },
        favorites: v.favorites,
        recommendations: v.recommendations,
      };
    });
    const active = items.filter((v) => v.status === 'active');
    const result: Statistics = {
      summary: {
        villages: items.length,
        activeVillages: active.length,
        resources: active.reduce(
          (sum, v) => sum + v.counts['scenic-spots'] + v.counts.homestays + v.counts.foods,
          0,
        ),
        completeEnvironment: active.filter((v) => v.environment.status === 'complete').length,
        favorites: items.reduce((sum, v) => sum + v.favorites, 0),
        recommendations: items.reduce((sum, v) => sum + v.recommendations, 0),
        users: state.users.length,
      },
      items,
      scope: 'all',
      generatedAt: new Date().toISOString(),
      notice: '已汇总当前管理范围内的乡村旅游资源与生态评价概况。',
    };
    return result as T;
  }

  // Villages list
  if (path === '/villages' && method === 'GET') {
    const page = Number(params.get('page') || 1);
    const pageSize = Number(params.get('pageSize') || 10);
    const keyword = (params.get('keyword') || '').trim().toLowerCase();
    const status = params.get('status') || '';
    const filtered = state.villages.filter((v) => {
      if (status && v.status !== status) return false;
      if (
        keyword &&
        !v.name.toLowerCase().includes(keyword) &&
        !v.address.toLowerCase().includes(keyword) &&
        !v.subtitle.toLowerCase().includes(keyword)
      ) {
        return false;
      }
      return true;
    });
    const items = filtered.slice((page - 1) * pageSize, page * pageSize);
    return { items, total: filtered.length, page, pageSize } as Page<Village> as T;
  }

  // Create village
  if (path === '/villages' && method === 'POST') {
    const payload = body as VillageForm;
    const id = nextVillageId++;
    const created: StoredVillage = {
      ...payload,
      id,
      kind: 'real',
      sourceType: 'manual',
      tourismScore: 0,
      transportScore: 0,
      accommodationScore: 0,
      updatedAt: new Date().toISOString(),
      provenanceEnabled: true,
      provenanceVersion: `v-${id}-1`,
      provenance: null,
      resources: { 'scenic-spots': [], homestays: [], foods: [] },
      environmentHistory: [],
      resourceEvaluation: null,
      activities: [],
      reviews: [],
      favorites: 0,
      recommendations: 0,
    };
    state.villages.unshift(created);
    recordAudit('village.create', 'village', id, created.name, `新建乡村档案「${created.name}」`, [
      { field: '乡村名称', after: created.name },
      { field: '详细地址', after: created.address },
      { field: '运行状态', after: created.status === 'active' ? '已启用' : '已停用' },
    ]);
    return { id } as T;
  }

  // Village detail
  const villageDetailMatch = path.match(/^\/villages\/(\d+)$/);
  if (villageDetailMatch) {
    const id = Number(villageDetailMatch[1]);
    const v = state.villages.find((item) => item.id === id);
    if (!v) throw new Error('未找到对应的乡村档案');

    if (method === 'GET') {
      const page = Number(params.get('page') || 1);
      const pageSize = Number(params.get('pageSize') || 10);
      const detail: VillageDetail = {
        ...v,
        environmentHistory: {
          items: v.environmentHistory.slice((page - 1) * pageSize, page * pageSize),
          total: v.environmentHistory.length,
          page,
          pageSize,
        },
      };
      return detail as T;
    }

    if (method === 'PUT') {
      const payload = body as VillageForm;
      const changes: { field: string; before?: string; after: string }[] = [];
      if (v.status !== payload.status) {
        changes.push({
          field: '乡村状态',
          before: v.status === 'active' ? '已启用' : '已停用',
          after: payload.status === 'active' ? '已启用' : '已停用',
        });
      }
      if (v.longitude !== payload.longitude || v.latitude !== payload.latitude) {
        changes.push({
          field: '地理坐标',
          before: v.longitude != null ? `${v.longitude}, ${v.latitude}` : '未填写',
          after: payload.longitude != null ? `${payload.longitude}, ${payload.latitude}` : '未填写',
        });
      }
      if (v.cover !== payload.cover) {
        changes.push({
          field: '封面主图',
          before: v.cover ? '已有封面' : '未配置',
          after: payload.cover ? '已更新封面' : '已清空',
        });
      }
      if (v.name !== payload.name) {
        changes.push({ field: '乡村名称', before: v.name, after: payload.name });
      }
      Object.assign(v, payload, { updatedAt: new Date().toISOString() });
      recordAudit(
        changes.length === 1 && changes[0]?.field === '乡村状态'
          ? 'village.status'
          : 'village.update',
        'village',
        v.id,
        v.name,
        `更新乡村「${v.name}」的基础档案资料`,
        changes.length ? changes : [{ field: '基础资料', after: '已保存最新修改' }],
      );
      return { id: v.id } as T;
    }
  }

  // Resources create/update/delete
  const resourceMatch = path.match(/^\/villages\/(\d+)\/(scenic-spots|homestays|foods)(?:\/(\d+))?$/);
  if (resourceMatch) {
    const vId = Number(resourceMatch[1]);
    const kind = resourceMatch[2] as ResourceKind;
    const rId = resourceMatch[3] ? Number(resourceMatch[3]) : null;
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');
    const kindLabel = kind === 'scenic-spots' ? '景点' : kind === 'homestays' ? '民宿' : '美食';

    if (method === 'POST') {
      const payload = body as ResourceForm;
      const newRes: Resource = {
        ...payload,
        id: nextResourceId++,
        provenanceVersion: `r-${Date.now()}`,
      };
      v.resources[kind].unshift(newRes);
      v.updatedAt = new Date().toISOString();
      recordAudit(
        'resource.save',
        kind,
        newRes.id,
        `${v.name} · ${newRes.name}`,
        `在「${v.name}」新增${kindLabel}资源「${newRes.name}」`,
        [
          { field: '资源名称', after: newRes.name },
          { field: '参考价格', after: `¥${newRes.price} ${newRes.unit}` },
        ],
      );
      return { id: newRes.id } as T;
    }
    if (method === 'PUT' && rId !== null) {
      const payload = body as ResourceForm;
      const existing = v.resources[kind].find((r) => r.id === rId);
      if (!existing) throw new Error('未找到对应资源');
      const prevStatus = existing.status;
      Object.assign(existing, payload);
      v.updatedAt = new Date().toISOString();
      recordAudit(
        'resource.update',
        kind,
        existing.id,
        `${v.name} · ${existing.name}`,
        `更新「${v.name}」${kindLabel}资源「${existing.name}」`,
        [
          { field: '资源状态', before: prevStatus === 'active' ? '上架中' : '已下架', after: existing.status === 'active' ? '上架中' : '已下架' },
          { field: '参考价格', after: `¥${existing.price} ${existing.unit}` },
        ],
      );
      return { id: existing.id } as T;
    }
    if (method === 'DELETE' && rId !== null) {
      const idx = v.resources[kind].findIndex((r) => r.id === rId);
      if (idx >= 0) {
        const [removed] = v.resources[kind].splice(idx, 1);
        recordAudit(
          'resource.delete',
          kind,
          rId,
          `${v.name} · ${removed?.name ?? ''}`,
          `移除「${v.name}」的${kindLabel}资源「${removed?.name ?? ''}」`,
        );
      }
      return { ok: true } as T;
    }
  }

  // Environment evaluation
  const envMatch = path.match(/^\/admin\/villages\/(\d+)\/environment$/);
  if (envMatch && method === 'POST') {
    const vId = Number(envMatch[1]);
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');
    const payload = body as {
      mode: 'raw' | 'scores';
      recordDate: string;
      sourceType: string;
      source: string;
      metrics?: Record<string, { value: number | null; unit: string }>;
      scores?: Record<string, number | null>;
    };
    const dimScores: Record<string, number | null> = {};
    const detailMetrics: NonNullable<EnvironmentScore['details']>['metrics'] = {};
    if (payload.mode === 'raw' && payload.metrics) {
      for (const [key, rule] of Object.entries(RULES_DATA.raw.metrics)) {
        const val = payload.metrics[key]?.value ?? null;
        const score = normalizeRawMetricScore(val, rule);
        detailMetrics[key] = { label: rule.label, value: val, unit: rule.unit, score };
        dimScores[rule.dimension] = score;
      }
    } else if (payload.scores) {
      for (const dim of Object.keys(RULES_DATA.weights)) {
        dimScores[dim] = payload.scores[dim] ?? null;
      }
    }
    const allPresent = Object.keys(RULES_DATA.weights).every((d) => dimScores[d] != null);
    const totalScore = allPresent
      ? Math.round(
          Object.entries(RULES_DATA.weights).reduce(
            (sum, [dim, w]) => sum + (dimScores[dim] ?? 0) * w,
            0,
          ) * 100,
        ) / 100
      : null;
    const level =
      totalScore == null
        ? null
        : totalScore >= 90
          ? '优秀'
          : totalScore >= 80
            ? '良好'
            : totalScore >= 70
              ? '一般'
              : totalScore >= 60
                ? '较差'
                : '差';
    const record: EnvironmentScore = {
      id: nextEnvId++,
      rawDataId: payload.mode === 'raw' ? nextEnvId + 100 : null,
      inputMode: payload.mode,
      scores: dimScores,
      totalScore,
      level,
      status: totalScore == null ? 'insufficient-data' : 'complete',
      sourceType: payload.sourceType,
      source: payload.source,
      recordDate: payload.recordDate,
      ruleVersion: payload.mode === 'raw' ? RULES_DATA.raw.version : RULES_DATA.scores.version,
      details:
        payload.mode === 'raw'
          ? { notice: RULES_DATA.raw.notice, metrics: detailMetrics }
          : { notice: RULES_DATA.raw.notice },
    };
    v.environmentHistory.unshift(record);
    v.updatedAt = new Date().toISOString();
    recordAudit(
      'environment.record',
      'village',
      v.id,
      v.name,
      `录入「${v.name}」生态评价记录，综合得分 ${totalScore != null ? `${totalScore.toFixed(2)}（${level}）` : '待补全'}`,
      [
        { field: '评价日期', after: payload.recordDate },
        { field: '生态综合评分', after: totalScore != null ? `${totalScore.toFixed(2)}（${level}）` : '资料待补齐' },
      ],
    );
    return record as T;
  }

  // Recalculate environment
  const recalcMatch = path.match(/^\/admin\/villages\/(\d+)\/environment\/(\d+)\/recalculate$/);
  if (recalcMatch && method === 'POST') {
    const vId = Number(recalcMatch[1]);
    const rawId = Number(recalcMatch[2]);
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');
    const orig = v.environmentHistory.find((item) => item.rawDataId === rawId);
    if (!orig) throw new Error('未找到原始指标记录');
    const cloned: EnvironmentScore = {
      ...JSON.parse(JSON.stringify(orig)),
      id: nextEnvId++,
    };
    v.environmentHistory.unshift(cloned);
    recordAudit(
      'environment.recalculate',
      'village',
      v.id,
      v.name,
      `按现行标准重算「${v.name}」生态综合评分（${cloned.totalScore?.toFixed(2) ?? '待补全'}）`,
    );
    return cloned as T;
  }

  // Resource evaluation
  const resEvalMatch = path.match(/^\/admin\/villages\/(\d+)\/resource-evaluation$/);
  if (resEvalMatch && method === 'POST') {
    const vId = Number(resEvalMatch[1]);
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');
    const payload = body as {
      recordDate: string;
      sourceType: string;
      source: string;
      scores: Record<string, number>;
    };
    const totalScore =
      Math.round(
        Object.entries(RULES_DATA.resource.weights).reduce(
          (sum, [k, w]) => sum + Number(payload.scores[k] ?? 0) * w,
          0,
        ) * 100,
      ) / 100;
    const current: ResourceEvaluation = {
      id: nextEnvId++,
      totalScore,
      scores: { ...payload.scores },
      recordDate: payload.recordDate,
      source: payload.source,
      sourceType: payload.sourceType,
      ruleVersion: RULES_DATA.resource.version,
    };
    v.resourceEvaluation = current;
    v.tourismScore = totalScore;
    v.transportScore = Number(payload.scores.transport ?? v.transportScore);
    v.accommodationScore = Number(payload.scores.accommodation ?? v.accommodationScore);
    v.updatedAt = new Date().toISOString();
    recordAudit(
      'resource.evaluate',
      'village',
      v.id,
      v.name,
      `录入「${v.name}」旅游资源八项评分，综合得分 ${totalScore.toFixed(2)}`,
      [{ field: '旅游资源综合分', after: `${totalScore.toFixed(2)} 分` }],
    );
    return { recordedId: current.id, current } as T;
  }

  // Activities
  const actMatch = path.match(/^\/(?:admin\/)?villages\/(\d+)\/activities(?:\/(\d+))?$/);
  if (actMatch) {
    const vId = Number(actMatch[1]);
    const aId = actMatch[2] ? Number(actMatch[2]) : null;
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');

    if (method === 'GET') {
      return { items: v.activities } as T;
    }
    if (method === 'POST') {
      const payload = body as Omit<PreviewActivity, 'id'>;
      const created: PreviewActivity = { ...payload, id: nextActivityId++ };
      v.activities.unshift(created);
      recordAudit(
        'activity.create',
        'activity',
        created.id,
        `${v.name} · ${created.title}`,
        `在「${v.name}」新增乡野活动「${created.title}」`,
        [
          { field: '活动时间', after: `${created.startDate} 至 ${created.endDate}` },
          { field: '参考费用', after: `¥${created.price} ${created.unit}` },
        ],
      );
      return { id: created.id } as T;
    }
    if (method === 'PUT' && aId !== null) {
      const payload = body as Omit<PreviewActivity, 'id'>;
      const existing = v.activities.find((a) => a.id === aId);
      if (!existing) throw new Error('未找到对应活动');
      Object.assign(existing, payload);
      recordAudit(
        'activity.update',
        'activity',
        existing.id,
        `${v.name} · ${existing.title}`,
        `更新「${v.name}」乡野活动「${existing.title}」`,
      );
      return { id: existing.id } as T;
    }
  }

  // Reviews
  const reviewMatch = path.match(/^\/admin\/villages\/(\d+)\/reviews(?:\/(\d+))?$/);
  if (reviewMatch) {
    const vId = Number(reviewMatch[1]);
    const revId = reviewMatch[2] ? Number(reviewMatch[2]) : null;
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');

    if (method === 'GET') {
      const status = params.get('status') || '';
      const page = Number(params.get('page') || 1);
      const pageSize = Number(params.get('pageSize') || 10);
      const filtered = status ? v.reviews.filter((r) => r.status === status) : v.reviews;
      return {
        items: filtered.slice((page - 1) * pageSize, page * pageSize),
        total: filtered.length,
      } as T;
    }
    if (method === 'PUT' && revId !== null) {
      const payload = body as { status: 'approved' | 'rejected' };
      const r = v.reviews.find((item) => item.id === revId);
      if (!r) throw new Error('未找到对应评价');
      const prev = r.status;
      r.status = payload.status;
      r.updatedAt = new Date().toISOString();
      recordAudit(
        payload.status === 'approved' ? 'review.approve' : 'review.reject',
        'review',
        r.id,
        `${v.name} · ${r.nickname}的评价`,
        `${payload.status === 'approved' ? '通过' : '驳回'}「${r.nickname}」对「${v.name}」的游客评价`,
        [
          {
            field: '审核状态',
            before: prev === 'pending' ? '待审核' : prev === 'approved' ? '已公开' : '未通过',
            after: payload.status === 'approved' ? '已公开' : '未通过',
          },
        ],
      );
      return { id: r.id } as T;
    }
  }

  // Provenance save
  const provMatch = path.match(
    /^\/villages\/(\d+)(?:\/(scenic-spots|homestays|foods|activities)\/(\d+))?\/provenance$/,
  );
  if (provMatch && method === 'PUT') {
    const vId = Number(provMatch[1]);
    const subKind = provMatch[2];
    const subId = provMatch[3] ? Number(provMatch[3]) : null;
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');
    const payload = body as { provenance: ProvenanceInput };
    const nextProv: Provenance = {
      ...payload.provenance,
      verificationStatus: payload.provenance.verifiedOn ? 'recorded' : 'unverified',
      reviewStatus:
        payload.provenance.kind === 'real' && payload.provenance.sources.length > 0
          ? 'approved'
          : 'pending',
    };
    if (!subKind) {
      v.provenance = nextProv;
      v.provenanceVersion = `v-${v.id}-${Date.now()}`;
      recordAudit(
        'provenance.save',
        'village',
        v.id,
        v.name,
        `更新乡村「${v.name}」的资料来源与核实记录`,
        [
          { field: '核实日期', after: nextProv.verifiedOn || '待补充' },
          { field: '来源材料条数', after: `${nextProv.sources.length} 条` },
        ],
      );
    } else if (subKind === 'activities') {
      const act = v.activities.find((a) => a.id === subId);
      if (act) {
        act.provenance = nextProv;
        act.provenanceVersion = `a-${act.id}-${Date.now()}`;
      }
      recordAudit('provenance.save', 'activity', subId ?? v.id, `${v.name} · 乡野活动`, `更新活动资料来源`);
    } else {
      const res = v.resources[subKind as ResourceKind].find((r) => r.id === subId);
      if (res) {
        res.provenance = nextProv;
        res.provenanceVersion = `r-${res.id}-${Date.now()}`;
      }
      recordAudit('provenance.save', subKind, subId ?? v.id, `${v.name} · ${res?.name ?? '资源'}`, `更新旅游资源来源记录`);
    }
    return { id: subId ?? v.id } as T;
  }

  // Source Reviews
  const sourceRevGet = path.match(/^\/villages\/(\d+)\/source-reviews$/);
  if (sourceRevGet && method === 'GET') {
    const vId = Number(sourceRevGet[1]);
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');
    const targets: SourceReviews['targets'] = [
      {
        id: v.id,
        kind: 'village',
        label: v.name,
        version: v.provenanceVersion ?? 'v-1',
        status: v.provenance?.reviewStatus ?? 'pending',
        source: v.provenance ?? null,
        content: {
          name: v.name,
          subtitle: v.subtitle,
          address: v.address,
          longitude: v.longitude,
          latitude: v.latitude,
          average_cost: v.averageCost,
          season: v.season,
          opening_hours: v.openingHours,
          cover: v.cover,
          gallery: v.gallery,
          source_type: v.sourceType,
          status: v.status,
        },
        history: [],
      },
      ...(['scenic-spots', 'homestays', 'foods'] as const).flatMap((rKind) =>
        v.resources[rKind].map((r) => ({
          id: r.id,
          kind: rKind,
          label: r.name,
          version: r.provenanceVersion ?? `r-${r.id}-1`,
          status: r.provenance?.reviewStatus ?? 'pending',
          source: r.provenance ?? null,
          content: {
            name: r.name,
            description: r.description,
            price: r.price,
            unit: r.unit,
            status: r.status,
          },
          history: [],
        })),
      ),
    ];
    const res: SourceReviews = {
      canReview: true,
      villageId: v.id,
      targets,
    };
    return res as T;
  }

  const sourceRevPost = path.match(/^\/villages\/(\d+)\/source-reviews\/([^/]+)\/(\d+)$/);
  if (sourceRevPost && method === 'POST') {
    const vId = Number(sourceRevPost[1]);
    const targetKind = sourceRevPost[2];
    const targetId = Number(sourceRevPost[3]);
    const v = state.villages.find((item) => item.id === vId);
    if (!v) throw new Error('未找到对应的乡村档案');
    const payload = body as { decision: 'approved' | 'rejected'; comment: string };
    if (targetKind === 'village') {
      if (v.provenance) {
        v.provenance.reviewStatus = payload.decision;
        v.provenance.verificationStatus = payload.decision === 'approved' ? 'recorded' : 'unverified';
      }
    } else if (targetKind === 'scenic-spots' || targetKind === 'homestays' || targetKind === 'foods') {
      const r = v.resources[targetKind].find((item) => item.id === targetId);
      if (r) {
        if (!r.provenance) {
          r.provenance = {
            kind: 'real',
            sources: [],
            verifiedOn: null,
            verificationNote: '',
            coordinateSystem: 'unknown',
            coordinateNote: '',
            imageType: 'unknown',
            imageCredit: '',
            imageLicense: '',
            priceNote: '',
            verificationStatus: 'unverified',
            reviewStatus: payload.decision,
          };
        } else {
          r.provenance.reviewStatus = payload.decision;
        }
      }
    }
    recordAudit(
      'provenance.review',
      targetKind === 'village' ? 'village' : targetKind,
      targetId,
      v.name,
      `来源核验${payload.decision === 'approved' ? '通过' : '退回补正'}：${payload.comment}`,
    );
    return { ok: true } as T;
  }

  // Data Quality
  if (path === '/data-quality' && method === 'GET') {
    const kind = params.get('kind') || 'real';
    const problemType = params.get('problemType') || 'all';
    const checkStatus = params.get('checkStatus') || 'all';
    const villageId = params.get('villageId') ? Number(params.get('villageId')) : null;
    const page = Number(params.get('page') || 1);
    const pageSize = Number(params.get('pageSize') || 10);

    const allBuilt = state.villages.map(buildQualityForVillage);
    const summaryBase = villageId ? allBuilt.filter((item) => item.id === villageId) : allBuilt;
    const summary = summarizeQuality(summaryBase);

    const filtered = allBuilt
      .filter((item) => (kind === 'all' ? true : item.kind === kind))
      .filter((item) => (villageId ? item.id === villageId : true))
      .map((item) => ({
        ...item,
        checks: item.checks.filter((c) => {
          if (problemType !== 'all' && c.type !== problemType) return false;
          if (checkStatus !== 'all' && c.state !== checkStatus) return false;
          return true;
        }),
      }))
      .filter((item) => item.checks.length > 0);

    const response: QualityResponse = {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      total: filtered.length,
      page,
      pageSize,
      summary,
      villages: state.villages.map((v) => ({ id: v.id, name: v.name, kind: v.kind })),
      generatedAt: new Date().toISOString(),
    };
    return response as T;
  }

  // Users
  if (path === '/users' && method === 'GET') {
    const page = Number(params.get('page') || 1);
    const pageSize = Number(params.get('pageSize') || 10);
    const keyword = (params.get('keyword') || '').trim().toLowerCase();
    const filtered = state.users.filter((u) => {
      if (!keyword) return true;
      return (
        u.nickname.toLowerCase().includes(keyword) ||
        (u.username || '').toLowerCase().includes(keyword)
      );
    });
    return {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      total: filtered.length,
      page,
      pageSize,
    } as Page<ManagedUser> as T;
  }

  if (path === '/users' && method === 'POST') {
    const payload = body as {
      username: string;
      nickname: string;
      role: 'village_admin' | 'system_admin';
    };
    if (state.users.some((u) => u.username === payload.username)) {
      throw new Error('该登录账号已存在，请更换账号名');
    }
    const created: ManagedUser = {
      id: nextUserId++,
      username: payload.username,
      nickname: payload.nickname,
      avatar: '',
      role: payload.role,
      authMode: 'password',
      status: 'active',
      createdAt: new Date().toISOString(),
      villages: [],
    };
    state.users.unshift(created);
    recordAudit(
      'user.create',
      'user',
      created.id,
      created.nickname,
      `新建${payload.role === 'system_admin' ? '系统管理员' : '乡村管理员'}账号「${created.nickname}」`,
      [
        { field: '登录账号', after: created.username || '' },
        { field: '账号角色', after: payload.role === 'system_admin' ? '系统管理员' : '乡村管理员' },
      ],
    );
    return { id: created.id } as T;
  }

  const userStatusMatch = path.match(/^\/admin\/users\/(\d+)\/status$/);
  if (userStatusMatch && method === 'PUT') {
    const uId = Number(userStatusMatch[1]);
    const payload = body as { status: State };
    const u = state.users.find((item) => item.id === uId);
    if (!u) throw new Error('未找到目标用户');
    const prev = u.status;
    u.status = payload.status;
    recordAudit(
      'user.status',
      'user',
      u.id,
      u.nickname,
      `${payload.status === 'active' ? '启用' : '停用'}账号「${u.nickname}」`,
      [
        {
          field: '账号状态',
          before: prev === 'active' ? '已启用' : '已停用',
          after: payload.status === 'active' ? '已启用' : '已停用',
        },
      ],
    );
    return { ok: true } as T;
  }

  const grantAddMatch = path.match(/^\/admin\/villages\/(\d+)\/administrators$/);
  if (grantAddMatch && method === 'PUT') {
    const vId = Number(grantAddMatch[1]);
    const payload = body as { userId: number };
    const u = state.users.find((item) => item.id === payload.userId);
    const v = state.villages.find((item) => item.id === vId);
    if (!u || !v) throw new Error('账号或乡村不存在');
    if (!u.villages.some((g) => g.id === v.id)) {
      u.villages.push({ id: v.id, name: v.name, status: v.status });
      recordAudit(
        'grant.add',
        'user',
        u.id,
        u.nickname,
        `授予「${u.nickname}」对乡村「${v.name}」的管理权限`,
        [{ field: '新增授权乡村', after: v.name }],
      );
    }
    return { ok: true } as T;
  }

  const grantDelMatch = path.match(/^\/admin\/villages\/(\d+)\/administrators\/(\d+)$/);
  if (grantDelMatch && method === 'DELETE') {
    const vId = Number(grantDelMatch[1]);
    const uId = Number(grantDelMatch[2]);
    const u = state.users.find((item) => item.id === uId);
    const v = state.villages.find((item) => item.id === vId);
    if (!u) throw new Error('账号不存在');
    u.villages = u.villages.filter((g) => g.id !== vId);
    recordAudit(
      'grant.remove',
      'user',
      u.id,
      u.nickname,
      `移除「${u.nickname}」对乡村「${v?.name ?? `#${vId}`}」的管理权限`,
      [{ field: '移除授权乡村', after: v?.name ?? `#${vId}` }],
    );
    return { ok: true } as T;
  }

  // Audits
  if (path === '/audits' && method === 'GET') {
    const page = Number(params.get('page') || 1);
    const pageSize = Number(params.get('pageSize') || 20);
    return {
      items: state.audits.slice((page - 1) * pageSize, page * pageSize),
      total: state.audits.length,
      page,
      pageSize,
    } as Page<RichAudit> as T;
  }

  throw new Error('暂不支持的预览请求');
}
