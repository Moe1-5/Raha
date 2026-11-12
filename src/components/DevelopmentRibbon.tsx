export function DevelopmentRibbon({demo=import.meta.env.VITE_DEMO_ENV==='true',development=import.meta.env.DEV}:{demo?:boolean;development?:boolean}) {
  if(!demo&&!development)return null;
  return <div role="note" aria-label="Development environment" className="pointer-events-none fixed bottom-2 right-2 z-[100] rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-xs font-extrabold text-amber-950 shadow-lg">
    {demo?'DEV DEMO · Synthetic activity · No real payments':'DEV · Local testing'}
  </div>;
}
