import React from 'react';
import { useApp } from '../context/AppContext';
import { UserRole } from '../types';
import {
  Users,
  X,
  CheckCircle,
  LogIn,
  UserPlus,
  LogOut,
  Shield,
  Award,
  Crown,
  ChefHat,
  ArrowRightLeft
} from 'lucide-react';

interface SwitchAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

export const SwitchAccountModal: React.FC<SwitchAccountModalProps> = ({
  isOpen,
  onClose,
  onOpenAuth,
}) => {
  const {
    currentUser,
    openAccounts,
    switchAccount,
    closeAccountSession,
    closeAllSessions,
    isAuthenticated,
  } = useApp();

  if (!isOpen) return null;

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'admin':
        return { label: 'Admin', color: 'bg-red-100 text-red-800 border-red-200', icon: Shield };
      case 'editor':
        return { label: 'Editor', color: 'bg-purple-100 text-purple-800 border-purple-200', icon: Award };
      case 'premium':
        return { label: 'Premium', color: 'bg-amber-100 text-amber-900 border-amber-200', icon: Crown };
      default:
        return { label: 'Usuario', color: 'bg-stone-100 text-stone-700 border-stone-200', icon: ChefHat };
    }
  };

  const otherOpenAccounts = openAccounts.filter((acc) => acc.id !== currentUser.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#E09F3E] text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
              <Users className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-lg leading-tight">Cuentas y Sesiones</h3>
              <p className="text-xs text-white/90">
                Mantén varias cuentas abiertas e intercambia entre ellas al instante
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/10 hover:bg-black/20 flex items-center justify-center transition-colors cursor-pointer text-white"
            type="button"
            aria-label="Cerrar ventana"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">
          {/* Current Active Account Card */}
          {isAuthenticated ? (
            <div className="px-5 py-4 bg-amber-50/60 border-b border-amber-100/70">
              <div className="text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                Cuenta Activa Actualmente
              </div>
              <div className="flex items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-amber-200/80 shadow-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={currentUser.avatar}
                    alt={currentUser.name}
                    className="w-11 h-11 rounded-full object-cover shrink-0 ring-2 ring-amber-500"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-stone-900 text-sm truncate">
                        {currentUser.name}
                      </span>
                      <span className="text-xs text-stone-500 font-medium">
                        @{currentUser.username}
                      </span>
                    </div>
                    <div className="text-xs text-stone-500 truncate">{currentUser.email}</div>
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  {(() => {
                    const b = getRoleBadge(currentUser.role);
                    const Icon = b.icon;
                    return (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${b.color}`}>
                        <Icon className="w-3 h-3" />
                        {b.label}
                      </span>
                    );
                  })()}
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                    Sesión activa
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-5 text-center text-xs text-stone-600 bg-stone-50 border-b border-stone-100">
              Actualmente estás explorando como invitado. Inicia sesión o crea una cuenta para guardar tus preferencias.
            </div>
          )}

          {/* Other Open Sessions on this Device */}
          {otherOpenAccounts.length > 0 && (
            <div className="px-5 py-4 border-b border-stone-100 space-y-2.5 bg-white">
              <div className="text-[11px] font-bold text-stone-500 uppercase tracking-wider flex items-center justify-between">
                <span>Otras cuentas con sesión abierta ({otherOpenAccounts.length})</span>
                <span className="text-[10px] font-semibold text-emerald-700">1 clic para cambiar</span>
              </div>
              <div className="space-y-2">
                {otherOpenAccounts.map((acc) => {
                  const b = getRoleBadge(acc.role);
                  const Icon = b.icon;
                  return (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between gap-2.5 p-3 rounded-2xl border border-stone-200 hover:border-amber-300 bg-stone-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={acc.avatar}
                          alt={acc.name}
                          className="w-9 h-9 rounded-full object-cover shrink-0 ring-1 ring-stone-300"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-stone-900 text-xs truncate">{acc.name}</span>
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border inline-flex items-center gap-0.5 ${b.color}`}>
                              <Icon className="w-2.5 h-2.5" />
                              {b.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 truncate">{acc.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (switchAccount(acc.id)) {
                              onClose();
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                          title={`Cambiar a ${acc.name}`}
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          <span>Cambiar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => closeAccountSession(acc.id)}
                          className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer"
                          title={`Cerrar sesión de ${acc.name}`}
                          aria-label={`Cerrar sesión de ${acc.name}`}
                        >
                          <LogOut className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Multi-session info & Actions */}
          <div className="p-5 space-y-3 bg-white">
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-xs text-emerald-900">
              <Users className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Puedes iniciar sesión con otra cuenta o crear una nueva sin cerrar tus sesiones anteriores en este dispositivo.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth('login');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#835500] hover:bg-[#5A3900] text-white transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Agregar otra cuenta</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth('register');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-stone-100 hover:bg-stone-200 text-stone-800 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Crear cuenta nueva</span>
              </button>
            </div>

            {isAuthenticated && (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    closeAccountSession(currentUser.id);
                    onClose();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer border border-rose-200"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>
                    {otherOpenAccounts.length > 0
                      ? `Cerrar solo la sesión de ${currentUser.firstName || currentUser.name}`
                      : 'Cerrar sesión'}
                  </span>
                </button>

                {otherOpenAccounts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      closeAllSessions();
                      onClose();
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-semibold text-stone-600 hover:text-rose-700 hover:bg-rose-50/60 transition-colors cursor-pointer"
                  >
                    <span>Cerrar todas las sesiones ({openAccounts.length})</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
