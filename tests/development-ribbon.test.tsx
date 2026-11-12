import { expect,test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DevelopmentRibbon } from '../src/components/DevelopmentRibbon';
import { DemoTesting } from '../src/portal/operations/DemoTesting';
import { DemoSeedShortcut } from '../src/portal/operations/DemoSeedShortcut';
import { readFileSync } from 'node:fs';
test('ribbon is visible for dev/demo but absent from normal production',()=>{
  expect(renderToStaticMarkup(<DevelopmentRibbon demo={false} development={false}/>)).toBe('');
  expect(renderToStaticMarkup(<DevelopmentRibbon demo development={false}/>)).toContain('No real payments');
  expect(renderToStaticMarkup(<DevelopmentRibbon demo={false} development/>)).toContain('Local testing');
});

test('seeding shortcut is prominent, opens tools only, and is hidden for staff and production',()=>{
  const render=(admin:boolean,demo:boolean)=>renderToStaticMarkup(<DemoSeedShortcut admin={admin} demo={demo} onOpen={()=>{throw new Error('Rendering must not seed or navigate');}}/>);
  expect(render(false,true)).toBe('');
  expect(render(true,false)).toBe('');
  const shortcut=render(true,true);
  expect(shortcut).toContain('data-demo-seed-shortcut');
  expect(shortcut).toContain('Seeding');
  expect(shortcut).toContain('type="button"');
  const source=readFileSync(new URL('../src/portal/OperationsPage.tsx',import.meta.url),'utf8');
  expect(source.indexOf("id:'demo'")).toBeLessThan(source.indexOf('id: "catalog"'));
  expect(source).toContain("onOpen={()=>openTab('demo')}");
});
test('admin demo page has an explicit seed button, bounded profiles and no credential field before confirmation',()=>{
  const page=renderToStaticMarkup(<DemoTesting token="test"/>);
  expect(page).toContain('إنشاء بيانات الاختبار');expect(page).toContain('10000');expect(page).not.toContain('autocomplete="current-password"');
  expect(page).toContain('type="checkbox"');
});
