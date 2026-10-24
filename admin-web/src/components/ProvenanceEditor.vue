<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { management, errorMessage } from '../api/client';
import type { VillageDetail } from '../types/admin';
import type { Provenance, ProvenanceInput } from '../types/provenance';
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
const selected = ref('village'),
  busy = ref(false),
  error = ref(''),
  notice = ref('');
const entries = computed<Entry[]>(() => [
  {
    key: 'village',
    label: `乡村 · ${props.village.name}`,
    path: `/villages/${props.village.id}/provenance`,
    ...props.village,
  },
  ...Object.entries(props.village.resources).flatMap(([kind, resources]) =>
    resources.map((r) => ({
      key: `${kind}:${r.id}`,
      label: `${kind === 'scenic-spots' ? '景点' : kind === 'homestays' ? '民宿' : '美食'} · ${r.name}`,
      path: `/villages/${props.village.id}/${kind}/${r.id}/provenance`,
      ...r,
    })),
  ),
  ...activities.value.map((a) => ({
    ...a,
    key: `activities:${a.id}`,
    label: `活动 · ${a.title}`,
    path: `/villages/${props.village.id}/activities/${a.id}/provenance`,
  })),
]);
const target = computed(() => entries.value.find((entry) => entry.key === selected.value));
const defaults = (): ProvenanceInput => ({
  kind: 'demo',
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
    const { verificationStatus: _status, reviewStatus: _review, ...input } = value;
    void _status;
    void _review;
    Object.assign(form, JSON.parse(JSON.stringify(input)) as ProvenanceInput);
  } else Object.assign(form, defaults());
  verifiedDate.value = form.verifiedOn || '';
  error.value = '';
  notice.value = '';
}
watch(() => [selected.value, props.village], reset, { immediate: true });
watch(() => target.value?.provenanceVersion, reset);
async function loadActivities() {
  try {
    activities.value = (
      await management<{ items: ActivityEntry[] }>(`/villages/${props.village.id}/activities`)
    ).items;
  } catch (e) {
    error.value = errorMessage(e);
  }
}
async function save() {
  if (!target.value?.provenanceVersion) return;
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await management(target.value.path, 'PUT', {
      version: target.value.provenanceVersion,
      provenance: { ...form, verifiedOn: verifiedDate.value || null },
    });
    await loadActivities();
    emit('saved');
    notice.value = '来源已保存；资料变化后须重新审核，填写核实日期不会自动审核通过';
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(loadActivities);
</script>
<template>
  <h2>资料来源与核实记录</h2>
  <p class="notice">
    现有演示资料不能直接改标真实。未知价格不要填
    0；先取得完整基础资料再创建独立真实记录。此处不录入生态监测值，也不代替资料审核。
  </p>
  <p v-if="!village.provenanceEnabled" class="notice">
    来源元数据迁移尚未完成，当前只可查看，不能保存。
  </p>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
  <label
    >资料对象<select v-model="selected" :disabled="busy">
      <option v-for="entry in entries" :key="entry.key" :value="entry.key">
        {{ entry.label }}
      </option>
    </select></label
  >
  <p v-if="target?.provenance?.verificationStatus === 'needs-reverification'" class="notice">
    资料内容已变化，原核实记录失效，请重新核实。
  </p>
  <form @submit.prevent="save">
    <fieldset :disabled="busy || !village.provenanceEnabled">
      <div class="form-grid">
        <label
          >资料类别<select v-model="form.kind">
            <option value="demo">演示资料</option>
            <option value="real">真实资料录入（需来源）</option>
          </select></label
        >
        <label>核实日期（未核实留空）<input v-model="verifiedDate" type="date" /></label>
        <label class="span-all"
          >核实说明<textarea v-model="form.verificationNote" maxlength="1000" />
        </label>
        <label
          >坐标系<select v-model="form.coordinateSystem">
            <option value="unknown">待核实</option>
            <option value="gcj02">GCJ-02</option>
            <option value="wgs84">WGS84</option>
          </select></label
        >
        <label>坐标来源/适用范围<input v-model="form.coordinateNote" maxlength="500" /></label>
        <label
          >图片类型<select v-model="form.imageType">
            <option value="unknown">待说明</option>
            <option value="ai-illustration">AI 示意</option>
            <option value="field-photo">实地照片</option>
            <option value="licensed">授权素材</option>
            <option value="placeholder">占位图</option>
          </select></label
        >
        <label>图片来源/作者<input v-model="form.imageCredit" maxlength="300" /></label>
        <label class="span-all"
          >图片授权依据<input v-model="form.imageLicense" maxlength="500"
        /></label>
        <label class="span-all"
          >价格来源与适用时间<input v-model="form.priceNote" maxlength="500"
        /></label>
      </div>
      <h3>来源材料（最多 5 项）</h3>
      <div v-for="(source, index) in form.sources" :key="index" class="inset-form form-grid">
        <label>材料标题<input v-model="source.title" required maxlength="200" /></label>
        <label>发布/提供机构<input v-model="source.publisher" required maxlength="100" /></label>
        <label
          >公开链接<input
            v-model="source.url"
            maxlength="500"
            placeholder="HTTP(S) 地址，不含凭证或查询参数"
        /></label>
        <label>或材料编号<input v-model="source.materialRef" maxlength="200" /></label>
        <label>采集日期<input v-model="source.collectedOn" type="date" required /></label>
        <button type="button" @click="form.sources.splice(index, 1)">移除本条材料</button>
      </div>
      <div class="form-actions">
        <button
          type="button"
          :disabled="form.sources.length >= 5"
          @click="
            form.sources.push({
              title: '',
              publisher: '',
              url: '',
              materialRef: '',
              collectedOn: '',
            })
          "
        >
          添加来源
        </button>
        <button class="primary">{{ busy ? '保存中…' : '保存来源记录' }}</button>
      </div>
    </fieldset>
  </form>
</template>
