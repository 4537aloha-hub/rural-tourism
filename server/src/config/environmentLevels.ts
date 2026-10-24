import { RAW_RULE_VERSION, SCORE_RULE_VERSION } from './evaluation.js';

// 提取既有等级常量供判定与解释共用，分界、名称、包含关系不变。
export const ENVIRONMENT_LEVELS = [
  { label: '优秀', minimum: 90, maximum: 100, maximumInclusive: true },
  { label: '良好', minimum: 80, maximum: 90, maximumInclusive: false },
  { label: '一般', minimum: 70, maximum: 80, maximumInclusive: false },
  { label: '较差', minimum: 60, maximum: 70, maximumInclusive: false },
  { label: '差', minimum: 0, maximum: 60, maximumInclusive: false },
] as const;

export function environmentLevelExplanation(version: string | undefined) {
  // 未知历史版本不套用当前区间。eco-demo-v1读取等级已有明确兼容逻辑。
  if (!version || ![RAW_RULE_VERSION, SCORE_RULE_VERSION, 'eco-demo-v1'].includes(version))
    return undefined;
  return `${ENVIRONMENT_LEVELS.map((band) => `${band.label}：[${band.minimum}, ${band.maximum}${band.maximumInclusive ? ']' : ')'}`).join('；')}。区间左端包含、右端除100分外不包含；等级按后端未舍入总分判定，显示舍入不改变等级。`;
}
