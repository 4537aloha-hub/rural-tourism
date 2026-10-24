<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue';
import { api, errorMessage } from '../api/client';
import {
  scoreNames,
  displayScore,
  sourceNames,
  type Rules,
  type EnvironmentScore,
  type ResourceEvaluation,
  type Page,
} from '../types/admin';
import PageStatus from './PageStatus.vue';
import PagePager from './PagePager.vue';
const props = defineProps<{
  villageId: number;
  disabled: boolean;
  history: Page<EnvironmentScore>;
  resource: ResourceEvaluation | null;
  historyPage: number;
}>();
const emit = defineEmits<{ saved: []; page: [page: number] }>();
const rules = ref<Rules | null>(null),
  loading = ref(true),
  error = ref(''),
  busy = ref(false),
  notice = ref('');
const type = ref<'raw' | 'scores' | 'resource'>('raw');
const date = ref(new Date().toISOString().slice(0, 10)),
  sourceType = ref('manual'),
  source = ref('');
const values = reactive<Record<string, number | ''>>({});
const fields = computed(() =>
  !rules.value
    ? []
    : type.value === 'raw'
      ? Object.entries(rules.value.raw.metrics).map(([key, r]) => ({
          key,
          label: r.label,
          unit: r.unit,
          min: r.minimum,
          max: r.maximum,
          weight: rules.value!.weights[r.dimension],
        }))
      : Object.entries(
          type.value === 'resource' ? rules.value.resource.weights : rules.value.weights,
        ).map(([key, weight]) => ({
          key,
          label: scoreNames[key],
          unit: '分',
          min: 0,
          max: 100,
          weight,
        })),
);
async function loadRules() {
  loading.value = true;
  error.value = '';
  try {
    rules.value = await api<Rules>('/environment/rules');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
function changeType(next: 'raw' | 'scores' | 'resource') {
  type.value = next;
  notice.value = '';
  error.value = '';
}
async function save() {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    const scores = Object.fromEntries(
      fields.value.map((f) => [
        f.key,
        values[f.key] === '' || values[f.key] === undefined ? null : values[f.key],
      ]),
    );
    const provenance = {
      recordDate: date.value,
      sourceType: sourceType.value,
      source: source.value,
    };
    if (type.value === 'resource') {
      const result = await api<{ recordedId: number; current: ResourceEvaluation }>(
        `/admin/villages/${props.villageId}/resource-evaluation`,
        'POST',
        { ...provenance, scores },
      );
      notice.value = `旅游资源评价已记录（#${result.recordedId}），当前最新总分 ${displayScore(result.current.totalScore)}`;
    } else {
      const input =
        type.value === 'raw'
          ? {
              ...provenance,
              mode: 'raw',
              metrics: Object.fromEntries(
                fields.value.map((f) => [f.key, { value: scores[f.key], unit: f.unit }]),
              ),
            }
          : { ...provenance, mode: 'scores', scores };
      const result = await api<EnvironmentScore>(
        `/admin/villages/${props.villageId}/environment`,
        'POST',
        input,
      );
      notice.value = `生态评价已记录（#${result.id}），${result.totalScore === null ? '资料不足，请补齐六项数据' : `总分 ${displayScore(result.totalScore)} · ${result.level}`}`;
    }
    for (const key of Object.keys(values)) delete values[key];
    source.value = '';
    emit('saved');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function recalculate(item: EnvironmentScore) {
  if (!rules.value || !window.confirm(`确认依据原始记录 #${item.rawDataId} 追加一条重算评价？`))
    return;
  busy.value = true;
  error.value = '';
  try {
    await api(
      `/admin/villages/${props.villageId}/environment/${item.rawDataId}/recalculate`,
      'POST',
      { ruleVersion: rules.value.raw.version },
    );
    notice.value = '已追加重算记录，原评价保留';
    emit('saved');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(loadRules);
</script>
<template>
  <PageStatus :loading="loading" :error="!rules ? error : ''" @retry="loadRules" />
  <template v-if="rules && !loading"
    ><h2>录入评价</h2>
    <p class="notice">
      {{ rules.raw.notice
      }}<br />评价保留来源和规则版本。缺失数据请留空，不用零分代替；八项旅游资源分数须全部填写。
    </p>
    <div class="tabs compact">
      <button :class="{ selected: type === 'raw' }" :disabled="busy" @click="changeType('raw')">
        生态原始指标</button
      ><button
        :class="{ selected: type === 'scores' }"
        :disabled="busy"
        @click="changeType('scores')"
      >
        生态六项分数</button
      ><button
        :class="{ selected: type === 'resource' }"
        :disabled="busy"
        @click="changeType('resource')"
      >
        旅游资源八项分数
      </button>
    </div>
    <p v-if="disabled" class="notice">乡村已停用，评价录入及重算暂停。</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
    <form @submit.prevent="save">
      <fieldset :disabled="disabled || busy">
        <div class="form-grid">
          <label
            >评价日期（UTC）<input
              v-model="date"
              type="date"
              :max="new Date().toISOString().slice(0, 10)"
              required /></label
          ><label
            >数据来源类型<select v-model="sourceType">
              <option value="manual">人工录入</option>
              <option value="demo">演示数据</option>
            </select></label
          ><label class="span-all"
            >来源说明<input
              v-model="source"
              placeholder="填写采集方式、报告或演示说明"
              required
              maxlength="300" /></label
          ><label v-for="field in fields" :key="`${type}-${field.key}`"
            >{{ field.label }}（{{ field.unit }}）<input
              v-model.number="values[field.key]"
              type="number"
              :min="field.min"
              :max="field.max"
              step="0.001"
              :required="type === 'resource'"
              placeholder="未填写"
            /><small
              >范围 {{ field.min }}～{{ field.max
              }}<template v-if="field.weight != null">
                · 权重 {{ Math.round(field.weight * 100) }}%</template
              ></small
            ></label
          >
        </div>
        <div class="form-actions">
          <button class="primary">{{ busy ? '正在提交…' : '记录并计算评价' }}</button
          ><span class="muted">{{
            type === 'raw'
              ? rules.raw.version
              : type === 'scores'
                ? rules.scores.version
                : rules.resource.version
          }}</span>
        </div>
      </fieldset>
    </form>
    <div v-if="resource" class="notice">
      <b>最新旅游资源评价 {{ displayScore(resource.totalScore) }} 分</b>
      <p>
        {{ resource.recordDate }} · {{ sourceNames[resource.sourceType] }} · {{ resource.source }} ·
        {{ resource.ruleVersion }}
      </p>
      <div class="inline-scores">
        <span v-for="(value, key) in resource.scores" :key="key"
          >{{ scoreNames[key] }} {{ displayScore(value) }}</span
        >
      </div>
    </div>
    <div class="section-divider"></div>
    <h2>生态评价历史</h2>
    <p class="muted">按评价日期、记录编号倒序排列；重算追加记录，不覆盖原评价。</p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>记录 / 日期</th>
            <th>总分 / 等级</th>
            <th>来源与规则</th>
            <th>详情与操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in history.items" :key="item.id">
            <td>
              #{{ item.id }}<small>{{ item.recordDate }}</small>
            </td>
            <td>
              {{ displayScore(item.totalScore) }}<small>{{ item.level || '资料不足' }}</small>
            </td>
            <td>
              {{ sourceNames[item.sourceType] }} · {{ item.source
              }}<small>{{ item.ruleVersion }}</small>
            </td>
            <td>
              <details>
                <summary>查看分项与原始指标</summary>
                <div class="history-details">
                  <p v-for="(value, key) in item.scores" :key="key">
                    {{ scoreNames[key] }}：{{ displayScore(value) }}
                  </p>
                  <template v-if="item.details?.metrics"
                    ><p v-for="(metric, key) in item.details.metrics" :key="key">
                      {{ metric.label }}：{{ metric.value ?? '缺失' }} {{ metric.unit }} →
                      {{ displayScore(metric.score) }}
                    </p></template
                  >
                  <p v-if="item.rawDataId">原始记录 #{{ item.rawDataId }}</p>
                </div>
              </details>
              <button
                v-if="item.rawDataId && item.ruleVersion === rules.raw.version"
                :disabled="busy || disabled"
                @click="recalculate(item)"
              >
                追加重算
              </button>
            </td>
          </tr>
          <tr v-if="!history.items.length">
            <td colspan="4" class="state-box">暂无生态评价记录。</td>
          </tr>
        </tbody>
      </table>
    </div>
    <PagePager
      :page="historyPage"
      :total="history.total"
      :page-size="10"
      :busy="busy"
      @change="emit('page', $event)"
  /></template>
</template>
