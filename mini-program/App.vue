<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app';
import { useSessionStore } from './stores/session';
onLaunch(() => useSessionStore().hydrate());
</script>

<style lang="scss">
@use './styles/theme.scss';
</style>
