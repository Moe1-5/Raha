import { Database } from 'lucide-react';
import { useLocale } from '../shared/Locale';

/** Opens the demo tools only. Never starts a seed or appears to hotel staff. */
export function DemoSeedShortcut({ admin, demo, onOpen }: {
  admin: boolean; demo: boolean; onOpen: () => void;
}) {
  const { t } = useLocale();
  if (!admin || !demo) return null;
  return <button type="button" onClick={onOpen} data-demo-seed-shortcut
    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-100 px-3 py-2 text-sm font-extrabold text-amber-950 hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
    title={t('فتح أدوات البيانات التجريبية؛ لا تُنشئ بيانات إلا بعد التأكيد', 'Open the demo data tools; records are only created after confirmation')}>
    <Database size={18} aria-hidden="true" />
    {t('بيانات الاختبار (Seeding)', 'Demo data / Seeding')}
  </button>;
}
