import { Resolver } from 'node:dns/promises';
import { networkInterfaces } from 'node:os';

import { normalizeIp, parseIp, stringifyIp } from 'ip-bigint';
import { createError } from 'nuxt/server';
import { parseCidr } from 'cidr-tools';

import { cacheFunction } from '#server/utils/cache';
import type { InterfaceCidrUpdateType } from '#shared/contracts/interface';
import type { ClientNextIpType } from '#db/repositories/client/types';

type ParsedCidr = ReturnType<typeof parseCidr>;

export function normalizePrefix(value: string) {
  if (value.includes('%')) {
    throw new Error('Site routes cannot include an IPv6 zone ID');
  }
  // Always use the network address and an explicit mask, even for host routes.
  const { start, version, prefix } = parseCidr(value);
  return `${stringifyIp({ number: start, version }, { hexify: true })}/${prefix}`;
}

export function normalizeAddress(address: string) {
  return normalizeIp(address, { hexify: true });
}

function gatewayNumber(cidr: ParsedCidr) {
  const { number } = parseIp(cidr.ip);
  // Network-address CIDRs keep the first host as the gateway for older setups.
  return number === cidr.start ? cidr.start + 1n : number;
}

export function getGatewayAddress(cidr: ParsedCidr) {
  return stringifyIp(
    { number: gatewayNumber(cidr), version: cidr.version },
    { hexify: true }
  );
}

export function assertSubnetCapacity(
  cidrs: InterfaceCidrUpdateType,
  count: number
) {
  for (const value of [cidrs.ipv4Cidr, cidrs.ipv6Cidr]) {
    const pool = parseCidr(value);
    const reserved = new Set([pool.start, pool.end]);
    const gateway = gatewayNumber(pool);
    if (gateway <= pool.end) {
      reserved.add(gateway);
    }
    if (BigInt(count) > pool.end - pool.start + 1n - BigInt(reserved.size)) {
      throw createError({
        status: 422,
        message: `Maximum number of clients reached for ${value}. Choose a larger IPv${pool.version} subnet.`,
      });
    }
  }
}

/** Match the allocation pool: reserve the network, server, and last address. */
export function isClientAddress(address: string, cidr: ParsedCidr) {
  const { number, version } = parseIp(address);
  return (
    version === cidr.version &&
    number > cidr.start &&
    number < cidr.end &&
    number !== gatewayNumber(cidr)
  );
}

export function nextIP(cidr: ParsedCidr, clients: ClientNextIpType[]) {
  const usedAddresses = new Set(
    clients.map((client) =>
      normalizeAddress(client[`ipv${cidr.version}Address`])
    )
  );

  return nextIPFromUsedAddresses(cidr, usedAddresses);
}

export function nextIPFromUsedAddresses(
  cidr: ParsedCidr,
  usedAddresses: Set<string>
) {
  const { version } = cidr;
  const gateway = gatewayNumber(cidr);
  for (let i = cidr.start + 1n; i < cidr.end; i++) {
    if (i === gateway) {
      continue;
    }
    const currentIp = stringifyIp({ number: i, version }, { hexify: true });

    if (!usedAddresses.has(currentIp)) {
      return currentIp;
    }
  }

  throw new Error('Maximum number of clients reached', {
    cause: `IPv${version} Address Pool exhausted`,
  });
}

// use opendns to get public ip
const dnsServers = {
  ip4: ['208.67.222.222'],
  ip6: ['2620:119:35::35'],
  ip: 'myip.opendns.com',
};

async function getPublicInformation() {
  // Resolve address families and reverse lookups concurrently: a slow IPv6
  // resolver must not hold up IPv4 information (or vice versa).
  const [ipv4, ipv6] = await Promise.all([getPublicIpv4(), getPublicIpv6()]);
  const [ptr4, ptr6] = await Promise.all([
    ipv4 ? getReverseDns(ipv4) : Promise.resolve([]),
    ipv6 ? getReverseDns(ipv6) : Promise.resolve([]),
  ]);
  const hostnames = [...new Set([...ptr4, ...ptr6])];

  return { ipv4, ipv6, hostnames };
}

// Node's DNS Resolver has no per-query deadline. Cancel a stalled resolver so
// DNS outages cannot leave the initial Home Assistant page waiting indefinitely.
async function resolveWithTimeout<T>(
  resolver: Resolver,
  query: () => Promise<T>,
  timeoutMs = 2000
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      query(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          resolver.cancel();
          reject(new Error('DNS query timed out'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

async function getPublicIpv4() {
  try {
    const resolver = new Resolver();
    resolver.setServers(dnsServers.ip4);
    const ipv4 = await resolveWithTimeout(resolver, () => resolver.resolve4(dnsServers.ip));
    return ipv4[0];
  } catch {
    return null;
  }
}

async function getPublicIpv6() {
  try {
    const resolver = new Resolver();
    resolver.setServers(dnsServers.ip6);
    const ipv6 = await resolveWithTimeout(resolver, () => resolver.resolve6(dnsServers.ip));
    return ipv6[0];
  } catch {
    return null;
  }
}

async function getReverseDns(ip: string) {
  try {
    const resolver = new Resolver();
    resolver.setServers([...dnsServers.ip4, ...dnsServers.ip6]);
    const ptr = await resolveWithTimeout(resolver, () => resolver.reverse(ip));
    return ptr;
  } catch {
    return [];
  }
}

function getPrivateInformation(interfaceName: string) {
  const interfaces = networkInterfaces();

  const interfaceNames = Object.keys(interfaces);

  const obj: Record<string, { ipv4: string[]; ipv6: string[] }> = {};

  for (const name of interfaceNames) {
    if (name === interfaceName) {
      continue;
    }

    const iface = interfaces[name];
    if (!iface) {
      continue;
    }

    for (const { family, internal, address } of iface) {
      if (internal) {
        continue;
      }
      if (!obj[name]) {
        obj[name] = {
          ipv4: [],
          ipv6: [],
        };
      }
      if (family === 'IPv4') {
        obj[name].ipv4.push(address);
      } else if (family === 'IPv6') {
        obj[name].ipv6.push(address);
      }
    }
  }

  return obj;
}

/**
 * Read the LAN address from Home Assistant Supervisor rather than the
 * add-on container's network interfaces. This is optional so the app also
 * works outside Home Assistant or when the Supervisor API is unavailable.
 */
async function getHomeAssistantHostIpv4(): Promise<string | null> {
  const token = process.env.SUPERVISOR_TOKEN;
  if (!token) {
    return null;
  }

  try {
    const response = await fetch('http://supervisor/network/info', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      return null;
    }

    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object') {
      return null;
    }
    const data = (payload as { data?: unknown }).data;
    if (!data || typeof data !== 'object') {
      return null;
    }

    const rawInterfaces = (data as { interfaces?: unknown }).interfaces;
    const interfaces = Array.isArray(rawInterfaces)
      ? rawInterfaces
      : rawInterfaces && typeof rawInterfaces === 'object'
        ? Object.values(rawInterfaces)
        : [];

    const ordered = [...interfaces].sort((a, b) => {
      const primary = (value: unknown) =>
        value && typeof value === 'object' &&
        (value as { primary?: unknown }).primary === true ? 1 : 0;
      return primary(b) - primary(a);
    });

    for (const item of ordered) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const iface = item as {
        enabled?: unknown;
        connected?: unknown;
        primary?: unknown;
        ipv4?: { address?: unknown; ip_address?: unknown } | null;
      };
      if (iface.enabled === false || iface.connected === false) {
        continue;
      }

      const rawAddresses = iface.ipv4?.address ?? iface.ipv4?.ip_address;
      const addresses = Array.isArray(rawAddresses)
        ? rawAddresses
        : typeof rawAddresses === 'string'
          ? [rawAddresses]
          : [];

      for (const rawAddress of addresses) {
        if (typeof rawAddress !== 'string') {
          continue;
        }
        const address = rawAddress.split('/')[0];
        const octets = address.split('.').map(Number);
        if (
          octets.length !== 4 ||
          octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
        ) {
          continue;
        }

        const [a, b] = octets;
        const isPrivate =
          a === 10 ||
          (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && b === 168);
        if (isPrivate) {
          return address;
        }
      }
    }
  } catch {
    // The Supervisor API may be unavailable or not permitted for this add-on.
  }

  return null;
}

export async function getIpInformation(interfaceName: string) {
  const results = [];

  // Supervisor lookup and public DNS discovery are independent. Run them in
  // parallel so the 3-second Supervisor deadline does not stack with DNS timeouts.
  const [hostIpv4, publicInfo] = await Promise.all([
    getHomeAssistantHostIpv4(),
    cachedGetPublicInformation(),
  ]);

  if (hostIpv4) {
    results.push({
      value: hostIpv4,
      label: 'IPv4 - Home Assistant Host',
    });
  }
  if (publicInfo.ipv4) {
    results.push({
      value: publicInfo.ipv4,
      label: 'IPv4 - Public',
    });
  }
  if (publicInfo.ipv6) {
    results.push({
      value: `[${publicInfo.ipv6}]`,
      label: 'IPv6 - Public',
    });
  }
  for (const hostname of publicInfo.hostnames) {
    results.push({
      value: hostname,
      label: 'Hostname - Public',
    });
  }

  const privateInfo = getPrivateInformation(interfaceName);
  for (const [name, { ipv4, ipv6 }] of Object.entries(privateInfo)) {
    for (const ip of ipv4) {
      results.push({
        value: ip,
        label: `IPv4 - ${name}`,
      });
    }
    for (const ip of ipv6) {
      results.push({
        value: `[${ip}]`,
        label: `IPv6 - ${name}`,
      });
    }
  }

  return results;
}

/**
 * Fetch public IP Information
 * @cache Response is cached for 15 min
 */
const cachedGetPublicInformation = cacheFunction(getPublicInformation, {
  expiry: 15 * 60 * 1000,
});
