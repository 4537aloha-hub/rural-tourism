<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Refresh, Histogram, Top, Bottom } from '@element-plus/icons-vue';
import { adminApi, adminManagement, errorMessage } from '../api/service';
import { scoreNames, type Rules } from '../types/admin';
import {
  formatVersionBadge,
  getScoreLevel,
  normalizeRawMetricScore,
} from '../utils/formatters';
import PageStatus from '../components/PageStatus.vue';

const rules = ref<Rules | null>(null);
const recommendation = ref<{ version: string; weights: Record<string, number> } | null>(null);
const loading = ref(true);
const error = ref('');

// Single-metric calculator state
const selectedMetricKey = ref('pm25');
const trialValue = ref<number>(18);

const recColors = ['#1b4332', '#2d6a4f', '#40916c', '#52b788', '#74c69d', '#95d5b2'];

const recommendationSegments = computed(() => {
  if (!recommendation.value) return [];
  return Object.entries(recommendation.value.weights).map(([key, weight], idx) => ({
    key,
    label: scoreNames[key] || key,
    percent: Math.round(weight * 100),
    color: recColors[idx % recColors.length]!,
  }));
});

const ecoWeightRows = computed(() => {
  if (!rules.value) return [];
  return Object.entries(rules.value.weights).map(([key, weight]) => ({
    key,
    label: scoreNames[key] || key,
    percent: Math.round(weight * 100),
  }));
});

const resourceWeightRows = computed(() => {
  if (!rules.value) return [];
  return Object.entries(rules.value.resource.weights).map(([key, weight]) => ({
    key,
    label: scoreNames[key] || key,
    percent: Math.round(weight * 100),
  }));
});

const metricList = computed(() => {
  if (!rules.value) return [];
  return Object.entries(rules.value.raw.metrics).map(([key, m]) => ({
    key,
    ...m,
    dimensionLabel: scoreNames[m.dimension] || m.dimension,
    weightPercent: Math.round((rules.value!.weights[m.dimension] ?? 0) * 100),
  }));
});

const activeMetric = computed(() =>
  metricList.value.find((m) => m.key === selectedMetricKey.value) ?? metricList.value[0] ?? null,
);

const sliderRange = computed(() => {
  if (!activeMetric.value) return { min: 0, max: 100, step: 1 };
  const m = activeMetric.value;
  if (m.key === 'pm25') return { min: 0, max: 150, step: 1 };
  if (m.key === 'soilOrganicMatter') return { min: 0, max: 6, step: 0.1 };
  return { min: m.minimum, max: Math.min(m.maximum, 100), step: 1 };
});

watch(selectedMetricKey, () => {
  const m = activeMetric.value;
  if (!m) return;
  if (m.key === 'pm25') trialValue.value = 18;
  else if (m.key === 'soilOrganicMatter') trialValue.value = 3.2;
  else trialValue.value = 88;
});

const calculatedScore = computed(() => {
  if (!activeMetric.value) return 0;
  return normalizeRawMetricScore(trialValue.value, activeMetric.value) ?? 0;
});

const calculatedLevel = computed(() => getScoreLevel(calculatedScore.value));

const weightedContribution = computed(() => {
  if (!activeMetric.value) return 0;
  return Math.round(calculatedScore.value * (activeMetric.value.weightPercent / 100) * 100) / 100;
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    [rules.value, recommendation.value] = await Promise.all([
      adminApi<Rules>('/environment/rules'),
      adminManagement<{ version: string; weights: Record<string, number> }>('/recommendation-rule'),
    ]);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page-shell">
    <div class="page-header">
      <div>
        <h1 class="page-header__title">评价与推荐规则</h1>
        <p class="page-header__sub">透明呈现推荐算法、生态六项及旅游资源八项权重结构，并支持实时单指标试算</p>
      </div>
      <div class="page-header__actions">
        <el-button type="primary" :icon="Refresh" :loading="loading" @click="load">
          刷新规则
        </el-button>
      </div>
    </div>

    <PageStatus :loading="loading" :error="error" @retry="load" />

    <template v-if="rules && recommendation && !loading && !error">
      <!-- 3 Weight Rule Cards -->
      <section class="rules-grid-3">
        <!-- Card 1: Recommendation Default Weights with Segmented Bar -->
        <article class="saas-card saas-card--padded rule-card">
          <div class="rule-card__head">
            <div>
              <h2>推荐默认权重</h2>
              <p>游客个性化推荐综合排序依据</p>
            </div>
            <el-tag type="success" effect="light" round size="small">
              {{ formatVersionBadge(recommendation.version) }}
            </el-tag>
          </div>

          <div class="stacked-bar" aria-label="推荐默认权重占比条">
            <el-tooltip
              v-for="seg in recommendationSegments"
              :key="seg.key"
              :content="`${seg.label}：${seg.percent}%`"
              placement="top"
            >
              <span
                class="stacked-bar__seg"
                :style="{ width: `${seg.percent}%`, backgroundColor: seg.color }"
              />
            </el-tooltip>
          </div>

          <div class="weight-list">
            <div v-for="seg in recommendationSegments" :key="seg.key" class="weight-item">
              <span class="weight-item__name">
                <i class="swatch" :style="{ backgroundColor: seg.color }" />
                {{ seg.label }}
              </span>
              <el-progress
                :percentage="seg.percent"
                :stroke-width="6"
                :show-text="false"
                :color="seg.color"
                style="flex: 1"
              />
              <strong class="weight-item__val tabular-nums">{{ seg.percent }}%</strong>
            </div>
          </div>
        </article>

        <!-- Card 2: Eco 6 Weights -->
        <article class="saas-card saas-card--padded rule-card">
          <div class="rule-card__head">
            <div>
              <h2>生态六项权重</h2>
              <p>决定乡村生态综合分与等级评定</p>
            </div>
            <el-tag type="success" effect="light" round size="small">
              {{ formatVersionBadge(rules.scores.version) }}
            </el-tag>
          </div>

          <div class="weight-list">
            <div v-for="row in ecoWeightRows" :key="row.key" class="weight-item">
              <span class="weight-item__name">{{ row.label }}</span>
              <el-progress
                :percentage="row.percent * 4"
                :stroke-width="7"
                :show-text="false"
                color="#2d6a4f"
                style="flex: 1"
              />
              <strong class="weight-item__val tabular-nums">{{ row.percent }}%</strong>
            </div>
          </div>
        </article>

        <!-- Card 3: Tourism Resource 8 Weights -->
        <article class="saas-card saas-card--padded rule-card">
          <div class="rule-card__head">
            <div>
              <h2>旅游资源八项权重</h2>
              <p>综合评估文旅体验与基础接待力</p>
            </div>
            <el-tag type="success" effect="light" round size="small">
              {{ formatVersionBadge(rules.resource.version) }}
            </el-tag>
          </div>

          <div class="weight-list weight-list--compact">
            <div v-for="row in resourceWeightRows" :key="row.key" class="weight-item">
              <span class="weight-item__name">{{ row.label }}</span>
              <el-progress
                :percentage="row.percent * 4"
                :stroke-width="6"
                :show-text="false"
                color="#40916c"
                style="flex: 1"
              />
              <strong class="weight-item__val tabular-nums">{{ row.percent }}%</strong>
            </div>
          </div>
        </article>
      </section>

      <!-- Single-Metric Interactive Score Calculator -->
      <section v-if="activeMetric" class="saas-card saas-card--padded calculator-card">
        <div class="saas-card__header">
          <div>
            <h2 class="saas-card__title">
              <el-icon class="title-icon"><Histogram /></el-icon>
              单指标评分试算器
            </h2>
            <p class="saas-card__desc">选择任意生态指标并滑动调整监测数值，实时预览归一化得分与加权贡献</p>
          </div>
          <el-tag
            :type="activeMetric.direction === 'lower' ? 'warning' : 'success'"
            effect="light"
            round
          >
            <el-icon v-if="activeMetric.direction === 'lower'"><Bottom /></el-icon>
            <el-icon v-else><Top /></el-icon>
            {{ activeMetric.direction === 'lower' ? '越低越好（反向指标）' : '越高越好（正向指标）' }}
          </el-tag>
        </div>

        <div class="calc-split">
          <div class="calc-controls">
            <div class="calc-metric-tabs">
              <button
                v-for="m in metricList"
                :key="m.key"
                type="button"
                class="metric-pill"
                :class="{ 'metric-pill--active': selectedMetricKey === m.key }"
                @click="selectedMetricKey = m.key"
              >
                <strong>{{ m.label }}</strong>
                <span>{{ m.direction === 'lower' ? '越低越好' : '越高越好' }} · 权重 {{ m.weightPercent }}%</span>
              </button>
            </div>

            <div class="calc-slider-box">
              <div class="calc-slider-box__head">
                <label>输入或拖动「{{ activeMetric.label }}」实测数值</label>
                <div class="calc-input-inline">
                  <el-input-number
                    v-model="trialValue"
                    :min="activeMetric.minimum"
                    :max="activeMetric.maximum"
                    :step="sliderRange.step"
                    :precision="sliderRange.step < 1 ? 1 : 0"
                    size="default"
                  />
                  <span class="calc-unit">{{ activeMetric.unit }}</span>
                </div>
              </div>

              <el-slider
                v-model="trialValue"
                :min="sliderRange.min"
                :max="sliderRange.max"
                :step="sliderRange.step"
                class="calc-slider"
              />

              <div class="calc-ref-row tabular-nums">
                <span>零分参考值：<strong>{{ activeMetric.worst }} {{ activeMetric.unit }}</strong></span>
                <span>满分参考值：<strong>{{ activeMetric.best }} {{ activeMetric.unit }}</strong></span>
              </div>
            </div>
          </div>

          <div class="calc-result-panel">
            <span class="calc-result-panel__eyebrow">实时试算结果</span>
            <div class="calc-result-score tabular-nums">
              <strong>{{ calculatedScore.toFixed(2) }}</strong>
              <small>/ 100 分</small>
            </div>
            <el-tag :type="calculatedLevel.tagType" effect="dark" round size="large">
              单指标评级：{{ calculatedLevel.label }}
            </el-tag>

            <el-progress
              :percentage="calculatedScore"
              :stroke-width="10"
              :show-text="false"
              :color="calculatedLevel.color"
              class="calc-result-bar"
            />

            <div class="calc-result-foot tabular-nums">
              <div>
                <span>所属生态维度</span>
                <strong>{{ activeMetric.dimensionLabel }}（{{ activeMetric.weightPercent }}%）</strong>
              </div>
              <div>
                <span>对综合分贡献</span>
                <strong>+{{ weightedContribution.toFixed(2) }} 分</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Eco Raw Metric Reference Rules Table -->
      <section class="saas-card saas-card--padded">
        <div class="saas-card__header">
          <div>
            <h2 class="saas-card__title">生态原始指标参考规则表</h2>
            <p class="saas-card__desc">系统按下列上下界与方向自动执行 0–100 线性归一化核算，缺失项不计为零分</p>
          </div>
          <el-tag effect="plain" type="success" round>
            {{ formatVersionBadge(rules.raw.version) }}
          </el-tag>
        </div>

        <el-table :data="metricList" style="width: 100%">
          <el-table-column prop="label" label="生态指标名称" min-width="175">
            <template #default="{ row }">
              <strong>{{ row.label }}</strong>
            </template>
          </el-table-column>

          <el-table-column label="所属维度与权重" width="160">
            <template #default="{ row }">
              <span class="tabular-nums">{{ row.dimensionLabel }} · {{ row.weightPercent }}%</span>
            </template>
          </el-table-column>

          <el-table-column prop="unit" label="计量单位" width="110" />

          <el-table-column label="可录入范围" width="150">
            <template #default="{ row }">
              <span class="tabular-nums">{{ row.minimum }} ～ {{ row.maximum }}</span>
            </template>
          </el-table-column>

          <el-table-column label="评价方向" width="130" align="center">
            <template #default="{ row }">
              <el-tag
                :type="row.direction === 'lower' ? 'warning' : 'success'"
                effect="light"
                size="small"
                round
              >
                {{ row.direction === 'lower' ? '越低越好' : '越高越好' }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="满分参考值" width="120" align="right">
            <template #default="{ row }">
              <strong class="tabular-nums text-forest">{{ row.best }} {{ row.unit }}</strong>
            </template>
          </el-table-column>

          <el-table-column label="零分参考值" width="120" align="right">
            <template #default="{ row }">
              <span class="tabular-nums text-muted">{{ row.worst }} {{ row.unit }}</span>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </template>
  </div>
</template>

<style scoped>
.rules-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.rule-card {
  display: flex;
  flex-direction: column;
}

.rule-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 16px;
}

.rule-card__head h2 {
  margin: 0 0 4px;
  font-size: 16px;
  color: var(--eco-text-primary);
}

.rule-card__head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.stacked-bar {
  display: flex;
  height: 12px;
  border-radius: 999px;
  overflow: hidden;
  gap: 2px;
  margin-bottom: 18px;
  background: #edf2ee;
}

.stacked-bar__seg {
  display: block;
  height: 100%;
  transition: opacity 0.16s ease;
}

.stacked-bar__seg:hover {
  opacity: 0.85;
}

.weight-list {
  display: flex;
  flex-direction: column;
  gap: 13px;
}

.weight-list--compact {
  gap: 9px;
}

.weight-item {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}

.weight-item__name {
  width: 88px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--eco-text-secondary);
  flex-shrink: 0;
}

.swatch {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex-shrink: 0;
}

.weight-item__val {
  width: 38px;
  text-align: right;
  color: var(--eco-text-primary);
}

.title-icon {
  vertical-align: -2px;
  margin-right: 4px;
  color: var(--eco-forest-600);
}

.calc-split {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) 310px;
  gap: 22px;
  align-items: stretch;
}

.calc-controls {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.calc-metric-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.metric-pill {
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid var(--eco-border);
  background: var(--eco-surface-subtle);
  text-align: left;
  cursor: pointer;
  transition: all 0.16s ease;
}

.metric-pill:hover {
  border-color: #b7d3c2;
  background: var(--eco-forest-50);
}

.metric-pill--active {
  border-color: var(--eco-forest-600);
  background: var(--eco-forest-100);
  box-shadow: 0 0 0 2px rgba(45, 106, 79, 0.12);
}

.metric-pill strong {
  display: block;
  font-size: 13.5px;
  color: var(--eco-text-primary);
  margin-bottom: 3px;
}

.metric-pill span {
  font-size: 11.5px;
  color: var(--eco-text-muted);
}

.calc-slider-box {
  padding: 18px 20px;
  border-radius: 12px;
  background: #fbfdfb;
  border: 1px solid var(--eco-border);
}

.calc-slider-box__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.calc-slider-box__head label {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.calc-input-inline {
  display: flex;
  align-items: center;
  gap: 8px;
}

.calc-unit {
  font-size: 13px;
  color: var(--eco-text-muted);
}

.calc-slider {
  margin: 6px 0 12px;
}

.calc-ref-row {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.calc-result-panel {
  padding: 22px;
  border-radius: 12px;
  border: 1px solid #cce0d4;
  background: linear-gradient(165deg, #f2f9f5 0%, #ffffff 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.calc-result-panel__eyebrow {
  font-size: 12px;
  color: var(--eco-forest-600);
  font-weight: 600;
}

.calc-result-score {
  margin: 10px 0 12px;
}

.calc-result-score strong {
  font-size: 42px;
  line-height: 1;
  color: var(--eco-forest-800);
}

.calc-result-score small {
  font-size: 13px;
  color: var(--eco-text-muted);
  margin-left: 4px;
}

.calc-result-bar {
  width: 100%;
  margin: 18px 0 16px;
}

.calc-result-foot {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--eco-border);
  text-align: left;
}

.calc-result-foot span {
  display: block;
  font-size: 11.5px;
  color: var(--eco-text-muted);
}

.calc-result-foot strong {
  font-size: 13px;
  color: var(--eco-text-primary);
}

.text-forest {
  color: var(--eco-forest-700);
}

.text-muted {
  color: var(--eco-text-muted);
}

@media (max-width: 1180px) {
  .rules-grid-3 {
    grid-template-columns: 1fr;
  }

  .calc-split {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .calc-metric-tabs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
