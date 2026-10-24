<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { management, errorMessage } from '../api/client';
import { resourceNames, type Resource, type ResourceKind, type ResourceForm } from '../types/admin';
const props = defineProps<{
  villageId: number;
  resources: Record<ResourceKind, Resource[]>;
  disabled: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const kind = ref<ResourceKind>('scenic-spots'),
  editing = ref<number | null | undefined>(undefined),
  busy = ref(false),
  error = ref(''),
  notice = ref('');
const form = reactive<ResourceForm>({
  name: '',
  description: '',
  price: 0,
  unit: '元 / 人',
  status: 'active',
});
watch(kind, () => {
  editing.value = undefined;
  error.value = '';
  notice.value = '';
});
function edit(item?: Resource) {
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
      : { name: '', description: '', price: 0, unit: '元 / 人', status: 'active' },
  );
  editing.value = item?.id ?? null;
  error.value = '';
  notice.value = '';
}
async function save() {
  busy.value = true;
  error.value = '';
  try {
    await management(
      `/villages/${props.villageId}/${kind.value}${editing.value === null ? '' : `/${editing.value}`}`,
      editing.value === null ? 'POST' : 'PUT',
      { ...form },
    );
    editing.value = undefined;
    notice.value = '资源已保存';
    emit('saved');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function toggle(item: Resource) {
  if (!window.confirm(`确认${item.status === 'active' ? '停用' : '启用'}「${item.name}」？`))
    return;
  busy.value = true;
  error.value = '';
  try {
    await management(`/villages/${props.villageId}/${kind.value}/${item.id}`, 'PUT', {
      name: item.name,
      description: item.description,
      price: item.price,
      unit: item.unit,
      status: item.status === 'active' ? 'disabled' : 'active',
    });
    notice.value = '资源状态已更新';
    emit('saved');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="panel-heading">
    <div class="tabs compact">
      <button
        v-for="(name, key) in resourceNames"
        :key="key"
        :class="{ selected: kind === key }"
        :disabled="busy"
        @click="kind = key"
      >
        {{ name }}
      </button>
    </div>
    <button class="primary" :disabled="disabled || busy" @click="edit()">
      ＋ 新建{{ resourceNames[kind] }}
    </button>
  </div>
  <p v-if="disabled" class="notice">乡村已停用，请先启用乡村再维护资源。</p>
  <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <form v-if="editing !== undefined" class="inset-form" @submit.prevent="save">
    <h3>{{ editing === null ? '新建' : '编辑' }}{{ resourceNames[kind] }}</h3>
    <fieldset :disabled="busy || disabled">
      <div class="form-grid">
        <label>名称<input v-model="form.name" required maxlength="100" /></label
        ><label
          >单价（元）<input
            v-model.number="form.price"
            type="number"
            required
            min="0"
            max="9999999.99"
            step="0.01" /></label
        ><label>计价单位<input v-model="form.unit" required maxlength="100" /></label
        ><label
          >状态<select v-model="form.status">
            <option value="active">已启用</option>
            <option value="disabled">已停用</option>
          </select></label
        ><label class="span-all"
          >介绍<textarea v-model="form.description" rows="3" maxlength="5000"></textarea>
        </label>
      </div>
      <div class="form-actions">
        <button class="primary">保存资源</button
        ><button type="button" @click="editing = undefined">取消</button>
      </div>
    </fieldset>
  </form>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>名称与简介</th>
          <th>价格</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in resources[kind]" :key="item.id">
          <td>
            <b>{{ item.name }}</b
            ><small class="description-cell">{{ item.description }}</small>
          </td>
          <td>
            ¥ {{ item.price.toFixed(2) }}<small>{{ item.unit }}</small>
          </td>
          <td>
            <span class="badge" :class="{ disabled: item.status === 'disabled' }">{{
              item.status === 'active' ? '已启用' : '已停用'
            }}</span>
          </td>
          <td>
            <div class="row-actions">
              <button :disabled="disabled || busy" @click="edit(item)">编辑</button
              ><button :disabled="disabled || busy" @click="toggle(item)">
                {{ item.status === 'active' ? '停用' : '启用' }}
              </button>
            </div>
          </td>
        </tr>
        <tr v-if="!resources[kind].length">
          <td colspan="4" class="state-box">暂无{{ resourceNames[kind] }}，可新建资源。</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
