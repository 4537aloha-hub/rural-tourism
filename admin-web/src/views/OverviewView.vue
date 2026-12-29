<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  Refresh,
  Location,
  MapLocation,
  Sunny,
  Star,
  Search,
  ArrowRight,
  WarningFilled,
  Checked,
  Operation,
} from '@element-plus/icons-vue';
import { adminManagement, errorMessage } from '../api/service';
import { useSessionStore } from '../stores/session';
import { displayScore, type Statistics } from '../types/admin';
import {
  BUSINESS_SOURCE_LABELS,
  formatDateTimeShort,
  getScoreLevel,
} from '../utils/formatters';
import PageStatus from '../components/PageStatus.vue';

const router = useRouter();
const session = useSessionStore();

const data = ref<Statistics | null>(null);
const loading = ref(true);
const error = ref('');

// Left chart switcher: 'compare' | 'distribution'
const chartMode = ref<'compare' | 'distribution'>('compare');

// Table controls
const keyword = ref('');
const sourceFilter = ref('all');
const ecoFilter = ref('all'); // 'all' | 'complete' | 'missing' | 'excellent' | 'good' | 'fair' | 'low'
const sortBy = ref<'eco_desc' | 'tourism_desc' | 'favorites_desc' | 'recommend_desc'>('eco_desc');
const currentPage = ref(1);
const pageSize = 8;

watch([keyword, sourceFilter, ecoFilter, sortBy], () => {
  currentPage.value = 1;
});

const pendingEcoCount = computed(() => {
  if (!data.value) return 0;
  return data.value.items.filter((item) => item.environment.totalScore === null).length;
});

const kpiCards = computed(() => {
  if (!data.value) return [];
  const s = data.value.summary;
  return [
    {
      key: 'villages',
      label: '管理乡村总数',
      value: s.villages,
      unit: '个',
      foot: `运行中 ${s.activeVillages} 个 · 停用 ${Math.max(0, s.villages - s.activeVillages)} 个`,
      icon: Location,
      iconClass: '',
      badge: null as null | { text: string; type: 'warning' | 'success' },
      clickable: false,
    },
    {
      key: 'resources',
      label: '在用旅游资源',
      value: s.resources,
      unit: '处',
      foot: '覆盖景点、精品民宿与乡村美食',
      icon: MapLocation,
      iconClass: 'kpi-card__icon--teal',
      badge: null,
      clickable: false,
    },
    {
      key: 'eco',
      label: '生态资料完整',
      value: s.completeEnvironment,
      unit: '个',
      foot: pendingEcoCount.value > 0 ? '点击卡片快速筛选待补录乡村' : '全部启用乡村已完成生态核算',
      icon: Sunny,
      iconClass: pendingEcoCount.value > 0 ? 'kpi-card__icon--amber' : '',
      badge:
        pendingEcoCount.value > 0
          ? { text: `${pendingEcoCount.value} 个待补录`, type: 'warning' as const }
          : { text: '已全部补齐', type: 'success' as const },
      clickable: true,
    },
    {
      key: 'favorites',
      label: '累计收藏记录',
      value: s.favorites,
      unit: '次',
      foot: `推荐结果累计出现 ${s.recommendations} 次`,
      icon: Star,
      iconClass: 'kpi-card__icon--slate',
      badge: null,
      clickable: false,
    },
  ];
});

const ecoDistribution = computed(() => {
  const items = data.value?.items ?? [];
  const buckets = [
    { key: 'excellent', label: '优秀（90–100）', color: '#1b4332', count: 0 },
    { key: 'good', label: '良好（80–89）', color: '#2d6a4f', count: 0 },
    { key: 'fair', label: '一般（70–79）', color: '#c58a1c', count: 0 },
    { key: 'low', label: '偏低（< 70）', color: '#c45b47', count: 0 },
    { key: 'missing', label: '待补录生态分', color: '#94a39a', count: 0 },
  ];
  for (const item of items) {
    const lv = getScoreLevel(item.environment.totalScore).key;
    const hit = buckets.find((b) => b.key === lv);
    if (hit) hit.count++;
  }
  const maxCount = Math.max(...buckets.map((b) => b.count), 1);
  const total = Math.max(items.length, 1);
  return buckets.map((b) => ({
    ...b,
    share: Math.round((b.count / total) * 100),
    barWidth: b.count === 0 ? 0 : Math.max(10, Math.round((b.count / maxCount) * 100)),
  }));
});

const dualCompareItems = computed(() => {
  const items = data.value?.items ?? [];
  return [...items]
    .sort((a, b) => (b.environment.totalScore ?? -1) - (a.environment.totalScore ?? -1))
    .slice(0, 6);
});

const completeness = computed(() => {
  const summary = data.value?.summary;
  if (!summary) return { ecoRate: 0, activeRate: 0, ecoDash: '0 220', activeDash: '0 220' };
  const activeBase = Math.max(summary.activeVillages, 1);
  const totalBase = Math.max(summary.villages, 1);
  const ecoRate = summary.activeVillages
    ? Math.min(100, Math.round((summary.completeEnvironment / activeBase) * 100))
    : 0;
  const activeRate = summary.villages
    ? Math.min(100, Math.round((summary.activeVillages / totalBase) * 100))
    : 0;
  const c = 2 * Math.PI * 36;
  return {
    ecoRate,
    activeRate,
    ecoDash: `${((ecoRate / 100) * c).toFixed(1)} ${c.toFixed(1)}`,
    activeDash: `${((activeRate / 100) * c).toFixed(1)} ${c.toFixed(1)}`,
  };
});

const filteredItems = computed(() => {
  const items = data.value?.items ?? [];
  const kw = keyword.value.trim().toLowerCase();
  const list = items.filter((item) => {
    if (kw && !item.name.toLowerCase().includes(kw)) return false;
    if (sourceFilter.value !== 'all' && item.sourceType !== sourceFilter.value) return false;
    if (ecoFilter.value === 'complete' && item.environment.totalScore === null) return false;
    if (ecoFilter.value === 'missing' && item.environment.totalScore !== null) return false;
    if (['excellent', 'good', 'fair', 'low'].includes(ecoFilter.value)) {
      if (getScoreLevel(item.environment.totalScore).key !== ecoFilter.value) return false;
    }
    return true;
  });

  return [...list].sort((a, b) => {
    if (sortBy.value === 'eco_desc') {
      return (b.environment.totalScore ?? -1) - (a.environment.totalScore ?? -1);
    }
    if (sortBy.value === 'tourism_desc') {
      const sa = a.resourceScorePending ? -1 : a.tourismScore;
      const sb = b.resourceScorePending ? -1 : b.tourismScore;
      return sb - sa;
    }
    if (sortBy.value === 'favorites_desc') return b.favorites - a.favorites;
    return b.recommendations - a.recommendations;
  });
});

const pagedItems = computed(() => {
  const start = (currentPage.value - 1) * pageSize;
  return filteredItems.value.slice(start, start + pageSize);
});

function toggleEcoKpiFilter() {
  ecoFilter.value = ecoFilter.value === 'missing' ? 'all' : 'missing';
}

function toggleBucketFilter(key: string) {
  ecoFilter.value = ecoFilter.value === key ? 'all' : key;
}

function openVillage(item: Statistics['items'][number]) {
  const needsEval = item.environment.totalScore === null || item.resourceScorePending;
  void router.push(needsEval ? `/villages/${item.id}?tab=evaluation` : `/villages/${item.id}`);
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await adminManagement<Statistics>('/statistics');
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
        <h1 class="page-header__title">概览与统计</h1>
        <p class="page-header__sub">
          {{
            session.isSystem
              ? '统筹掌握全域乡村的文旅资源配置、生态评分完整度与运营表现'
              : '实时查看获授权乡村的文旅资源与生态评价概况'
          }}
        </p>
      </div>
      <div class="page-header__actions">
        <span v-if="data" class="update-stamp tabular-nums">
          更新于 {{ formatDateTimeShort(data.generatedAt) }}
        </span>
        <el-button type="primary" :icon="Refresh" :loading="loading" @click="load">
          刷新数据
        </el-button>
      </div>
    </div>

    <PageStatus :loading="loading" :error="error" @retry="load" />

    <template v-if="data && !loading && !error">
      <!-- 4 Core KPI Cards -->
      <section class="kpi-grid">
        <div
          v-for="card in kpiCards"
          :key="card.key"
          class="kpi-card"
          :class="{
            'kpi-card--clickable': card.clickable,
            'kpi-card--active': card.key === 'eco' && ecoFilter === 'missing',
          }"
          @click="card.clickable && toggleEcoKpiFilter()"
        >
          <div class="kpi-card__top">
            <span class="kpi-card__label">{{ card.label }}</span>
            <span class="kpi-card__icon" :class="card.iconClass">
              <el-icon><component :is="card.icon" /></el-icon>
            </span>
          </div>

          <div class="kpi-card__value-row">
            <span class="kpi-card__value">{{ card.value }}</span>
            <span class="kpi-card__unit">{{ card.unit }}</span>
            <el-tag
              v-if="card.badge"
              :type="card.badge.type"
              size="small"
              effect="light"
              round
              class="kpi-card__badge"
            >
              {{ card.badge.text }}
            </el-tag>
          </div>

          <div class="kpi-card__foot">
            <span>{{ card.foot }}</span>
          </div>
        </div>
      </section>

      <!-- Dual Column Analytics -->
      <section class="analytics-grid">
        <!-- Left Chart Card -->
        <div class="saas-card saas-card--padded">
          <div class="saas-card__header">
            <div>
              <h2 class="saas-card__title">
                {{ chartMode === 'compare' ? '生态与旅游资源双维对比' : '生态评分等级分布' }}
              </h2>
              <p class="saas-card__desc">
                {{
                  chartMode === 'compare'
                    ? '直观对比重点乡村的生态环境分与旅游资源综合分'
                    : '点击任意评分等级可联动筛选下方乡村列表'
                }}
              </p>
            </div>
            <el-radio-group v-model="chartMode" size="small">
              <el-radio-button value="compare">双维对比</el-radio-button>
              <el-radio-button value="distribution">生态等级分布</el-radio-button>
            </el-radio-group>
          </div>

          <!-- Dual Dimension Comparison -->
          <div v-if="chartMode === 'compare'" class="compare-list">
            <div class="compare-legend">
              <span><i class="legend-dot legend-dot--eco" />生态环境评分</span>
              <span><i class="legend-dot legend-dot--tour" />旅游资源评分</span>
            </div>
            <div
              v-for="item in dualCompareItems"
              :key="item.id"
              class="compare-row"
              @click="openVillage(item)"
            >
              <div class="compare-row__name">
                <strong>{{ item.name }}</strong>
                <el-tag
                  size="small"
                  effect="plain"
                  :type="getScoreLevel(item.environment.totalScore).tagType"
                >
                  {{ getScoreLevel(item.environment.totalScore).label }}
                </el-tag>
              </div>
              <div class="compare-row__bars">
                <div class="compare-bar-line">
                  <div class="compare-track">
                    <span
                      class="compare-fill compare-fill--eco"
                      :style="{ width: `${item.environment.totalScore ?? 0}%` }"
                    />
                  </div>
                  <span class="compare-num tabular-nums">
                    {{ item.environment.totalScore != null ? item.environment.totalScore.toFixed(1) : '待补' }}
                  </span>
                </div>
                <div class="compare-bar-line">
                  <div class="compare-track">
                    <span
                      class="compare-fill compare-fill--tour"
                      :style="{ width: `${item.resourceScorePending ? 0 : item.tourismScore}%` }"
                    />
                  </div>
                  <span class="compare-num tabular-nums">
                    {{ item.resourceScorePending ? '待补' : item.tourismScore.toFixed(1) }}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <!-- Eco Score Level Distribution -->
          <div v-else class="dist-list">
            <button
              v-for="bucket in ecoDistribution"
              :key="bucket.key"
              type="button"
              class="dist-row"
              :class="{ 'dist-row--active': ecoFilter === bucket.key }"
              @click="toggleBucketFilter(bucket.key)"
            >
              <span class="dist-row__label">{{ bucket.label }}</span>
              <div class="dist-row__track">
                <span
                  class="dist-row__fill"
                  :style="{ width: `${bucket.barWidth}%`, backgroundColor: bucket.color }"
                />
              </div>
              <span class="dist-row__meta tabular-nums">
                <strong>{{ bucket.count }}</strong> 个
                <small>({{ bucket.share }}%)</small>
              </span>
            </button>
          </div>
        </div>

        <!-- Right Donut & Quick Shortcuts Card -->
        <div class="saas-card saas-card--padded right-summary-card">
          <div class="saas-card__header">
            <div>
              <h2 class="saas-card__title">资料完整率与运行摘要</h2>
              <p class="saas-card__desc">核心运营健康度与快捷待办入口</p>
            </div>
            <el-tag size="small" effect="plain" type="success">
              {{ data.scope === 'all' ? '全域视角' : '授权视角' }}
            </el-tag>
          </div>

          <div class="donut-pair">
            <div class="donut-box">
              <svg class="donut-svg" viewBox="0 0 92 92" aria-hidden="true">
                <circle cx="46" cy="46" r="36" fill="none" stroke="#e9f0ec" stroke-width="8" />
                <circle
                  cx="46"
                  cy="46"
                  r="36"
                  fill="none"
                  stroke="#1b4332"
                  stroke-width="8"
                  stroke-linecap="round"
                  :stroke-dasharray="completeness.ecoDash"
                  transform="rotate(-90 46 46)"
                />
                <text x="46" y="51" text-anchor="middle" class="donut-val tabular-nums">
                  {{ completeness.ecoRate }}%
                </text>
              </svg>
              <strong>生态资料完整率</strong>
              <span class="tabular-nums">
                {{ data.summary.completeEnvironment }} / {{ data.summary.activeVillages }} 个运行乡村
              </span>
            </div>

            <div class="donut-box">
              <svg class="donut-svg" viewBox="0 0 92 92" aria-hidden="true">
                <circle cx="46" cy="46" r="36" fill="none" stroke="#e9f0ec" stroke-width="8" />
                <circle
                  cx="46"
                  cy="46"
                  r="36"
                  fill="none"
                  stroke="#40916c"
                  stroke-width="8"
                  stroke-linecap="round"
                  :stroke-dasharray="completeness.activeDash"
                  transform="rotate(-90 46 46)"
                />
                <text x="46" y="51" text-anchor="middle" class="donut-val tabular-nums">
                  {{ completeness.activeRate }}%
                </text>
              </svg>
              <strong>乡村启用占比</strong>
              <span class="tabular-nums">
                {{ data.summary.activeVillages }} / {{ data.summary.villages }} 个已建档乡村
              </span>
            </div>
          </div>

          <div class="summary-strip tabular-nums">
            <div class="summary-strip__item">
              <span>累计推荐曝光</span>
              <strong>{{ data.summary.recommendations }} 次</strong>
            </div>
            <div v-if="data.summary.users !== null" class="summary-strip__item">
              <span>平台注册用户</span>
              <strong>{{ data.summary.users }} 人</strong>
            </div>
            <div class="summary-strip__item">
              <span>待补生态档案</span>
              <strong :class="{ 'text-warning': pendingEcoCount > 0 }">
                {{ pendingEcoCount }} 个
              </strong>
            </div>
          </div>

          <div class="quick-actions">
            <button type="button" class="quick-link" @click="router.push('/data-quality')">
              <el-icon class="quick-link__icon quick-link__icon--warn"><WarningFilled /></el-icon>
              <span>数据质量巡检与一键修复</span>
              <el-icon class="quick-link__arrow"><ArrowRight /></el-icon>
            </button>
            <button type="button" class="quick-link" @click="router.push('/villages')">
              <el-icon class="quick-link__icon"><Checked /></el-icon>
              <span>进入乡村档案与资源工作台</span>
              <el-icon class="quick-link__arrow"><ArrowRight /></el-icon>
            </button>
            <button type="button" class="quick-link" @click="router.push('/rules')">
              <el-icon class="quick-link__icon"><Operation /></el-icon>
              <span>评价权重与单指标试算工具</span>
              <el-icon class="quick-link__arrow"><ArrowRight /></el-icon>
            </button>
          </div>
        </div>
      </section>

      <!-- Bottom Village Score & Resource Distribution Table -->
      <section class="saas-card saas-card--padded">
        <div class="saas-card__header">
          <div>
            <h2 class="saas-card__title">乡村评价与资源分布</h2>
            <p class="saas-card__desc">按名称、来源及生态完整度快速定位需补录资料的乡村</p>
          </div>
          <el-tag
            v-if="ecoFilter !== 'all'"
            closable
            type="warning"
            effect="light"
            @close="ecoFilter = 'all'"
          >
            当前生态筛选：{{
              ecoFilter === 'missing'
                ? '待补录生态'
                : ecoFilter === 'complete'
                  ? '生态完整'
                  : ecoDistribution.find((b) => b.key === ecoFilter)?.label
            }}
          </el-tag>
        </div>

        <div class="filter-bar table-toolbar">
          <div class="filter-bar__left">
            <el-input
              v-model="keyword"
              placeholder="搜索乡村名称"
              :prefix-icon="Search"
              clearable
              style="width: 220px"
            />
            <el-select v-model="sourceFilter" style="width: 145px" placeholder="资料来源">
              <el-option label="全部来源" value="all" />
              <el-option label="人工核采" value="manual" />
              <el-option label="监测采集" value="monitor" />
              <el-option label="演示样本" value="demo" />
            </el-select>
            <el-select v-model="ecoFilter" style="width: 165px" placeholder="生态完整度">
              <el-option label="全部生态状态" value="all" />
              <el-option label="生态资料完整" value="complete" />
              <el-option label="待补录生态" value="missing" />
              <el-option label="优秀（90–100）" value="excellent" />
              <el-option label="良好（80–89）" value="good" />
              <el-option label="一般（70–79）" value="fair" />
              <el-option label="偏低（< 70）" value="low" />
            </el-select>
          </div>

          <div class="filter-bar__right">
            <el-select v-model="sortBy" style="width: 168px">
              <el-option label="按生态得分排序" value="eco_desc" />
              <el-option label="按旅游得分排序" value="tourism_desc" />
              <el-option label="按收藏次数排序" value="favorites_desc" />
              <el-option label="按推荐曝光排序" value="recommend_desc" />
            </el-select>
          </div>
        </div>

        <el-table :data="pagedItems" style="width: 100%" empty-text="没有匹配当前筛选条件的乡村">
          <el-table-column label="乡村名称" min-width="180">
            <template #default="{ row }">
              <div class="village-cell">
                <RouterLink :to="`/villages/${row.id}`" class="village-cell__name">
                  {{ row.name }}
                </RouterLink>
                <span class="village-cell__sub">
                  {{ BUSINESS_SOURCE_LABELS[row.sourceType] || '人工核采' }}
                  <template v-if="row.environment.recordDate">
                    · 更新于 {{ row.environment.recordDate }}
                  </template>
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="生态环境评分" min-width="175">
            <template #default="{ row }">
              <div class="score-inline">
                <div class="score-inline__top tabular-nums">
                  <strong>{{
                    row.environment.totalScore !== null
                      ? row.environment.totalScore.toFixed(2)
                      : '待补录'
                  }}</strong>
                  <el-tag
                    size="small"
                    effect="light"
                    :type="getScoreLevel(row.environment.totalScore).tagType"
                  >
                    {{ getScoreLevel(row.environment.totalScore).label }}
                  </el-tag>
                </div>
                <el-progress
                  :percentage="row.environment.totalScore ?? 0"
                  :stroke-width="6"
                  :show-text="false"
                  :color="getScoreLevel(row.environment.totalScore).color"
                />
              </div>
            </template>
          </el-table-column>

          <el-table-column label="旅游资源评分" width="135">
            <template #default="{ row }">
              <span class="tabular-nums score-bold">
                {{ row.resourceScorePending ? '待录入' : displayScore(row.tourismScore) }}
              </span>
            </template>
          </el-table-column>

          <el-table-column label="景点 / 民宿 / 美食" width="160">
            <template #default="{ row }">
              <span class="resource-triple tabular-nums">
                {{ row.counts['scenic-spots'] }} / {{ row.counts.homestays }} /
                {{ row.counts.foods }}
              </span>
            </template>
          </el-table-column>

          <el-table-column label="收藏" width="90" align="right">
            <template #default="{ row }">
              <span class="tabular-nums">{{ row.favorites }}</span>
            </template>
          </el-table-column>

          <el-table-column label="推荐曝光" width="105" align="right">
            <template #default="{ row }">
              <span class="tabular-nums">{{ row.recommendations }}</span>
            </template>
          </el-table-column>

          <el-table-column label="状态" width="96" align="center">
            <template #default="{ row }">
              <el-tag :type="row.status === 'active' ? 'success' : 'info'" effect="light" round>
                {{ row.status === 'active' ? '已启用' : '已停用' }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="128" align="right" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="row.environment.totalScore === null || row.resourceScorePending"
                type="warning"
                link
                @click="openVillage(row)"
              >
                补全资料
              </el-button>
              <el-button v-else type="primary" link @click="openVillage(row)">
                查看详情
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div v-if="filteredItems.length > pageSize" class="table-pager tabular-nums">
          <span>显示 {{ pagedItems.length }} / 共 {{ filteredItems.length }} 个乡村</span>
          <el-pagination
            v-model:current-page="currentPage"
            background
            layout="prev, pager, next"
            :page-size="pageSize"
            :total="filteredItems.length"
          />
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.update-stamp {
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.kpi-card__badge {
  margin-left: auto;
}

.analytics-grid {
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  gap: 18px;
}

.compare-legend {
  display: flex;
  gap: 18px;
  font-size: 12.5px;
  color: var(--eco-text-secondary);
  margin-bottom: 14px;
}

.legend-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  margin-right: 6px;
}

.legend-dot--eco {
  background: #1b4332;
}

.legend-dot--tour {
  background: #6da887;
}

.compare-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.compare-row {
  display: grid;
  grid-template-columns: 148px 1fr;
  align-items: center;
  gap: 14px;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.16s ease;
}

.compare-row:hover {
  background: var(--eco-forest-50);
}

.compare-row__name {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.compare-row__name strong {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--eco-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.compare-row__bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.compare-bar-line {
  display: grid;
  grid-template-columns: 1fr 44px;
  align-items: center;
  gap: 10px;
}

.compare-track {
  height: 8px;
  border-radius: 999px;
  background: #edf2ee;
  overflow: hidden;
}

.compare-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 0.3s ease;
}

.compare-fill--eco {
  background: linear-gradient(90deg, #1b4332 0%, #2d6a4f 100%);
}

.compare-fill--tour {
  background: linear-gradient(90deg, #6da887 0%, #95c9ab 100%);
}

.compare-num {
  text-align: right;
  font-size: 12px;
  font-weight: 600;
  color: var(--eco-text-secondary);
}

.dist-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dist-row {
  display: grid;
  grid-template-columns: 128px 1fr 86px;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: var(--eco-surface-subtle);
  cursor: pointer;
  text-align: left;
  transition:
    background 0.16s ease,
    border-color 0.16s ease;
}

.dist-row:hover {
  background: var(--eco-forest-50);
  border-color: #d2e4d9;
}

.dist-row--active {
  background: var(--eco-forest-100);
  border-color: var(--eco-forest-600);
}

.dist-row__label {
  font-size: 13px;
  color: var(--eco-text-primary);
  font-weight: 500;
}

.dist-row__track {
  height: 10px;
  border-radius: 999px;
  background: #e7eeea;
  overflow: hidden;
}

.dist-row__fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 0.28s ease;
}

.dist-row__meta {
  text-align: right;
  font-size: 13px;
  color: var(--eco-text-secondary);
}

.dist-row__meta small {
  color: var(--eco-text-muted);
}

.right-summary-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.donut-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  padding: 4px 0 14px;
}

.donut-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 12px 8px;
  border-radius: 10px;
  background: var(--eco-surface-subtle);
}

.donut-svg {
  width: 92px;
  height: 92px;
}

.donut-val {
  font-size: 17px;
  font-weight: 700;
  fill: #1b4332;
}

.donut-box strong {
  margin-top: 8px;
  font-size: 13.5px;
  color: var(--eco-text-primary);
}

.donut-box span {
  margin-top: 2px;
  font-size: 12px;
  color: var(--eco-text-muted);
}

.summary-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 10px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f4f8f5;
  margin-bottom: 14px;
}

.summary-strip__item span {
  display: block;
  font-size: 12px;
  color: var(--eco-text-muted);
}

.summary-strip__item strong {
  font-size: 15px;
  color: var(--eco-text-primary);
}

.text-warning {
  color: var(--eco-warning) !important;
}

.quick-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.quick-link {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--eco-border);
  background: #ffffff;
  color: var(--eco-text-primary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    background 0.16s ease;
}

.quick-link:hover {
  border-color: var(--eco-forest-500);
  background: var(--eco-forest-50);
}

.quick-link__icon {
  color: var(--eco-forest-600);
  font-size: 16px;
}

.quick-link__icon--warn {
  color: var(--eco-warning);
}

.quick-link__arrow {
  margin-left: auto;
  color: var(--eco-text-muted);
}

.table-toolbar {
  margin-bottom: 16px;
}

.village-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.village-cell__name {
  font-weight: 600;
  color: var(--eco-text-primary);
}

.village-cell__name:hover {
  color: var(--eco-forest-600);
}

.village-cell__sub {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.score-inline {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 165px;
}

.score-inline__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 13px;
}

.score-bold {
  font-weight: 600;
  color: var(--eco-text-primary);
}

.resource-triple {
  color: var(--eco-text-secondary);
  font-weight: 500;
}

.table-pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--eco-border);
  font-size: 13px;
  color: var(--eco-text-muted);
}

@media (max-width: 1120px) {
  .analytics-grid {
    grid-template-columns: 1fr;
  }
}
</style>
