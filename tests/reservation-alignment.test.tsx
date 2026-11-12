import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App';

test('booking invitation heading stays centered in Arabic, English and Turkish', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    for (const language of ['ar', 'en', 'tr']) {
      Object.defineProperty(globalThis, 'document', {
        configurable: true, value: { documentElement: { lang: language } },
      });
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true, value: { getItem: () => language, setItem: () => {} },
      });
      const markup = renderToStaticMarkup(<App />);
      const reservation = markup.match(/<section id="reservation"[\s\S]*?<\/section>/)?.[0];
      expect(reservation).toBeDefined();
      expect(reservation).toContain('bg-fawn-soft p-6 text-center');
      expect(reservation).toContain('class="section-title mx-auto"');
      expect(reservation).toContain('flex flex-wrap justify-center gap-3');
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
