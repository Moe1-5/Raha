import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { actor } from '../../http/authentication.js';
import { parse, uuid } from '../../http/validation.js';
import { audit } from '../../inventory.js';
import { ApiError } from '../../errors.js';
import { publicSiteOrigin } from '../../hotel-check-in.js';

const settingsSchema = z.object({ enabled: z.boolean(), reminderEnabled: z.boolean(), reminderHour: z.number().int().min(0).max(23),
  checkInLinksEnabled: z.boolean().default(false),
  recipients: z.array(z.object({ name: z.string().trim().min(2).max(150), email: z.email().max(254).transform(v => v.toLowerCase()),
    language: z.enum(['ar','en','tr']) }).strict()).max(10),
}).strict().refine(v => new Set(v.recipients.map(c => c.email)).size === v.recipients.length, 'Recipient email addresses must be unique')
  .refine(v => !v.enabled || v.recipients.length > 0, 'Add a hotel email recipient before enabling delivery');

export function registerHotelBookingEmailRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/hotels/:hotelId/booking-emails', async request => {
    await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    if (!(await pool.query('SELECT 1 FROM hotels WHERE id=$1', [hotelId])).rowCount) throw new ApiError(404, 'Hotel not found');
    const settings = (await pool.query('SELECT enabled,reminder_enabled AS "reminderEnabled",reminder_hour AS "reminderHour",check_in_links_enabled AS "checkInLinksEnabled" FROM hotel_booking_email_settings WHERE hotel_id=$1', [hotelId])).rows[0];
    const recipients = (await pool.query('SELECT name,email,language FROM hotel_booking_email_recipients WHERE hotel_id=$1 ORDER BY email', [hotelId])).rows;
    return { enabled: false, reminderEnabled: true, reminderHour: 9, checkInLinksEnabled: false, ...settings, recipients };
  });

  app.put('/v1/admin/hotels/:hotelId/booking-emails', async request => {
    const admin = await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const input = parse(settingsSchema, request.body);
    if (input.checkInLinksEnabled && !publicSiteOrigin()) throw new ApiError(400, 'Configure a valid PUBLIC_SITE_URL before enabling hotel check-in links');
    return transaction(async client => {
      // Cancellation approval locks its admin first, then the booking/hotel.
      // Take the audit FK lock before the hotel to avoid reversing that order.
      await client.query('SELECT id FROM users WHERE id=$1 FOR KEY SHARE', [admin.id]);
      if (!(await client.query('SELECT id FROM hotels WHERE id=$1 FOR UPDATE', [hotelId])).rowCount) throw new ApiError(404, 'Hotel not found');
      await client.query(`INSERT INTO hotel_booking_email_settings(hotel_id,enabled,reminder_enabled,reminder_hour,check_in_links_enabled) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(hotel_id) DO UPDATE SET enabled=excluded.enabled,reminder_enabled=excluded.reminder_enabled,reminder_hour=excluded.reminder_hour,check_in_links_enabled=excluded.check_in_links_enabled`,
      [hotelId, input.enabled, input.reminderEnabled, input.reminderHour, input.checkInLinksEnabled]);
      await client.query('DELETE FROM hotel_booking_email_recipients WHERE hotel_id=$1 AND NOT(email=ANY($2::text[]))', [hotelId, input.recipients.map(c => c.email)]);
      if (!input.enabled || !input.checkInLinksEnabled) await client.query('UPDATE hotel_check_in_links SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE hotel_id=$1', [hotelId]);
      for (const c of input.recipients) await client.query(`INSERT INTO hotel_booking_email_recipients(hotel_id,name,email,language) VALUES($1,$2,$3,$4)
        ON CONFLICT(hotel_id,email) DO UPDATE SET name=excluded.name,language=excluded.language`, [hotelId,c.name,c.email,c.language]);
      // Do not retroactively send guests' details to newly added addresses.
      // Discard queued mail for removed contacts / disabled settings, retaining history.
      await client.query(`UPDATE email_outbox e SET state='failed',encrypted_payload=NULL,last_error_code='SUPPRESSED',lease_token=NULL
        WHERE e.notify_hotel_id=$1 AND e.state IN ('pending','failed') AND e.encrypted_payload IS NOT NULL
        AND ($2=false OR (e.kind='hotel_arrival_reminder' AND $3=false) OR (e.kind='hotel_check_in' AND $4=false) OR e.notify_recipient_id IS NULL)`, [hotelId,input.enabled,input.reminderEnabled,input.checkInLinksEnabled]);
      await audit(client, admin.id, 'hotel.booking_emails', 'hotel', hotelId, {
        enabled: input.enabled, reminderEnabled: input.reminderEnabled, reminderHour: input.reminderHour, checkInLinksEnabled: input.checkInLinksEnabled, recipients: input.recipients.length,
      });
      return input;
    });
  });
}
