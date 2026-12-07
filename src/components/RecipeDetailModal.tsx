import React, { useState, useEffect } from 'react';
import { Recipe, RecipeComment, UserProfile } from '../types';
import { useApp } from '../context/AppContext';
import { ConfirmDeleteRecipeModal } from './ConfirmDeleteRecipeModal';
import {
  ARGENTINA_ZONES,
  ASSOCIATED_ECOMMERCE_STORES,
  getAssociatedStoreSearchUrl,
  normalizeZone,
  parseFlexibleTimestampMs,
  resolveIngredientStock,
  toLocalDateTimeInputValue,
} from '../utils/storeInventoryUtils';
import {
  X,
  Clock,
  Users,
  Flame,
  ThumbsUp,
  ThumbsDown,
  Bookmark,
  Scale,
  ShoppingCart,
  Printer,
  Download,
  Share2,
  Trash2,
  Edit3,
  AlertTriangle,
  Flag,
  UserPlus,
  UserCheck,
  CheckCircle,
  Video,
  ExternalLink,
  MessageSquare,
  Sparkles,
  Store,
  Check,
  Calendar,
  MapPin,
  RefreshCw,
  Pin
} from 'lucide-react';

interface RecipeDetailModalProps {
  recipe: Recipe | null;
  onClose: () => void;
  onEditRecipe: (recipe: Recipe) => void;
  onOpenReport: (recipe: Recipe) => void;
  onOpenUserProfile?: (user: UserProfile) => void;
}

export const RecipeDetailModal: React.FC<RecipeDetailModalProps> = ({
  recipe: initialRecipe,
  onClose,
  onEditRecipe,
  onOpenReport,
  onOpenUserProfile,
}) => {
  const {
    recipes,
    currentUser,
    allUsers,
    toggleLikeRecipe,
    toggleDislikeRecipe,
    togglePinRecipe,
    toggleProfilePinRecipe,
    toggleWishlist,
    comparingRecipeIds,
    toggleCompareRecipe,
    deleteRecipe,
    addRecipeIngredientsToCart,
    storeInventory,
    verifyRecipeIngredientsStock,
    updateUserLocation,
    comments,
    addComment,
    editComment,
    deleteComment,
    toggleCommentVote,
    followUserToggle,
    setPrintableRecipe,
    exportRecipePdf,
    exportRecipeJson,
    exportRecipeText,
    publishScheduledNow,
    changeRecipeStatus,
    showToast,
    isAuthenticated,
    promptAuthRequired
  } = useApp();

  const [commentText, setCommentText] = useState('');
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [selectedIngredientIds, setSelectedIngredientIds] = useState<string[]>([]);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [activeZone, setActiveZone] = useState<string>(() => normalizeZone(currentUser.location));
  const [isVerifyingStock, setIsVerifyingStock] = useState(false);
  const [inlineScheduledDate, setInlineScheduledDate] = useState(() => {
    return toLocalDateTimeInputValue(Date.now() + 5 * 60 * 1000);
  });

  const formatScheduledDate = (dateStr?: string | null): string => {
    if (!dateStr) return 'Fecha pendiente';
    try {
      const ms = parseFlexibleTimestampMs(dateStr);
      if (ms === null) return 'Fecha pendiente';
      const d = new Date(ms);
      return d.toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return 'Fecha pendiente';
    }
  };

  useEffect(() => {
    if (!initialRecipe) return;
    setActiveZone(normalizeZone(currentUser.location));
    if (initialRecipe.scheduledPublishDate) {
      setInlineScheduledDate(toLocalDateTimeInputValue(initialRecipe.scheduledPublishDate));
    } else {
      setInlineScheduledDate(toLocalDateTimeInputValue(Date.now() + 5 * 60 * 1000));
    }
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [initialRecipe, currentUser.location]);

  if (!initialRecipe) return null;
  const recipe = recipes.find((r) => r.id === initialRecipe.id) || initialRecipe;

  const isAuthor = recipe.authorId === currentUser.id;
  const isCoAuthor = Boolean(
    recipe.coAuthors &&
      recipe.coAuthors.some(
        (ca) =>
          ca.toLowerCase().includes((currentUser?.name || '').toLowerCase()) ||
          ca.toLowerCase().includes((currentUser?.username || '').toLowerCase()) ||
          (ca.startsWith('@') && ca.slice(1).toLowerCase() === (currentUser?.username || '').toLowerCase())
      )
  );
  const isStaff = currentUser?.role === 'editor' || currentUser?.role === 'admin';
  const canEdit = isAuthor || isCoAuthor || isStaff;
  const canDelete = isAuthor || isStaff;
  const isFollowingAuthor = (currentUser?.followingUserIds || []).includes(recipe.authorId);
  const isLiked = (recipe.likedUserIds || []).includes(currentUser?.id);
  const isDisliked = (recipe.dislikedUserIds || []).includes(currentUser?.id);
  const isInWishlist = (currentUser?.wishlistRecipeIds || []).includes(recipe.id);
  const isComparing = (comparingRecipeIds || []).includes(recipe.id);
  const isProfilePinned = (
    currentUser?.pinnedProfileRecipeIds ||
    (currentUser?.pinnedRecipeId ? [currentUser.pinnedRecipeId] : [])
  ).includes(recipe.id);

  const recipeComments = comments.filter((c) => c.recipeId === recipe.id);
  const rootComments = recipeComments.filter((c) => !c.parentCommentId);

  const handleToggleIngredientSelect = (id: string) => {
    setSelectedIngredientIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSelectAllIngredients = () => {
    if (selectedIngredientIds.length === recipe.ingredients.length) {
      setSelectedIngredientIds([]);
    } else {
      setSelectedIngredientIds(recipe.ingredients.map((i) => i.id));
    }
  };

  const handleAddSelectedToCart = () => {
    if (!isAuthenticated) {
      promptAuthRequired('Debes iniciar sesión para agregar ingredientes al carrito de compras.');
      return;
    }
    const ids = selectedIngredientIds.length > 0 ? selectedIngredientIds : undefined;
    addRecipeIngredientsToCart(recipe, ids);
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      promptAuthRequired('Debes iniciar sesión para publicar un comentario.');
      return;
    }
    if (!commentText.trim()) return;
    addComment(recipe.id, commentText);
    setCommentText('');
  };

  const handleReplySubmit = (parentId: string) => {
    if (!isAuthenticated) {
      promptAuthRequired('Debes iniciar sesión para responder a este comentario.');
      return;
    }
    if (!replyText.trim()) return;
    addComment(recipe.id, replyText, parentId);
    setReplyText('');
    setReplyingToId(null);
  };

  const toggleStepDone = (stepNum: number) => {
    setCompletedSteps((prev) =>
      prev.includes(stepNum) ? prev.filter((s) => s !== stepNum) : [...prev, stepNum]
    );
  };

  const handleDelete = () => {
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = () => {
    const success = deleteRecipe(recipe.id);
    setIsDeleteModalOpen(false);
    if (success) {
      onClose();
    }
  };

  const resolvedIngredients = recipe.ingredients.map((ing) => ({
    ing,
    stock: resolveIngredientStock(ing, activeZone, storeInventory),
  }));

  const totalIngredientsCost = resolvedIngredients.reduce(
    (acc, item) => acc + item.stock.unitPriceArs,
    0
  );

  const handleZoneChange = (zone: string) => {
    const normalized = normalizeZone(zone);
    setActiveZone(normalized);
    if (isAuthenticated) {
      updateUserLocation(normalized);
    }
  };

  const handleVerifyStockClick = async () => {
    if (isVerifyingStock) return;
    setIsVerifyingStock(true);
    try {
      await verifyRecipeIngredientsStock(recipe, activeZone);
    } finally {
      setIsVerifyingStock(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-xs overflow-hidden cursor-default"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-4xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200 overflow-hidden my-auto max-h-[92vh] flex flex-col cursor-default"
      >
        {/* Top Header Bar */}
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-md px-3 sm:px-6 py-3 border-b border-stone-200 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-semibold text-stone-500 uppercase tracking-wider min-w-0 truncate">
            <span className="truncate">{recipe.category}</span>
            <span className="shrink-0">•</span>
            <span className="capitalize shrink-0">{recipe.difficulty}</span>
            {recipe.status === 'scheduled' && (
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-300 shrink-0">
                Programada
              </span>
            )}
            {recipe.status === 'draft' && (
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-stone-100 text-stone-800 border border-stone-300 shrink-0">
                Borrador
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 sm:gap-2 shrink-0">
            {isAuthor && recipe.status === 'published' && (
              <button
                type="button"
                onClick={() => toggleProfilePinRecipe(recipe.id)}
                title={
                  isProfilePinned
                    ? 'Fijada en tu perfil personal (clic para desfijar)'
                    : 'Fijar receta en la parte superior de tu perfil personal'
                }
                className={`px-2.5 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 text-xs font-bold ${
                  isProfilePinned
                    ? 'bg-[#835500] text-white shadow-xs'
                    : 'bg-amber-50 text-[#835500] hover:bg-amber-100 border border-amber-200'
                }`}
              >
                <Pin className={`w-3.5 h-3.5 ${isProfilePinned ? 'fill-current' : ''}`} />
                <span className="hidden sm:inline">{isProfilePinned ? 'Fijada en perfil' : 'Fijar en perfil'}</span>
              </button>
            )}

            {isStaff && (
              <button
                type="button"
                onClick={() => togglePinRecipe(recipe.id)}
                title={recipe.isPinned ? 'Desfijar del catálogo' : 'Fijar receta al inicio del catálogo (máx. 3)'}
                className={`p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer ${
                  recipe.isPinned ? 'bg-[#E09F3E] text-white' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Pin className={`w-4 h-4 ${recipe.isPinned ? 'fill-current' : ''}`} />
              </button>
            )}

            <button
              onClick={() => {
                if (!isAuthenticated) {
                  promptAuthRequired('Debes iniciar sesión para guardar recetas en tu lista de deseos.');
                  return;
                }
                toggleWishlist(recipe.id);
              }}
              title={isInWishlist ? 'Quitar de lista de deseos' : 'Guardar en deseos'}
              className={`p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer ${
                isInWishlist ? 'bg-amber-100 text-amber-800' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isInWishlist ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={() => toggleCompareRecipe(recipe.id)}
              title={isComparing ? 'Remover de comparación' : 'Comparar receta'}
              className={`hidden sm:inline-flex p-2 rounded-xl transition-colors cursor-pointer ${
                isComparing ? 'bg-sky-100 text-sky-800' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <Scale className="w-4 h-4" />
            </button>

            <button
              onClick={() => setPrintableRecipe(recipe)}
              title="Vista de impresión limpia"
              className="hidden sm:inline-flex p-2 text-stone-600 hover:bg-stone-100 rounded-xl transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
            </button>

            <button
              onClick={() => setIsDownloadModalOpen(true)}
              title="Descargar receta en formato PDF (Lectura rápida)"
              className="p-1.5 sm:p-2 text-stone-600 hover:bg-stone-100 rounded-xl transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>

            {canEdit && (
              <button
                onClick={() => {
                  onClose();
                  onEditRecipe(recipe);
                }}
                title="Editar receta"
                className="p-1.5 sm:p-2 text-amber-700 hover:bg-amber-50 rounded-xl transition-colors cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            )}

            {canDelete && (
              <button
                onClick={handleDelete}
                title="Eliminar receta"
                className="p-1.5 sm:p-2 text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={() => {
                if (!isAuthenticated) {
                  promptAuthRequired('Debes iniciar sesión para denunciar una receta.');
                  return;
                }
                onOpenReport(recipe);
              }}
              title="Denunciar receta"
              className="p-1.5 sm:p-2 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
            >
              <Flag className="w-4 h-4" />
            </button>

            <button
              onClick={onClose}
              className="p-1.5 sm:p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-xl transition-colors ml-0.5 sm:ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="overflow-y-auto overflow-x-hidden p-4 sm:p-8 space-y-6 sm:space-y-8 min-w-0">
          {/* Hero Section (bounded strictly to modal width on mobile) */}
          <div className="relative w-full h-56 sm:h-72 md:h-80 rounded-2xl sm:rounded-3xl overflow-hidden bg-stone-900 shadow-md">
            <img
              src={recipe.coverImage}
              alt={recipe.title}
              className="w-full h-full object-cover opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/45 to-transparent flex flex-col justify-end p-4 sm:p-6 text-white">
              <div className="flex flex-wrap gap-1.5 sm:gap-2 mb-1.5 sm:mb-2">
                {(recipe.tags || []).map((tag) => (
                  <span
                    key={tag}
                    className="px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-xs font-semibold bg-white/20 backdrop-blur-md uppercase tracking-wider text-amber-200 border border-white/20"
                  >
                    {tag.replace('_', ' ')}
                  </span>
                ))}
              </div>
              <h1 className="text-xl sm:text-3xl md:text-4xl font-bold font-serif-display leading-tight mb-1.5 sm:mb-2">
                {recipe.title}
              </h1>
              <p className="text-stone-200 text-xs sm:text-sm max-w-2xl leading-relaxed line-clamp-2 sm:line-clamp-3">
                {recipe.description}
              </p>
            </div>
          </div>

          {/* Interactive Publication Status Control (Allows changing to published, draft, or scheduled without closing recipe) */}
          {canEdit ? (
            <div className="bg-amber-50/70 border border-amber-200/90 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-2xl bg-amber-500/20 text-[#835500] flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[24px]">
                      {recipe.status === 'published'
                        ? 'check_circle'
                        : recipe.status === 'scheduled'
                        ? 'schedule'
                        : 'save'}
                    </span>
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-stone-900">
                        Estado de Publicación:
                      </h4>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          recipe.status === 'published'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : recipe.status === 'scheduled'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-stone-200 text-stone-800 border border-stone-300'
                        }`}
                      >
                        {recipe.status === 'published'
                          ? 'Publicada'
                          : recipe.status === 'scheduled'
                          ? 'Programada'
                          : 'Borrador'}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 mt-0.5">
                      {recipe.status === 'published' && 'Visible de inmediato para toda la comunidad culinaria.'}
                      {recipe.status === 'draft' && 'Privado: solo visible para ti en tu perfil personal.'}
                      {recipe.status === 'scheduled' &&
                        `Se publicará automáticamente el ${formatScheduledDate(recipe.scheduledPublishDate)}.`}
                    </p>
                  </div>
                </div>

                {/* Quick Status Buttons */}
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  {recipe.status !== 'published' && (
                    <button
                      type="button"
                      onClick={() => {
                        changeRecipeStatus(recipe.id, 'published');
                        setShowDatePicker(false);
                      }}
                      className="px-3.5 py-1.5 bg-[#E09F3E] hover:bg-[#835500] text-white rounded-full text-xs font-bold transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[16px]">schedule_send</span>
                      <span>Publicar ahora</span>
                    </button>
                  )}

                  {recipe.status !== 'draft' && (
                    <button
                      type="button"
                      onClick={() => {
                        changeRecipeStatus(recipe.id, 'draft');
                        setShowDatePicker(false);
                      }}
                      className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-full text-xs font-semibold transition-colors cursor-pointer border border-stone-300 flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[16px]">save</span>
                      <span>Guardar en borrador</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowDatePicker(!showDatePicker)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border flex items-center gap-1 ${
                      showDatePicker || recipe.status === 'scheduled'
                        ? 'bg-amber-100 border-amber-400 text-amber-900 font-bold'
                        : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">event</span>
                    <span>{recipe.status === 'scheduled' ? 'Modificar fecha' : 'Programar receta'}</span>
                  </button>
                </div>
              </div>

              {/* Inline Schedule Date Picker */}
              {showDatePicker && (
                <div className="w-full mt-3 p-4 bg-white rounded-2xl border border-amber-300 shadow-xs space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full md:w-auto">
                      <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5 shrink-0">
                        <span className="material-symbols-outlined text-amber-600 text-[18px]">calendar_clock</span>
                        Fecha y hora de publicación:
                      </span>
                      <input
                        type="datetime-local"
                        min={toLocalDateTimeInputValue(Date.now() + 60000)}
                        value={inlineScheduledDate}
                        onChange={(e) => setInlineScheduledDate(e.target.value)}
                        className="w-full sm:w-auto px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-800 focus:ring-2 focus:ring-[#E09F3E] outline-hidden bg-white shadow-2xs"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2 w-full md:w-auto pt-2 md:pt-0 border-t md:border-t-0 border-stone-100">
                      <button
                        type="button"
                        onClick={() => setShowDatePicker(false)}
                        className="px-3.5 py-2 text-xs text-stone-500 hover:text-stone-800 font-semibold cursor-pointer rounded-xl hover:bg-stone-100 transition-colors"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const ms = parseFlexibleTimestampMs(inlineScheduledDate);
                          if (ms === null || ms <= Date.now()) {
                            showToast('Selecciona una fecha y hora futura válida para programar.', 'warning');
                            return;
                          }
                          changeRecipeStatus(recipe.id, 'scheduled', inlineScheduledDate);
                          setShowDatePicker(false);
                        }}
                        className="px-4 py-2 bg-[#E09F3E] hover:bg-[#835500] text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px]">event_available</span>
                        <span>Confirmar Programación</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            recipe.status === 'scheduled' && (
              <div className="bg-amber-50 border-2 border-amber-300/80 rounded-3xl p-4 sm:p-5 flex items-center gap-3 shadow-xs">
                <span className="w-10 h-10 rounded-2xl bg-amber-500/20 text-[#835500] flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[24px]">schedule</span>
                </span>
                <div>
                  <h4 className="text-sm font-bold text-stone-900">
                    Receta programada para publicación
                  </h4>
                  <p className="text-xs text-stone-600">
                    Se publicará automáticamente el {formatScheduledDate(recipe.scheduledPublishDate)}.
                  </p>
                </div>
              </div>
            )
          )}

          {/* Author, Co-authors & Follow bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-3xl bg-[#FFDDB9]/30 border border-[#E09F3E]/30">
            {(() => {
              const authorUser = allUsers.find((u) => u.id === recipe.authorId);
              return (
                <div
                  className={`flex items-center gap-3 min-w-0 ${onOpenUserProfile && authorUser ? 'cursor-pointer group' : ''}`}
                  onClick={() => {
                    if (onOpenUserProfile && authorUser) {
                      onOpenUserProfile(authorUser);
                    }
                  }}
                  title={authorUser ? `Ver perfil público de @${authorUser.username}` : undefined}
                >
                  <img
                    src={recipe.authorAvatar}
                    alt={recipe.authorName}
                    className="w-12 h-12 rounded-full object-cover border-2 border-[#E09F3E] group-hover:scale-105 transition-transform shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-bold text-stone-900 text-base group-hover:text-[#835500] transition-colors truncate">
                        {recipe.authorName}
                      </span>
                      {authorUser && (
                        <span className="text-xs text-[#865300] font-semibold">
                          @{authorUser.username}
                        </span>
                      )}
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#FFDDB9] text-[#714500] font-bold">
                        Autor
                      </span>
                    </div>
                    {recipe.coAuthors.length > 0 && (
                      <div className="text-xs text-stone-600 mt-0.5">
                        Co-autoría con: <span className="font-semibold text-stone-800">{recipe.coAuthors.join(', ')}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center gap-3">
              {recipe.authorId !== currentUser.id && (
                <button
                  onClick={() => {
                    if (!isAuthenticated) {
                      promptAuthRequired('Debes iniciar sesión para seguir a otros cocineros.');
                      return;
                    }
                    followUserToggle(recipe.authorId);
                  }}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    isFollowingAuthor
                      ? 'bg-stone-200 text-stone-800 hover:bg-stone-300'
                      : 'bg-[#835500] text-white hover:bg-[#865300] shadow-xs'
                  }`}
                >
                  {isFollowingAuthor ? (
                    <>
                      <UserCheck className="w-3.5 h-3.5" />
                      Siguiendo
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" />
                      Seguir Chef
                    </>
                  )}
                </button>
              )}

              {/* Likes / Dislikes buttons */}
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-stone-200">
                <button
                  onClick={() => toggleLikeRecipe(recipe.id)}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    isLiked
                      ? 'bg-amber-100 text-amber-900'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  <ThumbsUp className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                  <span>{recipe.likesCount}</span>
                </button>
                <div className="h-4 w-px bg-stone-200" />
                <button
                  onClick={() => toggleDislikeRecipe(recipe.id)}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    isDisliked
                      ? 'bg-rose-100 text-rose-900'
                      : 'text-stone-400 hover:bg-stone-100'
                  }`}
                >
                  <ThumbsDown className={`w-3.5 h-3.5 ${isDisliked ? 'fill-current' : ''}`} />
                  <span>{recipe.dislikesCount}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Metrics Bar & Nutrition */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-center gap-3">
              <Clock className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-stone-500 uppercase">Tiempo Total</div>
                <div className="text-sm font-bold text-stone-900">
                  {recipe.prepTimeMin + recipe.cookTimeMin} min
                </div>
                <div className="text-[10px] text-stone-500">
                  Prep: {recipe.prepTimeMin}m | Cocción: {recipe.cookTimeMin}m
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-center gap-3">
              <Users className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-stone-500 uppercase">Raciones</div>
                <div className="text-sm font-bold text-stone-900">{recipe.servings} porciones</div>
                <div className="text-[10px] text-stone-500">Ajustable en cocina</div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-center gap-3">
              <Flame className="w-5 h-5 text-orange-600 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-stone-500 uppercase">Calorías / Porción</div>
                <div className="text-sm font-bold text-stone-900">{recipe.nutrition?.calories ?? 0} kcal</div>
                <div className="text-[10px] text-stone-500">
                  P: {recipe.nutrition?.proteinG ?? 0}g | C: {recipe.nutrition?.carbsG ?? 0}g
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200/80 flex items-center gap-3">
              <Store className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold text-stone-500 uppercase">Costo Estimado</div>
                <div className="text-sm font-bold text-emerald-700">~$ {totalIngredientsCost.toLocaleString('es-AR')}</div>
                <div className="text-[10px] text-stone-500">Supermercados locales</div>
              </div>
            </div>
          </div>

          {/* Video Player if present */}
          {recipe.videoUrl && (
            <div className="p-4 rounded-2xl bg-stone-900 text-white space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
                  <Video className="w-5 h-5" />
                  Video Explicativo del Paso a Paso
                </div>
                <a
                  href={recipe.videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-stone-400 hover:text-white flex items-center gap-1 underline"
                >
                  Abrir enlace externo <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black/50 flex items-center justify-center border border-stone-800">
                <iframe
                  src={
                    recipe.videoUrl.includes('youtube.com/watch?v=')
                      ? recipe.videoUrl.replace('watch?v=', 'embed/')
                      : recipe.videoUrl
                  }
                  title={recipe.title}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </div>
          )}

          {/* Two-Column Grid: Ingredients & Steps */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Ingredients Left Column (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-lg text-stone-900">Ingredientes</h3>
                  <p className="text-xs text-stone-500">
                    Stock en tiempo real por ubicación
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSelectAllIngredients}
                  className="text-xs text-amber-700 hover:underline font-semibold shrink-0 cursor-pointer"
                >
                  {selectedIngredientIds.length === recipe.ingredients.length ? 'Deseleccionar' : 'Marcar todos'}
                </button>
              </div>

              {/* RF-25: Location selector & live stock verifier */}
              <div className="p-3 rounded-2xl bg-[#FFF9F0] border border-amber-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-[#835500] flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#E09F3E]" />
                    <span>Tu Zona:</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleVerifyStockClick}
                    disabled={isVerifyingStock || recipe.ingredients.length === 0}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#835500] bg-white hover:bg-amber-100 px-2.5 py-1 rounded-full border border-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${isVerifyingStock ? 'animate-spin' : ''}`} />
                    <span>{isVerifyingStock ? 'Consultando...' : 'Verificar stock'}</span>
                  </button>
                </div>
                <select
                  value={activeZone}
                  onChange={(e) => handleZoneChange(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-white border border-amber-300/80 text-xs font-semibold text-stone-800 focus:ring-2 focus:ring-[#E09F3E] outline-none cursor-pointer"
                >
                  {ARGENTINA_ZONES.map((zone) => (
                    <option key={zone} value={zone}>{zone}</option>
                  ))}
                </select>
              </div>

              {/* Ingredients List with live stock check */}
              <div className="space-y-2.5">
                {resolvedIngredients.map(({ ing, stock }) => {
                  const isChecked = selectedIngredientIds.includes(ing.id);
                  return (
                    <div
                      key={ing.id}
                      onClick={() => handleToggleIngredientSelect(ing.id)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                        isChecked
                          ? 'bg-amber-50/70 border-amber-300'
                          : !stock.inStock
                          ? 'bg-rose-50/40 border-rose-200'
                          : 'bg-white border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="mt-1 h-4 w-4 rounded-md text-amber-600 border-stone-300 focus:ring-amber-500"
                          />
                          <div>
                            <div className="text-sm font-semibold text-stone-800">
                              {ing.quantity} {ing.unit} <span className="font-bold">{ing.name}</span>
                            </div>
                            <div className="text-xs text-stone-500 flex items-center gap-1 mt-0.5 flex-wrap">
                              <Store className="w-3 h-3 text-stone-400 shrink-0" />
                              <span className="font-medium text-stone-700">{stock.storeName}</span>
                              <span>•</span>
                              <span className="font-semibold text-emerald-700">$ {stock.unitPriceArs.toLocaleString('es-AR')}</span>
                            </div>
                            <div className="text-[10px] text-stone-400 mt-0.5 flex items-center gap-1">
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              <span>{stock.branchAddress}</span>
                            </div>
                          </div>
                        </div>

                        {/* Stock badge */}
                        <div className="text-right shrink-0">
                          {stock.stockLevel === 'alto' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Stock Alto ({stock.stockUnits})
                            </span>
                          )}
                          {stock.stockLevel === 'medio' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              Stock Medio ({stock.stockUnits})
                            </span>
                          )}
                          {stock.stockLevel === 'bajo' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                              Últimas {stock.stockUnits} un.
                            </span>
                          )}
                          {stock.stockLevel === 'agotado' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                              Agotado (0)
                            </span>
                          )}
                        </div>
                      </div>

                      {ing.suggestedSubstitute && (
                        <div className="mt-2 text-[11px] p-1.5 rounded-lg bg-stone-100 text-stone-600 flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-amber-600 shrink-0" />
                          <span>Sustituto sugerido: <strong>{ing.suggestedSubstitute}</strong></span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Buy Ingredients CTA & Direct External Store Links (RF-22) */}
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={handleAddSelectedToCart}
                  className="w-full py-3 px-4 bg-[#E09F3E] hover:bg-[#835500] text-white font-bold rounded-full shadow-sm flex items-center justify-center gap-2 text-sm transition-all cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>
                    {selectedIngredientIds.length > 0
                      ? `Comprar ${selectedIngredientIds.length} ingrediente${selectedIngredientIds.length === 1 ? '' : 's'}`
                      : 'Comprar ingredientes'}
                  </span>
                </button>

                {recipe.ingredients.length > 0 && (() => {
                  const targetIngredients =
                    selectedIngredientIds.length > 0
                      ? recipe.ingredients.filter((i) => selectedIngredientIds.includes(i.id))
                      : recipe.ingredients;
                  const queryNames =
                    targetIngredients
                      .slice(0, 3)
                      .map((i) => i.name)
                      .filter(Boolean)
                      .join(' ') || recipe.title;
                  return (
                    <div className="p-3 rounded-2xl bg-stone-50 border border-stone-200/90 space-y-2">
                      <span className="block text-[11px] font-bold text-stone-700">
                        O comprar directamente en tienda asociada:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {ASSOCIATED_ECOMMERCE_STORES.map((store) => (
                          <a
                            key={store.id}
                            href={getAssociatedStoreSearchUrl(store.id, queryNames)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-amber-50 border border-stone-200 hover:border-amber-300 text-[11px] font-semibold text-stone-800 hover:text-[#835500] transition-colors shadow-2xs"
                          >
                            <span>{store.shortLabel}</span>
                            <ExternalLink className="w-3 h-3 text-amber-700" />
                          </a>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Steps Right Column (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div>
                <h3 className="font-bold text-lg text-stone-900">Instrucciones y Paso a Paso</h3>
                <p className="text-xs text-stone-500">
                  Marca los pasos completados a medida que cocinas (Modo Asistente de Cocina)
                </p>
              </div>

              <div className="space-y-4">
                {recipe.steps.map((step) => {
                  const isDone = completedSteps.includes(step.stepNumber);
                  return (
                    <div
                      key={step.stepNumber}
                      className={`p-4 rounded-2xl border transition-all ${
                        isDone
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-white border-stone-200'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => toggleStepDone(step.stepNumber)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : 'bg-stone-100 text-stone-700 hover:bg-amber-100 hover:text-amber-800'
                          }`}
                        >
                          {isDone ? <Check className="w-4 h-4" /> : step.stepNumber}
                        </button>

                        <div className="space-y-2 flex-1">
                          <div className="flex items-center justify-between">
                            <h4
                              className={`text-sm font-bold ${
                                isDone ? 'text-stone-400 line-through' : 'text-stone-900'
                              }`}
                            >
                              {step.title}
                            </h4>
                            <span className="text-xs font-medium text-stone-500 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-stone-400" />
                              {step.durationMinutes} min
                            </span>
                          </div>

                          <p
                            className={`text-xs sm:text-sm leading-relaxed ${
                              isDone ? 'text-stone-400' : 'text-stone-700'
                            }`}
                          >
                            {step.description}
                          </p>

                          {step.imageUrl && (
                            <img
                              src={step.imageUrl}
                              alt={step.title}
                              className="rounded-xl w-full max-h-48 object-cover border border-stone-200 mt-2"
                            />
                          )}

                          {step.tip && (
                            <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900 flex items-start gap-2">
                              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <div>
                                <span className="font-bold">Consejo del Chef: </span>
                                {step.tip}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Comments and Reviews Section */}
          <div className="border-t border-stone-200 pt-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg text-stone-900 flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-amber-600" />
                  Comentarios y Preguntas Culinarias
                </h3>
                <p className="text-xs text-stone-500">
                  Comparte tus resultados, consejos o dudas con el autor y la comunidad
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-stone-100 text-stone-700">
                {recipeComments.length} comentarios
              </span>
            </div>

            {/* Comment Form or Guest Auth Banner */}
            {!isAuthenticated ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-[#FFDDB9]/30 border border-[#E09F3E]/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
                <div>
                  <h4 className="text-sm font-bold text-stone-900">¿Quieres dejar tu comentario o consejo culinario?</h4>
                  <p className="text-xs text-stone-600 mt-0.5">Inicia sesión con tu cuenta de Gusto para compartir tus experiencias con la comunidad.</p>
                </div>
                <button
                  type="button"
                  onClick={() => promptAuthRequired('Inicia sesión para publicar un comentario.')}
                  className="px-5 py-2.5 bg-[#E09F3E] hover:bg-[#835500] text-white text-xs font-bold rounded-xl shadow-xs transition-all whitespace-nowrap cursor-pointer shrink-0"
                >
                  Iniciar Sesión
                </button>
              </div>
            ) : (
              <form onSubmit={handleCommentSubmit} className="flex gap-3">
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-9 h-9 rounded-full object-cover shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <textarea
                    rows={2}
                    required
                    placeholder={`Escribe un comentario como ${currentUser.name}...`}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-2xl border border-stone-300 text-xs sm:text-sm focus:ring-2 focus:ring-amber-500 focus:outline-hidden resize-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl text-xs transition-colors shadow-xs"
                    >
                      Publicar Comentario
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Comments List */}
            <div className="space-y-4">
              {rootComments.length === 0 ? (
                <div className="text-center py-8 text-stone-400 text-xs bg-stone-50/50 rounded-2xl border border-stone-100">
                  Aún no hay comentarios en esta receta. ¡Sé el primero en compartir tu experiencia!
                </div>
              ) : (
                rootComments.map((comment) => {
                  const replies = recipeComments.filter((c) => c.parentCommentId === comment.id);
                  const isAuthorOrMod = comment.authorId === currentUser.id || currentUser.role === 'admin' || currentUser.role === 'editor';
                  const baseLikes = comment.baseLikes !== undefined
                    ? comment.baseLikes
                    : (comment.likedUserIds && comment.likedUserIds.length > 0 ? Math.max(0, (comment.likes ?? 0) - comment.likedUserIds.length) : (comment.likes ?? 0));
                  const totalLikes = baseLikes + (comment.likedUserIds?.length ?? 0);
                  const totalDislikes = (comment.baseDislikes ?? 0) + (comment.dislikedUserIds?.length ?? 0);
                  const score = totalLikes - totalDislikes;
                  const isUpvoted = comment.likedUserIds?.includes(currentUser.id) ?? false;
                  const isDownvoted = comment.dislikedUserIds?.includes(currentUser.id) ?? false;

                  return (
                    <div key={comment.id} className="p-4 sm:p-5 rounded-2xl bg-stone-50/90 border border-stone-200/80 space-y-3">
                      {/* Comment Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={comment.authorAvatar}
                            alt={comment.authorName}
                            className="w-8 h-8 rounded-full object-cover shadow-xs"
                          />
                          <div>
                            <div className="text-xs font-bold text-stone-900">{comment.authorName}</div>
                            <div className="text-[11px] text-stone-400 flex items-center gap-1.5">
                              <span>
                                {new Date(comment.createdAt).toLocaleDateString('es-ES', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })}
                              </span>
                              {comment.updatedAt && (
                                <span className="text-[10px] text-stone-400 italic">(editado)</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Top Action Buttons: Reply, Edit, Delete */}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (!isAuthenticated) {
                                promptAuthRequired('Debes iniciar sesión para responder a este comentario.');
                                return;
                              }
                              setReplyingToId(replyingToId === comment.id ? null : comment.id);
                            }}
                            className="text-xs text-[#835500] hover:underline font-semibold cursor-pointer"
                          >
                            Responder
                          </button>

                          {isAuthorOrMod && (
                            <>
                              <button
                                type="button"
                                title="Editar comentario"
                                onClick={() => {
                                  setEditingCommentId(comment.id);
                                  setEditingCommentText(comment.content);
                                }}
                                className="p-1 text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Eliminar comentario"
                                onClick={() => {
                                  if (window.confirm('¿Deseas eliminar este comentario permanentemente?')) {
                                    deleteComment(comment.id);
                                  }
                                }}
                                className="p-1 text-stone-400 hover:text-red-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Comment Content / Inline Edit Mode */}
                      {editingCommentId === comment.id ? (
                        <div className="pl-10 space-y-2">
                          <textarea
                            rows={2}
                            value={editingCommentText}
                            onChange={(e) => setEditingCommentText(e.target.value)}
                            className="w-full px-3 py-2 bg-white rounded-xl border border-amber-300 text-xs sm:text-sm focus:ring-2 focus:ring-amber-500 outline-none resize-none"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingCommentId(null)}
                              className="px-3 py-1 rounded-lg text-xs font-semibold text-stone-600 hover:bg-stone-200"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                editComment(comment.id, editingCommentText);
                                setEditingCommentId(null);
                              }}
                              className="px-3 py-1 rounded-lg text-xs font-bold bg-[#E09F3E] text-white hover:bg-[#835500]"
                            >
                              Guardar Cambios
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs sm:text-sm text-stone-700 leading-relaxed pl-10">
                          {comment.content}
                        </p>
                      )}

                      {/* Reddit-style Upvote / Downvote Net Score Bar */}
                      <div className="pl-10 flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAuthenticated) {
                              promptAuthRequired('Debes iniciar sesión para votar en comentarios.');
                              return;
                            }
                            toggleCommentVote(comment.id, 'like');
                          }}
                          title="Voto positivo / Like"
                          className={`p-1 rounded-md transition-colors cursor-pointer flex items-center justify-center ${
                            isUpvoted
                              ? 'bg-[#FFDDB9] text-[#835500] font-bold'
                              : 'text-stone-400 hover:text-[#835500] hover:bg-stone-200/60'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>

                        <span
                          className={`text-xs font-bold font-mono px-2 py-0.5 rounded-full select-none ${
                            score > 0
                              ? 'text-[#835500] bg-[#FFDDB9]/60 font-extrabold'
                              : score < 0
                              ? 'text-red-700 bg-red-100 font-extrabold'
                              : 'text-stone-500 bg-stone-200/70'
                          }`}
                        >
                          {score > 0 ? `+${score}` : score}
                        </span>

                        <button
                          type="button"
                          onClick={() => {
                            if (!isAuthenticated) {
                              promptAuthRequired('Debes iniciar sesión para votar en comentarios.');
                              return;
                            }
                            toggleCommentVote(comment.id, 'dislike');
                          }}
                          title="Voto negativo / Dislike"
                          className={`p-1 rounded-md transition-colors cursor-pointer flex items-center justify-center ${
                            isDownvoted
                              ? 'bg-red-100 text-red-700 font-bold'
                              : 'text-stone-400 hover:text-red-600 hover:bg-stone-200/60'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Reply form if active */}
                      {replyingToId === comment.id && (
                        <div className="pl-10 pt-2 flex gap-2">
                          <input
                            type="text"
                            placeholder="Escribe tu respuesta..."
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-xl border border-stone-300 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                          />
                          <button
                            type="button"
                            onClick={() => handleReplySubmit(comment.id)}
                            className="px-3 py-1.5 bg-amber-600 text-white rounded-xl text-xs font-semibold hover:bg-amber-700 cursor-pointer"
                          >
                            Enviar
                          </button>
                        </div>
                      )}

                      {/* Nested replies */}
                      {replies.length > 0 && (
                        <div className="pl-6 sm:pl-10 space-y-2.5 pt-2 border-l-2 border-amber-200 ml-4">
                          {replies.map((reply) => {
                            const isReplyAuthorOrMod = reply.authorId === currentUser.id || currentUser.role === 'admin' || currentUser.role === 'editor';
                            const repBaseLikes = reply.baseLikes !== undefined
                              ? reply.baseLikes
                              : (reply.likedUserIds && reply.likedUserIds.length > 0 ? Math.max(0, (reply.likes ?? 0) - reply.likedUserIds.length) : (reply.likes ?? 0));
                            const repTotalLikes = repBaseLikes + (reply.likedUserIds?.length ?? 0);
                            const repTotalDislikes = (reply.baseDislikes ?? 0) + (reply.dislikedUserIds?.length ?? 0);
                            const repScore = repTotalLikes - repTotalDislikes;
                            const isRepUpvoted = reply.likedUserIds?.includes(currentUser.id) ?? false;
                            const isRepDownvoted = reply.dislikedUserIds?.includes(currentUser.id) ?? false;

                            return (
                              <div key={reply.id} className="bg-white p-3.5 rounded-xl border border-stone-200 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <img
                                      src={reply.authorAvatar}
                                      alt={reply.authorName}
                                      className="w-6 h-6 rounded-full object-cover"
                                    />
                                    <div>
                                      <span className="text-xs font-bold text-stone-800">{reply.authorName}</span>
                                      <div className="text-[10px] text-stone-400 flex items-center gap-1">
                                        <span>
                                          {new Date(reply.createdAt).toLocaleDateString('es-ES', {
                                            day: 'numeric',
                                            month: 'short',
                                            hour: '2-digit',
                                            minute: '2-digit'
                                          })}
                                        </span>
                                        {reply.updatedAt && (
                                          <span className="italic">(editado)</span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {isReplyAuthorOrMod && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        title="Editar respuesta"
                                        onClick={() => {
                                          setEditingCommentId(reply.id);
                                          setEditingCommentText(reply.content);
                                        }}
                                        className="p-1 text-stone-400 hover:text-stone-700"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Eliminar respuesta"
                                        onClick={() => {
                                          if (window.confirm('¿Deseas eliminar esta respuesta?')) {
                                            deleteComment(reply.id);
                                          }
                                        }}
                                        className="p-1 text-stone-400 hover:text-red-600"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {editingCommentId === reply.id ? (
                                  <div className="pl-8 space-y-2">
                                    <textarea
                                      rows={2}
                                      value={editingCommentText}
                                      onChange={(e) => setEditingCommentText(e.target.value)}
                                      className="w-full px-2.5 py-1.5 bg-white rounded-lg border border-amber-300 text-xs focus:ring-2 focus:ring-amber-500 outline-none resize-none"
                                    />
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingCommentId(null)}
                                        className="px-2 py-0.5 rounded text-xs text-stone-600 hover:bg-stone-100"
                                      >
                                        Cancelar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          editComment(reply.id, editingCommentText);
                                          setEditingCommentId(null);
                                        }}
                                        className="px-2 py-0.5 rounded text-xs font-bold bg-[#E09F3E] text-white hover:bg-[#835500]"
                                      >
                                        Guardar
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="text-xs text-stone-700 pl-8 leading-snug">{reply.content}</p>
                                )}

                                {/* Reply Voting */}
                                <div className="pl-8 flex items-center gap-1.5 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!isAuthenticated) {
                                        promptAuthRequired('Debes iniciar sesión para votar en comentarios.');
                                        return;
                                      }
                                      toggleCommentVote(reply.id, 'like');
                                    }}
                                    className={`p-0.5 rounded transition-colors ${
                                      isRepUpvoted ? 'text-[#835500] font-bold' : 'text-stone-400 hover:text-[#835500]'
                                    }`}
                                  >
                                    <ThumbsUp className="w-3 h-3" />
                                  </button>
                                  <span
                                    className={`text-[11px] font-bold font-mono px-1.5 py-0.2 rounded ${
                                      repScore > 0
                                        ? 'text-[#835500] bg-[#FFDDB9]/60'
                                        : repScore < 0
                                        ? 'text-red-700 bg-red-100'
                                        : 'text-stone-400'
                                    }`}
                                  >
                                    {repScore > 0 ? `+${repScore}` : repScore}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!isAuthenticated) {
                                        promptAuthRequired('Debes iniciar sesión para votar en comentarios.');
                                        return;
                                      }
                                      toggleCommentVote(reply.id, 'dislike');
                                    }}
                                    className={`p-0.5 rounded transition-colors ${
                                      isRepDownvoted ? 'text-red-700 font-bold' : 'text-stone-400 hover:text-red-600'
                                    }`}
                                  >
                                    <ThumbsDown className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDeleteRecipeModal
        isOpen={isDeleteModalOpen}
        recipeTitle={recipe.title}
        onConfirm={handleConfirmDelete}
        onCancel={() => setIsDeleteModalOpen(false)}
      />

      {isDownloadModalOpen && (
        <div
          onClick={() => setIsDownloadModalOpen(false)}
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs cursor-default"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-stone-200 text-center space-y-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
              <Download className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-base text-stone-900">¿Estas seguro que queres descargar esta receta?</h3>
              <p className="text-xs text-stone-500 mt-1">Se generará un documento en formato imprimible con los ingredientes y pasos de "{recipe.title}".</p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsDownloadModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 rounded-xl cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsDownloadModalOpen(false);
                  exportRecipePdf(recipe);
                }}
                className="px-4 py-2 text-xs font-bold bg-[#E09F3E] hover:bg-[#835500] text-white rounded-xl shadow-xs cursor-pointer transition-colors"
              >
                Confirmar descarga
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
