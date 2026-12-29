<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app';
import { useSessionStore } from './stores/session';
onLaunch(() => useSessionStore().hydrate());
</script>

<style lang="scss">
@use './styles/motion.scss';
@use './styles/theme.scss';
@use './styles/design-system.scss';
</style>
