<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { api, management, errorMessage } from '../api/client';
import { scoreNames, type Rules } from '../types/admin';
import PageStatus from '../components/PageStatus.vue';
const rules = ref<Rules | null>(null),
  recommendation = ref<{ version: string; weights: Record<string, number> } | null>(null),
  loading = ref(true),
  error = ref('');
async function load() {
  loading.value = true;
  error.value = '';
  try {
    [rules.value, recommendation.value] = await Promise.all([
      api<Rules>('/environment/rules'),
      management<{ version: string; weights: Record<string, number> }>('/recommendation-rule'),
    ]);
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
      <p class="eyebrow">计算依据</p>
      <h1>评价与推荐规则</h1>
      <p class="muted">查看当前生效的权重、参考指标与版本</p>
    </div>
    <button :disabled="loading" @click="load">刷新规则</button>
  </div>
  <PageStatus :loading="loading" :error="error" @retry="load" />
  <template v-if="rules && recommendation && !loading && !error"
    ><p class="notice">
      {{ rules.raw.notice
      }}<br />规则由服务端配置并随版本发布；本页提供查询，历史评价保留原规则版本。
    </p>
    <div class="rules-grid">
      <section
        v-for="group in [
          {
            title: '推荐默认权重',
            version: recommendation.version,
            weights: recommendation.weights,
          },
          { title: '生态六项权重', version: rules.scores.version, weights: rules.weights },
          {
            title: '旅游资源八项权重',
            version: rules.resource.version,
            weights: rules.resource.weights,
          },
        ]"
        :key="group.title"
        class="panel"
      >
        <h2>{{ group.title }}</h2>
        <p class="rule-version">{{ group.version }}</p>
        <div v-for="(value, key) in group.weights" :key="key" class="weight-row">
          <span>{{ scoreNames[key] }}</span>
          <div class="score-track"><span :style="{ width: `${value * 100}%` }"></span></div>
          <b>{{ Math.round(value * 100) }}%</b>
        </div>
      </section>
    </div>
    <section class="panel">
      <h2>生态原始指标参考规则</h2>
      <p class="rule-version">{{ rules.raw.version }}</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>指标</th>
              <th>单位</th>
              <th>可录入范围</th>
              <th>方向</th>
              <th>满分参考值</th>
              <th>零分参考值</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(metric, key) in rules.raw.metrics" :key="key">
              <td>{{ metric.label }}</td>
              <td>{{ metric.unit }}</td>
              <td>{{ metric.minimum }}～{{ metric.maximum }}</td>
              <td>{{ metric.direction === 'higher' ? '越高越好' : '越低越好' }}</td>
              <td>{{ metric.best }}</td>
              <td>{{ metric.worst }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted">
        原始值依据上述参考线性归一化，结果限制在
        0～100；缺失项导致总分暂不可用。推荐自定义权重保留偏好 30%，其余五项归一化分配
        70%；距离仅用于过滤与排序。
      </p>
    </section></template
  >
</template>
