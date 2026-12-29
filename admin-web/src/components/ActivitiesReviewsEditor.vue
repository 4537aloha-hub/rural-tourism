<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Edit, Check, Close, Calendar } from '@element-plus/icons-vue';
import { adminApi, errorMessage } from '../api/service';
import { formatDateTimeShort } from '../utils/formatters';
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

const props = defineProps<{ villageId: number; disabled: boolean }>();

const activities = ref<Activity[]>([]);
const reviews = ref<Review[]>([]);
const loading = ref(false);
const busy = ref(false);
const page = ref(1);
const total = ref(0);
const filter = ref('pending');

const drawerVisible = ref(false);
const editingId = ref<number | null>(null);

const freshForm = () => ({
  title: '',
  description: '',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: new Date().toISOString().slice(0, 10),
  price: 0,
  unit: '元 / 人',
  sourceType: 'manual' as 'manual' | 'demo',
  status: 'active' as 'active' | 'disabled',
});

const form = reactive(freshForm());

const reviewStatusMeta: Record<
  Review['status'],
  { label: string; type: 'warning' | 'success' | 'danger' | 'info' }
> = {
  pending: { label: '待审核', type: 'warning' },
  approved: { label: '已公开', type: 'success' },
  rejected: { label: '已驳回', type: 'danger' },
  withdrawn: { label: '已撤回', type: 'info' },
};

async function load() {
  loading.value = true;
  try {
    const [actRes, revRes] = await Promise.all([
      adminApi<{ items: Activity[] }>(`/admin/villages/${props.villageId}/activities`),
      adminApi<{ items: Review[]; total: number }>(
        `/admin/villages/${props.villageId}/reviews?page=${page.value}&pageSize=10${filter.value ? `&status=${filter.value}` : ''}`,
      ),
    ]);
    activities.value = actRes.items;
    reviews.value = revRes.items;
    total.value = revRes.total;
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    loading.value = false;
  }
}

function openActivityDrawer(item?: Activity) {
  editingId.value = item?.id ?? null;
  Object.assign(
    form,
    item
      ? {
          title: item.title,
          description: item.description,
          startDate: item.startDate,
          endDate: item.endDate,
          price: item.price,
          unit: item.unit,
          sourceType: item.sourceType,
          status: item.status,
        }
      : freshForm(),
  );
  drawerVisible.value = true;
}

async function saveActivity() {
  if (!form.title.trim()) {
    ElMessage.warning('请填写活动标题');
    return;
  }
  if (form.endDate < form.startDate) {
    ElMessage.warning('结束日期不能早于开始日期');
    return;
  }
  busy.value = true;
  try {
    await adminApi(
      `/admin/villages/${props.villageId}/activities${editingId.value === null ? '' : `/${editingId.value}`}`,
      editingId.value === null ? 'POST' : 'PUT',
      { ...form },
    );
    drawerVisible.value = false;
    ElMessage.success(editingId.value === null ? '乡野活动已新增' : '乡野活动已更新');
    await load();
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

async function moderateReview(review: Review, status: 'approved' | 'rejected') {
  try {
    await ElMessageBox.confirm(
      status === 'approved'
        ? `确认审核通过「${review.nickname}」的评价并向游客公开展示？`
        : `确认驳回「${review.nickname}」的评价？驳回后将不对外公开。`,
      status === 'approved' ? '通过评价' : '驳回评价',
      {
        confirmButtonText: status === 'approved' ? '确认通过' : '确认驳回',
        cancelButtonText: '取消',
        type: status === 'approved' ? 'success' : 'warning',
      },
    );
  } catch {
    return;
  }

  busy.value = true;
  try {
    await adminApi(`/admin/villages/${props.villageId}/reviews/${review.id}`, 'PUT', {
      status,
      version: review.version,
    });
    ElMessage.success(status === 'approved' ? '评价已通过并公开' : '评价已驳回');
    await load();
  } catch (e) {
    ElMessage.error(errorMessage(e));
  } finally {
    busy.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="community-stack">
    <!-- Section 1: Rural Activities -->
    <section class="community-block">
      <div class="block-head">
        <div>
          <h3>乡野特色活动</h3>
          <p>发布节庆农事、研学体验与自然徒步等活动排期信息，供游客出行规划参考。</p>
        </div>
        <el-button
          type="primary"
          :icon="Plus"
          :disabled="disabled || busy"
          @click="openActivityDrawer()"
        >
          新增活动
        </el-button>
      </div>

      <el-alert
        v-if="disabled"
        title="当前乡村处于停用状态，乡野活动暂为只读；历史游客评价仍可继续审核。"
        type="info"
        show-icon
        :closable="false"
        class="mb-14"
      />

      <el-table v-loading="loading" :data="activities" style="width: 100%" empty-text="暂未配置乡野活动">
        <el-table-column label="活动名称与介绍" min-width="260">
          <template #default="{ row }">
            <div class="act-info">
              <strong>{{ row.title }}</strong>
              <span>{{ row.description || '暂未补充活动详情' }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="活动档期" width="210">
          <template #default="{ row }">
            <span class="act-date tabular-nums">
              <el-icon><Calendar /></el-icon>
              {{ row.startDate }} 至 {{ row.endDate }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="参考费用" width="145" align="right">
          <template #default="{ row }">
            <span class="tabular-nums font-medium">
              {{ row.price === 0 ? '免费体验' : `¥ ${row.price} ${row.unit}` }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="状态" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" effect="light" round>
              {{ row.status === 'active' ? '已启用' : '已停用' }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="90" align="right">
          <template #default="{ row }">
            <el-button
              type="primary"
              link
              :icon="Edit"
              :disabled="disabled || busy"
              @click="openActivityDrawer(row)"
            >
              编辑
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-divider />

    <!-- Section 2: Visitor Review Moderation -->
    <section class="community-block">
      <div class="block-head">
        <div>
          <h3>游客评价审核</h3>
          <p>审核游客提交的游览反馈；通过后将在游客端展示，已撤回评价无需操作。</p>
        </div>
        <el-radio-group
          v-model="filter"
          size="default"
          :disabled="busy"
          @change="
            page = 1;
            load();
          "
        >
          <el-radio-button value="pending">待审核</el-radio-button>
          <el-radio-button value="approved">已公开</el-radio-button>
          <el-radio-button value="rejected">已驳回</el-radio-button>
          <el-radio-button value="withdrawn">已撤回</el-radio-button>
          <el-radio-button value="">全部</el-radio-button>
        </el-radio-group>
      </div>

      <div v-loading="loading" class="review-list">
        <article v-for="r in reviews" :key="r.id" class="review-item">
          <div class="review-item__head">
            <div class="review-item__user">
              <strong>{{ r.nickname }}</strong>
              <el-rate :model-value="r.rating" disabled show-score text-color="#c58a1c" />
            </div>
            <div class="review-item__right">
              <span class="review-time tabular-nums">{{ formatDateTimeShort(r.updatedAt) }}</span>
              <el-tag :type="reviewStatusMeta[r.status].type" effect="light" round>
                {{ reviewStatusMeta[r.status].label }}
              </el-tag>
            </div>
          </div>

          <p class="review-item__body">{{ r.content }}</p>

          <div v-if="r.status !== 'withdrawn'" class="review-item__actions">
            <el-button
              type="primary"
              size="small"
              :icon="Check"
              :disabled="busy || r.status === 'approved'"
              @click="moderateReview(r, 'approved')"
            >
              通过并公开
            </el-button>
            <el-button
              type="danger"
              plain
              size="small"
              :icon="Close"
              :disabled="busy || r.status === 'rejected'"
              @click="moderateReview(r, 'rejected')"
            >
              驳回
            </el-button>
          </div>
        </article>

        <el-empty v-if="!loading && !reviews.length" description="当前筛选状态下暂无游客评价" :image-size="80" />
      </div>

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
    </section>

    <!-- Slide-out Activity Drawer -->
    <el-drawer
      v-model="drawerVisible"
      :title="editingId === null ? '新增乡野活动' : '编辑乡野活动'"
      size="480px"
      destroy-on-close
    >
      <el-form label-position="top">
        <el-form-item label="活动标题" required>
          <el-input v-model="form.title" placeholder="例如：高山白茶手工炒制体验日" maxlength="100" />
        </el-form-item>

        <div class="drawer-grid-2">
          <el-form-item label="开始日期" required>
            <el-date-picker
              v-model="form.startDate"
              type="date"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="结束日期" required>
            <el-date-picker
              v-model="form.endDate"
              type="date"
              value-format="YYYY-MM-DD"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="参考费用（元）" required>
            <el-input-number v-model="form.price" :min="0" :max="99999" :precision="2" style="width: 100%" />
          </el-form-item>
          <el-form-item label="计价单位" required>
            <el-input v-model="form.unit" placeholder="例如：元 / 人" maxlength="60" />
          </el-form-item>
          <el-form-item label="资料来源">
            <el-select v-model="form.sourceType" style="width: 100%">
              <el-option label="人工核采" value="manual" />
              <el-option label="演示样本" value="demo" />
            </el-select>
          </el-form-item>
          <el-form-item label="活动状态">
            <el-select v-model="form.status" style="width: 100%">
              <el-option label="已启用" value="active" />
              <el-option label="已停用" value="disabled" />
            </el-select>
          </el-form-item>
        </div>

        <el-form-item label="活动说明">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="5"
            placeholder="描述活动流程、适宜人群与注意事项"
            maxlength="2000"
            show-word-limit
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="drawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="busy" @click="saveActivity">保存活动</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.community-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.block-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.block-head h3 {
  margin: 0 0 4px;
  font-size: 16px;
}

.block-head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.mb-14 {
  margin-bottom: 14px;
}

.act-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.act-info strong {
  color: var(--eco-text-primary);
}

.act-info span {
  font-size: 12.5px;
  color: var(--eco-text-muted);
}

.act-date {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: var(--eco-text-secondary);
}

.font-medium {
  font-weight: 500;
}

.review-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.review-item {
  padding: 16px 18px;
  border: 1px solid var(--eco-border);
  border-radius: 12px;
  background: #fbfdfb;
}

.review-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.review-item__user,
.review-item__right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.review-time {
  font-size: 12px;
  color: var(--eco-text-muted);
}

.review-item__body {
  margin: 0 0 12px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--eco-text-primary);
  white-space: pre-wrap;
}

.review-item__actions {
  display: flex;
  gap: 8px;
}

.drawer-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 12px;
}
</style>
