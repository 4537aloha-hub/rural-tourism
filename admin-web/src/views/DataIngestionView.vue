<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { UploadFilled, Download, Refresh, Location, Search } from '@element-plus/icons-vue';
import { adminManagement, errorMessage, queryString } from '../api/service';
import type {
  CustomIngestionItem,
  GeocodeEnrichResult,
  IngestionPlanResult,
  IngestionPresetsResponse,
  VillageCorrectionRow,
} from '../types/ingestion';
import type { Village } from '../types/admin';

const activeTab = ref<'preset' | 'upload' | 'geo' | 'corrections'>('preset');
const loading = ref(false);
const running = ref(false);
const presetData = ref<IngestionPresetsResponse | null>(null);
const selectedProvinces = ref<string[]>([]);
const presetPlan = ref<IngestionPlanResult | null>(null);

const customItems = ref<CustomIngestionItem[]>([]);
const customFileName = ref('');
const customPlan = ref<IngestionPlanResult | null>(null);

const villages = ref<Village[]>([]);
const villagesLoading = ref(false);
const enrichingId = ref<number | null>(null);
const geoResult = ref<GeocodeEnrichResult | null>(null);
const geoDialogVisible = ref(false);

const corrections = ref<VillageCorrectionRow[]>([]);
const correctionsLoading = ref(false);
const correctionStatusFilter = ref<'all' | 'pending' | 'resolved' | 'dismissed'>('pending');
const correctionWarning = ref('');

const activePreset = computed(() => presetData.value?.presets[0] ?? null);
const filteredPresetItems = computed(() => {
  const items = activePreset.value?.items ?? [];
  if (!selectedProvinces.value.length) return items;
  return items.filter((item) => selectedProvinces.value.includes(item.province));
});

const villagesMissingCoords = computed(() =>
  villages.value.filter((item) => item.longitude === null || item.latitude === null),
);

async function loadPresets() {
  loading.value = true;
  try {
    presetData.value = await adminManagement<IngestionPresetsResponse>('/ingestion/presets');
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    loading.value = false;
  }
}

async function loadVillages() {
  villagesLoading.value = true;
  try {
    const data = await adminManagement<{ items: Village[] }>(
      `/villages?${queryString({ page: 1, pageSize: 100 })}`,
    );
    villages.value = data.items;
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    villagesLoading.value = false;
  }
}

async function previewPresetImport() {
  running.value = true;
  try {
    presetPlan.value = await adminManagement<IngestionPlanResult>('/ingestion/preview', 'POST', {
      preset: 'national-31',
      ...(selectedProvinces.value.length ? { provinces: selectedProvinces.value } : {}),
    });
    ElMessage.success(
      `预演完成：待新增 ${presetPlan.value.counts.added} 条，已存在跳过 ${presetPlan.value.counts.skipped} 条`,
    );
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    running.value = false;
  }
}

async function applyPresetImport() {
  running.value = true;
  try {
    const result = await adminManagement<IngestionPlanResult>('/ingestion/apply', 'POST', {
      preset: 'national-31',
      ...(selectedProvinces.value.length ? { provinces: selectedProvinces.value } : {}),
    });
    presetPlan.value = result;
    ElMessage.success(
      `入库成功：新增 ${result.counts.added} 个真实重点村（已跳过 ${result.counts.skipped} 条重复记录）`,
    );
    await loadVillages();
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    running.value = false;
  }
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const normalized = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && normalized[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((item) => item.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((item) => item.length > 0)) rows.push(row);
  return rows;
}

async function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  customFileName.value = file.name;
  customPlan.value = null;
  try {
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed?.items;
      if (!Array.isArray(list) || !list.length) {
        throw new Error('JSON 文件需为对象数组或包含 items 数组');
      }
      customItems.value = list;
    } else {
      const matrix = parseCsvRows(text);
      if (matrix.length < 2) throw new Error('CSV 至少需要表头和一条数据行');
      const headers = matrix[0]!;
      const items: CustomIngestionItem[] = [];
      for (const line of matrix.slice(1)) {
        const record: Record<string, string> = {};
        headers.forEach((key, idx) => {
          record[key] = line[idx] ?? '';
        });
        items.push({
          identityKey: record.identityKey ?? '',
          province: record.province || undefined,
          name: record.name ?? '',
          subtitle: record.subtitle ?? '',
          address: record.address ?? '',
          introduction: record.introduction ?? '',
          sourcePublisher: record.sourcePublisher || undefined,
          sourceTitle: record.sourceTitle || undefined,
          sourceUrl: record.sourceUrl || undefined,
          materialRef: record.materialRef || undefined,
          publishedOn: record.publishedOn || null,
        });
      }
      customItems.value = items;
    }
    ElMessage.success(`已解析 ${customItems.value.length} 条记录，请点击“查重预演”校验`);
  } catch (error) {
    customItems.value = [];
    ElMessage.error(errorMessage(error));
  } finally {
    input.value = '';
  }
}

function downloadSampleCsv() {
  const csv = presetData.value?.sampleCsv;
  if (!csv) return;
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'national-key-villages-sample.csv';
  anchor.click();
  URL.revokeObjectURL(url);
}

async function previewCustomImport() {
  if (!customItems.value.length) return;
  running.value = true;
  try {
    customPlan.value = await adminManagement<IngestionPlanResult>('/ingestion/preview', 'POST', {
      items: customItems.value,
    });
    ElMessage.success(
      `预演完成：待新增 ${customPlan.value.counts.added} 条，跳过 ${customPlan.value.counts.skipped} 条，冲突 ${customPlan.value.counts.failed} 条`,
    );
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    running.value = false;
  }
}

async function applyCustomImport() {
  if (!customItems.value.length) return;
  running.value = true;
  try {
    const result = await adminManagement<IngestionPlanResult>('/ingestion/apply', 'POST', {
      items: customItems.value,
    });
    customPlan.value = result;
    ElMessage.success(`批量入库完成：新增 ${result.counts.added} 条乡村档案`);
    await loadVillages();
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    running.value = false;
  }
}

async function runGeoEnrich(villageId: number, applyCoordinates: boolean) {
  enrichingId.value = villageId;
  try {
    const result = await adminManagement<GeocodeEnrichResult>(
      `/villages/${villageId}/enrich-geo`,
      'POST',
      {
        applyCoordinates,
        includeNearbyPois: true,
        radiusMeters: 5000,
      },
    );
    geoResult.value = result;
    geoDialogVisible.value = true;
    if (applyCoordinates) {
      ElMessage.success(`已为“${result.villageName}”写回 GCJ-02 坐标并更新数据溯源记录`);
      await loadVillages();
    } else {
      ElMessage.success(`已完成“${result.villageName}”地理编码与周边 POI 探测`);
    }
  } catch (error) {
    ElMessage.error(errorMessage(error));
  } finally {
    enrichingId.value = null;
  }
}

function actionLabel(action: 'insert' | 'skip' | 'fail') {
  if (action === 'insert') return '新增入库';
  if (action === 'skip') return '已存在跳过';
  return '冲突拦截';
}

function actionTagType(action: 'insert' | 'skip' | 'fail') {
  if (action === 'insert') return 'success';
  if (action === 'skip') return 'info';
  return 'danger';
}

function poiCategoryLabel(category: string) {
  if (category === 'scenic') return '景点';
  if (category === 'homestay') return '民宿/住宿';
  if (category === 'food') return '餐饮';
  return '交通节点';
}

const correctionFieldLabels: Record<string, string> = {
  address: '行政地址',
  coordinates: '经纬度坐标',
  averageCost: '人均消费',
  openingHours: '开放时间',
  season: '适游季节',
  introduction: '乡村简介',
  status: '营业/开放状态',
  other: '其他信息',
};

function correctionFieldLabel(fieldPath: string) {
  return correctionFieldLabels[fieldPath] ?? fieldPath;
}

async function loadCorrections() {
  correctionsLoading.value = true;
  correctionWarning.value = '';
  try {
    const data = await adminManagement<{ items: VillageCorrectionRow[] }>(
      `/corrections?${queryString({ status: correctionStatusFilter.value, page: 1, pageSize: 50 })}`,
    );
    corrections.value = data.items;
  } catch (error) {
    corrections.value = [];
    correctionWarning.value = errorMessage(error);
  } finally {
    correctionsLoading.value = false;
  }
}

async function handleCorrection(row: VillageCorrectionRow, status: 'resolved' | 'dismissed') {
  const actionText = status === 'resolved' ? '标记已核实修正' : '驳回该纠错';
  try {
    const { value } = await ElMessageBox.prompt(
      `请填写“${row.villageName} - ${correctionFieldLabel(row.fieldPath)}”的处理说明：`,
      actionText,
      {
        inputPlaceholder:
          status === 'resolved' ? '例如：已核实并更新该乡村最新开放时间' : '例如：核查与现状不符，维持原记录',
        inputValidator: (val) => (val && val.trim().length >= 2 ? true : '请至少输入 2 个字的处理说明'),
        confirmButtonText: '确认提交',
        cancelButtonText: '取消',
      },
    );
    await adminManagement(`/corrections/${row.id}`, 'PUT', {
      status,
      resolutionNote: value.trim(),
    });
    ElMessage.success(`${actionText}成功`);
    await loadCorrections();
  } catch (error) {
    if (error !== 'cancel') ElMessage.error(errorMessage(error));
  }
}

onMounted(() => {
  void loadPresets();
  void loadVillages();
  void loadCorrections();
});
</script>

<template>
  <div class="ingestion-page">
    <section class="hero-card">
      <div>
        <p class="hero-kicker">四层数据治理与采集工作台</p>
        <h2>各省真实乡村数据采集与补全</h2>
        <p class="hero-desc">
          解决乡村数据分散、冷启动难与真实性核验问题：先通过国家权威公开名录批量建立各省基础档案，再利用地图
          Web API 自动补全经纬度与周边 POI，再交由乡村管理员认领维护动态信息并接受游客纠错复核。
        </p>
      </div>
      <div class="hero-steps">
        <div class="step-pill"><strong>1. 官方名录冷启动</strong><span>31省重点村底库</span></div>
        <div class="step-pill"><strong>2. 地图 API 补全</strong><span>坐标与周边 POI</span></div>
        <div class="step-pill"><strong>3. 乡村管理员认领</strong><span>价格与活动排期</span></div>
        <div class="step-pill"><strong>4. 游客纠错闭环</strong><span>持续复核保鲜</span></div>
      </div>
    </section>

    <el-card shadow="never" class="main-card">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="全国31省官方名录冷启动" name="preset">
          <div v-loading="loading" class="pane-body">
            <el-alert
              v-if="activePreset"
              type="success"
              :closable="false"
              show-icon
              class="source-alert"
            >
              <template #title>
                权威出处：{{ activePreset.sourceTitle }}（{{ activePreset.publishedOn }}）
              </template>
              <div>
                {{ activePreset.materialRef }} · 导入记录默认设为禁用草稿（<code>status=disabled</code>），写入完整字段级溯源证据，绝不覆盖已有记录。
              </div>
            </el-alert>

            <div class="toolbar">
              <el-select
                v-model="selectedProvinces"
                multiple
                collapse-tags
                collapse-tags-tooltip
                clearable
                placeholder="按省份筛选（留空则覆盖全部31省）"
                style="width: 340px"
              >
                <el-option
                  v-for="province in activePreset?.provinces ?? []"
                  :key="province"
                  :label="province"
                  :value="province"
                />
              </el-select>

              <div class="toolbar-actions">
                <el-button :loading="running" :icon="Search" @click="previewPresetImport">
                  查重预演（Dry-Run）
                </el-button>
                <el-button
                  type="primary"
                  :loading="running"
                  :disabled="!presetPlan || presetPlan.counts.added === 0 || presetPlan.counts.failed > 0"
                  @click="applyPresetImport"
                >
                  确认幂等入库（{{ presetPlan?.counts.added ?? 0 }} 条）
                </el-button>
              </div>
            </div>

            <div v-if="presetPlan" class="plan-summary">
              <el-tag type="success">待新增：{{ presetPlan.counts.added }}</el-tag>
              <el-tag type="info">已存在跳过：{{ presetPlan.counts.skipped }}</el-tag>
              <el-tag :type="presetPlan.counts.failed > 0 ? 'danger' : 'info'">
                冲突拦截：{{ presetPlan.counts.failed }}
              </el-tag>
            </div>

            <el-table
              v-if="presetPlan"
              :data="presetPlan.items"
              border
              size="small"
              max-height="420"
            >
              <el-table-column prop="name" label="乡村名称" width="130" />
              <el-table-column prop="address" label="完整行政归属" min-width="260" />
              <el-table-column prop="identityKey" label="稳定标识（identityKey）" min-width="220" />
              <el-table-column label="预演动作" width="110">
                <template #default="{ row }">
                  <el-tag :type="actionTagType(row.action)" size="small">
                    {{ actionLabel(row.action) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="reason" label="判定说明" min-width="240" />
            </el-table>

            <el-table
              v-else
              :data="filteredPresetItems"
              border
              size="small"
              max-height="420"
            >
              <el-table-column prop="province" label="省级行政区" width="140" />
              <el-table-column prop="name" label="重点村名称" width="130" />
              <el-table-column prop="subtitle" label="文旅主题" min-width="180" />
              <el-table-column prop="address" label="完整行政归属" min-width="260" />
              <el-table-column prop="batch" label="名录批次" width="210" />
            </el-table>
          </div>
        </el-tab-pane>

        <el-tab-pane label="CSV / JSON 自定义批量导入" name="upload">
          <div class="pane-body">
            <div class="toolbar">
              <div class="toolbar-actions">
                <label class="file-upload-btn">
                  <el-icon><UploadFilled /></el-icon>
                  <span>选择 CSV 或 JSON 名录文件</span>
                  <input type="file" accept=".csv,.json" hidden @change="handleFileSelect" />
                </label>
                <el-button :icon="Download" @click="downloadSampleCsv">下载标准 CSV 模板</el-button>
              </div>
              <div class="toolbar-actions">
                <el-button
                  :loading="running"
                  :disabled="!customItems.length"
                  @click="previewCustomImport"
                >
                  查重预演
                </el-button>
                <el-button
                  type="primary"
                  :loading="running"
                  :disabled="!customPlan || customPlan.counts.added === 0 || customPlan.counts.failed > 0"
                  @click="applyCustomImport"
                >
                  确认入库（{{ customPlan?.counts.added ?? 0 }} 条）
                </el-button>
              </div>
            </div>

            <p v-if="customFileName" class="file-hint">
              当前文件：<strong>{{ customFileName }}</strong>（共解析 {{ customItems.length }} 条记录）
            </p>

            <el-table
              v-if="customPlan"
              :data="customPlan.items"
              border
              size="small"
              max-height="400"
            >
              <el-table-column prop="name" label="乡村名称" width="130" />
              <el-table-column prop="address" label="完整行政归属" min-width="260" />
              <el-table-column label="预演动作" width="110">
                <template #default="{ row }">
                  <el-tag :type="actionTagType(row.action)" size="small">
                    {{ actionLabel(row.action) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="reason" label="判定说明" min-width="240" />
            </el-table>

            <el-table
              v-else-if="customItems.length"
              :data="customItems"
              border
              size="small"
              max-height="400"
            >
              <el-table-column prop="identityKey" label="identityKey" min-width="200" />
              <el-table-column prop="name" label="乡村名称" width="120" />
              <el-table-column prop="address" label="完整行政归属" min-width="240" />
              <el-table-column prop="sourcePublisher" label="来源机构" min-width="180" />
            </el-table>

            <el-empty v-else description="请上传包含官方名录字段的 CSV 或 JSON 文件，或先下载标准模板查看格式" />
          </div>
        </el-tab-pane>

        <el-tab-pane label="地图 API 地理编码与周边 POI 补全" name="geo">
          <div class="pane-body">
            <el-alert
              :type="presetData?.tencentMapConfigured ? 'success' : 'warning'"
              :closable="false"
              show-icon
              class="source-alert"
            >
              <template #title>
                腾讯位置服务 WebService API 状态：{{
                  presetData?.tencentMapConfigured
                    ? '已配置（可直接在线补全）'
                    : '未配置 TENCENT_MAP_KEY'
                }}
              </template>
              <div>
                {{
                  presetData?.tencentMapConfigured
                    ? '点击“写回坐标”将通过腾讯位置服务自动解析 GCJ-02 经纬度、检索周边 5km 景点/民宿/农家乐/公交节点，并将坐标来源写入 data_provenance。'
                    : '请在 server/.env 中配置腾讯位置服务密钥 TENCENT_MAP_KEY 并重启后端，即可启用一键地理编码与周边 POI 采集。'
                }}
              </div>
            </el-alert>

            <div class="toolbar">
              <div class="plan-summary">
                <el-tag type="info">当前档案总数：{{ villages.length }}</el-tag>
                <el-tag :type="villagesMissingCoords.length ? 'warning' : 'success'">
                  待补全坐标：{{ villagesMissingCoords.length }}
                </el-tag>
              </div>
              <el-button :icon="Refresh" :loading="villagesLoading" @click="loadVillages">
                刷新列表
              </el-button>
            </div>

            <el-table v-loading="villagesLoading" :data="villages" border size="small" max-height="440">
              <el-table-column prop="name" label="乡村名称" width="130" />
              <el-table-column prop="address" label="行政归属" min-width="240" />
              <el-table-column label="当前坐标" width="190">
                <template #default="{ row }">
                  <span v-if="row.longitude !== null && row.latitude !== null">
                    {{ row.longitude }}, {{ row.latitude }}
                  </span>
                  <el-tag v-else type="warning" size="small">待补全</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="260" fixed="right">
                <template #default="{ row }">
                  <el-button
                    size="small"
                    :icon="Location"
                    :loading="enrichingId === row.id"
                    @click="runGeoEnrich(row.id, false)"
                  >
                    探测坐标与POI
                  </el-button>
                  <el-button
                    size="small"
                    type="primary"
                    :loading="enrichingId === row.id"
                    @click="runGeoEnrich(row.id, true)"
                  >
                    写回坐标
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <el-tab-pane label="游客纠错工单" name="corrections">
          <div class="pane-body">
            <el-alert
              v-if="correctionWarning"
              type="warning"
              :closable="false"
              show-icon
              :title="correctionWarning"
            />
            <div class="toolbar">
              <el-radio-group v-model="correctionStatusFilter" size="small" @change="loadCorrections">
                <el-radio-button value="pending">待复核</el-radio-button>
                <el-radio-button value="resolved">已修正</el-radio-button>
                <el-radio-button value="dismissed">已驳回</el-radio-button>
                <el-radio-button value="all">全部</el-radio-button>
              </el-radio-group>
              <el-button :icon="Refresh" :loading="correctionsLoading" @click="loadCorrections">
                刷新工单
              </el-button>
            </div>

            <el-table
              v-loading="correctionsLoading"
              :data="corrections"
              border
              size="small"
              max-height="440"
            >
              <el-table-column prop="villageName" label="乡村名称" width="120" />
              <el-table-column label="反馈字段" width="110">
                <template #default="{ row }">
                  <el-tag size="small" effect="plain">
                    {{ correctionFieldLabel(row.fieldPath) }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="description" label="游客反馈说明" min-width="220" />
              <el-table-column prop="suggestedValue" label="建议更正值" min-width="150" />
              <el-table-column prop="reporterNickname" label="反馈人" width="100" />
              <el-table-column label="状态" width="95">
                <template #default="{ row }">
                  <el-tag
                    size="small"
                    :type="
                      row.status === 'resolved'
                        ? 'success'
                        : row.status === 'dismissed'
                          ? 'info'
                          : 'warning'
                    "
                  >
                    {{
                      row.status === 'resolved'
                        ? '已修正'
                        : row.status === 'dismissed'
                          ? '已驳回'
                          : '待复核'
                    }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="处理" width="180" fixed="right">
                <template #default="{ row }">
                  <template v-if="row.status === 'pending'">
                    <el-button
                      size="small"
                      type="primary"
                      @click="handleCorrection(row, 'resolved')"
                    >
                      核实修正
                    </el-button>
                    <el-button size="small" @click="handleCorrection(row, 'dismissed')">
                      驳回
                    </el-button>
                  </template>
                  <span v-else class="file-hint">{{ row.resolutionNote || '已处理' }}</span>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>
      </el-tabs>
    </el-card>

    <el-dialog v-model="geoDialogVisible" title="地图 API 地理编码与周边 POI 探测结果" width="760px">
      <div v-if="geoResult" class="geo-detail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="乡村名称">{{ geoResult.villageName }}</el-descriptions-item>
          <el-descriptions-item label="写入状态">
            <el-tag :type="geoResult.applied ? 'success' : 'info'" size="small">
              {{ geoResult.applied ? '已写回数据库并记录溯源' : '仅预览未写回' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="GCJ-02 坐标">
            {{ geoResult.geocode.longitude }}, {{ geoResult.geocode.latitude }}
          </el-descriptions-item>
          <el-descriptions-item label="匹配精度">{{ geoResult.geocode.level }}</el-descriptions-item>
          <el-descriptions-item label="解析标准地址" :span="2">
            {{ geoResult.geocode.formattedAddress }}
          </el-descriptions-item>
        </el-descriptions>

        <div v-if="geoResult.nearbyPois" class="poi-section">
          <h4>周边 {{ geoResult.nearbyPois.radiusMeters }} 米配套统计</h4>
          <div class="plan-summary">
            <el-tag>景点：{{ geoResult.nearbyPois.counts.scenic }}</el-tag>
            <el-tag type="success">民宿/住宿：{{ geoResult.nearbyPois.counts.homestay }}</el-tag>
            <el-tag type="warning">餐饮：{{ geoResult.nearbyPois.counts.food }}</el-tag>
            <el-tag type="info">交通节点：{{ geoResult.nearbyPois.counts.transport }}</el-tag>
          </div>
          <p class="poi-note">{{ geoResult.nearbyPois.transportReferenceNote }}</p>
          <el-table :data="geoResult.nearbyPois.candidates" border size="small" max-height="240">
            <el-table-column label="类别" width="100">
              <template #default="{ row }">{{ poiCategoryLabel(row.category) }}</template>
            </el-table-column>
            <el-table-column prop="name" label="POI 名称" min-width="180" />
            <el-table-column prop="address" label="地址" min-width="200" />
            <el-table-column label="距离" width="90">
              <template #default="{ row }">
                {{ row.distanceMeters !== null ? `${row.distanceMeters}m` : '-' }}
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.ingestion-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.hero-card {
  background: linear-gradient(135deg, #1b4332 0%, #2d6a4f 100%);
  color: #f4f9f5;
  border-radius: 14px;
  padding: 22px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.hero-kicker {
  margin: 0 0 6px;
  font-size: 12px;
  letter-spacing: 0.08em;
  color: #b7e4c7;
}
.hero-card h2 {
  margin: 0 0 8px;
  font-size: 22px;
}
.hero-desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: #e4efe8;
  max-width: 920px;
}
.hero-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.step-pill {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(216, 243, 220, 0.25);
  border-radius: 10px;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.step-pill strong {
  font-size: 13.5px;
}
.step-pill span {
  font-size: 12px;
  color: #cbe7d6;
}
.main-card {
  border-radius: 14px;
}
.pane-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.source-alert {
  margin-bottom: 2px;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.plan-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.file-upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 6px;
  border: 1px dashed #2d6a4f;
  color: #1b4332;
  background: #edf6f0;
  font-size: 13px;
  cursor: pointer;
}
.file-upload-btn:hover {
  background: #dff0e5;
}
.file-hint {
  margin: 0;
  font-size: 13px;
  color: #4b5563;
}
.geo-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.poi-section h4 {
  margin: 0 0 10px;
  font-size: 14px;
  color: #1b4332;
}
.poi-note {
  margin: 8px 0 12px;
  font-size: 13px;
  color: #4b5563;
}
</style>
