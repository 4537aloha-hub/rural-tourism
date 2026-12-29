<script setup lang="ts">
defineProps<{
  page: number;
  total: number;
  pageSize: number;
  busy?: boolean;
}>();
defineEmits<{ change: [page: number] }>();
</script>

<template>
  <div v-if="total > 0" class="pager-bar tabular-nums">
    <span class="pager-bar__summary">共 {{ total }} 条记录</span>
    <el-pagination
      background
      layout="prev, pager, next"
      :current-page="page"
      :page-size="pageSize"
      :total="total"
      :disabled="busy"
      @current-change="$emit('change', $event)"
    />
  </div>
</template>

<style scoped>
.pager-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 16px;
  margin-top: 16px;
  border-top: 1px solid var(--eco-border);
  flex-wrap: wrap;
}

.pager-bar__summary {
  font-size: 13px;
  color: var(--eco-text-muted);
}
</style>
