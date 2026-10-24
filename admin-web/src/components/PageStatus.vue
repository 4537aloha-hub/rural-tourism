<script setup lang="ts">
defineProps<{ loading?: boolean; error?: string; empty?: boolean }>();
defineEmits<{ retry: [] }>();
</script>
<template>
  <div v-if="loading" class="state-box" role="status">正在加载数据…</div>
  <div v-else-if="error" class="state-box error" role="alert">
    <p>{{ error }}</p>
    <button type="button" @click="$emit('retry')">重新加载</button>
  </div>
  <div v-else-if="empty" class="state-box">暂无符合条件的数据。</div>
</template>
