import { Ingredient, Recipe, StoreInventoryItem } from '../types';

export interface ZoneStoreBranch {
  storeName: string;
  branchAddress: string;
  baseMultiplier: number;
}

export const ARGENTINA_ZONES: string[] = [
  'CABA - Belgrano',
  'CABA - Palermo',
  'CABA - Abasto / Balvanera',
  'GBA Norte',
  'GBA Oeste / Sur',
  'La Plata / Córdoba / Rosario / Interior',
];

const ZONE_BRANCH_MAP: Record<string, Record<string, ZoneStoreBranch>> = {
  'CABA - Belgrano': {
    'Coto Digital': {
      storeName: 'Coto Digital',
      branchAddress: 'Av. Cabildo 545, Belgrano, CABA',
      baseMultiplier: 1.0,
    },
    'Carrefour Market': {
      storeName: 'Carrefour Market',
      branchAddress: 'Av. Monroe 2540, Belgrano, CABA',
      baseMultiplier: 1.04,
    },
    'Jumbo Hipermercado': {
      storeName: 'Jumbo Hipermercado',
      branchAddress: 'Av. Bullrich 345, Palermo/Belgrano, CABA',
      baseMultiplier: 1.09,
    },
    'Supermercados Día': {
      storeName: 'Supermercados Día',
      branchAddress: 'Av. Juramento 2840, Belgrano, CABA',
      baseMultiplier: 0.92,
    },
    'Mercado Central': {
      storeName: 'Mercado Central',
      branchAddress: 'Feria de Abastecimiento Belgrano, Virrey del Pino 2450',
      baseMultiplier: 0.85,
    },
  },
  'CABA - Palermo': {
    'Coto Digital': {
      storeName: 'Coto Digital',
      branchAddress: 'Av. Santa Fe 3750, Palermo, CABA',
      baseMultiplier: 1.02,
    },
    'Carrefour Market': {
      storeName: 'Carrefour Market',
      branchAddress: 'Av. Coronel Díaz 1920, Palermo, CABA',
      baseMultiplier: 1.05,
    },
    'Jumbo Hipermercado': {
      storeName: 'Jumbo Hipermercado',
      branchAddress: 'Av. Int. Bullrich 345, Palermo, CABA',
      baseMultiplier: 1.1,
    },
    'Supermercados Día': {
      storeName: 'Supermercados Día',
      branchAddress: 'Honduras 4850, Palermo Soho, CABA',
      baseMultiplier: 0.94,
    },
    'Mercado Central': {
      storeName: 'Mercado Central',
      branchAddress: 'Mercado Bonpland 1660, Palermo, CABA',
      baseMultiplier: 0.88,
    },
  },
  'CABA - Abasto / Balvanera': {
    'Coto Digital': {
      storeName: 'Coto Digital',
      branchAddress: 'Agüero 616, Abasto, CABA',
      baseMultiplier: 0.98,
    },
    'Carrefour Market': {
      storeName: 'Carrefour Market',
      branchAddress: 'Av. Corrientes 3247, Abasto, CABA',
      baseMultiplier: 1.0,
    },
    'Jumbo Hipermercado': {
      storeName: 'Jumbo Hipermercado',
      branchAddress: 'Av. Rivadavia 3900, Almagro, CABA',
      baseMultiplier: 1.06,
    },
    'Supermercados Día': {
      storeName: 'Supermercados Día',
      branchAddress: 'Av. Pueyrredón 420, Balvanera, CABA',
      baseMultiplier: 0.9,
    },
    'Mercado Central': {
      storeName: 'Mercado Central',
      branchAddress: 'Mercado San Cristóbal, Av. Entre Ríos 1199, CABA',
      baseMultiplier: 0.84,
    },
  },
  'GBA Norte': {
    'Coto Digital': {
      storeName: 'Coto Digital',
      branchAddress: 'Panamericana Km 36.5, Tortuguitas, GBA Norte',
      baseMultiplier: 0.99,
    },
    'Carrefour Market': {
      storeName: 'Carrefour Market',
      branchAddress: 'Av. Maipú 1850, Vicente López, GBA Norte',
      baseMultiplier: 1.01,
    },
    'Jumbo Hipermercado': {
      storeName: 'Jumbo Hipermercado',
      branchAddress: 'Paraná 3745, Martínez (Unicenter), GBA Norte',
      baseMultiplier: 1.08,
    },
    'Supermercados Día': {
      storeName: 'Supermercados Día',
      branchAddress: 'Av. Centenario 410, San Isidro, GBA Norte',
      baseMultiplier: 0.91,
    },
    'Mercado Central': {
      storeName: 'Mercado Central',
      branchAddress: 'Mercado de Tigre, Guareschi 120, GBA Norte',
      baseMultiplier: 0.86,
    },
  },
  'GBA Oeste / Sur': {
    'Coto Digital': {
      storeName: 'Coto Digital',
      branchAddress: 'Av. Hipólito Yrigoyen 10699, Temperley, GBA Sur',
      baseMultiplier: 0.95,
    },
    'Carrefour Market': {
      storeName: 'Carrefour Market',
      branchAddress: 'Av. Rivadavia 14050, Ramos Mejía, GBA Oeste',
      baseMultiplier: 0.97,
    },
    'Jumbo Hipermercado': {
      storeName: 'Jumbo Hipermercado',
      branchAddress: 'Av. Antártida Argentina 1161, Llavallol, GBA Sur',
      baseMultiplier: 1.03,
    },
    'Supermercados Día': {
      storeName: 'Supermercados Día',
      branchAddress: 'Av. Mitre 2150, Avellaneda, GBA Sur',
      baseMultiplier: 0.89,
    },
    'Mercado Central': {
      storeName: 'Mercado Central',
      branchAddress: 'Autopista Riccheri Km 10, Tapiales, La Matanza',
      baseMultiplier: 0.8,
    },
  },
  'La Plata / Córdoba / Rosario / Interior': {
    'Coto Digital': {
      storeName: 'Coto Digital',
      branchAddress: 'Av. 7 y Calle 46, La Plata / Envío Nacional',
      baseMultiplier: 0.98,
    },
    'Carrefour Market': {
      storeName: 'Carrefour Market',
      branchAddress: 'Bv. San Juan 580, Córdoba / Sucursal Regional',
      baseMultiplier: 1.01,
    },
    'Jumbo Hipermercado': {
      storeName: 'Jumbo Hipermercado',
      branchAddress: 'Portal Rosario, Nansen 323, Rosario',
      baseMultiplier: 1.06,
    },
    'Supermercados Día': {
      storeName: 'Supermercados Día',
      branchAddress: 'Sucursal Regional Centro - Envío Express',
      baseMultiplier: 0.92,
    },
    'Mercado Central': {
      storeName: 'Mercado Central',
      branchAddress: 'Mercado Concentrador Regional / Productores Locales',
      baseMultiplier: 0.83,
    },
  },
};

export function normalizeZone(location?: string | null): string {
  const raw = (location || '').trim();
  if (!raw) return ARGENTINA_ZONES[0];
  const exact = ARGENTINA_ZONES.find((z) => z.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  const lower = raw.toLowerCase();
  if (lower.includes('palermo')) return 'CABA - Palermo';
  if (lower.includes('abasto') || lower.includes('balvanera') || lower.includes('almagro')) {
    return 'CABA - Abasto / Balvanera';
  }
  if (lower.includes('belgrano') || lower.includes('caba') || lower.includes('buenos aires')) {
    return 'CABA - Belgrano';
  }
  if (lower.includes('norte') || lower.includes('vicente') || lower.includes('martinez') || lower.includes('tigre')) {
    return 'GBA Norte';
  }
  if (lower.includes('sur') || lower.includes('oeste') || lower.includes('quilmes') || lower.includes('moron') || lower.includes('lanus')) {
    return 'GBA Oeste / Sur';
  }
  return 'La Plata / Córdoba / Rosario / Interior';
}

export function normalizeTextKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildInventoryDocId(
  ingredientName: string,
  storeName: string,
  locationZone: string
): string {
  const ing = normalizeTextKey(ingredientName).slice(0, 40) || 'ingrediente';
  const store = normalizeTextKey(storeName).slice(0, 30) || 'tienda';
  const zone = normalizeTextKey(normalizeZone(locationZone)).slice(0, 35) || 'zona';
  return `inv-${zone}-${store}-${ing}`.slice(0, 120);
}

export function computeStockLevel(units: number): 'alto' | 'medio' | 'bajo' | 'agotado' {
  if (units <= 0) return 'agotado';
  if (units <= 4) return 'bajo';
  if (units <= 12) return 'medio';
  return 'alto';
}

export function getStoreBranchForZone(storeName: string, locationZone: string): ZoneStoreBranch {
  const zone = normalizeZone(locationZone);
  const zoneStores = ZONE_BRANCH_MAP[zone] || ZONE_BRANCH_MAP[ARGENTINA_ZONES[0]];
  const matchedKey = Object.keys(zoneStores).find(
    (k) => k.toLowerCase() === storeName.trim().toLowerCase()
  );
  if (matchedKey) return zoneStores[matchedKey];
  return {
    storeName: storeName || 'Mercado Central',
    branchAddress: `${zone} — Sucursal de cercanía`,
    baseMultiplier: 1.0,
  };
}

function deterministicHash(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function buildDefaultInventoryRecord(
  ingredient: Ingredient,
  locationZone: string
): StoreInventoryItem {
  const zone = normalizeZone(locationZone);
  const storeName = ingredient.storeName || 'Mercado Central';
  const branch = getStoreBranchForZone(storeName, zone);
  const ingredientKey = normalizeTextKey(ingredient.name);
  const id = buildInventoryDocId(ingredient.name, storeName, zone);

  const hash = deterministicHash(`${id}`);
  let stockUnits = ingredient.inStock ? 6 + (hash % 24) : 0;
  if (ingredient.stockLevel === 'bajo' && stockUnits > 4) stockUnits = 2 + (hash % 3);
  if (ingredient.stockLevel === 'medio' && stockUnits > 12) stockUnits = 6 + (hash % 6);
  if (ingredient.stockLevel === 'agotado') stockUnits = 0;

  const basePrice = Math.max(850, Math.round((ingredient.estimatedPrice || 1800) * branch.baseMultiplier));

  return {
    id,
    ingredientKey,
    ingredientName: ingredient.name,
    storeName: branch.storeName,
    locationZone: zone,
    branchAddress: branch.branchAddress,
    unitPriceArs: basePrice,
    stockUnits,
    stockLevel: computeStockLevel(stockUnits),
    updatedAt: new Date().toISOString(),
  };
}

export interface ResolvedIngredientStock {
  inventoryId: string;
  storeName: string;
  locationZone: string;
  branchAddress: string;
  unitPriceArs: number;
  stockUnits: number;
  stockLevel: 'alto' | 'medio' | 'bajo' | 'agotado';
  inStock: boolean;
  fromDatabase: boolean;
}

export function resolveIngredientStock(
  ingredient: Ingredient,
  locationZone: string | null | undefined,
  storeInventory: StoreInventoryItem[]
): ResolvedIngredientStock {
  const zone = normalizeZone(locationZone);
  const storeName = ingredient.storeName || 'Mercado Central';
  const ingKey = normalizeTextKey(ingredient.name);
  const expectedId = buildInventoryDocId(ingredient.name, storeName, zone);

  const exactMatch =
    storeInventory.find((item) => item.id === expectedId) ||
    storeInventory.find(
      (item) =>
        item.ingredientKey === ingKey &&
        normalizeZone(item.locationZone) === zone &&
        item.storeName.toLowerCase() === storeName.toLowerCase()
    ) ||
    storeInventory.find(
      (item) =>
        item.ingredientKey === ingKey && normalizeZone(item.locationZone) === zone
    );

  if (exactMatch) {
    return {
      inventoryId: exactMatch.id,
      storeName: exactMatch.storeName,
      locationZone: exactMatch.locationZone,
      branchAddress: exactMatch.branchAddress,
      unitPriceArs: exactMatch.unitPriceArs,
      stockUnits: exactMatch.stockUnits,
      stockLevel: computeStockLevel(exactMatch.stockUnits),
      inStock: exactMatch.stockUnits > 0,
      fromDatabase: true,
    };
  }

  const fallback = buildDefaultInventoryRecord(ingredient, zone);
  return {
    inventoryId: fallback.id,
    storeName: fallback.storeName,
    locationZone: fallback.locationZone,
    branchAddress: fallback.branchAddress,
    unitPriceArs: fallback.unitPriceArs,
    stockUnits: fallback.stockUnits,
    stockLevel: fallback.stockLevel,
    inStock: fallback.stockUnits > 0,
    fromDatabase: false,
  };
}

export function toLocalDateTimeInputValue(input?: string | number | Date | null): string {
  const date = input ? new Date(input) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${safeDate.getFullYear()}-${pad(safeDate.getMonth() + 1)}-${pad(safeDate.getDate())}T${pad(safeDate.getHours())}:${pad(safeDate.getMinutes())}`;
}

export function getFamousWeeklyRecipes(recipes: Recipe[], limit = 7): Recipe[] {
  return recipes
    .filter((r) => r.status === 'published')
    .sort((a, b) => b.likesCount - a.likesCount)
    .slice(0, limit);
}
