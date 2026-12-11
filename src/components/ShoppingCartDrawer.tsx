import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  ARGENTINA_ZONES,
  ASSOCIATED_ECOMMERCE_STORES,
  getAssociatedStoreSearchUrl,
  normalizeZone,
  resolveIngredientStock,
} from '../utils/storeInventoryUtils';
import {
  ShoppingCart,
  Trash2,
  CheckCircle2,
  Store,
  AlertCircle,
  CreditCard,
  CheckSquare,
  Square,
  BadgeCheck,
  MapPin,
  Clock,
  ExternalLink
} from 'lucide-react';

interface ShoppingCartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

const ARG_STORES = [
  { id: 'Todas', name: 'Todas las tiendas asociadas', location: 'Red de cobertura nacional' },
  { id: 'Coto Digital', name: 'Coto Digital', location: 'Sucursal de cercanía por zona' },
  { id: 'Carrefour Market', name: 'Carrefour Market', location: 'Sucursal de cercanía por zona' },
  { id: 'Jumbo Hipermercado', name: 'Jumbo Hipermercado', location: 'Sucursal de cercanía por zona' },
  { id: 'Supermercados Día', name: 'Supermercados Día', location: 'Sucursal de cercanía por zona' },
  { id: 'Mercado Central', name: 'Mercado Central', location: 'Mercado de abastecimiento zonal' },
];

export const ShoppingCartDrawer: React.FC<ShoppingCartDrawerProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    cart,
    storeInventory,
    currentUser,
    updateUserLocation,
    completeCartCheckout,
    togglePantryItem,
    removeFromCart,
    clearCart,
    selectedStoreFilter,
    setSelectedStoreFilter,
  } = useApp();

  const [selectedZone, setSelectedZone] = useState<string>(() => normalizeZone(currentUser.location));
  const [checkoutComplete, setCheckoutComplete] = useState(false);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [lastOrderSummary, setLastOrderSummary] = useState<{
    total: number;
    count: number;
    saved: number;
    zone: string;
    storeLabel: string;
    querySummary: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedZone(normalizeZone(currentUser.location));
      if (cart.length > 0) {
        setCheckoutComplete(false);
      }
    }
  }, [isOpen, currentUser.location, cart.length]);

  if (!isOpen) return null;

  const handleZoneChange = (newZone: string) => {
    const normalized = normalizeZone(newZone);
    setSelectedZone(normalized);
    updateUserLocation(normalized);
  };

  // Filter items by store
  const filteredCart = selectedStoreFilter === 'Todas'
    ? cart
    : cart.filter((item) => item.storeName === selectedStoreFilter || item.ingredient?.storeName === selectedStoreFilter);

  // Active items to buy (those NOT already in pantry)
  const itemsToBuy = filteredCart.filter((item) => !item.haveInPantry);
  const itemsInPantry = filteredCart.filter((item) => item.haveInPantry);

  // Resolve real-time stock & ARS pricing for each item based on user's selected zone
  const resolvedBuyItems = itemsToBuy.map((item) => ({
    item,
    stock: resolveIngredientStock(item.ingredient, selectedZone, storeInventory),
  }));

  const resolvedPantryItems = itemsInPantry.map((item) => ({
    item,
    stock: resolveIngredientStock(item.ingredient, selectedZone, storeInventory),
  }));

  const outOfStockItems = resolvedBuyItems.filter(
    ({ item, stock }) => !stock.inStock || stock.stockUnits < Math.max(1, Math.ceil(item.quantityNeeded || 1))
  );
  const hasOutOfStock = outOfStockItems.length > 0;

  // Total in Argentine Pesos (ARS)
  const subtotal = resolvedBuyItems.reduce((sum, { stock }) => sum + stock.unitPriceArs, 0);
  const totalSaved = resolvedPantryItems.reduce((sum, { stock }) => sum + stock.unitPriceArs, 0);
  const deliveryFee = itemsToBuy.length > 0 ? 2500 : 0; // $ 2.500 ARS envío conjunto
  const grandTotal = subtotal + deliveryFee;

  const currentStoreInfo = ARG_STORES.find(s => s.id === selectedStoreFilter) || ARG_STORES[0];

  const handleCheckout = async () => {
    if (itemsToBuy.length === 0 || hasOutOfStock || isCheckingOut) return;
    setIsCheckingOut(true);
    try {
      const querySummary = itemsToBuy
        .slice(0, 3)
        .map((it) => it.ingredient?.name)
        .filter(Boolean)
        .join(' ') || 'ingredientes cocina';
      const snapshot = {
        total: grandTotal,
        count: itemsToBuy.length,
        saved: totalSaved,
        zone: selectedZone,
        storeLabel: selectedStoreFilter === 'Todas'
          ? 'Coto, Carrefour, Jumbo, Día y Mercado Central'
          : selectedStoreFilter,
        querySummary,
      };
      const ok = await completeCartCheckout(itemsToBuy, selectedZone);
      if (ok) {
        setLastOrderSummary(snapshot);
        setCheckoutComplete(true);
      }
    } finally {
      setIsCheckingOut(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="px-6 py-5 bg-[#E09F3E] text-white flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[26px]">shopping_cart</span>
            <div>
              <h3 className="font-bold text-base leading-tight font-display">
                Carrito de Ingredientes
              </h3>
              <p className="text-xs text-amber-100">
                {cart.length} ingredientes en lista • Precios en ARS ($)
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              setCheckoutComplete(false);
              onClose();
            }}
            className="text-amber-100 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Cerrar carrito"
          >
            <span className="material-symbols-outlined text-[22px]">close</span>
          </button>
        </div>

        {/* Content */}
        {checkoutComplete && lastOrderSummary ? (
          <div className="p-8 text-center my-auto space-y-4">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-[36px]">check_circle</span>
            </div>
            <h4 className="font-bold font-display text-xl text-stone-900">
              ¡Pedido Realizado con Éxito!
            </h4>
            <p className="text-xs text-stone-600 leading-relaxed">
              Tus ingredientes han sido confirmados y descontados del stock en tiempo real en las tiendas asociadas ({lastOrderSummary.storeLabel}) para la zona <strong>{lastOrderSummary.zone}</strong>.
            </p>
            <div className="p-4 bg-[#F6F3F2] rounded-2xl border border-stone-200 text-left text-xs space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-stone-500">Total abonado:</span>
                <strong className="text-emerald-700 text-sm">$ {lastOrderSummary.total.toLocaleString('es-AR')}</strong>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-stone-500">Ingredientes pedidos:</span>
                <strong className="text-stone-800">{lastOrderSummary.count} ítems</strong>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-stone-500">Zona de entrega:</span>
                <strong className="text-stone-800">{lastOrderSummary.zone}</strong>
              </div>
              {lastOrderSummary.saved > 0 && (
                <div className="flex justify-between items-center text-emerald-800 font-semibold pt-1 border-t border-stone-200">
                  <span>Ahorro en tu despensa:</span>
                  <span>$ {lastOrderSummary.saved.toLocaleString('es-AR')}</span>
                </div>
              )}
            </div>
            <div className="p-3.5 bg-amber-50/70 rounded-2xl border border-amber-200/80 text-left space-y-2">
              <span className="block text-[11px] font-bold text-[#835500]">
                Ir a la tienda asociada para completar el envío externo:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ASSOCIATED_ECOMMERCE_STORES.map((store) => (
                  <a
                    key={store.id}
                    href={getAssociatedStoreSearchUrl(store.id, lastOrderSummary.querySummary)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-amber-100 border border-amber-200 text-[11px] font-semibold text-stone-800 hover:text-[#835500] transition-colors"
                  >
                    <span>{store.shortLabel}</span>
                    <ExternalLink className="w-3 h-3 text-amber-700" />
                  </a>
                ))}
              </div>
            </div>
            <button
              onClick={() => {
                setCheckoutComplete(false);
                setLastOrderSummary(null);
                onClose();
              }}
              className="w-full py-2.5 bg-[#E09F3E] hover:bg-[#835500] text-white font-bold rounded-full text-xs transition-colors cursor-pointer"
            >
              Listo y Volver a Cocinar
            </button>
          </div>
        ) : cart.length === 0 ? (
          <div className="p-8 text-center my-auto space-y-3">
            <div className="w-14 h-14 bg-stone-100 text-stone-400 rounded-3xl flex items-center justify-center mx-auto">
              <ShoppingCart className="w-7 h-7" />
            </div>
            <h4 className="font-bold text-stone-800 text-base">Tu carrito está vacío</h4>
            <p className="text-xs text-stone-500 max-w-xs mx-auto leading-relaxed">
              Visita cualquier receta del catálogo y presiona "Comprar Ingredientes" para verificar stock real según tu ubicación y armar tu lista de compra.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Delivery Zone Selector (RF-25) */}
            <div className="space-y-1.5 bg-[#FFF9F0] p-3.5 rounded-2xl border border-amber-200/80">
              <label className="block text-[11px] font-bold text-[#835500] uppercase flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#E09F3E]" />
                  Tu Zona de Entrega (Stock en Vivo):
                </span>
                <span className="text-[10px] text-emerald-700 font-bold">Actualizado</span>
              </label>
              <div className="relative">
                <select
                  value={selectedZone}
                  onChange={(e) => handleZoneChange(e.target.value)}
                  className="w-full px-3 py-2 pr-8 rounded-xl border border-amber-300 text-xs bg-white font-bold text-stone-800 focus:ring-2 focus:ring-amber-500 outline-none appearance-none cursor-pointer"
                >
                  {ARGENTINA_ZONES.map((zone) => (
                    <option key={zone} value={zone}>{zone}</option>
                  ))}
                </select>
                <span className="material-symbols-outlined text-[20px] text-stone-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                  expand_more
                </span>
              </div>
              <p className="text-[10px] text-stone-500">
                Verificamos disponibilidad y precios de sucursales cercanas a <strong>{selectedZone}</strong>.
              </p>
            </div>

            {/* Store Filter Selector with Argentine supermarkets */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-stone-700 uppercase flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-amber-600" />
                  Filtrar por Tienda Asociada:
                </span>
                <span className="text-[10px] text-stone-400 font-normal">
                  Red argentina oficial
                </span>
              </label>
              <div className="relative">
                <select
                  value={selectedStoreFilter}
                  onChange={(e) => setSelectedStoreFilter(e.target.value)}
                  className="w-full px-3 py-2 pr-8 rounded-xl border border-stone-300 text-xs bg-stone-50 font-bold text-stone-800 focus:bg-white focus:ring-2 focus:ring-amber-500 outline-none appearance-none cursor-pointer"
                >
                  {ARG_STORES.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <span className="material-symbols-outlined text-[20px] text-stone-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                  expand_more
                </span>
              </div>

              {/* Store verified banner */}
              <div className="p-2.5 bg-stone-50 rounded-xl border border-stone-200/80 flex items-center justify-between text-[11px] text-stone-600">
                <div className="flex items-center gap-1.5 truncate">
                  <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">{currentStoreInfo.location} ({selectedZone})</span>
                </div>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold shrink-0 ml-1">
                  Stock Verificado
                </span>
              </div>
            </div>

            {/* Out of stock alert if needed */}
            {hasOutOfStock && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-900">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold">Sin stock suficiente en {selectedZone}</strong>
                  <span className="text-[11px] text-rose-800">
                    Hay {outOfStockItems.length} ingrediente(s) agotado(s) o con unidades insuficientes en esta zona. Puedes marcarlos en despensa, quitarlos o cambiar tu zona de entrega.
                  </span>
                </div>
              </div>
            )}

            {/* Smart Pantry Tip Card */}
            <div className="bg-gradient-to-br from-amber-50 via-orange-50/50 to-stone-50 rounded-2xl border-2 border-amber-300/90 p-4 shadow-xs space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-[#E09F3E] text-white flex items-center justify-center text-sm font-bold shadow-xs shrink-0">
                  💡
                </span>
                <div>
                  <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wide">
                    Ahorro Inteligente en tu Despensa
                  </h4>
                  <span className="text-[10px] text-amber-800 font-medium">
                    No pagues dos veces por lo que ya tienes en casa
                  </span>
                </div>
              </div>

              <p className="text-xs text-stone-700 leading-relaxed">
                ¿Ya cuentas con alguno de estos productos en tu cocina o alacena?
                Marca la casilla <strong>"Ya lo tengo en casa"</strong> al lado de cada ingrediente.
                El sistema lo descontará inmediatamente de tu lista de compra y de tu total a pagar,
                optimizando tu presupuesto para adquirir únicamente lo que te hace falta en las tiendas asociadas.
              </p>

              {itemsInPantry.length > 0 && (
                <div className="pt-2 border-t border-amber-200 flex items-center justify-between text-xs font-bold text-emerald-800">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>{itemsInPantry.length} {itemsInPantry.length === 1 ? 'producto descontado' : 'productos descontados'}</span>
                  </span>
                  <span className="bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-full">
                    Ahorraste $ {totalSaved.toLocaleString('es-AR')}
                  </span>
                </div>
              )}
            </div>

            {/* Items List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700 uppercase">
                  Ingredientes por Comprar ({itemsToBuy.length})
                </span>
                <button
                  onClick={clearCart}
                  className="text-[11px] text-red-600 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Vaciar carrito
                </button>
              </div>

              {itemsToBuy.length === 0 && itemsInPantry.length > 0 && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-1">
                  <span className="text-sm font-bold text-emerald-900 block">
                    ¡Todos los ingredientes están cubiertos por tu despensa!
                  </span>
                  <p className="text-xs text-emerald-700">
                    No necesitas comprar ningún ingrediente en este momento. Ahorraste el 100% de la compra.
                  </p>
                </div>
              )}

              {resolvedBuyItems.map(({ item, stock }) => {
                const stockLevel = stock.stockLevel;
                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-2xl bg-white border shadow-xs space-y-2 transition-colors ${
                      !stock.inStock ? 'border-rose-300 bg-rose-50/30' : 'border-stone-200 hover:border-amber-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => togglePantryItem(item.id)}
                          title="Ya lo tengo en casa (descontar de la compra)"
                          className="mt-0.5 text-stone-400 hover:text-amber-600 cursor-pointer p-0.5"
                        >
                          <Square className="w-4 h-4" />
                        </button>
                        <div>
                          <div className="text-xs font-bold text-stone-900">
                            {item.ingredient.quantity} {item.ingredient.unit} {item.ingredient.name}
                          </div>
                          <div className="text-[11px] text-stone-500 mt-0.5">
                            Receta: <strong className="text-stone-700">{item.recipeTitle}</strong>
                          </div>
                          <div className="text-[10px] text-stone-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span className="flex items-center gap-1">
                              <Store className="w-3 h-3 text-stone-400 shrink-0" />
                              <span className="font-semibold text-stone-700">{stock.storeName}</span>
                            </span>
                            <a
                              href={getAssociatedStoreSearchUrl(stock.storeName, item.ingredient.name)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[#835500] hover:underline font-semibold"
                            >
                              <span>Ver en tienda</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                          <div className="text-[10px] text-stone-400 mt-0.5 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-stone-400 shrink-0" />
                            <span>{stock.branchAddress}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-emerald-700">
                          $ {stock.unitPriceArs.toLocaleString('es-AR')}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          className="text-stone-300 hover:text-red-500 p-1 mt-1 cursor-pointer transition-colors"
                          title="Eliminar del carrito"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Stock check indicator & store availability */}
                    <div className="flex items-center justify-between text-[10px] pt-2 border-t border-stone-100">
                      <span className="flex items-center gap-1 text-stone-500">
                        <Clock className="w-3 h-3 text-stone-400" />
                        <span>Disponibilidad en {selectedZone}:</span>
                      </span>

                      {stockLevel === 'alto' && (
                        <span className="px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                          <span>En stock ({stock.stockUnits} un.)</span>
                        </span>
                      )}
                      {stockLevel === 'medio' && (
                        <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                          <span>Stock moderado ({stock.stockUnits} un.)</span>
                        </span>
                      )}
                      {stockLevel === 'bajo' && (
                        <span className="px-2 py-0.5 rounded-full font-bold bg-orange-100 text-orange-800 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-orange-600" />
                          <span>¡Últimas {stock.stockUnits} un.!</span>
                        </span>
                      )}
                      {stockLevel === 'agotado' && (
                        <span className="px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-800 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                          <span>Agotado (0 un.)</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Items in Pantry section */}
              {resolvedPantryItems.length > 0 && (
                <div className="pt-3 border-t border-stone-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-400 uppercase">
                      En mi despensa personal ({resolvedPantryItems.length})
                    </span>
                    <span className="text-[10px] text-emerald-700 font-bold">
                      Ahorro: $ {totalSaved.toLocaleString('es-AR')}
                    </span>
                  </div>
                  {resolvedPantryItems.map(({ item, stock }) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-stone-50 border border-stone-200/80 flex items-center justify-between text-xs opacity-75 hover:opacity-100 transition-opacity"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => togglePantryItem(item.id)}
                          className="text-emerald-600 cursor-pointer p-0.5 shrink-0"
                          title="Desmarcar y volver a incluir en la compra"
                        >
                          <CheckSquare className="w-4 h-4" />
                        </button>
                        <span className="line-through text-stone-500 truncate">
                          {item.ingredient.name} ({item.ingredient.quantity} {item.ingredient.unit})
                        </span>
                      </div>
                      <span className="text-[11px] text-emerald-700 font-bold shrink-0 ml-2">
                        +$ {stock.unitPriceArs.toLocaleString('es-AR')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer Checkout Summary */}
        {!checkoutComplete && cart.length > 0 && (
          <div className="p-5 bg-stone-50 border-t border-stone-200 shrink-0 space-y-3">
            <div className="space-y-1.5 text-xs text-stone-600">
              <div className="flex justify-between">
                <span>Subtotal ingredientes ({selectedZone}):</span>
                <span className="font-semibold text-stone-900">$ {subtotal.toLocaleString('es-AR')}</span>
              </div>
              <div className="flex justify-between">
                <span>Envío estimado a tu zona:</span>
                <span className="font-semibold text-stone-900">
                  {deliveryFee > 0 ? `$ ${deliveryFee.toLocaleString('es-AR')}` : 'Sin costo'}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-stone-900 pt-1 border-t border-stone-200">
                <span>Total a pagar:</span>
                <span className="text-emerald-700 text-base">$ {grandTotal.toLocaleString('es-AR')}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={itemsToBuy.length === 0 || hasOutOfStock || isCheckingOut}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 text-white font-bold rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>
                {isCheckingOut
                  ? 'Confirmando stock y pedido...'
                  : hasOutOfStock
                  ? 'Revisa ítems sin stock para continuar'
                  : `Confirmar Compra ($ ${grandTotal.toLocaleString('es-AR')})`}
              </span>
            </button>

            {itemsToBuy.length > 0 && (() => {
              const queryNames =
                itemsToBuy
                  .slice(0, 3)
                  .map((it) => it.ingredient?.name)
                  .filter(Boolean)
                  .join(' ') || 'ingredientes cocina';
              return (
                <div className="pt-1 space-y-1.5">
                  <span className="block text-[10px] font-bold text-stone-500 uppercase tracking-wide">
                    Abrir catálogo externo en tiendas asociadas:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ASSOCIATED_ECOMMERCE_STORES.map((store) => (
                      <a
                        key={store.id}
                        href={getAssociatedStoreSearchUrl(store.id, queryNames)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-amber-50 border border-stone-200 hover:border-amber-300 text-[10px] font-semibold text-stone-700 hover:text-[#835500] transition-colors"
                      >
                        <span>{store.shortLabel}</span>
                        <ExternalLink className="w-2.5 h-2.5 text-amber-700" />
                      </a>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
