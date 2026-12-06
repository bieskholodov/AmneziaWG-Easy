import { drizzle } from 'drizzle-orm/libsql';
import { migrate as drizzleMigrate } from 'drizzle-orm/libsql/migrator';
import { createClient } from '@libsql/client';
import { createDebug } from 'obug';
import { eq } from 'drizzle-orm';

import * as schema from '#db/schema';
import { createStore } from '#db/store';
import type { DBType } from '#db/types';
import { exec } from '#server/utils/cmd';

const DB_DEBUG = createDebug('Database');

export async function connect(options: {
  interfaceName: string;
  disableIpv6: boolean;
}) {
  const client = createClient({ url: 'file:/etc/wireguard/wg-easy.db' });
  const db = drizzle({ client, schema });
  try {
    await migrate(db);
    await renameInterface(db, options.interfaceName);
    await reconcileEgressDevice(db, options.interfaceName);
    if (options.disableIpv6) {
      await disableIpv6(db, options.interfaceName);
    }
    return {
      store: createStore(db, options.interfaceName),
      close: () => client.close(),
    };
  } catch (error) {
    client.close();
    throw error;
  }
}

async function migrate(db: DBType) {
  try {
    DB_DEBUG('Migrating database...');
    await drizzleMigrate(db, {
      migrationsFolder: './server/database/migrations',
    });
    DB_DEBUG('Migration complete');
  } catch (e) {
    if (e instanceof Error) {
      DB_DEBUG('Failed to migrate database:', e.message);
    }
    throw e;
  }
}

// If a saved egress device disappeared (for example, eth0 after switching to
// Docker host networking), select the device used by the host's default route.
// Keep an explicitly configured device whenever it still exists.
async function reconcileEgressDevice(db: DBType, interfaceName: string) {
  const wgInterface = await db.query.wgInterface.findFirst({
    where: eq(schema.wgInterface.name, interfaceName),
  });

  if (!wgInterface) {
    throw new Error('Interface not found');
  }

  try {
    const links = JSON.parse(
      await exec('ip -j link show', { log: false })
    ) as Array<{ ifname?: string }>;
    const linkNames = new Set(
      links.map((link) => link.ifname).filter((name): name is string => !!name)
    );

    if (linkNames.has(wgInterface.device)) {
      return;
    }

    const routes = JSON.parse(
      await exec('ip -j route show default', { log: false })
    ) as Array<{ dev?: string; metric?: number }>;
    const ipv6Routes = routes.length
      ? []
      : (JSON.parse(
          await exec('ip -6 -j route show default', { log: false })
        ) as Array<{ dev?: string; metric?: number }>);

    const egressDevice = [...routes, ...ipv6Routes]
      .filter(
        (route): route is { dev: string; metric?: number } =>
          !!route.dev && linkNames.has(route.dev)
      )
      .sort((a, b) => (a.metric ?? 0) - (b.metric ?? 0))[0]?.dev;

    if (!egressDevice) {
      DB_DEBUG(
        `Saved egress device "${wgInterface.device}" is missing and no default-route device could be detected; leaving it unchanged.`
      );
      return;
    }

    DB_DEBUG(
      `Saved egress device "${wgInterface.device}" is missing; switching to default-route device "${egressDevice}".`
    );
    await db
      .update(schema.wgInterface)
      .set({ device: egressDevice })
      .where(eq(schema.wgInterface.name, interfaceName));
  } catch (error) {
    DB_DEBUG('Could not reconcile the egress device:', error);
  }
}

// Renames the interface to the one specified in `WG_INTERFACE` then hooks, users, and clients via `ON UPDATE CASCADE`
async function renameInterface(db: DBType, interfaceName: string) {
  const wgInterface = await db.query.wgInterface.findFirst();

  if (!wgInterface) {
    throw new Error('Interface not found');
  }

  if (wgInterface.name === interfaceName) {
    return;
  }

  DB_DEBUG(`Renaming Interface ${wgInterface.name} to ${interfaceName}...`);
  await db
    .update(schema.wgInterface)
    .set({ name: interfaceName })
    .where(eq(schema.wgInterface.name, wgInterface.name));
}

async function disableIpv6(db: DBType, interfaceName: string) {
  // This should match the initial value migration
  const postUpMatch =
    ' ip6tables -t nat -A POSTROUTING -s {{ipv6Cidr}} -o {{device}} -j MASQUERADE; ip6tables -A INPUT -p udp -m udp --dport {{port}} -j ACCEPT; ip6tables -A FORWARD -i {{interface}} -j ACCEPT; ip6tables -A FORWARD -o {{interface}} -j ACCEPT;';
  const postDownMatch =
    ' ip6tables -t nat -D POSTROUTING -s {{ipv6Cidr}} -o {{device}} -j MASQUERADE; ip6tables -D INPUT -p udp -m udp --dport {{port}} -j ACCEPT; ip6tables -D FORWARD -i {{interface}} -j ACCEPT; ip6tables -D FORWARD -o {{interface}} -j ACCEPT;';

  await db.transaction(async (tx) => {
    const hooks = await tx.query.hooks.findFirst({
      where: eq(schema.hooks.id, interfaceName),
    });

    if (!hooks) {
      throw new Error('Hooks not found');
    }

    const postUp = hooks.postUp.replace(postUpMatch, '');
    const postDown = hooks.postDown.replace(postDownMatch, '');
    if (postUp === hooks.postUp && postDown === hooks.postDown) {
      DB_DEBUG('IPv6 hooks already disabled, skipping...');
      return;
    }

    DB_DEBUG('Disabling IPv6 hooks...');
    await tx
      .update(schema.hooks)
      .set({ postUp, postDown })
      .where(eq(schema.hooks.id, interfaceName));
  });
}
