import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { pool, transaction, type Queryable } from './db.js';
import { bookingEmailColumns, bookingEmailEligible, queueHotelBookingEmails } from './hotel-booking-emails.js';
import type { BookingEmailDetails } from './booking-email-content.js';

type EmailBody = { subject: string; text: string };
export type DeliveryEmail = EmailBody & { id: string; recipient: string };
export type EmailSender = (email: DeliveryEmail) => Promise<void>;

function encryptionKey(): Buffer {
  const key = process.env.EMAIL_OUTBOX_KEY;
  if (!key || !/^[a-fA-F0-9]{64}$/.test(key)) throw new Error('EMAIL_OUTBOX_KEY must be a 64-character hexadecimal key');
  return Buffer.from(key, 'hex');
}

export function emailReady(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.EMAIL_FROM && process.env.EMAIL_OUTBOX_KEY);
}

export function validateEmailConfiguration(): void {
  if (process.env.EMAIL_OUTBOX_KEY) encryptionKey();
  if (!process.env.SMTP_HOST && process.env.EMAIL_WORKER_ENABLED !== 'true') return;
  if (!emailReady() || !z.email().safeParse(process.env.EMAIL_FROM).success) throw new Error('Complete SMTP_HOST, EMAIL_FROM and EMAIL_OUTBOX_KEY before enabling email delivery');
  const port = Number(process.env.SMTP_PORT ?? 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SMTP_PORT');
  if (Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASSWORD)) throw new Error('SMTP_USER and SMTP_PASSWORD must be provided together');
  const localReviewInbox = process.env.NODE_ENV !== 'production' && process.env.DEV_BROWSER_MOCK === 'true'
    && process.env.DEV_LOCAL_MAILPIT === 'true' && process.env.SMTP_HOST === 'mailpit' && process.env.MOYASAR_LIVE !== 'true';
  if (process.env.SMTP_INSECURE_LOCAL === 'true' && (process.env.NODE_ENV === 'production' || (!localReviewInbox && !['127.0.0.1','localhost','::1'].includes(process.env.SMTP_HOST!)))) {
    throw new Error('Unencrypted SMTP is available only for a local development inbox');
  }
}

function encrypt(body: EmailBody): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(body), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.');
}

function decrypt(value: string): EmailBody {
  const [iv, tag, ciphertext] = value.split('.').map(part => Buffer.from(part, 'base64url'));
  if (!iv || !tag || !ciphertext) throw new Error('Invalid encrypted email');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString('utf8')) as EmailBody;
}

export async function queueEmail(client: Queryable, input: EmailBody & { kind: string; recipient: string; key: string; expiresAt?: Date; availableAt?: Date; bookingId?: string; supportThreadId?: string; hotelId?: string; recipientId?: string }): Promise<void> {
  await client.query(`INSERT INTO email_outbox (deduplication_key,kind,recipient,encrypted_payload,expires_at,booking_id,support_thread_id,available_at,notify_hotel_id,notify_recipient_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8,now()),$9,$10) ON CONFLICT (deduplication_key) DO NOTHING`,
    [input.key, input.kind, input.recipient, encrypt({ subject: input.subject, text: input.text }), input.expiresAt ?? null, input.bookingId ?? null, input.supportThreadId ?? null, input.availableAt ?? null, input.hotelId ?? null, input.recipientId ?? null]);
}

export async function queueBookingNotice(client: Queryable, bookingId: string, kind: 'booking_confirmation' | 'support_reply', eventId = bookingId, channel: 'gateway' | 'whatsapp' = 'gateway'): Promise<void> {
  if (!process.env.EMAIL_OUTBOX_KEY) return;
  const result = await client.query<BookingEmailDetails>(
    `SELECT ${bookingEmailColumns}
      FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id WHERE b.id=$1`, [bookingId]);
  const booking = result.rows[0]!;
  const support = kind === 'support_reply'
    ? await client.query<{ thread_id: string }>('SELECT thread_id FROM support_messages WHERE id=$1', [eventId])
    : null;
  const amountLabel = channel === 'whatsapp' ? 'إجمالي الحجز / Booking total / Rezervasyon toplamı' : 'Paid / مدفوع / Ödendi';
  const text = kind === 'booking_confirmation'
    ? `الحجز مؤكد / Booking confirmed / Rezervasyon onaylandı\n\n${booking.guest_name}\n${booking.hotel_name_ar} / ${booking.hotel_name_en} / ${booking.hotel_name_tr}\n${booking.room_name_ar} / ${booking.room_name_en} / ${booking.room_name_tr}\n${booking.check_in} → ${booking.check_out} (Asia/Riyadh)\nRooms / الغرف / Odalar: ${booking.room_count}\nGuests / الضيوف / Misafir: ${booking.guest_count}\nEmail / البريد / E-posta: ${booking.guest_email}\nPhone / الهاتف / Telefon: ${booking.guest_phone}\n${amountLabel}: SAR ${(booking.total_halalas / 100).toFixed(2)}\n\n`
    : 'لديك رد جديد من الدعم / Raha support has replied / Destek ekibinden yeni yanıt var.\n\n';
  await queueEmail(client, {
    kind, key: `${kind}:${eventId}`, recipient: booking.guest_email, bookingId, supportThreadId: support?.rows[0]?.thread_id,
    subject: kind === 'booking_confirmation' ? 'Raha — Booking confirmed / تأكيد الحجز' : 'Raha — Support update / تحديث الدعم',
    text: `${text}Booking reference / مرجع الحجز / Rezervasyon numarası: ${bookingId}\n${kind === 'booking_confirmation' ? `Booking date / تاريخ الحجز / Rezervasyon tarihi: ${booking.created_at.toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })}\n\n` : '\n'}للدخول من جهاز آخر، استعد الحجز باستخدام هذا المرجع والبريد المسجل.\nTo access your booking from another device, use this reference and your booking email to request a recovery code.\nBaşka bir cihazdan erişmek için bu numara ve e-posta adresinizle bir kurtarma kodu isteyin.\n\nلأي تغيير أو إلغاء، تواصل مع الدعم.\nContact Raha support for changes or cancellation.\nDeğişiklik veya iptal için Raha destek ekibiyle iletişime geçin.${kind === 'booking_confirmation' ? `\n\nCustomer service / خدمة العملاء / Müşteri hizmetleri: ${process.env.EMAIL_FROM || 'Raha support'}\nSaudi Ministry of Tourism / وزارة السياحة / Turizm Bakanlığı: 930` : ''}`
  });
  if (kind === 'booking_confirmation') await queueHotelBookingEmails(client, bookingId);
}

export async function sendSmtpEmail(email: DeliveryEmail): Promise<void> {
  validateEmailConfiguration();
  if (!emailReady()) throw new Error('SMTP delivery is not configured');
  const port = Number(process.env.SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    requireTLS: process.env.SMTP_INSECURE_LOCAL !== 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 30_000,
    disableFileAccess: true, disableUrlAccess: true
  });
  try {
    const sent = await transport.sendMail({
      from: { name: 'Raha / رحلة الراحة', address: process.env.EMAIL_FROM! },
      to: [{ address: email.recipient }], subject: email.subject, text: email.text,
      messageId: `<${email.id}@${process.env.EMAIL_FROM!.split('@')[1]}>`
    });
    if (!sent.accepted.length || sent.rejected.length) throw new Error('SMTP recipient was not accepted');
  } finally { transport.close(); }
}

export async function deliverPendingEmails(sender: EmailSender = sendSmtpEmail, batchSize = 10): Promise<{ sent: number; failed: number }> {
  if (!emailReady() && sender === sendSmtpEmail) return { sent: 0, failed: 0 };
  await pool.query(`UPDATE email_outbox SET state='failed',encrypted_payload=NULL,last_error_code='EXPIRED',lease_token=NULL
    WHERE id IN (SELECT id FROM email_outbox WHERE expires_at<=now() AND encrypted_payload IS NOT NULL AND state<>'sent' LIMIT 100)`);
  await pool.query(`UPDATE email_outbox SET state='failed',last_error_code='RETRY_LIMIT',lease_token=NULL
    WHERE state='sending' AND attempts>=6 AND locked_at<now()-interval '5 minutes'`);
  await pool.query(`DELETE FROM booking_access_recoveries WHERE ctid IN (
    SELECT ctid FROM booking_access_recoveries WHERE expires_at<now()-interval '1 day' LIMIT 100)`);
  await pool.query(`DELETE FROM customer_access_challenges WHERE ctid IN (
    SELECT ctid FROM customer_access_challenges WHERE expires_at<now()-interval '1 day' LIMIT 100)`);
  await pool.query(`DELETE FROM customer_password_resets WHERE ctid IN (
    SELECT ctid FROM customer_password_resets WHERE expires_at<now()-interval '1 day' LIMIT 100)`);
  const totals = { sent: 0, failed: 0 };
  for (let i = 0; i < Math.min(Math.max(batchSize, 1), 50); i++) {
    const lease = randomUUID();
    const email = await transaction(async client => {
      const result = await client.query<{ id: string; recipient: string; encrypted_payload: string; attempts: number }>(
        `WITH next AS (SELECT id FROM email_outbox WHERE attempts<6 AND encrypted_payload IS NOT NULL
          AND (expires_at IS NULL OR expires_at>now()) AND ((state='pending' AND available_at<=now())
            OR (state='sending' AND locked_at<now()-interval '5 minutes'))
          ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
         UPDATE email_outbox e SET state='sending',attempts=attempts+1,locked_at=now(),lease_token=$1
         FROM next WHERE e.id=next.id RETURNING e.id,e.recipient,e.encrypted_payload,e.attempts`, [lease]);
      return result.rows[0];
    });
    if (!email) break;
    try {
      if (!await bookingEmailEligible(pool, email.id)) {
        await pool.query(`UPDATE email_outbox SET state='failed',encrypted_payload=NULL,lease_token=NULL,last_error_code='SUPPRESSED'
          WHERE id=$1 AND lease_token=$2`, [email.id, lease]);
        continue;
      }
      await sender({ ...decrypt(email.encrypted_payload), id: email.id, recipient: email.recipient });
      await pool.query(`UPDATE email_outbox SET state='sent',sent_at=now(),encrypted_payload=NULL,lease_token=NULL,last_error_code=NULL
        WHERE id=$1 AND lease_token=$2`, [email.id, lease]);
      totals.sent++;
    } catch {
      await pool.query(`UPDATE email_outbox SET state=CASE WHEN attempts>=6 THEN 'failed' ELSE 'pending' END,
        available_at=now()+($3 * interval '1 second'),lease_token=NULL,last_error_code='DELIVERY_FAILED'
        WHERE id=$1 AND lease_token=$2`, [email.id, lease, Math.min(3600, 30 * 2 ** email.attempts)]);
      totals.failed++;
    }
  }
  return totals;
}

export function startEmailWorker(onError: () => void): () => Promise<void> {
  validateEmailConfiguration();
  if (process.env.EMAIL_WORKER_ENABLED !== 'true') return async () => {};
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let current: Promise<unknown> = Promise.resolve();
  function tick() {
    current = deliverPendingEmails().catch(onError).finally(() => {
      if (!stopped) { timer = setTimeout(tick, 5000); timer.unref(); }
    });
  }
  timer = setTimeout(tick, 100); timer.unref();
  return async () => { stopped = true; clearTimeout(timer); await current; };
}
