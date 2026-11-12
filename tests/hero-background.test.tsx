import { expect,test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { HeroBackground } from '../src/components/HeroBackground';
import { allMediaPositions,defaultSiteImages,mediaImageLimit,resolveSiteImages } from '../src/portal/shared/site-media';

test('hero poster-half background defaults to beige without changing its responsive placement',()=>{
  const markup=renderToStaticMarkup(<HeroBackground/>);
  expect(markup).toContain('data-background-mode="beige"');
  expect(markup).toContain('bg-fawn-soft/70');
  expect(markup).toContain('lg:w-[38%]');
  expect(markup).toContain('lg:end-0');
  expect(markup).toContain('h-1/2');
  expect(markup).not.toContain('<img');
});
test('custom background covers only the decorative area, without slideshow controls',()=>{
  const markup=renderToStaticMarkup(<HeroBackground src="/assets/marketing/transport.jpg"/>);
  expect(markup).toContain('data-background-mode="image"');
  expect(markup).toContain('aria-hidden="true"');
  expect(markup).toContain('alt=""');
  expect(markup).toContain('object-cover object-center');
  expect(markup).toContain('pointer-events-none');
  expect(markup).not.toContain('transition');
  expect(markup).not.toContain('<button');
});
test('admin background is a separate single-image position, localized and clearable',()=>{
  expect(allMediaPositions.some(p=>p[0]==='hero-background')).toBe(true);
  expect(mediaImageLimit('hero-background')).toBe(1);
  for(const language of ['ar','en','tr'] as const)expect(defaultSiteImages('hero-background',language)).toEqual([]);
  const photo={src:'/assets/marketing/transport.jpg',label:['خلفية','Background','Arka plan'] as [string,string,string]};
  const saved=[{slot:'hero-background',language:'ar' as const,photos:[photo]}];
  expect(resolveSiteImages(saved,'hero-background','ar',[])).toEqual([photo.src]);
  expect(resolveSiteImages(saved,'hero-background','en',[])).toEqual([]);
  expect(resolveSiteImages([{...saved[0],photos:[]}],'hero-background','ar',[])).toEqual([]);
  expect(resolveSiteImages(saved,'hero','ar',['poster.png'])).toEqual(['poster.png']);
});
