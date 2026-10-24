<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { api, errorMessage } from '../api/client';
import PagePager from './PagePager.vue';
interface Activity {
  id: number;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  price: number;
  unit: string;
  sourceType: 'demo' | 'manual';
  status: 'active' | 'disabled';
}
interface Review {
  id: number;
  rating: number;
  content: string;
  nickname: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  updatedAt: string;
  version: string;
}
const props = defineProps<{ villageId: number; disabled: boolean }>(),
  activities = ref<Activity[]>([]),
  reviews = ref<Review[]>([]),
  editing = ref<number | null>(null),
  showForm = ref(false),
  loading = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  page = ref(1),
  total = ref(0),
  filter = ref('pending');
const confirmation = ref<{ review: Review; status: 'approved' | 'rejected' } | null>(null);
const fresh = () => ({
    title: '',
    description: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    price: 0,
    unit: '参考费用 / 人',
    sourceType: 'manual' as 'manual' | 'demo',
    status: 'active' as 'active' | 'disabled',
  }),
  form = reactive(fresh());
const labels = { pending: '等待审核', approved: '已公开', rejected: '未通过', withdrawn: '已撤回' };
async function load() {
  confirmation.value = null;
  loading.value = true;
  error.value = '';
  try {
    const [a, r] = await Promise.all([
      api<{ items: Activity[] }>(`/admin/villages/${props.villageId}/activities`),
      api<{ items: Review[]; total: number }>(
        `/admin/villages/${props.villageId}/reviews?page=${page.value}&pageSize=10${filter.value ? '&status=' + filter.value : ''}`,
      ),
    ]);
    activities.value = a.items;
    reviews.value = r.items;
    total.value = r.total;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
function edit(a?: Activity) {
  editing.value = a?.id ?? null;
  Object.assign(
    form,
    a
      ? {
          title: a.title,
          description: a.description,
          startDate: a.startDate,
          endDate: a.endDate,
          price: a.price,
          unit: a.unit,
          sourceType: a.sourceType,
          status: a.status,
        }
      : fresh(),
  );
  showForm.value = true;
  notice.value = '';
}
async function save() {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await api(
      `/admin/villages/${props.villageId}/activities${editing.value === null ? '' : '/' + editing.value}`,
      editing.value === null ? 'POST' : 'PUT',
      { ...form },
    );
    notice.value = '活动已保存';
    showForm.value = false;
    await load();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function moderate(r: Review, status: 'approved' | 'rejected') {
  confirmation.value = null;
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await api(`/admin/villages/${props.villageId}/reviews/${r.id}`, 'PUT', {
      status,
      version: r.version,
    });
    notice.value = '审核结果已保存';
    await load();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(load);
</script>
<template>
  <div class="page-heading">
    <div>
      <h2>乡野活动</h2>
      <p class="muted">资料展示，不提供报名、预订或支付</p>
    </div>
    <button class="primary" :disabled="busy || disabled" @click="edit()">新增活动</button>
  </div>
  <p v-if="loading" class="muted">正在加载…</p>
  <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
  <p v-if="error" class="notice error" role="alert">
    {{ error }} <button @click="load">重新加载</button>
  </p>
  <p v-if="disabled" class="notice">乡村已停用，活动只读；历史评价仍可审核。</p>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>活动</th>
          <th>日期</th>
          <th>参考价格</th>
          <th>来源／状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="a in activities" :key="a.id">
          <td>{{ a.title }}</td>
          <td>{{ a.startDate }} ～ {{ a.endDate }}</td>
          <td>¥{{ a.price }} · {{ a.unit }}</td>
          <td>
            {{ a.sourceType === 'demo' ? '演示' : '人工' }} ·
            {{ a.status === 'active' ? '启用' : '停用' }}
          </td>
          <td><button :disabled="busy || disabled" @click="edit(a)">编辑</button></td>
        </tr>
        <tr v-if="!loading && !activities.length">
          <td colspan="5">暂无活动</td>
        </tr>
      </tbody>
    </table>
  </div>
  <form v-if="showForm" class="panel" @submit.prevent="save">
    <h3>{{ editing === null ? '新增活动' : '编辑活动' }}</h3>
    <fieldset :disabled="busy || disabled">
      <div class="form-grid">
        <label>标题<input v-model="form.title" required maxlength="100" /></label
        ><label>开始日期<input v-model="form.startDate" type="date" required /></label
        ><label
          >结束日期<input
            v-model="form.endDate"
            type="date"
            :min="form.startDate"
            required /></label
        ><label
          >参考价格（元）<input
            v-model.number="form.price"
            type="number"
            min="0"
            max="9999999.99"
            step="0.01"
            required /></label
        ><label>费用单位<input v-model="form.unit" required maxlength="100" /></label
        ><label
          >来源<select v-model="form.sourceType">
            <option value="manual">人工维护</option>
            <option value="demo">虚构演示</option>
          </select></label
        ><label
          >状态<select v-model="form.status">
            <option value="active">启用</option>
            <option value="disabled">停用</option>
          </select></label
        ><label class="span-all"
          >说明<textarea v-model="form.description" rows="4" maxlength="5000" />
        </label>
      </div>
      <div class="form-actions">
        <button class="primary">保存活动</button
        ><button type="button" @click="showForm = false">取消</button>
      </div>
    </fieldset>
  </form>
  <div class="page-heading review-heading">
    <div>
      <h2>游客评价审核</h2>
      <p class="muted">
        评价审核不自动修改旅游资源八项评分。游客修改后需重新审核，已撤回评价不可审核。
      </p>
    </div>
    <label
      >状态<select
        v-model="filter"
        :disabled="busy"
        @change="
          page = 1;
          load();
        "
      >
        <option value="pending">待审核</option>
        <option value="approved">已公开</option>
        <option value="rejected">未通过</option>
        <option value="withdrawn">已撤回</option>
        <option value="">全部</option>
      </select></label
    >
  </div>
  <div v-for="r in reviews" :key="r.id" class="review-card">
    <div class="page-heading">
      <strong>{{ r.nickname }} · {{ r.rating }} / 5</strong
      ><span class="badge">{{ labels[r.status] }}</span>
    </div>
    <p class="review-copy">{{ r.content }}</p>
    <p class="muted">更新：{{ r.updatedAt.replace('T', ' ').slice(0, 19) }} · #{{ r.id }}</p>
    <div v-if="r.status !== 'withdrawn'" class="form-actions">
      <button
        class="primary"
        :disabled="busy || r.status === 'approved'"
        @click="confirmation = { review: r, status: 'approved' }"
      >
        审核通过</button
      ><button
        :disabled="busy || r.status === 'rejected'"
        @click="confirmation = { review: r, status: 'rejected' }"
      >
        拒绝公开
      </button>
    </div>
  </div>
  <p v-if="!loading && !reviews.length" class="muted">此状态下暂无评价</p>
  <PagePager
    :page="page"
    :page-size="10"
    :total="total"
    :busy="loading || busy"
    @change="
      page = $event;
      load();
    "
  />
  <div v-if="confirmation" role="alertdialog" aria-label="确认评价审核" class="notice">
    <p>
      确认{{ confirmation.status === 'approved' ? '公开' : '拒绝' }}
      {{ confirmation.review.nickname }} 的评价？审核操作会写入审计记录。
    </p>
    <p class="review-copy">{{ confirmation.review.content }}</p>
    <div class="form-actions">
      <button
        class="primary"
        :disabled="busy"
        @click="moderate(confirmation.review, confirmation.status)"
      >
        确认审核</button
      ><button :disabled="busy" @click="confirmation = null">取消审核</button>
    </div>
  </div>
</template>
<style scoped>
.review-heading {
  margin-top: 36px;
}
.review-card {
  border: 1px solid #e1e7dc;
  border-radius: 12px;
  padding: 20px;
  margin-bottom: 16px;
}
.review-copy {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.8;
}
</style>
