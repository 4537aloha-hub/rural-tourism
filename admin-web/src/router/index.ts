import { createRouter, createWebHistory } from 'vue-router';
import AdminLayout from '../layouts/AdminLayout.vue';
import { useSessionStore } from '../stores/session';
import { ApiError, SessionChangedError } from '../api/client';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('../views/LoginView.vue') },
    {
      path: '/',
      component: AdminLayout,
      children: [
        { path: '', redirect: '/overview' },
        { path: 'overview', component: () => import('../views/OverviewView.vue') },
        { path: 'villages', component: () => import('../views/VillagesView.vue') },
        { path: 'data-quality', component: () => import('../views/DataQualityView.vue') },
        {
          path: 'villages/new',
          component: () => import('../views/VillageEditorView.vue'),
          meta: { system: true },
        },
        { path: 'villages/:id(\\d+)', component: () => import('../views/VillageEditorView.vue') },
        { path: 'rules', component: () => import('../views/RulesView.vue') },
        {
          path: 'users',
          component: () => import('../views/UsersView.vue'),
          meta: { system: true },
        },
        {
          path: 'audits',
          component: () => import('../views/AuditsView.vue'),
          meta: { system: true },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/overview' },
  ],
});
router.beforeEach(async (to) => {
  const session = useSessionStore();
  if (to.path === '/login') return true;
  try {
    if (!(await session.validate())) return '/login';
  } catch (error) {
    if (error instanceof SessionChangedError) return false;
    if (error instanceof ApiError) return '/login';
    throw error;
  }
  if (to.meta.system && !session.isSystem) return '/overview';
  return true;
});
