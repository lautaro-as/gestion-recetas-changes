/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { DietaryTag, Recipe, UserProfile } from './types';
import { Navbar } from './components/Navbar';
import { RecipeCard } from './components/RecipeCard';
import { RecipeDetailModal } from './components/RecipeDetailModal';
import { RecipeEditorModal } from './components/RecipeEditorModal';
import { RecipeFilterBar } from './components/RecipeFilterBar';
import { RecipeCompareView } from './components/RecipeCompareView';
import { ShoppingCartDrawer } from './components/ShoppingCartDrawer';
import { FeaturedRecipesPanel } from './components/FeaturedRecipesPanel';
import { CommunityForumView } from './components/CommunityForumView';
import { UserProfileView } from './components/UserProfileView';
import { ModerationAdminPanel } from './components/ModerationAdminPanel';
import { PrintRecipeView } from './components/PrintRecipeView';
import { AuthModals } from './components/AuthModals';
import { AuthLandingView } from './components/AuthLandingView';
import { ConfirmDownloadRecipeModal } from './components/ConfirmDownloadRecipeModal';
import { ReportModal } from './components/ReportModal';
import { PublicProfileModal } from './components/PublicProfileModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import {
  SearchScope,
  evaluateRF16Match,
  CATEGORY_DEFINITIONS,
  normalizeText,
} from './utils/searchUtils';
import {
  Sparkles,
  ChefHat,
  Search,
  Filter,
  CheckCircle,
  AlertTriangle,
  HelpCircle,
  ShieldCheck,
  ShoppingBag,
  HeartHandshake
} from 'lucide-react';

const EXPLORE_ITEMS_PER_PAGE = 8;

function AppContent() {
  const {
    recipes,
    currentUser,
    isAuthenticated,
    allUsers,
    followUserToggle,
    printableRecipe,
    setPrintableRecipe,
    recipeToConfirmDownload,
    setRecipeToConfirmDownload,
    executeDownloadRecipePdf,
    toast,
    toastVariant,
    promptAuthRequired,
    authPromptTrigger,
  } = useApp();

  // Navigation view: 'explorar' | 'destacadas' | 'foro' | 'comparar' | 'perfil' | 'moderacion'
  const [activeView, setActiveView] = useState<string>('explorar');
  const [isBrowsingAsGuest, setIsBrowsingAsGuest] = useState(false);

  // When logged out, reset guest browsing state
  React.useEffect(() => {
    if (!isAuthenticated) {
      setIsBrowsingAsGuest(false);
    }
  }, [isAuthenticated]);

  // When an action requires auth, return guest to login view
  React.useEffect(() => {
    if (authPromptTrigger && !isAuthenticated) {
      setIsBrowsingAsGuest(false);
      setAuthInitialMode('login');
    }
  }, [authPromptTrigger, isAuthenticated]);

  // Guests cannot access 'perfil' view; redirect immediately to 'explorar'
  React.useEffect(() => {
    if (!isAuthenticated && activeView === 'perfil') {
      setActiveView('explorar');
    }
  }, [isAuthenticated, activeView]);

  // RF-16 & RF-19: Search, Feed Mode & Filter State
  const [feedMode, setFeedMode] = useState<'all' | 'following'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('todo');
  const [selectedSpecificIngredients, setSelectedSpecificIngredients] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('todas');
  const [selectedTags, setSelectedTags] = useState<DietaryTag[]>([]);
  const [selectedDifficulty, setSelectedDifficulty] = useState('todas');
  const [maxTime, setMaxTime] = useState(180);
  const [sortBy, setSortBy] = useState<'popular' | 'recent' | 'time' | 'calories'>('popular');
  const [currentPage, setCurrentPage] = useState(1);

  React.useEffect(() => {
    if (!isAuthenticated && feedMode === 'following') {
      setFeedMode('all');
    }
  }, [isAuthenticated, feedMode]);

  // Reset pagination to page 1 when filters, search, feed mode, or sort change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [feedMode, searchQuery, searchScope, selectedSpecificIngredients, selectedCategory, selectedTags, selectedDifficulty, maxTime, sortBy]);

  // Modals state
  const [selectedRecipeDetail, setSelectedRecipeDetail] = useState<Recipe | null>(null);
  const [selectedUserProfile, setSelectedUserProfile] = useState<UserProfile | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [recipeToEdit, setRecipeToEdit] = useState<Recipe | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  
  // Report modal state
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    type: 'recipe' | 'profile';
    id: string;
    title: string;
  }>({ type: 'recipe', id: '', title: '' });

  // RF-21: Búsqueda de Perfiles por nombre de usuario o alias (@usuario) con normalización insensible a tildes
  const matchedUsers = useMemo(() => {
    const rawQ = searchQuery.trim();
    if (!rawQ) return [];
    const cleanQ = normalizeText(rawQ.replace(/^@/, ''));
    const seen = new Set<string>();
    return allUsers.filter((u) => {
      if (!u?.id || seen.has(u.id)) return false;
      const matchUsername = normalizeText(u.username || '').includes(cleanQ);
      const matchAlias = `@${normalizeText(u.username || '')}`.includes(normalizeText(rawQ));
      const matchName = normalizeText(u.name || '').includes(cleanQ);
      const matchSpecialty = (u.specialties || []).some((s) => normalizeText(s).includes(cleanQ));
      const isMatch = matchUsername || matchAlias || matchName || matchSpecialty;
      if (isMatch) {
        seen.add(u.id);
        return true;
      }
      return false;
    });
  }, [allUsers, searchQuery]);

  // Count active filters
  const activeFilterCount = useMemo(() => {
    let count = selectedTags.length;
    if (selectedCategory !== 'todas') count += 1;
    if (selectedDifficulty !== 'todas') count += 1;
    if (maxTime < 180) count += 1;
    if (searchQuery.trim().length > 0) count += 1;
    if (searchScope !== 'todo') count += 1;
    count += selectedSpecificIngredients.length;
    return count;
  }, [selectedTags, selectedCategory, selectedDifficulty, maxTime, searchQuery, searchScope, selectedSpecificIngredients]);

  const handleClearFilters = () => {
    setSelectedTags([]);
    setSelectedCategory('todas');
    setSelectedDifficulty('todas');
    setMaxTime(180);
    setSearchQuery('');
    setSearchScope('todo');
    setSelectedSpecificIngredients([]);
  };

  // RF-16: Filtrado exhaustivo por palabras clave, ingredientes específicos, título o categoría general
  const filteredRecipesWithMeta = useMemo(() => {
    const list = recipes
      .filter((recipe) => {
        // Explore shows only published recipes; drafts and scheduled recipes live in Mi Perfil
        if (recipe.status !== 'published') {
          return false;
        }

        // RF-19: Feed personalizado de perfiles seguidos
        if (isAuthenticated && feedMode === 'following') {
          if (!(currentUser.followingUserIds || []).includes(recipe.authorId)) {
            return false;
          }
        }

        // RF-16: Búsqueda por palabras clave, ingredientes específicos, título o categoría general
        const matchResult = evaluateRF16Match(
          recipe,
          searchQuery,
          searchScope,
          selectedSpecificIngredients
        );
        if (!matchResult.matches) {
          return false;
        }

        // Category filter
        if (selectedCategory !== 'todas') {
          const def = CATEGORY_DEFINITIONS[selectedCategory];
          const allowedCategories = def ? def.matchesCategories : [selectedCategory];
          if (!allowedCategories.includes(recipe.category)) {
            return false;
          }
        }

        // Dietary tags filter (vegetarian, vegan, celiac, diabetic, keto...)
        if (selectedTags.length > 0) {
          const hasAllTags = selectedTags.every((tag) => (recipe.tags || []).includes(tag));
          if (!hasAllTags) return false;
        }

        // Difficulty filter
        if (selectedDifficulty !== 'todas' && recipe.difficulty !== selectedDifficulty) {
          return false;
        }

        // Time filter (maxTime >= 180 means "Cualquier tiempo" -> no upper bound)
        const totalTime = (recipe.prepTimeMin || 0) + (recipe.cookTimeMin || 0);
        if (maxTime < 180) {
          if (maxTime <= 30 && totalTime > 30) {
            return false;
          }
          if (maxTime > 30 && maxTime <= 60 && (totalTime < 30 || totalTime > 60)) {
            return false;
          }
          if (maxTime > 60 && totalTime <= 60) {
            return false;
          }
        }

        return true;
      })
      .map((recipe) => {
        const matchResult = evaluateRF16Match(
          recipe,
          searchQuery,
          searchScope,
          selectedSpecificIngredients
        );
        return {
          recipe,
          matchReasons: matchResult.matchReasons,
        };
      })
      .sort((a, b) => {
        // Pinned recipes always appear first in the catalog
        const aPinned = a.recipe.isPinned ? 1 : 0;
        const bPinned = b.recipe.isPinned ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;

        if (sortBy === 'popular') return (b.recipe.likesCount || 0) - (a.recipe.likesCount || 0);
        if (sortBy === 'recent') return new Date(b.recipe.createdAt).getTime() - new Date(a.recipe.createdAt).getTime();
        if (sortBy === 'time') return (a.recipe.prepTimeMin + a.recipe.cookTimeMin) - (b.recipe.prepTimeMin + b.recipe.cookTimeMin);
        if (sortBy === 'calories') return (a.recipe.nutrition?.calories ?? 0) - (b.recipe.nutrition?.calories ?? 0);
        return 0;
      });

    // Ensure unique recipe items
    const seenRecipeIds = new Set<string>();
    return list.filter((item) => {
      if (!item.recipe?.id || seenRecipeIds.has(item.recipe.id)) return false;
      seenRecipeIds.add(item.recipe.id);
      return true;
    });
  }, [
    recipes,
    searchQuery,
    searchScope,
    selectedSpecificIngredients,
    selectedCategory,
    selectedTags,
    selectedDifficulty,
    maxTime,
    sortBy,
    currentUser,
    isAuthenticated,
    feedMode,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRecipesWithMeta.length / EXPLORE_ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * EXPLORE_ITEMS_PER_PAGE;
  const endIndex = Math.min(startIndex + EXPLORE_ITEMS_PER_PAGE, filteredRecipesWithMeta.length);
  const paginatedRecipes = useMemo(
    () => filteredRecipesWithMeta.slice(startIndex, startIndex + EXPLORE_ITEMS_PER_PAGE),
    [filteredRecipesWithMeta, startIndex]
  );

  const handleOpenReport = (type: 'recipe' | 'profile', id: string, title: string) => {
    if (!isAuthenticated) {
      setIsBrowsingAsGuest(false);
      setAuthInitialMode('login');
      promptAuthRequired('Debes iniciar sesión para enviar una denuncia.');
      return;
    }
    setReportTarget({ type, id, title });
    setIsReportOpen(true);
  };

  const handleEditRecipe = (recipe: Recipe) => {
    if (!isAuthenticated) {
      setIsBrowsingAsGuest(false);
      setAuthInitialMode('login');
      promptAuthRequired('Debes iniciar sesión para editar recetas.');
      return;
    }
    setRecipeToEdit(recipe);
    setIsEditorOpen(true);
  };

  const handleCreateNewRecipe = () => {
    if (!isAuthenticated) {
      setIsBrowsingAsGuest(false);
      setAuthInitialMode('login');
      promptAuthRequired('Debes iniciar sesión para publicar una receta.');
      return;
    }
    setRecipeToEdit(null);
    setIsEditorOpen(true);
  };

  // If printable recipe is triggered, render full screen print preview!
  if (printableRecipe) {
    return (
      <PrintRecipeView
        recipe={printableRecipe}
        onClose={() => setPrintableRecipe(null)}
      />
    );
  }

  // Gateway: If not authenticated and not browsing as guest, show the Login/Register Page!
  if (!isAuthenticated && !isBrowsingAsGuest) {
    return (
      <>
        <AuthLandingView
          initialTab={authInitialMode}
          onBrowseAsGuest={() => setIsBrowsingAsGuest(true)}
        />
        {toast && (
          <div
            className={`fixed bottom-6 right-6 z-50 max-w-md px-5 py-3 rounded-2xl shadow-2xl border text-xs sm:text-sm font-medium flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-200 ${
              toastVariant === 'warning' || toastVariant === 'error'
                ? 'bg-amber-950 text-amber-100 border-amber-500'
                : 'bg-stone-900 text-white border-stone-700'
            }`}
          >
            {toastVariant === 'warning' || toastVariant === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <CheckCircle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>{toast}</span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F3F3] text-[#333333] flex flex-col justify-between">
      <Navbar
        activeView={activeView}
        setActiveView={setActiveView}
        onOpenCreateRecipe={handleCreateNewRecipe}
        onOpenCart={() => {
          if (!isAuthenticated) {
            setIsBrowsingAsGuest(false);
            setAuthInitialMode('login');
            promptAuthRequired('Inicia sesión para ver tu carrito de compras.');
          } else {
            setIsCartOpen(true);
          }
        }}
        onOpenAuth={(mode) => {
          setAuthInitialMode(mode || 'login');
          if (!isAuthenticated) {
            setIsBrowsingAsGuest(false);
          } else {
            setIsAuthOpen(true);
          }
        }}
        onSelectRecipeById={(recipeId) => {
          const found = recipes.find((r) => r.id === recipeId);
          if (found) {
            setSelectedRecipeDetail(found);
          }
        }}
      />

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-6 sm:py-8 flex-1 w-full">
        <ErrorBoundary>
          {/* VIEW 1: Explorar Recetas (Catálogo con filtros avanzados) */}
        {activeView === 'explorar' && (
          <div className="space-y-6">
            {/* Hero / Title Header from Stitch */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div className="space-y-2">
                <h1 className="font-display text-3xl sm:text-4xl tracking-tight text-[#000000] font-bold">
                  Explorar Recetas de Autor
                </h1>
                <p className="text-sm sm:text-base text-[#333333] max-w-2xl leading-relaxed">
                  Descubre creaciones gastronómicas minuciosamente detalladas por chefs independientes y apasionados del buen comer.
                </p>
              </div>

              {/* Quick Metrics Counter Badge */}
              <div className="flex items-center gap-4 bg-white px-5 py-3 rounded-2xl shadow-sm self-start md:self-auto border border-stone-200/60">
                <div className="w-10 h-10 rounded-xl bg-[#FFDDB9] flex items-center justify-center text-[#835500]">
                  <span className="material-symbols-outlined text-[24px]">soup_kitchen</span>
                </div>
                <div>
                  <span className="block text-xl font-bold text-[#000000] leading-none">
                    {recipes.filter((r) => r.status === 'published').length}
                  </span>
                  <span className="text-xs text-[#333333]">Recetas publicadas</span>
                </div>
              </div>
            </div>

            {/* RF-19: Feed Switcher (Todo vs Siguiendo) */}
            {isAuthenticated && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFeedMode('all')}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    feedMode === 'all'
                      ? 'bg-[#E09F3E] text-white shadow-xs'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  Todas las recetas
                </button>
                <button
                  type="button"
                  onClick={() => setFeedMode('following')}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    feedMode === 'following'
                      ? 'bg-[#835500] text-white shadow-xs'
                      : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">group</span>
                  <span>
                    De chefs que sigues ({currentUser.followingUserIds?.length || 0})
                  </span>
                </button>
              </div>
            )}

            {/* Filter Bar */}
            <RecipeFilterBar
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              searchScope={searchScope}
              setSearchScope={setSearchScope}
              selectedSpecificIngredients={selectedSpecificIngredients}
              setSelectedSpecificIngredients={setSelectedSpecificIngredients}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              selectedTags={selectedTags}
              setSelectedTags={setSelectedTags}
              selectedDifficulty={selectedDifficulty}
              setSelectedDifficulty={setSelectedDifficulty}
              maxTime={maxTime}
              setMaxTime={setMaxTime}
              sortBy={sortBy}
              setSortBy={setSortBy}
              activeFilterCount={activeFilterCount}
              onClearFilters={handleClearFilters}
            />

            {/* RF-21: Perfiles de Usuario Encontrados por Nombre de Usuario o Alias */}
            {matchedUsers.length > 0 && (
              <div className="bg-white rounded-3xl p-5 sm:p-6 border border-[#E09F3E]/40 shadow-[0_4px_24px_-4px_rgba(197,130,38,0.12)] space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="p-2 rounded-2xl bg-[#FFDDB9] text-[#835500] flex items-center justify-center">
                      <span className="material-symbols-outlined text-[22px]">person_search</span>
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-sm sm:text-base text-stone-900 font-display">
                          Perfiles encontrados ({matchedUsers.length})
                        </h3>
                      </div>
                      <p className="text-xs text-stone-500">
                        Búsqueda de usuarios por alias (@{searchQuery.replace(/^@/, '')}) o nombre
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-[#835500] font-semibold hidden sm:inline">
                    Haz clic en "Entrar al perfil" para ver su biografía y recetas
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {matchedUsers.map((user, idx) => {
                    const isFollowing = (currentUser.followingUserIds || []).includes(user.id);
                    const userRecipeCount = recipes.filter(
                      (r) => r.authorId === user.id && r.status === 'published'
                    ).length;

                    return (
                      <div
                        key={user.id ? `${user.id}-${idx}` : `user-${idx}`}
                        className="p-4 rounded-2xl bg-stone-50 hover:bg-[#FFFDF9] border border-stone-200 hover:border-[#E09F3E] transition-all flex flex-col justify-between gap-3 group shadow-2xs"
                      >
                        <div
                          className="flex items-center gap-3 cursor-pointer"
                          onClick={() => setSelectedUserProfile(user)}
                        >
                          <img
                            src={user.avatar}
                            alt={user.name}
                            className="w-13 h-13 rounded-full object-cover ring-2 ring-[#E09F3E]/40 group-hover:scale-105 transition-transform shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <h4 className="font-bold text-sm text-stone-900 truncate group-hover:text-[#835500] transition-colors">
                                {user.name}
                              </h4>
                              <span
                                className="material-symbols-outlined text-[#835500] text-[16px] shrink-0"
                                style={{ fontVariationSettings: "'FILL' 1" }}
                              >
                                verified
                              </span>
                            </div>
                            <p className="text-xs font-bold text-[#865300] truncate">
                              @{user.username}
                            </p>
                            <div className="flex items-center gap-2 text-[11px] text-stone-500 mt-0.5">
                              <span className="capitalize">{user.role}</span>
                              <span>•</span>
                              <span>{userRecipeCount} recetas</span>
                            </div>
                          </div>
                        </div>

                        {user.bio && (
                          <p className="text-xs text-stone-600 line-clamp-2">
                            {user.bio}
                          </p>
                        )}

                        <div className="flex items-center justify-between pt-2.5 border-t border-stone-200/60 gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedUserProfile(user)}
                            className="inline-flex items-center gap-1.5 bg-[#835500] hover:bg-[#5A3900] text-white text-xs font-bold px-3.5 py-1.5 rounded-full shadow-xs transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">account_circle</span>
                            <span>Entrar al perfil</span>
                          </button>

                          {user.id !== currentUser.id ? (
                            <button
                              type="button"
                              onClick={() => followUserToggle(user.id)}
                              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                                isFollowing
                                  ? 'bg-stone-200 text-stone-800 hover:bg-stone-300'
                                  : 'bg-[#FFDDB9] text-[#714500] hover:bg-[#E09F3E] hover:text-white'
                              }`}
                            >
                              {isFollowing ? 'Siguiendo' : '+ Seguir'}
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-stone-400">Tu cuenta</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recipe Grid */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-stone-600 uppercase tracking-wider">
                  Catálogo Gastronómico ({filteredRecipesWithMeta.length} recetas disponibles)
                </h2>
                {activeFilterCount > 0 && (
                  <button
                    onClick={handleClearFilters}
                    className="text-xs text-[#835500] hover:underline font-semibold cursor-pointer"
                  >
                    Restablecer filtros
                  </button>
                )}
              </div>

              {filteredRecipesWithMeta.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-stone-200/90 space-y-3">
                  <span className="material-symbols-outlined text-[48px] text-stone-300">
                    {feedMode === 'following' ? 'group' : 'search_off'}
                  </span>
                  <h3 className="font-bold text-stone-800 text-base">
                    {feedMode === 'following'
                      ? 'Aún no hay recetas en tu feed de seguidos'
                      : searchQuery.trim() || selectedSpecificIngredients.length > 0
                      ? 'No se encontraron recetas con el criterio actual'
                      : recipes.filter((r) => r.status === 'published').length === 0
                      ? 'Todavía no hay recetas publicadas'
                      : 'No se encontraron recetas con los filtros seleccionados'}
                  </h3>
                  <p className="text-xs text-stone-500 max-w-md mx-auto">
                    {feedMode === 'following'
                      ? 'Sigue a otros cocineros desde sus recetas o el buscador de perfiles para ver sus novedades aquí.'
                      : searchQuery.trim() || selectedSpecificIngredients.length > 0
                      ? 'Prueba cambiando el alcance de búsqueda (Todo, Título, Ingredientes, Palabras clave, Categoría), quitando ingredientes específicos o buscando usuarios por alias (@usuario).'
                      : recipes.filter((r) => r.status === 'published').length === 0
                      ? 'Crea y publica la primera receta de la comunidad para empezar.'
                      : 'Prueba ajustando los filtros dietéticos, ampliando el tiempo de cocción o limpiando los filtros.'}
                  </p>
                  {feedMode === 'following' ? (
                    <button
                      onClick={() => setFeedMode('all')}
                      className="mt-2 px-5 py-2 bg-[#E09F3E] text-white rounded-full text-xs font-bold transition-colors cursor-pointer"
                    >
                      Ver todas las recetas
                    </button>
                  ) : recipes.filter((r) => r.status === 'published').length === 0 ? (
                    <button
                      onClick={handleCreateNewRecipe}
                      className="mt-2 px-5 py-2 bg-[#E09F3E] text-white rounded-full text-xs font-bold transition-colors cursor-pointer"
                    >
                      Publicar primera receta
                    </button>
                  ) : (
                    <button
                      onClick={handleClearFilters}
                      className="mt-2 px-5 py-2 bg-[#E09F3E] text-white rounded-full text-xs font-bold transition-colors cursor-pointer"
                    >
                      Limpiar todos los filtros
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {paginatedRecipes.map((item, idx) => (
                    <RecipeCard
                      key={item.recipe.id ? `${item.recipe.id}-${idx}` : `recipe-${idx}`}
                      recipe={item.recipe}
                      onOpenDetail={(r) => setSelectedRecipeDetail(r)}
                      onOpenReport={(r) => handleOpenReport('recipe', r.id, r.title)}
                      onEditRecipe={handleEditRecipe}
                      searchMatchReasons={item.matchReasons}
                    />
                  ))}
                </div>
              )}

              {/* Bottom Pagination Controls */}
              <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 py-6 border-t border-stone-200/60">
                <div className="flex items-center gap-2 text-[#333333] text-xs sm:text-sm">
                  <span>
                    Mostrando{' '}
                    <strong>
                      {filteredRecipesWithMeta.length === 0 ? 0 : startIndex + 1} - {endIndex}
                    </strong>{' '}
                    de <strong>{filteredRecipesWithMeta.length}</strong> recetas
                  </span>
                </div>

                {totalPages > 1 ? (
                  <div className="flex items-center gap-1.5 flex-wrap justify-center">
                    <button
                      type="button"
                      disabled={safePage === 1}
                      onClick={() => {
                        setCurrentPage((p) => Math.max(1, p - 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="px-3.5 py-1.5 rounded-full text-xs font-bold border border-stone-300 bg-white text-stone-700 hover:bg-[#FFDDB9]/50 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      Anterior
                    </button>

                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => {
                          setCurrentPage(pageNum);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`w-8 h-8 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                          pageNum === safePage
                            ? 'bg-[#E09F3E] text-white shadow-xs'
                            : 'bg-white border border-stone-300 text-stone-700 hover:bg-[#FFDDB9]/50'
                        }`}
                      >
                        {pageNum}
                      </button>
                    ))}

                    <button
                      type="button"
                      disabled={safePage === totalPages}
                      onClick={() => {
                        setCurrentPage((p) => Math.min(totalPages, p + 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="px-3.5 py-1.5 rounded-full text-xs font-bold border border-stone-300 bg-white text-stone-700 hover:bg-[#FFDDB9]/50 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      Siguiente
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#714500] font-semibold">Gusto • Cocina de Autor</span>
                  </div>
                )}
              </div>

              {/* Subtle PWA Download Banner at bottom of Explorar */}
              <PWAInstallBanner />
            </div>
          </div>
        )}

        {/* VIEW 2: Recetas Destacadas */}
        {activeView === 'destacadas' && (
          <FeaturedRecipesPanel
            onOpenDetail={(r) => setSelectedRecipeDetail(r)}
            onCreateRecipe={handleCreateNewRecipe}
          />
        )}

        {/* VIEW 3: Sistema de Foros de la Comunidad */}
        {activeView === 'foro' && (
          <CommunityForumView />
        )}

        {/* VIEW 4: Comparador de Recetas */}
        {activeView === 'comparar' && (
          <RecipeCompareView
            onOpenDetail={(r) => setSelectedRecipeDetail(r)}
            onExploreMore={() => setActiveView('explorar')}
          />
        )}

        {/* VIEW 5: Mi Perfil Personal (Solo usuarios autenticados) */}
        {activeView === 'perfil' && isAuthenticated && (
          <UserProfileView
            onOpenDetail={(r) => setSelectedRecipeDetail(r)}
            onOpenReport={handleOpenReport}
            onEditRecipe={handleEditRecipe}
            onCreateRecipe={handleCreateNewRecipe}
            onViewUserProfile={(u) => setSelectedUserProfile(u)}
          />
        )}

        {/* VIEW 6: Panel de Moderación (Solo Administradores) */}
        {activeView === 'moderacion' && (
          currentUser.role === 'admin' ? (
            <ModerationAdminPanel onOpenDetail={(r) => setSelectedRecipeDetail(r)} />
          ) : (
            <div className="bg-white rounded-3xl p-12 text-center border border-stone-200/90 space-y-4 max-w-lg mx-auto my-12 shadow-sm">
              <div className="w-16 h-16 rounded-full bg-red-100 text-red-600 mx-auto flex items-center justify-center">
                <span className="material-symbols-outlined text-[32px]">shield_person</span>
              </div>
              <h2 className="font-bold text-stone-900 text-xl font-display">Acceso Restringido</h2>
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                El panel de moderación está reservado exclusivamente para cuentas con rol de <strong>Administrador</strong>. Los editores y usuarios estándar no tienen acceso a esta sección.
              </p>
              <button
                type="button"
                onClick={() => setActiveView('explorar')}
                className="mt-3 px-5 py-2 bg-[#835500] hover:bg-[#5a3900] text-white rounded-full text-xs font-bold transition-colors cursor-pointer"
              >
                Volver a Explorar
              </button>
            </div>
          )
        )}
        </ErrorBoundary>
      </main>

      {/* Footer from Stitch */}
      <footer className="w-full bg-[#F6F3F2] border-t border-stone-200/80 py-10 mt-16">
        <div className="w-full max-w-7xl mx-auto px-6 lg:px-12 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="material-symbols-outlined text-[#835500] text-[28px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                room_service
              </span>
              <h2 className="font-display text-xl font-bold text-[#000000] tracking-tight">Gusto</h2>
            </div>
            <p className="text-xs text-[#333333] mt-1">
              Sistema integral de gestión de recetas & Comunidad gastronómica
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-[#514536]">Plataforma Gastronómica de Recetas</span>
            {currentUser.role === 'admin' && (
              <button
                onClick={() => setActiveView('moderacion')}
                className="inline-flex items-center gap-1.5 text-xs text-[#333333] hover:text-[#000000] font-medium transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[#835500] text-[18px]">verified_user</span>
                <span>Panel de moderación</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Modals and Drawers wrapped in ErrorBoundary */}
      <ErrorBoundary>
        <RecipeDetailModal
          recipe={recipes.find((r) => r.id === selectedRecipeDetail?.id) || selectedRecipeDetail}
          onClose={() => setSelectedRecipeDetail(null)}
          onEditRecipe={handleEditRecipe}
          onOpenReport={(r) => handleOpenReport('recipe', r.id, r.title)}
          onOpenUserProfile={(u) => setSelectedUserProfile(u)}
        />

        <PublicProfileModal
          user={allUsers.find((u) => u.id === selectedUserProfile?.id) || selectedUserProfile}
          onClose={() => setSelectedUserProfile(null)}
          onOpenRecipeDetail={(r) => setSelectedRecipeDetail(r)}
          onOpenReport={handleOpenReport}
        />

        <RecipeEditorModal
          key={recipeToEdit?.id ? `edit-${recipeToEdit.id}` : 'new-recipe'}
          isOpen={isEditorOpen}
          onClose={() => {
            setIsEditorOpen(false);
            setRecipeToEdit(null);
          }}
          recipeToEdit={recipeToEdit}
        />
      </ErrorBoundary>

      <ShoppingCartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
      />

      <AuthModals
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        initialMode={authInitialMode}
      />

      <ReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        targetType={reportTarget.type}
        targetId={reportTarget.id}
        targetTitle={reportTarget.title}
      />

      <ConfirmDownloadRecipeModal
        isOpen={!!recipeToConfirmDownload}
        recipe={recipeToConfirmDownload}
        onConfirm={() => executeDownloadRecipePdf()}
        onCancel={() => setRecipeToConfirmDownload(null)}
      />

      {/* Toast Notification Popup */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 max-w-md px-5 py-3 rounded-2xl shadow-2xl border text-xs sm:text-sm font-medium flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-200 ${
            toastVariant === 'warning' || toastVariant === 'error'
              ? 'bg-amber-950 text-amber-100 border-amber-500'
              : 'bg-stone-900 text-white border-stone-700'
          }`}
        >
          {toastVariant === 'warning' || toastVariant === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <CheckCircle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppContent />
      <OfflineIndicator />
    </AppProvider>
  );
}
