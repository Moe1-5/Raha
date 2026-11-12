/** Navigation state only: never persist credentials, guest details or form content. */
const adminTabs=['overview','catalog','inventory','bookings','support','staff','customers','finance','notifications','audit','security','discounts','media','demo'];
const staffTabs=['overview','inventory','security'];
export const financeTabs=['exceptions','settlements','refunds','payouts'] as const;
export type FinanceTab=typeof financeTabs[number];
export function operationsLocation(search:string,admin:boolean) {
  const params=new URLSearchParams(search),tab=params.get('tab')||'overview',hotel=params.get('hotel')||'',finance=params.get('financeTab')||'exceptions';
  return {tab:(admin?adminTabs:staffTabs).includes(tab)?tab:'overview',hotelId:/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(hotel)?hotel:'',financeTab:financeTabs.includes(finance as FinanceTab)?finance as FinanceTab:'exceptions' as FinanceTab};
}
export function operationsSearch(search:string,admin:boolean,changes:Partial<ReturnType<typeof operationsLocation>>) {
  const state={...operationsLocation(search,admin),...changes},candidate=new URLSearchParams({tab:state.tab,hotel:state.hotelId,financeTab:state.financeTab});
  const validated=operationsLocation(candidate.toString(),admin),params=new URLSearchParams();
  if(validated.tab!=='overview')params.set('tab',validated.tab);
  if(validated.hotelId)params.set('hotel',validated.hotelId);
  if(admin&&validated.financeTab!=='exceptions')params.set('financeTab',validated.financeTab);
  return params.size?'?'+params.toString():'';
}
export function saveOperationsLocation(admin:boolean,changes:Partial<ReturnType<typeof operationsLocation>>) {
  history.replaceState(null,'',location.pathname+operationsSearch(location.search,admin,changes)+location.hash);
}
