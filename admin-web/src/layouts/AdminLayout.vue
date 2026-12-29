<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  DataAnalysis,
  Location,
  Checked,
  UploadFilled,
  Operation,
  UserFilled,
  Document,
  Fold,
  Expand,
  SwitchButton,
} from '@element-plus/icons-vue';
import { useSessionStore } from '../stores/session';
import { roleNames } from '../types/admin';
import { previewSession } from '../api/previewData';
import brandLogo from '../assets/brand-logo.png';

const session = useSessionStore();
const router = useRouter();
const route = useRoute();
const collapsed = ref(false);
const isPreview = computed(() => previewSession.isEnabled());

const navItems = computed(() => {
  const base = [
    { path: '/overview', label: '概览与统计', icon: DataAnalysis },
    { path: '/villages', label: '乡村与资源', icon: Location },
    { path: '/data-quality', label: '数据质量管理', icon: Checked },
    { path: '/rules', label: '评价与推荐规则', icon: Operation },
  ];
  if (session.isSystem) {
    base.push(
      { path: '/data-ingestion', label: '数据采集与导入', icon: UploadFilled },
      { path: '/users', label: '用户与授权', icon: UserFilled },
      { path: '/audits', label: '管理操作审计', icon: Document },
    );
  }
  return base;
});

const activeMenu = computed(() => {
  if (route.path.startsWith('/villages')) return '/villages';
  return route.path;
});

const breadcrumbs = computed<Array<{ label: string; to?: string }>>(() => {
  const path = route.path;
  if (path.startsWith('/villages/new')) {
    return [
      { label: '乡村与资源', to: '/villages' },
      { label: '新建乡村档案' },
    ];
  }
  if (/^\/villages\/\d+/.test(path)) {
    return [
      { label: '乡村与资源', to: '/villages' },
      { label: '乡村档案工作台' },
    ];
  }
  if (path.startsWith('/villages')) return [{ label: '乡村与资源' }];
  if (path.startsWith('/data-quality')) return [{ label: '数据质量管理' }];
  if (path.startsWith('/data-ingestion')) return [{ label: '数据采集与导入' }];
  if (path.startsWith('/rules')) return [{ label: '评价与推荐规则' }];
  if (path.startsWith('/users')) return [{ label: '用户与授权' }];
  if (path.startsWith('/audits')) return [{ label: '管理操作审计' }];
  return [{ label: '概览与统计' }];
});

const avatarText = computed(() => {
  const name = session.user?.nickname?.trim() || '管';
  return name.slice(0, 1);
});

function handleNavigate(path: string) {
  if (path !== route.path) {
    void router.push(path);
  }
}

function logout() {
  previewSession.disable();
  session.logout();
  void router.replace('/login');
}
</script>

<template>
  <el-container class="admin-layout">
    <el-aside :width="collapsed ? '72px' : '238px'" class="admin-aside">
      <RouterLink to="/overview" class="aside-brand">
        <span class="aside-brand__logo">
          <img :src="brandLogo" alt="乡野游 Logo" class="aside-brand__logo-img" />
        </span>
        <div v-if="!collapsed" class="aside-brand__meta">
          <strong>乡野游</strong>
          <span>旅游与生态管理后台</span>
        </div>
      </RouterLink>

      <div class="aside-menu-wrap">
        <p v-if="!collapsed" class="aside-section-label">核心工作台</p>
        <el-menu
          :default-active="activeMenu"
          :collapse="collapsed"
          :collapse-transition="false"
          class="aside-menu"
          @select="handleNavigate"
        >
          <el-menu-item v-for="item in navItems" :key="item.path" :index="item.path">
            <el-icon><component :is="item.icon" /></el-icon>
            <template #title>{{ item.label }}</template>
          </el-menu-item>
        </el-menu>
      </div>

      <div v-if="!collapsed" class="aside-footer">
        <div class="aside-status-pill">
          <span class="aside-status-dot" />
          <span>{{ isPreview ? '交互原型模式' : '数据服务运行正常' }}</span>
        </div>
        <p class="aside-footer__note">乡村档案、生态指标与运营授权统一管理</p>
      </div>
    </el-aside>

    <el-container class="admin-main-shell">
      <el-header height="64px" class="admin-header">
        <div class="admin-header__left">
          <el-button
            text
            circle
            class="collapse-trigger"
            :title="collapsed ? '展开侧边栏' : '收起侧边栏'"
            @click="collapsed = !collapsed"
          >
            <el-icon :size="18">
              <Expand v-if="collapsed" />
              <Fold v-else />
            </el-icon>
          </el-button>

          <el-breadcrumb separator="/">
            <el-breadcrumb-item :to="{ path: '/overview' }">乡野游工作台</el-breadcrumb-item>
            <el-breadcrumb-item
              v-for="crumb in breadcrumbs"
              :key="crumb.label"
              :to="crumb.to ? { path: crumb.to } : undefined"
            >
              {{ crumb.label }}
            </el-breadcrumb-item>
          </el-breadcrumb>
        </div>

        <div class="admin-header__right">
          <el-tag v-if="isPreview" size="small" effect="plain" type="success" round>
            交互原型预览
          </el-tag>
          <div class="user-pill">
            <el-avatar :size="32" class="user-pill__avatar">{{ avatarText }}</el-avatar>
            <div class="user-pill__info">
              <strong>{{ session.user?.nickname || '管理员' }}</strong>
              <span>{{ session.user ? roleNames[session.user.role] : '' }}</span>
            </div>
          </div>
          <el-button text type="info" :icon="SwitchButton" @click="logout">退出登录</el-button>
        </div>
      </el-header>

      <el-main class="admin-content">
        <div class="admin-content__inner">
          <RouterView :key="$route.path" />
        </div>
      </el-main>

      <el-footer height="44px" class="admin-footer">
        乡野游 · 乡村旅游与生态综合管理平台
      </el-footer>
    </el-container>
  </el-container>
</template>

<style scoped>
.admin-layout {
  min-height: 100vh;
  background: var(--eco-surface-bg);
}

.admin-aside {
  background: linear-gradient(180deg, #1b4332 0%, #143325 100%);
  color: #e4efe8;
  display: flex;
  flex-direction: column;
  transition: width 0.22s ease;
  position: sticky;
  top: 0;
  height: 100vh;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  overflow: hidden;
  flex-shrink: 0;
}

.aside-brand {
  height: 64px;
  padding: 0 18px;
  display: flex;
  align-items: center;
  gap: 12px;
  color: #f4f9f5;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
}

.aside-brand:hover {
  color: #ffffff;
}

.aside-brand__logo {
  width: 38px;
  height: 38px;
  padding: 4px;
  border-radius: 10px;
  background: rgba(244, 249, 245, 0.96);
  border: 1px solid rgba(216, 243, 220, 0.48);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.aside-brand__logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.aside-brand__meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.aside-brand__meta strong {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.25;
}

.aside-brand__meta span {
  font-size: 11px;
  color: #9ec0ae;
  white-space: nowrap;
}

.aside-menu-wrap {
  flex: 1;
  padding: 16px 10px;
  overflow-y: auto;
}

.aside-section-label {
  margin: 0 12px 10px;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: #88ab98;
}

.aside-menu {
  border-right: 0;
  background: transparent;
  --el-menu-bg-color: transparent;
  --el-menu-text-color: #c7ddd0;
  --el-menu-hover-bg-color: rgba(255, 255, 255, 0.09);
  --el-menu-active-color: #1b4332;
}

.aside-menu :deep(.el-menu-item) {
  height: 44px;
  line-height: 44px;
  border-radius: 9px;
  margin-bottom: 4px;
  font-size: 14px;
}

.aside-menu :deep(.el-menu-item.is-active) {
  background: #e9f3ee;
  color: #1b4332;
  font-weight: 600;
}

.aside-footer {
  padding: 16px 18px 20px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.aside-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #d6eadf;
  margin-bottom: 6px;
}

.aside-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #74c69d;
  box-shadow: 0 0 0 3px rgba(116, 198, 157, 0.22);
}

.aside-footer__note {
  margin: 0;
  font-size: 11.5px;
  color: #90b19f;
  line-height: 1.55;
}

.admin-main-shell {
  min-width: 0;
  min-height: 100vh;
}

.admin-header {
  background: #ffffff;
  border-bottom: 1px solid var(--eco-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  position: sticky;
  top: 0;
  z-index: 20;
}

.admin-header__left,
.admin-header__right {
  display: flex;
  align-items: center;
  gap: 14px;
}

.collapse-trigger {
  color: var(--eco-text-secondary);
}

.user-pill {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 10px 4px 6px;
  border-radius: 999px;
  background: var(--eco-surface-subtle);
  border: 1px solid var(--eco-border);
}

.user-pill__avatar {
  background: var(--eco-forest-600);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
}

.user-pill__info {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.user-pill__info strong {
  font-size: 13px;
  color: var(--eco-text-primary);
}

.user-pill__info span {
  font-size: 11px;
  color: var(--eco-text-muted);
}

.admin-content {
  padding: 24px 28px 28px;
}

.admin-content__inner {
  max-width: 1520px;
  margin: 0 auto;
}

.admin-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--eco-text-muted);
  border-top: 1px solid var(--eco-border);
  background: transparent;
}
</style>
