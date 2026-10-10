import {test,expect} from 'bun:test';
import {localizeError} from '../src/portal/shared/error-messages';
test('payout guards are Arabic in Arabic and unchanged in English',()=>{
  for(const message of ['Payout not found','Select 1 to 100 different ledger entries','Idempotency key already used for another payout','Payout items must belong to one hotel','Payout requires a recorded positive hotel share','Hotel share is reserved by a payout batch','Payout blocked by payment or refund reconciliation','Payout amount exceeds supported limit','Only draft payouts can be voided','Payout has already been executed or voided','Payout snapshot no longer matches ledger','Simulation reference does not match payout','Only uncertain payouts can be reconciled','External settlement reference is required','External reference requires a settled record','External settlement reference is already recorded','Cancellation reconciliation requires a cancelled booking']){
    expect(localizeError(message,'ar')).toMatch(/[\u0600-\u06ff]/);expect(localizeError(message,'en')).toBe(message);
  }
});
