import { getBookingByToken } from '@/domain/bookings';
import { getService } from '@/domain/schedule';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';

function icsDate(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

function escapeIcs(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; token: string }> },
): Promise<Response> {
  const { token } = await params;
  const db = getDb();
  const booking = getBookingByToken(db, token);
  if (booking?.status !== 'confirmed') {
    return new Response('Not found', { status: 404 });
  }
  const config = getConfig();
  const service = getService(db, booking.serviceId);
  const summary = `${service ? `${service.nameFr} / ${service.nameAr}` : 'Rendez-vous'} - ${config.shopName}`;
  const description = `${config.shopName}${config.shopPhone ? ` - ${config.shopPhone}` : ''}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Barber Booking//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${token}@barber`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(booking.startAt)}`,
    `DTEND:${icsDate(booking.endAt)}`,
    `SUMMARY:${escapeIcs(summary)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    `LOCATION:${escapeIcs(config.shopName)}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return new Response(`${lines.join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="rendez-vous.ics"',
      'Cache-Control': 'no-store',
    },
  });
}
