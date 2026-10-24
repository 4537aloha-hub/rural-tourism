<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { management, errorMessage } from '../api/client';
import { useSessionStore } from '../stores/session';
import { displayScore, dateTime, sourceNames, type Statistics } from '../types/admin';
import PageStatus from '../components/PageStatus.vue';
const data = ref<Statistics | null>(null),
  loading = ref(true),
  error = ref(''),
  session = useSessionStore();
const cards = computed(() =>
  data.value
    ? [
        {
          label: '管理乡村',
          value: data.value.summary.villages,
          note: `已启用 ${data.value.summary.activeVillages} 个`,
        },
        { label: '在用旅游资源', value: data.value.summary.resources, note: '景点 · 民宿 · 美食' },
        {
          label: '生态资料完整',
          value: data.value.summary.completeEnvironment,
          note: '启用乡村的最新评价',
        },
        { label: '收藏记录', value: data.value.summary.favorites, note: '当前有效收藏关系' },
      ]
    : [],
);
async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await management<Statistics>('/statistics');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
onMounted(load);
</script>
<template>
  <div class="page-heading">
    <div>
      <p class="eyebrow">工作概览</p>
      <h1>乡村发展，数据有迹可循</h1>
      <p class="muted">
        {{
          session.isSystem
            ? '查看全部乡村的旅游资源与生态资料'
            : '查看获授权乡村的旅游资源与生态资料'
        }}
      </p>
    </div>
    <button :disabled="loading" @click="load">刷新数据</button>
  </div>
  <PageStatus :loading="loading" :error="error" @retry="load" />
  <template v-if="data && !loading && !error"
    ><div class="metric-grid">
      <section v-for="card in cards" :key="card.label" class="metric-card">
        <p>{{ card.label }}</p>
        <strong>{{ card.value }}<small>条 / 个</small></strong
        ><span>{{ card.note }}</span>
      </section>
    </div>
    <section class="panel">
      <div class="panel-heading">
        <div>
          <h2>乡村评价与资源分布</h2>
          <p class="muted">最新生态分数与当前旅游资源评价；缺失值不计为零分。</p>
        </div>
        <span class="badge">{{ data.scope === 'all' ? '全部乡村' : '授权范围' }}</span>
      </div>
      <PageStatus :empty="!data.items.length" />
      <div v-if="data.items.length" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>乡村</th>
              <th>生态环境</th>
              <th>旅游资源</th>
              <th>景点 / 民宿 / 美食</th>
              <th>收藏</th>
              <th>推荐结果出现次数</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in data.items" :key="item.id">
              <td>
                <RouterLink :to="`/villages/${item.id}`">{{ item.name }}</RouterLink
                ><small
                  >{{ sourceNames[item.environment.sourceType] }} ·
                  {{ item.environment.recordDate || '未录入' }}</small
                >
              </td>
              <td>
                <div class="score-cell">
                  <b>{{ displayScore(item.environment.totalScore) }}</b>
                  <div class="score-track">
                    <span :style="{ width: `${item.environment.totalScore ?? 0}%` }"></span>
                  </div>
                </div>
              </td>
              <td>
                {{ item.resourceScorePending ? '待录入' : displayScore(item.tourismScore)
                }}<small>{{ sourceNames[item.sourceType] }}</small>
              </td>
              <td>
                {{ item.counts['scenic-spots'] }} / {{ item.counts.homestays }} /
                {{ item.counts.foods }}
              </td>
              <td>{{ item.favorites }}</td>
              <td>{{ item.recommendations }}</td>
              <td>
                <span class="badge" :class="{ disabled: item.status === 'disabled' }">{{
                  item.status === 'active' ? '已启用' : '已停用'
                }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <div class="notice">
      {{ data.notice }}
      <p>
        统计生成时间：{{ dateTime(data.generatedAt)
        }}<template v-if="data.summary.users !== null">
          · 用户总数 {{ data.summary.users }}</template
        >
        · 已保存推荐结果 {{ data.summary.recommendations }} 条
      </p>
    </div></template
  >
</template>
