<script setup lang="ts">
import { reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Edit, Delete } from '@element-plus/icons-vue';
import { adminManagement, errorMessage } from '../api/service';
import {
  resourceNames,
  type Resource,
  type ResourceForm,
  type ResourceKind,
} from '../types/admin';
import { previewSession } from '../api/previewData';

const props = defineProps<{
  villageId: number;
  resources: Record<ResourceKind, Resource[]>;
  disabled: boolean;
}>();

const emit = defineEmits<{ saved: [] }>();

const kind = ref<ResourceKind>('scenic-spots');
const drawerVisible = ref(false);
const editingId = ref<number | null>(null);
const busy = ref(false);
const togglingId = ref<number | null>(null);

const form = reactive<ResourceForm>({
  name: '',
  description: '',
  price: 0,
  unit: '元 / 人',
  status: 'active',
});

function defaultUnit(k: ResourceKind) {
  if (k === 'homestays') return '元 / 晚';
  if (k === 'foods') return '元 / 份';
  return '元 / 人';
}

function openDrawer(item?: Resource) {
  editingId.value = item?.id ?? null;
  Object.assign(
    form,
    item
      ? {
          name: item.name,
          description: item.description,
          price: item.price,
          unit: item.unit,
          status: item.status,
        }
      : {
          name: '',
          description: '',
          price: 0,
          unit: defaultUnit(kind.value),
          status: 'active',
        },
  );
  drawerVisible.value = true;
}

async function save() {
  if (!form.name.trim()) {
    ElMessage.warning(`请填写${resourceNames[kind.value]}名称`);
    return;
  }
  busy.value = true;
  try {
    await adminManagement(
      `/villages/${props.villageId}/${kind.value}${editingId.value === null ? '' : `/${editingId.value}`}`,
      editingId.value === null ? 'POST' : 'PUT',
      { ...form },
    );
    drawerVisible.value = false;
    ElMessage.success(`${resourceNames[kind.value]}已保存`);
    emit('saved');
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

async function toggleStatus(item: Resource, nextActive: boolean) {
  togglingId.value = item.id;
  try {
    await adminManagement(`/villages/${props.villageId}/${kind.value}/${item.id}`, 'PUT', {
      name: item.name,
      description: item.description,
      price: item.price,
      unit: item.unit,
      status: nextActive ? 'active' : 'disabled',
    });
    ElMessage.success(`「${item.name}」已${nextActive ? '上架' : '下架'}`);
    emit('saved');
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    togglingId.value = null;
  }
}

async function removeItem(item: Resource) {
  try {
    await ElMessageBox.confirm(
      previewSession.isEnabled()
        ? `确认删除「${item.name}」？删除后将从当前乡村资源列表中移除。`
        : `确认下架并归档「${item.name}」？历史资料将保留，游客端不再展示。`,
      '移除资源确认',
      { confirmButtonText: '确认', cancelButtonText: '取消', type: 'warning' },
    );
  } catch {
    return;
  }

  busy.value = true;
  try {
    if (previewSession.isEnabled()) {
      await adminManagement(`/villages/${props.villageId}/${kind.value}/${item.id}`, 'DELETE');
      ElMessage.success(`已删除「${item.name}」`);
    } else {
      await adminManagement(`/villages/${props.villageId}/${kind.value}/${item.id}`, 'PUT', {
        name: item.name,
        description: item.description,
        price: item.price,
        unit: item.unit,
        status: 'disabled',
      });
      ElMessage.success(`已下架「${item.name}」`);
    }
    emit('saved');
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="resource-panel">
    <div class="filter-bar resource-bar">
      <el-radio-group v-model="kind">
        <el-radio-button v-for="(label, key) in resourceNames" :key="key" :value="key">
          {{ label }} ({{ resources[key].length }})
        </el-radio-button>
      </el-radio-group>

      <el-button type="primary" :icon="Plus" :disabled="disabled || busy" @click="openDrawer()">
        新增{{ resourceNames[kind] }}
      </el-button>
    </div>

    <el-alert
      v-if="disabled"
      title="当前乡村处于停用状态，请先在基础资料中启用乡村后再新增或调整资源。"
      type="warning"
      show-icon
      :closable="false"
      class="disabled-banner"
    />

    <el-table
      :data="resources[kind]"
      style="width: 100%"
      :empty-text="`暂无${resourceNames[kind]}资源，点击右上角即可新增`"
    >
      <el-table-column label="名称与亮点介绍" min-width="280">
        <template #default="{ row }">
          <div class="res-name">
            <strong>{{ row.name }}</strong>
            <span>{{ row.description || '暂未补充资源说明' }}</span>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="参考价格" width="160" align="right">
        <template #default="{ row }">
          <div class="res-price tabular-nums">
            <strong>{{ row.price === 0 ? '免费' : `¥ ${row.price.toFixed(2)}` }}</strong>
            <small>{{ row.unit }}</small>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="上下架状态" width="120" align="center">
        <template #default="{ row }">
          <el-switch
            :model-value="row.status === 'active'"
            :disabled="disabled || busy"
            :loading="togglingId === row.id"
            inline-prompt
            active-text="上架"
            inactive-text="下架"
            @change="toggleStatus(row, Boolean($event))"
          />
        </template>
      </el-table-column>

      <el-table-column label="操作" width="140" align="right">
        <template #default="{ row }">
          <el-button
            type="primary"
            link
            :icon="Edit"
            :disabled="disabled || busy"
            @click="openDrawer(row)"
          >
            编辑
          </el-button>
          <el-button
            type="danger"
            link
            :icon="Delete"
            :disabled="disabled || busy"
            @click="removeItem(row)"
          >
            移除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer
      v-model="drawerVisible"
      :title="`${editingId === null ? '新增' : '编辑'}${resourceNames[kind]}`"
      size="460px"
      destroy-on-close
    >
      <el-form label-position="top">
        <el-form-item :label="`${resourceNames[kind]}名称`" required>
          <el-input v-model="form.name" placeholder="请输入名称" maxlength="100" />
        </el-form-item>

        <div class="drawer-grid-2">
          <el-form-item label="参考价格（元）" required>
            <el-input-number
              v-model="form.price"
              :min="0"
              :max="999999"
              :precision="2"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="计价单位" required>
            <el-input v-model="form.unit" placeholder="例如：元 / 人" maxlength="60" />
          </el-form-item>
        </div>

        <el-form-item label="上架状态">
          <el-radio-group v-model="form.status">
            <el-radio value="active">立即上架</el-radio>
            <el-radio value="disabled">暂存下架</el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="资源介绍">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="5"
            placeholder="补充亮点特色、体验项目、配套设施等游客关心的内容"
            maxlength="2000"
            show-word-limit
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="drawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="busy" @click="save">保存{{ resourceNames[kind] }}</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.resource-bar {
  margin-bottom: 16px;
}

.disabled-banner {
  margin-bottom: 16px;
}

.res-name {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.res-name strong {
  color: var(--eco-text-primary);
  font-weight: 600;
}

.res-name span {
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.res-price {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.res-price strong {
  color: var(--eco-forest-700);
}

.res-price small {
  font-size: 11.5px;
  color: var(--eco-text-muted);
}

.drawer-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
</style>
