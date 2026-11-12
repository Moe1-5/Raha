import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { RefundForm } from '../src/portal/operations/Refunds';
import { PayoutAction } from '../src/portal/operations/Payouts';
import { SettlementEditor } from '../src/portal/operations/Finance';
import { ReviewCard } from '../src/portal/operations/Cancellations';
import { PasswordConfirmation } from '../src/portal/shared/inputs';
import { localizeError } from '../src/portal/shared/error-messages';

const noop = () => {};
const payment = {id:'payment',provider:'mock',reference:'demo',amountHalalas:10000,refundedHalalas:0,reservedHalalas:0,refundableHalalas:10000,guestName:'Guest',hotelNameAr:'فندق',hotelNameEn:'Hotel',fundingPayment:true,bookingId:'booking'};
const refund = {id:'refund',paymentAttemptId:'payment',amountHalalas:1000,reason:'Reviewed refund',status:'draft',provider:'mock',executionMode:null,reference:null,reconciliationNote:null,hotelNameAr:'فندق',hotelNameEn:'Hotel'};

function draftMarkup(node: Parameters<typeof renderToStaticMarkup>[0]) {
  const markup = renderToStaticMarkup(node);
  expect(markup).toContain('data-update-controls');
  expect(markup.indexOf('data-update-controls')).toBeLessThan(markup.indexOf('<fieldset'));
  expect(markup).not.toContain('autocomplete="current-password"');
  expect(markup).not.toContain('<dialog');
  expect(markup.match(/type="submit"/g)?.length).toBe(1);
  expect(markup).toContain('إلغاء التغييرات');
  return markup;
}

test('refund drafting has a top Update action and no password field while editing',()=> {
  draftMarkup(<RefundForm token="test" payment={payment} simulation refresh={noop}/>);
});
test('blocked refund drafts retain the void option but disable execution',()=> {
  const markup = draftMarkup(<RefundForm token="test" refund={{...refund,refundBlocked:true}} simulation refresh={noop}/>);
  expect(markup).toMatch(/<option value="execute" disabled=""/);
  expect(markup).toMatch(/<option value="void">/);
  expect(markup).toContain('استرداد الدفعة الأصلية محظور');
});
test('payout and ledger forms share the explicit top Update/discard workflow',()=> {
  draftMarkup(<PayoutAction token="test" entries={[]} simulation={false} refresh={noop}/>);
  draftMarkup(<SettlementEditor token="test" refresh={noop} item={{id:'ledger',bookingId:'booking',hotelName:'Hotel',hotelNameAr:'فندق',grossHalalas:10000,hotelShareHalalas:1000,status:'recorded',netHalalas:10000,fundingKnown:true,payoutReserved:false,bookingStatus:'confirmed',settlementMode:null,externalReference:null}}/>);
});
test('cancellation review uses the same draft-only controls without inline credentials',()=> {
  draftMarkup(<ReviewCard token="test" language="ar" onChanged={noop} renderDetail={()=>null} request={{id:'request',bookingId:'booking',reason:'Review request',status:'pending',decisionNote:null,createdAt:'2026-10-14T00:00:00Z',decidedAt:null,bookingStatus:'confirmed',guestName:'Guest',hotelNameAr:'فندق',hotelNameEn:'Hotel',checkIn:'2026-10-15',checkOut:'2026-10-16',totalHalalas:10000}}/>);
});
test('final password confirmation starts empty, has no new-password minimum and cannot confirm empty credentials',()=> {
  const markup = renderToStaticMarkup(<PasswordConfirmation title="Confirm update" busy={false} onCancel={noop} onConfirm={noop}>Review the changes</PasswordConfirmation>).toLowerCase();
  expect(markup).toContain('autocomplete="current-password"');
  expect(markup).not.toContain('minlength');
  expect(markup).toContain('maxlength="200"');
  expect(markup).toMatch(/<input[^>]*value=""/);
  expect(markup).toMatch(/<button type="button"[^>]*portal-button-danger[^>]*disabled=""/);
  expect(localizeError('Original-payment refund blocked after cancellation rejection; unknown funding requires reconciliation','ar')).toContain('رُفض طلب الإلغاء');
});
