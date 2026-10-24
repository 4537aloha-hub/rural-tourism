<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { management, errorMessage } from '../api/client';
import { dateTime, type Page, type Audit } from '../types/admin';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';
const data = ref<Page<Audit> | null>(null),
  page = ref(1),
  loading = ref(true),
  error = ref('');
const actions: Record<string, string> = {
  'village.save': '保存乡村',
  'village.update': '更新乡村',
  'resource.save': '保存资源',
  'resource.update': '更新资源',
  'user.create': '创建管理员',
  'user.status': '变更账号状态',
  'grant.add': '增加乡村授权',
  'grant.remove': '撤销乡村授权',
  'environment.record': '录入生态评价',
  'environment.recalculate': '追加生态重算',
  'resource.evaluate': '录入资源评价',
};
async function load(nextPage = page.value) {
  loading.value = true;
  error.value = '';
  page.value = nextPage;
  try {
    data.value = await management<Page<Audit>>(`/audits?page=${nextPage}&pageSize=20`);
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
      <p class="eyebrow">操作追溯</p>
      <h1>管理操作审计</h1>
      <p class="muted">查看管理写入的操作人、对象与时间</p>
    </div>
    <button :disabled="loading" @click="load()">刷新记录</button>
  </div>
  <section class="panel">
    <PageStatus
      :loading="loading"
      :error="error"
      :empty="!!data && !data.items.length"
      @retry="load()"
    /><template v-if="data && !loading && !error"
      ><div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>编号</th>
              <th>操作人</th>
              <th>操作</th>
              <th>对象</th>
              <th>时间</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in data.items" :key="item.id">
              <td>#{{ item.id }}</td>
              <td>{{ item.actor }}</td>
              <td>{{ actions[item.action] || item.action }}</td>
              <td>{{ item.entityType }} #{{ item.entityId }}</td>
              <td>{{ dateTime(item.createdAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagePager :page="page" :total="data.total" :page-size="20" @change="load"
    /></template>
  </section>
</template>
