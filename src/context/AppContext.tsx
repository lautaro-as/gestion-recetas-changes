import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  UserProfile,
  UserRole,
  Recipe,
  RecipeComment,
  CartItem,
  ModerationReport,
  ForumTopic,
  ForumReply,
  AppNotification,
  RecipeCollection,
  SubProfile,
  DietaryTag,
  RecipeStatus,
  StoreInventoryItem
} from '../types';
import { downloadRecipePdf } from '../utils/recipePdfGenerator';
import { downloadRecipePackagePdf } from '../utils/weeklyPlannerPdfGenerator';
import {
  buildDefaultInventoryRecord,
  buildInventoryDocId,
  computeStockLevel,
  normalizeZone,
  resolveIngredientStock,
  getFamousWeeklyRecipes as computeFamousWeeklyRecipes,
  parseFlexibleTimestampMs,
  parseLocalDateTimeToIso
} from '../utils/storeInventoryUtils';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc as rawSetDoc,
  updateDoc as rawUpdateDoc,
  deleteDoc,
  onSnapshot
} from 'firebase/firestore';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence
} from 'firebase/auth';
import { db, auth, googleProvider, testConnection } from '../firebase/config';
import { handleFirestoreError, cleanForFirestore, OperationType } from '../firebase/firestoreErrors';

const ADMIN_EMAILS = new Set([
  'medilautaro06@gmail.com',
  'admin@gusto.app',
  'lautarex2017@gmail.com',
]);

const LEGACY_SEED_IDS = {
  users: ['user-mateo', 'user-lucia', 'user-camila', 'user-ignacio', 'user-juan', 'user-julia'],
  recipes: ['rec-1', 'rec-2', 'rec-3', 'rec-4', 'rec-5', 'rec-6', 'rec-7', 'rec-8', 'rec-9', 'rec-scheduled-1', 'rec-spam-example'],
  recipe_comments: ['comm-1', 'comm-2', 'comm-3'],
  forum_topics: ['top-1', 'top-2', 'top-3'],
  forum_replies: ['rep-1', 'rep-2'],
  moderation_reports: ['rep-mod-1', 'rep-mod-2', 'rep-mod-3'],
  recipe_collections: ['col-1', 'col-2'],
  notifications: ['notif-1', 'notif-2', 'notif-3'],
};

const LEGACY_USER_ID_SET = new Set(LEGACY_SEED_IDS.users);

const isObsoleteForumTopic = (t: any): boolean => {
  const title = (t?.title || '').trim().toLowerCase();
  return (
    LEGACY_SEED_IDS.forum_topics.includes(t?.id) ||
    title === '¿cómo detener el incendio de una casa al intentar hacer una chocotorta?'
  );
};

const DEFAULT_AVATAR = '/assets/aistudio/default_avatar_b96d7689.jpg';

const GUEST_USER: UserProfile = {
  id: 'guest',
  name: 'Invitado',
  firstName: 'Invitado',
  lastName: '',
  gender: 'Prefiero no decirlo',
  username: 'invitado',
  email: '',
  password: null as any,
  passwordHash: null,
  avatar: DEFAULT_AVATAR,
  role: 'usuario',
  bio: '',
  specialties: [],
  dietaryPreferences: [],
  subprofiles: [],
  activeSubProfileId: null,
  followersCount: 0,
  followingUserIds: [],
  pinnedRecipeId: null,
  pinnedProfileRecipeIds: [],
  wishlistRecipeIds: [],
  location: 'CABA - Belgrano',
  isBanned: false,
};

const hashPasswordSha256 = async (password: string): Promise<string> => {
  const data = new TextEncoder().encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

// Sanitized setDoc/updateDoc wrappers to prevent undefined field runtime errors in Firestore
const setDoc = (docRef: any, data: any, options?: any) => {
  const cleaned = cleanForFirestore(data);
  return options ? rawSetDoc(docRef, cleaned, options) : rawSetDoc(docRef, cleaned);
};

const updateDoc = (docRef: any, data: any) => {
  const cleaned = cleanForFirestore(data);
  return rawUpdateDoc(docRef, cleaned);
};

const isPhantomUserDoc = (raw: any, docId?: string): boolean => {
  if (!raw || typeof raw !== 'object') return true;
  const resolvedId =
    (typeof raw.id === 'string' && raw.id.trim()) ||
    (typeof docId === 'string' && docId.trim()) ||
    '';
  if (!resolvedId || resolvedId === 'guest') return true;
  const hasName =
    typeof raw.name === 'string' && raw.name.trim().length > 0 && raw.name.trim() !== 'Usuario';
  const hasFirstName =
    typeof raw.firstName === 'string' &&
    raw.firstName.trim().length > 0 &&
    raw.firstName.trim() !== 'Usuario';
  const hasUsername =
    typeof raw.username === 'string' &&
    raw.username.trim().length > 0 &&
    raw.username.trim() !== 'usuario';
  const hasEmail = typeof raw.email === 'string' && raw.email.trim().length > 0;
  return !(hasName || hasFirstName || hasUsername || hasEmail);
};

const deduplicateUsers = (list: UserProfile[]): UserProfile[] => {
  const seen = new Set<string>();
  const result: UserProfile[] = [];
  for (const u of list) {
    if (!u?.id || u.id === 'guest' || LEGACY_USER_ID_SET.has(u.id)) continue;
    if (seen.has(u.id)) continue;
    seen.add(u.id);
    result.push(u);
  }
  return result;
};

export const normalizeUser = (u: any): UserProfile => {
  const rawPinnedList: string[] = Array.isArray(u?.pinnedProfileRecipeIds)
    ? u.pinnedProfileRecipeIds.filter((id: any) => typeof id === 'string' && id.length > 0)
    : [];
  const legacyPinned = typeof u?.pinnedRecipeId === 'string' && u.pinnedRecipeId ? u.pinnedRecipeId : null;
  const pinnedProfileRecipeIds =
    legacyPinned && !rawPinnedList.includes(legacyPinned)
      ? [legacyPinned, ...rawPinnedList]
      : rawPinnedList;

  const resolvedId = typeof u?.id === 'string' ? u.id.trim() : '';

  return {
    id: resolvedId,
    name: u?.name || 'Usuario',
    firstName: u?.firstName || u?.name?.split(' ')[0] || 'Usuario',
    lastName: u?.lastName || u?.name?.split(' ').slice(1).join(' ') || '',
    gender: u?.gender || 'Prefiero no decirlo',
    username: u?.username || (u?.name || 'usuario').toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, ''),
    email: u?.email || '',
    password: u?.password ?? null,
    passwordHash: u?.passwordHash ?? null,
    avatar: u?.avatar || DEFAULT_AVATAR,
    role: u?.role || 'usuario',
    bio: u?.bio || '',
    specialties: Array.isArray(u?.specialties) ? u.specialties : ['Cocina Casera'],
    dietaryPreferences: Array.isArray(u?.dietaryPreferences) ? u.dietaryPreferences : [],
    subprofiles: Array.isArray(u?.subprofiles) ? u.subprofiles : [],
    activeSubProfileId: u?.activeSubProfileId ?? null,
    followersCount: typeof u?.followersCount === 'number' ? Math.max(0, u.followersCount) : 0,
    followingUserIds: Array.isArray(u?.followingUserIds)
      ? Array.from(new Set(u.followingUserIds.filter((id: any) => typeof id === 'string' && id.length > 0)))
      : [],
    pinnedRecipeId: pinnedProfileRecipeIds[0] ?? null,
    pinnedProfileRecipeIds,
    wishlistRecipeIds: Array.isArray(u?.wishlistRecipeIds) ? u.wishlistRecipeIds : [],
    location: normalizeZone(u?.location),
    isBanned: Boolean(u?.isBanned)
  };
};

export const normalizeRecipe = (r: any): Recipe => {
  const likedUserIds: string[] = Array.isArray(r?.likedUserIds) ? r.likedUserIds : [];
  const dislikedUserIds: string[] = Array.isArray(r?.dislikedUserIds) ? r.dislikedUserIds : [];
  const baseLikes = typeof r?.baseLikes === 'number'
    ? r.baseLikes
    : Math.max(0, (typeof r?.likesCount === 'number' ? r.likesCount : 0) - likedUserIds.length);
  const baseDislikes = typeof r?.baseDislikes === 'number'
    ? r.baseDislikes
    : Math.max(0, (typeof r?.dislikesCount === 'number' ? r.dislikesCount : 0) - dislikedUserIds.length);

  const scheduledMs = r?.scheduledPublishDate ? parseFlexibleTimestampMs(r.scheduledPublishDate) : null;
  const normalizedScheduledDate =
    scheduledMs !== null ? new Date(scheduledMs).toISOString() : undefined;

  return {
    ...r,
    id: r?.id || `recipe-${Date.now()}`,
    title: r?.title || 'Receta sin título',
    description: r?.description || '',
    category: r?.category || 'platos_fuertes',
    difficulty: r?.difficulty || 'media',
    status: r?.status || 'published',
    scheduledPublishDate: normalizedScheduledDate,
    prepTimeMin: typeof r?.prepTimeMin === 'number' ? r.prepTimeMin : 15,
    cookTimeMin: typeof r?.cookTimeMin === 'number' ? r.cookTimeMin : 20,
    servings: typeof r?.servings === 'number' ? r.servings : 4,
    nutrition: {
      calories: typeof r?.nutrition?.calories === 'number' ? r.nutrition.calories : 350,
      proteinG: typeof r?.nutrition?.proteinG === 'number' ? r.nutrition.proteinG : 15,
      carbsG: typeof r?.nutrition?.carbsG === 'number' ? r.nutrition.carbsG : 40,
      fatG: typeof r?.nutrition?.fatG === 'number' ? r.nutrition.fatG : 12,
      fiberG: typeof r?.nutrition?.fiberG === 'number' ? r.nutrition.fiberG : 5,
    },
    authorName: r?.authorName || 'Chef Gusto',
    authorAvatar: r?.authorAvatar || DEFAULT_AVATAR,
    coverImage: r?.coverImage || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80',
    likedUserIds,
    dislikedUserIds,
    baseLikes,
    baseDislikes,
    likesCount: baseLikes + likedUserIds.length,
    dislikesCount: baseDislikes + dislikedUserIds.length,
    isPinned: Boolean(r?.isPinned),
    tags: Array.isArray(r?.tags) ? r.tags : [],
    coAuthors: Array.isArray(r?.coAuthors) ? r.coAuthors : [],
    ingredients: Array.isArray(r?.ingredients) ? r.ingredients : [],
    steps: Array.isArray(r?.steps) ? r.steps : [],
    commentsCount: typeof r?.commentsCount === 'number' ? r.commentsCount : 0,
  };
};

export const normalizeComment = (c: any): RecipeComment => {
  const likedUserIds: string[] = Array.isArray(c?.likedUserIds) ? c.likedUserIds : [];
  const dislikedUserIds: string[] = Array.isArray(c?.dislikedUserIds) ? c.dislikedUserIds : [];
  const baseLikes = typeof c?.baseLikes === 'number'
    ? c.baseLikes
    : Math.max(0, (typeof c?.likes === 'number' ? c.likes : 0) - likedUserIds.length);
  const baseDislikes = typeof c?.baseDislikes === 'number' ? c.baseDislikes : 0;

  return {
    ...c,
    likedUserIds,
    dislikedUserIds,
    baseLikes,
    baseDislikes,
    likes: baseLikes + likedUserIds.length,
  };
};

export const normalizeForumTopic = (t: any): ForumTopic => {
  const likedUserIds: string[] = Array.isArray(t?.likedUserIds) ? t.likedUserIds : [];
  const dislikedUserIds: string[] = Array.isArray(t?.dislikedUserIds) ? t.dislikedUserIds : [];
  const baseLikes = typeof t?.baseLikes === 'number'
    ? t.baseLikes
    : Math.max(0, (typeof t?.likesCount === 'number' ? t.likesCount : 0) - likedUserIds.length);
  const baseDislikes = typeof t?.baseDislikes === 'number' ? t.baseDislikes : 0;

  return {
    ...t,
    tags: Array.isArray(t?.tags) ? t.tags : [],
    likedUserIds,
    dislikedUserIds,
    baseLikes,
    baseDislikes,
    likesCount: baseLikes + likedUserIds.length,
    dislikesCount: baseDislikes + dislikedUserIds.length,
    repliesCount: typeof t?.repliesCount === 'number' ? t.repliesCount : 0,
    viewsCount: typeof t?.viewsCount === 'number' ? t.viewsCount : 1,
  };
};

export const normalizeForumReply = (r: any): ForumReply => {
  const likedUserIds: string[] = Array.isArray(r?.likedUserIds) ? r.likedUserIds : [];
  const dislikedUserIds: string[] = Array.isArray(r?.dislikedUserIds) ? r.dislikedUserIds : [];
  const baseLikes = typeof r?.baseLikes === 'number'
    ? r.baseLikes
    : Math.max(0, (typeof r?.likesCount === 'number' ? r.likesCount : 0) - likedUserIds.length);
  const baseDislikes = typeof r?.baseDislikes === 'number' ? r.baseDislikes : 0;

  return {
    ...r,
    likedUserIds,
    dislikedUserIds,
    baseLikes,
    baseDislikes,
    likesCount: baseLikes + likedUserIds.length,
  };
};

export const normalizeStoreInventoryItem = (item: any): StoreInventoryItem => {
  const units = typeof item?.stockUnits === 'number' ? Math.max(0, item.stockUnits) : 0;
  return {
    id: item?.id || '',
    ingredientKey: item?.ingredientKey || '',
    ingredientName: item?.ingredientName || 'Ingrediente',
    storeName: item?.storeName || 'Mercado Central',
    locationZone: normalizeZone(item?.locationZone),
    branchAddress: item?.branchAddress || 'Sucursal de cercanía',
    unitPriceArs: typeof item?.unitPriceArs === 'number' ? item.unitPriceArs : 1500,
    stockUnits: units,
    stockLevel: computeStockLevel(units),
    updatedAt: item?.updatedAt || new Date().toISOString(),
  };
};

interface AppContextType {
  // Authentication & Users
  isAuthenticated: boolean;
  setIsAuthenticated: (val: boolean) => void;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  openAccountIds: string[];
  openAccounts: UserProfile[];
  switchAccount: (userId: string) => boolean;
  closeAccountSession: (userId?: string) => void;
  closeAllSessions: () => void;
  loginUserWithPassword: (email: string, password: string, remember30Days?: boolean) => Promise<{ success: boolean; message: string }>;
  loginWithGoogle: () => Promise<{ success: boolean; message?: string }>;
  registerNewUser: (params: {
    firstName: string;
    lastName: string;
    email: string;
    gender: string;
    password: string;
  }) => Promise<{ success: boolean; message: string }>;
  updateUserRole: (userId: string, newRole: UserRole) => void;
  logoutUser: () => void;
  updateUserProfile: (data: Partial<UserProfile>) => void;
  updateUserLocation: (location: string) => void;
  addSubProfile: (name: string, relation: string, dietaryRestrictions: DietaryTag[]) => void;
  deleteSubProfile: (subProfileId: string) => void;
  switchActiveSubProfile: (subProfileId: string | null) => void;
  requestPasswordReset: (email: string) => Promise<{ success: boolean; message: string }>;
  followUserToggle: (targetUserId: string) => void;
  cleanupPhantomUsers: () => Promise<{ deletedCount: number; foundCount: number; permissionDenied: boolean }>;
  authPromptTrigger: number;
  promptAuthRequired: (message?: string) => void;

  // Recipes
  recipes: Recipe[];
  createRecipe: (recipeData: Omit<Recipe, 'id' | 'createdAt' | 'updatedAt' | 'likesCount' | 'dislikesCount' | 'likedUserIds' | 'dislikedUserIds' | 'commentsCount'>) => string;
  updateRecipe: (id: string, recipeData: Partial<Recipe>) => boolean;
  deleteRecipe: (id: string) => boolean;
  togglePinRecipe: (recipeId: string) => void;
  toggleProfilePinRecipe: (recipeId: string) => void;
  toggleLikeRecipe: (recipeId: string) => void;
  toggleDislikeRecipe: (recipeId: string) => void;
  publishScheduledNow: (recipeId: string) => void;
  changeRecipeStatus: (recipeId: string, newStatus: RecipeStatus, scheduledDate?: string) => void;

  // Comments
  comments: RecipeComment[];
  addComment: (recipeId: string, content: string, parentCommentId?: string) => void;
  editComment: (commentId: string, newContent: string) => void;
  deleteComment: (commentId: string) => void;
  toggleCommentVote: (commentId: string, type: 'like' | 'dislike') => void;

  // Recipe Comparison
  comparingRecipeIds: string[];
  toggleCompareRecipe: (recipeId: string) => void;
  clearCompareRecipes: () => void;

  // Shopping Cart & Store Inventory (RF-25 / RF-22)
  cart: CartItem[];
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  openCart: () => void;
  storeInventory: StoreInventoryItem[];
  verifyRecipeIngredientsStock: (recipe: Recipe, locationZone?: string) => Promise<StoreInventoryItem[]>;
  completeCartCheckout: (itemsToBuy: CartItem[], locationZone: string) => Promise<boolean>;
  addRecipeIngredientsToCart: (recipe: Recipe, selectedIngredientIds?: string[], options?: { openDrawer?: boolean }) => void;
  togglePantryItem: (cartItemId: string) => void;
  removeFromCart: (cartItemId: string) => void;
  clearCart: () => void;
  selectedStoreFilter: string;
  setSelectedStoreFilter: (store: string) => void;

  // Wishlist & Collections
  toggleWishlist: (recipeId: string) => void;
  collections: RecipeCollection[];
  createCollection: (name: string, description: string, recipeIds: string[], isPrivate?: boolean) => void;
  toggleRecipeInCollection: (collectionId: string, recipeId: string) => void;

  // Moderation & Reports
  reports: ModerationReport[];
  submitReport: (targetType: 'recipe' | 'profile', targetId: string, titleOrName: string, reason: ModerationReport['reason'], details: string) => void;
  resolveReport: (reportId: string, resolution: 'removed' | 'dismissed') => void;

  // Forum (Community Discussions)
  forumTopics: ForumTopic[];
  forumReplies: ForumReply[];
  createForumTopic: (category: ForumTopic['category'], title: string, content: string, tags: string[]) => string;
  deleteForumTopic: (topicId: string) => boolean;
  createForumReply: (topicId: string, content: string) => void;
  toggleForumTopicVote: (topicId: string, type: 'like' | 'dislike') => void;
  toggleForumReplyLike: (replyId: string) => void;
  toggleForumReplyVote: (replyId: string, type: 'like' | 'dislike') => void;
  editForumReply: (replyId: string, content: string) => void;
  deleteForumReply: (replyId: string) => void;
  markBestAnswer: (replyId: string) => void;

  // Notifications
  notifications: AppNotification[];
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;

  // Print & Export
  printableRecipe: Recipe | null;
  setPrintableRecipe: (recipe: Recipe | null) => void;
  recipeToConfirmDownload: Recipe | null;
  setRecipeToConfirmDownload: (recipe: Recipe | null) => void;
  executeDownloadRecipePdf: (recipeOverride?: Recipe) => void;
  exportRecipePdf: (recipe: Recipe) => void;
  exportRecipeJson: (recipe: Recipe) => void;
  exportRecipeText: (recipe: Recipe) => void;
  exportCollectionPackage: (collection: RecipeCollection) => void;
  getFamousWeeklyRecipes: () => Recipe[];
  exportWeeklyPlannerPdf: () => boolean;
  exportRecipePackagePdf: (collection?: RecipeCollection) => boolean;

  // Toast System
  toast: string | null;
  toastVariant: 'success' | 'warning' | 'error';
  showToast: (msg: string, variant?: 'success' | 'warning' | 'error') => void;

  // Backend status
  isFirebaseReady: boolean;
}

const AppContext = createContext<AppContextType | null>(null);

const STORAGE_KEYS = {
  CURRENT_USER_ID: 'gusto_current_user_id_v1',
  OPEN_ACCOUNT_IDS: 'gusto_open_account_ids_v1',
  REMEMBER_EXPIRES: 'gusto_remember_expires_v1',
  IS_LOGGED_OUT: 'gusto_is_logged_out_v1',
  CART: 'gusto_cart_v1',
  LEGACY_CLEANED: 'gusto_legacy_seed_cleaned_v1',
  USERS_CACHE: 'gusto_users_cache_v3',
  COMMENTS_CACHE: 'gusto_recipe_comments_cache_v3',
  RECIPES_CACHE: 'gusto_recipes_cache_v3',
  FORUM_TOPICS_CACHE: 'gusto_forum_topics_cache_v3',
  FORUM_REPLIES_CACHE: 'gusto_forum_replies_cache_v3',
  REPORTS_CACHE: 'gusto_moderation_reports_cache_v3',
  NOTIFICATIONS_CACHE: 'gusto_notifications_cache_v3',
  COLLECTIONS_CACHE: 'gusto_collections_cache_v3',
  STORE_INVENTORY_CACHE: 'gusto_store_inventory_cache_v3',
};

const getCartStorageKey = (uid: string) => (uid ? `gusto_cart_v2_${uid}` : STORAGE_KEYS.CART);

const readCartForUser = (uid: string): CartItem[] => {
  try {
    const scopedRaw = localStorage.getItem(getCartStorageKey(uid));
    if (scopedRaw !== null) {
      const parsed = JSON.parse(scopedRaw);
      if (Array.isArray(parsed)) return parsed;
    }
    if (uid) {
      const legacyRaw = localStorage.getItem(STORAGE_KEYS.CART);
      if (legacyRaw) {
        const parsedLegacy = JSON.parse(legacyRaw);
        if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
          localStorage.setItem(getCartStorageKey(uid), JSON.stringify(parsedLegacy));
          localStorage.removeItem(STORAGE_KEYS.CART);
          return parsedLegacy;
        }
      }
    }
  } catch {}
  return [];
};

const readArrayCache = <T,>(key: string, mapper: (raw: any) => T): T[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(raw)) return raw.map(mapper);
  } catch {}
  return [];
};

const writeCache = (key: string, data: any) => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {}
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isFirebaseReady, setIsFirebaseReady] = useState(false);
  const [authPromptTrigger, setAuthPromptTrigger] = useState<number>(0);
  const publishingScheduledRef = useRef<Set<string>>(new Set());
  const registeringEmailsRef = useRef<Set<string>>(new Set());
  const followCooldownRef = useRef<Record<string, number>>({});
  const usersSyncedRef = useRef(false);
  const recipesSyncedRef = useRef(false);
  const reportsSyncedRef = useRef(false);

  const showToast = (msg: string, variant: 'success' | 'warning' | 'error' = 'success') => {
    setToastVariant(variant);
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, variant === 'warning' || variant === 'error' ? 5000 : 4000);
  };

  const promptAuthRequired = (message?: string) => {
    setAuthPromptTrigger(Date.now());
    if (message) {
      showToast(message);
    }
  };

  // Clear obsolete v1/v2 seed caches once
  useEffect(() => {
    [
      'gusto_custom_users_cache',
      'gusto_recipe_comments_cache_v2',
      'gusto_recipes_cache_v2',
      'gusto_forum_topics_cache_v2',
      'gusto_forum_replies_cache_v2',
      'gusto_moderation_reports_cache_v2',
      'gusto_notifications_cache_v2',
    ].forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });
  }, []);

  // Authentication State (never defaults to any fake/seed user)
  const [currentUserId, setCurrentUserId] = useState<string>(() => {
    const explicitlyLoggedOut = localStorage.getItem(STORAGE_KEYS.IS_LOGGED_OUT) === 'true';
    if (explicitlyLoggedOut) return '';

    const rememberExpires = localStorage.getItem(STORAGE_KEYS.REMEMBER_EXPIRES);
    if (rememberExpires) {
      const expiresAt = parseInt(rememberExpires, 10);
      if (Date.now() > expiresAt) {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
        localStorage.removeItem(STORAGE_KEYS.REMEMBER_EXPIRES);
        return '';
      }
    }

    const saved =
      localStorage.getItem(STORAGE_KEYS.CURRENT_USER_ID) ||
      sessionStorage.getItem(STORAGE_KEYS.CURRENT_USER_ID) ||
      '';
    if (!saved || LEGACY_USER_ID_SET.has(saved)) {
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
      sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
      return '';
    }
    return saved;
  });

  const [openAccountIds, setOpenAccountIds] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.OPEN_ACCOUNT_IDS) || '[]');
      const cleaned = Array.isArray(raw)
        ? raw.filter((id): id is string => typeof id === 'string' && id.length > 0 && !LEGACY_USER_ID_SET.has(id))
        : [];
      if (currentUserId && !cleaned.includes(currentUserId)) {
        return [currentUserId, ...cleaned];
      }
      return cleaned;
    } catch {
      return currentUserId ? [currentUserId] : [];
    }
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(currentUserId));

  const currentUserIdRef = useRef<string>(currentUserId);
  const openAccountIdsRef = useRef<string[]>(openAccountIds);
  const lastHandledAuthUidRef = useRef<string | null>(null);
  currentUserIdRef.current = currentUserId;
  openAccountIdsRef.current = openAccountIds;

  const [users, setUsers] = useState<UserProfile[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS_CACHE) || '[]');
      if (!Array.isArray(raw)) return [];
      return deduplicateUsers(
        raw.filter((u) => !isPhantomUserDoc(u, u?.id)).map(normalizeUser)
      );
    } catch {
      return [];
    }
  });
  const [recipes, setRecipes] = useState<Recipe[]>(() =>
    readArrayCache(STORAGE_KEYS.RECIPES_CACHE, normalizeRecipe)
  );
  const [comments, setComments] = useState<RecipeComment[]>(() =>
    readArrayCache(STORAGE_KEYS.COMMENTS_CACHE, normalizeComment)
  );
  const [forumTopics, setForumTopics] = useState<ForumTopic[]>(() =>
    readArrayCache(STORAGE_KEYS.FORUM_TOPICS_CACHE, normalizeForumTopic).filter((t) => !isObsoleteForumTopic(t))
  );
  const [forumReplies, setForumReplies] = useState<ForumReply[]>(() =>
    readArrayCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, normalizeForumReply)
  );
  const [reports, setReports] = useState<ModerationReport[]>(() =>
    readArrayCache(STORAGE_KEYS.REPORTS_CACHE, (r) => r as ModerationReport)
  );
  const [collections, setCollections] = useState<RecipeCollection[]>(() =>
    readArrayCache(STORAGE_KEYS.COLLECTIONS_CACHE, (c) => c as RecipeCollection)
  );
  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    readArrayCache(STORAGE_KEYS.NOTIFICATIONS_CACHE, (n) => n as AppNotification)
  );
  const [storeInventory, setStoreInventory] = useState<StoreInventoryItem[]>(() =>
    readArrayCache(STORAGE_KEYS.STORE_INVENTORY_CACHE, normalizeStoreInventoryItem)
  );

  const recipesRef = useRef<Recipe[]>(recipes);
  const usersRef = useRef<UserProfile[]>(users);
  recipesRef.current = recipes;
  usersRef.current = users;

  const [cart, setCart] = useState<CartItem[]>(() => readCartForUser(currentUserId));
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const openCart = () => setIsCartOpen(true);
  const prevCartUserIdRef = useRef<string>(currentUserId);

  const [comparingRecipeIds, setComparingRecipeIds] = useState<string[]>([]);
  const [selectedStoreFilter, setSelectedStoreFilter] = useState<string>('Todas');
  const [printableRecipe, setPrintableRecipe] = useState<Recipe | null>(null);
  const [recipeToConfirmDownload, setRecipeToConfirmDownload] = useState<Recipe | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastVariant, setToastVariant] = useState<'success' | 'warning' | 'error'>('success');

  useEffect(() => {
    if (prevCartUserIdRef.current !== currentUserId) {
      prevCartUserIdRef.current = currentUserId;
      setCart(readCartForUser(currentUserId));
      return;
    }
    try {
      localStorage.setItem(getCartStorageKey(currentUserId), JSON.stringify(cart));
    } catch {}
  }, [cart, currentUserId]);

  useEffect(() => {
    writeCache(STORAGE_KEYS.OPEN_ACCOUNT_IDS, openAccountIds);
  }, [openAccountIds]);

  useEffect(() => {
    if (currentUserId && !LEGACY_USER_ID_SET.has(currentUserId)) {
      if (localStorage.getItem(STORAGE_KEYS.REMEMBER_EXPIRES)) {
        localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, currentUserId);
      } else {
        sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, currentUserId);
      }
      setOpenAccountIds((prev) => (prev.includes(currentUserId) ? prev : [...prev, currentUserId]));
    }
  }, [currentUserId]);

  // -------------------------------------------------------------
  // FIRESTORE INITIALIZATION & REAL-TIME LISTENERS (CLEAN STATE)
  // -------------------------------------------------------------
  useEffect(() => {
    testConnection();

    // One-time cleanup of any legacy preloaded seed documents in Firestore
    if (localStorage.getItem(STORAGE_KEYS.LEGACY_CLEANED) !== 'true') {
      (async () => {
        try {
          for (const [colName, ids] of Object.entries(LEGACY_SEED_IDS)) {
            for (const docId of ids) {
              try {
                await deleteDoc(doc(db, colName, docId));
              } catch {
                // Ignore permission errors (e.g., non-admin deleting legacy user docs)
              }
            }
          }
          localStorage.setItem(STORAGE_KEYS.LEGACY_CLEANED, 'true');
        } catch {}
      })();
    }

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        lastHandledAuthUidRef.current = null;
        return;
      }

      const prevHandledUid = lastHandledAuthUidRef.current;
      lastHandledAuthUidRef.current = fbUser.uid;
      const explicitlyLoggedOut = localStorage.getItem(STORAGE_KEYS.IS_LOGGED_OUT) === 'true';

      try {
        if (fbUser.email && ADMIN_EMAILS.has(fbUser.email.toLowerCase())) {
          runPhantomUsersCleanup().catch(() => {});
        }
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const existing = normalizeUser({ ...snap.data(), id: snap.id });
          if (existing.isBanned) {
            await signOut(auth).catch(() => {});
            setOpenAccountIds((prev) => prev.filter((id) => id !== fbUser.uid));
            if (currentUserIdRef.current === fbUser.uid) {
              setIsAuthenticated(false);
              setCurrentUserId('');
              localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
              sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
            }
            showToast('Tu cuenta ha sido suspendida por moderación.', 'error');
            return;
          }

          if (explicitlyLoggedOut && !currentUserIdRef.current) {
            return;
          }

          setOpenAccountIds((prev) => (prev.includes(fbUser.uid) ? prev : [...prev, fbUser.uid]));

          // Preserve another locally switched account unless this is a fresh auth login or no account was active
          const hasLocalActiveAccount = Boolean(currentUserIdRef.current);
          const isNewAuthTransition = prevHandledUid !== null && prevHandledUid !== fbUser.uid;
          if (!hasLocalActiveAccount || isNewAuthTransition) {
            setCurrentUserId(fbUser.uid);
            setIsAuthenticated(true);
            localStorage.removeItem(STORAGE_KEYS.IS_LOGGED_OUT);
          }
        } else {
          if (explicitlyLoggedOut && !currentUserIdRef.current) {
            return;
          }
          const emailLower = (fbUser.email || '').toLowerCase();
          const isAdminEmail = ADMIN_EMAILS.has(emailLower);
          const newProfile: UserProfile = {
            id: fbUser.uid,
            name: fbUser.displayName ?? fbUser.email?.split('@')[0] ?? 'Cocinero Gusto',
            firstName: fbUser.displayName?.split(' ')[0] ?? 'Cocinero',
            lastName: fbUser.displayName?.split(' ').slice(1).join(' ') ?? '',
            gender: 'Prefiero no decirlo',
            username: (fbUser.email?.split('@')[0] ?? 'usuario').replace(/[^a-zA-Z0-9_]/g, ''),
            email: emailLower,
            password: null as any,
            passwordHash: null,
            avatar: fbUser.photoURL ?? DEFAULT_AVATAR,
            role: isAdminEmail ? 'admin' : 'usuario',
            bio: 'Miembro de la comunidad gastronómica Gusto.',
            specialties: ['Cocina Casera'],
            dietaryPreferences: [],
            subprofiles: [],
            activeSubProfileId: null,
            followersCount: 0,
            followingUserIds: [],
            pinnedRecipeId: null,
            pinnedProfileRecipeIds: [],
            wishlistRecipeIds: [],
            location: 'CABA - Belgrano',
            isBanned: false,
          };
          await setDoc(userRef, newProfile);
          setOpenAccountIds((prev) => (prev.includes(fbUser.uid) ? prev : [...prev, fbUser.uid]));
          const hasLocalActiveAccount = Boolean(currentUserIdRef.current);
          const isNewAuthTransition = prevHandledUid !== null && prevHandledUid !== fbUser.uid;
          if (!hasLocalActiveAccount || isNewAuthTransition) {
            setCurrentUserId(fbUser.uid);
            setIsAuthenticated(true);
            localStorage.removeItem(STORAGE_KEYS.IS_LOGGED_OUT);
          }
        }
      } catch (err) {
        console.warn('Error syncing authenticated user doc:', err);
      }
    });

    const unsubRecipes = onSnapshot(
      collection(db, 'recipes'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => normalizeRecipe({ ...d.data(), id: d.id }))
          .filter((r) => !LEGACY_SEED_IDS.recipes.includes(r.id));
        recipesSyncedRef.current = true;
        setRecipes(list);
        writeCache(STORAGE_KEYS.RECIPES_CACHE, list);
        setIsFirebaseReady(true);
      },
      (error) => {
        console.warn('Firestore recipes listener notice:', error);
        setIsFirebaseReady(true);
      }
    );

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const canCleanupPhantom = Boolean(
          auth.currentUser?.email && ADMIN_EMAILS.has(auth.currentUser.email.toLowerCase())
        );
        const validUsers: UserProfile[] = [];
        snapshot.docs.forEach((d) => {
          const raw = d.data();
          if (LEGACY_USER_ID_SET.has(d.id)) return;
          if (isPhantomUserDoc(raw, d.id)) {
            if (canCleanupPhantom) {
              deleteDoc(doc(db, 'users', d.id)).catch(() => {});
            }
            return;
          }
          validUsers.push(normalizeUser({ ...raw, id: d.id }));
        });
        const list = deduplicateUsers(validUsers);
        usersSyncedRef.current = true;
        setUsers(list);
        writeCache(STORAGE_KEYS.USERS_CACHE, list);
      },
      (error) => {
        console.warn('Firestore users listener notice:', error);
      }
    );

    const unsubComments = onSnapshot(
      collection(db, 'recipe_comments'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => normalizeComment({ ...d.data(), id: d.id }))
          .filter((c) => !LEGACY_SEED_IDS.recipe_comments.includes(c.id));
        setComments(list);
        writeCache(STORAGE_KEYS.COMMENTS_CACHE, list);
      },
      (error) => {
        console.warn('Firestore comments listener notice:', error);
      }
    );

    const unsubTopics = onSnapshot(
      collection(db, 'forum_topics'),
      (snapshot) => {
        const obsoleteDocs = snapshot.docs.filter((d) => isObsoleteForumTopic({ ...d.data(), id: d.id }));
        obsoleteDocs.forEach((d) => {
          deleteDoc(doc(db, 'forum_topics', d.id)).catch(() => {});
          getDocs(query(collection(db, 'forum_replies'), where('topicId', '==', d.id)))
            .then((repSnap) => {
              repSnap.docs.forEach((rd) => {
                deleteDoc(doc(db, 'forum_replies', rd.id)).catch(() => {});
              });
            })
            .catch(() => {});
        });

        const list = snapshot.docs
          .map((d) => normalizeForumTopic({ ...d.data(), id: d.id }))
          .filter((t) => !isObsoleteForumTopic(t));
        setForumTopics(list);
        writeCache(STORAGE_KEYS.FORUM_TOPICS_CACHE, list);
      },
      (error) => {
        console.warn('Firestore forum topics listener notice:', error);
      }
    );

    const unsubReplies = onSnapshot(
      collection(db, 'forum_replies'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => normalizeForumReply({ ...d.data(), id: d.id }))
          .filter((r) => !LEGACY_SEED_IDS.forum_replies.includes(r.id));
        setForumReplies(list);
        writeCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, list);
      },
      (error) => {
        console.warn('Firestore forum replies listener notice:', error);
      }
    );

    const unsubReports = onSnapshot(
      collection(db, 'moderation_reports'),
      (snapshot) => {
        reportsSyncedRef.current = true;
        const list = snapshot.docs
          .map((d) => ({ ...(d.data() as ModerationReport), id: d.id }))
          .filter((r) => !LEGACY_SEED_IDS.moderation_reports.includes(r.id))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setReports(list);
        writeCache(STORAGE_KEYS.REPORTS_CACHE, list);
      },
      (error) => {
        console.info('Firestore moderation reports notice:', error.message);
      }
    );

    const unsubCollections = onSnapshot(
      collection(db, 'recipe_collections'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ ...(d.data() as RecipeCollection), id: d.id }))
          .filter((c) => !LEGACY_SEED_IDS.recipe_collections.includes(c.id));
        setCollections(list);
        writeCache(STORAGE_KEYS.COLLECTIONS_CACHE, list);
      },
      (error) => {
        console.warn('Firestore collections listener notice:', error);
      }
    );

    const unsubNotifications = onSnapshot(
      collection(db, 'notifications'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ ...(d.data() as AppNotification), id: d.id }))
          .filter((n) => !LEGACY_SEED_IDS.notifications.includes(n.id))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setNotifications(list);
        writeCache(STORAGE_KEYS.NOTIFICATIONS_CACHE, list);
      },
      (error) => {
        console.info('Firestore notifications notice:', error.message);
      }
    );

    const unsubInventory = onSnapshot(
      collection(db, 'store_inventory'),
      (snapshot) => {
        const list = snapshot.docs.map((d) => normalizeStoreInventoryItem({ ...d.data(), id: d.id }));
        setStoreInventory(list);
        writeCache(STORAGE_KEYS.STORE_INVENTORY_CACHE, list);
      },
      (error) => {
        console.info('Firestore store inventory notice:', error.message);
      }
    );

    return () => {
      unsubAuth();
      unsubRecipes();
      unsubUsers();
      unsubComments();
      unsubTopics();
      unsubReplies();
      unsubReports();
      unsubCollections();
      unsubNotifications();
      unsubInventory();
    };
  }, []);

  // Validate active and open sessions against synced users (ban check / deleted profile)
  useEffect(() => {
    if (!usersSyncedRef.current) return;
    const validUserIds = new Set(users.filter((u) => !u.isBanned).map((u) => u.id));
    setOpenAccountIds((prev) => {
      const filtered = prev.filter((id) => validUserIds.has(id) || auth.currentUser?.uid === id);
      return filtered.length === prev.length ? prev : filtered;
    });

    if (!isAuthenticated || !currentUserId) return;
    const match = users.find((u) => u.id === currentUserId);
    if (match?.isBanned) {
      if (auth.currentUser?.uid === currentUserId) {
        signOut(auth).catch(() => {});
      }
      const nextOpen = openAccountIds.filter((id) => id !== currentUserId && validUserIds.has(id));
      setOpenAccountIds(nextOpen);
      if (nextOpen.length > 0) {
        setCurrentUserId(nextOpen[0]);
      } else {
        setIsAuthenticated(false);
        setCurrentUserId('');
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
        localStorage.removeItem(STORAGE_KEYS.REMEMBER_EXPIRES);
        sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
      }
      showToast('Tu cuenta ha sido suspendida por moderación.', 'error');
    } else if (!match && auth.currentUser?.uid !== currentUserId) {
      const nextOpen = openAccountIds.filter((id) => id !== currentUserId && validUserIds.has(id));
      setOpenAccountIds(nextOpen);
      if (nextOpen.length > 0) {
        setCurrentUserId(nextOpen[0]);
      } else {
        setIsAuthenticated(false);
        setCurrentUserId('');
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
        sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
      }
    }
  }, [users, isAuthenticated, currentUserId]);

  // Automatically remove moderation reports assigned to recipes that no longer exist
  useEffect(() => {
    if (!recipesSyncedRef.current || !reportsSyncedRef.current) return;
    const activeRecipeIds = new Set(recipes.map((r) => r.id));
    const orphanedRecipeReports = reports.filter(
      (rep) => rep.targetType === 'recipe' && !activeRecipeIds.has(rep.targetId)
    );
    if (orphanedRecipeReports.length === 0) return;

    const orphanedIds = new Set(orphanedRecipeReports.map((r) => r.id));
    setReports((prev) => {
      const next = prev.filter((r) => !orphanedIds.has(r.id));
      writeCache(STORAGE_KEYS.REPORTS_CACHE, next);
      return next;
    });
    orphanedRecipeReports.forEach((orphan) => {
      deleteDoc(doc(db, 'moderation_reports', orphan.id)).catch(() => {});
    });
  }, [recipes, reports]);

  const dispatchNotification = (data: Omit<AppNotification, 'id' | 'createdAt' | 'read'>) => {
    if (!data.userId) return;
    const notif: AppNotification = {
      ...data,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      read: false,
    };
    setNotifications((prev) => {
      const next = [notif, ...prev.filter((n) => n.id !== notif.id)];
      writeCache(STORAGE_KEYS.NOTIFICATIONS_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'notifications', notif.id), notif).catch((err) =>
      console.warn('Firestore notification notice:', err)
    );
  };

  const notifyFollowers = (
    actorId: string,
    title: string,
    message: string,
    type: AppNotification['type'],
    linkTarget?: string
  ) => {
    const followers = users.filter(
      (u) => u.id !== actorId && Array.isArray(u.followingUserIds) && u.followingUserIds.includes(actorId)
    );
    followers.forEach((follower) => {
      dispatchNotification({
        userId: follower.id,
        title,
        message,
        type,
        linkTarget,
      });
    });
  };

  const matchedCurrentUser =
    isAuthenticated && currentUserId
      ? users.find((u) => u.id === currentUserId) || null
      : null;

  const currentUser: UserProfile = matchedCurrentUser ? normalizeUser(matchedCurrentUser) : GUEST_USER;

  const openAccounts: UserProfile[] = openAccountIds
    .map((id) => users.find((u) => u.id === id))
    .filter((u): u is UserProfile => Boolean(u) && !u?.isBanned)
    .map(normalizeUser);

  // -------------------------------------------------------------
  // RF-09: AUTOMATIC SCHEDULER FOR SCHEDULED RECIPES
  // -------------------------------------------------------------
  const runScheduledPublishCheck = () => {
    const nowMs = Date.now();
    const dueRecipes = recipesRef.current.filter((r) => {
      if (r.status !== 'scheduled' || !r.scheduledPublishDate) return false;
      if (publishingScheduledRef.current.has(r.id)) return false;
      const scheduledMs = parseFlexibleTimestampMs(r.scheduledPublishDate);
      return scheduledMs !== null && scheduledMs <= nowMs;
    });

    if (dueRecipes.length === 0) return;

    const currentUsers = usersRef.current;

    dueRecipes.forEach((target) => {
      publishingScheduledRef.current.add(target.id);
      const nowIso = new Date().toISOString();

      setRecipes((prev) => {
        const next = prev.map((r) =>
          r.id === target.id
            ? { ...r, status: 'published' as RecipeStatus, scheduledPublishDate: undefined, updatedAt: nowIso }
            : r
        );
        writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
        return next;
      });

      setDoc(
        doc(db, 'recipes', target.id),
        { status: 'published', scheduledPublishDate: null, updatedAt: nowIso },
        { merge: true }
      )
        .then(() => {
          dispatchNotification({
            userId: target.authorId,
            title: '¡Tu receta programada se ha publicado!',
            message: `La receta "${target.title}" alcanzó su fecha programada y ya es pública.`,
            type: 'scheduled_published',
            linkTarget: target.id,
          });
          const followers = currentUsers.filter(
            (u) =>
              u.id !== target.authorId &&
              Array.isArray(u.followingUserIds) &&
              u.followingUserIds.includes(target.authorId)
          );
          followers.forEach((follower) => {
            dispatchNotification({
              userId: follower.id,
              title: 'Nueva receta publicada',
              message: `${target.authorName} publicó la receta "${target.title}".`,
              type: 'scheduled_published',
              linkTarget: target.id,
            });
          });
          showToast(`Publicación programada completada: "${target.title}" ya está visible.`);
        })
        .catch((err) => {
          console.warn('Scheduled auto-publish error:', err);
        })
        .finally(() => {
          publishingScheduledRef.current.delete(target.id);
        });
    });
  };

  useEffect(() => {
    runScheduledPublishCheck();
    const interval = setInterval(runScheduledPublishCheck, 1000);
    const handleVisibilityOrFocus = () => runScheduledPublishCheck();
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    runScheduledPublishCheck();
    const nowMs = Date.now();
    let earliestDelta: number | null = null;
    for (const r of recipes) {
      if (r.status !== 'scheduled' || !r.scheduledPublishDate) continue;
      const ms = parseFlexibleTimestampMs(r.scheduledPublishDate);
      if (ms !== null && ms > nowMs) {
        const delta = ms - nowMs;
        if (earliestDelta === null || delta < earliestDelta) {
          earliestDelta = delta;
        }
      }
    }
    if (earliestDelta !== null && earliestDelta <= 24 * 60 * 60 * 1000) {
      const timer = setTimeout(runScheduledPublishCheck, Math.max(50, earliestDelta + 50));
      return () => clearTimeout(timer);
    }
  }, [recipes]);

  // -------------------------------------------------------------
  // RF-02 & RF-03: MULTI-ACCOUNT AUTHENTICATION & SWITCHING
  // -------------------------------------------------------------
  const persistSessionFlags = (uid: string, remember30Days: boolean) => {
    localStorage.removeItem(STORAGE_KEYS.IS_LOGGED_OUT);
    setOpenAccountIds((prev) => (prev.includes(uid) ? prev : [...prev, uid]));
    setCurrentUserId(uid);
    setIsAuthenticated(true);
    if (remember30Days) {
      const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
      localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, uid);
      localStorage.setItem(STORAGE_KEYS.REMEMBER_EXPIRES, expiresAt.toString());
      sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
    } else {
      sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, uid);
      localStorage.removeItem(STORAGE_KEYS.REMEMBER_EXPIRES);
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
    }
  };

  const switchAccount = (userId: string): boolean => {
    if (!openAccountIds.includes(userId)) {
      showToast('Debes iniciar sesión en esa cuenta primero para activarla.', 'warning');
      return false;
    }
    const target = users.find((u) => u.id === userId);
    if (!target) {
      showToast('No se encontró el perfil de esa cuenta.', 'error');
      return false;
    }
    if (target.isBanned) {
      closeAccountSession(userId);
      showToast('Esa cuenta ha sido suspendida por moderación.', 'error');
      return false;
    }
    persistSessionFlags(userId, true);
    setComparingRecipeIds([]);
    showToast(`Cambiaste a la cuenta de ${target.name} (@${target.username}).`);
    return true;
  };

  const closeAccountSession = (userId?: string) => {
    const uidToClose = userId || currentUserId;
    if (!uidToClose) return;

    const targetProfile = users.find((u) => u.id === uidToClose);
    const remainingIds = openAccountIds.filter((id) => id !== uidToClose);
    setOpenAccountIds(remainingIds);

    try {
      localStorage.removeItem(getCartStorageKey(uidToClose));
    } catch {}

    if (auth.currentUser?.uid === uidToClose && remainingIds.length === 0) {
      signOut(auth).catch(console.error);
    }

    if (uidToClose === currentUserId) {
      setComparingRecipeIds([]);
      if (remainingIds.length > 0) {
        const nextUid = remainingIds[0];
        const nextUser = users.find((u) => u.id === nextUid);
        persistSessionFlags(nextUid, true);
        showToast(
          `Cerraste sesión en ${targetProfile?.name || 'la cuenta'}. Ahora estás usando ${nextUser?.name || 'otra cuenta abierta'}.`
        );
      } else {
        setIsAuthenticated(false);
        setCurrentUserId('');
        setCart([]);
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
        localStorage.removeItem(STORAGE_KEYS.REMEMBER_EXPIRES);
        localStorage.removeItem(STORAGE_KEYS.CART);
        sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
        localStorage.setItem(STORAGE_KEYS.IS_LOGGED_OUT, 'true');
        showToast('Sesión cerrada correctamente. Hasta pronto.');
      }
    } else {
      showToast(`Se cerró la sesión de ${targetProfile?.name || 'la cuenta seleccionada'}.`);
    }
  };

  const closeAllSessions = () => {
    openAccountIds.forEach((uid) => {
      try {
        localStorage.removeItem(getCartStorageKey(uid));
      } catch {}
    });
    signOut(auth).catch(console.error);
    setOpenAccountIds([]);
    setIsAuthenticated(false);
    setCurrentUserId('');
    setCart([]);
    setComparingRecipeIds([]);
    localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
    localStorage.removeItem(STORAGE_KEYS.REMEMBER_EXPIRES);
    localStorage.removeItem(STORAGE_KEYS.CART);
    sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
    localStorage.setItem(STORAGE_KEYS.IS_LOGGED_OUT, 'true');
    showToast('Todas las sesiones fueron cerradas correctamente.');
  };

  const loginWithGoogle = async (): Promise<{ success: boolean; message?: string }> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        const fbUser = cred.user;
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        let profile = snap.exists() ? normalizeUser({ ...snap.data(), id: snap.id }) : null;
        if (profile?.isBanned) {
          await signOut(auth).catch(() => {});
          const msg = 'Tu cuenta ha sido suspendida por moderación.';
          showToast(msg, 'error');
          return { success: false, message: msg };
        }
        if (!profile) {
          const emailLower = (fbUser.email || '').toLowerCase();
          const isAdminEmail = ADMIN_EMAILS.has(emailLower);
          profile = {
            id: fbUser.uid,
            name: fbUser.displayName ?? fbUser.email?.split('@')[0] ?? 'Cocinero Gusto',
            firstName: fbUser.displayName?.split(' ')[0] ?? 'Cocinero',
            lastName: fbUser.displayName?.split(' ').slice(1).join(' ') ?? '',
            gender: 'Prefiero no decirlo',
            username: (fbUser.email?.split('@')[0] ?? 'usuario').replace(/[^a-zA-Z0-9_]/g, ''),
            email: emailLower,
            password: null as any,
            passwordHash: null,
            avatar: fbUser.photoURL ?? DEFAULT_AVATAR,
            role: isAdminEmail ? 'admin' : 'usuario',
            bio: 'Miembro activo de la comunidad gastronómica Gusto.',
            specialties: ['Cocina Casera'],
            dietaryPreferences: [],
            subprofiles: [],
            activeSubProfileId: null,
            followersCount: 0,
            followingUserIds: [],
            pinnedRecipeId: null,
            pinnedProfileRecipeIds: [],
            wishlistRecipeIds: [],
            location: 'CABA - Belgrano',
            isBanned: false,
          };
          await setDoc(userRef, profile);
        }
        const safeProfile = profile;
        setUsers((prev) => {
          const next = [safeProfile, ...prev.filter((u) => u.id !== safeProfile.id)];
          writeCache(STORAGE_KEYS.USERS_CACHE, next);
          return next;
        });
        persistSessionFlags(fbUser.uid, true);
        showToast(`¡Bienvenido a Gusto, ${profile.name}!`);
        return { success: true };
      }
      return { success: false, message: 'No se pudo completar el inicio de sesión con Google.' };
    } catch (error: any) {
      const code = error?.code || '';
      const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
      let msg = 'No se pudo completar el inicio de sesión con Google.';

      if (code === 'auth/unauthorized-domain') {
        msg = `El dominio actual (${currentHost}) no está autorizado para el acceso con Google. Agrega este dominio en la configuración de autenticación del proyecto o inicia sesión con correo y contraseña.`;
        console.warn('Google Sign-In unauthorized domain:', currentHost);
        showToast(msg, 'warning');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = 'Ventana de autenticación cerrada antes de completar el ingreso.';
        showToast(msg);
      } else if (code === 'auth/popup-blocked') {
        msg = 'El navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes o ingresa con tu correo y contraseña.';
        console.warn('Google Sign-In popup blocked');
        showToast(msg, 'warning');
      } else {
        console.warn('Google Sign-In notice:', code || error?.message);
        showToast(msg, 'error');
      }
      return { success: false, message: msg };
    }
  };

  const loginUserWithPassword = async (
    email: string,
    password: string,
    remember30Days = false
  ): Promise<{ success: boolean; message: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { success: false, message: 'Ingresa tu correo electrónico y contraseña.' };
    }

    try {
      await setPersistence(auth, remember30Days ? browserLocalPersistence : browserSessionPersistence);
    } catch {}

    // Look up user in Firestore by email
    let found: UserProfile | undefined = users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!found) {
      try {
        const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
        const snap = await getDocs(q);
        if (!snap.empty) {
          found = normalizeUser({ ...snap.docs[0].data(), id: snap.docs[0].id });
        }
      } catch {}
    }

    if (found?.isBanned) {
      return {
        success: false,
        message: 'Esta cuenta ha sido suspendida por el equipo de moderación.',
      };
    }

    // Attempt Auth signInWithEmailAndPassword first
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const uid = cred.user.uid;
      const userSnap = await getDoc(doc(db, 'users', uid));
      let activeProfile: UserProfile;
      if (userSnap.exists()) {
        activeProfile = normalizeUser({ ...userSnap.data(), id: userSnap.id });
      } else if (found) {
        activeProfile = found;
      } else {
        const isAdminEmail = ADMIN_EMAILS.has(cleanEmail);
        activeProfile = normalizeUser({
          id: uid,
          name: cred.user.displayName || cleanEmail.split('@')[0],
          email: cleanEmail,
          role: isAdminEmail ? 'admin' : 'usuario',
          avatar: cred.user.photoURL || DEFAULT_AVATAR,
          followingUserIds: [],
          location: 'CABA - Belgrano',
        });
        await setDoc(doc(db, 'users', uid), activeProfile);
      }

      if (activeProfile.isBanned) {
        await signOut(auth).catch(() => {});
        return {
          success: false,
          message: 'Esta cuenta ha sido suspendida por el equipo de moderación.',
        };
      }

      setUsers((prev) => {
        const next = [activeProfile, ...prev.filter((u) => u.id !== activeProfile.id)];
        writeCache(STORAGE_KEYS.USERS_CACHE, next);
        return next;
      });
      persistSessionFlags(activeProfile.id, remember30Days);
      showToast(`¡Bienvenido de vuelta, ${activeProfile.name}!`);
      return { success: true, message: `Sesión iniciada como ${activeProfile.name}` };
    } catch (authErr: any) {
      const code = authErr?.code || '';
      if (code === 'auth/too-many-requests') {
        return {
          success: false,
          message: 'Demasiados intentos fallidos. Espera unos minutos antes de reintentar.',
        };
      }
      if (code === 'auth/user-disabled') {
        return {
          success: false,
          message: 'Esta cuenta ha sido deshabilitada.',
        };
      }

      // Fallback verification against Firestore users collection (supports when Email/Password Auth provider is disabled or user doc was created directly in Firestore)
      if (!found) {
        return {
          success: false,
          message: 'No existe ninguna cuenta registrada con este correo electrónico.',
        };
      }

      const inputHash = await hashPasswordSha256(password);
      const hashMatches = Boolean(found.passwordHash && found.passwordHash === inputHash);
      const legacyMatches = Boolean(found.password && found.password === password);

      if (!hashMatches && !legacyMatches) {
        return {
          success: false,
          message: 'La contraseña ingresada no es válida. Por favor verifica tus credenciales.',
        };
      }

      if (!found.passwordHash && legacyMatches) {
        updateDoc(doc(db, 'users', found.id), { passwordHash: inputHash, password: null }).catch(() => {});
      }

      persistSessionFlags(found.id, remember30Days);
      showToast(`¡Bienvenido de vuelta, ${found.name}!`);
      return { success: true, message: `Sesión iniciada como ${found.name}` };
    }
  };

  const registerNewUser = async (params: {
    firstName: string;
    lastName: string;
    email: string;
    gender: string;
    password: string;
  }): Promise<{ success: boolean; message: string }> => {
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanFirst = params.firstName.trim();
    const cleanLast = params.lastName.trim();

    if (!cleanFirst || !cleanLast || !cleanEmail || !params.password) {
      return { success: false, message: 'Por favor completa todos los campos requeridos.' };
    }

    if (params.password.length < 6) {
      return {
        success: false,
        message: 'La contraseña debe tener al menos 6 caracteres.',
      };
    }

    if (registeringEmailsRef.current.has(cleanEmail)) {
      return {
        success: false,
        message: 'Ya estamos procesando el registro de este correo electrónico.',
      };
    }
    registeringEmailsRef.current.add(cleanEmail);

    try {
      let emailExists = users.some((u) => u.email.toLowerCase() === cleanEmail);
      if (!emailExists) {
        try {
          const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
          const snap = await getDocs(q);
          emailExists = !snap.empty;
        } catch {}
      }

      if (emailExists) {
        return {
          success: false,
          message: 'Ya existe una cuenta registrada con este correo electrónico. Por favor inicia sesión.',
        };
      }

      let uid = `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
        uid = cred.user.uid;
      } catch (authErr: any) {
        const code = authErr?.code || '';
        if (code === 'auth/email-already-in-use') {
          return {
            success: false,
            message: 'Ya existe una cuenta registrada con este correo electrónico. Por favor inicia sesión.',
          };
        }
        if (code === 'auth/invalid-email') {
          return {
            success: false,
            message: 'El formato del correo electrónico no es válido.',
          };
        }
        if (code === 'auth/weak-password') {
          return {
            success: false,
            message: 'La contraseña es demasiado débil. Usa al menos 6 caracteres.',
          };
        }
        // If email/password provider is disabled in project console, continue persisting account securely with SHA-256 hash in Firestore
        if (code !== 'auth/operation-not-allowed') {
          console.warn('Auth registration fallback to Firestore:', code);
        }
      }

      const passwordHash = await hashPasswordSha256(params.password);
      const fullName = `${cleanFirst} ${cleanLast}`;
      const baseUsername =
        `${cleanFirst.toLowerCase().replace(/[^a-z0-9]/g, '')}_${cleanLast.toLowerCase().replace(/[^a-z0-9]/g, '')}` ||
        `usuario_${Date.now()}`;
      const usernameTaken = users.some((u) => u.username.toLowerCase() === baseUsername);
      const cleanUsername = usernameTaken ? `${baseUsername}_${String(Date.now()).slice(-4)}` : baseUsername;
      const isAdminEmail = ADMIN_EMAILS.has(cleanEmail);

      const newUser: UserProfile = {
        id: uid,
        name: fullName,
        firstName: cleanFirst,
        lastName: cleanLast,
        gender: params.gender || 'Prefiero no decirlo',
        username: cleanUsername,
        email: cleanEmail,
        password: null as any,
        passwordHash,
        avatar: DEFAULT_AVATAR,
        role: isAdminEmail ? 'admin' : 'usuario',
        bio: 'Nuevo aficionado a la cocina y miembro activo de la comunidad Gusto.',
        specialties: ['Cocina Casera'],
        dietaryPreferences: [],
        subprofiles: [],
        activeSubProfileId: null,
        followersCount: 0,
        followingUserIds: [],
        pinnedRecipeId: null,
        pinnedProfileRecipeIds: [],
        wishlistRecipeIds: [],
        location: 'CABA - Belgrano',
        isBanned: false,
      };

      try {
        await setDoc(doc(db, 'users', newUser.id), newUser);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${newUser.id}`);
      }

      setUsers((prev) => {
        const next = deduplicateUsers([newUser, ...prev.filter((u) => u.id !== newUser.id)]);
        writeCache(STORAGE_KEYS.USERS_CACHE, next);
        return next;
      });
      persistSessionFlags(newUser.id, true);

      showToast(`¡Cuenta creada con éxito! Bienvenido a Gusto, ${cleanFirst}.`);
      return { success: true, message: 'Usuario registrado con éxito.' };
    } finally {
      registeringEmailsRef.current.delete(cleanEmail);
    }
  };

  const requestPasswordReset = async (
    email: string
  ): Promise<{ success: boolean; message: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, message: 'Ingresa un correo electrónico válido.' };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return {
        success: true,
        message: `Enlace de recuperación enviado a ${cleanEmail}. Revisa tu bandeja de entrada.`,
      };
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/user-not-found') {
        return {
          success: false,
          message: 'No encontramos una cuenta asociada a ese correo electrónico.',
        };
      }
      if (code === 'auth/invalid-email') {
        return { success: false, message: 'El correo electrónico ingresado no es válido.' };
      }
      return {
        success: true,
        message: `Si existe una cuenta asociada a ${cleanEmail}, recibirás instrucciones de recuperación.`,
      };
    }
  };

  const updateUserRole = (userId: string, newRole: UserRole) => {
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser) return;
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u));
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });
    updateDoc(doc(db, 'users', userId), { role: newRole }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`)
    );
    if (userId !== currentUser.id) {
      dispatchNotification({
        userId,
        title: 'Actualización de rol en Gusto',
        message: `Un administrador ha actualizado tu rol en la plataforma a ${newRole.toUpperCase()}.`,
        type: 'badge',
      });
    }
    showToast(`Rol de ${targetUser?.name || 'usuario'} actualizado a ${newRole.toUpperCase()}.`);
  };

  const logoutUser = () => {
    closeAccountSession(currentUserId);
  };

  // -------------------------------------------------------------
  // RF-03: PROFILE & SUB-PROFILES
  // -------------------------------------------------------------
  const updateUserProfile = (data: Partial<UserProfile>) => {
    if (!isAuthenticated || !currentUserId || currentUser.id === 'guest') {
      promptAuthRequired('Inicia sesión para actualizar tu perfil.');
      return;
    }
    const updated = normalizeUser({ ...currentUser, ...data });
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === currentUser.id ? updated : u));
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });

    updateDoc(doc(db, 'users', currentUser.id), { ...data, updatedAt: new Date().toISOString() }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`)
    );
    showToast('Perfil actualizado con éxito.');
  };

  const updateUserLocation = (location: string) => {
    const normalized = normalizeZone(location);
    if (!isAuthenticated || !currentUserId || currentUser.id === 'guest') return;
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === currentUser.id ? { ...u, location: normalized } : u));
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });
    updateDoc(doc(db, 'users', currentUser.id), { location: normalized }).catch((err) =>
      console.warn('Firestore updateUserLocation notice:', err)
    );
  };

  const addSubProfile = (name: string, relation: string, dietaryRestrictions: DietaryTag[]) => {
    if (!isAuthenticated || !currentUserId || currentUser.id === 'guest') {
      promptAuthRequired('Inicia sesión para crear subperfiles.');
      return;
    }
    const maxSubProfiles = currentUser.role === 'usuario' ? 1 : 10;
    const currentCount = (currentUser.subprofiles || []).length;
    if (currentCount >= maxSubProfiles) {
      showToast(
        currentUser.role === 'usuario'
          ? 'Tu plan Estándar permite hasta 1 subperfil. Activa Chef Premium para gestionar hasta 10.'
          : 'Alcanzaste el límite máximo de 10 subperfiles familiares.',
        'warning'
      );
      return;
    }

    const newSub: SubProfile = {
      id: `sub-${Date.now()}`,
      name: name.trim(),
      relation: relation.trim() || 'Familiar',
      avatarColor: 'bg-amber-600',
      dietaryRestrictions,
    };
    const nextSubs = [...(currentUser.subprofiles || []), newSub];
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === currentUser.id ? { ...u, subprofiles: nextSubs } : u));
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });
    updateDoc(doc(db, 'users', currentUser.id), { subprofiles: nextSubs }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`)
    );
    showToast(`Subperfil familiar "${newSub.name}" agregado.`);
  };

  const deleteSubProfile = (subProfileId: string) => {
    if (!isAuthenticated || !currentUserId || currentUser.id === 'guest') return;
    const nextSubs = (currentUser.subprofiles || []).filter((s) => s.id !== subProfileId);
    const nextActive = currentUser.activeSubProfileId === subProfileId ? null : currentUser.activeSubProfileId ?? null;

    setUsers((prev) => {
      const next = prev.map((u) =>
        u.id === currentUser.id ? { ...u, subprofiles: nextSubs, activeSubProfileId: nextActive } : u
      );
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });
    updateDoc(doc(db, 'users', currentUser.id), {
      subprofiles: nextSubs,
      activeSubProfileId: nextActive,
    }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`));
    showToast('Subperfil eliminado.');
  };

  const switchActiveSubProfile = (subProfileId: string | null) => {
    if (!isAuthenticated || !currentUserId || currentUser.id === 'guest') return;
    setUsers((prev) => {
      const next = prev.map((u) => (u.id === currentUser.id ? { ...u, activeSubProfileId: subProfileId } : u));
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });
    updateDoc(doc(db, 'users', currentUser.id), { activeSubProfileId: subProfileId }).catch((err) =>
      console.warn('Firestore switchActiveSubProfile notice:', err)
    );
    if (subProfileId) {
      const sub = (currentUser.subprofiles || []).find((s) => s.id === subProfileId);
      showToast(`Filtros adaptados al subperfil: ${sub?.name || 'Seleccionado'}`);
    } else {
      showToast('Restaurado a perfil principal.');
    }
  };

  // -------------------------------------------------------------
  // RF-19: FOLLOW / UNFOLLOW PROFILES
  // -------------------------------------------------------------
  const followUserToggle = (targetUserId: string) => {
    if (!isAuthenticated || !currentUserId || currentUser.id === 'guest') {
      promptAuthRequired('Inicia sesión para seguir a otros cocineros.');
      return;
    }

    const cleanTargetId = typeof targetUserId === 'string' ? targetUserId.trim() : '';
    if (!cleanTargetId || cleanTargetId === 'guest' || cleanTargetId === currentUser.id) return;

    const nowMs = Date.now();
    const lastTapMs = followCooldownRef.current[cleanTargetId] || 0;
    if (nowMs - lastTapMs < 300) return;
    followCooldownRef.current[cleanTargetId] = nowMs;

    const latestUsers = usersRef.current;
    const validIds = new Set(latestUsers.map((u) => u.id));
    const latestCurrentUser = latestUsers.find((u) => u.id === currentUser.id);
    const targetUser = latestUsers.find((u) => u.id === cleanTargetId);

    if (!latestCurrentUser) {
      showToast('Sincronizando tu perfil. Intenta nuevamente en un segundo.', 'warning');
      return;
    }
    if (!targetUser || isPhantomUserDoc(targetUser, targetUser.id)) {
      showToast('Este perfil de cocinero ya no se encuentra disponible.', 'warning');
      return;
    }

    const currentFollowing = Array.from(
      new Set((latestCurrentUser.followingUserIds || []).filter((id) => id && validIds.has(id) && id !== latestCurrentUser.id))
    );
    const isFollowing = currentFollowing.includes(cleanTargetId);
    const nextFollowing = isFollowing
      ? currentFollowing.filter((id) => id !== cleanTargetId)
      : [...currentFollowing, cleanTargetId];

    const nextFollowersCount = isFollowing
      ? Math.max(0, (targetUser.followersCount || 0) - 1)
      : (targetUser.followersCount || 0) + 1;

    setUsers((prev) => {
      const next = prev.map((u) => {
        if (u.id === latestCurrentUser.id) return { ...u, followingUserIds: nextFollowing };
        if (u.id === cleanTargetId) return { ...u, followersCount: nextFollowersCount };
        return u;
      });
      usersRef.current = next;
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });

    updateDoc(doc(db, 'users', latestCurrentUser.id), { followingUserIds: nextFollowing }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `users/${latestCurrentUser.id}`)
    );
    updateDoc(doc(db, 'users', cleanTargetId), { followersCount: nextFollowersCount }).catch((err) =>
      console.warn('Firestore followUserToggle target notice:', err)
    );

    if (!isFollowing) {
      dispatchNotification({
        userId: cleanTargetId,
        title: 'Nuevo seguidor',
        message: `${latestCurrentUser.name} ha comenzado a seguir tu perfil de cocina.`,
        type: 'follow',
      });
      showToast('¡Ahora sigues a este creador!');
    } else {
      showToast('Has dejado de seguir a este perfil.');
    }
  };

  const runPhantomUsersCleanup = async (): Promise<{
    deletedCount: number;
    foundCount: number;
    permissionDenied: boolean;
  }> => {
    const snap = await getDocs(collection(db, 'users'));
    const phantomIds: string[] = [];
    const validUserDocs: Array<{ id: string; followingUserIds: string[] }> = [];

    snap.docs.forEach((d) => {
      const raw = d.data();
      if (isPhantomUserDoc(raw, d.id)) {
        phantomIds.push(d.id);
      } else {
        validUserDocs.push({
          id: d.id,
          followingUserIds: Array.isArray(raw?.followingUserIds) ? raw.followingUserIds : [],
        });
      }
    });

    if (phantomIds.length === 0) {
      return { deletedCount: 0, foundCount: 0, permissionDenied: false };
    }

    const phantomSet = new Set(phantomIds);
    let deletedCount = 0;
    let permissionDenied = false;

    for (const pid of phantomIds) {
      try {
        await deleteDoc(doc(db, 'users', pid));
        deletedCount += 1;
      } catch (err: any) {
        if (err?.code === 'permission-denied') {
          permissionDenied = true;
        }
      }
    }

    if (deletedCount > 0) {
      for (const u of validUserDocs) {
        const cleanedFollowing = u.followingUserIds.filter((fid) => fid && !phantomSet.has(fid));
        if (cleanedFollowing.length !== u.followingUserIds.length) {
          updateDoc(doc(db, 'users', u.id), { followingUserIds: cleanedFollowing }).catch(() => {});
        }
      }
    }

    return { deletedCount, foundCount: phantomIds.length, permissionDenied };
  };

  const cleanupPhantomUsers = async () => {
    if (currentUser.role !== 'admin') {
      showToast('Solo un Administrador puede limpiar registros en Firebase.', 'warning');
      return { deletedCount: 0, foundCount: 0, permissionDenied: true };
    }

    try {
      const result = await runPhantomUsersCleanup();
      if (result.foundCount === 0) {
        showToast('No se encontraron registros incompletos en la colección de usuarios.');
      } else if (result.permissionDenied && result.deletedCount === 0) {
        showToast(
          `Se detectaron ${result.foundCount} registros vacíos, pero necesitas iniciar sesión con Google como administrador para eliminarlos desde la app.`,
          'warning'
        );
      } else {
        showToast(
          `Se eliminaron ${result.deletedCount} registro(s) vacío(s) de la colección de usuarios en Firebase.`
        );
      }
      return result;
    } catch (err) {
      console.warn('Error cleaning phantom users:', err);
      showToast('No se pudo completar la limpieza de usuarios vacíos.', 'error');
      return { deletedCount: 0, foundCount: 0, permissionDenied: false };
    }
  };

  // -------------------------------------------------------------
  // RECIPES OPERATIONS (RF-08, RF-09, RF-12, RF-14, RF-15)
  // -------------------------------------------------------------
  const createRecipe = (
    recipeData: Omit<
      Recipe,
      'id' | 'createdAt' | 'updatedAt' | 'likesCount' | 'dislikesCount' | 'likedUserIds' | 'dislikedUserIds' | 'commentsCount'
    >
  ) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para crear y publicar recetas.');
      return '';
    }
    const newId = `rec-${Date.now()}`;
    const now = new Date().toISOString();
    const parsedScheduledIso =
      recipeData.status === 'scheduled' ? parseLocalDateTimeToIso(recipeData.scheduledPublishDate) || undefined : undefined;

    if (recipeData.status === 'scheduled' && !parsedScheduledIso) {
      showToast('Debes indicar una fecha y hora futura válida para programar la publicación.', 'warning');
      return '';
    }

    const newRecipe: Recipe = {
      ...recipeData,
      scheduledPublishDate: parsedScheduledIso,
      id: newId,
      createdAt: now,
      updatedAt: now,
      baseLikes: 0,
      baseDislikes: 0,
      likesCount: 0,
      dislikesCount: 0,
      likedUserIds: [],
      dislikedUserIds: [],
      commentsCount: 0,
    };

    setRecipes((prev) => {
      const next = [newRecipe, ...prev];
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });

    setDoc(doc(db, 'recipes', newId), {
      ...newRecipe,
      scheduledPublishDate: newRecipe.scheduledPublishDate ?? null,
    }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `recipes/${newId}`));

    if (newRecipe.status === 'published') {
      notifyFollowers(
        currentUser.id,
        'Nueva receta de un perfil que sigues',
        `${currentUser.name} acaba de publicar una nueva receta: "${newRecipe.title}".`,
        'scheduled_published',
        newId
      );
      showToast(`¡Receta "${newRecipe.title}" publicada en el catálogo!`);
    } else if (newRecipe.status === 'scheduled') {
      dispatchNotification({
        userId: currentUser.id,
        title: 'Receta programada confirmada',
        message: `Tu receta "${newRecipe.title}" quedó programada para publicarse automáticamente.`,
        type: 'scheduled_published',
        linkTarget: newId,
      });
      showToast(`Receta "${newRecipe.title}" programada para publicación.`);
    } else {
      showToast(`Borrador "${newRecipe.title}" guardado.`);
    }
    return newId;
  };

  const updateRecipe = (id: string, recipeData: Partial<Recipe>): boolean => {
    const target = recipes.find((r) => r.id === id);
    if (!target) {
      showToast('La receta que intentas modificar no existe o ha sido eliminada.');
      return false;
    }

    const isAuthor = target.authorId === currentUser.id;
    const isCoAuthor = Boolean(
      target.coAuthors &&
        target.coAuthors.some(
          (ca) =>
            ca.toLowerCase().includes(currentUser.name.toLowerCase()) ||
            ca.toLowerCase().includes(currentUser.username.toLowerCase()) ||
            (ca.startsWith('@') && ca.slice(1).toLowerCase() === currentUser.username.toLowerCase())
        )
    );
    const isStaff = currentUser.role === 'admin' || currentUser.role === 'editor';
    const canEdit = isAuthor || isCoAuthor || isStaff;

    if (!canEdit) {
      showToast('No tienes permisos suficientes para modificar esta receta.');
      return false;
    }

    const normalizedScheduledIso =
      (recipeData.status || target.status) === 'scheduled'
        ? parseLocalDateTimeToIso(recipeData.scheduledPublishDate || target.scheduledPublishDate) || undefined
        : undefined;

    let sanitizedData: Partial<Recipe> = {
      ...recipeData,
      scheduledPublishDate: normalizedScheduledIso,
    };
    if (target.status === 'published') {
      sanitizedData = {
        ...sanitizedData,
        authorId: target.authorId,
        authorName: target.authorName,
        authorAvatar: target.authorAvatar,
        createdAt: target.createdAt,
        likesCount: target.likesCount,
        dislikesCount: target.dislikesCount,
        likedUserIds: target.likedUserIds,
        dislikedUserIds: target.dislikedUserIds,
        commentsCount: target.commentsCount,
        status: (isStaff || isAuthor) && sanitizedData.status ? sanitizedData.status : 'published',
      };
    }

    const updatedRecipe: Recipe = {
      ...target,
      ...sanitizedData,
      updatedAt: new Date().toISOString(),
    };

    if (updatedRecipe.status !== 'scheduled') {
      updatedRecipe.scheduledPublishDate = undefined;
    }

    setRecipes((prev) => {
      const next = prev.map((r) => (r.id === id ? updatedRecipe : r));
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });

    setDoc(
      doc(db, 'recipes', id),
      {
        ...updatedRecipe,
        scheduledPublishDate: updatedRecipe.status === 'scheduled' ? updatedRecipe.scheduledPublishDate ?? null : null,
      },
      { merge: true }
    ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `recipes/${id}`));

    showToast(`Receta "${updatedRecipe.title}" actualizada exitosamente.`);
    return true;
  };

  // RF-12: Completely delete a published recipe and cascade cleanup in Firestore
  const deleteRecipe = (id: string) => {
    const target = recipes.find((r) => r.id === id);
    if (!target) {
      showToast('La receta solicitada no existe o ya ha sido eliminada.');
      return false;
    }

    const canDelete =
      currentUser.role === 'admin' || currentUser.role === 'editor' || target.authorId === currentUser.id;
    if (!canDelete) {
      showToast('No tienes permisos suficientes para eliminar esta receta.');
      return false;
    }

    setRecipes((prev) => {
      const next = prev.filter((r) => r.id !== id);
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });
    setCart((prev) => prev.filter((c) => c.recipeId !== id));
    setComparingRecipeIds((prev) => prev.filter((cid) => cid !== id));
    setComments((prev) => {
      const next = prev.filter((c) => c.recipeId !== id);
      writeCache(STORAGE_KEYS.COMMENTS_CACHE, next);
      return next;
    });
    setUsers((prev) => {
      const next = prev.map((u) => {
        const nextPinnedProfile = (u.pinnedProfileRecipeIds || []).filter((rid) => rid !== id);
        return {
          ...u,
          wishlistRecipeIds: (u.wishlistRecipeIds || []).filter((rid) => rid !== id),
          pinnedProfileRecipeIds: nextPinnedProfile,
          pinnedRecipeId: nextPinnedProfile[0] ?? (u.pinnedRecipeId === id ? null : u.pinnedRecipeId ?? null),
        };
      });
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });
    setCollections((prev) => {
      const next = prev.map((col) => ({
        ...col,
        recipeIds: col.recipeIds.filter((rid) => rid !== id),
      }));
      writeCache(STORAGE_KEYS.COLLECTIONS_CACHE, next);
      return next;
    });

    const relatedReports = reports.filter((r) => r.targetType === 'recipe' && r.targetId === id);
    if (relatedReports.length > 0) {
      setReports((prev) => {
        const next = prev.filter((r) => !(r.targetType === 'recipe' && r.targetId === id));
        writeCache(STORAGE_KEYS.REPORTS_CACHE, next);
        return next;
      });
    }

    // Cascade delete in Firestore
    deleteDoc(doc(db, 'recipes', id)).catch((err) =>
      handleFirestoreError(err, OperationType.DELETE, `recipes/${id}`)
    );

    getDocs(query(collection(db, 'recipe_comments'), where('recipeId', '==', id)))
      .then((snap) => {
        snap.docs.forEach((d) => {
          deleteDoc(doc(db, 'recipe_comments', d.id)).catch(console.warn);
        });
      })
      .catch(console.warn);

    getDocs(query(collection(db, 'moderation_reports'), where('targetId', '==', id)))
      .then((snap) => {
        snap.docs.forEach((d) => {
          if (d.data()?.targetType === 'recipe') {
            deleteDoc(doc(db, 'moderation_reports', d.id)).catch(console.warn);
          }
        });
      })
      .catch(console.warn);

    relatedReports.forEach((rep) => {
      deleteDoc(doc(db, 'moderation_reports', rep.id)).catch(() => {});
    });

    users
      .filter(
        (u) =>
          (u.wishlistRecipeIds || []).includes(id) ||
          u.pinnedRecipeId === id ||
          (u.pinnedProfileRecipeIds || []).includes(id)
      )
      .forEach((u) => {
        const nextPinnedProfile = (u.pinnedProfileRecipeIds || []).filter((rid) => rid !== id);
        updateDoc(doc(db, 'users', u.id), {
          wishlistRecipeIds: (u.wishlistRecipeIds || []).filter((rid) => rid !== id),
          pinnedProfileRecipeIds: nextPinnedProfile,
          pinnedRecipeId: nextPinnedProfile[0] ?? (u.pinnedRecipeId === id ? null : u.pinnedRecipeId ?? null),
        }).catch(console.warn);
      });

    collections
      .filter((col) => col.recipeIds.includes(id))
      .forEach((col) => {
        setDoc(
          doc(db, 'recipe_collections', col.id),
          { recipeIds: col.recipeIds.filter((rid) => rid !== id) },
          { merge: true }
        ).catch(console.warn);
      });

    showToast(`Receta "${target.title}" eliminada completamente.`);
    return true;
  };

  const togglePinRecipe = (recipeId: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Debes iniciar sesión para gestionar recetas fijadas.');
      return;
    }
    const target = recipes.find((r) => r.id === recipeId);
    if (!target) return;

    const isStaff = currentUser.role === 'editor' || currentUser.role === 'admin';
    if (!isStaff) {
      showToast('Solo los administradores y editores pueden fijar recetas.', 'warning');
      return;
    }

    const nextState = !target.isPinned;
    if (nextState) {
      const currentPinnedCount = recipes.filter((r) => r.isPinned).length;
      if (currentPinnedCount >= 3) {
        showToast(
          'Ya hay 3 recetas fijadas (máximo permitido). Desfija una receta existente para poder fijar otra.',
          'warning'
        );
        return;
      }
    }

    setRecipes((prev) => {
      const next = prev.map((r) => (r.id === recipeId ? { ...r, isPinned: nextState } : r));
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'recipes', recipeId), { isPinned: nextState }, { merge: true }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `recipes/${recipeId}`)
    );

    showToast(nextState ? 'Receta fijada al inicio del catálogo.' : 'Receta desfijada del catálogo.');
  };

  // RF-17: Pin / unpin own published recipes to the top of personal profile
  const toggleProfilePinRecipe = (recipeId: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para fijar recetas en tu perfil.');
      return;
    }
    const target = recipes.find((r) => r.id === recipeId);
    if (!target) return;
    if (target.authorId !== currentUser.id) {
      showToast('Solo puedes fijar tus propias recetas en tu perfil personal.', 'warning');
      return;
    }
    if (target.status !== 'published') {
      showToast('Solo puedes fijar recetas publicadas en tu perfil.', 'warning');
      return;
    }

    const currentPinned =
      currentUser.pinnedProfileRecipeIds ||
      (currentUser.pinnedRecipeId ? [currentUser.pinnedRecipeId] : []);
    const isAlreadyPinned = currentPinned.includes(recipeId);
    const nextPinned = isAlreadyPinned
      ? currentPinned.filter((id) => id !== recipeId)
      : [recipeId, ...currentPinned.filter((id) => id !== recipeId)];
    const nextPrimaryPin = nextPinned[0] ?? null;

    setUsers((prev) => {
      const next = prev.map((u) =>
        u.id === currentUser.id
          ? { ...u, pinnedProfileRecipeIds: nextPinned, pinnedRecipeId: nextPrimaryPin }
          : u
      );
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });

    updateDoc(doc(db, 'users', currentUser.id), {
      pinnedProfileRecipeIds: nextPinned,
      pinnedRecipeId: nextPrimaryPin,
    }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`));

    showToast(
      isAlreadyPinned
        ? 'Receta desfijada de tu perfil personal.'
        : '¡Receta fijada en la parte superior de tu perfil!'
    );
  };

  // RF-14: Like recipe
  const toggleLikeRecipe = (recipeId: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para valorar recetas.');
      return;
    }
    const targetRecipe = recipes.find((r) => r.id === recipeId);
    const wasAlreadyLiked = targetRecipe ? (targetRecipe.likedUserIds || []).includes(currentUser.id) : false;

    let updatedRecipe: Recipe | null = null;
    setRecipes((prev) => {
      const next = prev.map((r) => {
        if (r.id !== recipeId) return r;
        const baseLikes =
          typeof r.baseLikes === 'number'
            ? r.baseLikes
            : Math.max(0, (r.likesCount || 0) - (r.likedUserIds || []).length);
        const baseDislikes =
          typeof r.baseDislikes === 'number'
            ? r.baseDislikes
            : Math.max(0, (r.dislikesCount || 0) - (r.dislikedUserIds || []).length);
        const likedList = r.likedUserIds || [];
        const dislikedList = r.dislikedUserIds || [];
        const isLiked = likedList.includes(currentUser.id);

        let nextLiked = [...likedList];
        let nextDisliked = [...dislikedList];

        if (isLiked) {
          nextLiked = nextLiked.filter((id) => id !== currentUser.id);
        } else {
          nextLiked.push(currentUser.id);
          nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
        }

        updatedRecipe = {
          ...r,
          baseLikes,
          baseDislikes,
          likesCount: baseLikes + nextLiked.length,
          dislikesCount: baseDislikes + nextDisliked.length,
          likedUserIds: nextLiked,
          dislikedUserIds: nextDisliked,
        };
        return updatedRecipe;
      });
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });

    if (updatedRecipe) {
      const rec = updatedRecipe as Recipe;
      setDoc(
        doc(db, 'recipes', recipeId),
        {
          baseLikes: rec.baseLikes,
          baseDislikes: rec.baseDislikes,
          likesCount: rec.likesCount,
          dislikesCount: rec.dislikesCount,
          likedUserIds: rec.likedUserIds,
          dislikedUserIds: rec.dislikedUserIds,
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `recipes/${recipeId}`));
    }

    if (!wasAlreadyLiked) {
      if (targetRecipe && targetRecipe.authorId && targetRecipe.authorId !== currentUser.id) {
        dispatchNotification({
          userId: targetRecipe.authorId,
          title: '¡Le gustó tu receta!',
          message: `A ${currentUser.name} le gustó tu receta "${targetRecipe.title}".`,
          type: 'like',
          linkTarget: recipeId,
        });
      }
      showToast('¡Has valorado positivamente esta receta!');
    } else {
      showToast('Valoración retirada.');
    }
  };

  // RF-15: Dislike recipe
  const toggleDislikeRecipe = (recipeId: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para valorar recetas.');
      return;
    }
    const targetRecipe = recipes.find((r) => r.id === recipeId);
    const wasAlreadyDisliked = targetRecipe
      ? (targetRecipe.dislikedUserIds || []).includes(currentUser.id)
      : false;

    let updatedRecipe: Recipe | null = null;
    setRecipes((prev) => {
      const next = prev.map((r) => {
        if (r.id !== recipeId) return r;
        const baseLikes =
          typeof r.baseLikes === 'number'
            ? r.baseLikes
            : Math.max(0, (r.likesCount || 0) - (r.likedUserIds || []).length);
        const baseDislikes =
          typeof r.baseDislikes === 'number'
            ? r.baseDislikes
            : Math.max(0, (r.dislikesCount || 0) - (r.dislikedUserIds || []).length);
        const likedList = r.likedUserIds || [];
        const dislikedList = r.dislikedUserIds || [];
        const isDisliked = dislikedList.includes(currentUser.id);

        let nextLiked = [...likedList];
        let nextDisliked = [...dislikedList];

        if (isDisliked) {
          nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
        } else {
          nextDisliked.push(currentUser.id);
          nextLiked = nextLiked.filter((id) => id !== currentUser.id);
        }

        updatedRecipe = {
          ...r,
          baseLikes,
          baseDislikes,
          likesCount: baseLikes + nextLiked.length,
          dislikesCount: baseDislikes + nextDisliked.length,
          likedUserIds: nextLiked,
          dislikedUserIds: nextDisliked,
        };
        return updatedRecipe;
      });
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });

    if (updatedRecipe) {
      const rec = updatedRecipe as Recipe;
      setDoc(
        doc(db, 'recipes', recipeId),
        {
          baseLikes: rec.baseLikes,
          baseDislikes: rec.baseDislikes,
          likesCount: rec.likesCount,
          dislikesCount: rec.dislikesCount,
          likedUserIds: rec.likedUserIds,
          dislikedUserIds: rec.dislikedUserIds,
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `recipes/${recipeId}`));
    }

    showToast(wasAlreadyDisliked ? 'Voto negativo retirado.' : 'Voto negativo registrado.');
  };

  const publishScheduledNow = (recipeId: string) => {
    const target = recipes.find((r) => r.id === recipeId);
    if (!target) return;
    if (target.authorId !== currentUser.id && currentUser.role !== 'admin' && currentUser.role !== 'editor') {
      showToast('Solo el autor o moderadores pueden publicar esta receta programada.');
      return;
    }

    setRecipes((prev) => {
      const next = prev.map((r) =>
        r.id === recipeId ? { ...r, status: 'published' as RecipeStatus, scheduledPublishDate: undefined } : r
      );
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'recipes', recipeId), { status: 'published', scheduledPublishDate: null }, { merge: true }).catch(
      (err) => handleFirestoreError(err, OperationType.UPDATE, `recipes/${recipeId}`)
    );

    dispatchNotification({
      userId: target.authorId,
      title: '¡Tu receta programada se ha publicado!',
      message: `La receta "${target.title}" ya está visible públicamente en el catálogo.`,
      type: 'scheduled_published',
      linkTarget: recipeId,
    });
    notifyFollowers(
      target.authorId,
      'Nueva receta publicada',
      `${target.authorName} publicó su receta "${target.title}".`,
      'scheduled_published',
      recipeId
    );
    showToast(`¡Receta "${target.title}" publicada en el catálogo comunitario!`);
  };

  const changeRecipeStatus = (recipeId: string, newStatus: RecipeStatus, scheduledDate?: string) => {
    const target = recipes.find((r) => r.id === recipeId);
    if (!target) return;

    const scheduledIso =
      newStatus === 'scheduled' ? parseLocalDateTimeToIso(scheduledDate) || undefined : undefined;
    if (newStatus === 'scheduled') {
      if (!scheduledIso) {
        showToast('Selecciona una fecha y hora futura válida para programar la publicación.', 'warning');
        return;
      }
      const scheduledMs = parseFlexibleTimestampMs(scheduledIso);
      if (scheduledMs !== null && scheduledMs <= Date.now()) {
        showToast('La fecha y hora de programación debe ser posterior al momento actual.', 'warning');
        return;
      }
    }

    setRecipes((prev) => {
      const next = prev.map((r) =>
        r.id === recipeId
          ? {
              ...r,
              status: newStatus,
              scheduledPublishDate: scheduledIso,
            }
          : r
      );
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });

    setDoc(
      doc(db, 'recipes', recipeId),
      {
        status: newStatus,
        scheduledPublishDate: scheduledIso ?? null,
      },
      { merge: true }
    ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `recipes/${recipeId}`));

    const statusLabel = newStatus === 'published' ? 'Publicada' : newStatus === 'scheduled' ? 'Programada' : 'Borrador';
    dispatchNotification({
      userId: target.authorId,
      title: 'Estado de publicación actualizado',
      message: `Tu receta "${target.title}" cambió su estado a ${statusLabel}.`,
      type: 'scheduled_published',
      linkTarget: recipeId,
    });
    if (newStatus === 'published' && target.status !== 'published') {
      notifyFollowers(
        target.authorId,
        'Nueva receta publicada',
        `${target.authorName} publicó la receta "${target.title}".`,
        'scheduled_published',
        recipeId
      );
    }

    showToast(`Estado de receta cambiado a ${statusLabel}`);
  };

  // -------------------------------------------------------------
  // RF-10: COMMENTS & REPLIES (FIRESTORE PERSISTENT)
  // -------------------------------------------------------------
  const addComment = (recipeId: string, content: string, parentCommentId?: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para comentar en esta receta.');
      return;
    }
    if (!content.trim()) return;
    const newComment: RecipeComment = {
      id: `comm-${Date.now()}`,
      recipeId,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      content: content.trim(),
      createdAt: new Date().toISOString(),
      likes: 0,
      baseLikes: 0,
      baseDislikes: 0,
      likedUserIds: [],
      dislikedUserIds: [],
      parentCommentId: parentCommentId || (null as any),
    };

    const nextCount = comments.filter((c) => c.recipeId === recipeId).length + 1;

    setComments((prev) => {
      const next = [...prev, normalizeComment(newComment)];
      writeCache(STORAGE_KEYS.COMMENTS_CACHE, next);
      return next;
    });

    setRecipes((prev) =>
      prev.map((r) => (r.id === recipeId ? { ...r, commentsCount: nextCount } : r))
    );

    setDoc(doc(db, 'recipe_comments', newComment.id), newComment).catch((err) =>
      handleFirestoreError(err, OperationType.CREATE, `recipe_comments/${newComment.id}`)
    );

    const targetRecipe = recipes.find((r) => r.id === recipeId);
    if (targetRecipe) {
      setDoc(doc(db, 'recipes', recipeId), { commentsCount: nextCount }, { merge: true }).catch(console.warn);
    }

    if (parentCommentId) {
      const parentComment = comments.find((c) => c.id === parentCommentId);
      if (parentComment && parentComment.authorId && parentComment.authorId !== currentUser.id) {
        dispatchNotification({
          userId: parentComment.authorId,
          title: 'Nueva respuesta a tu comentario',
          message: `${currentUser.name} respondió a tu comentario en "${targetRecipe?.title || 'la receta'}": "${content.trim().slice(0, 50)}${content.trim().length > 50 ? '...' : ''}"`,
          type: 'comment',
          linkTarget: recipeId,
        });
      }
    }

    if (targetRecipe && targetRecipe.authorId && targetRecipe.authorId !== currentUser.id) {
      const parentComment = parentCommentId ? comments.find((c) => c.id === parentCommentId) : null;
      if (!parentComment || parentComment.authorId !== targetRecipe.authorId) {
        dispatchNotification({
          userId: targetRecipe.authorId,
          title: 'Nuevo comentario en tu receta',
          message: `${currentUser.name} comentó en tu receta "${targetRecipe.title}": "${content.trim().slice(0, 50)}${content.trim().length > 50 ? '...' : ''}"`,
          type: 'comment',
          linkTarget: recipeId,
        });
      }
    }

    showToast('Comentario publicado exitosamente.');
  };

  const editComment = (commentId: string, newContent: string) => {
    if (!newContent.trim()) return;
    setComments((prev) => {
      const next = prev.map((c) =>
        c.id === commentId ? { ...c, content: newContent.trim(), updatedAt: new Date().toISOString() } : c
      );
      writeCache(STORAGE_KEYS.COMMENTS_CACHE, next);
      return next;
    });

    setDoc(
      doc(db, 'recipe_comments', commentId),
      { content: newContent.trim(), updatedAt: new Date().toISOString() },
      { merge: true }
    ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `recipe_comments/${commentId}`));
    showToast('Comentario editado exitosamente.');
  };

  const deleteComment = (commentId: string) => {
    const target = comments.find((c) => c.id === commentId);
    if (!target) return;

    const childReplies = comments.filter((c) => c.parentCommentId === commentId);
    const idsToDelete = [commentId, ...childReplies.map((r) => r.id)];
    const remainingForRecipe = comments.filter(
      (c) => c.recipeId === target.recipeId && !idsToDelete.includes(c.id)
    ).length;

    setComments((prev) => {
      const next = prev.filter((c) => !idsToDelete.includes(c.id));
      writeCache(STORAGE_KEYS.COMMENTS_CACHE, next);
      return next;
    });

    setRecipes((prev) => {
      const next = prev.map((r) =>
        r.id === target.recipeId ? { ...r, commentsCount: remainingForRecipe } : r
      );
      writeCache(STORAGE_KEYS.RECIPES_CACHE, next);
      return next;
    });

    idsToDelete.forEach((cid) => {
      deleteDoc(doc(db, 'recipe_comments', cid)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `recipe_comments/${cid}`)
      );
    });
    setDoc(doc(db, 'recipes', target.recipeId), { commentsCount: remainingForRecipe }, { merge: true }).catch(
      console.warn
    );

    showToast('Comentario eliminado exitosamente.');
  };

  const toggleCommentVote = (commentId: string, type: 'like' | 'dislike') => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para valorar comentarios.');
      return;
    }
    const targetComment = comments.find((c) => c.id === commentId);
    const wasAlreadyLiked = targetComment ? (targetComment.likedUserIds || []).includes(currentUser.id) : false;

    let nextComment: RecipeComment | null = null;
    setComments((prev) => {
      const next = prev.map((c) => {
        if (c.id !== commentId) return c;
        const baseLikes = c.baseLikes ?? 0;
        const baseDislikes = c.baseDislikes ?? 0;
        const likedList = c.likedUserIds || [];
        const dislikedList = c.dislikedUserIds || [];
        const isLiked = likedList.includes(currentUser.id);
        const isDisliked = dislikedList.includes(currentUser.id);

        let nextLiked = [...likedList];
        let nextDisliked = [...dislikedList];

        if (type === 'like') {
          if (isLiked) {
            nextLiked = nextLiked.filter((id) => id !== currentUser.id);
          } else {
            nextLiked.push(currentUser.id);
            nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
          }
        } else {
          if (isDisliked) {
            nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
          } else {
            nextDisliked.push(currentUser.id);
            nextLiked = nextLiked.filter((id) => id !== currentUser.id);
          }
        }

        nextComment = {
          ...c,
          baseLikes,
          baseDislikes,
          likedUserIds: nextLiked,
          dislikedUserIds: nextDisliked,
          likes: baseLikes + nextLiked.length,
        };
        return nextComment;
      });
      writeCache(STORAGE_KEYS.COMMENTS_CACHE, next);
      return next;
    });

    if (nextComment) {
      const comm = nextComment as RecipeComment;
      setDoc(
        doc(db, 'recipe_comments', commentId),
        {
          baseLikes: comm.baseLikes,
          baseDislikes: comm.baseDislikes,
          likes: comm.likes,
          likedUserIds: comm.likedUserIds,
          dislikedUserIds: comm.dislikedUserIds,
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `recipe_comments/${commentId}`));

      if (type === 'like' && !wasAlreadyLiked && comm.authorId && comm.authorId !== currentUser.id) {
        dispatchNotification({
          userId: comm.authorId,
          title: 'Voto positivo en tu comentario',
          message: `A ${currentUser.name} le gustó tu comentario: "${comm.content.slice(0, 45)}${comm.content.length > 45 ? '...' : ''}".`,
          type: 'like',
          linkTarget: comm.recipeId,
        });
      }
    }
  };

  // Recipe Comparison
  const toggleCompareRecipe = (recipeId: string) => {
    if (comparingRecipeIds.includes(recipeId)) {
      setComparingRecipeIds((prev) => prev.filter((id) => id !== recipeId));
      showToast('Receta retirada del comparador.');
    } else {
      if (comparingRecipeIds.length >= 3) {
        showToast('Puedes comparar hasta un máximo de 3 recetas a la vez.');
        return;
      }
      setComparingRecipeIds((prev) => [...prev, recipeId]);
      showToast('Receta añadida al comparador lado a lado.');
    }
  };

  const clearCompareRecipes = () => {
    setComparingRecipeIds([]);
  };

  // -------------------------------------------------------------
  // RF-25: REAL-TIME STORE INVENTORY & SHOPPING CART
  // -------------------------------------------------------------
  const verifyRecipeIngredientsStock = async (
    recipe: Recipe,
    locationZone?: string
  ): Promise<StoreInventoryItem[]> => {
    const zone = normalizeZone(locationZone || currentUser.location);
    const verifiedItems: StoreInventoryItem[] = [];

    for (const ing of recipe.ingredients) {
      const docId = buildInventoryDocId(ing.name, ing.storeName || 'Mercado Central', zone);
      const localMatch = storeInventory.find((item) => item.id === docId);

      if (localMatch) {
        verifiedItems.push(localMatch);
        continue;
      }

      try {
        const ref = doc(db, 'store_inventory', docId);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const existing = normalizeStoreInventoryItem({ ...snap.data(), id: snap.id });
          verifiedItems.push(existing);
        } else {
          const created = buildDefaultInventoryRecord(ing, zone);
          await setDoc(ref, created);
          verifiedItems.push(created);
        }
      } catch {
        verifiedItems.push(buildDefaultInventoryRecord(ing, zone));
      }
    }

    if (verifiedItems.length > 0) {
      setStoreInventory((prev) => {
        const map = new Map(prev.map((i) => [i.id, i]));
        verifiedItems.forEach((v) => map.set(v.id, v));
        const next = Array.from(map.values());
        writeCache(STORAGE_KEYS.STORE_INVENTORY_CACHE, next);
        return next;
      });
    }

    return verifiedItems;
  };

  const completeCartCheckout = async (
    itemsToBuy: CartItem[],
    locationZone: string
  ): Promise<boolean> => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para confirmar tu pedido.');
      return false;
    }
    if (itemsToBuy.length === 0) {
      showToast('No hay ingredientes pendientes para comprar en tu carrito.', 'warning');
      return false;
    }

    const zone = normalizeZone(locationZone);
    const updatedInventoryRecords: StoreInventoryItem[] = [];

    for (const item of itemsToBuy) {
      const resolved = resolveIngredientStock(item.ingredient, zone, storeInventory);
      const unitsRequested = Math.max(1, Math.ceil(item.quantityNeeded));

      if (!resolved.inStock || resolved.stockUnits <= 0) {
        showToast(
          `"${item.ingredient.name}" se encuentra agotado en ${resolved.storeName} (${zone}).`,
          'warning'
        );
        return false;
      }
      if (resolved.stockUnits < unitsRequested) {
        showToast(
          `Stock insuficiente de "${item.ingredient.name}" en ${resolved.storeName}: disponibles ${resolved.stockUnits} u.`,
          'warning'
        );
        return false;
      }

      const nextUnits = Math.max(0, resolved.stockUnits - unitsRequested);
      const nextRecord: StoreInventoryItem = {
        id: resolved.inventoryId,
        ingredientKey: buildDefaultInventoryRecord(item.ingredient, zone).ingredientKey,
        ingredientName: item.ingredient.name,
        storeName: resolved.storeName,
        locationZone: zone,
        branchAddress: resolved.branchAddress,
        unitPriceArs: resolved.unitPriceArs,
        stockUnits: nextUnits,
        stockLevel: computeStockLevel(nextUnits),
        updatedAt: new Date().toISOString(),
      };
      updatedInventoryRecords.push(nextRecord);
    }

    try {
      for (const rec of updatedInventoryRecords) {
        await setDoc(doc(db, 'store_inventory', rec.id), rec, { merge: true });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'store_inventory');
      showToast('No se pudo actualizar el inventario de la tienda.', 'error');
      return false;
    }

    setStoreInventory((prev) => {
      const map = new Map(prev.map((i) => [i.id, i]));
      updatedInventoryRecords.forEach((r) => map.set(r.id, r));
      const next = Array.from(map.values());
      writeCache(STORAGE_KEYS.STORE_INVENTORY_CACHE, next);
      return next;
    });

    const purchasedIds = new Set(itemsToBuy.map((i) => i.id));
    setCart((prev) => prev.filter((c) => !purchasedIds.has(c.id)));
    dispatchNotification({
      userId: currentUser.id,
      title: '¡Compra de ingredientes confirmada!',
      message: `Se confirmó tu pedido de ${itemsToBuy.length} ingrediente(s) en tiendas asociadas de ${zone}.`,
      type: 'purchase',
    });
    showToast(
      `¡Compra confirmada en ${zone}! Se descontó el stock en tiempo real de ${itemsToBuy.length} producto(s).`
    );
    return true;
  };

  const addRecipeIngredientsToCart = (
    recipe: Recipe,
    selectedIngredientIds?: string[],
    options?: { openDrawer?: boolean }
  ) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para comprar ingredientes.');
      return;
    }
    if (!recipe.ingredients || recipe.ingredients.length === 0) {
      showToast('Esta receta no tiene ingredientes cargados para comprar.', 'warning');
      return;
    }
    const ingsToAdd = selectedIngredientIds
      ? recipe.ingredients.filter((ing) => selectedIngredientIds.includes(ing.id))
      : recipe.ingredients;

    if (ingsToAdd.length === 0) {
      showToast('Selecciona al menos un ingrediente para comprar.', 'warning');
      return;
    }

    const nowStamp = Date.now();
    const newItems: CartItem[] = ingsToAdd.map((ing, idx) => ({
      id: `cart-${recipe.id}-${ing.id}-${nowStamp}-${idx}`,
      ingredient: ing,
      recipeTitle: recipe.title,
      recipeId: recipe.id,
      quantityNeeded: ing.quantity,
      haveInPantry: false,
      storeName: ing.storeName,
    }));

    verifyRecipeIngredientsStock(recipe, currentUser.location || undefined).catch(() => {});
    setCart((prev) => [...prev, ...newItems]);
    if (options?.openDrawer !== false) {
      setIsCartOpen(true);
    }
    showToast(`${newItems.length} ingrediente(s) de "${recipe.title}" listos para comprar en el carrito.`);
  };

  const togglePantryItem = (cartItemId: string) => {
    setCart((prev) =>
      prev.map((item) => (item.id === cartItemId ? { ...item, haveInPantry: !item.haveInPantry } : item))
    );
  };

  const removeFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((c) => c.id !== cartItemId));
  };

  const clearCart = () => {
    setCart([]);
    showToast('Carrito de compras vaciado.');
  };

  // Wishlist & Collections
  const toggleWishlist = (recipeId: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para guardar recetas en tu lista de deseos.');
      return;
    }
    const list = currentUser.wishlistRecipeIds || [];
    const inWishlist = list.includes(recipeId);
    const nextList = inWishlist ? list.filter((id) => id !== recipeId) : [...list, recipeId];

    setUsers((prev) => {
      const next = prev.map((u) => (u.id === currentUser.id ? { ...u, wishlistRecipeIds: nextList } : u));
      writeCache(STORAGE_KEYS.USERS_CACHE, next);
      return next;
    });
    updateDoc(doc(db, 'users', currentUser.id), { wishlistRecipeIds: nextList }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.id}`)
    );

    showToast(inWishlist ? 'Eliminado de tu lista de deseos.' : 'Guardado en tu lista de deseos.');
  };

  const createCollection = (name: string, description: string, recipeIds: string[], isPrivate = false) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para crear colecciones personales.');
      return;
    }
    const newCol: RecipeCollection = {
      id: `col-${Date.now()}`,
      name,
      description,
      userId: currentUser.id,
      recipeIds,
      isPrivate,
      coverImage: recipes.find((r) => recipeIds.includes(r.id))?.coverImage,
    };
    setCollections((prev) => {
      const next = [newCol, ...prev];
      writeCache(STORAGE_KEYS.COLLECTIONS_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'recipe_collections', newCol.id), newCol).catch((err) =>
      handleFirestoreError(err, OperationType.CREATE, `recipe_collections/${newCol.id}`)
    );
    showToast(`Colección personal "${name}" creada exitosamente.`);
  };

  const toggleRecipeInCollection = (collectionId: string, recipeId: string) => {
    const target = collections.find((c) => c.id === collectionId);
    if (!target) return;
    const exists = target.recipeIds.includes(recipeId);
    const nextIds = exists ? target.recipeIds.filter((id) => id !== recipeId) : [...target.recipeIds, recipeId];

    setCollections((prev) => {
      const next = prev.map((c) => (c.id === collectionId ? { ...c, recipeIds: nextIds } : c));
      writeCache(STORAGE_KEYS.COLLECTIONS_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'recipe_collections', collectionId), { recipeIds: nextIds }, { merge: true }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `recipe_collections/${collectionId}`)
    );
    showToast('Colección actualizada.');
  };

  // RF-11: Moderation Reports
  const submitReport = (
    targetType: 'recipe' | 'profile',
    targetId: string,
    titleOrName: string,
    reason: ModerationReport['reason'],
    details: string
  ) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para reportar contenido a los administradores.');
      return;
    }
    const newReport: ModerationReport = {
      id: `rep-mod-${Date.now()}`,
      targetType,
      targetId,
      targetTitleOrName: titleOrName,
      reporterId: currentUser.id,
      reporterName: currentUser.name,
      reason,
      details,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    setReports((prev) => {
      const next = [newReport, ...prev.filter((r) => r.id !== newReport.id)];
      writeCache(STORAGE_KEYS.REPORTS_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'moderation_reports', newReport.id), newReport).catch((err) =>
      handleFirestoreError(err, OperationType.CREATE, `moderation_reports/${newReport.id}`)
    );
    showToast('Denuncia enviada correctamente. El equipo de administración revisará el caso.');
  };

  const resolveReport = (reportId: string, resolution: 'removed' | 'dismissed') => {
    const report = reports.find((r) => r.id === reportId);
    if (!report) return;

    if (currentUser.role !== 'admin') {
      showToast('Solo un Administrador puede moderar y resolver denuncias.');
      return;
    }

    if (resolution === 'removed') {
      if (report.targetType === 'recipe') {
        const targetRecipe = recipes.find((r) => r.id === report.targetId);
        if (targetRecipe) {
          deleteRecipe(report.targetId);
          if (targetRecipe.authorId && targetRecipe.authorId !== currentUser.id) {
            dispatchNotification({
              userId: targetRecipe.authorId,
              title: 'Publicación retirada por moderación',
              message: `Tu receta "${report.targetTitleOrName}" fue retirada tras revisión del equipo de moderación.`,
              type: 'moderation',
            });
          }
        } else {
          // Recipe no longer exists: delete this report and any other report pointing to the deleted recipe
          setReports((prev) => {
            const next = prev.filter((r) => !(r.targetType === 'recipe' && r.targetId === report.targetId) && r.id !== reportId);
            writeCache(STORAGE_KEYS.REPORTS_CACHE, next);
            return next;
          });
          deleteDoc(doc(db, 'moderation_reports', reportId)).catch(() => {});
          getDocs(query(collection(db, 'moderation_reports'), where('targetId', '==', report.targetId)))
            .then((snap) => {
              snap.docs.forEach((d) => {
                if (d.data()?.targetType === 'recipe') {
                  deleteDoc(doc(db, 'moderation_reports', d.id)).catch(() => {});
                }
              });
            })
            .catch(() => {});
        }

        if (report.reporterId && report.reporterId !== currentUser.id) {
          dispatchNotification({
            userId: report.reporterId,
            title: 'Resolución de tu denuncia',
            message: `Tu denuncia sobre "${report.targetTitleOrName}" fue aprobada y la receta fue eliminada junto con sus denuncias asociadas.`,
            type: 'moderation',
          });
        }
        showToast('Receta y denuncias asociadas eliminadas de la plataforma.');
        return;
      } else {
        setUsers((prev) => {
          const next = prev.map((u) => (u.id === report.targetId ? { ...u, isBanned: true } : u));
          writeCache(STORAGE_KEYS.USERS_CACHE, next);
          return next;
        });
        updateDoc(doc(db, 'users', report.targetId), { isBanned: true }).catch(console.warn);
        dispatchNotification({
          userId: report.targetId,
          title: 'Cuenta restringida por moderación',
          message: 'Un administrador ha aplicado una sanción sobre tu perfil tras una denuncia revisada.',
          type: 'moderation',
        });
      }
    }

    const nextStatus: ModerationReport['status'] = resolution === 'removed' ? 'resolved_removed' : 'dismissed';
    const resolvedAt = new Date().toISOString();
    setReports((prev) => {
      const next: ModerationReport[] = prev.map((r) =>
        r.id === reportId ? { ...r, status: nextStatus, resolvedAt } : r
      );
      writeCache(STORAGE_KEYS.REPORTS_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'moderation_reports', reportId), { status: nextStatus, resolvedAt }, { merge: true }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `moderation_reports/${reportId}`)
    );

    if (report.reporterId && report.reporterId !== currentUser.id) {
      dispatchNotification({
        userId: report.reporterId,
        title: 'Resolución de tu denuncia',
        message:
          resolution === 'removed'
            ? `Tu denuncia sobre "${report.targetTitleOrName}" fue aprobada y el contenido fue retirado.`
            : `Tu denuncia sobre "${report.targetTitleOrName}" fue revisada y desestimada por administración.`,
        type: 'moderation',
      });
    }

    showToast(
      resolution === 'removed'
        ? 'Contenido sancionado y retirado de la plataforma.'
        : 'Reporte desestimado correctamente.'
    );
  };

  // -------------------------------------------------------------
  // FORUM (COMMUNITY DISCUSSIONS)
  // -------------------------------------------------------------
  const createForumTopic = (
    category: ForumTopic['category'],
    title: string,
    content: string,
    tags: string[]
  ) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para iniciar un debate en la comunidad.');
      return '';
    }
    const newId = `top-${Date.now()}`;
    const newTopic: ForumTopic = {
      id: newId,
      category,
      title,
      content,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      authorRole: currentUser.role,
      createdAt: new Date().toISOString(),
      repliesCount: 0,
      viewsCount: 1,
      tags,
      baseLikes: 0,
      baseDislikes: 0,
      likesCount: 0,
      dislikesCount: 0,
      likedUserIds: [],
      dislikedUserIds: [],
    };

    setForumTopics((prev) => {
      const next = [newTopic, ...prev];
      writeCache(STORAGE_KEYS.FORUM_TOPICS_CACHE, next);
      return next;
    });

    setDoc(doc(db, 'forum_topics', newId), newTopic).catch((err) =>
      handleFirestoreError(err, OperationType.CREATE, `forum_topics/${newId}`)
    );

    notifyFollowers(
      currentUser.id,
      'Nuevo debate de un perfil que sigues',
      `${currentUser.name} inició un nuevo debate en el foro: "${title}".`,
      'comment',
      newId
    );

    showToast(`Debate "${title}" publicado exitosamente.`);
    return newId;
  };

  const deleteForumTopic = (topicId: string): boolean => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para eliminar publicaciones del foro.');
      return false;
    }
    const target = forumTopics.find((t) => t.id === topicId);
    if (!target) return false;

    const canDelete =
      currentUser.role === 'admin' || currentUser.role === 'editor' || target.authorId === currentUser.id;
    if (!canDelete) {
      showToast('No tienes permisos para eliminar este debate.', 'warning');
      return false;
    }

    setForumTopics((prev) => {
      const next = prev.filter((t) => t.id !== topicId);
      writeCache(STORAGE_KEYS.FORUM_TOPICS_CACHE, next);
      return next;
    });
    setForumReplies((prev) => {
      const next = prev.filter((r) => r.topicId !== topicId);
      writeCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, next);
      return next;
    });

    deleteDoc(doc(db, 'forum_topics', topicId)).catch((err) =>
      handleFirestoreError(err, OperationType.DELETE, `forum_topics/${topicId}`)
    );
    getDocs(query(collection(db, 'forum_replies'), where('topicId', '==', topicId)))
      .then((snap) => {
        snap.docs.forEach((d) => {
          deleteDoc(doc(db, 'forum_replies', d.id)).catch(console.warn);
        });
      })
      .catch(console.warn);

    showToast(`Debate "${target.title}" eliminado exitosamente.`);
    return true;
  };

  const toggleForumTopicVote = (topicId: string, type: 'like' | 'dislike') => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para valorar discusiones en el foro.');
      return;
    }
    const targetTopic = forumTopics.find((t) => t.id === topicId);
    const wasAlreadyLiked = targetTopic ? (targetTopic.likedUserIds || []).includes(currentUser.id) : false;

    let updatedTopic: ForumTopic | null = null;
    setForumTopics((prev) => {
      const next = prev.map((t) => {
        if (t.id !== topicId) return t;
        const baseLikes =
          typeof t.baseLikes === 'number'
            ? t.baseLikes
            : Math.max(0, (t.likesCount ?? 0) - (t.likedUserIds || []).length);
        const baseDislikes = typeof t.baseDislikes === 'number' ? t.baseDislikes : 0;
        const likedList = t.likedUserIds || [];
        const dislikedList = t.dislikedUserIds || [];
        const isLiked = likedList.includes(currentUser.id);
        const isDisliked = dislikedList.includes(currentUser.id);

        let nextLiked = [...likedList];
        let nextDisliked = [...dislikedList];

        if (type === 'like') {
          if (isLiked) {
            nextLiked = nextLiked.filter((id) => id !== currentUser.id);
          } else {
            nextLiked.push(currentUser.id);
            nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
          }
        } else {
          if (isDisliked) {
            nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
          } else {
            nextDisliked.push(currentUser.id);
            nextLiked = nextLiked.filter((id) => id !== currentUser.id);
          }
        }

        updatedTopic = {
          ...t,
          baseLikes,
          baseDislikes,
          likedUserIds: nextLiked,
          dislikedUserIds: nextDisliked,
          likesCount: baseLikes + nextLiked.length,
          dislikesCount: baseDislikes + nextDisliked.length,
        };
        return updatedTopic;
      });
      writeCache(STORAGE_KEYS.FORUM_TOPICS_CACHE, next);
      return next;
    });

    if (updatedTopic) {
      const top = updatedTopic as ForumTopic;
      setDoc(
        doc(db, 'forum_topics', topicId),
        {
          baseLikes: top.baseLikes,
          baseDislikes: top.baseDislikes,
          likesCount: top.likesCount,
          dislikesCount: top.dislikesCount,
          likedUserIds: top.likedUserIds,
          dislikedUserIds: top.dislikedUserIds,
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `forum_topics/${topicId}`));

      if (type === 'like' && !wasAlreadyLiked && top.authorId && top.authorId !== currentUser.id) {
        dispatchNotification({
          userId: top.authorId,
          title: 'Voto positivo en tu debate',
          message: `A ${currentUser.name} le gustó tu debate "${top.title}".`,
          type: 'like',
          linkTarget: topicId,
        });
      }
    }
  };

  const createForumReply = (topicId: string, content: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para responder en la comunidad.');
      return;
    }
    if (!content.trim()) return;
    const newReply: ForumReply = {
      id: `rep-${Date.now()}`,
      topicId,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      content: content.trim(),
      createdAt: new Date().toISOString(),
      baseLikes: 0,
      baseDislikes: 0,
      likesCount: 0,
      likedUserIds: [],
      dislikedUserIds: [],
    };

    setForumReplies((prev) => {
      const next = [...prev, newReply];
      writeCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, next);
      return next;
    });

    setForumTopics((prev) => {
      const next = prev.map((t) => (t.id === topicId ? { ...t, repliesCount: t.repliesCount + 1 } : t));
      writeCache(STORAGE_KEYS.FORUM_TOPICS_CACHE, next);
      return next;
    });

    setDoc(doc(db, 'forum_replies', newReply.id), newReply).catch((err) =>
      handleFirestoreError(err, OperationType.CREATE, `forum_replies/${newReply.id}`)
    );

    const topic = forumTopics.find((t) => t.id === topicId);
    if (topic) {
      setDoc(
        doc(db, 'forum_topics', topicId),
        {
          repliesCount: topic.repliesCount + 1,
          lastActivityAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(console.warn);

      if (topic.authorId && topic.authorId !== currentUser.id) {
        dispatchNotification({
          userId: topic.authorId,
          title: 'Nueva respuesta a tu debate',
          message: `${currentUser.name} respondió a tu debate "${topic.title}": "${content.trim().slice(0, 50)}${content.trim().length > 50 ? '...' : ''}"`,
          type: 'comment',
          linkTarget: topicId,
        });
      }
    }

    showToast('Respuesta publicada exitosamente en el debate.');
  };

  const toggleForumReplyLike = (replyId: string) => {
    toggleForumReplyVote(replyId, 'like');
  };

  const toggleForumReplyVote = (replyId: string, type: 'like' | 'dislike') => {
    if (!isAuthenticated) {
      promptAuthRequired('Inicia sesión para valorar respuestas en el debate.');
      return;
    }
    const targetReply = forumReplies.find((r) => r.id === replyId);
    const wasAlreadyLiked = targetReply ? (targetReply.likedUserIds || []).includes(currentUser.id) : false;

    let nextReply: ForumReply | null = null;
    setForumReplies((prev) => {
      const next = prev.map((r) => {
        if (r.id !== replyId) return r;
        const baseLikes = r.baseLikes ?? 0;
        const baseDislikes = r.baseDislikes ?? 0;
        const likedList = r.likedUserIds || [];
        const dislikedList = r.dislikedUserIds || [];
        const isLiked = likedList.includes(currentUser.id);
        const isDisliked = dislikedList.includes(currentUser.id);

        let nextLiked = [...likedList];
        let nextDisliked = [...dislikedList];

        if (type === 'like') {
          if (isLiked) {
            nextLiked = nextLiked.filter((id) => id !== currentUser.id);
          } else {
            nextLiked.push(currentUser.id);
            nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
          }
        } else {
          if (isDisliked) {
            nextDisliked = nextDisliked.filter((id) => id !== currentUser.id);
          } else {
            nextDisliked.push(currentUser.id);
            nextLiked = nextLiked.filter((id) => id !== currentUser.id);
          }
        }

        nextReply = {
          ...r,
          baseLikes,
          baseDislikes,
          likedUserIds: nextLiked,
          dislikedUserIds: nextDisliked,
          likesCount: baseLikes + nextLiked.length,
        };
        return nextReply;
      });
      writeCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, next);
      return next;
    });

    if (nextReply) {
      const rep = nextReply as ForumReply;
      setDoc(
        doc(db, 'forum_replies', replyId),
        {
          baseLikes: rep.baseLikes,
          baseDislikes: rep.baseDislikes,
          likesCount: rep.likesCount,
          likedUserIds: rep.likedUserIds,
          dislikedUserIds: rep.dislikedUserIds,
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `forum_replies/${replyId}`));

      if (type === 'like' && !wasAlreadyLiked && rep.authorId && rep.authorId !== currentUser.id) {
        dispatchNotification({
          userId: rep.authorId,
          title: 'Voto positivo en tu respuesta del foro',
          message: `A ${currentUser.name} le fue útil tu respuesta en la comunidad.`,
          type: 'like',
          linkTarget: rep.topicId,
        });
      }
    }
  };

  const editForumReply = (replyId: string, content: string) => {
    if (!content.trim()) return;
    setForumReplies((prev) => {
      const next = prev.map((r) =>
        r.id === replyId ? { ...r, content: content.trim(), updatedAt: new Date().toISOString() } : r
      );
      writeCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, next);
      return next;
    });
    setDoc(
      doc(db, 'forum_replies', replyId),
      { content: content.trim(), updatedAt: new Date().toISOString() },
      { merge: true }
    ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `forum_replies/${replyId}`));
    showToast('Respuesta editada.');
  };

  const deleteForumReply = (replyId: string) => {
    const target = forumReplies.find((r) => r.id === replyId);
    setForumReplies((prev) => {
      const next = prev.filter((r) => r.id !== replyId);
      writeCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, next);
      return next;
    });
    deleteDoc(doc(db, 'forum_replies', replyId)).catch((err) =>
      handleFirestoreError(err, OperationType.DELETE, `forum_replies/${replyId}`)
    );
    if (target) {
      const topic = forumTopics.find((t) => t.id === target.topicId);
      if (topic) {
        const nextCount = Math.max(0, topic.repliesCount - 1);
        setForumTopics((prev) => {
          const next = prev.map((t) => (t.id === topic.id ? { ...t, repliesCount: nextCount } : t));
          writeCache(STORAGE_KEYS.FORUM_TOPICS_CACHE, next);
          return next;
        });
        setDoc(doc(db, 'forum_topics', topic.id), { repliesCount: nextCount }, { merge: true }).catch(console.warn);
      }
    }
    showToast('Respuesta eliminada.');
  };

  const markBestAnswer = (replyId: string) => {
    const reply = forumReplies.find((r) => r.id === replyId);
    setForumReplies((prev) => {
      const next = prev.map((r) => (r.id === replyId ? { ...r, isBestAnswer: true } : r));
      writeCache(STORAGE_KEYS.FORUM_REPLIES_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'forum_replies', replyId), { isBestAnswer: true }, { merge: true }).catch((err) =>
      handleFirestoreError(err, OperationType.UPDATE, `forum_replies/${replyId}`)
    );
    if (reply && reply.authorId && reply.authorId !== currentUser.id) {
      dispatchNotification({
        userId: reply.authorId,
        title: '¡Tu respuesta fue destacada!',
        message: `${currentUser.name} marcó tu aporte en el foro como Mejor Respuesta.`,
        type: 'badge',
        linkTarget: reply.topicId,
      });
    }
    showToast('Marcada como mejor respuesta.');
  };

  // Notifications
  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      writeCache(STORAGE_KEYS.NOTIFICATIONS_CACHE, next);
      return next;
    });
    setDoc(doc(db, 'notifications', id), { read: true }, { merge: true }).catch((err) =>
      console.warn('Firestore markNotificationAsRead notice:', err)
    );
  };

  const markAllNotificationsAsRead = () => {
    const myUnread = notifications.filter((n) => n.userId === currentUser.id && !n.read);
    setNotifications((prev) => {
      const next = prev.map((n) => (n.userId === currentUser.id ? { ...n, read: true } : n));
      writeCache(STORAGE_KEYS.NOTIFICATIONS_CACHE, next);
      return next;
    });
    myUnread.forEach((n) => {
      setDoc(doc(db, 'notifications', n.id), { read: true }, { merge: true }).catch(console.warn);
    });
    showToast('Todas las notificaciones marcadas como leídas.');
  };

  // Export functions
  const executeDownloadRecipePdf = (recipeOverride?: Recipe) => {
    const target = recipeOverride || recipeToConfirmDownload || printableRecipe;
    if (!target) return;
    downloadRecipePdf(target);
    showToast(`PDF de "${target.title}" descargado exitosamente.`);
    setRecipeToConfirmDownload(null);
  };

  const exportRecipePdf = (recipe: Recipe) => {
    downloadRecipePdf(recipe);
    showToast(`PDF de "${recipe.title}" descargado exitosamente.`);
  };

  const exportRecipeJson = (recipe: Recipe) => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(recipe, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `${recipe.title.toLowerCase().replace(/\s+/g, '_')}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast(`Archivo JSON de "${recipe.title}" descargado.`);
  };

  const exportRecipeText = (recipe: Recipe) => {
    const txt = `RECETA: ${recipe.title.toUpperCase()}\nCategoría: ${recipe.category}\nPorciones: ${recipe.servings}\nTiempo: ${recipe.prepTimeMin + recipe.cookTimeMin} minutos\n\nINGREDIENTES:\n${recipe.ingredients.map((i) => `- ${i.quantity} ${i.unit} ${i.name}`).join('\n')}\n\nPASOS:\n${recipe.steps.map((s) => `${s.stepNumber}. ${s.title}: ${s.description}`).join('\n')}`;
    const element = document.createElement('a');
    const file = new Blob([txt], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = `${recipe.title.toLowerCase().replace(/\s+/g, '_')}.txt`;
    document.body.appendChild(element);
    element.click();
    element.remove();
    showToast(`Archivo de texto de "${recipe.title}" descargado.`);
  };

  const exportRecipePackagePdf = (collectionObj?: RecipeCollection) => {
    const publishedRecipes = recipes.filter((r) => r.status === 'published');
    const targetRecipes = collectionObj
      ? publishedRecipes.filter((r) => collectionObj.recipeIds.includes(r.id))
      : publishedRecipes.slice(0, 5);

    if (targetRecipes.length === 0) {
      showToast('Aún no hay recetas publicadas para exportar.', 'warning');
      return false;
    }

    downloadRecipePackagePdf({
      packageName: collectionObj?.name || 'Recetario Gusto Gourmet',
      description: collectionObj?.description || 'Colección especial de preparaciones culinarias.',
      recipes: targetRecipes,
      curatedBy: currentUser.name,
    });
    showToast('Recetario descargado en PDF.');
    return true;
  };

  const getFamousWeeklyRecipes = () => {
    return computeFamousWeeklyRecipes(recipes, 7);
  };

  const exportWeeklyPlannerPdf = () => {
    const targetRecipes = getFamousWeeklyRecipes();
    if (targetRecipes.length === 0) {
      showToast('No hay recetas publicadas todavía para generar el menú semanal.', 'warning');
      return false;
    }
    downloadRecipePackagePdf({
      packageName: 'Las Recetas Más Famosas de la Semana',
      description: 'Edición exclusiva con las preparaciones más aclamadas y votadas por la comunidad culinaria de Gusto.',
      recipes: targetRecipes,
      curatedBy: currentUser.name,
    });
    showToast('Paquete de recetas más famosas exportado exitosamente en formato .PDF');
    return true;
  };

  const exportCollectionPackage = (collectionObj: RecipeCollection) => {
    exportRecipePackagePdf(collectionObj);
  };

  return (
    <AppContext.Provider
      value={{
        isAuthenticated,
        setIsAuthenticated,
        currentUser,
        allUsers: users,
        openAccountIds,
        openAccounts,
        switchAccount,
        closeAccountSession,
        closeAllSessions,
        loginUserWithPassword,
        loginWithGoogle,
        registerNewUser,
        updateUserRole,
        logoutUser,
        updateUserProfile,
        updateUserLocation,
        addSubProfile,
        deleteSubProfile,
        switchActiveSubProfile,
        requestPasswordReset,
        followUserToggle,
        cleanupPhantomUsers,
        authPromptTrigger,
        promptAuthRequired,

        recipes,
        createRecipe,
        updateRecipe,
        deleteRecipe,
        togglePinRecipe,
        toggleProfilePinRecipe,
        toggleLikeRecipe,
        toggleDislikeRecipe,
        publishScheduledNow,
        changeRecipeStatus,

        comments,
        addComment,
        editComment,
        deleteComment,
        toggleCommentVote,

        comparingRecipeIds,
        toggleCompareRecipe,
        clearCompareRecipes,

        cart,
        isCartOpen,
        setIsCartOpen,
        openCart,
        storeInventory,
        verifyRecipeIngredientsStock,
        completeCartCheckout,
        addRecipeIngredientsToCart,
        togglePantryItem,
        removeFromCart,
        clearCart,
        selectedStoreFilter,
        setSelectedStoreFilter,

        toggleWishlist,
        collections,
        createCollection,
        toggleRecipeInCollection,

        reports,
        submitReport,
        resolveReport,

        forumTopics,
        forumReplies,
        createForumTopic,
        deleteForumTopic,
        createForumReply,
        toggleForumTopicVote,
        toggleForumReplyLike,
        toggleForumReplyVote,
        editForumReply,
        deleteForumReply,
        markBestAnswer,

        notifications,
        markNotificationAsRead,
        markAllNotificationsAsRead,

        printableRecipe,
        setPrintableRecipe,
        recipeToConfirmDownload,
        setRecipeToConfirmDownload,
        executeDownloadRecipePdf,
        exportRecipePdf,
        exportRecipeJson,
        exportRecipeText,
        exportCollectionPackage,
        getFamousWeeklyRecipes,
        exportWeeklyPlannerPdf,
        exportRecipePackagePdf,

        toast,
        toastVariant,
        showToast,
        isFirebaseReady,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
