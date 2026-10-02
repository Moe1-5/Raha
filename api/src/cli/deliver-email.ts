import { pool } from '../db.js';
import { deliverPendingEmails, emailReady, validateEmailConfiguration } from '../notifications.js';

try {
  validateEmailConfiguration();
  if (!emailReady()) throw new Error('Configure SMTP before running the email delivery job');
  const result = await deliverPendingEmails(undefined, 50);
  process.stdout.write(`Email delivery: ${result.sent} sent, ${result.failed} deferred or failed\n`);
} finally { await pool.end(); }
