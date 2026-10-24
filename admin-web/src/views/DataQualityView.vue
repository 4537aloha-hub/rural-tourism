<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { management, errorMessage, queryString } from '../api/client';
import { dateTime } from '../types/admin';
import { qualityStateNames, qualityTypeNames, type QualityResponse } from '../types/dataQuality';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';
import SourceReviewPanel from '../components/SourceReviewPanel.vue';
import { reviewStatusNames } from '../types/provenanceReview';
import { useSessionStore } from '../stores/session';

const data = ref<QualityResponse | null>(null),
  loading = ref(true),
  error = ref('');
const reviewing = ref<number | null>(null),
  session = useSessionStore();
const villageId = ref(''),
  kind = ref('real'),
  problemType = ref('all'),
  checkStatus = ref('all');
let requestId = 0;
async function load(page = 1) {
  const current = ++requestId;
  loading.value = true;
  error.value = '';
  try {
    const result = await management<QualityResponse>(
      `/data-quality?${queryString({
        kind: kind.value,
        problemType: problemType.value,
        checkStatus: checkStatus.value,
        page,
        pageSize: 10,
        ...(villageId.value ? { villageId: villageId.value } : {}),
      })}`,
    );
    if (current === requestId) data.value = result;
  } catch (e) {
    if (current === requestId) error.value = errorMessage(e);
  } finally {
    if (current === requestId) loading.value = false;
  }
}
onMounted(() => load());
</script>
<template>
  <div class="page-heading">
    <div>
      <p class="eyebrow">资料维护待办</p>
      <h1>数据质量管理</h1>
      <p class="muted">质量检查只读；来源审核通过独立操作提交，不自动补值或重算评分。</p>
    </div>
    <button :disabled="loading" @click="load(data?.page ?? 1)">刷新数据</button>
  </div>
  <section class="panel">
    <form class="toolbar" @submit.prevent="load(1)">
      <label
        >资料类别<select v-model="kind">
          <option value="real">真实乡村</option>
          <option value="demo">演示乡村</option>
          <option value="all">分别查看全部</option>
        </select></label
      >
      <label
        >乡村<select v-model="villageId">
          <option value="">全部授权乡村</option>
          <option
            v-for="village in data?.villages ?? []"
            :key="village.id"
            :value="String(village.id)"
          >
            {{ village.name }} #{{ village.id }} · {{ village.kind === 'real' ? '真实' : '演示' }}
          </option>
        </select></label
      >
      <label
        >问题类型<select v-model="problemType">
          <option value="all">全部检查项</option>
          <option v-for="(label, value) in qualityTypeNames" :key="value" :value="value">
            {{ label }}
          </option>
        </select></label
      >
      <label
        >处理状态<select v-model="checkStatus">
          <option value="all">全部状态</option>
          <option v-for="(label, value) in qualityStateNames" :key="value" :value="value">
            {{ label }}
          </option>
        </select></label
      >
      <button :disabled="loading">查询</button>
    </form>
    <PageStatus :loading="loading" :error="error" @retry="load(data?.page ?? 1)" />
    <template v-if="data && !loading && !error">
      <p class="muted">
        汇总按授权范围及乡村筛选计算，不随类别、问题类型及处理状态筛选改变；问题数不含“已核实”和“不适用”。
      </p>
      <div class="metric-grid">
        <section v-for="group in ['real', 'demo'] as const" :key="group" class="metric-card">
          <p>{{ group === 'real' ? '真实乡村' : '演示乡村（单独统计）' }}</p>
          <strong>{{ data.summary[group].issues }}<small> 项待处理</small></strong>
          <span
            >{{ data.summary[group].villages }} 个乡村 · 字段缺失
            {{ data.summary[group].byStatus.missing }} · 来源待审核
            {{ data.summary[group].byStatus['pending-review'] }} · 数据不完整
            {{ data.summary[group].byStatus.incomplete }}</span
          >
        </section>
      </div>
      <PageStatus :empty="!data.items.length" />
      <div v-if="data.items.length" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>乡村</th>
              <th>缺失字段及核实待办</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="village in data.items" :key="village.id">
              <td>
                <b>{{ village.name }} #{{ village.id }}</b
                ><small>{{ village.address }}</small
                ><span class="badge">{{ village.kind === 'real' ? '真实资料' : '演示资料' }}</span>
                <small v-if="village.kind === 'real'"
                  >来源审核：{{ reviewStatusNames[village.reviewStatus ?? 'pending'] }}</small
                >
              </td>
              <td>
                <ul class="quality-checks">
                  <li v-for="check in village.checks" :key="check.key">
                    <span
                      class="badge"
                      :class="{
                        disabled: check.state === 'missing' || check.state === 'incomplete',
                      }"
                      >{{ qualityStateNames[check.state] }}</span
                    >
                    <b>{{ qualityTypeNames[check.type] }}</b>
                    <p>{{ check.message }}</p>
                    <small>字段：{{ check.fields.join('、') }}</small>
                    <small v-if="check.reviewStatus"
                      >来源审核：{{ reviewStatusNames[check.reviewStatus] }}</small
                    >
                  </li>
                </ul>
              </td>
              <td>
                <RouterLink :to="`/villages/${village.id}`">维护资料 →</RouterLink
                ><button v-if="village.kind === 'real'" @click="reviewing = village.id">
                  {{ session.isSystem ? '审核来源与历史' : '查看来源与审核历史' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagePager
        :page="data.page"
        :total="data.total"
        :page-size="data.pageSize"
        :busy="loading"
        @change="load"
      />
      <p class="muted">
        生成时间：{{
          dateTime(data.generatedAt)
        }}。已核实仅表示现有来源记录有效；不替代人工事实、坐标位置或逐图授权核查。
      </p>
    </template>
  </section>
  <SourceReviewPanel
    v-if="reviewing !== null"
    :key="reviewing"
    :village-id="reviewing"
    @close="reviewing = null"
    @saved="load(data?.page ?? 1)"
  />
</template>
<style scoped>
.quality-checks {
  margin: 0;
  padding-left: 1.2rem;
  min-width: 20rem;
}
.quality-checks li + li {
  margin-top: 1rem;
}
.quality-checks p {
  margin: 0.35rem 0;
}
.quality-checks .badge {
  margin-right: 0.5rem;
}
.toolbar label {
  display: grid;
  gap: 0.35rem;
}
</style>
