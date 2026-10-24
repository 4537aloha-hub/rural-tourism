export type QualityType =
  | 'coordinates'
  | 'images'
  | 'provenance'
  | 'environment-data'
  | 'environment-score'
  | 'resource-source';
export type QualityState =
  | 'missing'
  | 'pending-review'
  | 'incomplete'
  | 'verified'
  | 'not-applicable';
export const qualityTypeNames: Record<QualityType, string> = {
  coordinates: '地理坐标',
  images: '封面与相册',
  provenance: '乡村资料来源',
  'environment-data': '生态指标',
  'environment-score': '生态评分',
  'resource-source': '旅游资源来源',
};
export const qualityStateNames: Record<QualityState, string> = {
  missing: '字段缺失',
  'pending-review': '来源待审核',
  incomplete: '数据不完整',
  verified: '已核实',
  'not-applicable': '不适用',
};
export interface QualityResponse {
  items: {
    id: number;
    name: string;
    address: string;
    kind: 'real' | 'demo';
    reviewStatus?: 'pending' | 'approved' | 'rejected';
    checks: {
      key: string;
      type: QualityType;
      state: QualityState;
      fields: string[];
      message: string;
      resourceId?: number;
      reviewStatus?: 'pending' | 'approved' | 'rejected';
    }[];
  }[];
  total: number;
  page: number;
  pageSize: number;
  summary: Record<
    'real' | 'demo',
    { villages: number; issues: number; byStatus: Record<QualityState, number> }
  >;
  villages: { id: number; name: string; kind: 'real' | 'demo' }[];
  generatedAt: string;
}
