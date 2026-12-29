<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  Refresh,
  WarningFilled,
  DocumentChecked,
  CircleCheckFilled,
  MagicStick,
  Search,
  Edit,
  Finished,
  Location,
  Picture,
  Sunny,
  Tickets,
} from '@element-plus/icons-vue';
import { adminApi, adminManagement, errorMessage, queryString } from '../api/service';
import { qualityTypeNames, type QualityResponse, type QualityState } from '../types/dataQuality';
import type { Rules, VillageDetail } from '../types/admin';
import { reviewStatusNames } from '../types/provenanceReview';
import { useSessionStore } from '../stores/session';
import {
  formatDateTimeShort,
  getScoreLevel,
  normalizeRawMetricScore,
  QUALITY_STATE_META,
  translateFieldName,
  translateQualityDescription,
} from '../utils/formatters';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';
import SourceReviewPanel from '../components/SourceReviewPanel.vue';
import VillageCoverThumb from '../components/VillageCoverThumb.vue';

const router = useRouter();
const session = useSessionStore();

const data = ref<QualityResponse | null>(null);
const rules = ref<Rules | null>(null);
const loading = ref(true);
const error = ref('');

const kind = ref<'real' | 'demo'>('real');
const checkStatus = ref<'all' | QualityState>('all');
const problemType = ref('all');
const keyword = ref('');
const activeNames = ref<number[]>([]);
const reviewingVillageId = ref<number | null>(null);

// Quick-Fix Drawer state
const fixDrawerVisible = ref(false);
const fixLoading = ref(false);
const fixSaving = ref(false);
const fixVillage = ref<VillageDetail | null>(null);
const fixIssueTypes = ref<Set<string>>(new Set());

const fixForm = reactive({
  longitude: null as number | null,
  latitude: null as number | null,
  cover: '',
  ecoSource: '数据质检一键补录',
  ecoValues: {
    pm25: undefined,
    sewageTreatmentRate: undefined,
    soilOrganicMatter: undefined,
    forestCoverageRate: undefined,
    harmlessWasteTreatmentRate: undefined,
    agriculturalFilmRecoveryRate: undefined,
  } as Record<string, number | undefined>,
  sourceTitle: '',
  sourcePublisher: '',
  sourceUrl: '',
  verifiedOn: new Date().toISOString().slice(0, 10),
  verificationNote: '',
});

const currentSummary = computed(() => {
  if (!data.value) {
    return {
      villages: 0,
      issues: 0,
      byStatus: {
        missing: 0,
        'pending-review': 0,
        incomplete: 0,
        verified: 0,
        'not-applicable': 0,
      },
    };
  }
  return data.value.summary[kind.value];
});

const metricCards = computed(() => {
  const s = currentSummary.value;
  return [
    {
      key: 'all' as const,
      label: '待核实与异常总项',
      value: s.issues,
      unit: '项',
      foot: `覆盖 ${s.villages} 个${kind.value === 'real' ? '真实乡村' : '演示样本'}`,
      icon: WarningFilled,
      iconClass: 'kpi-card__icon--amber',
    },
    {
      key: 'missing' as const,
      label: '关键字段缺失',
      value: s.byStatus.missing,
      unit: '项',
      foot: '坐标、封面或来源凭证未填',
      icon: Location,
      iconClass: 'kpi-card__icon--rose',
    },
    {
      key: 'pending-review' as const,
      label: '来源待审核',
      value: s.byStatus['pending-review'],
      unit: '项',
      foot: '已登记材料，待管理员核验',
      icon: DocumentChecked,
      iconClass: 'kpi-card__icon--slate',
    },
    {
      key: 'incomplete' as const,
      label: '生态数据不完整',
      value: s.byStatus.incomplete,
      unit: '项',
      foot: '六项指标缺项或未核算评分',
      icon: Sunny,
      iconClass: 'kpi-card__icon--teal',
    },
  ];
});

const visibleItems = computed(() => {
  const items = data.value?.items ?? [];
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return items;
  return items.filter(
    (v) => v.name.toLowerCase().includes(kw) || v.address.toLowerCase().includes(kw),
  );
});

const fixEcoPreview = computed(() => {
  if (!rules.value) return null;
  let total = 0;
  for (const [k, rule] of Object.entries(rules.value.raw.metrics)) {
    const val = fixForm.ecoValues[k as keyof typeof fixForm.ecoValues];
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    const score = normalizeRawMetricScore(val, rule);
    if (score === null) return null;
    total += score * (rules.value.weights[rule.dimension] ?? 0);
  }
  return Math.round(total * 100) / 100;
});

function villageCompleteness(item: QualityResponse['items'][number]): number {
  const applicable = item.checks.filter((c) => c.state !== 'not-applicable');
  if (!applicable.length) return 100;
  const ok = applicable.filter((c) => c.state === 'verified').length;
  return Math.round((ok / applicable.length) * 100);
}

function villageIssueCount(item: QualityResponse['items'][number]): number {
  return item.checks.filter((c) => c.state !== 'verified' && c.state !== 'not-applicable').length;
}

function selectMetricCard(key: 'all' | QualityState) {
  checkStatus.value = checkStatus.value === key ? 'all' : key;
  void load(1);
}

let requestId = 0;
async function load(page = 1) {
  const current = ++requestId;
  loading.value = true;
  error.value = '';
  try {
    const query = queryString({
      kind: kind.value,
      problemType: problemType.value,
      checkStatus: checkStatus.value,
      page,
      pageSize: 10,
    });
    const [result, loadedRules] = await Promise.all([
      adminManagement<QualityResponse>(`/data-quality?${query}`),
      rules.value ? Promise.resolve(rules.value) : adminApi<Rules>('/environment/rules').catch(() => null),
    ]);
    if (current === requestId) {
      data.value = result;
      if (loadedRules) rules.value = loadedRules;
    }
  } catch (e) {
    if (current === requestId) error.value = errorMessage(e);
  } finally {
    if (current === requestId) loading.value = false;
  }
}

async function openQuickFix(item: QualityResponse['items'][number]) {
  fixDrawerVisible.value = true;
  fixLoading.value = true;
  fixVillage.value = null;
  fixIssueTypes.value = new Set(
    item.checks
      .filter((c) => c.state !== 'verified' && c.state !== 'not-applicable')
      .map((c) => c.type),
  );
  try {
    const detail = await adminManagement<VillageDetail>(`/villages/${item.id}?page=1&pageSize=5`);
    fixVillage.value = detail;
    fixForm.longitude = detail.longitude;
    fixForm.latitude = detail.latitude;
    fixForm.cover = detail.cover || '';
    fixForm.ecoSource = '数据质检一键补录';
    fixForm.ecoValues = {
      pm25: undefined,
      sewageTreatmentRate: undefined,
      soilOrganicMatter: undefined,
      forestCoverageRate: undefined,
      harmlessWasteTreatmentRate: undefined,
      agriculturalFilmRecoveryRate: undefined,
    };
    const firstSrc = detail.provenance?.sources?.[0];
    fixForm.sourceTitle = firstSrc?.title ?? '';
    fixForm.sourcePublisher = firstSrc?.publisher ?? '';
    fixForm.sourceUrl = firstSrc?.url ?? '';
    fixForm.verifiedOn = detail.provenance?.verifiedOn || new Date().toISOString().slice(0, 10);
    fixForm.verificationNote = detail.provenance?.verificationNote || '';
  } catch (e) {
    ElMessage.error(errorMessage(e));
    fixDrawerVisible.value = false;
  } finally {
    fixLoading.value = false;
  }
}

async function submitQuickFix() {
  if (!fixVillage.value) return;
  const v = fixVillage.value;

  const coordChanged =
    fixForm.longitude !== v.longitude || fixForm.latitude !== v.latitude;
  if (coordChanged && (fixForm.longitude === null) !== (fixForm.latitude === null)) {
    ElMessage.warning('请同时填写经度与纬度，或同时留空');
    return;
  }

  fixSaving.value = true;
  const completedSteps: string[] = [];

  try {
    // 1. Update basic fields (coordinates / cover) if changed
    if (coordChanged || fixForm.cover.trim() !== (v.cover || '').trim()) {
      await adminManagement(`/villages/${v.id}`, 'PUT', {
        name: v.name,
        subtitle: v.subtitle,
        address: v.address,
        introduction: v.introduction,
        cover: fixForm.cover.trim(),
        gallery: Array.isArray(v.gallery) ? v.gallery : [],
        longitude: fixForm.longitude,
        latitude: fixForm.latitude,
        averageCost: v.averageCost,
        season: v.season,
        openingHours: v.openingHours,
        tagIds: Array.isArray(v.tagIds) ? v.tagIds : [],
        status: v.status,
      });
      completedSteps.push('基础坐标/封面');
    }

    // 2. Submit eco 6 metrics if any metric entered
    const anyEcoEntered = Object.values(fixForm.ecoValues).some(
      (val) => typeof val === 'number' && Number.isFinite(val),
    );
    if (anyEcoEntered && rules.value) {
      const metricsPayload = Object.fromEntries(
        Object.entries(rules.value.raw.metrics).map(([k, rule]) => {
          const val = fixForm.ecoValues[k as keyof typeof fixForm.ecoValues];
          return [
            k,
            {
              value: typeof val === 'number' && Number.isFinite(val) ? val : null,
              unit: rule.unit,
            },
          ];
        }),
      );
      await adminApi(`/admin/villages/${v.id}/environment`, 'POST', {
        mode: 'raw',
        recordDate: new Date().toISOString().slice(0, 10),
        sourceType: 'manual',
        source: fixForm.ecoSource.trim() || '数据质检一键补录',
        metrics: metricsPayload,
      });
      completedSteps.push('生态六项评分');
    }

    // 3. Submit provenance if source title & publisher provided
    if (
      fixForm.sourceTitle.trim() &&
      fixForm.sourcePublisher.trim() &&
      v.provenanceEnabled !== false &&
      v.provenanceVersion
    ) {
      const baseProv = v.provenance;
      await adminManagement(`/villages/${v.id}/provenance`, 'PUT', {
        version: v.provenanceVersion,
        provenance: {
          kind: v.sourceType === 'demo' ? 'demo' : 'real',
          sources: [
            {
              title: fixForm.sourceTitle.trim(),
              publisher: fixForm.sourcePublisher.trim(),
              url: fixForm.sourceUrl.trim(),
              materialRef: '',
              collectedOn: new Date().toISOString().slice(0, 10),
            },
          ],
          verifiedOn: fixForm.verifiedOn || null,
          verificationNote: fixForm.verificationNote.trim() || '质检一键核验补录',
          coordinateSystem: baseProv?.coordinateSystem || 'gcj02',
          coordinateNote: baseProv?.coordinateNote || '质检核对坐标',
          imageType: baseProv?.imageType || 'licensed',
          imageCredit: baseProv?.imageCredit || '',
          imageLicense: baseProv?.imageLicense || '',
          priceNote: baseProv?.priceNote || '',
        },
      });
      completedSteps.push('资料来源凭证');
    }

    if (!completedSteps.length) {
      ElMessage.info('请先填写需要补齐的坐标、封面、生态指标或来源材料');
      return;
    }

    ElMessage.success(`已完成「${v.name}」一键修复：${completedSteps.join('、')}`);
    fixDrawerVisible.value = false;
    await load(data.value?.page ?? 1);
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    fixSaving.value = false;
  }
}

onMounted(() => load(1));
</script>

<template>
  <div class="page-shell">
    <div class="page-header">
      <div>
        <h1 class="page-header__title">数据质量管理</h1>
        <p class="page-header__sub">按质检维度巡查乡村档案缺项，支持右侧抽屉一键补齐与来源审核</p>
      </div>
      <div class="page-header__actions">
        <el-radio-group v-model="kind" @change="load(1)">
          <el-radio-button value="real">真实乡村</el-radio-button>
          <el-radio-button value="demo">演示样本</el-radio-button>
        </el-radio-group>
        <el-button type="primary" :icon="Refresh" :loading="loading" @click="load(data?.page ?? 1)">
          重新巡检
        </el-button>
      </div>
    </div>

    <!-- 4 Clickable Quality Metric Cards -->
    <section class="kpi-grid">
      <div
        v-for="card in metricCards"
        :key="card.key"
        class="kpi-card kpi-card--clickable"
        :class="{ 'kpi-card--active': checkStatus === card.key }"
        @click="selectMetricCard(card.key)"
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
        </div>
        <div class="kpi-card__foot">
          <span>{{ card.foot }}</span>
        </div>
      </div>
    </section>

    <section class="saas-card saas-card--padded">
      <div class="filter-bar quality-toolbar">
        <div class="filter-bar__left">
          <el-input
            v-model="keyword"
            placeholder="按乡村名称或地址快速检索"
            :prefix-icon="Search"
            clearable
            style="width: 240px"
          />
          <el-select v-model="problemType" style="width: 165px" @change="load(1)">
            <el-option label="全部检查维度" value="all" />
            <el-option
              v-for="(label, key) in qualityTypeNames"
              :key="key"
              :label="label"
              :value="key"
            />
          </el-select>
          <el-select v-model="checkStatus" style="width: 165px" @change="load(1)">
            <el-option label="全部质检状态" value="all" />
            <el-option label="关键字段缺失" value="missing" />
            <el-option label="来源待审核" value="pending-review" />
            <el-option label="生态/数据不完整" value="incomplete" />
            <el-option label="已核实达标" value="verified" />
          </el-select>
        </div>

        <div class="filter-bar__right">
          <span v-if="data" class="quality-stamp tabular-nums">
            最近巡检 {{ formatDateTimeShort(data.generatedAt) }}
          </span>
        </div>
      </div>

      <PageStatus
        :loading="loading"
        :error="error"
        :empty="!!data && !visibleItems.length"
        empty-text="当前筛选条件下未发现质检项"
        @retry="load(data?.page ?? 1)"
      />

      <!-- Collapsible Village Quality Checklist -->
      <template v-if="data && !loading && !error && visibleItems.length">
        <el-collapse v-model="activeNames" class="quality-collapse">
          <el-collapse-item v-for="village in visibleItems" :key="village.id" :name="village.id">
            <template #title>
              <div class="q-row">
                <div class="q-row__identity">
                  <strong>{{ village.name }}</strong>
                  <span class="q-row__addr">{{ village.address }}</span>
                </div>

                <div class="q-row__progress">
                  <span class="tabular-nums">{{ villageCompleteness(village) }}%</span>
                  <el-progress
                    :percentage="villageCompleteness(village)"
                    :stroke-width="6"
                    :show-text="false"
                    :color="
                      villageCompleteness(village) === 100
                        ? '#2d6a4f'
                        : villageCompleteness(village) >= 60
                          ? '#c58a1c'
                          : '#c44d42'
                    "
                    style="width: 90px"
                  />
                </div>

                <div class="q-row__tags">
                  <el-tag
                    v-if="villageIssueCount(village) === 0"
                    type="success"
                    effect="light"
                    round
                    size="small"
                  >
                    <el-icon><CircleCheckFilled /></el-icon> 全部达标
                  </el-tag>
                  <template v-else>
                    <el-tag
                      v-for="check in village.checks.filter(
                        (c) => c.state !== 'verified' && c.state !== 'not-applicable',
                      )"
                      :key="check.key"
                      :type="QUALITY_STATE_META[check.state].tagType"
                      effect="light"
                      size="small"
                    >
                      {{ qualityTypeNames[check.type] }} · {{ QUALITY_STATE_META[check.state].label }}
                    </el-tag>
                  </template>
                </div>

                <div class="q-row__actions" @click.stop>
                  <el-button
                    v-if="villageIssueCount(village) > 0"
                    type="primary"
                    size="small"
                    :icon="MagicStick"
                    @click="openQuickFix(village)"
                  >
                    一键修复
                  </el-button>
                  <el-button
                    v-if="village.kind === 'real'"
                    size="small"
                    plain
                    :icon="Finished"
                    @click="reviewingVillageId = village.id"
                  >
                    {{ session.isSystem ? '来源审核' : '来源详情' }}
                  </el-button>
                  <el-button
                    size="small"
                    text
                    type="primary"
                    :icon="Edit"
                    @click="router.push(`/villages/${village.id}`)"
                  >
                    编辑档案
                  </el-button>
                </div>
              </div>
            </template>

            <!-- Expanded Detail List (Business-friendly language, zero DB column names) -->
            <div class="q-detail-list">
              <div v-for="check in village.checks" :key="check.key" class="q-detail-item">
                <div class="q-detail-item__left">
                  <el-tag
                    :type="QUALITY_STATE_META[check.state].tagType"
                    effect="light"
                    size="small"
                  >
                    {{ QUALITY_STATE_META[check.state].label }}
                  </el-tag>
                  <strong>{{ qualityTypeNames[check.type] }}</strong>
                  <el-tag
                    v-if="check.reviewStatus"
                    size="small"
                    effect="plain"
                    type="info"
                  >
                    审核状态：{{ reviewStatusNames[check.reviewStatus] }}
                  </el-tag>
                </div>
                <p class="q-detail-item__desc">{{ translateQualityDescription(check) }}</p>
                <div v-if="check.fields.length" class="q-detail-item__fields">
                  <span>涉及栏目：</span>
                  <el-tag
                    v-for="field in Array.from(new Set(check.fields.map(translateFieldName)))"
                    :key="field"
                    size="small"
                    effect="plain"
                    type="info"
                  >
                    {{ field }}
                  </el-tag>
                </div>
              </div>
            </div>
          </el-collapse-item>
        </el-collapse>

        <PagePager
          :page="data.page"
          :total="data.total"
          :page-size="data.pageSize"
          :busy="loading"
          @change="load"
        />
      </template>
    </section>

    <!-- One-click Quick-Fix Drawer -->
    <el-drawer
      v-model="fixDrawerVisible"
      :title="`一键修复 · ${fixVillage?.name || '加载中…'}`"
      size="540px"
      destroy-on-close
    >
      <div v-loading="fixLoading" class="fix-drawer-body">
        <template v-if="fixVillage">
          <el-alert
            title="补齐下方缺失项并保存后，将实时更新乡村完整度并自动写入管理操作审计。"
            type="success"
            show-icon
            :closable="false"
          />

          <!-- Coordinates Block -->
          <div
            class="fix-section"
            :class="{ 'fix-section--highlight': fixIssueTypes.has('coordinates') }"
          >
            <div class="fix-section__head">
              <span><el-icon><Location /></el-icon> 地理坐标补齐</span>
              <el-tag
                size="small"
                :type="fixIssueTypes.has('coordinates') ? 'danger' : 'success'"
                effect="light"
              >
                {{ fixIssueTypes.has('coordinates') ? '待补齐' : '已完整' }}
              </el-tag>
            </div>
            <div class="fix-grid-2">
              <el-form-item label="东经坐标">
                <el-input-number
                  v-model="fixForm.longitude"
                  :min="-180"
                  :max="180"
                  :precision="6"
                  :controls="false"
                  placeholder="例如：119.6824"
                  style="width: 100%"
                />
              </el-form-item>
              <el-form-item label="北纬坐标">
                <el-input-number
                  v-model="fixForm.latitude"
                  :min="-90"
                  :max="90"
                  :precision="6"
                  :controls="false"
                  placeholder="例如：30.5318"
                  style="width: 100%"
                />
              </el-form-item>
            </div>
          </div>

          <!-- Cover Image Block -->
          <div
            class="fix-section"
            :class="{ 'fix-section--highlight': fixIssueTypes.has('images') }"
          >
            <div class="fix-section__head">
              <span><el-icon><Picture /></el-icon> 封面主图补齐</span>
              <el-tag
                size="small"
                :type="fixIssueTypes.has('images') ? 'danger' : 'success'"
                effect="light"
              >
                {{ fixIssueTypes.has('images') ? '待补齐' : '已配置' }}
              </el-tag>
            </div>
            <el-input
              v-model="fixForm.cover"
              placeholder="粘贴乡村实景封面链接"
              clearable
              class="mb-10"
            />
            <VillageCoverThumb :src="fixForm.cover" :alt="fixVillage.name" height="128px" radius="8px" />
          </div>

          <!-- Eco 6 Metrics Block -->
          <div
            v-if="rules"
            class="fix-section"
            :class="{
              'fix-section--highlight':
                fixIssueTypes.has('environment-data') || fixIssueTypes.has('environment-score'),
            }"
          >
            <div class="fix-section__head">
              <span><el-icon><Sunny /></el-icon> 生态六项指标补录</span>
              <el-tag
                v-if="fixEcoPreview !== null"
                size="small"
                :type="getScoreLevel(fixEcoPreview).tagType"
                effect="dark"
                class="tabular-nums"
              >
                预计得分 {{ fixEcoPreview.toFixed(1) }}（{{ getScoreLevel(fixEcoPreview).label }}）
              </el-tag>
              <el-tag
                v-else
                size="small"
                :type="
                  fixIssueTypes.has('environment-data') || fixIssueTypes.has('environment-score')
                    ? 'warning'
                    : 'success'
                "
                effect="light"
              >
                {{
                  fixIssueTypes.has('environment-data') || fixIssueTypes.has('environment-score')
                    ? '待补录'
                    : '已评分'
                }}
              </el-tag>
            </div>
            <el-input
              v-model="fixForm.ecoSource"
              placeholder="采集方式或来源说明"
              class="mb-10"
            />
            <div class="fix-grid-2">
              <div v-for="(rule, key) in rules.raw.metrics" :key="key" class="fix-metric-item">
                <label>{{ rule.label }} ({{ rule.unit }})</label>
                <el-input-number
                  v-model="fixForm.ecoValues[String(key)]"
                  :min="rule.minimum"
                  :max="rule.maximum"
                  :precision="key === 'soilOrganicMatter' ? 2 : 1"
                  :controls="false"
                  :placeholder="`范围 ${rule.minimum}–${rule.maximum}`"
                  style="width: 100%"
                />
              </div>
            </div>
          </div>

          <!-- Provenance Block -->
          <div
            v-if="fixVillage.sourceType !== 'demo'"
            class="fix-section"
            :class="{ 'fix-section--highlight': fixIssueTypes.has('provenance') }"
          >
            <div class="fix-section__head">
              <span><el-icon><Tickets /></el-icon> 资料来源凭证</span>
              <el-tag
                size="small"
                :type="fixIssueTypes.has('provenance') ? 'warning' : 'success'"
                effect="light"
              >
                {{ fixIssueTypes.has('provenance') ? '待补充/核验' : '已登记' }}
              </el-tag>
            </div>
            <div class="fix-grid-2">
              <el-input v-model="fixForm.sourceTitle" placeholder="来源材料名称（如：县文旅名录）" />
              <el-input v-model="fixForm.sourcePublisher" placeholder="发布或提供机构" />
              <el-input v-model="fixForm.sourceUrl" placeholder="参考公开链接（选填）" />
              <el-date-picker
                v-model="fixForm.verifiedOn"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="核实日期"
                style="width: 100%"
              />
            </div>
          </div>
        </template>
      </div>

      <template #footer>
        <el-button @click="fixDrawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="fixSaving" @click="submitQuickFix">
          保存修复并刷新质检
        </el-button>
      </template>
    </el-drawer>

    <!-- Source Review Drawer -->
    <SourceReviewPanel
      v-if="reviewingVillageId !== null"
      :key="reviewingVillageId"
      :village-id="reviewingVillageId"
      @close="reviewingVillageId = null"
      @saved="load(data?.page ?? 1)"
    />
  </div>
</template>

<style scoped>
.quality-toolbar {
  margin-bottom: 18px;
}

.quality-stamp {
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.quality-collapse {
  border-top: 1px solid var(--eco-border);
  border-bottom: 1px solid var(--eco-border);
}

.quality-collapse :deep(.el-collapse-item__header) {
  height: auto;
  min-height: 62px;
  line-height: 1.4;
  padding: 10px 8px;
}

.q-row {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  padding-right: 12px;
  flex-wrap: wrap;
}

.q-row__identity {
  display: flex;
  flex-direction: column;
  min-width: 180px;
  flex: 1;
}

.q-row__identity strong {
  font-size: 14.5px;
  color: var(--eco-text-primary);
}

.q-row__addr {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.q-row__progress {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--eco-text-secondary);
}

.q-row__tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  flex: 1.5;
}

.q-row__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.q-detail-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 16px;
  background: #f9fbfa;
  border-radius: 10px;
}

.q-detail-item {
  padding: 12px 14px;
  background: #ffffff;
  border: 1px solid var(--eco-border);
  border-radius: 8px;
}

.q-detail-item__left {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.q-detail-item__desc {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--eco-text-secondary);
}

.q-detail-item__fields {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
  color: var(--eco-text-muted);
}

.fix-drawer-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.fix-section {
  padding: 16px;
  background: #ffffff;
  border: 1px solid var(--eco-border);
  border-radius: 10px;
}

.fix-section--highlight {
  border-color: #d7b273;
  background: #fffdf8;
}

.fix-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 14px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.fix-section__head > span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.fix-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
}

.fix-metric-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.fix-metric-item label {
  font-size: 12px;
  color: var(--eco-text-secondary);
}

.mb-10 {
  margin-bottom: 10px;
}
</style>
