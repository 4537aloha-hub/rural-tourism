<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue';
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router';
import { api, management, errorMessage } from '../api/client';
import type { VillageForm, VillageDetail } from '../types/admin';
import PageStatus from '../components/PageStatus.vue';
import ResourceEditor from '../components/ResourceEditor.vue';
import EvaluationEditor from '../components/EvaluationEditor.vue';
import ActivitiesReviewsEditor from '../components/ActivitiesReviewsEditor.vue';
import ProvenanceEditor from '../components/ProvenanceEditor.vue';
import { imageFormFields, nullableInput } from '../utils/villageForm';
const route = useRoute(),
  router = useRouter(),
  id = route.params.id ? Number(route.params.id) : null;
const detail = ref<VillageDetail | null>(null),
  tags = ref<{ id: number; name: string }[]>([]),
  loading = ref(true),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  tab = ref('basic'),
  historyPage = ref(1),
  galleryText = ref(''),
  original = ref('');
const form = reactive<VillageForm>({
  name: '',
  subtitle: '',
  address: '',
  introduction: '',
  cover: '',
  gallery: [],
  longitude: null,
  latitude: null,
  averageCost: null,
  season: '',
  openingHours: '',
  tagIds: [],
  status: 'active',
});
const snapshot = () =>
  JSON.stringify({
    ...form,
    longitude: nullableInput(form.longitude),
    latitude: nullableInput(form.latitude),
    averageCost: nullableInput(form.averageCost),
    gallery: galleryText.value
      .split('\n')
      .map((v) => v.trim())
      .filter(Boolean),
  });
const dirty = computed(() => original.value !== '' && snapshot() !== original.value);
async function load(page = historyPage.value, reset = false) {
  loading.value = true;
  error.value = '';
  historyPage.value = page;
  try {
    if (!tags.value.length) tags.value = await api('/tags');
    if (id !== null) {
      detail.value = await management<VillageDetail>(`/villages/${id}?page=${page}&pageSize=10`);
      if (reset) {
        const d = detail.value;
        Object.assign(form, {
          name: d.name,
          subtitle: d.subtitle,
          address: d.address,
          introduction: d.introduction,
          ...imageFormFields(d.cover, d.gallery),
          longitude: d.longitude,
          latitude: d.latitude,
          averageCost: d.averageCost,
          season: d.season,
          openingHours: d.openingHours,
          tagIds: [...d.tagIds],
          status: d.status,
        });
        galleryText.value = form.gallery.join('\n');
      }
    }
    if (reset) original.value = snapshot();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
function switchTab(next: string) {
  if (dirty.value && !window.confirm('基础资料有未保存修改，确认切换？修改会保留在当前页面。'))
    return;
  tab.value = next;
}
async function save() {
  if (
    form.status === 'disabled' &&
    detail.value?.status !== 'disabled' &&
    !window.confirm('停用后游客无法查看此乡村，历史资料会保留。确认停用？')
  )
    return;
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    const result = await management<{ id: number }>(
      `/villages${id === null ? '' : `/${id}`}`,
      id === null ? 'POST' : 'PUT',
      JSON.parse(snapshot()) as VillageForm,
    );
    original.value = snapshot();
    notice.value = '乡村资料已保存';
    if (id === null) await router.replace(`/villages/${result.id}`);
    else await load(historyPage.value, true);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onBeforeRouteLeave(() => !dirty.value || window.confirm('基础资料有未保存修改，确认离开？'));
onMounted(() => load(1, true));
</script>
<template>
  <div class="page-heading">
    <div>
      <RouterLink to="/villages" class="back-link">← 返回乡村列表</RouterLink>
      <h1>{{ id === null ? '新建乡村' : detail?.name || '维护乡村资料' }}</h1>
      <p class="muted">基础资料、旅游资源与评价来源统一维护</p>
    </div>
    <span v-if="detail" class="badge" :class="{ disabled: detail.status === 'disabled' }">{{
      detail.status === 'active' ? '已启用' : '已停用'
    }}</span>
  </div>
  <PageStatus
    :loading="loading"
    :error="!detail && id !== null ? error : ''"
    @retry="load(1, true)"
  />
  <section v-show="!loading && (id === null || detail)" class="panel">
    <div class="tabs">
      <button
        v-if="detail"
        :class="{ selected: tab === 'provenance' }"
        :disabled="busy"
        @click="switchTab('provenance')"
      >
        资料来源
      </button>
      <button :class="{ selected: tab === 'basic' }" :disabled="busy" @click="switchTab('basic')">
        基础资料</button
      ><button
        v-if="id !== null"
        :class="{ selected: tab === 'resources' }"
        :disabled="busy"
        @click="switchTab('resources')"
      >
        旅游资源</button
      ><button
        v-if="id !== null"
        :class="{ selected: tab === 'evaluation' }"
        :disabled="busy"
        @click="switchTab('evaluation')"
      >
        评价录入与历史
      </button>
      <button
        v-if="id !== null"
        :class="{ selected: tab === 'community' }"
        :disabled="busy"
        @click="switchTab('community')"
      >
        活动与评价审核
      </button>
    </div>
    <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <form v-show="tab === 'basic'" @submit.prevent="save">
      <fieldset :disabled="busy">
        <div class="form-grid">
          <label>乡村名称<input v-model="form.name" required maxlength="100" /></label
          ><label>简短描述<input v-model="form.subtitle" maxlength="200" /></label
          ><label class="span-all"
            >地址<input v-model="form.address" required maxlength="300" /></label
          ><label
            >经度<input
              v-model.number="form.longitude"
              type="number"
              placeholder="留空表示未提供位置"
              min="-180"
              max="180"
              step="0.0000001" /></label
          ><label
            >纬度<input
              v-model.number="form.latitude"
              type="number"
              placeholder="留空表示未提供位置"
              min="-90"
              max="90"
              step="0.0000001" /></label
          ><label
            >人均费用（元）<input
              v-model.number="form.averageCost"
              type="number"
              placeholder="留空表示费用待核实"
              min="0"
              max="9999999.99"
              step="0.01" /></label
          ><label>适宜季节<input v-model="form.season" maxlength="100" /></label
          ><label>开放时间<input v-model="form.openingHours" maxlength="100" /></label
          ><label
            >状态<select v-model="form.status">
              <option value="active">已启用</option>
              <option value="disabled">已停用</option>
            </select></label
          ><label class="span-all"
            >乡村介绍<textarea v-model="form.introduction" rows="5" maxlength="5000"></textarea>
          </label>
          <div class="span-all">
            <p class="field-title">特色标签</p>
            <div class="tag-options">
              <label v-for="tag in tags" :key="tag.id"
                ><input v-model="form.tagIds" type="checkbox" :value="tag.id" />{{
                  tag.name
                }}</label
              >
            </div>
          </div>
          <label class="span-all"
            >封面图片地址<input
              v-model="form.cover"
              maxlength="500"
              placeholder="HTTPS 地址或 /static/images/…" /></label
          ><label class="span-all"
            >相册图片地址（每行一个，最多 12 个）<textarea
              v-model="galleryText"
              rows="3"
              placeholder="HTTPS 地址或 /static/images/…"
            ></textarea>
          </label>
        </div>
        <div class="notice">
          未核实的经纬度须同时留空，费用可留空待核实；不要填写0代替未知值。缺失资料不参与推荐或费用估算。
          乡村旅游、住宿、交通分数由“旅游资源八项评价”计算回填。新建乡村应继续补齐资源与生态评价，资料不足时不参与推荐。
        </div>
        <div class="form-actions">
          <button class="primary">{{ busy ? '正在保存…' : '保存乡村资料' }}</button
          ><span v-if="dirty" class="muted">有未保存修改</span>
        </div>
      </fieldset>
    </form>
    <ResourceEditor
      v-if="detail && tab === 'resources'"
      :village-id="detail.id"
      :resources="detail.resources"
      :disabled="detail.status === 'disabled'"
      @saved="load()"
    />
    <ProvenanceEditor v-if="detail && tab === 'provenance'" :village="detail" @saved="load()" />
    <ActivitiesReviewsEditor
      v-if="detail && tab === 'community'"
      :village-id="detail.id"
      :disabled="detail.status === 'disabled'"
    />
    <EvaluationEditor
      v-if="detail && tab === 'evaluation'"
      :village-id="detail.id"
      :disabled="detail.status === 'disabled'"
      :history="detail.environmentHistory"
      :resource="detail.resourceEvaluation"
      :history-page="historyPage"
      @saved="load(1)"
      @page="load($event)"
    />
  </section>
</template>
