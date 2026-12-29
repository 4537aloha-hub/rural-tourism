<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { User, Lock, Right } from '@element-plus/icons-vue';
import { useSessionStore } from '../stores/session';
import { errorMessage, SessionChangedError } from '../api/client';
import { previewSession } from '../api/previewData';
import brandLogo from '../assets/brand-logo.png';

const router = useRouter();
const session = useSessionStore();
const busy = ref(false);
const error = ref('');

const form = reactive({
  username: '',
  password: '',
});

async function submit() {
  if (busy.value) return;
  if (!form.username.trim() || !form.password) {
    error.value = '请输入完整的登录账号与密码';
    return;
  }
  busy.value = true;
  error.value = '';
  try {
    previewSession.disable();
    await session.login(form.username.trim(), form.password);
    form.password = '';
    ElMessage.success('登录成功，欢迎进入乡野游工作台');
    await router.replace('/overview');
  } catch (e) {
    if (!(e instanceof SessionChangedError)) error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="login-shell">
    <section class="login-hero">
      <div class="login-hero__brand">
        <span class="login-hero__logo">
          <img :src="brandLogo" alt="乡野游 Logo" class="login-hero__logo-img" />
        </span>
        <div>
          <strong>乡野游</strong>
          <span>旅游与生态管理后台</span>
        </div>
      </div>

      <div class="login-hero__body">
        <span class="login-hero__tag">生态文旅数字化工作台</span>
        <h1>让乡村风物清晰呈现，<br />让生态数据有据可依。</h1>
      </div>

      <p class="login-hero__foot">乡野游 · 乡村旅游智能推荐与生态评价系统</p>
    </section>

    <section class="login-card-wrap">
      <div class="login-card">
        <div class="login-card__head">
          <span class="login-card__eyebrow">管理员登录</span>
          <h2>欢迎回到工作台</h2>
          <p>请输入管理员账号与密码登录</p>
        </div>

        <el-alert
          v-if="error"
          :title="error"
          type="error"
          show-icon
          :closable="false"
          class="login-alert"
        />

        <el-form label-position="top" size="large" @submit.prevent="submit">
          <el-form-item label="登录账号">
            <el-input
              v-model="form.username"
              placeholder="请输入管理员账号"
              :prefix-icon="User"
              autocomplete="username"
              maxlength="64"
              :disabled="busy"
            />
          </el-form-item>

          <el-form-item label="登录密码">
            <el-input
              v-model="form.password"
              type="password"
              show-password
              placeholder="请输入密码"
              :prefix-icon="Lock"
              autocomplete="current-password"
              maxlength="72"
              :disabled="busy"
            />
          </el-form-item>

          <el-button
            type="primary"
            native-type="submit"
            :loading="busy"
            class="login-submit-btn"
          >
            <span>{{ busy ? '正在验证身份…' : '登录管理后台' }}</span>
            <el-icon v-if="!busy"><Right /></el-icon>
          </el-button>
        </el-form>
      </div>
    </section>
  </main>
</template>

<style scoped>
.login-shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  background: #f4f6f4;
}

.login-hero {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 44px 56px;
  color: #eef5f0;
  background:
    radial-gradient(circle at 18% 18%, rgba(64, 145, 108, 0.42), transparent 55%),
    radial-gradient(circle at 86% 84%, rgba(116, 198, 157, 0.2), transparent 45%),
    linear-gradient(145deg, #1b4332 0%, #122d21 100%);
  overflow: hidden;
}

.login-hero__brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.login-hero__logo {
  width: 44px;
  height: 44px;
  padding: 5px;
  border-radius: 12px;
  background: rgba(244, 249, 245, 0.96);
  border: 1px solid rgba(216, 243, 220, 0.48);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.login-hero__logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.login-hero__brand strong {
  display: block;
  font-size: 18px;
  line-height: 1.2;
}

.login-hero__brand span {
  font-size: 12px;
  color: #a6c9b5;
}

.login-hero__body {
  max-width: 520px;
}

.login-hero__tag {
  display: inline-block;
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  color: #cfe8d9;
  font-size: 12px;
  letter-spacing: 0.06em;
  margin-bottom: 18px;
}

.login-hero__body h1 {
  margin: 0;
  font-size: clamp(30px, 3vw, 42px);
  line-height: 1.35;
  font-weight: 600;
}

.login-hero__foot {
  margin: 0;
  font-size: 12px;
  color: #93b5a2;
}

.login-card-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 36px 28px;
}

.login-card {
  width: min(430px, 100%);
  background: #ffffff;
  border: 1px solid var(--eco-border);
  border-radius: 16px;
  padding: 36px 34px 38px;
  box-shadow: 0 16px 40px rgba(27, 67, 50, 0.06);
}

.login-card__head {
  margin-bottom: 24px;
}

.login-card__eyebrow {
  font-size: 12px;
  font-weight: 600;
  color: var(--eco-forest-600);
  letter-spacing: 0.08em;
}

.login-card__head h2 {
  margin: 6px 0 6px;
  font-size: 24px;
  color: var(--eco-text-primary);
}

.login-card__head p {
  margin: 0;
  font-size: 13px;
  color: var(--eco-text-muted);
}

.login-alert {
  margin-bottom: 16px;
}

.login-submit-btn {
  width: 100%;
  height: 44px;
  margin-top: 8px;
  font-weight: 500;
}

@media (max-width: 960px) {
  .login-shell {
    grid-template-columns: 1fr;
  }

  .login-hero {
    padding: 32px 24px;
    gap: 24px;
  }
}
</style>
