import { getConfig } from '@/lib/config';
import { logger } from '@/lib/log';
import { verifyWhatsAppSignature } from '@/lib/whatsapp';

export const dynamic = 'force-dynamic';

type WebhookPayload = {
  entry?: Array<{
    changes?: Array<{
      value?: {
        statuses?: Array<{ id?: string; status?: string }>;
      };
    }>;
  }>;
};

export function GET(request: Request): Response {
  const url = new URL(request.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  const config = getConfig();
  const expected = config.whatsapp.mode === 'cloud' ? config.whatsapp.verifyToken : null;

  if (mode === 'subscribe' && token && expected && token === expected) {
    logger.info({ event: 'whatsapp_webhook_verified' }, 'whatsapp webhook verified');
    return new Response(challenge ?? '', { status: 200 });
  }
  logger.warn({ reason: 'verification_failed' }, 'whatsapp webhook rejected');
  return new Response('Forbidden', { status: 403 });
}

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const signature = request.headers.get('x-hub-signature-256');
  const config = getConfig();
  const appSecret = config.whatsapp.mode === 'cloud' ? config.whatsapp.appSecret : null;

  if (!appSecret || !verifyWhatsAppSignature(rawBody, signature, appSecret)) {
    logger.warn(
      { reason: signature ? 'invalid_signature' : 'missing_signature' },
      'whatsapp webhook rejected',
    );
    return new Response('Forbidden', { status: 403 });
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    logger.warn({ reason: 'invalid_json' }, 'whatsapp webhook rejected');
    return new Response('Bad Request', { status: 400 });
  }

  // Delivery statuses only; message contents are never logged.
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const status of change.value?.statuses ?? []) {
        logger.info(
          { event: 'whatsapp_status', messageId: status.id, status: status.status },
          'whatsapp delivery status',
        );
      }
    }
  }
  return new Response('OK', { status: 200 });
}
