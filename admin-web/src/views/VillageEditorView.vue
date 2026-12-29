<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  ArrowLeft,
  Check,
  Location,
  Picture,
  Plus,
  Delete,
  Star,
  Clock,
  Calendar,
} from '@element-plus/icons-vue';
import { adminApi, adminManagement, errorMessage } from '../api/service';
import type { VillageDetail, VillageForm } from '../types/admin';
import { imageFormFields, nullableInput } from '../utils/villageForm';
import PageStatus from '../components/PageStatus.vue';
import VillageCoverThumb from '../components/VillageCoverThumb.vue';
import ResourceEditor from '../components/ResourceEditor.vue';
import EvaluationEditor from '../components/EvaluationEditor.vue';
import ActivitiesReviewsEditor from '../components/ActivitiesReviewsEditor.vue';
import ProvenanceEditor from '../components/ProvenanceEditor.vue';

const route = useRoute();
const router = useRouter();
const id = route.params.id ? Number(route.params.id) : null;

const detail = ref<VillageDetail | null>(null);
const tags = ref<{ id: number; name: string }[]>([]);
const loading = ref(true);
const busy = ref(false);
const error = ref('');

const initialTab = typeof route.query.tab === 'string' ? route.query.tab : 'basic';
const tab = ref(
  id === null
    ? 'basic'
    : ['basic', 'resources', 'evaluation', 'community', 'provenance'].includes(initialTab)
      ? initialTab
      : 'basic',
);
const historyPage = ref(1);
const newGalleryUrl = ref('');
const original = ref('');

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
    gallery: form.gallery.map((v) => v.trim()).filter(Boolean),
  });

const dirty = computed(() => {
  if (!original.value) return false;
  try {
    return snapshot() !== original.value;
  } catch {
    return true;
  }
});

const selectedTagNames = computed(() =>
  tags.value.filter((t) => form.tagIds.includes(t.id)).map((t) => t.name),
);

const coordinateText = computed(() => {
  if (form.longitude !== null && form.latitude !== null) {
    return `${Number(form.longitude).toFixed(4)}, ${Number(form.latitude).toFixed(4)}`;
  }
  return '坐标待补录';
});

const completeness = computed(() => {
  const checks = [
    Boolean(form.name.trim()),
    Boolean(form.subtitle.trim()),
    Boolean(form.address.trim()),
    Boolean(form.introduction.trim()),
    form.longitude !== null && form.latitude !== null,
    Boolean(form.cover.trim()),
    form.averageCost !== null,
    Boolean(form.season.trim() || form.openingHours.trim()),
    form.tagIds.length > 0,
    Boolean(detail.value?.environmentHistory.items.length),
  ];
  const passed = checks.filter(Boolean).length;
  return Math.round((passed / checks.length) * 100);
});

const resourceTotal = computed(() => {
  if (!detail.value) return 0;
  return (
    detail.value.resources['scenic-spots'].length +
    detail.value.resources.homestays.length +
    detail.value.resources.foods.length
  );
});

async function load(page = historyPage.value, reset = false) {
  loading.value = true;
  error.value = '';
  historyPage.value = page;
  try {
    if (!tags.value.length) {
      tags.value = await adminApi<{ id: number; name: string }[]>('/tags');
    }
    if (id !== null) {
      detail.value = await adminManagement<VillageDetail>(
        `/villages/${id}?page=${page}&pageSize=10`,
      );
      if (reset) {
        const d = detail.value;
        const imgs = imageFormFields(d.cover, d.gallery);
        Object.assign(form, {
          name: d.name,
          subtitle: d.subtitle,
          address: d.address,
          introduction: d.introduction,
          cover: imgs.cover,
          gallery: [...imgs.gallery],
          longitude: d.longitude,
          latitude: d.latitude,
          averageCost: d.averageCost,
          season: d.season,
          openingHours: d.openingHours,
          tagIds: [...d.tagIds],
          status: d.status,
        });
      }
    }
    if (reset) original.value = snapshot();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

function addGalleryImage() {
  const url = newGalleryUrl.value.trim();
  if (!url) return;
  if (form.gallery.length >= 12) {
    ElMessage.warning('相册最多支持维护 12 张图片');
    return;
  }
  if (!form.gallery.includes(url)) {
    form.gallery.push(url);
  }
  newGalleryUrl.value = '';
}

function removeGalleryImage(index: number) {
  form.gallery.splice(index, 1);
}

function promoteToCover(url: string) {
  form.cover = url;
  ElMessage.success('已将该图设为封面主图，点击保存生效');
}

async function save() {
  if (!form.name.trim() || !form.address.trim()) {
    ElMessage.warning('请填写乡村名称与详细地址');
    return;
  }
  if ((form.longitude === null) !== (form.latitude === null)) {
    ElMessage.warning('经度与纬度需要同时填写，或同时留空待后续补充');
    return;
  }
  if (form.status === 'disabled' && detail.value?.status !== 'disabled') {
    try {
      await ElMessageBox.confirm(
        '停用后游客端将暂不展示该乡村，历史评价与档案内容均会保留。确认停用吗？',
        '停用乡村确认',
        { confirmButtonText: '确认停用', cancelButtonText: '取消', type: 'warning' },
      );
    } catch {
      return;
    }
  }

  busy.value = true;
  try {
    const payload = JSON.parse(snapshot()) as VillageForm;
    const result = await adminManagement<{ id: number }>(
      `/villages${id === null ? '' : `/${id}`}`,
      id === null ? 'POST' : 'PUT',
      payload,
    );
    original.value = snapshot();
    ElMessage.success(id === null ? '乡村档案创建成功' : '乡村基础资料已保存');
    if (id === null) {
      await router.replace(`/villages/${result.id}`);
    } else {
      await load(historyPage.value, true);
    }
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

onBeforeRouteLeave(async () => {
  if (!dirty.value) return true;
  try {
    await ElMessageBox.confirm('当前基础资料还有未保存的改动，确定离开工作台吗？', '未保存提醒', {
      confirmButtonText: '直接离开',
      cancelButtonText: '继续编辑',
      type: 'warning',
    });
    return true;
  } catch {
    return false;
  }
});

onMounted(() => load(1, true));
</script>

<template>
  <div class="page-shell">
    <!-- Sticky Profile Header -->
    <header class="workbench-header saas-card">
      <div class="workbench-header__left">
        <el-button text :icon="ArrowLeft" class="back-btn" @click="router.push('/villages')">
          返回列表
        </el-button>
        <div class="workbench-title-group">
          <div class="workbench-title-row">
            <h1>{{ id === null ? '新建乡村档案' : form.name || detail?.name || '乡村档案工作台' }}</h1>
            <el-tag
              v-if="detail"
              :type="form.status === 'active' ? 'success' : 'info'"
              effect="light"
              round
            >
              {{ form.status === 'active' ? '已启用' : '已停用' }}
            </el-tag>
            <span
              class="coord-capsule tabular-nums"
              :class="{ 'coord-capsule--empty': form.longitude === null || form.latitude === null }"
            >
              <el-icon><Location /></el-icon>
              <span>{{ coordinateText }}</span>
            </span>
          </div>
          <p class="workbench-sub">
            {{ form.address || '完善基础地理、旅游资源、生态评分与资料来源凭证' }}
          </p>
        </div>
      </div>

      <div class="workbench-header__right">
        <div class="completeness-meter">
          <div class="completeness-meter__top tabular-nums">
            <span>资料完整度</span>
            <strong>{{ completeness }}%</strong>
          </div>
          <el-progress
            :percentage="completeness"
            :stroke-width="7"
            :show-text="false"
            :color="completeness >= 80 ? '#2d6a4f' : completeness >= 50 ? '#c58a1c' : '#c44d42'"
          />
        </div>

        <el-button
          v-if="tab === 'basic'"
          type="primary"
          :icon="Check"
          :loading="busy"
          @click="save"
        >
          {{ id === null ? '创建乡村档案' : '保存基础资料' }}
        </el-button>
      </div>
    </header>

    <PageStatus
      :loading="loading"
      :error="!detail && id !== null ? error : ''"
      @retry="load(1, true)"
    />

    <section v-show="!loading && (id === null || detail)" class="saas-card workbench-body">
      <el-tabs v-model="tab" class="workbench-tabs">
        <!-- Tab 1: Basic Info + Real-time Tourist Card Preview -->
        <el-tab-pane label="基础资料" name="basic">
          <div class="basic-split">
            <el-form label-position="top" class="basic-form" @submit.prevent="save">
              <div class="form-section">
                <h3 class="form-section__title">基本信息</h3>
                <div class="form-grid-2">
                  <el-form-item label="乡村名称" required>
                    <el-input v-model="form.name" placeholder="例如：松野村" maxlength="100" />
                  </el-form-item>
                  <el-form-item label="运行状态">
                    <el-select v-model="form.status" style="width: 100%">
                      <el-option label="已启用（游客端正常展示）" value="active" />
                      <el-option label="已停用（暂不对游客展示）" value="disabled" />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="简短副标题" class="col-span-2">
                    <el-input
                      v-model="form.subtitle"
                      placeholder="一句话概括乡村风貌与特色体验"
                      maxlength="200"
                    />
                  </el-form-item>
                  <el-form-item label="详细地址" required class="col-span-2">
                    <el-input
                      v-model="form.address"
                      placeholder="省 / 市 / 县（区） / 乡镇 / 行政村"
                      maxlength="300"
                    />
                  </el-form-item>
                  <el-form-item label="乡村简介" class="col-span-2">
                    <el-input
                      v-model="form.introduction"
                      type="textarea"
                      :rows="4"
                      placeholder="介绍自然生态风貌、历史人文底蕴与核心游览体验"
                      maxlength="5000"
                      show-word-limit
                    />
                  </el-form-item>
                  <el-form-item label="特色标签" class="col-span-2">
                    <el-checkbox-group v-model="form.tagIds" class="tag-checks">
                      <el-checkbox v-for="tag in tags" :key="tag.id" :value="tag.id" border>
                        {{ tag.name }}
                      </el-checkbox>
                    </el-checkbox-group>
                  </el-form-item>
                </div>
              </div>

              <div class="form-section">
                <h3 class="form-section__title">地理与接待</h3>
                <div class="form-grid-2">
                  <el-form-item label="东经坐标">
                    <el-input-number
                      v-model="form.longitude"
                      :min="-180"
                      :max="180"
                      :precision="6"
                      :step="0.001"
                      :controls="false"
                      placeholder="留空表示暂未定位"
                      style="width: 100%"
                    />
                  </el-form-item>
                  <el-form-item label="北纬坐标">
                    <el-input-number
                      v-model="form.latitude"
                      :min="-90"
                      :max="90"
                      :precision="6"
                      :step="0.001"
                      :controls="false"
                      placeholder="留空表示暂未定位"
                      style="width: 100%"
                    />
                  </el-form-item>
                  <el-form-item label="人均参考消费（元）">
                    <el-input-number
                      v-model="form.averageCost"
                      :min="0"
                      :max="99999"
                      :precision="0"
                      :controls="false"
                      placeholder="留空表示费用待核实"
                      style="width: 100%"
                    />
                  </el-form-item>
                  <el-form-item label="适宜游览季节">
                    <el-input
                      v-model="form.season"
                      placeholder="例如：3月–11月，春茶与夏秋避暑最佳"
                      maxlength="100"
                    />
                  </el-form-item>
                  <el-form-item label="开放时间" class="col-span-2">
                    <el-input
                      v-model="form.openingHours"
                      placeholder="例如：全天开放（核心景点 08:30–17:30）"
                      maxlength="100"
                    />
                  </el-form-item>
                </div>
                <p class="form-tip">
                  提示：如尚未完成实地坐标核定，请将经纬度同时留空；人均消费留空时游客端将展示“费用待核实”。
                </p>
              </div>

              <div class="form-section">
                <h3 class="form-section__title">图文与相册管理</h3>
                <el-form-item label="封面主图链接">
                  <el-input
                    v-model="form.cover"
                    placeholder="输入图片地址（留空时自动展示默认山水封面）"
                    clearable
                  >
                    <template #prefix>
                      <el-icon><Picture /></el-icon>
                    </template>
                  </el-input>
                </el-form-item>

                <el-form-item label="添加乡村相册图片（最多 12 张）">
                  <div class="gallery-add-row">
                    <el-input
                      v-model="newGalleryUrl"
                      placeholder="输入相册图片链接后点击添加"
                      @keyup.enter.prevent="addGalleryImage"
                    />
                    <el-button :icon="Plus" @click="addGalleryImage">添加图片</el-button>
                  </div>
                </el-form-item>

                <div v-if="form.gallery.length" class="gallery-grid">
                  <div v-for="(img, idx) in form.gallery" :key="`${img}-${idx}`" class="gallery-item">
                    <VillageCoverThumb :src="img" :alt="`相册图 ${idx + 1}`" height="92px" radius="8px" />
                    <div class="gallery-item__actions">
                      <el-button size="small" link type="primary" @click="promoteToCover(img)">
                        设为封面
                      </el-button>
                      <el-button
                        size="small"
                        link
                        type="danger"
                        :icon="Delete"
                        @click="removeGalleryImage(idx)"
                      >
                        移除
                      </el-button>
                    </div>
                  </div>
                </div>
              </div>

              <div class="basic-form__footer">
                <el-button type="primary" :icon="Check" :loading="busy" native-type="submit">
                  {{ id === null ? '创建乡村档案' : '保存基础资料' }}
                </el-button>
                <span v-if="dirty" class="dirty-hint">存在未保存的修改</span>
              </div>
            </el-form>

            <!-- Live Tourist Card Preview -->
            <aside class="preview-aside">
              <div class="preview-sticky">
                <div class="preview-label">
                  <span>游客端名片实时预览</span>
                  <el-tag size="small" effect="plain" type="success">同步更新</el-tag>
                </div>

                <div class="tourist-card">
                  <VillageCoverThumb :src="form.cover" :alt="form.name || '乡村预览'" height="196px" radius="14px 14px 0 0">
                    <div class="tourist-card__overlay">
                      <el-tag
                        v-if="detail?.environmentHistory.items[0]?.totalScore != null"
                        type="success"
                        effect="dark"
                        round
                        size="small"
                      >
                        生态 {{ detail.environmentHistory.items[0].totalScore.toFixed(1) }} 分
                      </el-tag>
                      <el-tag v-else type="info" effect="dark" round size="small">
                        生态评定中
                      </el-tag>
                    </div>
                  </VillageCoverThumb>

                  <div class="tourist-card__content">
                    <div class="tourist-card__head">
                      <h4>{{ form.name || '未命名乡村' }}</h4>
                      <span class="tourist-card__price tabular-nums">
                        {{
                          form.averageCost !== null
                            ? `¥${Math.round(form.averageCost)} / 人`
                            : '费用待核实'
                        }}
                      </span>
                    </div>
                    <p class="tourist-card__sub">
                      {{ form.subtitle || '填写一句话副标题后，将在这里向游客呈现乡村亮点。' }}
                    </p>

                    <div class="tourist-card__tags">
                      <el-tag
                        v-for="tagName in selectedTagNames.slice(0, 4)"
                        :key="tagName"
                        size="small"
                        effect="light"
                        type="success"
                      >
                        {{ tagName }}
                      </el-tag>
                      <span v-if="!selectedTagNames.length" class="preview-muted">暂未选择特色标签</span>
                    </div>

                    <div class="tourist-card__meta">
                      <div>
                        <el-icon><Location /></el-icon>
                        <span>{{ form.address || '待补充详细地址' }}</span>
                      </div>
                      <div>
                        <el-icon><Calendar /></el-icon>
                        <span>{{ form.season || '适宜季节待填写' }}</span>
                      </div>
                      <div>
                        <el-icon><Clock /></el-icon>
                        <span>{{ form.openingHours || '开放时间待填写' }}</span>
                      </div>
                      <div v-if="detail">
                        <el-icon><Star /></el-icon>
                        <span>已收录 {{ resourceTotal }} 处景点、民宿与美食</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </el-tab-pane>

        <!-- Tab 2: Tourism Resources -->
        <el-tab-pane v-if="detail" :label="`旅游资源 (${resourceTotal})`" name="resources">
          <ResourceEditor
            :village-id="detail.id"
            :resources="detail.resources"
            :disabled="detail.status === 'disabled'"
            @saved="load(historyPage, false)"
          />
        </el-tab-pane>

        <!-- Tab 3: Evaluation Entry & History -->
        <el-tab-pane v-if="detail" label="评价录入与历史" name="evaluation">
          <EvaluationEditor
            :village-id="detail.id"
            :disabled="detail.status === 'disabled'"
            :history="detail.environmentHistory"
            :resource="detail.resourceEvaluation"
            :history-page="historyPage"
            @saved="load(1, false)"
            @page="load($event, false)"
          />
        </el-tab-pane>

        <!-- Tab 4: Activities & Visitor Review Moderation -->
        <el-tab-pane v-if="detail" label="活动与评价审核" name="community">
          <ActivitiesReviewsEditor
            :village-id="detail.id"
            :disabled="detail.status === 'disabled'"
          />
        </el-tab-pane>

        <!-- Tab 5: Provenance & Verification -->
        <el-tab-pane v-if="detail" label="资料来源与核实" name="provenance">
          <ProvenanceEditor :village="detail" @saved="load(historyPage, false)" />
        </el-tab-pane>
      </el-tabs>
    </section>
  </div>
</template>

<style scoped>
.workbench-header {
  position: sticky;
  top: 76px;
  z-index: 15;
  padding: 16px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(8px);
}

.workbench-header__left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.back-btn {
  padding-left: 6px;
  padding-right: 10px;
  color: var(--eco-text-secondary);
}

.workbench-title-group {
  min-width: 0;
}

.workbench-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.workbench-title-row h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.coord-capsule {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  background: var(--eco-forest-50);
  color: var(--eco-forest-700);
  border: 1px solid #d5e6dc;
}

.coord-capsule--empty {
  background: #fdf6e7;
  color: #a97011;
  border-color: #f2dfb8;
}

.workbench-sub {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.workbench-header__right {
  display: flex;
  align-items: center;
  gap: 18px;
}

.completeness-meter {
  width: 156px;
}

.completeness-meter__top {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--eco-text-secondary);
  margin-bottom: 5px;
}

.completeness-meter__top strong {
  color: var(--eco-text-primary);
}

.workbench-body {
  padding: 12px 22px 24px;
}

.workbench-tabs :deep(.el-tabs__header) {
  margin-bottom: 22px;
}

.basic-split {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) 360px;
  gap: 28px;
  align-items: start;
}

.form-section {
  padding: 18px 20px;
  border: 1px solid var(--eco-border);
  border-radius: 12px;
  background: #fbfdfb;
  margin-bottom: 18px;
}

.form-section__title {
  margin: 0 0 14px;
  font-size: 15px;
  font-weight: 600;
  color: var(--eco-forest-800);
}

.form-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 16px;
}

.col-span-2 {
  grid-column: 1 / -1;
}

.tag-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tag-checks :deep(.el-checkbox.is-bordered) {
  margin-right: 0;
}

.form-tip {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--eco-text-muted);
}

.gallery-add-row {
  display: flex;
  gap: 10px;
  width: 100%;
}

.gallery-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 8px;
}

.gallery-item {
  border: 1px solid var(--eco-border);
  border-radius: 10px;
  padding: 6px;
  background: #ffffff;
}

.gallery-item__actions {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
}

.basic-form__footer {
  display: flex;
  align-items: center;
  gap: 14px;
}

.dirty-hint {
  font-size: 12.5px;
  color: var(--eco-warning);
}

.preview-sticky {
  position: sticky;
  top: 176px;
}

.preview-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--eco-text-secondary);
}

.tourist-card {
  border: 1px solid var(--eco-border);
  border-radius: 16px;
  overflow: hidden;
  background: #ffffff;
  box-shadow: 0 12px 28px rgba(27, 67, 50, 0.08);
}

.tourist-card__overlay {
  position: absolute;
  left: 12px;
  bottom: 12px;
}

.tourist-card__content {
  padding: 16px 18px 18px;
}

.tourist-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.tourist-card__head h4 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.tourist-card__price {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--eco-forest-600);
}

.tourist-card__sub {
  margin: 8px 0 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--eco-text-secondary);
}

.tourist-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.preview-muted {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.tourist-card__meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--eco-border);
  font-size: 12.5px;
  color: var(--eco-text-secondary);
}

.tourist-card__meta > div {
  display: flex;
  align-items: center;
  gap: 7px;
}

@media (max-width: 1120px) {
  .basic-split {
    grid-template-columns: 1fr;
  }

  .preview-sticky {
    position: static;
  }
}
</style>
