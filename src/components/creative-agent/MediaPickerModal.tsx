import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Play,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { CURATED_STOCK_BANK } from './creativeCompositor';
import type {
  CreativeCustomPhotoItem,
  CreativeFormat,
  CreativeLiveStockPhotoItem,
  CreativeLiveStockVideoItem,
  MediaAssignmentSlot,
  VerifiedPoolShot,
} from '../../services/creativeAgentService';

export interface SelectedStudioMedia {
  url: string;
  previewUrl?: string;
  mediaType: 'image' | 'video';
  slot: MediaAssignmentSlot;
  label: string;
  source: 'custom' | 'pixabay_photo' | 'pixabay_video' | 'pexels_photo' | 'pexels_video' | 'verified_pool' | 'catalog_photo' | 'catalog_video';
  livePhotoId?: string;
  liveLargeUrl?: string;
  whatIsSeenEs?: string;
  isProductCapture?: boolean;
  clipKey?: string;
}

export const AUDITED_CATALOG_VIDEOS: Array<{
  id: string;
  label: string;
  category: 'church' | 'business';
  url: string;
  previewImage: string;
  duration: number;
  tags: string;
}> = [
  {
    id: 'clip-phone-night',
    label: 'Persona revisando celular de noche (Apertura)',
    category: 'church',
    url: 'https://assets.mixkit.co/videos/14669/14669-720.mp4',
    previewImage: '/creative-stock/church_pastor.jpg',
    duration: 12,
    tags: 'celular, noche, pastor, mensajes, sábado',
  },
  {
    id: 'clip-church-team',
    label: 'Equipo de voluntarios coordinando con tablet',
    category: 'church',
    url: 'https://assets.mixkit.co/videos/261/261-720.mp4',
    previewImage: '/creative-stock/church_community.jpg',
    duration: 12,
    tags: 'voluntarios, equipo, reunión, turnos, coordinación',
  },
  {
    id: 'clip-church-kids',
    label: 'Ministerio infantil y servicio dominical',
    category: 'church',
    url: 'https://assets.mixkit.co/videos/36046/36046-720.mp4',
    previewImage: '/creative-stock/church_kids.jpg',
    duration: 12,
    tags: 'niños, ministerio, iglesia, domingo',
  },
  {
    id: 'clip-church-community',
    label: 'Comunidad y familias felices el domingo',
    category: 'church',
    url: 'https://assets.mixkit.co/videos/23095/23095-720.mp4',
    previewImage: '/creative-stock/church_families.jpg',
    duration: 12,
    tags: 'familias, comunidad, bienvenida, domingo',
  },
  {
    id: 'clip-biz-team',
    label: 'Equipo empresarial hispano coordinando',
    category: 'business',
    url: 'https://assets.mixkit.co/videos/261/261-720.mp4',
    previewImage: '/creative-stock/sales_team.jpg',
    duration: 12,
    tags: 'equipo, empresa, reunión, CRM, ERP',
  },
  {
    id: 'clip-biz-finance',
    label: 'Ejecutivo analizando tablero financiero',
    category: 'business',
    url: 'https://assets.mixkit.co/videos/42648/42648-720.mp4',
    previewImage: '/creative-stock/accounting.jpg',
    duration: 12,
    tags: 'finanzas, ventas, dashboard, facturación, ERP',
  },
  {
    id: 'clip-biz-retail',
    label: 'Comercio y punto de venta moderno',
    category: 'business',
    url: 'https://assets.mixkit.co/videos/49381/49381-720.mp4',
    previewImage: '/creative-stock/pos_retail.jpg',
    duration: 12,
    tags: 'tienda, POS, ventas, negocio',
  },
  {
    id: 'clip-biz-warehouse',
    label: 'Control de bodega e inventario',
    category: 'business',
    url: 'https://assets.mixkit.co/videos/4705/4705-720.mp4',
    previewImage: '/creative-stock/warehouse.jpg',
    duration: 12,
    tags: 'inventario, bodega, logística, stock',
  },
];

export function formatMediaSlotLabel(slot: MediaAssignmentSlot): string {
  if (slot === 'opening') return 'Apertura (Escena 1 + Portada)';
  if (slot === 'cover') return 'Solo Portada 9:16';
  if (slot === 'development') return 'Desarrollo (Escenas intermedias)';
  if (slot === 'closing') return 'Cierre';
  if (typeof slot === 'number') return `Escena ${slot}`;
  return 'Apertura (Escena 1 + Portada)';
}

export function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(String(url || ''));
}

interface MediaPickerModalProps {
  open: boolean;
  format: CreativeFormat;
  brandName: string;
  topicHint: string;
  liveStockConfigured: boolean;
  currentSelection: SelectedStudioMedia | null;
  initialSlot?: MediaAssignmentSlot;
  customMedia: CreativeCustomPhotoItem[];
  verifiedPool?: VerifiedPoolShot[];
  livePhotos: CreativeLiveStockPhotoItem[];
  liveVideos: CreativeLiveStockVideoItem[];
  liveSearchQuery: string;
  liveSearchAppliedQuery?: string;
  liveSearchTranslatedQuery?: string;
  liveSearchHasSearched?: boolean;
  liveSearchNoResults?: boolean;
  liveSearchLoading: boolean;
  uploadingCustom: boolean;
  confirming: boolean;
  sceneCount?: number;
  onChangeSearchQuery: (q: string) => void;
  onRunLiveSearch: (q?: string) => Promise<void> | void;
  onUploadCustomFile: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void> | void;
  onDeleteCustomFile: (item: CreativeCustomPhotoItem) => Promise<void> | void;
  onConfirm: (selection: SelectedStudioMedia | null) => Promise<void> | void;
  onCancel: () => void;
}

type ModalTab = 'verified' | 'search' | 'catalog' | 'uploads';

export const MediaPickerModal: React.FC<MediaPickerModalProps> = ({
  open,
  format,
  brandName,
  topicHint,
  liveStockConfigured,
  currentSelection,
  initialSlot,
  customMedia,
  verifiedPool = [],
  livePhotos,
  liveVideos,
  liveSearchQuery,
  liveSearchAppliedQuery = '',
  liveSearchTranslatedQuery = '',
  liveSearchHasSearched = false,
  liveSearchNoResults = false,
  liveSearchLoading,
  uploadingCustom,
  confirming,
  sceneCount = 0,
  onChangeSearchQuery,
  onRunLiveSearch,
  onUploadCustomFile,
  onDeleteCustomFile,
  onConfirm,
  onCancel,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>(
    verifiedPool.length > 0 ? 'verified' : liveStockConfigured ? 'search' : 'catalog',
  );
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all');
  const [draft, setDraft] = useState<SelectedStudioMedia | null>(currentSelection);
  const [slotDraft, setSlotDraft] = useState<MediaAssignmentSlot>(initialSlot ?? currentSelection?.slot ?? 'opening');
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const isChurchContext = useMemo(
    () => /iglesia|church|pastor|ministerio|culto|voluntario/i.test(`${brandName} ${topicHint}`),
    [brandName, topicHint],
  );

  // Sync local draft cleanly each time modal opens (so Cancel NEVER mutates parent state!)
  useEffect(() => {
    if (open) {
      setDraft(currentSelection);
      setSlotDraft(initialSlot ?? currentSelection?.slot ?? 'opening');
      setLightboxOpen(false);
      if (verifiedPool.length > 0 && typeof initialSlot === 'number') {
        setActiveTab('verified');
      } else if (livePhotos.length > 0 || liveVideos.length > 0) {
        setActiveTab('search');
      } else if (customMedia.length > 0 && !liveStockConfigured) {
        setActiveTab('uploads');
      } else {
        setActiveTab(verifiedPool.length > 0 ? 'verified' : liveStockConfigured ? 'search' : 'catalog');
      }
    }
  }, [open, currentSelection, initialSlot]);

  // Close safely on Escape key (Cancel semantics — preserves previous selection & brief!)
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (lightboxOpen) setLightboxOpen(false);
        else onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, lightboxOpen, onCancel]);

  const sortedCatalogPhotos = useMemo(() => {
    const q = liveSearchQuery.trim().toLowerCase();
    return [...CURATED_STOCK_BANK]
      .filter((st) => !q || st.label.toLowerCase().includes(q) || st.category.toLowerCase().includes(q))
      .sort((a, b) => {
        const aMatch = isChurchContext ? a.category === 'church' : a.category !== 'church';
        const bMatch = isChurchContext ? b.category === 'church' : b.category !== 'church';
        return Number(bMatch) - Number(aMatch);
      });
  }, [isChurchContext, liveSearchQuery]);

  const sortedCatalogVideos = useMemo(() => {
    const q = liveSearchQuery.trim().toLowerCase();
    return [...AUDITED_CATALOG_VIDEOS]
      .filter((v) => !q || v.label.toLowerCase().includes(q) || v.tags.toLowerCase().includes(q))
      .sort((a, b) => {
        const aMatch = isChurchContext ? a.category === 'church' : a.category !== 'church';
        const bMatch = isChurchContext ? b.category === 'church' : b.category !== 'church';
        return Number(bMatch) - Number(aMatch);
      });
  }, [isChurchContext, liveSearchQuery]);

  if (!open) return null;

  const slotOptions: Array<{ value: MediaAssignmentSlot; label: string; hint: string }> =
    format === 'reel_9_16'
      ? [
          { value: 'opening', label: 'Apertura (Escena 1 + Portada)', hint: 'Recomendado para el gancho inicial' },
          { value: 'cover', label: 'Solo Portada 9:16', hint: 'Se usa solo en la portada del Reel' },
          { value: 'development', label: 'Desarrollo (Escenas intermedias)', hint: 'Aparece durante la explicación' },
          { value: 'closing', label: 'Cierre', hint: 'Acompaña el llamado a la acción' },
          ...(sceneCount > 0
            ? Array.from({ length: Math.min(sceneCount, 7) }, (_, i) => ({
                value: (i + 1) as MediaAssignmentSlot,
                label: `Escena ${i + 1}`,
                hint: `Asignar exactamente a la escena ${i + 1}`,
              }))
            : []),
        ]
      : [{ value: 'cover', label: 'Imagen principal de la pieza', hint: 'Foto real principal del diseño' }];

  const selectCandidate = (item: Omit<SelectedStudioMedia, 'slot'>) => {
    setDraft({ ...item, slot: slotDraft });
  };

  const handleSlotChange = (nextSlot: MediaAssignmentSlot) => {
    setSlotDraft(nextSlot);
    setDraft((prev) => (prev ? { ...prev, slot: nextSlot } : prev));
  };

  const handleConfirmClick = async () => {
    await onConfirm(draft ? { ...draft, slot: slotDraft } : null);
  };

  return (
    <div
      data-testid="media-picker-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Elegir foto o clip"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[89vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#F8FAFC]">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-[#032D60] flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#0176D3]" />
              Elegir foto o clip real
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                100% Real · Cero caras IA
              </span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Busca fotos o clips HD, explora el catálogo aprobado de {brandName || 'tu marca'} o sube tus propios archivos. Al cancelar se conserva tu selección y texto anterior.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-bold cursor-pointer shadow-xs">
              {uploadingCustom ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Subir foto o clip
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                multiple
                className="hidden"
                disabled={uploadingCustom}
                onChange={onUploadCustomFile}
              />
            </label>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cerrar galería"
              className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search + Tabs Toolbar */}
        <div className="px-5 py-3 border-b border-slate-100 space-y-2.5 bg-white">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                data-testid="media-picker-search-input"
                value={liveSearchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setActiveTab('search');
                    onRunLiveSearch();
                  }
                }}
                placeholder="Buscar fotos o clips reales (ej. pastor checking phone, voluntarios iglesia, oficina moderna...)"
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/20 focus:border-[#0176D3]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab('search');
                onRunLiveSearch();
              }}
              data-testid="media-picker-search-btn"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-[#032D60] hover:bg-[#0176D3] text-white text-xs font-bold cursor-pointer shrink-0"
            >
              {liveSearchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Buscar en vivo
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {verifiedPool.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('verified')}
                  data-testid="media-tab-verified"
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    activeTab === 'verified' ? 'bg-white text-emerald-800 shadow-xs' : 'text-emerald-700 hover:text-emerald-900'
                  }`}
                >
                  ✓ Tomas verificadas ({verifiedPool.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('search')}
                data-testid="media-tab-search"
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeTab === 'search' ? 'bg-white text-[#032D60] shadow-xs' : 'text-slate-600 hover:text-[#032D60]'
                }`}
              >
                Buscador en vivo ({livePhotos.length + liveVideos.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('catalog')}
                data-testid="media-tab-catalog"
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeTab === 'catalog' ? 'bg-white text-[#032D60] shadow-xs' : 'text-slate-600 hover:text-[#032D60]'
                }`}
              >
                Catálogo aprobado ({sortedCatalogPhotos.length + (format === 'reel_9_16' ? sortedCatalogVideos.length : 0)})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('uploads')}
                data-testid="media-tab-uploads"
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  activeTab === 'uploads' ? 'bg-white text-[#032D60] shadow-xs' : 'text-slate-600 hover:text-[#032D60]'
                }`}
              >
                Mis archivos propios ({customMedia.length})
              </button>
            </div>

            {format === 'reel_9_16' && (
              <div className="inline-flex items-center gap-1 text-[10.5px]">
                <span className="font-semibold text-slate-500 mr-1">Mostrar:</span>
                {(['all', 'video', 'image'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setMediaFilter(f)}
                    className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer transition ${
                      mediaFilter === f
                        ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {f === 'all' ? 'Fotos y clips' : f === 'video' ? 'Solo clips HD' : 'Solo fotos'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Main Body: Left Grid (7 cols) + Right Live Preview & Slot Assignment (5 cols) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Gallery Grid */}
          <div className="lg:col-span-7 overflow-y-auto p-4 space-y-4 border-b lg:border-b-0 lg:border-r border-slate-200">
            {/* Auto Real quick reset tile */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-emerald-950">Modo Auto Real (selección automática por escena)</p>
                  <p className="text-[10px] text-emerald-800/85 truncate">
                    Si no fijas un recurso aquí, el motor elige clips aprobados para cada escena del brief.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer shrink-0 border transition ${
                  !draft
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {!draft ? '✓ Auto Real activo' : 'Usar Auto Real'}
              </button>
            </div>

            {/* TAB 0: VISION-VERIFIED POOL (Bloque 3 — Pexels + Pixabay + Brand Captures already audited by Vision!) */}
            {activeTab === 'verified' && verifiedPool.length > 0 && (
              <div className="space-y-2.5" data-testid="verified-pool-grid">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[10.5px] text-emerald-950">
                  <strong>Tomas ya verificadas por Visión:</strong> al elegir una toma aquí, el motor reescribe automáticamente la frase de esta escena para que coincida con lo que se ve.
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {verifiedPool
                    .filter((shot) => mediaFilter === 'all' || shot.media_type === mediaFilter)
                    .map((shot) => {
                      const selected = draft?.url === shot.url;
                      const badge =
                        shot.is_product_capture
                          ? 'Captura real'
                          : shot.provider === 'pexels'
                            ? 'Pexels HD'
                            : shot.provider === 'pixabay'
                              ? 'Pixabay HD'
                              : 'Propio';
                      return (
                        <button
                          key={shot.shot_id}
                          type="button"
                          data-testid={`verified-shot-${shot.shot_id}`}
                          onClick={() =>
                            selectCandidate({
                              url: shot.url,
                              previewUrl: shot.thumbnail_url || shot.url,
                              mediaType: shot.media_type,
                              label: shot.label,
                              source: shot.is_product_capture ? 'custom' : 'verified_pool',
                              whatIsSeenEs: shot.what_is_seen_es,
                              isProductCapture: shot.is_product_capture,
                              clipKey: shot.clip_key,
                            })
                          }
                          className={`group relative rounded-xl overflow-hidden border text-left transition cursor-pointer bg-white ${
                            selected
                              ? 'border-[#0176D3] ring-2 ring-[#0176D3]/45'
                              : 'border-slate-200 hover:border-emerald-500'
                          }`}
                        >
                          <div className="aspect-[4/3] relative bg-slate-900">
                            <img
                              src={shot.thumbnail_url || shot.url}
                              alt={shot.what_is_seen_es}
                              className="w-full h-full object-cover"
                            />
                            <span
                              className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-white text-[9px] font-bold ${
                                shot.is_product_capture ? 'bg-emerald-600' : 'bg-[#032D60]/90'
                              }`}
                            >
                              ✓ {badge}
                            </span>
                            {selected && (
                              <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0176D3] text-white flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div className="p-2 space-y-0.5">
                            <p className="text-[10px] font-bold text-slate-800 line-clamp-2 leading-snug">
                              {shot.what_is_seen_es}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* TAB 1: LIVE MANUAL SEARCH (strictly separated from Auto Real!) */}
            {activeTab === 'search' && (
              <div className="space-y-4">
                {liveSearchLoading ? (
                  <div
                    data-testid="media-picker-loading"
                    className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500"
                  >
                    <Loader2 className="w-6 h-6 animate-spin text-[#0176D3]" />
                    <p className="text-xs font-semibold">
                      Buscando «{liveSearchQuery.trim() || 'escena'}» en el banco HD verificado…
                    </p>
                  </div>
                ) : livePhotos.length === 0 && liveVideos.length === 0 ? (
                  liveSearchHasSearched || liveSearchNoResults ? (
                    <div
                      data-testid="media-picker-empty-results"
                      className="rounded-2xl border border-amber-300 bg-amber-50/75 p-6 text-center space-y-3"
                    >
                      <Search className="w-7 h-7 text-amber-600 mx-auto" />
                      <div className="space-y-1">
                        <p className="text-xs font-extrabold text-amber-950">
                          No se encontraron resultados pertinentes para «{liveSearchAppliedQuery || liveSearchQuery}»
                        </p>
                        <p className="text-[11px] text-amber-900/85 max-w-md mx-auto">
                          Bloqueamos automáticamente resultados irrelevantes o de otros rubros. Intenta con otra frase concreta o sube tu propia captura o grabación.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onRunLiveSearch()}
                          className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 hover:border-[#0176D3] text-[11px] font-bold text-[#032D60] cursor-pointer"
                        >
                          Buscar de nuevo
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('uploads')}
                          className="px-3 py-1.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Subir o usar material propio
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2.5">
                      <Search className="w-7 h-7 text-slate-400 mx-auto" />
                      <p className="text-xs font-bold text-[#032D60]">
                        Búsqueda manual por escena exacta (español o inglés)
                      </p>
                      <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                        Esta búsqueda respeta exactamente lo que escribas (independiente de Auto Real). Prueba con términos como «contadores», «clínica dental», «taller mecánico» o «pastor checking phone».
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                        {(isChurchContext
                          ? ['pastor checking phone', 'church volunteer team meeting', 'church community welcoming']
                          : ['contadores', 'clínica dental', 'reunión oficina', 'almacén']
                        ).map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => {
                              onChangeSearchQuery(suggestion);
                              onRunLiveSearch(suggestion);
                            }}
                            className="px-2.5 py-1 rounded-full bg-[#EEF5FC] border border-[#0176D3]/25 hover:border-[#0176D3] text-[10.5px] font-semibold text-[#032D60] cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3 inline mr-1 text-[#0176D3]" />
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                ) : (
                  <>
                    {liveSearchAppliedQuery && (
                      <div
                        data-testid="media-picker-applied-query"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-[10.5px]"
                      >
                        <span className="font-bold text-[#032D60]">
                          Resultados manuales para «{liveSearchAppliedQuery}»
                        </span>
                        {liveSearchTranslatedQuery &&
                          liveSearchTranslatedQuery.toLowerCase() !== liveSearchAppliedQuery.toLowerCase() && (
                            <span className="px-2 py-0.5 rounded-full bg-[#EEF5FC] text-[#0176D3] font-semibold text-[9.5px]">
                              Consulta stock: {liveSearchTranslatedQuery}
                            </span>
                          )}
                      </div>
                    )}
                    {format === 'reel_9_16' && mediaFilter !== 'image' && liveVideos.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-[11px] font-bold text-[#032D60] flex items-center gap-1.5">
                          <Video className="w-3.5 h-3.5 text-[#0176D3]" /> Clips HD en vivo ({liveVideos.length})
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {liveVideos.map((vid) => {
                            const selected = draft?.url === vid.video_url;
                            return (
                              <button
                                key={`lv-${vid.id}`}
                                type="button"
                                onClick={() =>
                                  selectCandidate({
                                    url: vid.video_url,
                                    previewUrl: vid.preview_url,
                                    mediaType: 'video',
                                    label: vid.tags.split(',').slice(0, 2).join(', ') || `Clip HD #${vid.id}`,
                                    source: 'pixabay_video',
                                  })
                                }
                                className={`group relative rounded-xl overflow-hidden border text-left transition cursor-pointer bg-slate-900 ${
                                  selected
                                    ? 'border-[#0176D3] ring-2 ring-[#0176D3]/45'
                                    : 'border-slate-200 hover:border-[#0176D3]'
                                }`}
                              >
                                <div className="aspect-video relative bg-slate-900">
                                  {vid.preview_url ? (
                                    <img src={vid.preview_url} alt={vid.tags} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-white/70">
                                      <Film className="w-6 h-6" />
                                    </div>
                                  )}
                                  <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/80 text-white text-[9px] font-bold">
                                    <Play className="w-2.5 h-2.5 fill-current" /> Clip · {vid.duration}s
                                  </span>
                                  {selected && (
                                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0176D3] text-white flex items-center justify-center">
                                      <Check className="w-3 h-3" />
                                    </span>
                                  )}
                                </div>
                                <div className="p-1.5 bg-white">
                                  <p className="text-[10.5px] font-bold text-slate-800 truncate">{vid.tags || 'Clip HD'}</p>
                                  <p className="text-[9.5px] text-slate-500 truncate">{vid.photographer}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {mediaFilter !== 'video' && livePhotos.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-[11px] font-bold text-[#032D60] flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-emerald-600" /> Fotografías reales en vivo ({livePhotos.length})
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {livePhotos.map((ph) => {
                            const selected = draft?.livePhotoId === ph.id || draft?.url === ph.large_url;
                            return (
                              <button
                                key={`lp-${ph.id}`}
                                type="button"
                                onClick={() =>
                                  selectCandidate({
                                    url: ph.large_url,
                                    previewUrl: ph.preview_url,
                                    mediaType: 'image',
                                    label: ph.tags.split(',').slice(0, 2).join(', ') || `Foto ${ph.photographer}`,
                                    source: 'pixabay_photo',
                                    livePhotoId: ph.id,
                                    liveLargeUrl: ph.large_url,
                                  })
                                }
                                className={`group relative rounded-xl overflow-hidden border text-left transition cursor-pointer bg-white ${
                                  selected
                                    ? 'border-[#0176D3] ring-2 ring-[#0176D3]/45'
                                    : 'border-slate-200 hover:border-[#0176D3]'
                                }`}
                              >
                                <div className="aspect-[4/3] relative bg-slate-100">
                                  <img src={ph.preview_url} alt={ph.tags} className="w-full h-full object-cover" />
                                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[9px] font-bold">
                                    Foto HD
                                  </span>
                                  {selected && (
                                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0176D3] text-white flex items-center justify-center">
                                      <Check className="w-3 h-3" />
                                    </span>
                                  )}
                                </div>
                                <div className="p-1.5">
                                  <p className="text-[10.5px] font-bold text-slate-800 truncate">{ph.tags}</p>
                                  <p className="text-[9.5px] text-slate-500 truncate">{ph.photographer}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 2: APPROVED CATALOG */}
            {activeTab === 'catalog' && (
              <div className="space-y-4">
                {format === 'reel_9_16' && mediaFilter !== 'image' && sortedCatalogVideos.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] font-bold text-[#032D60] flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5 text-[#0176D3]" /> Clips aprobados de la marca ({sortedCatalogVideos.length})
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {sortedCatalogVideos.map((vid) => {
                        const selected = draft?.url === vid.url;
                        return (
                          <button
                            key={vid.id}
                            type="button"
                            data-testid={`catalog-clip-${vid.id}`}
                            onClick={() =>
                              selectCandidate({
                                url: vid.url,
                                previewUrl: vid.previewImage,
                                mediaType: 'video',
                                label: vid.label,
                                source: 'catalog_video',
                              })
                            }
                            className={`rounded-xl overflow-hidden border text-left transition cursor-pointer bg-white ${
                              selected
                                ? 'border-[#0176D3] ring-2 ring-[#0176D3]/45'
                                : 'border-slate-200 hover:border-[#0176D3]'
                            }`}
                          >
                            <div className="aspect-video relative bg-slate-900">
                              <img src={vid.previewImage} alt={vid.label} className="w-full h-full object-cover opacity-90" />
                              <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/80 text-white text-[9px] font-bold">
                                <Play className="w-2.5 h-2.5 fill-current" /> Clip HD · {vid.duration}s
                              </span>
                              {selected && (
                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0176D3] text-white flex items-center justify-center">
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                            </div>
                            <div className="p-2">
                              <p className="text-[10.5px] font-bold text-slate-800 line-clamp-2 leading-snug">{vid.label}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {mediaFilter !== 'video' && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] font-bold text-[#032D60] flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-600" /> Fotografías aprobadas ({sortedCatalogPhotos.length})
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {sortedCatalogPhotos.map((st) => {
                        const selected = draft?.url === st.src;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            data-testid={`catalog-photo-${st.id}`}
                            onClick={() =>
                              selectCandidate({
                                url: st.src,
                                previewUrl: st.src,
                                mediaType: 'image',
                                label: st.label,
                                source: 'catalog_photo',
                              })
                            }
                            className={`rounded-xl overflow-hidden border text-left transition cursor-pointer bg-white ${
                              selected
                                ? 'border-[#0176D3] ring-2 ring-[#0176D3]/45'
                                : 'border-slate-200 hover:border-[#0176D3]'
                            }`}
                          >
                            <div className="aspect-[4/3] relative bg-slate-100">
                              <img src={st.src} alt={st.label} className="w-full h-full object-cover" />
                              {selected && (
                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0176D3] text-white flex items-center justify-center">
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                            </div>
                            <div className="p-2">
                              <p className="text-[10.5px] font-bold text-slate-800 truncate">{st.label}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: CUSTOM UPLOADED FILES */}
            {activeTab === 'uploads' && (
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#0176D3]/35 bg-[#F5F9FE] hover:bg-[#EEF5FC] p-5 text-center cursor-pointer transition">
                  {uploadingCustom ? (
                    <Loader2 className="w-6 h-6 text-[#0176D3] animate-spin" />
                  ) : (
                    <Upload className="w-6 h-6 text-[#0176D3]" />
                  )}
                  <span className="text-xs font-bold text-[#032D60]">
                    Subir fotografía o clip propio (JPG, PNG, WEBP, MP4, MOV)
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    Queda guardado en la biblioteca privada de tu empresa para reutilizarlo en cualquier pieza.
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                    multiple
                    className="hidden"
                    disabled={uploadingCustom}
                    onChange={onUploadCustomFile}
                  />
                </label>

                {customMedia.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 py-6">
                    Todavía no has subido fotos o clips propios.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {customMedia.map((item) => {
                      const isVid = isVideoUrl(item.url);
                      const selected = draft?.url === item.url;
                      return (
                        <div
                          key={item.path}
                          className={`group relative rounded-xl overflow-hidden border transition bg-white ${
                            selected
                              ? 'border-[#0176D3] ring-2 ring-[#0176D3]/45'
                              : 'border-slate-200 hover:border-[#0176D3]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              selectCandidate({
                                url: item.url,
                                previewUrl: item.url,
                                mediaType: isVid ? 'video' : 'image',
                                label: item.name,
                                source: 'custom',
                              })
                            }
                            className="w-full text-left cursor-pointer block"
                          >
                            <div className="aspect-[4/3] relative bg-slate-900">
                              {isVid ? (
                                <video src={item.url} muted playsInline className="w-full h-full object-cover" />
                              ) : (
                                <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                              )}
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0176D3] text-white text-[9px] font-bold">
                                {isVid ? 'Clip propio' : 'Foto propia'}
                              </span>
                            </div>
                            <div className="p-2">
                              <p className="text-[10.5px] font-bold text-slate-800 truncate">{item.name}</p>
                            </div>
                          </button>
                          <button
                            type="button"
                            title="Eliminar archivo propio"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onDeleteCustomFile(item);
                            }}
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Preview & Slot Assignment Panel */}
          <div className="lg:col-span-5 bg-[#F8FAFC] p-4 flex flex-col gap-3.5 overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-[#032D60]">Vista previa y ubicación</span>
              {draft && draft.mediaType === 'image' && (
                <button
                  type="button"
                  data-testid="btn-enlarge-media-preview"
                  onClick={() => setLightboxOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Ampliar foto
                </button>
              )}
            </div>

            {!draft ? (
              <div className="rounded-2xl border border-dashed border-emerald-300 bg-white p-6 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-xs font-bold text-[#032D60]">Auto Real seleccionado</p>
                <p className="text-[11px] text-slate-500">
                  Haz clic en cualquier foto o clip de la izquierda para inspeccionarlo en grande, reproducirlo y asignarlo a una escena específica.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 shadow-sm relative">
                  {draft.mediaType === 'video' ? (
                    <video
                      key={draft.url}
                      src={draft.url}
                      controls
                      autoPlay
                      loop
                      muted
                      playsInline
                      data-testid="media-picker-video-player"
                      className="w-full max-h-[260px] object-contain bg-slate-950"
                    />
                  ) : (
                    <img
                      src={draft.previewUrl || draft.url}
                      alt={draft.label}
                      onClick={() => setLightboxOpen(true)}
                      data-testid="media-picker-photo-preview"
                      className="w-full max-h-[260px] object-contain bg-slate-900 cursor-zoom-in"
                    />
                  )}
                </div>

                <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#032D60] truncate">{draft.label}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#EEF5FC] text-[#0176D3] text-[10px] font-bold shrink-0">
                      {draft.mediaType === 'video' ? 'Clip HD' : 'Fotografía real'}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-500">
                    Ubicación elegida: <strong className="text-[#032D60]">{formatMediaSlotLabel(slotDraft)}</strong>
                  </p>
                </div>

                {/* Slot Assignment Selector */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-[#032D60]">
                    ¿Dónde se usará este recurso?
                  </label>
                  <div className="grid grid-cols-1 gap-1.5">
                    {slotOptions.map((opt) => {
                      const active = slotDraft === opt.value;
                      return (
                        <button
                          key={String(opt.value)}
                          type="button"
                          onClick={() => handleSlotChange(opt.value)}
                          className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? 'border-[#0176D3] bg-[#EEF5FC] text-[#032D60] ring-1 ring-[#0176D3]/25'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold truncate">{opt.label}</p>
                            <p className="text-[10px] text-slate-500 truncate">{opt.hint}</p>
                          </div>
                          {active && <CheckCircle2 className="w-4 h-4 text-[#0176D3] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            {draft ? (
              <span>
                Seleccionado: <strong className="text-[#032D60]">{draft.label}</strong> →{' '}
                <strong className="text-[#0176D3]">{formatMediaSlotLabel(slotDraft)}</strong>
              </span>
            ) : (
              <span>Modo actual: <strong className="text-emerald-700">Auto Real por escena</strong></span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="media-picker-cancel"
              onClick={onCancel}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              data-testid="media-picker-confirm"
              disabled={confirming}
              onClick={handleConfirmClick}
              className="inline-flex items-center gap-1.5 h-9 px-5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-bold cursor-pointer disabled:opacity-55 shadow-xs"
            >
              {confirming ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Confirmar selección
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Photo Lightbox inside Modal */}
      {lightboxOpen && draft && draft.mediaType === 'image' && (
        <div
          data-testid="media-picker-lightbox"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-60 bg-slate-950/90 flex flex-col items-center justify-center p-6 gap-3"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="self-end px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" /> Cerrar vista ampliada
          </button>
          <img
            src={draft.liveLargeUrl || draft.url}
            alt={draft.label}
            className="max-w-full max-h-[82vh] rounded-2xl shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <p className="text-xs font-semibold text-white/90">{draft.label}</p>
        </div>
      )}
    </div>
  );
};
