import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { Lang } from '../types/aircast';

export function OfflineIndicator({ lang }: { lang: Lang }) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500/95 px-3.5 py-2 text-xs font-semibold text-[#090C12] shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5" />
      <span>
        {lang === 'km'
          ? 'Offline Mode — កំពុងប្រើឯកសារដែលបានរក្សាទុកក្នុងម៉ាស៊ីន'
          : 'Offline Mode — Running from local cache'}
      </span>
    </div>
  );
}
