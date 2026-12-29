<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  Plus,
  Search,
  Refresh,
  UserFilled,
  Key,
  Avatar,
  Lock,
  Setting,
} from '@element-plus/icons-vue';
import { adminApi, adminManagement, errorMessage, queryString } from '../api/service';
import {
  roleNames,
  type ManagedUser,
  type Page,
  type Role,
  type Village,
} from '../types/admin';
import { useSessionStore } from '../stores/session';
import { formatDateTimeShort, ROLE_TAG_TYPE } from '../utils/formatters';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';

const session = useSessionStore();

const data = ref<Page<ManagedUser> | null>(null);
const villages = ref<Village[]>([]);
const keyword = ref('');
const roleFilter = ref<'all' | Role>('all');
const statusFilter = ref<'all' | 'active' | 'disabled'>('all');
const page = ref(1);
const pageSize = 20;

const loading = ref(true);
const busy = ref(false);
const switchingId = ref<number | null>(null);
const error = ref('');

// Create Admin Dialog
const createDialogVisible = ref(false);
const createForm = reactive({
  username: '',
  nickname: '',
  role: 'village_admin' as 'village_admin' | 'system_admin',
  password: '',
});

// Assign Villages Drawer
const grantDrawerVisible = ref(false);
const grantTarget = ref<ManagedUser | null>(null);
const grantSelectedIds = ref<number[]>([]);
const grantSearch = ref('');
const grantSaving = ref(false);

const filteredUsers = computed(() => {
  const items = data.value?.items ?? [];
  return items.filter((u) => {
    if (roleFilter.value !== 'all' && u.role !== roleFilter.value) return false;
    if (statusFilter.value !== 'all' && u.status !== statusFilter.value) return false;
    return true;
  });
});

const summaryStats = computed(() => {
  const items = data.value?.items ?? [];
  const total = data.value?.total ?? 0;
  return [
    {
      label: '平台账号总数',
      value: total,
      unit: '个',
      foot: `当前页展示 ${items.length} 个账号`,
      icon: UserFilled,
      iconClass: '',
    },
    {
      label: '系统管理员',
      value: items.filter((u) => u.role === 'system_admin').length,
      unit: '位',
      foot: '拥有全域乡村与授权管理权限',
      icon: Key,
      iconClass: 'kpi-card__icon--amber',
    },
    {
      label: '乡村管理员',
      value: items.filter((u) => u.role === 'village_admin').length,
      unit: '位',
      foot: '按授权范围维护对应乡村档案',
      icon: Avatar,
      iconClass: 'kpi-card__icon--teal',
    },
    {
      label: '已停用账号',
      value: items.filter((u) => u.status === 'disabled').length,
      unit: '个',
      foot: '停用后将暂停后台登录访问',
      icon: Lock,
      iconClass: 'kpi-card__icon--rose',
    },
  ];
});

const selectableVillages = computed(() => {
  const kw = grantSearch.value.trim().toLowerCase();
  return villages.value.filter((v) => {
    if (!kw) return true;
    return v.name.toLowerCase().includes(kw) || v.address.toLowerCase().includes(kw);
  });
});

async function load(nextPage = page.value) {
  loading.value = true;
  error.value = '';
  page.value = nextPage;
  try {
    data.value = await adminManagement<Page<ManagedUser>>(
      `/users?${queryString({ page: nextPage, pageSize, keyword: keyword.value.trim() })}`,
    );
    const all: Village[] = [];
    let n = 1;
    let total = 1;
    while (all.length < total) {
      const result = await adminManagement<Page<Village>>(`/villages?page=${n++}&pageSize=100`);
      all.push(...result.items);
      total = result.total;
      if (!result.items.length) break;
    }
    villages.value = all;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

function openCreateDialog() {
  createForm.username = '';
  createForm.nickname = '';
  createForm.role = 'village_admin';
  createForm.password = '';
  createDialogVisible.value = true;
}

async function submitCreate() {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{2,63}$/.test(createForm.username.trim())) {
    ElMessage.warning('登录账号须以字母开头，长度为 3–64 位字母、数字、下划线或短横线');
    return;
  }
  if (!createForm.nickname.trim()) {
    ElMessage.warning('请填写管理员显示名称');
    return;
  }
  if (createForm.password.length < 12) {
    ElMessage.warning('初始密码长度至少 12 位，以保障管理账号安全');
    return;
  }

  if (createForm.role === 'system_admin') {
    try {
      await ElMessageBox.confirm(
        '系统管理员拥有全局乡村维护与账号授权权限，确认创建该角色账号吗？',
        '创建系统管理员确认',
        { confirmButtonText: '确认创建', cancelButtonText: '取消', type: 'warning' },
      );
    } catch {
      return;
    }
  }

  busy.value = true;
  try {
    await adminManagement('/users', 'POST', {
      username: createForm.username.trim(),
      nickname: createForm.nickname.trim(),
      role: createForm.role,
      password: createForm.password,
    });
    createDialogVisible.value = false;
    ElMessage.success('管理员账号创建成功，请将账号与初始密码安全交付本人');
    await load(1);
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

async function toggleUserStatus(user: ManagedUser, nextActive: boolean) {
  if (user.id === session.user?.id) {
    ElMessage.warning('当前登录账号不能执行停用操作');
    return;
  }
  try {
    await ElMessageBox.confirm(
      nextActive
        ? `确认重新启用「${user.nickname}」的登录与操作权限？`
        : `确认停用「${user.nickname}」？停用后该账号的现有会话将在下次请求时失效。`,
      nextActive ? '启用账号' : '停用账号',
      {
        confirmButtonText: nextActive ? '确认启用' : '确认停用',
        cancelButtonText: '取消',
        type: nextActive ? 'info' : 'warning',
      },
    );
  } catch {
    return;
  }

  switchingId.value = user.id;
  try {
    await adminApi(`/admin/users/${user.id}/status`, 'PUT', {
      status: nextActive ? 'active' : 'disabled',
    });
    ElMessage.success(`账号「${user.nickname}」已${nextActive ? '启用' : '停用'}`);
    await load(page.value);
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    switchingId.value = null;
  }
}

function openGrantDrawer(user: ManagedUser) {
  grantTarget.value = user;
  grantSelectedIds.value = user.villages.map((v) => v.id);
  grantSearch.value = '';
  grantDrawerVisible.value = true;
}

async function saveGrants() {
  if (!grantTarget.value) return;
  const user = grantTarget.value;
  const originalIds = new Set(user.villages.map((v) => v.id));
  const nextIds = new Set(grantSelectedIds.value);

  const toAdd = [...nextIds].filter((id) => !originalIds.has(id));
  const toRemove = [...originalIds].filter((id) => !nextIds.has(id));

  if (!toAdd.length && !toRemove.length) {
    grantDrawerVisible.value = false;
    return;
  }

  grantSaving.value = true;
  try {
    for (const vId of toAdd) {
      await adminApi(`/admin/villages/${vId}/administrators`, 'PUT', { userId: user.id });
    }
    for (const vId of toRemove) {
      await adminApi(`/admin/villages/${vId}/administrators/${user.id}`, 'DELETE');
    }
    ElMessage.success(
      `已更新「${user.nickname}」的乡村授权（新增 ${toAdd.length} 个，移除 ${toRemove.length} 个）`,
    );
    grantDrawerVisible.value = false;
    await load(page.value);
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    grantSaving.value = false;
  }
}

onMounted(() => load(1));
</script>

<template>
  <div class="page-shell">
    <div class="page-header">
      <div>
        <h1 class="page-header__title">用户与授权</h1>
        <p class="page-header__sub">统一管理后台管理员账号启停状态，并为乡村管理员按需分配管辖乡村</p>
      </div>
      <div class="page-header__actions">
        <el-button :icon="Refresh" :loading="loading" @click="load(page)">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreateDialog">创建管理员</el-button>
      </div>
    </div>

    <!-- Account Overview KPI Cards -->
    <section class="kpi-grid">
      <div v-for="card in summaryStats" :key="card.label" class="kpi-card">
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
      <div class="filter-bar users-toolbar">
        <div class="filter-bar__left">
          <el-input
            v-model="keyword"
            placeholder="搜索显示名称或登录账号"
            :prefix-icon="Search"
            clearable
            style="width: 240px"
            @keyup.enter="load(1)"
            @clear="load(1)"
          />
          <el-select v-model="roleFilter" style="width: 150px">
            <el-option label="全部角色" value="all" />
            <el-option label="系统管理员" value="system_admin" />
            <el-option label="乡村管理员" value="village_admin" />
            <el-option label="普通游客" value="tourist" />
          </el-select>
          <el-select v-model="statusFilter" style="width: 135px">
            <el-option label="全部状态" value="all" />
            <el-option label="已启用" value="active" />
            <el-option label="已停用" value="disabled" />
          </el-select>
          <el-button type="primary" plain :loading="loading" @click="load(1)">查询</el-button>
        </div>
      </div>

      <PageStatus
        :loading="loading"
        :error="error"
        :empty="!!data && !filteredUsers.length"
        empty-text="没有匹配当前筛选条件的账号"
        @retry="load(page)"
      />

      <template v-if="data && !loading && !error && filteredUsers.length">
        <el-table :data="filteredUsers" style="width: 100%">
          <el-table-column label="用户与登录账号" min-width="210">
            <template #default="{ row }">
              <div class="user-cell">
                <el-avatar :size="34" class="user-cell__avatar">
                  {{ (row.nickname || '用').slice(0, 1) }}
                </el-avatar>
                <div class="user-cell__meta">
                  <div class="user-cell__name-row">
                    <strong>{{ row.nickname }}</strong>
                    <el-tag
                      v-if="row.id === session.user?.id"
                      size="small"
                      type="success"
                      effect="plain"
                      round
                    >
                      当前账号
                    </el-tag>
                  </div>
                  <span>{{ row.username ? `账号：${row.username}` : '微信游客身份' }}</span>
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="角色" width="130">
            <template #default="{ row }">
              <el-tag :type="ROLE_TAG_TYPE[row.role as Role]" effect="light" round>
                {{ roleNames[row.role as Role] }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="授权管理乡村" min-width="260">
            <template #default="{ row }">
              <template v-if="row.role === 'village_admin'">
                <div v-if="row.villages.length" class="grant-tags">
                  <el-tag
                    v-for="v in row.villages"
                    :key="v.id"
                    size="small"
                    effect="plain"
                    type="success"
                  >
                    {{ v.name }}
                  </el-tag>
                </div>
                <span v-else class="text-muted">尚未分配乡村权限</span>
              </template>
              <span v-else-if="row.role === 'system_admin'" class="text-forest">
                全部乡村（全局权限）
              </span>
              <span v-else class="text-muted">不适用</span>
            </template>
          </el-table-column>

          <el-table-column label="账号状态" width="130" align="center">
            <template #default="{ row }">
              <el-tooltip
                v-if="row.id === session.user?.id"
                content="当前正在使用的管理员账号不可自行停用"
                placement="top"
              >
                <el-switch :model-value="row.status === 'active'" disabled inline-prompt active-text="启用" inactive-text="停用" />
              </el-tooltip>
              <el-switch
                v-else
                :model-value="row.status === 'active'"
                :loading="switchingId === row.id"
                inline-prompt
                active-text="启用"
                inactive-text="停用"
                @change="toggleUserStatus(row, Boolean($event))"
              />
            </template>
          </el-table-column>

          <el-table-column label="创建时间" width="150">
            <template #default="{ row }">
              <span class="tabular-nums text-muted">{{ formatDateTimeShort(row.createdAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="128" align="right" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="row.role === 'village_admin'"
                type="primary"
                link
                :icon="Setting"
                :disabled="row.status === 'disabled'"
                @click="openGrantDrawer(row)"
              >
                分配乡村
              </el-button>
              <span v-else class="text-muted">—</span>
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

    <!-- Create Admin Dialog -->
    <el-dialog
      v-model="createDialogVisible"
      title="创建管理员账号"
      width="480px"
      destroy-on-close
    >
      <el-form label-position="top">
        <el-form-item label="登录账号" required>
          <el-input
            v-model="createForm.username"
            placeholder="字母开头，3–64 位字母/数字/下划线/短横线"
            maxlength="64"
            autocomplete="off"
          />
        </el-form-item>
        <el-form-item label="显示名称" required>
          <el-input v-model="createForm.nickname" placeholder="例如：王青松" maxlength="50" />
        </el-form-item>
        <el-form-item label="管理员角色" required>
          <el-radio-group v-model="createForm.role">
            <el-radio value="village_admin" border>乡村管理员</el-radio>
            <el-radio value="system_admin" border>系统管理员</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="初始登录密码" required>
          <el-input
            v-model="createForm.password"
            type="password"
            show-password
            placeholder="请设置至少 12 位安全密码"
            maxlength="72"
            autocomplete="new-password"
          />
        </el-form-item>
      </el-form>
      <el-alert
        v-if="createForm.role === 'village_admin'"
        title="新建乡村管理员默认无乡村权限，创建完成后请在列表中点击「分配乡村」授予范围。"
        type="info"
        show-icon
        :closable="false"
      />
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="busy" @click="submitCreate">确认创建</el-button>
      </template>
    </el-dialog>

    <!-- Multi-select Village Grant Drawer -->
    <el-drawer
      v-model="grantDrawerVisible"
      :title="`分配授权乡村 · ${grantTarget?.nickname || ''}`"
      size="460px"
      destroy-on-close
    >
      <div v-if="grantTarget" class="grant-drawer">
        <div class="grant-drawer__summary">
          <span>当前已勾选 <strong class="tabular-nums">{{ grantSelectedIds.length }}</strong> 个乡村</span>
          <el-button
            v-if="grantSelectedIds.length"
            link
            type="danger"
            size="small"
            @click="grantSelectedIds = []"
          >
            清空全部
          </el-button>
        </div>

        <el-input
          v-model="grantSearch"
          placeholder="搜索乡村名称或地址"
          :prefix-icon="Search"
          clearable
          class="mb-12"
        />

        <el-checkbox-group v-model="grantSelectedIds" class="grant-checklist">
          <label
            v-for="v in selectableVillages"
            :key="v.id"
            class="grant-option"
            :class="{ 'grant-option--checked': grantSelectedIds.includes(v.id) }"
          >
            <el-checkbox :value="v.id" :disabled="v.status === 'disabled' && !grantSelectedIds.includes(v.id)">
              <div class="grant-option__info">
                <div class="grant-option__top">
                  <strong>{{ v.name }}</strong>
                  <el-tag
                    size="small"
                    :type="v.status === 'active' ? 'success' : 'info'"
                    effect="plain"
                  >
                    {{ v.status === 'active' ? '已启用' : '已停用' }}
                  </el-tag>
                </div>
                <span>{{ v.address }}</span>
              </div>
            </el-checkbox>
          </label>
        </el-checkbox-group>

        <el-empty v-if="!selectableVillages.length" description="没有匹配的乡村" :image-size="72" />
      </div>

      <template #footer>
        <el-button @click="grantDrawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="grantSaving" @click="saveGrants">
          保存授权变更
        </el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.users-toolbar {
  margin-bottom: 18px;
}

.user-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.user-cell__avatar {
  background: var(--eco-forest-100);
  color: var(--eco-forest-800);
  font-weight: 600;
  flex-shrink: 0;
}

.user-cell__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.user-cell__name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.user-cell__meta span {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.grant-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.text-muted {
  color: var(--eco-text-muted);
  font-size: 12.5px;
}

.text-forest {
  color: var(--eco-forest-700);
  font-size: 13px;
  font-weight: 500;
}

.grant-drawer__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--eco-forest-50);
  border: 1px solid #d5e6dc;
  font-size: 13px;
  margin-bottom: 14px;
}

.mb-12 {
  margin-bottom: 12px;
}

.grant-checklist {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.grant-option {
  display: block;
  padding: 12px 14px;
  border: 1px solid var(--eco-border);
  border-radius: 10px;
  background: #ffffff;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    background 0.16s ease;
}

.grant-option--checked {
  border-color: var(--eco-forest-600);
  background: var(--eco-forest-50);
}

.grant-option :deep(.el-checkbox) {
  width: 100%;
  height: auto;
  align-items: flex-start;
}

.grant-option :deep(.el-checkbox__label) {
  flex: 1;
  white-space: normal;
}

.grant-option__info {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.grant-option__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.grant-option__info span {
  font-size: 12px;
  color: var(--eco-text-muted);
}
</style>
