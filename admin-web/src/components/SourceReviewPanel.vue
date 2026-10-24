<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { management, errorMessage } from '../api/client';
import { dateTime } from '../types/admin';
import { reviewStatusNames, type SourceReviews } from '../types/provenanceReview';
import PageStatus from './PageStatus.vue';

const props = defineProps<{ villageId: number }>();
const emit = defineEmits<{ saved: []; close: [] }>();
const data = ref<SourceReviews | null>(null),
  selected = ref('village'),
  loading = ref(true),
  saving = ref(false),
  error = ref(''),
  notice = ref('');
const comment = ref(''),
  evidenceConfirmed = ref(false);
const target = computed(() =>
  data.value?.targets.find((entry) => `${entry.kind}:${entry.id}` === selected.value),
);
let attempt: { signature: string; id: string } | null = null;
watch(
  () => [selected.value, target.value?.version],
  () => {
    comment.value = '';
    evidenceConfirmed.value = false;
    attempt = null;
  },
);
async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await management<SourceReviews>(`/villages/${props.villageId}/source-reviews`);
    if (!target.value) selected.value = `village:${props.villageId}`;
  } catch (e) {
    data.value = null;
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
async function submit(decision: 'approved' | 'rejected') {
  if (!target.value || !data.value?.canReview || saving.value) return;
  const current = target.value;
  const values = {
    version: current.version,
    decision,
    comment: comment.value.trim(),
    evidenceConfirmed: evidenceConfirmed.value,
  };
  const signature = JSON.stringify(values);
  if (!attempt || attempt.signature !== signature) attempt = { signature, id: crypto.randomUUID() };
  saving.value = true;
  error.value = '';
  notice.value = '';
  try {
    await management(
      `/villages/${props.villageId}/source-reviews/${current.kind}/${current.id}`,
      'POST',
      { ...values, requestId: attempt.id },
    );
    notice.value = '审核已保存，历史记录已保留。';
    await load();
    emit('saved');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    saving.value = false;
  }
}
onMounted(load);
</script>
<template>
  <section class="panel" aria-label="资料来源审核">
    <div class="panel-heading">
      <h2>来源详情与审核历史</h2>
      <button :disabled="saving" @click="emit('close')">关闭</button>
    </div>
    <PageStatus :loading="loading" :error="error" @retry="load" />
    <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
    <template v-if="data && !loading">
      <p class="notice">
        通过审核需要人工核对原始材料。来源地址、核实日期或启用状态本身不能证明资料可靠。资料或来源变化后需重新审核。
      </p>
      <label
        >资料对象<select v-model="selected" :disabled="saving">
          <option
            v-for="entry in data.targets"
            :key="`${entry.kind}:${entry.id}`"
            :value="`${entry.kind}:${entry.id}`"
          >
            {{ entry.kind }} · {{ entry.label }} #{{ entry.id }} ·
            {{ reviewStatusNames[entry.status] }}
          </option>
        </select></label
      >
      <template v-if="target">
        <p>
          <b>当前状态：{{ reviewStatusNames[target.status] }}</b>
        </p>
        <details>
          <summary>查看当前资料内容</summary>
          <pre class="source-snapshot">{{ JSON.stringify(target.content, null, 2) }}</pre>
        </details>
        <div v-if="target.source">
          <p>
            类别：{{ target.source.kind === 'real' ? '真实资料' : '演示资料' }}；核实说明：{{
              target.source.verificationNote || '未填写'
            }}
          </p>
          <ul>
            <li v-for="(source, index) in target.source.sources" :key="index">
              <b>{{ source.title }}</b> · {{ source.publisher }} · 采集日期 {{ source.collectedOn }}
              <p v-if="source.url">
                <a :href="source.url" target="_blank" rel="noopener noreferrer">查看来源材料 ↗</a>
              </p>
              <p v-if="source.materialRef">原始材料编号：{{ source.materialRef }}</p>
            </li>
          </ul>
          <details>
            <summary>查看完整来源、坐标及图片许可说明</summary>
            <pre class="source-snapshot">{{ JSON.stringify(target.source, null, 2) }}</pre>
          </details>
        </div>
        <p v-else class="notice">来源缺失或结构不完整，不能通过审核。请先维护来源资料。</p>
        <RouterLink :to="`/villages/${villageId}`">进入已有资料编辑页 →</RouterLink>
        <fieldset v-if="data.canReview" :disabled="saving || loading">
          <legend>系统管理员审核</legend>
          <label
            >审核意见（通过至少10字，驳回至少2字）<textarea
              v-model="comment"
              maxlength="1000"
              rows="3"
            />
          </label>
          <label
            ><input
              v-model="evidenceConfirmed"
              type="checkbox"
            />我已人工核对原始来源，确认材料可靠且支持当前资料内容</label
          >
          <div class="form-actions">
            <button
              type="button"
              class="primary"
              :disabled="
                !target.source ||
                target.source.kind !== 'real' ||
                !evidenceConfirmed ||
                comment.trim().length < 10
              "
              @click="submit('approved')"
            >
              {{ saving ? '提交中…' : '审核通过' }}
            </button>
            <button type="button" :disabled="comment.trim().length < 2" @click="submit('rejected')">
              驳回
            </button>
          </div>
        </fieldset>
        <p v-else class="notice">当前账号可查看获授权资料及审核历史；审核决定由系统管理员提交。</p>
        <h3>历史审核记录（最新在前）</h3>
        <p v-if="!target.history.length" class="muted">暂无审核历史，未自动通过。</p>
        <ol v-else>
          <li v-for="event in target.history" :key="event.requestId">
            <b>{{ reviewStatusNames[event.decision] }}</b> · {{ event.reviewerName }} #{{
              event.reviewerId
            }}
            · {{ dateTime(event.reviewedAt) }}
            <p>{{ event.comment }}</p>
            <small>对应资料摘要：{{ event.targetVersion }}</small>
            <details>
              <summary>查看该次审核快照</summary>
              <pre class="source-snapshot">{{
                JSON.stringify(
                  { content: event.contentSnapshot, source: event.sourceSnapshot },
                  null,
                  2,
                )
              }}</pre>
            </details>
          </li>
        </ol>
      </template>
    </template>
  </section>
</template>
<style scoped>
.source-snapshot {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 20rem;
  overflow: auto;
}
li + li {
  margin-top: 1rem;
}
fieldset {
  margin-top: 1rem;
}
</style>
