import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET, POST } from '@/app/api/whatsapp/webhook/route';
import { getConfig, resetConfigForTests } from '@/lib/config';
import type { FetchLike } from '@/lib/fetch';
import { sendWhatsAppTemplate, verifyWhatsAppSignature } from '@/lib/whatsapp';

const APP_SECRET = 'app-secret';
const WEBHOOK_URL = 'http://localhost/api/whatsapp/webhook';

function sign(body: string, secret = APP_SECRET): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

beforeEach(() => {
  process.env.WHATSAPP_TOKEN = 'wa-token';
  process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-id';
  process.env.WHATSAPP_TEMPLATE_NAME = 'appointment_reminder';
  process.env.WHATSAPP_TEMPLATE_LANG = 'fr';
  process.env.WHATSAPP_APP_SECRET = APP_SECRET;
  process.env.WHATSAPP_VERIFY_TOKEN = 'verify-token';
  resetConfigForTests();
});

afterEach(() => {
  for (const key of [
    'WHATSAPP_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_TEMPLATE_NAME',
    'WHATSAPP_TEMPLATE_LANG',
    'WHATSAPP_APP_SECRET',
    'WHATSAPP_VERIFY_TOKEN',
  ]) {
    delete process.env[key];
  }
  resetConfigForTests();
});

describe('verifyWhatsAppSignature', () => {
  const body = '{"object":"whatsapp_business_account"}';

  it('accepts Meta HMAC-SHA256 signatures and rejects everything else', () => {
    expect(verifyWhatsAppSignature(body, sign(body), APP_SECRET)).toBe(true);
    expect(verifyWhatsAppSignature(body, sign(body), 'other-secret')).toBe(false);
    expect(verifyWhatsAppSignature(`${body} `, sign(body), APP_SECRET)).toBe(false);
    expect(verifyWhatsAppSignature(body, null, APP_SECRET)).toBe(false);
    expect(verifyWhatsAppSignature(body, 'md5=abc', APP_SECRET)).toBe(false);
    expect(verifyWhatsAppSignature(body, 'sha256=zz', APP_SECRET)).toBe(false);
  });
});

describe('sendWhatsAppTemplate', () => {
  it('posts the approved template to the pinned Graph version', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl: FetchLike = async (input, init) => {
      calls.push({ url: String(input), init });
      return Response.json({ messages: [{ id: 'wamid.1' }] });
    };
    const result = await sendWhatsAppTemplate(
      getConfig(),
      {
        to: '+21612345678',
        templateName: 'appointment_reminder',
        language: 'fr',
        parameters: ['Ali', 'Coupe', '2026-06-16', '11:00', 'Salon'],
      },
      fetchImpl,
    );
    expect(result.messageId).toBe('wamid.1');
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v25.0/phone-id/messages');
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get('authorization')).toBe('Bearer wa-token');
    const body = JSON.parse(String(calls[0]?.init?.body)) as {
      to: string;
      template: { name: string; language: { code: string }; components: unknown[] };
    };
    expect(body.to).toBe('+21612345678');
    expect(body.template.name).toBe('appointment_reminder');
    expect(body.template.language.code).toBe('fr');
    expect(body.template.components).toHaveLength(1);
  });

  it('throws on a non-OK Graph response', async () => {
    const failing: FetchLike = async () => new Response('nope', { status: 401 });
    await expect(
      sendWhatsAppTemplate(
        getConfig(),
        { to: '+21612345678', templateName: 't', language: 'fr', parameters: [] },
        failing,
      ),
    ).rejects.toThrow(/401/);
  });
});

describe('WhatsApp webhook', () => {
  it('answers the Meta verification challenge only with the right token', async () => {
    const ok = GET(
      new Request(
        `${WEBHOOK_URL}?hub.mode=subscribe&hub.verify_token=verify-token&hub.challenge=challenge-123`,
      ),
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('challenge-123');

    const wrong = GET(
      new Request(`${WEBHOOK_URL}?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=x`),
    );
    expect(wrong.status).toBe(403);
  });

  it('rejects unsigned or badly signed posts before processing', async () => {
    const body = '{"entry":[]}';
    const unsigned = await POST(new Request(WEBHOOK_URL, { method: 'POST', body }));
    expect(unsigned.status).toBe(403);

    const bad = await POST(
      new Request(WEBHOOK_URL, {
        method: 'POST',
        body,
        headers: { 'x-hub-signature-256': sign(body, 'wrong') },
      }),
    );
    expect(bad.status).toBe(403);
  });

  it('accepts a signed status payload and rejects signed invalid JSON', async () => {
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.1', status: 'delivered' }] } }] }],
    });
    const ok = await POST(
      new Request(WEBHOOK_URL, {
        method: 'POST',
        body,
        headers: { 'x-hub-signature-256': sign(body) },
      }),
    );
    expect(ok.status).toBe(200);

    const broken = '{not-json';
    const bad = await POST(
      new Request(WEBHOOK_URL, {
        method: 'POST',
        body: broken,
        headers: { 'x-hub-signature-256': sign(broken) },
      }),
    );
    expect(bad.status).toBe(400);
  });
});
