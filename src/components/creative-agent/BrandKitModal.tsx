import React, { useState, useEffect, useCallback } from 'react';
import { Film, Globe, Image as ImageIcon, Loader2, Palette, Plus, ShieldCheck, Sparkles, Trash2, Upload, Volume2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';
import { ModernSelect } from './ModernSelect';
import {
  creativeAgentService,
  type BrandPronunciationRule,
  type CreativeBrandKit,
  type CreativeCustomPhotoItem,
} from '../../services/creativeAgentService';
import {
  deriveHarmonyFromPrimary,
  extractPaletteFromLogoFile,
  extractPaletteFromLogoUrl,
} from './logoPaletteExtractor';

interface BrandKitModalProps {
  open: boolean;
  companyId?: string;
  initial?: Partial<CreativeBrandKit> | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (kit: Partial<CreativeBrandKit>) => Promise<void>;
  onAssetsChanged?: () => void;
}

const PRESET_PALETTES = [
  { name: 'Azul Corporativo', primary: '#0176D3', secondary: '#032D60', accent: '#EEF5FC' },
  { name: 'Carmesí Comercial', primary: '#BE0429', secondary: '#24070B', accent: '#FDF2F3' },
  { name: 'Cian Moderno', primary: '#2563EB', secondary: '#071640', accent: '#06C7D9' },
  { name: 'Azul Eléctrico', primary: '#2563EB', secondary: '#060D28', accent: '#38BDF8' },
  { name: 'Ejecutivo Esmeralda', primary: '#059669', secondary: '#064E3B', accent: '#ECFDF5' },
  { name: 'Tech Índigo', primary: '#4449AA', secondary: '#1E1B4B', accent: '#EEF2FF' },
  { name: 'Pizarra Sobrio', primary: '#1E293B', secondary: '#0F172A', accent: '#F1F5F9' },
];

export function BrandKitModal({ open, companyId, initial, saving, onClose, onSave, onAssetsChanged }: BrandKitModalProps) {
  const [form, setForm] = useState<Partial<CreativeBrandKit>>({});
  const [uploadingLogo, setUploadingLogo] = useState<'light' | 'white' | 'signature' | null>(null);
  const [visualKeywordsInput, setVisualKeywordsInput] = useState('');
  const [defaultAvoidInput, setDefaultAvoidInput] = useState('');
  const [extractingColors, setExtractingColors] = useState(false);
  const [detectedSwatches, setDetectedSwatches] = useState<string[]>([]);
  const [brandUrlInput, setBrandUrlInput] = useState('');
  const [analyzingUrl, setAnalyzingUrl] = useState(false);
  const [urlPreviewCaptures, setUrlPreviewCaptures] = useState<Array<{ name: string; url: string; source: string }>>([]);
  const [kitAssets, setKitAssets] = useState<CreativeCustomPhotoItem[]>([]);
  const [loadingKitAssets, setLoadingKitAssets] = useState(false);
  const [uploadingAssetKind, setUploadingAssetKind] = useState<'capture' | 'media' | null>(null);

  const loadKitAssets = useCallback(async (kitId?: string) => {
    if (!companyId || !kitId) {
      setKitAssets([]);
      return;
    }
    setLoadingKitAssets(true);
    try {
      const items = await creativeAgentService.listCustomPhotos(companyId, kitId);
      setKitAssets(items);
    } catch {
      setKitAssets([]);
    } finally {
      setLoadingKitAssets(false);
    }
  }, [companyId]);

  const handleAnalyzeBrandUrl = async () => {
    if (!companyId) return;
    const raw = (brandUrlInput || form.website_domain || '').trim();
    if (!raw) {
      toast.error('Ingresa la dirección web de la marca (ej. miempresa.com)');
      return;
    }
    setAnalyzingUrl(true);
    try {
      const res = await creativeAgentService.analyzeBrandUrl(companyId, raw, form.id || null);
      setForm((p) => ({
        ...p,
        name: p.name?.trim() ? p.name : res.name || p.name,
        tagline: p.tagline?.trim() ? p.tagline : res.tagline || p.tagline,
        website_domain: res.website_domain || p.website_domain,
        logo_url: res.logo_url || p.logo_url,
        primary_color: res.primary_color || p.primary_color,
        secondary_color: res.secondary_color || p.secondary_color,
        accent_color: res.accent_color || p.accent_color,
      }));
      setUrlPreviewCaptures(res.captures || []);
      if (form.id) {
        await loadKitAssets(form.id);
        onAssetsChanged?.();
      }
      const capCount = (res.captures || []).length;
      if (res.warning_es && capCount === 0 && !res.logo_url) {
        toast.error(res.warning_es);
      } else {
        toast.success(
          `Brand Kit rellenado desde ${res.website_domain}: ${res.logo_url ? 'logo, ' : ''}${res.primary_color ? 'colores, ' : ''}${capCount} captura(s) detectada(s).`,
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo analizar esa URL');
    } finally {
      setAnalyzingUrl(false);
    }
  };

  const handleUploadKitMedia = async (e: React.ChangeEvent<HTMLInputElement>, mode: 'capture' | 'media') => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !companyId) return;
    if (!form.id) {
      toast.error('Primero guarda el Brand Kit una vez para poder subir capturas, fotos o videos propios.');
      return;
    }
    setUploadingAssetKind(mode);
    try {
      for (const f of files.slice(0, 6)) {
        const isVid = f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(f.name);
        const kind = mode === 'capture' ? 'capture' : isVid ? 'video' : 'photo';
        await creativeAgentService.uploadCustomPhoto(companyId, f, form.id, kind);
      }
      await loadKitAssets(form.id);
      onAssetsChanged?.();
      toast.success(mode === 'capture' ? 'Captura(s) del producto guardadas en este Brand Kit' : 'Foto(s)/video(s) propios guardados en este Brand Kit');
    } catch (err: any) {
      toast.error(err?.message || 'Error subiendo archivo al Brand Kit');
    } finally {
      setUploadingAssetKind(null);
    }
  };

  const handleDeleteKitAsset = async (item: CreativeCustomPhotoItem) => {
    if (!companyId || !form.id) return;
    try {
      const next = await creativeAgentService.deleteCustomPhoto(companyId, item.path, form.id);
      setKitAssets(next);
      onAssetsChanged?.();
      toast.success('Archivo eliminado del Brand Kit');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo eliminar el archivo');
    }
  };

  const applyDetectedPalette = (pal: { primary: string; secondary: string; accent: string; swatches: string[] }) => {
    setDetectedSwatches(pal.swatches);
    setForm((p) => ({
      ...p,
      primary_color: pal.primary,
      secondary_color: pal.secondary,
      accent_color: pal.accent,
    }));
  };

  const handleLogoFile = async (e: React.ChangeEvent<HTMLInputElement>, variant: 'light' | 'white' | 'signature') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !companyId) return;
    setUploadingLogo(variant);
    try {
      // 1) Automatically extract brand palette from local file (zero CORS!) when uploading primary light logo
      let autoPalette: { primary: string; secondary: string; accent: string; swatches: string[] } | null = null;
      if (variant === 'light') {
        try {
          autoPalette = await extractPaletteFromLogoFile(file);
        } catch {
          // Non-blocking if SVG/exotic format
        }
      }
      // 2) Upload PNG to Supabase Storage scoped to this Brand Kit when it already exists
      const url = await creativeAgentService.uploadBrandLogo(companyId, file, variant, form.id || null);
      setForm((p) => ({
        ...p,
        ...(variant === 'light'
          ? { logo_url: url }
          : variant === 'white'
            ? { logo_white_url: url }
            : { signature_url: url }),
        ...(autoPalette
          ? {
              primary_color: autoPalette.primary,
              secondary_color: autoPalette.secondary,
              accent_color: autoPalette.accent,
            }
          : {}),
      }));
      if (autoPalette) {
        setDetectedSwatches(autoPalette.swatches);
        toast.success(`Logo subido y paleta detectada automáticamente (${autoPalette.primary} / ${autoPalette.secondary})`);
      } else {
        toast.success(
          variant === 'signature'
            ? 'Firma gráfica subida'
            : variant === 'light'
              ? 'Logo oficial subido'
              : 'Logo blanco subido',
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error subiendo imagen PNG');
    } finally {
      setUploadingLogo(null);
    }
  };

  const handleDetectFromExistingLogo = async () => {
    const targetUrl = form.logo_url || form.logo_white_url;
    if (!targetUrl) {
      toast.error('Primero sube o pega la URL de tu logo PNG');
      return;
    }
    setExtractingColors(true);
    try {
      const pal = await extractPaletteFromLogoUrl(targetUrl);
      applyDetectedPalette(pal);
      toast.success(`Paleta detectada desde el logo (${pal.primary} / ${pal.secondary})`);
    } catch {
      toast.error('No se pudieron leer los píxeles de esa URL; sube el PNG directo con «Subir PNG»');
    } finally {
      setExtractingColors(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setDetectedSwatches([]);
    setUrlPreviewCaptures([]);
    setBrandUrlInput(initial?.website_domain || '');
    setVisualKeywordsInput(Array.isArray(initial?.visual_keywords) ? initial.visual_keywords.join(', ') : '');
    setDefaultAvoidInput(Array.isArray(initial?.default_avoid_terms) ? initial.default_avoid_terms.join(', ') : '');
    if (initial?.id) {
      loadKitAssets(initial.id);
    } else {
      setKitAssets([]);
    }
    setForm({
      id: initial?.id,
      name: initial?.name || '',
      primary_color: initial?.primary_color || '#0176D3',
      secondary_color: initial?.secondary_color || '#032D60',
      accent_color: initial?.accent_color || '#EEF5FC',
      gradient_end_color: initial?.gradient_end_color || '',
      surface_color: initial?.surface_color || '#FFFFFF',
      logo_url: initial?.logo_url || '',
      logo_white_url: initial?.logo_white_url || '',
      signature_url: initial?.signature_url || '',
      website_domain: initial?.website_domain || '',
      industry: initial?.industry || '',
      font_family: initial?.font_family || 'Plus Jakarta Sans',
      voice_locale: initial?.voice_locale || 'es-GT-AndresNeural',
      language: initial?.language || 'es',
      country: initial?.country || '',
      default_music_mood: initial?.default_music_mood || 'auto',
      tone: initial?.tone || 'corporativo',
      audience_address: initial?.audience_address || 'usted',
      tagline: initial?.tagline || '',
      default_cta: initial?.default_cta || 'Solicite una demo',
      pronunciation_rules: Array.isArray(initial?.pronunciation_rules)
        ? initial.pronunciation_rules
            .filter((r) => r && (r.term || r.spoken))
            .map((r) => ({ term: String(r.term || ''), spoken: String(r.spoken || '') }))
        : [],
      privacy_guard_enabled: initial?.privacy_guard_enabled !== false,
      is_default: Boolean(initial?.is_default),
    });
  }, [open, initial]);

  if (!open) return null;

  const pronunciationRules: BrandPronunciationRule[] = Array.isArray(form.pronunciation_rules)
    ? form.pronunciation_rules
    : [];

  const updatePronunciationRule = (idx: number, field: 'term' | 'spoken', value: string) => {
    setForm((p) => {
      const next = [...(Array.isArray(p.pronunciation_rules) ? p.pronunciation_rules : [])];
      const current = next[idx] || { term: '', spoken: '' };
      next[idx] = { ...current, [field]: value };
      return { ...p, pronunciation_rules: next };
    });
  };

  const addPronunciationRule = () => {
    setForm((p) => ({
      ...p,
      pronunciation_rules: [
        ...(Array.isArray(p.pronunciation_rules) ? p.pronunciation_rules : []),
        { term: '', spoken: '' },
      ],
    }));
  };

  const removePronunciationRule = (idx: number) => {
    setForm((p) => ({
      ...p,
      pronunciation_rules: (Array.isArray(p.pronunciation_rules) ? p.pronunciation_rules : []).filter(
        (_r, i) => i !== idx,
      ),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = String(form.name || '').trim();
    if (cleanName.length < 2 || cleanName.toLowerCase() === 'general') {
      toast.error('Ingresa el nombre real de tu empresa o marca para guardar el Brand Kit.');
      return;
    }
    const cleanPronunciation = pronunciationRules
      .map((r) => ({ term: String(r.term || '').trim(), spoken: String(r.spoken || '').trim() }))
      .filter((r) => r.term.length > 0 && r.spoken.length > 0);
    const parseCsv = (raw: string) =>
      raw
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);
    await onSave({
      ...form,
      name: cleanName,
      industry: String(form.industry || '').trim(),
      website_domain: String(form.website_domain || '').trim(),
      gradient_end_color: String(form.gradient_end_color || '').trim(),
      signature_url: String(form.signature_url || '').trim() || null,
      visual_keywords: parseCsv(visualKeywordsInput),
      default_avoid_terms: parseCsv(defaultAvoidInput),
      font_family: String(form.font_family || 'Plus Jakarta Sans').trim() || 'Plus Jakarta Sans',
      language: form.language || 'es',
      country: String(form.country || '').trim() || null,
      default_music_mood: form.default_music_mood || 'auto',
      pronunciation_rules: cleanPronunciation,
    });
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-[#F8FAFC]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] flex items-center justify-center text-[#0176D3]">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#032D60]">
                {form.id ? 'Editar Brand Kit de Marca' : 'Nuevo Brand Kit de Marca'}
              </h3>
              <p className="text-[11px] text-slate-500">
                Fija logo oficial, colores y voz para que el agente nunca improvise tu identidad.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto text-xs">
          {/* Bloque 2: Auto-fill Brand Kit from Brand Website URL */}
          <div
            data-testid="brandkit-url-autofill"
            className="rounded-xl border border-[#C6DEF7] bg-[#F5F9FE] p-3.5 space-y-2"
          >
            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#0176D3]" />
              <span className="font-bold text-[#032D60]">Llenar Brand Kit automáticamente desde la web</span>
            </div>
            <p className="text-[10.5px] text-slate-600 leading-snug">
              Pega la URL de tu marca para extraer automáticamente logo, colores oficiales y capturas reales de las pantallas principales.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                data-testid="brandkit-autofill-url-input"
                value={brandUrlInput}
                onChange={(e) => setBrandUrlInput(e.target.value)}
                placeholder="https://tuempresa.com"
                className="flex-1 h-9 px-3 rounded-xl border border-[#C6DEF7] bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
              <button
                type="button"
                data-testid="btn-autofill-brand-url"
                disabled={analyzingUrl || !companyId}
                onClick={handleAnalyzeBrandUrl}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white font-bold cursor-pointer disabled:opacity-55 shrink-0 shadow-xs"
              >
                {analyzingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {analyzingUrl ? 'Analizando…' : 'Llenar desde URL'}
              </button>
            </div>
            {!form.id && urlPreviewCaptures.length > 0 && (
              <p className="text-[10px] font-semibold text-emerald-700">
                {urlPreviewCaptures.length} captura(s) detectada(s). Guarda el Brand Kit y vuelve a pulsar «Llenar desde URL» para guardarlas en la biblioteca privada de esta marca.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nombre de la marca *</label>
              <input
                required
                value={form.name || ''}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ej. Mi Empresa, Mi Marca"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Llamado a la acción (CTA)</label>
              <input
                value={form.default_cta || ''}
                onChange={(e) => setForm((p) => ({ ...p, default_cta: e.target.value }))}
                placeholder="Solicite una demo"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Propuesta de valor / Tagline</label>
            <input
              value={form.tagline || ''}
              onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
              placeholder="Ej. Ventas, inventario y operaciones en una sola plataforma"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
            />
          </div>

          {/* Preset palettes + custom hex */}
          <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-[#032D60]">Paleta de colores oficial</span>
                <SecurityHelpTip
                  align="left"
                  title="Detección automática desde tu logo"
                  text="Al subir el logo PNG de tu marca, detectamos automáticamente sus colores principales y generamos la paleta completa. También puedes tocar cualquier color detectado para elegirlo como primario."
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(form.logo_url || form.logo_white_url) && (
                  <button
                    type="button"
                    disabled={extractingColors}
                    onClick={handleDetectFromExistingLogo}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#032D60] text-white hover:bg-[#022147] text-[10px] font-bold cursor-pointer disabled:opacity-60"
                  >
                    {extractingColors ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Sparkles className="w-2.5 h-2.5" />}
                    Detectar del logo
                  </button>
                )}
                {PRESET_PALETTES.map((pr) => (
                  <button
                    key={pr.name}
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        primary_color: pr.primary,
                        secondary_color: pr.secondary,
                        accent_color: pr.accent,
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-slate-200 hover:border-[#0176D3] text-[10px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: pr.primary }} />
                    {pr.name}
                  </button>
                ))}
              </div>
            </div>

            {detectedSwatches.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white border border-[#C6DEF7] px-2.5 py-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0176D3]">
                  <Sparkles className="w-3 h-3" /> Colores detectados del logo (clic para usar como Primario):
                </span>
                <div className="flex items-center gap-1.5">
                  {detectedSwatches.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      title={`Usar ${hex} como primario y generar armonía`}
                      onClick={() => {
                        const h = deriveHarmonyFromPrimary(hex);
                        setForm((p) => ({
                          ...p,
                          primary_color: h.primary,
                          secondary_color: h.secondary,
                          accent_color: h.accent,
                        }));
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold cursor-pointer transition ${
                        form.primary_color?.toUpperCase() === hex.toUpperCase()
                          ? 'border-[#0176D3] bg-[#EEF5FC] text-[#032D60]'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full border border-black/10" style={{ background: hex }} />
                      {hex}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { key: 'primary_color', label: 'Primario' },
                { key: 'secondary_color', label: 'Secundario' },
                { key: 'accent_color', label: 'Acento / Inicio' },
              ].map((c) => (
                <div key={c.key} className="bg-white rounded-xl border border-slate-200 p-2 flex items-center gap-2">
                  <input
                    type="color"
                    value={(form as any)[c.key] || '#0176D3'}
                    onChange={(e) => setForm((p) => ({ ...p, [c.key]: e.target.value }))}
                    className="w-7 h-7 rounded-lg border-0 cursor-pointer bg-transparent"
                  />
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-slate-500">{c.label}</p>
                    <p className="text-[11px] font-mono font-bold text-slate-800 uppercase">
                      {(form as any)[c.key] || '#0176D3'}
                    </p>
                  </div>
                </div>
              ))}
              <div className="bg-white rounded-xl border border-slate-200 p-2 flex items-center gap-2">
                <input
                  type="color"
                  data-testid="brandkit-gradient-end-color"
                  value={form.gradient_end_color || form.secondary_color || '#032D60'}
                  onChange={(e) => setForm((p) => ({ ...p, gradient_end_color: e.target.value }))}
                  className="w-7 h-7 rounded-lg border-0 cursor-pointer bg-transparent"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[10px] font-semibold text-slate-500">Fin degradado</p>
                    {form.gradient_end_color && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, gradient_end_color: '' }))}
                        className="text-[9.5px] text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Quitar tercer color"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] font-mono font-bold text-slate-800 uppercase truncate">
                    {form.gradient_end_color || 'Auto'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Rubro, dominio visible y firma gráfica opcional */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" data-testid="brandkit-industry-domain-section">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Rubro / Industria principal</label>
              <ModernSelect
                hideTriggerBadge
                menuMinWidthClass="min-w-[230px]"
                testId="brandkit-industry-select"
                value={form.industry || ''}
                onChange={(val) => setForm((p) => ({ ...p, industry: val }))}
                options={[
                  { value: '', label: 'Automático según el tema', subtitle: 'Detecta por brief del formulario' },
                  { value: 'business', label: 'Empresas / Software B2B', subtitle: 'Oficina, equipos y gestión' },
                  { value: 'consulting', label: 'Consultoría / Transformación', subtitle: 'Liderazgo, procesos y estrategia' },
                  { value: 'accounting', label: 'Contabilidad / Finanzas', subtitle: 'Contadores, auditoría y reportes' },
                  { value: 'church', label: 'Iglesias / Comunidades', subtitle: 'Organizaciones y voluntariado' },
                  { value: 'real_estate', label: 'Inmobiliaria / Proyectos', subtitle: 'Propiedades, ventas y clientes' },
                  { value: 'dental', label: 'Odontología / Dental', subtitle: 'Clínica dental y pacientes' },
                  { value: 'health', label: 'Salud / Clínica Médica', subtitle: 'Doctores, farmacias y bienestar' },
                  { value: 'veterinary', label: 'Veterinaria / Mascotas', subtitle: 'Cuidado animal y clínica' },
                  { value: 'retail', label: 'Comercio / Retail / Tiendas', subtitle: 'Punto de venta y atención' },
                  { value: 'warehouse', label: 'Logística / Bodega / Ferretería', subtitle: 'Inventario y despachos' },
                  { value: 'restaurant', label: 'Restaurante / Café / Alimentos', subtitle: 'Cocina y servicio al cliente' },
                  { value: 'fitness', label: 'Gimnasio / Fitness / Bienestar', subtitle: 'Entrenamiento y clases' },
                  { value: 'education', label: 'Educación / Academia', subtitle: 'Cursos, docentes y estudiantes' },
                  { value: 'automotive', label: 'Automotriz / Taller', subtitle: 'Mecánica y servicio vehicular' },
                  { value: 'construction', label: 'Construcción / Arquitectura', subtitle: 'Obras, planos e ingeniería' },
                  { value: 'legal', label: 'Legal / Despacho Jurídico', subtitle: 'Abogados y contratos' },
                  { value: 'beauty', label: 'Belleza / Estética / Spa', subtitle: 'Salón y cuidado personal' },
                ]}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Dominio o web visible (opcional)</label>
              <input
                data-testid="brandkit-domain-input"
                value={form.website_domain || ''}
                onChange={(e) => setForm((p) => ({ ...p, website_domain: e.target.value }))}
                placeholder="Ej. miempresa.com"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
          </div>

          <div className="space-y-1.5" data-testid="brandkit-signature-section">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <label className="font-semibold text-slate-700">Firma gráfica oficial (opcional, para cierre y portada)</label>
                <SecurityHelpTip
                  align="left"
                  title="Firma gráfica opcional por marca"
                  text="Solo se muestra si subes una firma oficial en este Brand Kit. Si la dejas vacía, los reels y flyers cierran únicamente con tu logo y botón CTA."
                />
              </div>
              <div className="flex items-center gap-1.5">
                {form.signature_url && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, signature_url: '' }))}
                    className="px-2 py-0.5 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 text-[10.5px] font-semibold cursor-pointer"
                  >
                    Quitar
                  </button>
                )}
                {companyId && (
                  <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EEF5FC] text-[#0176D3] hover:bg-[#DCEBFA] text-[10.5px] font-bold cursor-pointer">
                    {uploadingLogo === 'signature' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                    Subir PNG
                    <input type="file" accept="image/png,image/webp,image/svg+xml" className="hidden" onChange={(e) => handleLogoFile(e, 'signature')} />
                  </label>
                )}
              </div>
            </div>
            <input
              data-testid="brandkit-signature-input"
              value={form.signature_url || ''}
              onChange={(e) => setForm((p) => ({ ...p, signature_url: e.target.value }))}
              placeholder="Opcional: sube PNG transparente o deja vacío si esta marca no usa firma"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
            />
            {form.signature_url && (
              <div className="h-10 rounded-lg border border-slate-200 bg-white px-2.5 flex items-center">
                <img src={form.signature_url} alt="Firma gráfica" className="max-h-7 max-w-full object-contain" />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Palabras clave visuales del stock (opcional)</label>
              <input
                data-testid="brandkit-visual-keywords-input"
                value={visualKeywordsInput}
                onChange={(e) => setVisualKeywordsInput(e.target.value)}
                placeholder="Ej. equipo moderno, tecnología, oficina luminosa"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Qué evitar siempre en esta marca (opcional)</label>
              <input
                data-testid="brandkit-default-avoid-input"
                value={defaultAvoidInput}
                onChange={(e) => setDefaultAvoidInput(e.target.value)}
                placeholder="Ej. salas vacías, oficinas oscuras, gráficos 3D"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-slate-700">Logo oficial (fondos claros)</label>
                {companyId && (
                  <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EEF5FC] text-[#0176D3] hover:bg-[#DCEBFA] text-[10.5px] font-bold cursor-pointer">
                    {uploadingLogo === 'light' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                    Subir PNG
                    <input type="file" accept="image/png,image/webp,image/svg+xml,image/jpeg" className="hidden" onChange={(e) => handleLogoFile(e, 'light')} />
                  </label>
                )}
              </div>
              <input
                value={form.logo_url || ''}
                onChange={(e) => setForm((p) => ({ ...p, logo_url: e.target.value }))}
                placeholder="Sube tu PNG o pega URL https://..."
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
              {form.logo_url && (
                <div className="h-10 rounded-lg border border-slate-200 bg-white px-2.5 flex items-center">
                  <img src={form.logo_url} alt="Logo claro" className="max-h-7 max-w-full object-contain" />
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-slate-700">Logo blanco (fondos oscuros)</label>
                {companyId && (
                  <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800 text-white hover:bg-slate-700 text-[10.5px] font-bold cursor-pointer">
                    {uploadingLogo === 'white' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                    Subir PNG
                    <input type="file" accept="image/png,image/webp,image/svg+xml,image/jpeg" className="hidden" onChange={(e) => handleLogoFile(e, 'white')} />
                  </label>
                )}
              </div>
              <input
                value={form.logo_white_url || ''}
                onChange={(e) => setForm((p) => ({ ...p, logo_white_url: e.target.value }))}
                placeholder="Sube PNG blanco o pega URL https://..."
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
              {form.logo_white_url && (
                <div className="h-10 rounded-lg border border-slate-700 bg-slate-900 px-2.5 flex items-center">
                  <img src={form.logo_white_url} alt="Logo blanco" className="max-h-7 max-w-full object-contain" />
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Voz comercial (Reels)</label>
              <ModernSelect
                dropUp
                hideTriggerBadge
                menuMinWidthClass="min-w-[240px]"
                value={form.voice_locale || 'es-GT-AndresNeural'}
                onChange={(val) => setForm((p) => ({ ...p, voice_locale: val }))}
                options={[
                  { value: 'es-GT-AndresNeural', label: 'Andrés (Guatemala)', subtitle: 'Locutor centroamericano cálido', recommended: true },
                  { value: 'es-SV-RodrigoNeural', label: 'Rodrigo (Centroamérica)', subtitle: 'Dinámico comercial neutro', recommended: true },
                  { value: 'es-MX-JorgeNeural', label: 'Jorge (México)', subtitle: 'Ejecutivo grave institucional' },
                  { value: 'es-GT-MartaNeural', label: 'Cristina (LATAM Fem.)', subtitle: 'Femenina cálida cercana' },
                  { value: 'es-US-PalomaNeural', label: 'Valentina (LATAM Fem.)', subtitle: 'Femenina moderna profesional' },
                ]}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Trato al cliente</label>
              <ModernSelect
                dropUp
                hideTriggerBadge
                menuMinWidthClass="min-w-[220px]"
                value={form.audience_address || 'usted'}
                onChange={(val) => setForm((p) => ({ ...p, audience_address: val as any }))}
                options={[
                  { value: 'usted', label: 'Usted', subtitle: 'Ejecutivo B2B formal', recommended: true },
                  { value: 'vos', label: 'Vos', subtitle: 'Cercano regional' },
                  { value: 'tu', label: 'Tú', subtitle: 'Moderno conversacional' },
                ]}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tono visual</label>
              <ModernSelect
                dropUp
                hideTriggerBadge
                menuAlignRight
                menuMinWidthClass="min-w-[230px]"
                value={form.tone || 'corporativo'}
                onChange={(val) => setForm((p) => ({ ...p, tone: val }))}
                options={[
                  { value: 'corporativo', label: 'Corporativo limpio', subtitle: 'Editorial luminoso', recommended: true },
                  { value: 'moderno', label: 'Moderno SaaS', subtitle: 'Dinámico tecnológico' },
                  { value: 'amigable', label: 'Cercano / Comercio', subtitle: 'Cálido y familiar' },
                  { value: 'urgente', label: 'Oferta / Acción rápida', subtitle: 'Conversión directa' },
                ]}
              />
            </div>
          </div>

          {/* Identidad tipográfica, idioma, país y música propia del Brand Kit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="brandkit-locale-typography-section">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tipografía de marca</label>
              <ModernSelect
                dropUp
                hideTriggerBadge
                menuMinWidthClass="min-w-[230px]"
                testId="brandkit-font-select"
                value={form.font_family || 'Plus Jakarta Sans'}
                onChange={(val) => setForm((p) => ({ ...p, font_family: val }))}
                options={[
                  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', subtitle: 'Moderna geométrica limpia', recommended: true },
                  { value: 'Inter', label: 'Inter', subtitle: 'Editorial SaaS y producto' },
                  { value: 'Montserrat', label: 'Montserrat', subtitle: 'Comercial con carácter' },
                  { value: 'Poppins', label: 'Poppins', subtitle: 'Cercana y contemporánea' },
                  { value: 'DM Sans', label: 'DM Sans', subtitle: 'Minimalista corporativa' },
                  { value: 'Merriweather', label: 'Merriweather', subtitle: 'Institucional serif elegante' },
                ]}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Música predeterminada (Reels)</label>
              <ModernSelect
                dropUp
                hideTriggerBadge
                menuAlignRight
                menuMinWidthClass="min-w-[240px]"
                testId="brandkit-music-select"
                value={form.default_music_mood || 'auto'}
                onChange={(val) => setForm((p) => ({ ...p, default_music_mood: val as any }))}
                options={[
                  { value: 'auto', label: 'Auto según acabado', subtitle: 'Ajuste automático al tono', recommended: true },
                  { value: 'corporate_pop', label: 'Corporate Pop', subtitle: 'Energía comercial moderna' },
                  { value: 'upbeat_acoustic', label: 'Acoustic Upbeat', subtitle: 'Cercana, luminosa y ágil' },
                  { value: 'warm_inspiring', label: 'Warm Inspiring', subtitle: 'Cálida e inspiracional' },
                  { value: 'clean_piano', label: 'Clean Piano', subtitle: 'Sobria y ejecutiva' },
                ]}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Idioma principal</label>
              <ModernSelect
                dropUp
                hideTriggerBadge
                menuMinWidthClass="min-w-[210px]"
                testId="brandkit-language-select"
                value={form.language || 'es'}
                onChange={(val) => setForm((p) => ({ ...p, language: val as 'es' | 'en' | 'pt' }))}
                options={[
                  { value: 'es', label: 'Español', subtitle: 'Guiones, copy y voz en español', recommended: true },
                  { value: 'en', label: 'English', subtitle: 'Scripts, copy and voice in English' },
                  { value: 'pt', label: 'Português', subtitle: 'Roteiros e voz em português' },
                ]}
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">País / Mercado objetivo</label>
              <input
                data-testid="brandkit-country-input"
                value={form.country || ''}
                onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                placeholder="Ej. México, Colombia, España, Internacional"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
          </div>

          {/* Capturas del producto y videos/fotos propios del Brand Kit */}
          <div
            data-testid="brandkit-assets-section"
            className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#0176D3]" />
                <span className="font-bold text-[#032D60]">
                  Capturas del producto, fotos y videos propios ({kitAssets.length})
                </span>
              </div>
              {companyId && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#032D60] text-white hover:bg-[#0176D3] text-[10px] font-bold cursor-pointer">
                    {uploadingAssetKind === 'capture' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                    Subir captura de producto
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="hidden"
                      disabled={Boolean(uploadingAssetKind)}
                      onChange={(e) => handleUploadKitMedia(e, 'capture')}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF5FC] text-[#0176D3] hover:bg-[#DCEBFA] text-[10px] font-bold cursor-pointer">
                    {uploadingAssetKind === 'media' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Film className="w-3 h-3" />}
                    Subir foto / video propio
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                      multiple
                      className="hidden"
                      disabled={Boolean(uploadingAssetKind)}
                      onChange={(e) => handleUploadKitMedia(e, 'media')}
                    />
                  </label>
                </div>
              )}
            </div>
            {!form.id ? (
              <p className="text-[10.5px] text-slate-500">
                Guarda primero el Brand Kit para subir capturas de tu software, fotos o clips propios aislados para esta marca.
              </p>
            ) : loadingKitAssets ? (
              <p className="text-[10.5px] text-slate-500 flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin text-[#0176D3]" /> Cargando biblioteca del Brand Kit…
              </p>
            ) : kitAssets.length === 0 ? (
              <p className="text-[10.5px] text-slate-500">
                Aún no hay capturas ni videos propios. Usa «Llenar desde URL» arriba o sube pantallas reales de tu producto aquí.
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-1">
                {kitAssets.map((asset) => {
                  const isVid = asset.asset_kind === 'video' || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(asset.url);
                  const isCap = asset.asset_kind === 'capture' || /\/captures\//i.test(asset.path);
                  return (
                    <div
                      key={asset.path}
                      className="relative group rounded-lg overflow-hidden border border-slate-200 bg-white"
                    >
                      <div className="aspect-[4/3] bg-slate-900 relative">
                        {isVid ? (
                          <video src={asset.url} muted playsInline className="w-full h-full object-cover" />
                        ) : (
                          <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
                        )}
                        <span
                          className={`absolute top-1 left-1 px-1 py-0.2 rounded text-[8px] font-extrabold text-white ${
                            isCap ? 'bg-emerald-600' : isVid ? 'bg-indigo-600' : 'bg-[#0176D3]'
                          }`}
                        >
                          {isCap ? 'Captura' : isVid ? 'Video' : 'Foto'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteKitAsset(asset)}
                          title="Eliminar archivo"
                          className="absolute top-1 right-1 p-1 rounded bg-slate-950/75 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                      <p className="px-1.5 py-1 text-[9px] font-semibold text-slate-700 truncate">{asset.name}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pronunciación personalizada (palabra -> cómo se dice) */}
          <div
            data-testid="brandkit-pronunciation-section"
            className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-[#0176D3]" />
                <span className="font-bold text-[#032D60]">Pronunciación (palabra → cómo se dice)</span>
                <SecurityHelpTip
                  align="left"
                  title="Guía fonética de tu marca"
                  text="Indica cómo debe pronunciar la locución tu marca, siglas o términos propios. En pantalla y subtítulos siempre se escribe la palabra original exacta."
                />
              </div>
              <button
                type="button"
                data-testid="btn-add-pronunciation-rule"
                onClick={addPronunciationRule}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF5FC] text-[#0176D3] hover:bg-[#DCEBFA] text-[10.5px] font-bold cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Agregar regla
              </button>
            </div>
            {pronunciationRules.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Sin reglas personalizadas todavía. Úsalo si el locutor debe leer tu marca, sitio web o alguna sigla con una pronunciación específica.
              </p>
            ) : (
              <div className="space-y-2">
                {pronunciationRules.map((rule, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={rule.term}
                      onChange={(e) => updatePronunciationRule(idx, 'term', e.target.value)}
                      placeholder="Palabra escrita (ej. MiMarca)"
                      className="col-span-5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/20 focus:border-[#0176D3]"
                    />
                    <span className="col-span-1 text-center text-slate-400 font-bold">→</span>
                    <input
                      value={rule.spoken}
                      onChange={(e) => updatePronunciationRule(idx, 'spoken', e.target.value)}
                      placeholder="Cómo se pronuncia (ej. mi már-ca)"
                      className="col-span-5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/20 focus:border-[#0176D3]"
                    />
                    <button
                      type="button"
                      onClick={() => removePronunciationRule(idx)}
                      title="Quitar regla"
                      className="col-span-1 h-8 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
              <div>
                <p className="font-bold text-emerald-900">Candado de Privacidad (Cero PII en anuncios)</p>
                <p className="text-[11px] text-emerald-800/80">
                  Bloquea y redacta automáticamente teléfonos, DUI, correos o nombres reales antes de publicar cualquier pieza.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={form.privacy_guard_enabled !== false}
              onChange={(e) => setForm((p) => ({ ...p, privacy_guard_enabled: e.target.checked }))}
              className="mt-1 h-4 w-4 accent-[#0176D3] cursor-pointer"
            />
          </div>

          <label className="flex items-center gap-2 text-slate-700 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.is_default)}
              onChange={(e) => setForm((p) => ({ ...p, is_default: e.target.checked }))}
              className="h-4 w-4 accent-[#0176D3]"
            />
            Usar como Brand Kit predeterminado de la empresa
          </label>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Guardar Brand Kit
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
