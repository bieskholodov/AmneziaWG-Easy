<template>
  <DropdownMenuRoot v-model:open="toggleState">
    <DropdownMenuTrigger
      class="header-control gap-2 rounded-full pr-1 pl-1 sm:pr-3"
      :aria-label="$t('account.title')"
    >
      <img
        :src="avatar"
        :alt="authStore.userData?.name || 'Avatar'"
        class="size-8 shrink-0 rounded-full bg-surface-hover object-cover"
      />
      <span class="hidden max-w-24 truncate xl:inline">
        {{ authStore.userData?.name }}
      </span>
      <ArrowDownIcon class="hidden size-3 sm:block" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent :side-offset="8" align="end" class="ui-menu w-56">
        <DropdownMenuLabel class="mb-1 border-b border-line px-3 py-3">
          <span class="block truncate font-medium text-foreground">
            {{ authStore.userData?.name }}
          </span>
          <span class="block truncate text-xs text-subtle">
            @{{ authStore.userData?.username }}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuItem as-child>
          <NuxtLink to="/" class="ui-menu-item">
            {{ $t('clients.title') }}
          </NuxtLink>
        </DropdownMenuItem>
        <DropdownMenuItem as-child>
          <NuxtLink to="/me" class="ui-menu-item">
            {{ $t('account.title') }}
          </NuxtLink>
        </DropdownMenuItem>
        <DropdownMenuItem
          v-if="
            authStore.userData &&
            hasPermissions(authStore.userData, 'admin', 'any')
          "
          as-child
        >
          <NuxtLink to="/admin" class="ui-menu-item">
            {{ $t('admin.title') }}
          </NuxtLink>
        </DropdownMenuItem>
        <DropdownMenuSeparator class="my-1 h-px bg-line" />
        <DropdownMenuItem class="ui-menu-item text-accent" @select="submit">
          <LogOutIcon class="size-4" />
          {{ $t('auth.logout') }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup lang="ts">
import { ArrowDownIcon, LogOutIcon } from '@lucide/vue';
import { sha256 } from 'js-sha256';

import { $fetch } from '#imports';

const authStore = useAuthStore();
const toggleState = ref(false);

const avatar = computed(() => {
  const source = (
    authStore.userData?.email ||
    authStore.userData?.name ||
    authStore.userData?.username ||
    'admin'
  )
    .toLowerCase()
    .trim();
  const hash = sha256(source);
  return `https://gravatar.com/avatar/${hash}.jpg?d=robohash`;
});

const _submit = useSubmit(
  (data) =>
    $fetch('/api/session', {
      method: 'delete',
      body: data,
    }),
  {
    revert: async () => {
      await navigateTo('/login');
    },
    noSuccessToast: true,
  }
);

function submit() {
  return _submit(undefined);
}
</script>
