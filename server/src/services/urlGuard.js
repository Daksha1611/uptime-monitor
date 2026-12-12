import dns from 'node:dns';
import net from 'node:net';

/**
 * SSRF protection. Users choose which URLs the server requests, so without a
 * guard someone could point a monitor at internal services (localhost, the
 * cloud metadata endpoint 169.254.169.254, private LAN hosts) and use the
 * response status/timing to probe them.
 */
// Two separate lists: Node's BlockList also matches IPv4 addresses against
// IPv6 rules (as IPv4-mapped addresses), so the ::ffff:0:0/96 rule below
// would otherwise block every IPv4 address.
const ipv4Blocked = new net.BlockList();
const ipv6Blocked = new net.BlockList();
[
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (includes cloud metadata)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
].forEach(([addr, prefix]) => ipv4Blocked.addSubnet(addr, prefix, 'ipv4'));
[
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['::ffff:0:0', 96], // IPv4-mapped (could smuggle a private IPv4 address)
  ['64:ff9b::', 96], // NAT64
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
].forEach(([addr, prefix]) => ipv6Blocked.addSubnet(addr, prefix, 'ipv6'));

export function isPrivateAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return ipv4Blocked.check(address, 'ipv4');
  if (family === 6) return ipv6Blocked.check(address, 'ipv6');
  return true; // not an IP at all: refuse rather than guess
}

/**
 * Drop-in replacement for dns.lookup that refuses private addresses.
 * Passed to http.request so the check happens on the exact IP being
 * connected to, which also defeats DNS-rebinding tricks.
 */
export function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const blocked = addresses.find((a) => isPrivateAddress(a.address));
    if (blocked) {
      return callback(new Error(`Blocked private address ${blocked.address} for ${hostname}`));
    }
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

/**
 * Validates a monitor URL when it is created or edited, so users get a clear
 * error up front instead of a monitor that silently fails every check.
 * Returns an error message, or null if the URL is acceptable.
 */
export async function validateTargetUrl(rawUrl, { allowPrivate = false } = {}) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'Must be a valid URL';
  }
  if (!['http:', 'https:'].includes(url.protocol)) return 'Only http and https URLs are supported';
  if (url.username || url.password) return 'URLs with embedded credentials are not allowed';
  if (allowPrivate) return null;

  const host = url.hostname.replace(/^\[|\]$/g, ''); // strip IPv6 brackets
  if (net.isIP(host)) {
    return isPrivateAddress(host) ? 'Private and internal addresses cannot be monitored' : null;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    return 'Private and internal addresses cannot be monitored';
  }
  try {
    const addresses = await dns.promises.lookup(host, { all: true });
    if (addresses.some((a) => isPrivateAddress(a.address))) {
      return 'Private and internal addresses cannot be monitored';
    }
  } catch {
    return `Could not resolve host "${host}"`;
  }
  return null;
}
