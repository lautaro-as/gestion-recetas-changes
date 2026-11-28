import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallBanner: React.FC = () => {
  const { canInstall, isIOS, isInstalled, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  const handleActionClick = async () => {
    if (canInstall) {
      await install();
    } else {
      setShowGuideModal(true);
    }
  };

  return (
    <>
      <div className="mt-2 bg-white/90 border border-stone-200/80 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="Gusto"
            className="w-9 h-9 rounded-xl shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-stone-800 leading-tight">
              Lleva Gusto en tu dispositivo
            </p>
            <p className="text-[11px] sm:text-xs text-stone-500 leading-snug">
              Puedes descargar la aplicación para abrirla más rápido y consultar tus recetas sin conexión.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={handleActionClick}
            className="inline-flex items-center gap-1.5 bg-[#FFDDB9]/70 hover:bg-[#E09F3E] text-[#714500] hover:text-white font-bold text-xs px-3.5 py-2 rounded-full transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">download</span>
            <span>{canInstall ? 'Descargar app' : 'Cómo descargar'}</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Ocultar aviso de descarga"
            title="Ocultar aviso"
            className="w-7 h-7 rounded-full hover:bg-stone-100 text-stone-400 hover:text-stone-600 flex items-center justify-center transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      </div>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setShowGuideModal(false)}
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
                    {isIOS ? 'Instalar Gusto en iOS' : 'Descargar aplicación Gusto'}
                  </h3>
                  <p className="text-xs text-stone-500">Acceso directo en tu dispositivo</p>
                </div>
              </div>
              <button
                onClick={() => setShowGuideModal(false)}
                className="w-8 h-8 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500 cursor-pointer"
                type="button"
                aria-label="Cerrar instrucciones"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {isIOS ? (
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
            ) : (
              <ol className="space-y-3 text-sm text-stone-700">
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#FFDDB9] text-[#835500] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    En <strong>Chrome o Edge</strong>, abre el menú del navegador o pulsa el ícono de instalación en la barra de direcciones.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#FFDDB9] text-[#835500] font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Selecciona <strong>Instalar Gusto</strong> o <strong>Agregar a pantalla de inicio</strong> en dispositivos móviles.
                  </span>
                </li>
              </ol>
            )}

            <button
              onClick={() => setShowGuideModal(false)}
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
