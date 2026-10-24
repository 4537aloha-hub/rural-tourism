<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { api, management, errorMessage, queryString } from '../api/client';
import { roleNames, type ManagedUser, type Village, type Page } from '../types/admin';
import { useSessionStore } from '../stores/session';
import PageStatus from '../components/PageStatus.vue';
import PagePager from '../components/PagePager.vue';
const session = useSessionStore(),
  data = ref<Page<ManagedUser> | null>(null),
  villages = ref<Village[]>([]),
  keyword = ref(''),
  page = ref(1),
  loading = ref(true),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  creating = ref(false),
  selected = reactive<Record<number, string>>({});
const form = reactive({ username: '', nickname: '', role: 'village_admin', password: '' });
async function load(nextPage = page.value) {
  loading.value = true;
  error.value = '';
  page.value = nextPage;
  try {
    data.value = await management<Page<ManagedUser>>(
      `/users?${queryString({ page: nextPage, pageSize: 10, keyword: keyword.value })}`,
    );
    for (const user of data.value.items) selected[user.id] ??= '';
    const all: Village[] = [];
    let n = 1,
      total = 1;
    while (all.length < total) {
      const result = await management<Page<Village>>(`/villages?page=${n++}&pageSize=100`);
      all.push(...result.items);
      total = result.total;
      if (!result.items.length) break;
    }
    villages.value = all;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
async function operation(work: () => Promise<unknown>, message: string) {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await work();
    notice.value = message;
    await load();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function create() {
  if (
    form.role === 'system_admin' &&
    !window.confirm('此账号将拥有全局管理与授权权限，确认创建系统管理员？')
  )
    return;
  await operation(async () => {
    await management('/users', 'POST', { ...form });
    form.password = '';
    form.username = '';
    form.nickname = '';
    creating.value = false;
  }, '管理员账号已创建，请向本人提供账号和初始密码');
}
async function status(user: ManagedUser) {
  if (
    !window.confirm(
      `确认${user.status === 'active' ? '停用' : '启用'}「${user.nickname}」？${user.status === 'active' ? '现有登录会在下一次请求时失效。' : ''}`,
    )
  )
    return;
  await operation(
    () =>
      api(`/admin/users/${user.id}/status`, 'PUT', {
        status: user.status === 'active' ? 'disabled' : 'active',
      }),
    '账号状态已更新',
  );
}
async function grant(user: ManagedUser, villageId: number, add: boolean) {
  if (
    !window.confirm(
      `确认${add ? '授予' : '撤销'}「${user.nickname}」对乡村 #${villageId} 的管理权限？`,
    )
  )
    return;
  await operation(
    () =>
      api(
        `/admin/villages/${villageId}/administrators${add ? '' : `/${user.id}`}`,
        add ? 'PUT' : 'DELETE',
        add ? { userId: user.id } : undefined,
      ),
    '乡村授权已更新',
  );
  selected[user.id] = '';
}
onMounted(() => load());
</script>
<template>
  <div class="page-heading">
    <div>
      <p class="eyebrow">系统管理</p>
      <h1>用户与乡村授权</h1>
      <p class="muted">管理账号状态，为乡村管理员分配具体乡村</p>
    </div>
    <button
      class="primary"
      :disabled="busy"
      @click="
        creating = !creating;
        form.password = '';
      "
    >
      ＋ 创建管理员
    </button>
  </div>
  <p v-if="notice" class="notice success" role="status">{{ notice }}</p>
  <p v-if="error && data" class="notice error" role="alert">{{ error }}</p>
  <form v-if="creating" class="panel" @submit.prevent="create">
    <h2>创建管理员账号</h2>
    <fieldset :disabled="busy">
      <div class="form-grid">
        <label
          >登录账号<input
            v-model="form.username"
            required
            pattern="[a-zA-Z][a-zA-Z0-9_\-]{2,63}"
            maxlength="64"
            autocomplete="off"
          /><small>字母开头，3～64 位字母、数字、下划线或短横线</small></label
        ><label>显示名称<input v-model="form.nickname" required maxlength="50" /></label
        ><label
          >角色<select v-model="form.role">
            <option value="village_admin">乡村管理员</option>
            <option value="system_admin">系统管理员</option>
          </select></label
        ><label
          >初始密码<input
            v-model="form.password"
            type="password"
            required
            minlength="12"
            maxlength="72"
            autocomplete="new-password"
          /><small>至少 12 字符，最多 72 UTF-8 字节</small></label
        >
      </div>
      <p class="muted">乡村管理员创建后无乡村权限，请继续授权。</p>
      <div class="form-actions">
        <button class="primary">创建账号</button
        ><button
          type="button"
          @click="
            creating = false;
            form.password = '';
          "
        >
          取消
        </button>
      </div>
    </fieldset>
  </form>
  <section class="panel">
    <form class="toolbar" @submit.prevent="load(1)">
      <label class="search-field"
        ><span class="sr-only">搜索用户</span
        ><input v-model="keyword" placeholder="搜索昵称或登录账号" maxlength="100" /></label
      ><button :disabled="busy || loading">查询</button>
    </form>
    <PageStatus
      :loading="loading"
      :error="!data ? error : ''"
      :empty="!!data && !data.items.length"
      @retry="load()"
    />
    <template v-if="data && !loading"
      ><div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>用户 / 账号</th>
              <th>角色</th>
              <th>状态</th>
              <th>乡村授权</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in data.items" :key="user.id">
              <td>
                <b>{{ user.nickname }}</b
                ><small>#{{ user.id }} · {{ user.username || '游客身份' }}</small>
              </td>
              <td>{{ roleNames[user.role] }}</td>
              <td>
                <span class="badge" :class="{ disabled: user.status === 'disabled' }">{{
                  user.status === 'active' ? '已启用' : '已停用'
                }}</span>
              </td>
              <td>
                <template v-if="user.role === 'village_admin'"
                  ><div class="grant-list">
                    <span v-for="v in user.villages" :key="v.id"
                      >{{ v.name
                      }}<button
                        :aria-label="`撤销${user.nickname}对${v.name}的授权`"
                        :disabled="busy"
                        @click="grant(user, v.id, false)"
                      >
                        ×
                      </button></span
                    ><small v-if="!user.villages.length">尚未授权</small>
                  </div>
                  <div v-if="user.status === 'active'" class="grant-add">
                    <label
                      ><span class="sr-only">为{{ user.nickname }}选择乡村</span
                      ><select v-model="selected[user.id]">
                        <option value="">选择乡村</option>
                        <option
                          v-for="v in villages.filter(
                            (v) =>
                              v.status === 'active' && !user.villages.some((g) => g.id === v.id),
                          )"
                          :key="v.id"
                          :value="String(v.id)"
                        >
                          {{ v.name }}
                        </option>
                      </select></label
                    ><button
                      :disabled="busy || !selected[user.id]"
                      @click="grant(user, Number(selected[user.id]), true)"
                    >
                      授权
                    </button>
                  </div></template
                ><span v-else class="muted">{{
                  user.role === 'system_admin' ? '全部乡村' : '—'
                }}</span>
              </td>
              <td>
                <button :disabled="busy || user.id === session.user?.id" @click="status(user)">
                  {{ user.status === 'active' ? '停用账号' : '启用账号' }}</button
                ><small v-if="user.id === session.user?.id">当前账号</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagePager :page="page" :total="data.total" :page-size="10" :busy="busy" @change="load"
    /></template>
  </section>
</template>
