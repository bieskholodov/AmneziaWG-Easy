<template>
  <a
    :href="`${baseUrl}/api/client/${client.id}/configuration`"
    download
    class="icon-button"
    :title="label"
    :aria-label="label"
  >
    <DownloadIcon class="size-4" />
  </a>
</template>

<script setup lang="ts">
import { DownloadIcon } from '@lucide/vue';

const props = defineProps<{
  client: LocalClient;
}>();

const config = useRuntimeConfig();
const baseUrl = computed(() => config.app.baseURL.replace(/\/$/, ''));

const { t } = useI18n();
const label = computed(() =>
  props.client.hasPrivateKey
    ? t('clients.configuration.download')
    : t('clients.configuration.downloadTemplate')
);
</script>

