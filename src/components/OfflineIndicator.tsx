import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 z-50 max-w-md bg-stone-900 text-amber-100 border border-amber-500/60 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-xs sm:text-sm font-medium"
    >
      <span className="material-symbols-outlined text-amber-400 text-[20px] shrink-0">
        wifi_off
      </span>
      <span>
        Sin conexión a internet. Estás viendo contenido en caché; los cambios se sincronizarán al reconectar.
      </span>
    </div>
  );
};
