<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import villagePlaceholder from '../assets/village-placeholder.jpg';

const props = withDefaults(
  defineProps<{
    src?: string | null;
    alt?: string;
    height?: string;
    radius?: string;
  }>(),
  {
    src: '',
    alt: '乡村风景封面',
    height: '168px',
    radius: '10px',
  },
);

const failed = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
  },
);

const displaySrc = computed(() => {
  const cleaned = props.src?.trim();
  if (!cleaned || failed.value) return villagePlaceholder;
  return cleaned;
});

function handleError() {
  if (displaySrc.value !== villagePlaceholder) {
    failed.value = true;
  }
}
</script>

<template>
  <div class="cover-box" :style="{ height, borderRadius: radius }">
    <img
      :src="displaySrc"
      :alt="alt"
      class="cover-box__img"
      loading="lazy"
      @error="handleError"
    />
    <slot />
  </div>
</template>

<style scoped>
.cover-box {
  position: relative;
  width: 100%;
  overflow: hidden;
  background: #e9f1ec;
  flex-shrink: 0;
}

.cover-box__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
