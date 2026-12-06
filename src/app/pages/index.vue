<template>
  <main class="page-container">
    <div class="mb-7 flex items-end justify-between gap-4">
      <div>
        <p class="eyebrow mb-3 flex items-center gap-2">
          <ShieldIcon class="size-5 text-accent" />
          AmneziaWG
          <span class="text-line">/</span>
          {{ $t('clients.title') }}
        </p>
        <h1 class="page-title">{{ $t('clients.title') }}</h1>
        <p class="mt-3 text-sm text-subtle">
          {{ $t('clients.description') }}
        </p>
      </div>
    </div>

    <!-- Компактная плашка статуса сервера -->
    <div
      class="surface mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2.5 text-xs"
    >
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <!-- Статус службы -->
        <span class="inline-flex items-center gap-1.5 font-medium">
          <span
            class="size-2 rounded-full"
            :class="
              clientsStore.error
                ? 'bg-warning ring-4 ring-warning/15'
                : 'bg-success ring-4 ring-success/15'
            "
          />
          <span :class="clientsStore.error ? 'text-warning' : 'text-foreground'">
            {{ clientsStore.error ? 'Offline' : 'Active' }}
          </span>
        </span>

        <span class="text-line">|</span>

        <!-- Адреса сервера: локальный IP, домен и внешний IP -->
        <span class="inline-flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-subtle">
          <span class="inline-flex items-center gap-1.5" title="Внутренний IPv4">
            <ServerIcon class="size-3.5 text-accent" />
            <span class="text-subtle">LAN</span>
            <span class="text-foreground">{{ internalIp }}</span>
          </span>
          <span class="inline-flex items-center gap-1.5" title="Домен из настроек установки">
            <span class="text-subtle">Domain</span>
            <span class="text-foreground">{{ configuredHost }}</span>
          </span>
          <span class="inline-flex items-center gap-1.5" title="Обнаруженный внешний IPv4">
            <span class="text-subtle">WAN</span>
            <span class="text-foreground">{{ externalIp }}</span>
            <span class="rounded bg-surface-hover px-1.5 py-0.5 text-[11px]">
              UDP {{ serverPort }}
            </span>
          </span>
        </span>

        <!-- Количество клиентов онлайн -->
        <span
          v-if="clientsStore.clients"
          class="hidden items-center gap-1.5 text-subtle sm:inline-flex"
        >
          <UsersIcon class="size-3.5" />
          <span>
            <strong class="font-medium text-foreground">{{ onlineCount }}</strong>
            / {{ clientsStore.pagination.total }}
          </span>
        </span>
      </div>

      <!-- Суммарная текущая скорость -->
      <div class="flex items-center gap-3 font-mono text-subtle">
        <span
          class="inline-flex items-center gap-1 text-foreground"
          title="Входящий трафик (Download)"
        >
          <ArrowDownIcon class="size-3.5 text-success" />
          {{ formatBitrate(totalSpeed.rx) }}
        </span>
        <span class="text-line">·</span>
        <span
          class="inline-flex items-center gap-1 text-foreground"
          title="Исходящий трафик (Upload)"
        >
          <ArrowUpIcon class="size-3.5 text-accent" />
          {{ formatBitrate(totalSpeed.tx) }}
        </span>
      </div>
    </div>

    <div class="surface p-4 sm:p-5">
      <div class="flex flex-wrap gap-3">
        <ClientsSearch class="w-full sm:min-w-0 sm:flex-1" />
        <ClientsNew trigger-class="w-full sm:w-auto" />
      </div>
      <ClientsFilters class="mt-4 border-t border-line pt-4" />
    </div>
    <div
      class="mt-6 mb-3 flex items-center justify-between gap-3 text-xs text-subtle"
    >
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{{ $t('clients.list.title') }}</span>
        <button
          v-if="clientsStore.clients?.length || bulkMode"
          type="button"
          class="inline-flex min-h-8 items-center gap-1.5 text-subtle hover:text-foreground disabled:opacity-45"
          :aria-pressed="bulkMode"
          :disabled="clientsStore.isApplyingBulk"
          @click="toggleBulkMode"
        >
          <XIcon v-if="bulkMode" class="size-3.5" aria-hidden="true" />
          <ListChecksIcon v-else class="size-3.5" aria-hidden="true" />
          {{ $t(bulkMode ? 'clients.bulk.done' : 'clients.bulk.title') }}
        </button>
        <button
          v-if="clientsStore.hasActiveFilters"
          type="button"
          class="inline-flex min-h-8 items-center gap-1 font-medium text-accent hover:text-accent-hover"
          @click="clientsStore.clearFilters()"
        >
          <XIcon class="size-3.5" aria-hidden="true" />
          {{ $t('clients.filters.clear') }}
        </button>
      </div>
      <span v-if="clientsStore.error" class="text-warning">
        {{ $t('clients.list.connectionIssue') }}
      </span>
      <span
        v-else-if="clientsStore.isUpdatingList"
        role="status"
        class="flex items-center gap-2"
      >
        <LoaderCircleIcon class="size-3 animate-spin" aria-hidden="true" />
        {{ $t('common.loading') }}
      </span>
      <span v-else class="flex items-center gap-2">
        <span class="size-1.5 rounded-full bg-success ring-4 ring-success/10" />
        {{ $t('clients.list.autoRefresh') }}
      </span>
    </div>
    <div v-if="clientsStore.error" role="alert" class="callout mb-4">
      <TriangleAlertIcon class="size-5 shrink-0 text-warning" />
      <span class="flex-1">{{ $t('clients.list.loadError') }}</span>
      <button class="font-semibold text-accent" @click="clientsStore.refresh()">
        {{ $t('common.actions.retry') }}
      </button>
    </div>
    <ClientsBulkActions v-if="bulkMode" />
    <ClientsList v-if="clientsStore.clients?.length" :selectable="bulkMode" />
    <ClientsEmpty v-else-if="clientsStore.clients" />
    <div
      v-else-if="!clientsStore.error"
      role="status"
      class="surface flex min-h-56 items-center justify-center gap-3 text-subtle"
    >
      <LoaderCircleIcon class="size-5 animate-spin" />
      {{ $t('common.loading') }}
    </div>
    <ClientsPagination v-if="clientsStore.clients" />
    <p class="mt-5 flex items-start gap-2 text-xs leading-relaxed text-subtle">
      <InfoIcon class="mt-0.5 size-4 shrink-0 text-accent" />
      {{ $t('clients.list.hint') }}
    </p>
  </main>
</template>

<script setup lang="ts">
import {
  ArrowDownIcon,
  ArrowUpIcon,
  InfoIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  ServerIcon,
  ShieldIcon,
  TriangleAlertIcon,
  UsersIcon,
  XIcon,
} from '@lucide/vue';

const globalStore = useGlobalStore();
const clientsStore = useClientsStore();
const bulkMode = ref(false);

function toggleBulkMode() {
  bulkMode.value = !bulkMode.value;
  clientsStore.clearSelection();
}

// Адреса берём на сервере: LAN/WAN из ip-info, домен и порт — из настроек установки.
const { data: serverConfig } = useFetch('/api/admin/userconfig', {
  method: 'get',
});
const { data: ipList } = useFetch('/api/admin/ip-info', {
  method: 'get',
  // Do not block server-side rendering on external DNS or Supervisor networking.
  // The address badges populate in the browser after the page is visible.
  server: false,
  default: () => [],
});

const internalIp = computed(() => {
  // Only show the host LAN address supplied by Home Assistant Supervisor.
  // Container interface addresses can be Docker-private IPs, not the host LAN.
  const hostAddress = (ipList.value ?? []).find(
    (item) => item.label === 'IPv4 - Home Assistant Host'
  );
  return hostAddress?.value ?? '—';
});

const configuredHost = computed(() => serverConfig.value?.host || '—');
const serverPort = computed(() => serverConfig.value?.port || '—');

const externalIp = computed(() => {
  const publicAddress = (ipList.value ?? []).find(
    (item) => item.label === 'IPv4 - Public'
  );
  return publicAddress?.value ?? '—';
});

// Считаем клиентов, у которых было рукопожатие в последние 3 минуты
const onlineCount = computed(() => {
  if (!clientsStore.clients) return 0;
  const threeMinutesAgo = Date.now() - 3 * 60 * 1000;
  return clientsStore.clients.filter((client) => {
    if (!client.enabled || !client.latestHandshakeAt) return false;
    return new Date(client.latestHandshakeAt).getTime() > threeMinutesAgo;
  }).length;
});

// Суммируем текущую скорость по всем клиентам из LocalClient
const totalSpeed = computed(() => {
  if (!clientsStore.clients) return { rx: 0, tx: 0 };
  return clientsStore.clients.reduce(
    (acc, client) => {
      acc.rx += Math.max(0, client.transferRxCurrent || 0);
      acc.tx += Math.max(0, client.transferTxCurrent || 0);
      return acc;
    },
    { rx: 0, tx: 0 }
  );
});

function formatBitrate(bytesPerSec: number): string {
  const bitsPerSec = bytesPerSec * 8;
  if (bitsPerSec < 1000) return `${Math.round(bitsPerSec)} bit/s`;
  if (bitsPerSec < 1_000_000) return `${(bitsPerSec / 1000).toFixed(1)} kbit/s`;
  if (bitsPerSec < 1_000_000_000)
    return `${(bitsPerSec / 1_000_000).toFixed(1)} Mbit/s`;
  return `${(bitsPerSec / 1_000_000_000).toFixed(2)} Gbit/s`;
}

const initialRefresh = clientsStore.refresh();
let pageMounted = false;

const { resume: resumePolling } = useTimeoutPoll(
  async () => {
    try {
      await clientsStore.refresh({
        updateCharts: globalStore.uiShowCharts,
      });
    } catch (error) {
      console.error(error);
    }
  },
  1000,
  { immediate: false }
);

onMounted(() => {
  pageMounted = true;

  void initialRefresh.catch(console.error).finally(() => {
    if (pageMounted) {
      resumePolling();
    }
  });
});

onUnmounted(() => {
  pageMounted = false;
  clientsStore.clearSelection();
});
</script>
