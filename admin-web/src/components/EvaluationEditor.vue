<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Check, RefreshRight } from '@element-plus/icons-vue';
import { adminApi, errorMessage } from '../api/service';
import {
  displayScore,
  scoreNames,
  type EnvironmentScore,
  type Page,
  type ResourceEvaluation,
  type Rules,
} from '../types/admin';
import {
  BUSINESS_SOURCE_LABELS,
  formatVersionBadge,
  getScoreLevel,
  normalizeRawMetricScore,
} from '../utils/formatters';
import PageStatus from './PageStatus.vue';
import PagePager from './PagePager.vue';

const props = defineProps<{
  villageId: number;
  disabled: boolean;
  history: Page<EnvironmentScore>;
  resource: ResourceEvaluation | null;
  historyPage: number;
}>();

const emit = defineEmits<{ saved: []; page: [page: number] }>();

const rules = ref<Rules | null>(null);
const loading = ref(true);
const error = ref('');
const busy = ref(false);

const mode = ref<'raw' | 'scores' | 'resource'>('raw');
const recordDate = ref(new Date().toISOString().slice(0, 10));
const sourceType = ref('manual');
const source = ref('');
const values = reactive<Record<string, number | undefined>>({});

interface EvalField {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  weight: number;
  direction?: string;
  dimension?: string;
}

const fields = computed<EvalField[]>(() => {
  if (!rules.value) return [];
  if (mode.value === 'raw') {
    return Object.entries(rules.value.raw.metrics).map(([key, r]) => ({
      key,
      label: r.label,
      unit: r.unit,
      min: r.minimum,
      max: r.maximum,
      weight: rules.value!.weights[r.dimension] ?? 0,
      direction: r.direction,
      dimension: r.dimension,
    }));
  }
  const weightMap = mode.value === 'resource' ? rules.value.resource.weights : rules.value.weights;
  return Object.entries(weightMap).map(([key, weight]) => ({
    key,
    label: scoreNames[key] || key,
    unit: '分',
    min: 0,
    max: 100,
    weight,
  }));
});

const livePreview = computed(() => {
  if (!rules.value) {
    return { items: [], filled: 0, totalFields: 0, weightedTotal: null as number | null };
  }
  const items = fields.value.map((f) => {
    const rawVal = values[f.key];
    let subScore: number | null = null;
    if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      if (mode.value === 'raw') {
        const rule = rules.value!.raw.metrics[f.key];
        subScore = rule ? normalizeRawMetricScore(rawVal, rule) : null;
      } else if (rawVal >= 0 && rawVal <= 100) {
        subScore = Math.round(rawVal * 100) / 100;
      }
    }
    const weighted = subScore !== null ? Math.round(subScore * f.weight * 100) / 100 : null;
    return {
      ...f,
      rawVal,
      subScore,
      weighted,
    };
  });

  const filled = items.filter((item) => item.subScore !== null).length;
  const allFilled = filled === items.length && items.length > 0;
  const weightedTotal = allFilled
    ? Math.round(items.reduce((sum, item) => sum + (item.subScore ?? 0) * item.weight, 0) * 100) /
      100
    : null;

  return {
    items,
    filled,
    totalFields: items.length,
    weightedTotal,
  };
});

async function loadRules() {
  loading.value = true;
  error.value = '';
  try {
    rules.value = await adminApi<Rules>('/environment/rules');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

function switchMode(next: 'raw' | 'scores' | 'resource') {
  mode.value = next;
  for (const key of Object.keys(values)) delete values[key];
}

async function submit() {
  if (!source.value.trim()) {
    ElMessage.warning('请填写本次评价的采集方式或来源说明');
    return;
  }
  if (mode.value === 'resource' && livePreview.value.filled < livePreview.value.totalFields) {
    ElMessage.warning('旅游资源八项评分需全部填写后再提交');
    return;
  }

  busy.value = true;
  try {
    const scorePayload = Object.fromEntries(
      fields.value.map((f) => [
        f.key,
        typeof values[f.key] === 'number' && Number.isFinite(values[f.key]) ? values[f.key] : null,
      ]),
    );
    const provenance = {
      recordDate: recordDate.value,
      sourceType: sourceType.value,
      source: source.value.trim(),
    };

    if (mode.value === 'resource') {
      const result = await adminApi<{ recordedId: number; current: ResourceEvaluation }>(
        `/admin/villages/${props.villageId}/resource-evaluation`,
        'POST',
        { ...provenance, scores: scorePayload },
      );
      ElMessage.success(
        `旅游资源评分已保存，综合得分 ${displayScore(result.current.totalScore)} 分`,
      );
    } else {
      const input =
        mode.value === 'raw'
          ? {
              ...provenance,
              mode: 'raw',
              metrics: Object.fromEntries(
                fields.value.map((f) => [f.key, { value: scorePayload[f.key], unit: f.unit }]),
              ),
            }
          : { ...provenance, mode: 'scores', scores: scorePayload };

      const result = await adminApi<EnvironmentScore>(
        `/admin/villages/${props.villageId}/environment`,
        'POST',
        input,
      );
      ElMessage.success(
        result.totalScore === null
          ? '已保存本次生态指标记录（部分指标留空，补齐后将生成综合分）'
          : `生态评价已入库，综合得分 ${result.totalScore.toFixed(2)}（${result.level}）`,
      );
    }

    for (const key of Object.keys(values)) delete values[key];
    source.value = '';
    emit('saved');
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

async function recalculate(item: EnvironmentScore) {
  if (!rules.value || !item.rawDataId) return;
  try {
    await ElMessageBox.confirm(
      `将基于 ${item.recordDate} 的原始指标按现行权重重新核算并追加一条新记录，原评价记录完整保留。`,
      '重新核算生态分',
      { confirmButtonText: '确认重算', cancelButtonText: '取消', type: 'info' },
    );
  } catch {
    return;
  }

  busy.value = true;
  try {
    await adminApi(
      `/admin/villages/${props.villageId}/environment/${item.rawDataId}/recalculate`,
      'POST',
      { ruleVersion: rules.value.raw.version },
    );
    ElMessage.success('已完成重算并写入历史记录');
    emit('saved');
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

onMounted(loadRules);
</script>

<template>
  <PageStatus :loading="loading" :error="!rules ? error : ''" @retry="loadRules" />

  <div v-if="rules && !loading" class="eval-layout">
    <el-alert
      v-if="disabled"
      title="当前乡村处于停用状态，评价录入与重算功能已暂停。"
      type="warning"
      show-icon
      :closable="false"
    />

    <!-- Mode Selector + Form + Live Calculator -->
    <div class="eval-top-split">
      <div class="eval-form-box">
        <div class="eval-box-head">
          <div>
            <h3>新增评价记录</h3>
            <p>支持录入生态六项原始监测指标、直接录入生态分项分或维护旅游资源八项评分。</p>
          </div>
          <el-radio-group :model-value="mode" @update:model-value="switchMode($event as 'raw' | 'scores' | 'resource')">
            <el-radio-button value="raw">生态六项指标</el-radio-button>
            <el-radio-button value="scores">生态六项评分</el-radio-button>
            <el-radio-button value="resource">旅游资源八项</el-radio-button>
          </el-radio-group>
        </div>

        <el-form label-position="top" :disabled="disabled || busy" @submit.prevent="submit">
          <div class="eval-meta-grid">
            <el-form-item label="评价日期" required>
              <el-date-picker
                v-model="recordDate"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="选择日期"
                style="width: 100%"
              />
            </el-form-item>
            <el-form-item label="数据来源类型" required>
              <el-select v-model="sourceType" style="width: 100%">
                <el-option label="人工核采" value="manual" />
                <el-option label="演示样本" value="demo" />
              </el-select>
            </el-form-item>
            <el-form-item label="来源与采集说明" required class="meta-span-2">
              <el-input
                v-model="source"
                placeholder="例如：县生态环境监测站秋季采样报告 / 实地踏勘综合评分"
                maxlength="300"
              />
            </el-form-item>
          </div>

          <div class="metric-inputs-grid">
            <div v-for="field in fields" :key="`${mode}-${field.key}`" class="metric-input-card">
              <div class="metric-input-card__head">
                <span class="metric-input-card__label">{{ field.label }}</span>
                <el-tag size="small" effect="plain" type="success" class="tabular-nums">
                  权重 {{ Math.round(field.weight * 100) }}%
                </el-tag>
              </div>
              <el-input-number
                v-model="values[field.key]"
                :min="field.min"
                :max="field.max"
                :step="mode === 'raw' && field.key === 'soilOrganicMatter' ? 0.1 : 1"
                :precision="mode === 'raw' ? 2 : 1"
                :controls="false"
                :placeholder="`留空表示暂未采集 (${field.unit})`"
                style="width: 100%"
              />
              <div class="metric-input-card__foot tabular-nums">
                <span>范围 {{ field.min }}–{{ field.max }} {{ field.unit }}</span>
                <span v-if="field.direction">
                  {{ field.direction === 'lower' ? '越低越好' : '越高越好' }}
                </span>
              </div>
            </div>
          </div>

          <div class="eval-submit-bar">
            <el-button type="primary" :icon="Check" :loading="busy" native-type="submit">
              提交并核算评价
            </el-button>
            <span class="eval-hint">
              {{
                mode === 'resource'
                  ? '旅游资源八项评分提交后将同步更新综合旅游、住宿与交通维度分值。'
                  : '若某项生态指标暂未采集请直接留空，系统不会自动补零。'
              }}
            </span>
          </div>
        </el-form>
      </div>

      <!-- Real-time Weighted Calculation Preview -->
      <aside class="live-calc-card">
        <div class="live-calc-card__head">
          <h4>实时加权测算预览</h4>
          <el-tag size="small" effect="light" type="success" class="tabular-nums">
            已填 {{ livePreview.filled }} / {{ livePreview.totalFields }} 项
          </el-tag>
        </div>

        <div class="live-score-hero">
          <div class="live-score-hero__val tabular-nums">
            {{
              livePreview.weightedTotal !== null ? livePreview.weightedTotal.toFixed(2) : '—'
            }}
          </div>
          <div class="live-score-hero__meta">
            <el-tag
              v-if="livePreview.weightedTotal !== null"
              :type="getScoreLevel(livePreview.weightedTotal).tagType"
              effect="dark"
              round
            >
              {{ getScoreLevel(livePreview.weightedTotal).label }}
            </el-tag>
            <el-tag v-else type="info" effect="plain" round>待补全所有指标</el-tag>
            <span>实时加权综合分</span>
          </div>
        </div>

        <el-progress
          :percentage="livePreview.weightedTotal ?? 0"
          :stroke-width="8"
          :show-text="false"
          :color="getScoreLevel(livePreview.weightedTotal).color"
          class="live-score-progress"
        />

        <div class="live-breakdown">
          <div v-for="item in livePreview.items" :key="item.key" class="live-breakdown__row">
            <span class="live-breakdown__name">{{ item.label }}</span>
            <span class="live-breakdown__score tabular-nums">
              <template v-if="item.subScore !== null">
                {{ item.subScore.toFixed(1) }} 分
                <small>(+{{ item.weighted?.toFixed(1) }})</small>
              </template>
              <small v-else>未填</small>
            </span>
          </div>
        </div>
      </aside>
    </div>

    <!-- Latest Tourism Resource 8-dimension Summary -->
    <section v-if="resource" class="latest-resource-card">
      <div class="latest-resource-card__head">
        <div>
          <h4>当前最新旅游资源八项评分</h4>
          <p class="tabular-nums">
            评价日期 {{ resource.recordDate }} ·
            {{ BUSINESS_SOURCE_LABELS[resource.sourceType] || '人工核采' }} · {{ resource.source }}
          </p>
        </div>
        <div class="latest-resource-score tabular-nums">
          <span>综合得分</span>
          <strong>{{ resource.totalScore.toFixed(2) }}</strong>
        </div>
      </div>
      <div class="resource-score-chips">
        <div v-for="(val, key) in resource.scores" :key="key" class="score-chip">
          <span>{{ scoreNames[key] || key }}</span>
          <strong class="tabular-nums">{{ Number(val).toFixed(1) }}</strong>
        </div>
      </div>
    </section>

    <!-- Eco Evaluation History Table -->
    <section class="history-section">
      <div class="history-section__head">
        <div>
          <h3>生态评价历史记录</h3>
          <p>按评价日期倒序保留每次核算与重算轨迹，方便追溯生态变化趋势。</p>
        </div>
      </div>

      <el-table :data="history.items" style="width: 100%" empty-text="暂无生态评价记录">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="history-expand">
              <div class="history-expand__group">
                <h5>六项维度得分</h5>
                <div class="expand-chips">
                  <div v-for="(val, key) in row.scores" :key="key" class="expand-chip">
                    <span>{{ scoreNames[key] || key }}</span>
                    <strong class="tabular-nums">{{ displayScore(val) }}</strong>
                  </div>
                </div>
              </div>
              <div v-if="row.details?.metrics" class="history-expand__group">
                <h5>原始指标采集明细</h5>
                <div class="expand-chips">
                  <div v-for="(m, key) in row.details.metrics" :key="key" class="expand-chip">
                    <span>{{ m.label }}</span>
                    <strong class="tabular-nums">
                      {{ m.value ?? '未采集' }} {{ m.unit }} → {{ displayScore(m.score) }}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="评价日期" width="140">
          <template #default="{ row }">
            <span class="tabular-nums font-medium">{{ row.recordDate }}</span>
          </template>
        </el-table-column>

        <el-table-column label="生态综合分与等级" width="180">
          <template #default="{ row }">
            <div class="history-score tabular-nums">
              <strong>{{ displayScore(row.totalScore) }}</strong>
              <el-tag
                size="small"
                effect="light"
                :type="getScoreLevel(row.totalScore).tagType"
              >
                {{ row.level || '待补全' }}
              </el-tag>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="数据来源与说明" min-width="240">
          <template #default="{ row }">
            <div class="history-source">
              <el-tag size="small" effect="plain" type="info">
                {{ BUSINESS_SOURCE_LABELS[row.sourceType] || '人工核采' }}
              </el-tag>
              <span>{{ row.source }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="适用标准" width="150">
          <template #default="{ row }">
            <el-tag size="small" effect="plain">{{ formatVersionBadge(row.ruleVersion) }}</el-tag>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="120" align="right">
          <template #default="{ row }">
            <el-button
              v-if="row.rawDataId"
              type="primary"
              link
              :icon="RefreshRight"
              :disabled="busy || disabled"
              @click="recalculate(row)"
            >
              重新核算
            </el-button>
            <span v-else class="text-muted">—</span>
          </template>
        </el-table-column>
      </el-table>

      <PagePager
        :page="historyPage"
        :total="history.total"
        :page-size="10"
        :busy="busy"
        @change="emit('page', $event)"
      />
    </section>
  </div>
</template>

<style scoped>
.eval-layout {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.eval-top-split {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) 330px;
  gap: 20px;
  align-items: start;
}

.eval-form-box {
  padding: 20px;
  border: 1px solid var(--eco-border);
  border-radius: 12px;
  background: #fbfdfb;
}

.eval-box-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.eval-box-head h3 {
  margin: 0 0 4px;
  font-size: 16px;
  color: var(--eco-text-primary);
}

.eval-box-head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.eval-meta-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 14px;
}

.meta-span-2 {
  grid-column: 1 / -1;
}

.metric-inputs-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 6px 0 18px;
}

.metric-input-card {
  background: #ffffff;
  border: 1px solid var(--eco-border);
  border-radius: 10px;
  padding: 12px 14px;
}

.metric-input-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.metric-input-card__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.metric-input-card__foot {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--eco-text-muted);
}

.eval-submit-bar {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.eval-hint {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.live-calc-card {
  position: sticky;
  top: 176px;
  padding: 20px;
  border: 1px solid #cfe0d6;
  border-radius: 12px;
  background: linear-gradient(180deg, #f3f9f5 0%, #ffffff 100%);
}

.live-calc-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.live-calc-card__head h4 {
  margin: 0;
  font-size: 15px;
  color: var(--eco-forest-800);
}

.live-score-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.live-score-hero__val {
  font-size: 36px;
  font-weight: 700;
  line-height: 1;
  color: var(--eco-forest-800);
}

.live-score-hero__meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  font-size: 12px;
  color: var(--eco-text-muted);
}

.live-score-progress {
  margin-bottom: 16px;
}

.live-breakdown {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--eco-border);
}

.live-breakdown__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
}

.live-breakdown__name {
  color: var(--eco-text-secondary);
}

.live-breakdown__score {
  font-weight: 600;
  color: var(--eco-text-primary);
}

.live-breakdown__score small {
  font-weight: 400;
  color: var(--eco-text-muted);
}

.latest-resource-card {
  padding: 18px 20px;
  border: 1px solid var(--eco-border);
  border-radius: 12px;
  background: #f8fbf9;
}

.latest-resource-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.latest-resource-card__head h4 {
  margin: 0 0 4px;
  font-size: 15px;
}

.latest-resource-card__head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.latest-resource-score {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.latest-resource-score span {
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.latest-resource-score strong {
  font-size: 26px;
  color: var(--eco-forest-800);
}

.resource-score-chips {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.score-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid var(--eco-border);
  font-size: 13px;
}

.score-chip span {
  color: var(--eco-text-secondary);
}

.score-chip strong {
  color: var(--eco-forest-800);
}

.history-section__head {
  margin-bottom: 14px;
}

.history-section__head h3 {
  margin: 0 0 4px;
  font-size: 16px;
}

.history-section__head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.history-score {
  display: flex;
  align-items: center;
  gap: 8px;
}

.history-source {
  display: flex;
  align-items: center;
  gap: 8px;
}

.history-expand {
  padding: 12px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: #f9fbfa;
}

.history-expand__group h5 {
  margin: 0 0 8px;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.expand-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.expand-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 7px;
  background: #ffffff;
  border: 1px solid var(--eco-border);
  font-size: 12.5px;
}

.font-medium {
  font-weight: 500;
}

.text-muted {
  color: var(--eco-text-muted);
}

@media (max-width: 1120px) {
  .eval-top-split {
    grid-template-columns: 1fr;
  }

  .live-calc-card {
    position: static;
  }

  .resource-score-chips {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .metric-inputs-grid,
  .eval-meta-grid {
    grid-template-columns: 1fr;
  }
}
</style>
