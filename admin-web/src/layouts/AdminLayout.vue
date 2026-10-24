<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useSessionStore } from '../stores/session';
import { roleNames } from '../types/admin';
const session = useSessionStore(),
  router = useRouter();
function logout() {
  session.logout();
  void router.replace('/login');
}
</script>
<template>
  <div class="admin-shell">
    <aside class="sidebar">
      <RouterLink class="brand" to="/overview"
        ><span class="brand-mark">乡</span
        ><span>乡野之间<small>旅游与生态管理</small></span></RouterLink
      >
      <p class="nav-label">工作空间</p>
      <nav aria-label="管理菜单">
        <RouterLink to="/overview">概览与统计</RouterLink
        ><RouterLink to="/villages">乡村与资源</RouterLink
        ><RouterLink to="/data-quality">数据质量管理</RouterLink
        ><RouterLink to="/rules">评价与推荐规则</RouterLink
        ><RouterLink v-if="session.isSystem" to="/users">用户与授权</RouterLink
        ><RouterLink v-if="session.isSystem" to="/audits">操作审计</RouterLink>
      </nav>
      <div class="sidebar-note">
        <span class="live-dot"></span> 真实 API 已接入
        <p>范围以服务端授权为准<br />演示资料不代表真实监测</p>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <span>乡村旅游智能推荐与生态评价系统</span>
        <div class="identity">
          <span
            >{{ session.user?.nickname
            }}<small>{{ session.user && roleNames[session.user.role] }}</small></span
          ><button class="quiet" @click="logout">退出登录</button>
        </div>
      </header>
      <main class="content"><RouterView :key="$route.path" /></main>
      <footer class="workspace-footer">乡村数据维护 · 评价来源可追溯 · 服务端权限校验</footer>
    </div>
  </div>
</template>
