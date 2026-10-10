import type { PoolClient } from 'pg';
import { transaction } from './db.js';
import { ApiError } from './errors.js';
import { audit } from './inventory.js';
import { financeReauth, requireFinanceSimulation, type FinanceCredentials } from './finance-security.js';
import { refundTotals } from './refunds.js';

export const payoutColumns = `id,hotel_id AS "hotelId",amount_halalas AS "amountHalalas",note,status,
  execution_mode AS "executionMode",reference,reconciliation_note AS "reconciliationNote",created_at AS "createdAt",updated_at AS "updatedAt"`;
type Entry = { id: string; booking_id: string; hotel_id: string; gross_halalas: number; hotel_share_halalas: number | null; status: string;
  booking_status: string; hold_id: string; funding_payment_attempt_id: string | null; total_halalas: number; cancellation_reviewed: boolean };

/** All bookings first, sorted by UUID, then ledger rows. Refunds/cancellation use booking first too. */
async function lockEntries(client: PoolClient, ids: string[]) {
  await client.query(`SELECT b.id FROM bookings b JOIN hotel_settlement_entries s ON s.booking_id=b.id WHERE s.id=ANY($1::uuid[]) ORDER BY b.id FOR UPDATE OF b`, [ids]);
  const result = await client.query<Entry>(`SELECT s.id,s.booking_id,s.hotel_id,s.gross_halalas,s.hotel_share_halalas,s.status,
    b.status AS booking_status,b.hold_id,b.funding_payment_attempt_id,b.total_halalas,
    (s.cancellation_reconciled_at IS NOT NULL AND s.cancellation_reconciled_at>=b.cancelled_at) AS cancellation_reviewed
    FROM hotel_settlement_entries s JOIN bookings b ON b.id=s.booking_id WHERE s.id=ANY($1::uuid[]) ORDER BY s.id FOR UPDATE OF s`, [ids]);
  if (result.rows.length !== ids.length) throw new ApiError(404, 'Settlement not found');
  return result.rows;
}

async function validateEntries(client: PoolClient, entries: Entry[], hotelId: string, batchId?: string) {
  const providers = new Set<string>();
  for (const entry of entries) {
    if (entry.hotel_id !== hotelId) throw new ApiError(400, 'Payout items must belong to one hotel');
    if (entry.status !== 'recorded' || !entry.hotel_share_halalas) throw new ApiError(409, 'Payout requires a recorded positive hotel share');
    if ((await client.query("SELECT 1 FROM cancellation_requests WHERE booking_id=$1 AND status='pending'", [entry.booking_id])).rowCount
      || (entry.booking_status === 'cancelled' && !entry.cancellation_reviewed)) throw new ApiError(409, 'Cancelled or cancellation-pending booking needs financial reconciliation before a hotel payout');
    if ((await client.query('SELECT 1 FROM hotel_payout_items WHERE settlement_id=$1 AND released_at IS NULL AND ($2::uuid IS NULL OR batch_id<>$2)', [entry.id,batchId ?? null])).rowCount) throw new ApiError(409, 'Hotel share is reserved by a payout batch');
    const payment = (await client.query('SELECT id,hold_id,provider,status,amount_halalas FROM payment_attempts WHERE id=$1', [entry.funding_payment_attempt_id])).rows[0];
    if (!payment || payment.hold_id !== entry.hold_id || payment.amount_halalas !== entry.total_halalas || entry.gross_halalas !== entry.total_halalas) throw new ApiError(409, 'Booking funding is ambiguous; financial reconciliation is required');
    const totals = await refundTotals(client, payment);
    if (payment.status !== 'paid' || totals.reservedHalalas > 0 || entry.hotel_share_halalas > totals.refundableHalalas) throw new ApiError(409, 'Payout blocked by payment or refund reconciliation');
    providers.add(payment.provider);
  }
  return providers;
}

export async function createPayout(input: FinanceCredentials & { hotelId: string; settlementIds: string[]; note: string; idempotencyKey: string }) {
  return transaction(async client => {
    await financeReauth(client,input);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 15))', [input.idempotencyKey]);
    const ids = [...input.settlementIds].sort();
    if (!ids.length || ids.length>100 || new Set(ids).size !== ids.length) throw new ApiError(400, 'Select 1 to 100 different ledger entries');
    const entries = await lockEntries(client,ids);
    const previous = (await client.query(`SELECT ${payoutColumns} FROM hotel_payout_batches WHERE idempotency_key=$1`, [input.idempotencyKey])).rows[0];
    if (previous) {
      const previousIds = (await client.query('SELECT settlement_id FROM hotel_payout_items WHERE batch_id=$1 ORDER BY settlement_id', [previous.id])).rows.map(row=>row.settlement_id);
      if (previous.hotelId !== input.hotelId || previous.note !== input.note || JSON.stringify(ids) !== JSON.stringify(previousIds)) throw new ApiError(409, 'Idempotency key already used for another payout');
      return {...previous,reused:true};
    }
    await validateEntries(client,entries,input.hotelId);
    const amount = entries.reduce((total,entry)=>total+entry.hotel_share_halalas!,0);
    if (!Number.isSafeInteger(amount) || amount>2147483647) throw new ApiError(400, 'Payout amount exceeds supported limit');
    const batch = (await client.query(`INSERT INTO hotel_payout_batches(hotel_id,idempotency_key,amount_halalas,note,created_by,updated_by)
      VALUES($1,$2,$3,$4,$5,$5) RETURNING ${payoutColumns}`, [input.hotelId,input.idempotencyKey,amount,input.note,input.adminId])).rows[0];
    for (const entry of entries) await client.query('INSERT INTO hotel_payout_items(batch_id,settlement_id,amount_halalas) VALUES($1,$2,$3)', [batch.id,entry.id,entry.hotel_share_halalas]);
    await audit(client,input.adminId,'payout.drafted','payout',batch.id,{hotelId:input.hotelId,amountHalalas:amount,items:ids.length});
    return {...batch,reused:false};
  });
}

export async function changePayout(input: FinanceCredentials & { payoutId: string; action: 'execute'|'void'|'reconcile'; outcome?: 'succeeded'|'failed'|'uncertain'; reference?: string; note?: string }) {
  return transaction(async client => {
    await financeReauth(client,input);
    const items = (await client.query('SELECT settlement_id,amount_halalas,released_at FROM hotel_payout_items WHERE batch_id=$1 ORDER BY settlement_id', [input.payoutId])).rows;
    if (!items.length) throw new ApiError(404,'Payout not found');
    const entries = await lockEntries(client,items.map(row=>row.settlement_id));
    const row = (await client.query(`SELECT ${payoutColumns},execution_outcome,reconciliation_outcome FROM hotel_payout_batches WHERE id=$1 FOR UPDATE`, [input.payoutId])).rows[0]!;
    if (input.action === 'void') {
      if (row.status === 'voided') return {...row,reused:true};
      if (row.status !== 'draft') throw new ApiError(409,'Only draft payouts can be voided');
      await client.query("UPDATE hotel_payout_batches SET status='voided',updated_by=$2,updated_at=clock_timestamp() WHERE id=$1", [row.id,input.adminId]);
      await releaseItems(client,row.id);
    } else {
      // Even reconciliation remains mock-only: evidence entry is not bank verification.
      const payments = (await client.query('SELECT DISTINCT p.provider FROM bookings b JOIN payment_attempts p ON p.id=b.funding_payment_attempt_id WHERE b.id=ANY($1::uuid[])', [entries.map(entry=>entry.booking_id)])).rows;
      if (!payments.length) throw new ApiError(409,'Booking funding is ambiguous; financial reconciliation is required');
      for (const payment of payments) requireFinanceSimulation(payment.provider);
      const reference = `mock-payout-${row.id}`;
      if (input.action === 'execute') {
        if (row.status !== 'draft') {
          if (row.execution_outcome === input.outcome) return {...row,reused:true};
          throw new ApiError(409,'Payout has already been executed or voided');
        }
        await validateEntries(client,entries,row.hotelId,row.id);
        if (entries.some((entry,index)=>entry.hotel_share_halalas !== items[index].amount_halalas || items[index].released_at)) throw new ApiError(409,'Payout snapshot no longer matches ledger');
        await client.query("UPDATE hotel_payout_batches SET status=$2,execution_mode='simulation',execution_outcome=$2,reference=$3,updated_by=$4,updated_at=clock_timestamp() WHERE id=$1", [row.id,input.outcome,reference,input.adminId]);
      } else {
        if (input.reference !== reference || row.reference !== reference) throw new ApiError(409,'Simulation reference does not match payout');
        if (row.status !== 'uncertain') {
          if (row.reconciliation_outcome === input.outcome && row.reconciliationNote === input.note) return {...row,reused:true};
          throw new ApiError(409,'Only uncertain payouts can be reconciled');
        }
        // Reconciliation records the already-attempted result, including a cancellation
        // received since execution. It must not attempt a new transfer or erase history.
        if (entries.some((entry,index)=>entry.status !== 'recorded' || entry.hotel_share_halalas !== items[index].amount_halalas || items[index].released_at)) throw new ApiError(409,'Payout snapshot no longer matches ledger');
        await client.query('UPDATE hotel_payout_batches SET status=$2,reconciliation_outcome=$2,reconciliation_note=$3,updated_by=$4,updated_at=clock_timestamp() WHERE id=$1', [row.id,input.outcome,input.note,input.adminId]);
      }
      if (input.outcome === 'succeeded') await client.query("UPDATE hotel_settlement_entries SET status='settled',settlement_mode='simulation',settled_at=clock_timestamp(),updated_at=clock_timestamp(),updated_by=$2 WHERE id=ANY($1::uuid[])", [entries.map(entry=>entry.id),input.adminId]);
      if (input.outcome === 'failed') await releaseItems(client,row.id);
    }
    const result = (await client.query(`SELECT ${payoutColumns} FROM hotel_payout_batches WHERE id=$1`, [row.id])).rows[0];
    await audit(client,input.adminId,`payout.${input.action}`,'payout',row.id,{status:result.status,mode:result.executionMode,amountHalalas:row.amountHalalas});
    return {...result,reused:false};
  });
}

async function releaseItems(client: PoolClient, id: string) {
  await client.query('UPDATE hotel_payout_items SET released_at=clock_timestamp() WHERE batch_id=$1 AND released_at IS NULL', [id]);
}
