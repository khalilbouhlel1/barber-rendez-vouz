import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from './config';
import type { FetchLike } from './fetch';

export const WHATSAPP_GRAPH_VERSION = 'v25.0';

export type WhatsAppTemplateMessage = {
  to: string;
  templateName: string;
  language: string;
  parameters: string[];
};

export async function sendWhatsAppTemplate(
  config: Config,
  message: WhatsAppTemplateMessage,
  fetchImpl: FetchLike = fetch,
): Promise<{ messageId: string }> {
  if (config.whatsapp.mode !== 'cloud') throw new Error('WhatsApp Cloud API is not configured');
  const url = `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${config.whatsapp.phoneNumberId}/messages`;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.whatsapp.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: message.to,
      type: 'template',
      template: {
        name: message.templateName,
        language: { code: message.language },
        components: [
          {
            type: 'body',
            parameters: message.parameters.map((text) => ({ type: 'text', text })),
          },
        ],
      },
    }),
  });
  if (!response.ok) throw new Error(`WhatsApp send failed with ${response.status}`);
  const data = (await response.json()) as { messages?: Array<{ id?: string }> };
  return { messageId: data.messages?.[0]?.id ?? '' };
}

/** Meta signs the raw request body with HMAC-SHA256 using the app secret. */
export function verifyWhatsAppSignature(
  rawBody: string,
  signature: string | null,
  appSecret: string,
): boolean {
  if (!signature?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody, 'utf8').digest();
  const given = Buffer.from(signature.slice('sha256='.length), 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
