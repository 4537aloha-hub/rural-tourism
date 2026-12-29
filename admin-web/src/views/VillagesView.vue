<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  Plus,
  Search,
  Grid,
  List,
  Location,
  Edit,
  Refresh,
} from '@element-plus/icons-vue';
import { adminApi, adminManagement, errorMessage, queryString } from '../api/service';
import { useSessionStore } from '../stores/session';
import type { Page, Statistics, Village } from '../types/admin';
import { formatDateTimeShort } from '../utils/formatters';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';
import VillageCoverThumb from '../components/VillageCoverThumb.vue';

const router = useRouter();
const session = useSessionStore();

const keyword = ref('');
const status = ref('');
const viewMode = ref<'card' | 'table'>('card');
const page = ref(1);
const pageSize = 12;

const data = ref<Page<Village> | null>(null);
const tagsMap = ref<Record<number, string>>({});
const resourceCountMap = ref<Record<number, number>>({});
const loading = ref(true);
const switchingId = ref<number | null>(null);
const error = ref('');

function getTagNames(tagIds: number[] | undefined): string[] {
  if (!Array.isArray(tagIds)) return [];
  return tagIds.map((id) => tagsMap.value[id]).filter((name): name is string => Boolean(name));
}

function getResourceTotal(villageId: number): number | null {
  return villageId in resourceCountMap.value ? resourceCountMap.value[villageId]! : null;
}

async function loadMeta() {
  try {
    const [tags, stats] = await Promise.all([
      adminApi<{ id: number; name: string }[]>('/tags').catch(() => []),
      adminManagement<Statistics>('/statistics').catch(() => null),
    ]);
    tagsMap.value = Object.fromEntries(tags.map((t) => [t.id, t.name]));
    if (stats) {
      const next: Record<number, number> = {};
      for (const item of stats.items) {
        next[item.id] =
          item.counts['scenic-spots'] + item.counts.homestays + item.counts.foods;
      }
      resourceCountMap.value = next;
    }
  } catch {
    // Non-blocking enrichment
  }
}

async function load(nextPage = page.value) {
  page.value = nextPage;
  loading.value = true;
  error.value = '';
  try {
    const query = queryString({
      page: nextPage,
      pageSize,
      keyword: keyword.value.trim(),
      ...(status.value ? { status: status.value } : {}),
    });
    data.value = await adminManagement<Page<Village>>(`/villages?${query}`);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

async function toggleStatus(village: Village, nextActive: boolean) {
  const nextStatus = nextActive ? 'active' : 'disabled';
  try {
    await ElMessageBox.confirm(
      nextActive
        ? `确认重新启用「${village.name}」？启用后将对游客恢复展示。`
        : `确认停用「${village.name}」？停用后游客端将暂不展示该乡村，已有档案会保留。`,
      nextActive ? '启用乡村' : '停用乡村',
      {
        confirmButtonText: nextActive ? '确认启用' : '确认停用',
        cancelButtonText: '取消',
        type: nextActive ? 'info' : 'warning',
      },
    );
  } catch {
    return;
  }

  switchingId.value = village.id;
  try {
    await adminManagement(`/villages/${village.id}`, 'PUT', {
      name: village.name,
      subtitle: village.subtitle,
      address: village.address,
      introduction: village.introduction,
      cover: village.cover || '',
      gallery: Array.isArray(village.gallery) ? village.gallery : [],
      longitude: village.longitude,
      latitude: village.latitude,
      averageCost: village.averageCost,
      season: village.season,
      openingHours: village.openingHours,
      tagIds: Array.isArray(village.tagIds) ? village.tagIds : [],
      status: nextStatus,
    });
    village.status = nextStatus;
    ElMessage.success(`「${village.name}」已${nextActive ? '启用' : '停用'}`);
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    switchingId.value = null;
  }
}

onMounted(async () => {
  await Promise.all([loadMeta(), load(1)]);
});
</script>

<template>
  <div class="page-shell">
    <div class="page-header">
      <div>
        <h1 class="page-header__title">乡村与资源</h1>
        <p class="page-header__sub">集中维护乡村档案、封面相册、旅游资源与生态评价记录</p>
      </div>
      <div class="page-header__actions">
        <el-button :icon="Refresh" :loading="loading" @click="load(page)">刷新</el-button>
        <el-button
          v-if="session.isSystem"
          type="primary"
          :icon="Plus"
          @click="router.push('/villages/new')"
        >
          新建乡村
        </el-button>
      </div>
    </div>

    <section class="saas-card saas-card--padded">
      <div class="filter-bar villages-toolbar">
        <div class="filter-bar__left">
          <el-input
            v-model="keyword"
            placeholder="搜索乡村名称、副标题或地址"
            :prefix-icon="Search"
            clearable
            style="width: 280px"
            @keyup.enter="load(1)"
            @clear="load(1)"
          />
          <el-select
            v-model="status"
            placeholder="运行状态"
            style="width: 140px"
            @change="load(1)"
          >
            <el-option label="全部状态" value="" />
            <el-option label="已启用" value="active" />
            <el-option label="已停用" value="disabled" />
          </el-select>
          <el-button type="primary" plain :loading="loading" @click="load(1)">查询</el-button>
        </div>

        <div class="filter-bar__right">
          <el-radio-group v-model="viewMode" size="default">
            <el-radio-button value="card">
              <el-icon><Grid /></el-icon>
              <span class="view-btn-label">卡片视图</span>
            </el-radio-button>
            <el-radio-button value="table">
              <el-icon><List /></el-icon>
              <span class="view-btn-label">紧凑表格</span>
            </el-radio-button>
          </el-radio-group>
        </div>
      </div>

      <PageStatus
        :loading="loading"
        :error="error"
        :empty="!!data && !data.items.length"
        empty-text="暂无符合条件的乡村档案"
        @retry="load(page)"
      />

      <template v-if="data && !loading && !error && data.items.length">
        <!-- Card View -->
        <div v-if="viewMode === 'card'" class="village-card-grid">
          <article
            v-for="village in data.items"
            :key="village.id"
            class="village-card"
            @click="router.push(`/villages/${village.id}`)"
          >
            <VillageCoverThumb :src="village.cover" :alt="village.name" height="172px" radius="10px 10px 0 0">
              <div class="village-card__status-float">
                <el-tag
                  :type="village.status === 'active' ? 'success' : 'info'"
                  effect="dark"
                  size="small"
                  round
                >
                  {{ village.status === 'active' ? '已启用' : '已停用' }}
                </el-tag>
              </div>
            </VillageCoverThumb>

            <div class="village-card__body">
              <div class="village-card__head">
                <h3>{{ village.name }}</h3>
                <span class="village-card__cost tabular-nums">
                  {{
                    village.averageCost === null
                      ? '人均待核实'
                      : `¥${Math.round(village.averageCost)} / 人`
                  }}
                </span>
              </div>

              <p class="village-card__address">
                <el-icon><Location /></el-icon>
                <span>{{ village.address }}</span>
              </p>

              <p v-if="village.subtitle" class="village-card__subtitle">{{ village.subtitle }}</p>

              <div class="village-card__tags">
                <el-tag
                  v-for="tag in getTagNames(village.tagIds).slice(0, 3)"
                  :key="tag"
                  size="small"
                  effect="plain"
                  type="success"
                >
                  {{ tag }}
                </el-tag>
                <el-tag
                  v-if="!getTagNames(village.tagIds).length"
                  size="small"
                  effect="plain"
                  type="info"
                >
                  待补充特色标签
                </el-tag>
              </div>

              <div class="village-card__foot">
                <span class="tabular-nums">
                  在用资源
                  <strong>{{
                    getResourceTotal(village.id) !== null ? `${getResourceTotal(village.id)} 处` : '—'
                  }}</strong>
                </span>
                <el-button
                  type="primary"
                  link
                  :icon="Edit"
                  @click.stop="router.push(`/villages/${village.id}`)"
                >
                  进入工作台
                </el-button>
              </div>
            </div>
          </article>
        </div>

        <!-- Compact Table View -->
        <el-table v-else :data="data.items" style="width: 100%">
          <el-table-column label="乡村档案" min-width="240">
            <template #default="{ row }">
              <div class="table-village-cell">
                <VillageCoverThumb :src="row.cover" :alt="row.name" height="44px" radius="8px" class="table-thumb" />
                <div class="table-village-cell__text">
                  <RouterLink :to="`/villages/${row.id}`" class="table-village-name">
                    {{ row.name }}
                  </RouterLink>
                  <span>{{ row.subtitle || '暂无副标题' }}</span>
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column prop="address" label="所在地区" min-width="210" show-overflow-tooltip />

          <el-table-column label="人均消费" width="125" align="right">
            <template #default="{ row }">
              <span class="tabular-nums">
                {{ row.averageCost === null ? '待核实' : `¥ ${row.averageCost.toFixed(0)}` }}
              </span>
            </template>
          </el-table-column>

          <el-table-column label="在用资源" width="100" align="center">
            <template #default="{ row }">
              <span class="tabular-nums">
                {{ getResourceTotal(row.id) !== null ? `${getResourceTotal(row.id)} 处` : '—' }}
              </span>
            </template>
          </el-table-column>

          <el-table-column label="启停状态" width="110" align="center">
            <template #default="{ row }">
              <el-switch
                :model-value="row.status === 'active'"
                :loading="switchingId === row.id"
                inline-prompt
                active-text="启用"
                inactive-text="停用"
                @change="toggleStatus(row, Boolean($event))"
              />
            </template>
          </el-table-column>

          <el-table-column label="最近更新" width="155">
            <template #default="{ row }">
              <span class="tabular-nums text-muted">{{ formatDateTimeShort(row.updatedAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="128" align="right" fixed="right">
            <template #default="{ row }">
              <el-button
                type="primary"
                link
                :icon="Edit"
                @click="router.push(`/villages/${row.id}`)"
              >
                维护档案
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <PagePager :page="page" :total="data.total" :page-size="pageSize" :busy="loading" @change="load" />
      </template>
    </section>
  </div>
</template>

<style scoped>
.villages-toolbar {
  margin-bottom: 18px;
}

.view-btn-label {
  margin-left: 5px;
}

.village-card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.village-card {
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid var(--eco-border);
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    border-color 0.18s ease;
}

.village-card:hover {
  transform: translateY(-3px);
  border-color: #bfd7c9;
  box-shadow: 0 12px 24px rgba(27, 67, 50, 0.08);
}

.village-card__status-float {
  position: absolute;
  top: 12px;
  right: 12px;
}

.village-card__body {
  padding: 16px 18px 14px;
  display: flex;
  flex-direction: column;
  flex: 1;
}

.village-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.village-card__head h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--eco-text-primary);
}

.village-card__cost {
  font-size: 13px;
  font-weight: 600;
  color: var(--eco-forest-700);
  white-space: nowrap;
}

.village-card__address {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 8px 0 6px;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.village-card__address span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.village-card__subtitle {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--eco-text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 38px;
}

.village-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.village-card__foot {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--eco-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.village-card__foot strong {
  color: var(--eco-text-primary);
  margin-left: 3px;
}

.table-village-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.table-thumb {
  width: 68px !important;
}

.table-village-cell__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.table-village-name {
  font-weight: 600;
  color: var(--eco-text-primary);
}

.table-village-cell__text span {
  font-size: 12px;
  color: var(--eco-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.text-muted {
  color: var(--eco-text-muted);
  font-size: 12.5px;
}

@media (max-width: 1180px) {
  .village-card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .village-card-grid {
    grid-template-columns: 1fr;
  }
}
</style>
