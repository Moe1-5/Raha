import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { HotelHighlights } from '../src/components/MarketingSections';
import { getCopy } from '../src/i18n';

test('hotel photo highlights retain all five photos in equal compact panels for every language', () => {
  for (const language of ['ar','en','tr'] as const) {
    const markup = renderToStaticMarkup(<HotelHighlights language={language} copy={getCopy(language)} />);
    const cards = markup.match(/<article\b[^>]*>/g) || [];
    expect(cards).toHaveLength(2);
    expect(cards.every(card=>card.includes('h-[31rem]'))).toBe(true);
    expect(markup).toContain('max-w-6xl');
    expect(markup.match(/<img\b/g)).toHaveLength(5);
    expect(markup.match(/class="h-28 w-full object-cover"/g)).toHaveLength(4);
    expect(markup).toContain('/assets/marketing/rafahya-lobby.jpg');
    expect(markup.match(/mt-auto inline-flex/g)).toHaveLength(2);
    expect(markup.match(/absolute inset-0 z-10/g)).toHaveLength(2);
  }
});
