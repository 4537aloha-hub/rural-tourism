<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { Refresh, Search, View } from '@element-plus/icons-vue';
import { adminManagement, errorMessage } from '../api/service';
import type { ManagedUser, Page, Village } from '../types/admin';
import type { RichAudit } from '../api/previewData';
import {
  formatAuditTarget,
  formatDateTimeShort,
  translateAuditAction,
} from '../utils/formatters';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';

const data = ref<Page<RichAudit> | null>(null);
const page = ref(1);
const pageSize = 20;
const loading = ref(true);
const error = ref('');

// Lookup maps for human-readable target translation (e.g. 乡村 · 松野村 (#16))
const villageNames = ref<Record<number, string>>({});
const userNames = ref<Record<number, string>>({});

// Multi-dimensional filters
const actorFilter = ref('all');
const categoryFilter = ref('all');
const keyword = ref('');

// Detail Drawer
const detailDrawerVisible = ref(false);
const activeAudit = ref<RichAudit | null>(null);

const enrichedItems = computed(() => {
  const items = data.value?.items ?? [];
  return items.map((item) => {
    const actionMeta = translateAuditAction(item.action);
    const targetLabel = formatAuditTarget(
      item.entityType,
      item.entityId,
      { villages: villageNames.value, users: userNames.value },
      item.targetName,
    );
    return {
      ...item,
      actionLabel: actionMeta.label,
      category: actionMeta.category,
      tagType: actionMeta.tagType,
      targetLabel,
    };
  });
});

const actorOptions = computed(() => {
  const set = new Set(enrichedItems.value.map((item) => item.actor).filter(Boolean));
  return Array.from(set);
});

const categoryOptions = computed(() => {
  const set = new Set(enrichedItems.value.map((item) => item.category));
  return Array.from(set);
});

const filteredItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return enrichedItems.value.filter((item) => {
    if (actorFilter.value !== 'all' && item.actor !== actorFilter.value) return false;
    if (categoryFilter.value !== 'all' && item.category !== categoryFilter.value) return false;
    if (kw) {
      const hay = `${item.actor} ${item.actionLabel} ${item.targetLabel} ${item.summary || ''}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
});

async function loadLookups() {
  try {
    const [vPage, uPage] = await Promise.all([
      adminManagement<Page<Village>>('/villages?page=1&pageSize=100').catch(() => null),
      adminManagement<Page<ManagedUser>>('/users?page=1&pageSize=100').catch(() => null),
    ]);
    if (vPage) {
      villageNames.value = Object.fromEntries(vPage.items.map((v) => [v.id, v.name]));
    }
    if (uPage) {
      userNames.value = Object.fromEntries(uPage.items.map((u) => [u.id, u.nickname]));
    }
  } catch {
    // Non-blocking name resolution
  }
}

async function load(nextPage = page.value) {
  loading.value = true;
  error.value = '';
  page.value = nextPage;
  try {
    data.value = await adminManagement<Page<RichAudit>>(
      `/audits?page=${nextPage}&pageSize=${pageSize}`,
    );
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

function openDetail(item: (typeof enrichedItems.value)[number]) {
  activeAudit.value = item;
  detailDrawerVisible.value = true;
}

onMounted(async () => {
  await Promise.all([loadLookups(), load(1)]);
});
</script>

<template>
  <div class="page-shell">
    <div class="page-header">
      <div>
        <h1 class="page-header__title">管理操作审计</h1>
        <p class="page-header__sub">全站联动记录乡村档案、资源维护、生态评价、质检修复与账号授权轨迹</p>
      </div>
      <div class="page-header__actions">
        <el-button type="primary" :icon="Refresh" :loading="loading" @click="load(page)">
          刷新记录
        </el-button>
      </div>
    </div>

    <section class="saas-card saas-card--padded">
      <div class="filter-bar audits-toolbar">
        <div class="filter-bar__left">
          <el-input
            v-model="keyword"
            placeholder="搜索操作人、业务动作或作用对象"
            :prefix-icon="Search"
            clearable
            style="width: 260px"
          />
          <el-select v-model="actorFilter" style="width: 150px" placeholder="操作人">
            <el-option label="全部操作人" value="all" />
            <el-option v-for="actor in actorOptions" :key="actor" :label="actor" :value="actor" />
          </el-select>
          <el-select v-model="categoryFilter" style="width: 155px" placeholder="业务模块">
            <el-option label="全部操作类型" value="all" />
            <el-option v-for="cat in categoryOptions" :key="cat" :label="cat" :value="cat" />
          </el-select>
        </div>

        <div class="filter-bar__right">
          <span v-if="data" class="audit-count tabular-nums">
            共 {{ data.total }} 条审计流水
          </span>
        </div>
      </div>

      <PageStatus
        :loading="loading"
        :error="error"
        :empty="!!data && !filteredItems.length"
        empty-text="暂无符合筛选条件的操作审计记录"
        @retry="load(page)"
      />

      <template v-if="data && !loading && !error && filteredItems.length">
        <el-table
          :data="filteredItems"
          style="width: 100%"
          row-class-name="audit-row"
          @row-click="openDetail"
        >
          <el-table-column label="流水编号" width="100">
            <template #default="{ row }">
              <span class="tabular-nums text-muted">#{{ row.id }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作人" width="135">
            <template #default="{ row }">
              <div class="actor-pill">
                <el-avatar :size="24" class="actor-pill__avatar">
                  {{ (row.actor || '管').slice(0, 1) }}
                </el-avatar>
                <span>{{ row.actor }}</span>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="业务动作" width="190">
            <template #default="{ row }">
              <el-tag :type="row.tagType" effect="light" round>
                {{ row.actionLabel }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="作用对象" min-width="220">
            <template #default="{ row }">
              <div class="target-cell">
                <strong>{{ row.targetLabel }}</strong>
                <span v-if="row.summary">{{ row.summary }}</span>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="业务模块" width="115">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" type="info">{{ row.category }}</el-tag>
            </template>
          </el-table-column>

          <el-table-column label="操作时间" width="160">
            <template #default="{ row }">
              <span class="tabular-nums text-muted">{{ formatDateTimeShort(row.createdAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="详情" width="96" align="right" fixed="right">
            <template #default="{ row }">
              <el-button type="primary" link :icon="View" @click.stop="openDetail(row)">
                详情
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <PagePager
          :page="page"
          :total="data.total"
          :page-size="pageSize"
          :busy="loading"
          @change="load"
        />
      </template>
    </section>

    <!-- Audit Detail Drawer -->
    <el-drawer
      v-model="detailDrawerVisible"
      title="操作审计变更详情"
      size="480px"
      destroy-on-close
    >
      <div v-if="activeAudit" class="audit-detail">
        <div class="audit-detail__card">
          <el-descriptions :column="1" border>
            <el-descriptions-item label="流水编号">
              <span class="tabular-nums">#{{ activeAudit.id }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="操作人">
              {{ activeAudit.actor }}
            </el-descriptions-item>
            <el-descriptions-item label="业务动作">
              <el-tag
                :type="translateAuditAction(activeAudit.action).tagType"
                effect="light"
                round
              >
                {{ translateAuditAction(activeAudit.action).label }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="所属模块">
              {{ translateAuditAction(activeAudit.action).category }}
            </el-descriptions-item>
            <el-descriptions-item label="作用对象">
              {{
                formatAuditTarget(
                  activeAudit.entityType,
                  activeAudit.entityId,
                  { villages: villageNames, users: userNames },
                  activeAudit.targetName,
                )
              }}
            </el-descriptions-item>
            <el-descriptions-item label="记录时间">
              <span class="tabular-nums">{{ formatDateTimeShort(activeAudit.createdAt) }}</span>
            </el-descriptions-item>
          </el-descriptions>
        </div>

        <div class="audit-detail__card">
          <h4>操作摘要</h4>
          <p class="audit-summary-copy">
            {{
              activeAudit.summary ||
              `${activeAudit.actor} 对 ${formatAuditTarget(
                activeAudit.entityType,
                activeAudit.entityId,
                { villages: villageNames, users: userNames },
                activeAudit.targetName,
              )} 执行了「${translateAuditAction(activeAudit.action).label}」操作。`
            }}
          </p>
        </div>

        <div v-if="activeAudit.changes?.length" class="audit-detail__card">
          <h4>关键字段变更明细</h4>
          <el-table :data="activeAudit.changes" size="small" border>
            <el-table-column prop="field" label="变更项" width="120" />
            <el-table-column label="变更前">
              <template #default="{ row }">
                <span class="text-muted">{{ row.before || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="after" label="变更后" />
          </el-table>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.audits-toolbar {
  margin-bottom: 18px;
}

.audit-count {
  font-size: 13px;
  color: var(--eco-text-muted);
}

.actor-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
}

.actor-pill__avatar {
  background: var(--eco-forest-100);
  color: var(--eco-forest-800);
  font-size: 12px;
  font-weight: 600;
}

.target-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.target-cell strong {
  font-size: 13.5px;
  color: var(--eco-text-primary);
}

.target-cell span {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.text-muted {
  color: var(--eco-text-muted);
  font-size: 12.5px;
}

:deep(.audit-row) {
  cursor: pointer;
}

.audit-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.audit-detail__card {
  padding: 16px;
  background: #ffffff;
  border: 1px solid var(--eco-border);
  border-radius: 10px;
}

.audit-detail__card h4 {
  margin: 0 0 10px;
  font-size: 14px;
  color: var(--eco-text-primary);
}

.audit-summary-copy {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--eco-text-secondary);
}
</style>
