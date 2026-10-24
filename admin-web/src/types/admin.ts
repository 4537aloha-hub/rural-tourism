export type Role = 'tourist' | 'village_admin' | 'system_admin';
export type State = 'active' | 'disabled';
export interface User {
  id: number;
  nickname: string;
  avatar: string;
  role: Role;
  authMode: string;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface VillageForm {
  name: string;
  subtitle: string;
  address: string;
  introduction: string;
  cover: string;
  gallery: string[];
  longitude: number | null;
  latitude: number | null;
  averageCost: number | null;
  season: string;
  openingHours: string;
  tagIds: number[];
  status: State;
}
export interface ResourceForm {
  name: string;
  description: string;
  price: number;
  unit: string;
  status: State;
}
export interface Resource extends ResourceForm {
  provenance?: Provenance | null;
  provenanceVersion?: string;
  id: number;
}
export type ResourceKind = 'scenic-spots' | 'homestays' | 'foods';
export interface Village extends VillageForm {
  provenance?: Provenance | null;
  provenanceVersion?: string;
  id: number;
  sourceType: string;
  tourismScore: number;
  transportScore: number;
  accommodationScore: number;
  updatedAt: string;
}
export interface EnvironmentScore {
  id?: number;
  rawDataId: number | null;
  inputMode: string;
  scores: Record<string, number | null>;
  totalScore: number | null;
  level: string | null;
  status: string;
  sourceType: string;
  source: string;
  recordDate: string;
  ruleVersion: string;
  details: {
    notice: string;
    metrics?: Record<
      string,
      { label: string; value: number | null; unit: string; score: number | null }
    >;
  } | null;
}
export interface ResourceEvaluation {
  id: number;
  totalScore: number;
  scores: Record<string, number>;
  recordDate: string;
  source: string;
  sourceType: string;
  ruleVersion: string;
}
export interface VillageDetail extends Village {
  provenanceEnabled?: boolean;
  resources: Record<ResourceKind, Resource[]>;
  environmentHistory: Page<EnvironmentScore>;
  resourceEvaluation: ResourceEvaluation | null;
}
export interface ManagedUser extends User {
  username: string | null;
  status: State;
  createdAt: string;
  villages: { id: number; name: string; status: State }[];
}
export interface Statistics {
  summary: {
    villages: number;
    activeVillages: number;
    resources: number;
    completeEnvironment: number;
    favorites: number;
    recommendations: number;
    users: number | null;
  };
  items: {
    id: number;
    name: string;
    status: State;
    tourismScore: number;
    resourceScorePending: boolean;
    sourceType: string;
    environment: {
      totalScore: number | null;
      status: string;
      sourceType: string;
      recordDate: string;
    };
    counts: Record<ResourceKind, number>;
    favorites: number;
    recommendations: number;
  }[];
  scope: string;
  generatedAt: string;
  notice: string;
}
export interface Rules {
  weights: Record<string, number>;
  raw: {
    version: string;
    notice: string;
    metrics: Record<
      string,
      {
        label: string;
        unit: string;
        minimum: number;
        maximum: number;
        best: number;
        worst: number;
        direction: string;
        dimension: string;
      }
    >;
  };
  scores: { version: string };
  resource: { version: string; weights: Record<string, number> };
}
export interface Audit {
  id: number;
  actor: string;
  action: string;
  entityType: string;
  entityId: number;
  createdAt: string;
}
export const resourceNames: Record<ResourceKind, string> = {
  'scenic-spots': '景点',
  homestays: '民宿',
  foods: '美食',
};
export const scoreNames: Record<string, string> = {
  air: '空气',
  water: '水体',
  soil: '土壤',
  ecology: '生态',
  garbage: '垃圾处理',
  agriculture: '农业生态',
  landscape: '自然景观',
  culture: '文化特色',
  activities: '旅游活动',
  accommodation: '住宿条件',
  dining: '餐饮特色',
  transport: '交通便利',
  facilities: '配套设施',
  visitorRating: '游客评价',
  preference: '偏好匹配',
  tourism: '旅游资源',
  environment: '生态环境',
  price: '价格匹配',
};
export const roleNames: Record<Role, string> = {
  tourist: '普通游客',
  village_admin: '乡村管理员',
  system_admin: '系统管理员',
};
export const sourceNames: Record<string, string> = {
  demo: '演示数据',
  manual: '人工录入',
  monitor: '监测记录',
};
export const displayScore = (value: number | null | undefined) =>
  value == null ? '资料不足' : value.toFixed(2);
export const dateTime = (value: string) =>
  new Date(value).toLocaleString('zh-CN', { hour12: false });
import type { Provenance } from './provenance';
