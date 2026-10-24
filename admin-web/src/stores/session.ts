import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { api, tokenStorage, ApiError, SessionChangedError } from '../api/client';
import type { User } from '../types/admin';
export const useSessionStore = defineStore('admin-session', () => {
  const user = ref<User | null>(null);
  let generation = 0;
  const isSystem = computed(() => user.value?.role === 'system_admin');
  const logout = () => {
    generation++;
    tokenStorage.clear();
    user.value = null;
  };
  async function validate() {
    const operation = generation;
    const token = tokenStorage.get();
    if (!tokenStorage.get()) {
      user.value = null;
      return false;
    }
    try {
      const current = await api<User>('/user/profile');
      if (operation !== generation || token !== tokenStorage.get()) throw new SessionChangedError();
      if (current.role === 'tourist') {
        logout();
        return false;
      }
      user.value = current;
      return true;
    } catch (error) {
      if (operation !== generation || error instanceof SessionChangedError)
        throw new SessionChangedError();
      if (error instanceof ApiError && [401, 403].includes(error.status)) logout();
      throw error;
    }
  }
  async function login(username: string, password: string) {
    logout();
    const operation = generation;
    const result = await api<{ token: string; user: User }>('/admin/auth/login', 'POST', {
      username,
      password,
    });
    if (operation !== generation) throw new SessionChangedError();
    tokenStorage.set(result.token);
    user.value = result.user;
  }
  return { user, isSystem, login, logout, validate };
});
