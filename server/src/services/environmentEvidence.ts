import { METRIC_KEYS, METRIC_RULES } from '../config/evaluation.js';
import type { EnvironmentInput } from '../validators/evaluation.js';
import { HttpError } from '../utils/errors.js';

export interface EnvironmentVillage {
  id: number;
  address: string;
  source_type: string;
  data_provenance?: unknown;
}

// 与读取隔离规则一致：明确的kind优先；旧记录仅在source_type=demo时按演示处理。
function isDemoVillage(village: EnvironmentVillage) {
  let provenance = village.data_provenance;
  if (typeof provenance === 'string') {
    try {
      provenance = JSON.parse(provenance);
    } catch {
      return false;
    }
  }
  if (provenance && typeof provenance === 'object' && 'kind' in provenance)
    return provenance.kind === 'demo';
  return village.source_type === 'demo';
}

export function assertTrustedEnvironmentInput(
  village: EnvironmentVillage,
  input: EnvironmentInput,
) {
  if (isDemoVillage(village)) return;
  if (input.sourceType === 'demo') throw new HttpError(400, '真实乡村不能使用演示生态指标');
  if (input.mode === 'scores') {
    if (Object.values(input.scores).some((score) => score !== null))
      throw new HttpError(400, '真实乡村须提供有核实来源的原始指标，不能以直接录入分项分数代替');
    return; // 全NULL只生成数据不足状态，不产生正式评分。
  }
  for (const key of METRIC_KEYS) {
    const metric = input.metrics[key];
    if (metric.value === null) continue;
    const evidence = metric.evidence;
    const reject = (reason: string): never => {
      throw new HttpError(400, `${METRIC_RULES[key].label}：${reason}`);
    };
    if (!evidence)
      throw new HttpError(400, `${METRIC_RULES[key].label}：缺少逐指标来源信息，暂不能评分`);
    // evidence结构及单位由environmentInputSchema/rawMetricsSchema先校验。
    const verifiedOn = evidence.verifiedOn;
    if (evidence.verificationStatus !== 'verified' || !verifiedOn)
      throw new HttpError(400, `${METRIC_RULES[key].label}：须有已核实状态和核实日期`);
    if (
      evidence.spatialScope !== 'village' ||
      evidence.villageId !== village.id ||
      evidence.areaName !== village.address
    )
      reject('须为本村范围且匹配乡村ID及完整地址；县级、乡镇级资料不能作为村级指标评分');
    if (
      (evidence.statisticalYear !== null &&
        evidence.statisticalYear > Number(input.recordDate.slice(0, 4))) ||
      (evidence.observationDate !== null && evidence.observationDate > input.recordDate)
    )
      reject('统计时间不能晚于评价日期');
    if (
      (evidence.observationDate !== null && verifiedOn < evidence.observationDate) ||
      (evidence.statisticalYear !== null &&
        Number(verifiedOn.slice(0, 4)) < evidence.statisticalYear)
    )
      reject('核实日期不能早于指标统计时间');
  }
}
