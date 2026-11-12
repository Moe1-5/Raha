import { expect,test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Security } from '../src/portal/operations/People';
import { ProfilePanel } from '../src/portal/customer/ProfilePanel';
import { localizeError } from '../src/portal/shared/error-messages';

test('team password updates use twelve characters without adding a minimum to current-password verification',()=>{
  for(const role of ['admin','hotel_staff'] as const) {
    const markup=renderToStaticMarkup(<Security role={role} token="test" onChanged={()=>{}}/>).toLowerCase();
    const current=markup.match(/<input[^>]*autocomplete="current-password"[^>]*>/)?.[0];
    const replacement=markup.match(/<input[^>]*autocomplete="new-password"[^>]*>/)?.[0];
    expect(current).toBeDefined();expect(current).not.toContain('minlength');
    expect(replacement).toContain('minlength="12"');
    expect(replacement).toContain('maxlength="200"');
    expect(markup.includes('autocomplete="one-time-code"')).toBe(role==='hotel_staff');
  }
});
test('customer password minimum stays sixteen and validation displays the correct team limit',()=>{
  const markup=renderToStaticMarkup(<ProfilePanel token="test" onPasswordChanged={()=>{}}/>).toLowerCase();
  expect(markup).toContain('minlength="16"');
  expect(localizeError('newPassword: Too small: expected string to have >=12 characters','ar')).toContain('١٢');
  expect(localizeError('newPassword: Too small: expected string to have >=16 characters','ar')).toContain('١٦');
});
