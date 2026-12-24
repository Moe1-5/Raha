export type EmailLanguage = 'ar' | 'en' | 'tr';
export type EmailRow = { label: string; value: string; ltr?: boolean };
export type EmailSection = { title: string; rows: EmailRow[] };
type EmailTemplate = {
  language: EmailLanguage; title: string; subtitle?: string;
  sections?: EmailSection[]; paragraphs?: string[]; notice?: string; footer?: string;
  action?: { label: string; url: string };
};

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

/** Table layout and inline styles work in mail clients without scripts or remote assets. */
export function renderEmailTemplate(input: EmailTemplate): string {
  const e = escapeEmailHtml, rtl = input.language === 'ar', direction = rtl ? 'rtl' : 'ltr', align = rtl ? 'right' : 'left';
  const footer = input.footer || { ar: 'رحلة الراحة · إشعار من نظام الحجوزات', en: 'Raha · Reservation notification', tr: 'Raha · Rezervasyon bildirimi' }[input.language];
  const sections = (input.sections || []).map(section => `<h2 style="margin:26px 0 12px;color:#104b4f;font-size:17px;line-height:1.6">${e(section.title)}</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;table-layout:fixed">
      ${section.rows.map(row => `<tr><td width="34%" valign="top" style="width:34%;padding:12px 8px;border-bottom:1px solid #e8e2d8;color:#746757;font-size:13px;line-height:1.8;text-align:${align}">${e(row.label)}</td><td valign="top" dir="${row.ltr ? 'ltr' : 'auto'}" style="padding:12px 8px;border-bottom:1px solid #e8e2d8;color:#251d16;font-size:14px;font-weight:600;line-height:1.8;text-align:${align};overflow-wrap:anywhere;word-break:break-word;unicode-bidi:isolate">${e(row.value)}</td></tr>`).join('')}
    </table>`).join('');
  return `<!doctype html><html lang="${input.language}" dir="${direction}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${e(input.title)}</title></head>
  <body style="margin:0;padding:0;background-color:#f5f3ee;font-family:Tahoma,Arial,sans-serif;color:#251d16">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${e(input.subtitle || input.title)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background-color:#f5f3ee"><tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="600" cellspacing="0" cellpadding="0" dir="${direction}" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e8e2d8;border-radius:16px;text-align:${align}">
      <tr><td style="padding:24px;background-color:#104b4f;border-bottom:4px solid #dfbd81;border-radius:16px 16px 0 0;color:#ffffff"><div style="font-size:25px;font-weight:700;line-height:1.6">رحلة الراحة</div><div dir="ltr" style="font-size:12px;letter-spacing:3px;color:#f2d7a5;text-align:${align}">RAHA</div></td></tr>
      <tr><td style="padding:24px"><h1 style="margin:0 0 12px;font-size:24px;line-height:1.6;color:#104b4f">${e(input.title)}</h1>
        ${input.subtitle ? `<p style="margin:0;color:#746757;font-size:14px;line-height:1.9">${e(input.subtitle)}</p>` : ''}
        ${sections}
        ${input.action ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0"><tr><td bgcolor="#196b51" style="border-radius:8px"><a href="${e(input.action.url)}" style="display:inline-block;padding:15px 24px;font-weight:700;font-size:15px;line-height:1.6;color:#ffffff;text-decoration:none">${e(input.action.label)}</a></td></tr></table>` : ''}
        ${(input.paragraphs || []).map(paragraph => `<p dir="auto" style="margin:20px 0 0;font-size:14px;line-height:1.9;overflow-wrap:anywhere">${e(paragraph).replace(/\n/g, '<br>')}</p>`).join('')}
        ${input.notice ? `<div style="margin-top:24px;padding:16px;background-color:#f7efdf;border-${rtl ? 'right' : 'left'}:3px solid #dfbd81;font-size:13px;line-height:1.9">${e(input.notice)}</div>` : ''}
      </td></tr><tr><td style="padding:18px 24px;background-color:#faf8f4;border-top:1px solid #e8e2d8;border-radius:0 0 16px 16px;font-size:12px;line-height:1.9;color:#746757">${e(footer)}</td></tr>
    </table>
  </td></tr></table></body></html>`;
}

export function structuredEmail(input: EmailTemplate) {
  return {
    text: [input.title, input.subtitle, ...(input.sections || []).flatMap(section => ['', section.title, ...section.rows.map(row => `${row.label}: ${row.value}`)]),
      '', ...(input.paragraphs || []), input.action ? `${input.action.label}: ${input.action.url}` : undefined, input.notice, input.footer].filter(value => value !== undefined).join('\n'),
    html: renderEmailTemplate(input),
  };
}

/** Keep older queued messages and security/support messages readable too. */
export function plainEmailTemplate(subject: string, text: string): string {
  return renderEmailTemplate({ language: /[\u0600-\u06ff]/.test(text) ? 'ar' : 'en', title: subject, paragraphs: text.split(/\n\s*\n/) });
}
