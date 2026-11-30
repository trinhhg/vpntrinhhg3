import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  runTelegramKvBackup,
  KV_BACKUP_CORE_KEYS,
  sendMail,
  SENDPULSE_HOUR_SAFE_LIMIT
} from '../worker.js';

describe('Worker Telegram KV Backup (Core Keys & Caption Placement)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('runTelegramKvBackup chỉ sao lưu 8 key cốt lõi (bỏ ADMIN_DEVICES & DEAD_LINKS) và gắn caption vào file cuối cùng', async () => {
    const store = new Map([
      ['ALL_LINKS', JSON.stringify([{ id: 'l1' }])],
      ['LINK_POOL', JSON.stringify([{ id: 'p1' }])],
      ['ALL_CMS', JSON.stringify({ settings: {} })],
      ['GLOBAL_ROUTER', JSON.stringify({ r: 1 })],
      ['GLOBAL_SUBS', JSON.stringify({ s: 1 })],
      ['ALL_PACKAGES', JSON.stringify([{ id: 't1' }])],
      ['FULFILLMENT_CONFIG', JSON.stringify({ ok: true })],
      ['GUIDES', JSON.stringify({ android: [] })],
      ['ADMIN_DEVICES', JSON.stringify([{ id: 'dev1' }])],
      ['DEAD_LINKS', JSON.stringify([{ id: 'dead1' }])],
      ['SYS_LOG', JSON.stringify([{ act: 'log' }])]
    ]);

    const env = {
      TELEGRAM_BOT_TOKEN: 'bot-token',
      TELEGRAM_CHAT_ID: '-100123456',
      VPN_KV: {
        get: vi.fn(async (k) => store.get(k) ?? null)
      }
    };

    let capturedForm = null;
    globalThis.fetch = vi.fn(async (url, opts) => {
      capturedForm = opts.body;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    expect(KV_BACKUP_CORE_KEYS).toEqual([
      'ALL_LINKS',
      'LINK_POOL',
      'ALL_CMS',
      'GLOBAL_ROUTER',
      'GLOBAL_SUBS',
      'ALL_PACKAGES',
      'FULFILLMENT_CONFIG',
      'GUIDES'
    ]);

    const res = await runTelegramKvBackup(env);
    expect(res.ok).toBe(true);
    expect(res.keysCount).toBe(8);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    const media = JSON.parse(capturedForm.get('media'));
    expect(media.length).toBe(8);
    for (let i = 0; i < 7; i++) {
      expect(media[i].caption).toBeUndefined();
    }
    expect(media[7].caption).toContain('#KV_BACKUP_');
    expect(media[7].caption).toContain('GLOBAL_SUBS');
    expect(media[7].caption).toContain('GUIDES');
    expect(media[7].caption).not.toContain('ADMIN_DEVICES');
    expect(media[7].caption).not.toContain('DEAD_LINKS');
  });
});

describe('Worker SendPulse 50/h Limit Pre-check & Instant Fallback', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('bỏ qua SendPulse và fallback ngay sang Brevo khi SP_HOUR_TRACKER đạt ngưỡng an toàn', async () => {
    const now = Date.now();
    const recentTimestamps = Array.from({ length: 48 }, (_, i) => now - i * 10000);
    const kvData = new Map([['SP_HOUR_TRACKER', JSON.stringify(recentTimestamps)]]);
    const kv = {
      get: vi.fn(async (k) => kvData.get(k) ?? null),
      put: vi.fn(async (k, v) => kvData.set(k, v)),
      delete: vi.fn(async (k) => kvData.delete(k))
    };

    const calledUrls = [];
    globalThis.fetch = vi.fn(async (url) => {
      calledUrls.push(String(url));
      return new Response(JSON.stringify({ messageId: 'brevo-ok' }), { status: 200 });
    });

    const env = {
      SENDPULSE_API_ID: 'sp-id',
      SENDPULSE_API_SECRET: 'sp-secret',
      SENDPULSE_SENDER_EMAIL: 'sender@example.com',
      BREVO_API_KEY: 'brevo-key',
      BREVO_SENDER_EMAIL: 'brevo@example.com'
    };

    expect(SENDPULSE_HOUR_SAFE_LIMIT).toBe(48);
    const res = await sendMail('khach@example.com', 'Test Sub', '<p>Hi</p>', env, {
      settings: { mailProvider: 'sendpulse' }
    }, kv);

    expect(calledUrls.some(u => u.includes('api.sendpulse.com'))).toBe(false);
    expect(calledUrls).toContain('https://api.brevo.com/v3/smtp/email');
    expect(res?.provider).toBe('brevo');
    expect(res?.fallback).toBe(true);
  });

  it('fallback ngay sang Google Apps Script khi vượt ngưỡng SendPulse và không có Brevo key', async () => {
    const now = Date.now();
    const recentTimestamps = Array.from({ length: 50 }, (_, i) => now - i * 5000);
    const kv = {
      get: vi.fn(async () => JSON.stringify(recentTimestamps)),
      put: vi.fn(async () => {}),
      delete: vi.fn(async () => {})
    };

    const calledUrls = [];
    globalThis.fetch = vi.fn(async (url) => {
      calledUrls.push(String(url));
      return new Response('ok', { status: 200 });
    });

    const env = {
      SENDPULSE_API_ID: 'sp-id',
      SENDPULSE_API_SECRET: 'sp-secret',
      SENDPULSE_SENDER_EMAIL: 'sender@example.com'
    };

    const res = await sendMail('khach@example.com', 'Test Sub', '<p>Hi</p>', env, {
      settings: { mailProvider: 'sendpulse' }
    }, kv);

    expect(calledUrls.some(u => u.includes('api.sendpulse.com'))).toBe(false);
    expect(calledUrls.some(u => u.includes('script.google.com'))).toBe(true);
    expect(res?.provider).toBe('google');
    expect(res?.fallback).toBe(true);
  });

  it('fallback ngay sang Brevo khi SendPulse trả lỗi HTTP 429', async () => {
    const kvData = new Map([['SP_HOUR_TRACKER', JSON.stringify([Date.now() - 1000])]]);
    const kv = {
      get: vi.fn(async (k) => kvData.get(k) ?? null),
      put: vi.fn(async (k, v) => kvData.set(k, v)),
      delete: vi.fn(async (k) => kvData.delete(k))
    };

    const calledUrls = [];
    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      calledUrls.push(u);
      if (u.includes('oauth/access_token')) {
        return new Response(JSON.stringify({ access_token: 'tok-123' }), { status: 200 });
      }
      if (u.includes('api.sendpulse.com/smtp/emails')) {
        return new Response('Rate limit exceeded', { status: 429 });
      }
      if (u.includes('api.brevo.com/v3/smtp/email')) {
        return new Response(JSON.stringify({ messageId: 'brevo-429-fallback' }), { status: 200 });
      }
      return new Response('ok', { status: 200 });
    });

    const env = {
      SENDPULSE_API_ID: 'sp-id',
      SENDPULSE_API_SECRET: 'sp-secret',
      SENDPULSE_SENDER_EMAIL: 'sender@example.com',
      BREVO_API_KEY: 'brevo-key',
      BREVO_SENDER_EMAIL: 'brevo@example.com'
    };

    const res = await sendMail('khach@example.com', 'Test Sub', '<p>Hi</p>', env, {
      settings: { mailProvider: 'sendpulse' }
    }, kv);

    expect(calledUrls).toContain('https://api.sendpulse.com/smtp/emails');
    expect(calledUrls).toContain('https://api.brevo.com/v3/smtp/email');
    expect(res?.provider).toBe('brevo');
    expect(res?.fallback).toBe(true);
  });
});
