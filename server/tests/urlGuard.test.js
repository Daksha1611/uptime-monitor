import { describe, expect, it } from 'vitest';
import { isPrivateAddress, validateTargetUrl } from '../src/services/urlGuard.js';

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254', // cloud metadata endpoint
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    'fd00::1',
    'fe80::1',
  ])('blocks %s', (addr) => {
    expect(isPrivateAddress(addr)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111'])('allows %s', (addr) => {
    expect(isPrivateAddress(addr)).toBe(false);
  });

  it('treats non-IP strings as blocked', () => {
    expect(isPrivateAddress('not-an-ip')).toBe(true);
  });
});

describe('validateTargetUrl', () => {
  it('rejects malformed URLs', async () => {
    expect(await validateTargetUrl('not a url')).toBe('Must be a valid URL');
  });

  it('rejects non-http protocols', async () => {
    expect(await validateTargetUrl('ftp://example.com')).toMatch(/http and https/);
    expect(await validateTargetUrl('file:///etc/passwd')).toMatch(/http and https/);
  });

  it('rejects embedded credentials', async () => {
    expect(await validateTargetUrl('https://user:pass@example.com')).toMatch(/credentials/);
  });

  it.each([
    'http://127.0.0.1:5000',
    'http://localhost:3000',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/',
    'http://192.168.0.10',
  ])('rejects internal target %s', async (url) => {
    expect(await validateTargetUrl(url)).toMatch(/Private and internal/);
  });

  it('accepts a public IP literal without a DNS lookup', async () => {
    expect(await validateTargetUrl('https://1.1.1.1')).toBeNull();
  });

  it('allows internal targets when explicitly enabled for local development', async () => {
    expect(await validateTargetUrl('http://localhost:3000', { allowPrivate: true })).toBeNull();
  });
});
