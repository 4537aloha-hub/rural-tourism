import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import './styles.scss';
import { useSessionStore } from './stores/session';

const pinia = createPinia();

window.addEventListener('admin-session-expired', () => {
  useSessionStore(pinia).logout();
  void router.replace('/login');
});

createApp(App).use(pinia).use(router).mount('#app');
