import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Discounts } from '../src/portal/operations/Discounts';

test('discount code input is editable and optional, with the original format limits', () => {
  const markup = renderToStaticMarkup(<Discounts token="synthetic-test" role="admin" hotelId="" hotels={[]} refreshHotels={() => {}} />);
  const input = markup.match(/<input\b[^>]*>/)?.[0];
  expect(input).toBeDefined();
  expect(input).not.toMatch(/readonly|disabled|required/i);
  expect(input).toContain('maxLength="32"');
  expect(input).toContain('pattern="[A-Z0-9][A-Z0-9_-]{2,31}"');
  expect(markup).toContain('اتركه فارغًا لتوليده');
});
