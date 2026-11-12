import { useState } from 'react';

/** Decorative artwork stays behind the poster half, never behind the hero text. */
export function HeroBackground({src=''}:{src?:string}) {
  const [failedSource,setFailedSource]=useState('');
  const showImage=!!src&&failedSource!==src;
  return <div data-hero-background data-background-mode={showImage?'image':'beige'} aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 overflow-hidden bg-fawn-soft/70 lg:inset-y-0 lg:start-auto lg:end-0 lg:h-auto lg:w-[38%]">
    {showImage&&<img key={src} src={src} alt="" referrerPolicy="no-referrer" onError={()=>setFailedSource(src)} className="absolute inset-0 h-full w-full object-cover object-center"/>}
  </div>;
}
