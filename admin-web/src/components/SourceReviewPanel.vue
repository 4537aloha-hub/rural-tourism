<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  Check,
  Close,
  Edit,
  Link,
  QuestionFilled,
  Right,
  Document,
  OfficeBuilding,
  Calendar,
} from '@element-plus/icons-vue';
import { adminManagement, errorMessage } from '../api/service';
import { reviewStatusNames, type SourceReviews } from '../types/provenanceReview';
import {
  BUSINESS_SOURCE_LABELS,
  formatDateTimeShort,
  translateFieldName,
} from '../utils/formatters';
import PageStatus from './PageStatus.vue';

const props = defineProps<{ villageId: number }>();
const emit = defineEmits<{ saved: []; close: [] }>();
const router = useRouter();

const visible = ref(true);
const data = ref<SourceReviews | null>(null);
const selected = ref('');
const loading = ref(true);
const saving = ref(false);
const error = ref('');

// Sticky Footer review state
const decision = ref<'approved' | 'rejected'>('approved');
const comment = ref('');
const evidenceConfirmed = ref(false);

const kindLabels: Record<string, string> = {
  village: '乡村主体',
  'scenic-spots': '景点',
  homestays: '民宿',
  foods: '美食',
  activities: '乡野活动',
};

const target = computed(() =>
  data.value?.targets.find((entry) => `${entry.kind}:${entry.id}` === selected.value),
);

const pendingTargets = computed(
  () => data.value?.targets.filter((entry) => entry.status === 'pending') ?? [],
);

const nextPendingTarget = computed(() =>
  pendingTargets.value.find((entry) => `${entry.kind}:${entry.id}` !== selected.value) ?? null,
);

let attempt: { signature: string; id: string } | null = null;
watch(
  () => [selected.value, target.value?.version],
  () => {
    decision.value = 'approved';
    comment.value = '';
    evidenceConfirmed.value = false;
    attempt = null;
  },
);

interface SummaryRow {
  key: string;
  label: string;
  text?: string;
  missing?: boolean;
  tag?: { label: string; type: 'success' | 'info' | 'warning' | 'danger' };
}

function parseMaybeJsonArray(val: unknown): unknown[] | null {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

const summaryRows = computed<SummaryRow[]>(() => {
  const current = target.value;
  const content = current?.content;
  if (!current || !content || typeof content !== 'object' || Array.isArray(content)) return [];

  const raw = content as Record<string, unknown>;
  const rows: SummaryRow[] = [];
  const skip = new Set(['id', 'village_id', 'longitude', 'latitude', 'unit', 'end_date']);

  const labelFor = (key: string): string => {
    if (key === 'name') return current.kind === 'village' ? '乡村名称' : '资源名称';
    if (key === 'title') return '活动名称';
    if (key === 'subtitle') return '特色标签';
    if (key === 'address') return '详细地址';
    if (key === 'introduction' || key === 'description') return '详细介绍';
    if (key === 'average_cost' || key === 'averageCost') return '人均消费';
    if (key === 'price') return '参考价格';
    if (key === 'cover') return '封面主图';
    if (key === 'gallery') return '图文相册';
    if (key === 'season') return '适宜季节';
    if (key === 'opening_hours' || key === 'openingHours') return '开放时间';
    if (key === 'source_type' || key === 'sourceType') return '数据来源';
    if (key === 'start_date') return '活动档期';
    if (key === 'status') return '运行状态';
    if (key === 'tags' || key === 'tagNames') return '特色标签';
    return translateFieldName(key);
  };

  for (const [key, val] of Object.entries(raw)) {
    if (skip.has(key)) continue;

    if (key === 'status') {
      const s = String(val ?? '').toLowerCase();
      if (s === 'active') {
        rows.push({ key, label: '运行状态', tag: { label: '已启用', type: 'success' } });
      } else if (s === 'disabled') {
        rows.push({ key, label: '运行状态', tag: { label: '已停用', type: 'info' } });
      } else {
        rows.push({ key, label: '运行状态', missing: true });
      }
      continue;
    }

    if (key === 'source_type' || key === 'sourceType') {
      const s = String(val ?? '').toLowerCase();
      const mapped = BUSINESS_SOURCE_LABELS[s];
      if (mapped) {
        rows.push({
          key,
          label: '数据来源',
          tag: {
            label: mapped,
            type: s === 'demo' ? 'warning' : 'success',
          },
        });
      } else {
        rows.push({ key, label: '数据来源', missing: true });
      }
      continue;
    }

    if (key === 'average_cost' || key === 'averageCost') {
      const num = val === null || val === undefined || val === '' ? null : Number(val);
      rows.push(
        num !== null && Number.isFinite(num)
          ? { key, label: '人均消费', text: `¥ ${num.toFixed(0)} / 人` }
          : { key, label: '人均消费', missing: true },
      );
      continue;
    }

    if (key === 'price') {
      const num = val === null || val === undefined || val === '' ? null : Number(val);
      const unit = raw.unit ? String(raw.unit) : '';
      rows.push(
        num !== null && Number.isFinite(num)
          ? {
              key,
              label: '参考价格',
              text: num === 0 ? '免费开放' : `¥ ${num.toFixed(2)}${unit ? ` · ${unit}` : ''}`,
            }
          : { key, label: '参考价格', missing: true },
      );
      continue;
    }

    if (key === 'start_date') {
      const start = val ? String(val) : '';
      const end = raw.end_date ? String(raw.end_date) : '';
      rows.push(
        start || end
          ? { key, label: '活动档期', text: `${start || '待定'} 至 ${end || '待定'}` }
          : { key, label: '活动档期', missing: true },
      );
      continue;
    }

    if (key === 'cover') {
      const url = typeof val === 'string' ? val.trim() : '';
      rows.push(
        url
          ? { key, label: '封面主图', tag: { label: '已配置实景封面', type: 'success' } }
          : { key, label: '封面主图', missing: true },
      );
      continue;
    }

    if (key === 'gallery') {
      const arr = parseMaybeJsonArray(val)?.filter((x) => typeof x === 'string' && x.trim());
      rows.push(
        arr && arr.length
          ? { key, label: '图文相册', text: `已上传 ${arr.length} 张图片` }
          : { key, label: '图文相册', missing: true },
      );
      continue;
    }

    if (val === null || val === undefined || val === '') {
      rows.push({ key, label: labelFor(key), missing: true });
      continue;
    }

    if (typeof val === 'boolean') {
      rows.push({ key, label: labelFor(key), text: val ? '是' : '否' });
      continue;
    }

    if (Array.isArray(val)) {
      rows.push(
        val.length
          ? { key, label: labelFor(key), text: val.join('、') }
          : { key, label: labelFor(key), missing: true },
      );
      continue;
    }

    rows.push({ key, label: labelFor(key), text: String(val) });
  }

  // Merge longitude & latitude into a single crisp row "地理坐标"
  if ('longitude' in raw || 'latitude' in raw) {
    const lon = raw.longitude !== null && raw.longitude !== undefined && raw.longitude !== '' ? Number(raw.longitude) : null;
    const lat = raw.latitude !== null && raw.latitude !== undefined && raw.latitude !== '' ? Number(raw.latitude) : null;
    const coordRow: SummaryRow =
      lon !== null && lat !== null && Number.isFinite(lon) && Number.isFinite(lat)
        ? { key: 'coordinates', label: '地理坐标', text: `${lon.toFixed(4)}°E, ${lat.toFixed(4)}°N` }
        : { key: 'coordinates', label: '地理坐标', missing: true };
    const addrIdx = rows.findIndex((r) => r.key === 'address');
    if (addrIdx >= 0) rows.splice(addrIdx + 1, 0, coordRow);
    else rows.push(coordRow);
  }

  return rows;
});

const sourceTooltipText = computed(() => {
  const note = target.value?.source?.verificationNote?.trim();
  if (note) return `核实备注：${note}`;
  return '审核通过需先核对下方凭证材料（机构、日期与链接），确保与当前乡村档案一致；资料变更后需重新核验。';
});

const canSubmit = computed(() => {
  if (!data.value?.canReview || !target.value || saving.value) return false;
  const trimmed = comment.value.trim();
  if (decision.value === 'approved') {
    return (
      Boolean(target.value.source) &&
      target.value.source?.kind === 'real' &&
      target.value.source.sources.length > 0 &&
      evidenceConfirmed.value &&
      trimmed.length >= 10
    );
  }
  return trimmed.length >= 2;
});

const submitDisableReason = computed(() => {
  if (!target.value) return '';
  if (decision.value === 'approved') {
    if (!target.value.source || target.value.source.kind !== 'real' || !target.value.source.sources.length) {
      return '请先为该资料补充至少 1 条真实来源凭证后再通过审核';
    }
    if (!evidenceConfirmed.value) return '请先勾选确认已人工核对来源凭证';
    if (comment.value.trim().length < 10) {
      return `核验通过备注还差 ${10 - comment.value.trim().length} 字`;
    }
  } else if (comment.value.trim().length < 2) {
    return '请填写至少 2 字的退回补正说明';
  }
  return '';
});

function selectNextPending() {
  if (nextPendingTarget.value) {
    selected.value = `${nextPendingTarget.value.kind}:${nextPendingTarget.value.id}`;
  }
}

async function load(preferPending = false) {
  loading.value = true;
  error.value = '';
  try {
    data.value = await adminManagement<SourceReviews>(`/villages/${props.villageId}/source-reviews`);
    const list = data.value.targets;
    if (!list.length) return;
    if (preferPending) {
      const nextPending = list.find((entry) => entry.status === 'pending');
      if (nextPending) {
        selected.value = `${nextPending.kind}:${nextPending.id}`;
        return;
      }
    }
    if (!target.value) {
      const firstPending = list.find((entry) => entry.status === 'pending') ?? list[0]!;
      selected.value = `${firstPending.kind}:${firstPending.id}`;
    }
  } catch (e) {
    data.value = null;
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

async function submit() {
  if (!target.value || !canSubmit.value) return;
  const current = target.value;
  const values = {
    version: current.version,
    decision: decision.value,
    comment: comment.value.trim(),
    evidenceConfirmed: decision.value === 'approved' ? evidenceConfirmed.value : false,
  };
  const signature = JSON.stringify(values);
  if (!attempt || attempt.signature !== signature) {
    attempt = { signature, id: crypto.randomUUID() };
  }

  saving.value = true;
  try {
    await adminManagement(
      `/villages/${props.villageId}/source-reviews/${current.kind}/${current.id}`,
      'POST',
      { ...values, requestId: attempt.id },
    );
    emit('saved');
    await load(true);
    const remaining = pendingTargets.value.length;
    if (remaining > 0) {
      ElMessage.success(
        `${decision.value === 'approved' ? '核验已通过' : '已退回补正'}，已自动切换至下一条待审项（剩余 ${remaining} 项）`,
      );
    } else {
      ElMessage.success(
        decision.value === 'approved'
          ? '核验已通过，当前乡村待审来源已全部处理完成'
          : '已退回补正，待审计数已同步刷新',
      );
    }
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    saving.value = false;
  }
}

function handleClosed() {
  emit('close');
}

onMounted(() => load());
</script>

<template>
  <el-drawer
    v-model="visible"
    size="560px"
    class="source-review-drawer"
    @closed="handleClosed"
  >
    <template #header>
      <div class="drawer-head-row">
        <span class="drawer-head-row__title">资料来源核验与审核记录</span>
        <el-tag
          v-if="data"
          :type="pendingTargets.length ? 'warning' : 'success'"
          effect="light"
          round
          size="small"
          class="tabular-nums"
        >
          {{ pendingTargets.length ? `待审 ${pendingTargets.length} 项` : '已全部核验' }}
        </el-tag>
      </div>
    </template>

    <PageStatus :loading="loading" :error="error" @retry="load()" />

    <div v-if="data && !loading" class="review-body">
      <!-- Target Switcher -->
      <div class="target-bar">
        <el-select v-model="selected" class="target-bar__select" :disabled="saving">
          <el-option
            v-for="entry in data.targets"
            :key="`${entry.kind}:${entry.id}`"
            :label="`${kindLabels[entry.kind] || '资料'} · ${entry.label}`"
            :value="`${entry.kind}:${entry.id}`"
          >
            <div class="target-option">
              <span>{{ kindLabels[entry.kind] || '资料' }} · {{ entry.label }}</span>
              <el-tag
                size="small"
                effect="light"
                :type="
                  entry.status === 'approved'
                    ? 'success'
                    : entry.status === 'rejected'
                      ? 'danger'
                      : 'warning'
                "
              >
                {{ reviewStatusNames[entry.status] }}
              </el-tag>
            </div>
          </el-option>
        </el-select>

        <el-button
          plain
          :icon="Edit"
          @click="
            visible = false;
            router.push(`/villages/${villageId}?tab=provenance`);
          "
        >
          维护来源
        </el-button>
      </div>

      <template v-if="target">
        <!-- Section 1: Single-column Structured Summary -->
        <section class="panel-block">
          <div class="panel-block__head">
            <h4>当前资料摘要</h4>
            <el-tag
              :type="
                target.status === 'approved'
                  ? 'success'
                  : target.status === 'rejected'
                    ? 'danger'
                    : 'warning'
              "
              effect="light"
              round
              size="small"
            >
              {{ reviewStatusNames[target.status] }}
            </el-tag>
          </div>

          <el-descriptions
            :column="1"
            border
            size="small"
            class="summary-descriptions"
          >
            <el-descriptions-item
              v-for="row in summaryRows"
              :key="row.key"
              :label="row.label"
              label-class-name="summary-desc-label"
              class-name="summary-desc-val"
            >
              <el-tag v-if="row.tag" :type="row.tag.type" effect="light" size="small" round>
                {{ row.tag.label }}
              </el-tag>
              <span v-else-if="row.missing" class="missing-pill">待补充</span>
              <span v-else class="summary-text tabular-nums">{{ row.text }}</span>
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <!-- Section 2: Credential Source Cards (No verbose internal copy; tooltip on ? icon) -->
        <section class="panel-block">
          <div class="panel-block__head">
            <div class="head-with-tip">
              <h4>已登记来源材料</h4>
              <el-tooltip
                :content="sourceTooltipText"
                placement="top"
                popper-style="max-width: 300px; line-height: 1.55"
              >
                <el-icon class="tip-icon"><QuestionFilled /></el-icon>
              </el-tooltip>
            </div>
            <span v-if="target.source" class="source-count tabular-nums">
              共 {{ target.source.sources.length }} 份凭证
            </span>
          </div>

          <div v-if="target.source && target.source.sources.length" class="credential-list">
            <article
              v-for="(src, idx) in target.source.sources"
              :key="idx"
              class="credential-card"
            >
              <div class="credential-card__main">
                <div class="credential-card__title">
                  <el-icon class="cred-icon"><Document /></el-icon>
                  <strong>{{ src.title }}</strong>
                </div>
                <div class="credential-card__meta tabular-nums">
                  <span>
                    <el-icon><OfficeBuilding /></el-icon>
                    {{ src.publisher }}
                  </span>
                  <span>
                    <el-icon><Calendar /></el-icon>
                    登记于 {{ src.collectedOn }}
                  </span>
                </div>
                <div v-if="src.materialRef" class="credential-card__ref">
                  档案编号：{{ src.materialRef }}
                </div>
              </div>

              <div class="credential-card__action">
                <el-button
                  v-if="src.url"
                  tag="a"
                  :href="src.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  type="primary"
                  plain
                  size="small"
                  :icon="Link"
                >
                  查看材料
                </el-button>
                <el-tag v-else size="small" effect="plain" type="info">线下档案</el-tag>
              </div>
            </article>
          </div>

          <el-empty
            v-else
            description="暂未登记来源凭证材料"
            :image-size="64"
            class="compact-empty"
          />
        </section>

        <!-- Section 3: Historical Review Timeline -->
        <section class="panel-block">
          <div class="panel-block__head">
            <h4>历史审核记录</h4>
            <span class="source-count tabular-nums">{{ target.history.length }} 条</span>
          </div>

          <el-timeline v-if="target.history.length" class="review-timeline">
            <el-timeline-item
              v-for="ev in target.history"
              :key="ev.requestId"
              :timestamp="formatDateTimeShort(ev.reviewedAt)"
              :type="ev.decision === 'approved' ? 'success' : 'danger'"
              placement="top"
            >
              <div class="timeline-card">
                <div class="timeline-card__head">
                  <strong>{{ ev.reviewerName }}</strong>
                  <el-tag
                    size="small"
                    :type="ev.decision === 'approved' ? 'success' : 'danger'"
                    effect="light"
                    round
                  >
                    {{ reviewStatusNames[ev.decision] }}
                  </el-tag>
                </div>
                <p>{{ ev.comment }}</p>
              </div>
            </el-timeline-item>
          </el-timeline>

          <el-empty v-else description="暂无历史审核记录" :image-size="56" class="compact-empty" />
        </section>
      </template>
    </div>

    <!-- Sticky Review Footer -->
    <template v-if="data && target && !loading" #footer>
      <div v-if="data.canReview" class="sticky-review-footer">
        <div class="footer-top-row">
          <el-radio-group v-model="decision" size="small" :disabled="saving">
            <el-radio-button value="approved">
              <el-icon><Check /></el-icon>
              <span class="radio-text">核验通过</span>
            </el-radio-button>
            <el-radio-button value="rejected">
              <el-icon><Close /></el-icon>
              <span class="radio-text">退回补正</span>
            </el-radio-button>
          </el-radio-group>

          <el-button
            v-if="nextPendingTarget"
            text
            type="primary"
            size="small"
            :disabled="saving"
            @click="selectNextPending"
          >
            下一条待审
            <el-icon class="el-icon--right"><Right /></el-icon>
          </el-button>
        </div>

        <el-input
          v-model="comment"
          type="textarea"
          :rows="2"
          resize="none"
          :disabled="saving"
          maxlength="500"
          :placeholder="
            decision === 'approved'
              ? '填写核验备注与依据（通过需至少 10 字）…'
              : '填写退回补正原因与修改建议（至少 2 字）…'
          "
        />

        <div class="footer-bottom-row">
          <el-checkbox
            v-if="decision === 'approved'"
            v-model="evidenceConfirmed"
            :disabled="saving"
            size="small"
            class="footer-confirm-check"
          >
            已核对凭证材料与档案一致
          </el-checkbox>
          <span v-else class="footer-hint">退回后将通知维护人员补充来源凭证</span>

          <el-tooltip
            :content="submitDisableReason"
            :disabled="!submitDisableReason"
            placement="top"
          >
            <span>
              <el-button
                :type="decision === 'approved' ? 'primary' : 'danger'"
                :loading="saving"
                :disabled="!canSubmit"
                @click="submit"
              >
                提交审核
              </el-button>
            </span>
          </el-tooltip>
        </div>
      </div>

      <div v-else class="readonly-footer">
        <span>当前账号仅可查阅来源凭证与历史审核记录，审核决定由系统管理员提交。</span>
        <el-button @click="visible = false">关闭</el-button>
      </div>
    </template>
  </el-drawer>
</template>

<style scoped>
.drawer-head-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.drawer-head-row__title {
  font-size: 16px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.review-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.target-bar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.target-bar__select {
  flex: 1;
}

.target-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.panel-block {
  padding: 16px 18px;
  background: #ffffff;
  border: 1px solid var(--eco-border);
  border-radius: 12px;
}

.panel-block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.panel-block__head h4 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.head-with-tip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tip-icon {
  color: var(--eco-text-muted);
  cursor: pointer;
  font-size: 15px;
  transition: color 0.16s ease;
}

.tip-icon:hover {
  color: var(--eco-forest-600);
}

.source-count {
  font-size: 12px;
  color: var(--eco-text-muted);
}

/* Fix narrow-drawer vertical label squishing */
.summary-descriptions :deep(.el-descriptions__table) {
  table-layout: fixed;
  width: 100%;
}

.summary-descriptions :deep(.summary-desc-label) {
  width: 112px !important;
  min-width: 112px !important;
  white-space: nowrap !important;
  background: #f6f9f7 !important;
  color: var(--eco-text-secondary) !important;
  font-weight: 500;
  vertical-align: top;
}

.summary-descriptions :deep(.summary-desc-val) {
  color: var(--eco-text-primary);
  word-break: break-word;
  overflow-wrap: anywhere;
}

.summary-text {
  line-height: 1.55;
}

.missing-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 12px;
  color: #8a9990;
  background: #f1f4f2;
  border: 1px solid #e4eae6;
}

/* Credential Source Cards */
.credential-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.credential-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 14px;
  border-radius: 9px;
  background: #f9fbfa;
  border: 1px solid var(--eco-border);
  border-left: 3.5px solid var(--eco-forest-600);
}

.credential-card__main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.credential-card__title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--eco-text-primary);
  font-size: 13.5px;
}

.cred-icon {
  color: var(--eco-forest-600);
  flex-shrink: 0;
}

.credential-card__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: var(--eco-text-muted);
}

.credential-card__meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.credential-card__ref {
  font-size: 12px;
  color: var(--eco-text-secondary);
}

.credential-card__action {
  flex-shrink: 0;
}

.compact-empty {
  padding: 12px 0;
}

/* History Timeline */
.review-timeline {
  padding-left: 4px;
}

.timeline-card {
  padding: 10px 12px;
  background: var(--eco-surface-subtle);
  border: 1px solid var(--eco-border);
  border-radius: 8px;
}

.timeline-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 5px;
  font-size: 13px;
}

.timeline-card p {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: var(--eco-text-secondary);
}

/* Sticky Review Footer */
.sticky-review-footer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  text-align: left;
}

.footer-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.radio-text {
  margin-left: 4px;
}

.footer-bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.footer-confirm-check {
  height: auto;
  color: var(--eco-text-secondary);
}

.footer-hint {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.readonly-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}
</style>
