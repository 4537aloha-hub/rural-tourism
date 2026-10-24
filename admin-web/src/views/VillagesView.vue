<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { management, errorMessage, queryString } from '../api/client';
import { useSessionStore } from '../stores/session';
import { dateTime, type Page, type Village } from '../types/admin';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';
const session = useSessionStore(),
  keyword = ref(''),
  status = ref(''),
  page = ref(1),
  data = ref<Page<Village> | null>(null),
  loading = ref(true),
  error = ref('');
async function load(nextPage = page.value) {
  page.value = nextPage;
  loading.value = true;
  error.value = '';
  try {
    data.value = await management<Page<Village>>(
      `/villages?${queryString({ page: nextPage, pageSize: 10, keyword: keyword.value, ...(status.value ? { status: status.value } : {}) })}`,
    );
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
onMounted(() => load());
</script>
<template>
  <div class="page-heading">
    <div>
      <p class="eyebrow">资料管理</p>
      <h1>乡村与旅游资源</h1>
      <p class="muted">维护基础资料、景点、民宿、美食与评价记录</p>
    </div>
    <RouterLink v-if="session.isSystem" class="button primary" to="/villages/new"
      >＋ 新建乡村</RouterLink
    >
  </div>
  <section class="panel">
    <form class="toolbar" @submit.prevent="load(1)">
      <label class="search-field"
        ><span class="sr-only">搜索乡村</span
        ><input v-model="keyword" placeholder="搜索乡村名称或地址" maxlength="100" /></label
      ><label
        ><span class="sr-only">乡村状态</span
        ><select v-model="status">
          <option value="">全部状态</option>
          <option value="active">已启用</option>
          <option value="disabled">已停用</option>
        </select></label
      ><button :disabled="loading">查询</button>
    </form>
    <PageStatus
      :loading="loading"
      :error="error"
      :empty="!!data && !data.items.length"
      @retry="load()"
    />
    <template v-if="data && !loading && !error"
      ><div v-if="data.items.length" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>乡村</th>
              <th>地址</th>
              <th>人均费用</th>
              <th>状态</th>
              <th>更新时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="village in data.items" :key="village.id">
              <td>
                <b>{{ village.name }}</b
                ><small>{{ village.subtitle }}</small>
              </td>
              <td>{{ village.address }}</td>
              <td>
                {{
                  village.averageCost === null
                    ? '费用待核实'
                    : '¥ ' + village.averageCost.toFixed(2)
                }}
              </td>
              <td>
                <span class="badge" :class="{ disabled: village.status === 'disabled' }">{{
                  village.status === 'active' ? '已启用' : '已停用'
                }}</span>
              </td>
              <td>{{ dateTime(village.updatedAt) }}</td>
              <td><RouterLink :to="`/villages/${village.id}`">维护资料 →</RouterLink></td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagePager :page="page" :total="data.total" :page-size="10" @change="load"
    /></template>
  </section>
</template>
