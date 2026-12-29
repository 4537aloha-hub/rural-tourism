<script setup lang="ts">
withDefaults(
  defineProps<{
    loading?: boolean;
    error?: string;
    empty?: boolean;
    emptyText?: string;
  }>(),
  {
    loading: false,
    error: '',
    empty: false,
    emptyText: '暂无符合条件的记录',
  },
);
defineEmits<{ retry: [] }>();
</script>

<template>
  <div v-if="loading" class="status-wrap">
    <el-skeleton :rows="5" animated />
  </div>
  <div v-else-if="error" class="status-wrap">
    <el-result icon="warning" title="数据加载遇到问题" :sub-title="error">
      <template #extra>
        <el-button type="primary" @click="$emit('retry')">重新加载</el-button>
      </template>
    </el-result>
  </div>
  <div v-else-if="empty" class="status-wrap">
    <el-empty :description="emptyText" :image-size="96" />
  </div>
</template>

<style scoped>
.status-wrap {
  padding: 24px 8px;
}
</style>
