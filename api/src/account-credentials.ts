import type { PoolClient } from 'pg';
import { transaction } from './db.js';
import { ApiError } from './errors.js';
import { audit } from './inventory.js';
import { hashPassword, verifyPassword, verifyTotp, newTotpSecret } from './security.js';
import { queueEmail } from './notifications.js';
import { randomUUID } from 'node:crypto';

async function reauthenticate(client: PoolClient, userId: string, password: string, totp: string | undefined, adminOnly = false) {
  const result = await client.query<{ email: string; role: string; password_hash: string; totp_secret: string }>(
    'SELECT email,role,password_hash,totp_secret FROM users WHERE id=$1 AND is_active=true FOR UPDATE', [userId]);
  const user = result.rows[0];
  if (!user || (adminOnly && user.role !== 'admin') || !await verifyPassword(password, user.password_hash)
    || (user.role === 'admin' ? (totp !== undefined && !verifyTotp(user.totp_secret,totp)) : !totp || !verifyTotp(user.totp_secret,totp))) {
    throw new ApiError(401, 'Reauthentication failed');
  }
  return user;
}

async function securityNotice(client: PoolClient, recipient: string) {
  if (!process.env.EMAIL_OUTBOX_KEY) return;
  await queueEmail(client, { key: `account-security:${randomUUID()}`, kind: 'account_security', recipient,
    subject: 'Raha — Account security update / تحديث أمان الحساب',
    text: 'تم تغيير بيانات الدخول إلى حسابك وإغلاق الجلسات الحالية. تواصل مع إدارة رحلة الراحة إذا لم تطلب ذلك.\n\nYour Raha account credentials were changed and existing sessions were revoked. Contact Raha admin if you did not request this change.\n\nRaha hesap bilgileriniz değiştirildi ve mevcut oturumlar kapatıldı. Bu değişikliği siz istemediyseniz Raha yöneticisiyle iletişime geçin.' });
}

export async function changeAccountPassword(userId: string, currentPassword: string, totp: string | undefined, newPassword: string) {
  return transaction(async client => {
    const user = await reauthenticate(client, userId, currentPassword, totp);
    await client.query('UPDATE users SET password_hash=$2 WHERE id=$1', [userId, await hashPassword(newPassword)]);
    await client.query('DELETE FROM sessions WHERE user_id=$1', [userId]);
    await audit(client, userId, 'account.password_changed', 'user', userId, {});
    await securityNotice(client, user.email);
    return { reauthenticate: true };
  });
}

export async function resetStaffCredentials(input: { adminId: string; adminPassword: string; adminTotp?: string; staffId: string; newPassword: string; resetTotp: boolean; note: string }) {
  return transaction(async client => {
    await reauthenticate(client, input.adminId, input.adminPassword, input.adminTotp, true);
    const found = await client.query<{ email: string }>("SELECT email FROM users WHERE id=$1 AND role='hotel_staff' FOR UPDATE", [input.staffId]);
    if (!found.rows[0]) throw new ApiError(404, 'Staff account not found');
    const totpSecret = input.resetTotp ? newTotpSecret() : undefined;
    await client.query('UPDATE users SET password_hash=$2,totp_secret=COALESCE($3,totp_secret) WHERE id=$1', [input.staffId, await hashPassword(input.newPassword), totpSecret ?? null]);
    await client.query('DELETE FROM sessions WHERE user_id=$1', [input.staffId]);
    await audit(client, input.adminId, 'staff.credentials_reset', 'user', input.staffId, { resetTotp: input.resetTotp, note: input.note });
    await securityNotice(client, found.rows[0].email);
    return { id: input.staffId, totpSecret, reauthenticate: true };
  });
}
