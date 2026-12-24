import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { copyReservationQuote, reservationWhatsAppLinks, WhatsAppQuoteActions } from '../src/portal/customer/WhatsAppQuoteActions';

test('WhatsApp links preserve Arabic quote contents and normalize international phone numbers', () => {
  const message = 'طلب حجز\nالمرجع: test-123\nالإجمالي: 500.00 SAR & غرفتان';
  const links = reservationWhatsAppLinks('+60 (10) 422-8944', message)!;
  expect(new URL(links.app).hostname).toBe('wa.me');
  expect(new URL(links.app).pathname).toBe('/60104228944');
  expect(new URL(links.app).searchParams.get('text')).toBe(message);
  expect(new URL(links.web).hostname).toBe('web.whatsapp.com');
  expect(new URL(links.web).searchParams.get('phone')).toBe('60104228944');
  expect(new URL(links.web).searchParams.get('text')).toBe(message);
  for (const number of ['', '00000000', '123', '+1234567890123456']) expect(reservationWhatsAppLinks(number, message)).toBeNull();
  expect(reservationWhatsAppLinks('+60104228944', ' ')).toBeNull();
});

test('saved quote actions do not require a popup and expose a copy/manual-send fallback', () => {
  const markup = renderToStaticMarkup(<WhatsAppQuoteActions number="+60104228944" message="Guest example quote" />);
  const links = markup.match(/<a[^>]+>/g)!;
  expect(links).toHaveLength(2);
  for (const link of links) expect(link).toContain('target="_self"');
  expect(markup).not.toContain('target="_blank"');
  expect(markup).toContain('نسخ العرض');
  expect(markup).toContain('فتح واتساب ويب');
  expect(markup).toContain('+60104228944');
  expect(renderToStaticMarkup(<WhatsAppQuoteActions number="bad" message="Quote" />)).not.toContain('href=');
});

test('clipboard rejection does not falsely report that a quote was copied', async () => {
  let copied = '';
  expect(await copyReservationQuote('Full quote', { writeText: async value => { copied = value; } })).toBe(true);
  expect(copied).toBe('Full quote');
  expect(await copyReservationQuote('Full quote')).toBe(false);
  expect(await copyReservationQuote('Full quote', { writeText: async () => { throw new Error('Permission denied'); } })).toBe(false);
});
