import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'drawer';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'navbar',
}) => {
  const { canInstall, isIOS, isInstalled, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (canInstall) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'navbar' ? (
        <button
          onClick={handleClick}
          className="hidden lg:inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white border border-white/30 font-semibold text-xs px-3 py-1.5 rounded-full transition-all cursor-pointer"
          type="button"
          title="Instalar aplicación Gusto en tu dispositivo"
        >
          <span className="material-symbols-outlined text-[18px]">download</span>
          <span>Instalar App</span>
        </button>
      ) : (
        <button
          onClick={handleClick}
          className="w-full flex items-center justify-between p-3 rounded-2xl text-left text-sm font-semibold text-[#5A3900] bg-[#FFDDB9]/45 hover:bg-[#FFDDB9]/70 border border-[#E09F3E]/40 transition-all cursor-pointer"
          type="button"
        >
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-[#835500] text-[22px]">
              install_mobile
            </span>
            <span>Instalar Aplicación (PWA)</span>
          </div>
          <span className="material-symbols-outlined text-[#835500] text-[18px]">
            download
          </span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 text-stone-800 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="Icono de Gusto"
                  className="w-10 h-10 rounded-xl shadow-xs"
                />
                <div>
                  <h3 className="font-display text-lg font-bold text-stone-900">
                    Instalar Gusto en iOS
                  </h3>
                  <p className="text-xs text-stone-500">Acceso rápido desde tu pantalla</p>
                </div>
              </div>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="w-8 h-8 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500 cursor-pointer"
                type="button"
                aria-label="Cerrar instrucciones"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <ol className="space-y-3 text-sm text-stone-700">
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#FFDDB9] text-[#835500] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#FFDDB9] text-[#835500] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Desliza y selecciona <strong>Agregar a inicio</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#FFDDB9] text-[#835500] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Pulsa <strong>Agregar</strong> en la esquina superior derecha.
                </span>
              </li>
            </ol>

            <button
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#E09F3E] hover:bg-[#c58226] text-white font-bold text-sm transition-colors cursor-pointer"
              type="button"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};
