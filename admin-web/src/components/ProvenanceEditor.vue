<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus, Delete, Check } from '@element-plus/icons-vue';
import { adminManagement, errorMessage } from '../api/service';
import type { VillageDetail } from '../types/admin';
import type { Provenance, ProvenanceInput } from '../types/provenance';
import { reviewStatusNames } from '../types/provenanceReview';

const props = defineProps<{ village: VillageDetail }>();
const emit = defineEmits<{ saved: [] }>();

type Entry = {
  key: string;
  label: string;
  path: string;
  provenance?: Provenance | null;
  provenanceVersion?: string;
};

type ActivityEntry = Pick<Entry, 'provenance' | 'provenanceVersion'> & {
  id: number;
  title: string;
};

const activities = ref<ActivityEntry[]>([]);
const selected = ref('village');
const busy = ref(false);

const entries = computed<Entry[]>(() => [
  {
    key: 'village',
    label: `乡村主体 · ${props.village.name}`,
    path: `/villages/${props.village.id}/provenance`,
    provenance: props.village.provenance,
    provenanceVersion: props.village.provenanceVersion,
  },
  ...Object.entries(props.village.resources).flatMap(([kind, resources]) =>
    resources.map((r) => ({
      key: `${kind}:${r.id}`,
      label: `${kind === 'scenic-spots' ? '景点' : kind === 'homestays' ? '民宿' : '美食'} · ${r.name}`,
      path: `/villages/${props.village.id}/${kind}/${r.id}/provenance`,
      provenance: r.provenance,
      provenanceVersion: r.provenanceVersion,
    })),
  ),
  ...activities.value.map((a) => ({
    key: `activities:${a.id}`,
    label: `乡野活动 · ${a.title}`,
    path: `/villages/${props.village.id}/activities/${a.id}/provenance`,
    provenance: a.provenance,
    provenanceVersion: a.provenanceVersion,
  })),
]);

const target = computed(() => entries.value.find((entry) => entry.key === selected.value));

const defaults = (): ProvenanceInput => ({
  kind: props.village.sourceType === 'demo' ? 'demo' : 'real',
  sources: [],
  verifiedOn: null,
  verificationNote: '',
  coordinateSystem: 'unknown',
  coordinateNote: '',
  imageType: 'unknown',
  imageCredit: '',
  imageLicense: '',
  priceNote: '',
});

const form = reactive<ProvenanceInput>(defaults());
const verifiedDate = ref('');

function reset() {
  const value = target.value?.provenance;
  if (value) {
    const { verificationStatus: _v, reviewStatus: _r, ...input } = value;
    void _v;
    void _r;
    Object.assign(form, JSON.parse(JSON.stringify(input)) as ProvenanceInput);
  } else {
    Object.assign(form, defaults());
  }
  verifiedDate.value = form.verifiedOn || '';
}

watch(() => [selected.value, props.village], reset, { immediate: true });
watch(() => target.value?.provenanceVersion, reset);

const verificationMeta = computed(() => {
  const status = target.value?.provenance?.verificationStatus;
  if (status === 'recorded') return { label: '已登记核实', type: 'success' as const };
  if (status === 'needs-reverification') return { label: '资料变动待复核', type: 'warning' as const };
  return { label: '待核实', type: 'info' as const };
});

const reviewMeta = computed(() => {
  const r = target.value?.provenance?.reviewStatus ?? 'pending';
  return {
    label: reviewStatusNames[r],
    type: (r === 'approved' ? 'success' : r === 'rejected' ? 'danger' : 'warning') as
      | 'success'
      | 'danger'
      | 'warning',
  };
});

async function loadActivities() {
  try {
    const res = await adminManagement<{ items: ActivityEntry[] }>(
      `/villages/${props.village.id}/activities`,
    );
    activities.value = res.items;
  } catch {
    // Keep main village provenance editable even if activities list fails
  }
}

function addSource() {
  if (form.sources.length >= 5) {
    ElMessage.warning('最多添加 5 项来源凭证材料');
    return;
  }
  form.sources.push({
    title: '',
    publisher: '',
    url: '',
    materialRef: '',
    collectedOn: new Date().toISOString().slice(0, 10),
  });
}

async function save() {
  if (!target.value?.provenanceVersion) {
    ElMessage.warning('当前对象暂无可提交的来源版本，请刷新页面后重试');
    return;
  }
  busy.value = true;
  try {
    await adminManagement(target.value.path, 'PUT', {
      version: target.value.provenanceVersion,
      provenance: { ...form, verifiedOn: verifiedDate.value || null },
    });
    await loadActivities();
    emit('saved');
    ElMessage.success('资料来源与核实记录已保存');
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

onMounted(loadActivities);
</script>

<template>
  <div class="prov-wrap">
    <div class="prov-top-bar">
      <div class="prov-selector">
        <span class="prov-selector__label">当前维护对象</span>
        <el-select v-model="selected" style="width: 300px" :disabled="busy">
          <el-option
            v-for="entry in entries"
            :key="entry.key"
            :label="entry.label"
            :value="entry.key"
          />
        </el-select>
      </div>

      <div class="prov-badges">
        <el-tag :type="form.kind === 'real' ? 'success' : 'info'" effect="plain">
          {{ form.kind === 'real' ? '真实采集档案' : '演示样本档案' }}
        </el-tag>
        <el-tag :type="verificationMeta.type" effect="light">{{ verificationMeta.label }}</el-tag>
        <el-tag :type="reviewMeta.type" effect="light">审核：{{ reviewMeta.label }}</el-tag>
      </div>
    </div>

    <el-alert
      v-if="target?.provenance?.verificationStatus === 'needs-reverification'"
      title="该对象基础资料近期发生变更，建议重新核对来源凭证并保存最新核实日期。"
      type="warning"
      show-icon
      :closable="false"
    />

    <el-form
      label-position="top"
      :disabled="busy || village.provenanceEnabled === false"
      @submit.prevent="save"
    >
      <div class="prov-card">
        <h4>核实属性与版权说明</h4>
        <div class="prov-grid">
          <el-form-item label="资料来源类别">
            <el-select v-model="form.kind" style="width: 100%">
              <el-option label="真实采集档案（需关联凭证）" value="real" />
              <el-option label="演示样本档案" value="demo" />
            </el-select>
          </el-form-item>

          <el-form-item label="最近核实日期">
            <el-date-picker
              v-model="verifiedDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="尚未核实可留空"
              style="width: 100%"
            />
          </el-form-item>

          <el-form-item label="坐标系标准">
            <el-select v-model="form.coordinateSystem" style="width: 100%">
              <el-option label="待核实" value="unknown" />
              <el-option label="GCJ-02（国内常用高德/腾讯坐标）" value="gcj02" />
              <el-option label="WGS84（国际 GPS 标准）" value="wgs84" />
            </el-select>
          </el-form-item>

          <el-form-item label="坐标核对说明">
            <el-input v-model="form.coordinateNote" placeholder="例如：村委游客中心实地定位" maxlength="500" />
          </el-form-item>

          <el-form-item label="图片素材类型">
            <el-select v-model="form.imageType" style="width: 100%">
              <el-option label="待说明" value="unknown" />
              <el-option label="实地拍摄照片" value="field-photo" />
              <el-option label="官方/第三方授权素材" value="licensed" />
              <el-option label="设计示意图" value="ai-illustration" />
              <el-option label="默认占位图" value="placeholder" />
            </el-select>
          </el-form-item>

          <el-form-item label="图片来源或摄影作者">
            <el-input v-model="form.imageCredit" placeholder="例如：县域文旅公共图库" maxlength="300" />
          </el-form-item>

          <el-form-item label="图片授权依据" class="span-2">
            <el-input v-model="form.imageLicense" placeholder="例如：公开授权协议 / 村委授权函" maxlength="500" />
          </el-form-item>

          <el-form-item label="消费与价格参考说明" class="span-2">
            <el-input v-model="form.priceNote" placeholder="例如：2026 年秋季公示门市价与民宿均价" maxlength="500" />
          </el-form-item>

          <el-form-item label="人工核实备注" class="span-2">
            <el-input
              v-model="form.verificationNote"
              type="textarea"
              :rows="3"
              placeholder="记录核对过程、核查要点或待补齐事项"
              maxlength="1000"
            />
          </el-form-item>
        </div>
      </div>

      <div class="prov-card">
        <div class="prov-card__head">
          <div>
            <h4>来源凭证材料（最多 5 项）</h4>
            <p>支持关联公开发布文件、官方名录链接或线下核查编号。</p>
          </div>
          <el-button :icon="Plus" plain type="primary" :disabled="form.sources.length >= 5" @click="addSource">
            添加来源材料
          </el-button>
        </div>

        <div v-if="form.sources.length" class="source-cards">
          <div v-for="(src, idx) in form.sources" :key="idx" class="source-item">
            <div class="source-item__head">
              <strong>凭证 #{{ idx + 1 }}</strong>
              <el-button type="danger" link :icon="Delete" @click="form.sources.splice(idx, 1)">
                移除
              </el-button>
            </div>
            <div class="prov-grid">
              <el-form-item label="材料名称" required>
                <el-input v-model="src.title" placeholder="例如：县域美丽乡村名录" maxlength="200" />
              </el-form-item>
              <el-form-item label="发布或提供机构" required>
                <el-input v-model="src.publisher" placeholder="例如：县文化和旅游局" maxlength="100" />
              </el-form-item>
              <el-form-item label="公开参考链接">
                <el-input v-model="src.url" placeholder="https://…" maxlength="500" />
              </el-form-item>
              <el-form-item label="档案编号">
                <el-input v-model="src.materialRef" placeholder="线下文件或备案编号" maxlength="200" />
              </el-form-item>
              <el-form-item label="采集日期" required>
                <el-date-picker
                  v-model="src.collectedOn"
                  type="date"
                  value-format="YYYY-MM-DD"
                  style="width: 100%"
                />
              </el-form-item>
            </div>
          </div>
        </div>

        <el-empty v-else description="暂未添加来源凭证材料" :image-size="68" />
      </div>

      <div class="prov-footer">
        <el-button type="primary" :icon="Check" :loading="busy" native-type="submit">
          保存来源与核实记录
        </el-button>
      </div>
    </el-form>
  </div>
</template>

<style scoped>
.prov-wrap {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.prov-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 14px 18px;
  border-radius: 10px;
  background: var(--eco-surface-subtle);
  border: 1px solid var(--eco-border);
}

.prov-selector {
  display: flex;
  align-items: center;
  gap: 10px;
}

.prov-selector__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--eco-text-secondary);
}

.prov-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.prov-card {
  padding: 18px 20px;
  border: 1px solid var(--eco-border);
  border-radius: 12px;
  background: #fbfdfb;
  margin-bottom: 16px;
}

.prov-card h4 {
  margin: 0 0 14px;
  font-size: 15px;
  color: var(--eco-forest-800);
}

.prov-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.prov-card__head h4 {
  margin-bottom: 4px;
}

.prov-card__head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.prov-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 16px;
}

.span-2 {
  grid-column: 1 / -1;
}

.source-cards {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.source-item {
  padding: 14px 16px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid var(--eco-border);
}

.source-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-size: 13px;
}

.prov-footer {
  display: flex;
  justify-content: flex-start;
}

@media (max-width: 720px) {
  .prov-grid {
    grid-template-columns: 1fr;
  }
}
</style>
