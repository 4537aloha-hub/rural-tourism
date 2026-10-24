<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useSessionStore } from '../stores/session';
import { errorMessage, SessionChangedError } from '../api/client';
const username = ref(''),
  password = ref(''),
  busy = ref(false),
  error = ref('');
const router = useRouter(),
  session = useSessionStore();
async function submit() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await session.login(username.value.trim(), password.value);
    password.value = '';
    await router.replace('/overview');
  } catch (e) {
    if (!(e instanceof SessionChangedError)) error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main class="login-page">
    <section class="login-story">
      <div class="login-brand"><span class="brand-mark">乡</span>乡野之间 · 管理后台</div>
      <div>
        <p class="eyebrow">RURAL TOURISM / ECOLOGY</p>
        <h1>让乡村被看见，<br />让生态有依据。</h1>
        <p>维护旅游资料，记录评价来源，<br />为每一次乡村旅行提供清晰的选择。</p>
      </div>
      <span class="login-footnote">乡村旅游智能推荐与生态评价系统</span>
    </section>
    <section class="login-panel">
      <form @submit.prevent="submit">
        <p class="eyebrow">管理员工作空间</p>
        <h2>欢迎回来</h2>
        <p class="muted">使用已配置的管理员账号登录</p>
        <label
          >登录账号<input
            v-model="username"
            autocomplete="username"
            required
            maxlength="64"
            placeholder="请输入账号"
            :disabled="busy" /></label
        ><label
          >密码<input
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
            maxlength="72"
            placeholder="请输入密码"
            :disabled="busy"
        /></label>
        <p v-if="error" class="notice error" role="alert">{{ error }}</p>
        <button class="primary login-submit" :disabled="busy">
          {{ busy ? '正在登录…' : '登录管理后台' }}
        </button>
        <p class="login-help">
          乡村管理员管理获授权乡村；系统管理员维护全局资料与用户授权。账号与密码由系统管理员提供。
        </p>
      </form>
    </section>
  </main>
</template>
