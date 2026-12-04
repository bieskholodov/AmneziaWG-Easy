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

// Загружаем настройки клиентских конфигов (server/api/admin/userconfig.get.ts)
const { data: userConfig } = useFetch<{ host?: string; port?: number }>(
  '/api/admin/userconfig',
  {
    method: 'get',
    default: () => ({}),
  }
);

// Загружаем системные IP как резервный вариант (server/api/ip.get.ts)
const { data: ipList } = useFetch<Array<{ label: string; value: string }>>(
  '/api/ip',
  {
    method: 'get',
    default: () => [],
  }
);

const serverEndpoint = computed(() => {
  const configuredHost = userConfig.value?.host?.trim();
  const configuredPort = userConfig.value?.port || 51820;

  const publicIpv4 = ipList.value?.find(
    (item) => item.label === 'IPv4 - Public'
  )?.value;

  const fallbackHost =
    typeof window !== 'undefined' ? window.location.hostname : '';

  const host =
    configuredHost || publicIpv4 || fallbackHost || ipList.value?.[0]?.value;

  return host ? `${host}:${configuredPort}` : `${configuredPort}`;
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
