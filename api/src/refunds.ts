import type { PoolClient } from 'pg';
import { pool, transaction } from './db.js';
import { ApiError } from './errors.js';
import { audit } from './inventory.js';
import { customerBooking } from './bookings.js';
import { financeReauth, requireFinanceSimulation, type FinanceCredentials } from './finance-security.js';

export const refundColumns = `id,payment_attempt_id AS "paymentAttemptId",amount_halalas AS "amountHalalas",reason,status,
  execution_mode AS "executionMode",reference,reconciliation_note AS "reconciliationNote",created_at AS "createdAt",updated_at AS "updatedAt"`;
type Payment = { id: string; hold_id: string; provider: string; status: string; amount_halalas: number };
type Booking = { id: string; funding_payment_attempt_id: string | null; total_halalas: number };

// Pending/withdrawn requests do not undo the last actual decision. This same
// predicate is used in paginated lists and after acquiring the booking lock.
export const cancellationRefundBlock = `coalesce((SELECT cr.status='declined' FROM cancellation_requests cr
  WHERE cr.booking_id=b.id AND cr.status IN ('approved','declined')
  ORDER BY cr.decided_at DESC,cr.id DESC LIMIT 1),false)
  AND (b.funding_payment_attempt_id IS NULL OR b.funding_payment_attempt_id=p.id)`;

async function requireRefundAllowed(client: PoolClient, booking: Booking | undefined, payment: Payment) {
  if (!booking) return;
  const result = await client.query<{ blocked: boolean }>(`SELECT (${cancellationRefundBlock}) AS blocked
    FROM bookings b JOIN payment_attempts p ON p.id=$2 WHERE b.id=$1`, [booking.id, payment.id]);
  if (result.rows[0]?.blocked) throw new ApiError(409, 'Original-payment refund blocked after cancellation rejection; unknown funding requires reconciliation');
}

export async function refundTotals(client: Pick<PoolClient, 'query'>, payment: Pick<Payment, 'id' | 'status' | 'amount_halalas'>) {
  const totals = (await client.query<{ succeeded: string; reserved: string }>(`SELECT
    coalesce(sum(amount_halalas) FILTER(WHERE status='succeeded'),0)::text AS succeeded,
    coalesce(sum(amount_halalas) FILTER(WHERE status IN ('draft','uncertain')),0)::text AS reserved
    FROM payment_refunds WHERE payment_attempt_id=$1`, [payment.id])).rows[0]!;
  const succeeded = payment.status === 'refunded' ? payment.amount_halalas : Number(totals.succeeded);
  const reserved = Number(totals.reserved);
  return { refundedHalalas: succeeded, reservedHalalas: reserved, refundableHalalas: Math.max(0, payment.amount_halalas - succeeded - reserved) };
}

async function lockPayment(client: PoolClient, id: string) {
  const ref = (await client.query<{ hold_id: string }>('SELECT hold_id FROM payment_attempts WHERE id=$1', [id])).rows[0];
  if (!ref) throw new ApiError(404, 'Payment not found');
  const booking = (await client.query<Booking>('SELECT id,funding_payment_attempt_id,total_halalas FROM bookings WHERE hold_id=$1 FOR UPDATE', [ref.hold_id])).rows[0];
  const payment = (await client.query<Payment>('SELECT id,hold_id,provider,status,amount_halalas FROM payment_attempts WHERE id=$1 FOR UPDATE', [id])).rows[0]!;
  const ledger = booking ? (await client.query<{ hotel_share_halalas: number | null; gross_halalas: number }>('SELECT hotel_share_halalas,gross_halalas FROM hotel_settlement_entries WHERE booking_id=$1 FOR UPDATE', [booking.id])).rows[0] : undefined;
  return { booking, payment, ledger };
}

export async function createRefund(input: FinanceCredentials & { paymentAttemptId: string; amountHalalas: number; reason: string; idempotencyKey: string }) {
  return transaction(async client => {
    await financeReauth(client, input);
    // Namespace-specific lock binds even concurrent requests targeting different payments.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 14))', [input.idempotencyKey]);
    const { payment, booking, ledger } = await lockPayment(client, input.paymentAttemptId);
    const previous = (await client.query(`SELECT ${refundColumns} FROM payment_refunds WHERE idempotency_key=$1`, [input.idempotencyKey])).rows[0];
    if (previous) {
      if (previous.paymentAttemptId !== input.paymentAttemptId || previous.amountHalalas !== input.amountHalalas || previous.reason !== input.reason) throw new ApiError(409, 'Idempotency key already used for another refund');
      return { ...previous, reused: true };
    }
    if (payment.status !== 'paid') throw new ApiError(409, 'Only paid payments can be refunded');
    await requireRefundAllowed(client, booking, payment);
    const totals = await refundTotals(client, payment);
    if (input.amountHalalas > totals.refundableHalalas) throw new ApiError(409, 'Refund amount exceeds unreserved payment balance');
    // Extra/duplicate payments must not subtract funds from the original booking.
    if (booking && !booking.funding_payment_attempt_id && (ledger?.hotel_share_halalas ?? 0) > 0) throw new ApiError(409, 'Booking funding is ambiguous; financial reconciliation is required');
    if (booking?.funding_payment_attempt_id === payment.id && ledger) {
      if (booking.total_halalas !== payment.amount_halalas || ledger.gross_halalas !== booking.total_halalas) throw new ApiError(409, 'Booking funding is ambiguous; financial reconciliation is required');
      if ((ledger.hotel_share_halalas ?? 0) > totals.refundableHalalas - input.amountHalalas) throw new ApiError(409, 'Refund would consume the hotel share; reconcile the ledger first');
    }
    const result = (await client.query(`INSERT INTO payment_refunds(payment_attempt_id,idempotency_key,amount_halalas,reason,created_by,updated_by)
      VALUES($1,$2,$3,$4,$5,$5) RETURNING ${refundColumns}`, [payment.id, input.idempotencyKey, input.amountHalalas, input.reason, input.adminId])).rows[0];
    await audit(client, input.adminId, 'refund.drafted', 'refund', result.id, { paymentAttemptId: payment.id, amountHalalas: input.amountHalalas });
    return { ...result, reused: false };
  });
}

export async function changeRefund(input: FinanceCredentials & { refundId: string; action: 'execute' | 'void' | 'reconcile'; outcome?: 'succeeded' | 'failed' | 'uncertain'; reference?: string; note?: string }) {
  return transaction(async client => {
    await financeReauth(client, input);
    const ref = (await client.query<{ payment_attempt_id: string }>('SELECT payment_attempt_id FROM payment_refunds WHERE id=$1', [input.refundId])).rows[0];
    if (!ref) throw new ApiError(404, 'Refund not found');
    const { payment, booking } = await lockPayment(client, ref.payment_attempt_id);
    const row = (await client.query(`SELECT ${refundColumns},execution_outcome,reconciliation_outcome FROM payment_refunds WHERE id=$1 FOR UPDATE`, [input.refundId])).rows[0]!;
    if (input.action === 'void') {
      if (row.status === 'voided') return { id: row.id, status: row.status, reused: true };
      if (row.status !== 'draft') throw new ApiError(409, 'Only draft refunds can be voided');
      await client.query("UPDATE payment_refunds SET status='voided',updated_by=$2,updated_at=clock_timestamp() WHERE id=$1", [row.id, input.adminId]);
    } else {
      requireFinanceSimulation(payment.provider);
      const reference = `mock-refund-${row.id}`;
      if (input.action === 'execute') {
        if (row.status !== 'draft') {
          if (row.execution_outcome === input.outcome) return { id: row.id, status: row.status, reused: true };
          throw new ApiError(409, 'Refund has already been executed or voided');
        }
        if (payment.status !== 'paid') throw new ApiError(409, 'Only paid payments can be refunded');
        await requireRefundAllowed(client, booking, payment);
        await client.query(`UPDATE payment_refunds SET status=$2,execution_mode='simulation',execution_outcome=$2,reference=$3,updated_by=$4,updated_at=clock_timestamp() WHERE id=$1`, [row.id, input.outcome, reference, input.adminId]);
      } else {
        if (input.reference !== reference || row.reference !== reference) throw new ApiError(409, 'Simulation reference does not match refund');
        if (row.status !== 'uncertain') {
          if (row.reconciliation_outcome === input.outcome && row.reconciliationNote === input.note) return { id: row.id, status: row.status, reused: true };
          throw new ApiError(409, 'Only uncertain refunds can be reconciled');
        }
        await client.query(`UPDATE payment_refunds SET status=$2,reconciliation_outcome=$2,reconciliation_note=$3,updated_by=$4,updated_at=clock_timestamp() WHERE id=$1`, [row.id, input.outcome, input.note, input.adminId]);
      }
      const totals = await refundTotals(client, payment);
      if (totals.refundedHalalas === payment.amount_halalas) await client.query("UPDATE payment_attempts SET status='refunded' WHERE id=$1", [payment.id]);
    }
    const result = (await client.query(`SELECT ${refundColumns} FROM payment_refunds WHERE id=$1`, [row.id])).rows[0];
    await audit(client, input.adminId, `refund.${input.action}`, 'refund', row.id, { status: result.status, mode: result.executionMode, amountHalalas: row.amountHalalas });
    return { ...result, reused: false };
  });
}

export async function customerRefunds(bookingId: string, authorization: string | undefined) {
  await customerBooking(bookingId, authorization);
  // Only the payment that funded this booking, never another payer's duplicate attempt.
  const payment = (await pool.query<Payment>('SELECT p.id,p.status,p.amount_halalas FROM bookings b JOIN payment_attempts p ON p.id=b.funding_payment_attempt_id AND p.hold_id=b.hold_id AND p.amount_halalas=b.total_halalas WHERE b.id=$1', [bookingId])).rows[0];
  if (!payment) return { fundingKnown: false, refunds: [] };
  const totals = await refundTotals(pool, payment);
  const refunds = await pool.query(`SELECT id,amount_halalas AS "amountHalalas",status,execution_mode AS "executionMode",reference,updated_at AS "updatedAt" FROM payment_refunds WHERE payment_attempt_id=$1 AND status IN ('succeeded','uncertain') ORDER BY created_at DESC,id DESC LIMIT 50`, [payment.id]);
  return { fundingKnown: true, originalHalalas: payment.amount_halalas, refundedHalalas: totals.refundedHalalas, refunds: refunds.rows };
}
