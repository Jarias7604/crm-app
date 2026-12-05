import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Upload,
  Send,
  Loader2,
  Video,
  Sparkles,
  Clock,
  Star,
  ChevronDown,
  Check,
  Globe,
  Hash,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Copy,
  ShieldCheck,
  X,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { socialPublishService, type SocialAccount, type SocialPost } from '../../services/social/socialPublishService';
import { supabase } from '../../services/supabase';
import { useSocialAgencyAccess } from '../../hooks/useSocialAgencyAccess';
import { filterAccountsForAgency } from '../../services/social/socialAgencyService';

// ── BRAND SVG ICONS (preserved exports) ─────────────────────────────────────

export const FacebookIcon = ({ size = 18, color = '#1877F2', className = '' }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

export const InstagramIcon = ({ size = 18, className = '' }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="url(#ig-gradient-sh2)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <linearGradient id="ig-gradient-sh2" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#fdf497" />
        <stop offset="5%" stopColor="#fdf497" />
        <stop offset="45%" stopColor="#fd5949" />
        <stop offset="60%" stopColor="#d6249f" />
        <stop offset="90%" stopColor="#285AEB" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
  </svg>
);

export const TikTokIcon = ({ size = 18, className = '' }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="#0f172a">
    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.02 1.59 4.23.85.99 2.0 1.69 3.25 2.02v3.8c-1.57-.16-3.07-.84-4.22-1.91-.12-.11-.22-.24-.33-.36v7.89c.04 2.44-1.2 4.77-3.26 6.07-2.07 1.3-4.75 1.44-6.95.36-2.2-1.08-3.69-3.28-3.92-5.73-.3-3.2 1.87-6.27 4.96-7.05 1.27-.32 2.6-.2 3.79.34v4.06c-.79-.5-1.74-.69-2.67-.51-1.39.26-2.42 1.48-2.52 2.9-.1 1.76 1.24 3.29 3.0 3.4 1.76.11 3.32-1.15 3.51-2.91.03-.27.04-.54.04-.81V.02z" />
  </svg>
);

export const YouTubeIcon = ({ size = 18, className = '' }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="#DC2626">
    <path d="M23.498 6.163a3.003 3.003 0 0 0-2.11-2.108C19.518 3.535 12 3.535 12 3.535s-7.518 0-9.388.52a3.005 3.005 0 0 0-2.11 2.108C0 8.033 0 12 0 12s0 3.967.502 5.837a3.003 3.003 0 0 0 2.11 2.108c1.87.52 9.388.52 9.388.52s7.518 0 9.388-.52a3.003 3.003 0 0 0 2.11-2.108C24 15.967 24 12 24 12s0-3.967-.502-5.837zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

const PLATFORM_META: Record<string, { icon: React.ComponentType<any>; color: string; label: string }> = {
  facebook: { icon: FacebookIcon, color: '#1877F2', label: 'Facebook' },
  instagram: { icon: InstagramIcon, color: '#E1306C', label: 'Instagram' },
  tiktok: { icon: TikTokIcon, color: '#0f172a', label: 'TikTok' },
  youtube: { icon: YouTubeIcon, color: '#DC2626', label: 'YouTube' },
};

const TONES = ['Profesional', 'Urgente', 'Premium', 'Amigable', 'Informal'];

interface ViralityResult {
  score: number;
  label: string;
  tone: 'idle' | 'low' | 'mid' | 'high';
  tips: Array<{ ok: boolean; text: string; detail: string }>;
}

function getViralityScore(caption: string, platform: string, hasMedia: boolean): ViralityResult {
  let score = 0;
  const tips: Array<{ ok: boolean; text: string; detail: string }> = [];

  const mediaOk = hasMedia;
  tips.push({ ok: mediaOk, text: 'Imagen o video adjunto', detail: 'Posts con visual obtienen 2.3x más alcance orgánico.' });
  if (mediaOk) score += 25;

  const hasCaption = caption.trim().length > 10;
  tips.push({ ok: hasCaption, text: 'Texto redactado', detail: 'Un texto claro aumenta el tiempo de lectura.' });
  if (hasCaption) score += 10;

  const len = caption.trim().length;
  const optimalLen = platform === 'facebook' ? len >= 40 && len <= 300 : len >= 100 && len <= 220;
  const lenLabel = platform === 'facebook' ? '40–300 caracteres (FB)' : '100–220 caracteres (IG)';
  tips.push({ ok: optimalLen, text: `Longitud ideal: ${lenLabel}`, detail: 'Rango recomendado por Meta para mayor retención.' });
  if (optimalLen) score += 15;

  const hasEmoji = /\p{Emoji}/u.test(caption);
  tips.push({ ok: hasEmoji, text: 'Acentos visuales claros', detail: 'Resaltan el gancho inicial en el feed móvil.' });
  if (hasEmoji) score += 10;

  const ctaWords = ['escríbenos', 'llama', 'contáctanos', 'visita', 'descubre', 'agenda', 'reserva', 'compra', 'obtén', 'haz clic', 'click', 'link', 'bio', 'dm', 'mensaje', 'conoce', 'descarga', 'regístrate'];
  const hasCTA = ctaWords.some((w) => caption.toLowerCase().includes(w));
  tips.push({ ok: hasCTA, text: 'Incluye llamado a la acción (CTA)', detail: 'Invita explícitamente a escribir, agendar o comentar.' });
  if (hasCTA) score += 15;

  const hashtagCount = (caption.match(/#\w+/g) || []).length;
  const optimalHashtags = platform === 'instagram' ? hashtagCount >= 3 && hashtagCount <= 5 : hashtagCount >= 1 && hashtagCount <= 2;
  const hashtagLabel = platform === 'instagram' ? '3–5 hashtags (IG)' : '1–2 hashtags (FB)';
  tips.push({ ok: optimalHashtags, text: `Hashtags: ${hashtagLabel}`, detail: 'Evita saturar el texto para no perder alcance.' });
  if (optimalHashtags) score += 10;

  if (platform === 'instagram') {
    const noLink = !/https?:\/\//i.test(caption);
    tips.push({ ok: noLink, text: 'Sin enlaces en texto (IG)', detail: 'Instagram reduce alcance si detecta URLs crudas.' });
    if (noLink) score += 10;
  }

  const firstLine = caption.trim().split('\n')[0].toLowerCase();
  const hookWords = ['¿', 'cómo', 'por qué', 'el secreto', 'la verdad', 'descubre', 'alerta', 'nuevo', 'gratis', 'exclusivo', 'ya', 'ahora'];
  const hasHook = hookWords.some((w) => firstLine.includes(w));
  tips.push({ ok: hasHook, text: 'Gancho en primera línea', detail: 'La primera frase define si el lector se detiene.' });
  if (hasHook) score += 5;

  score = Math.min(100, Math.max(0, score));

  if (!hasMedia && !caption.trim()) {
    return { score: 0, label: 'Listo para redactar', tone: 'idle', tips };
  }
  if (score >= 75) return { score, label: 'Óptimo para publicar', tone: 'high', tips };
  if (score >= 45) return { score, label: 'Buen alcance estimado', tone: 'mid', tips };
  return { score, label: 'Mejorable antes de salir', tone: 'low', tips };
}

function groupByPlatform(accounts: SocialAccount[]) {
  const map: Record<string, SocialAccount[]> = {};
  for (const a of accounts) {
    if (!PLATFORM_META[a.platform]) continue;
    if (!map[a.platform]) map[a.platform] = [];
    map[a.platform].push(a);
  }
  return map;
}

function ModernAccountDropdown({
  platform,
  accounts,
  selected,
  onChange,
}: {
  platform: string;
  accounts: SocialAccount[];
  selected: SocialAccount | null;
  onChange: (a: SocialAccount | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const meta = PLATFORM_META[platform] || PLATFORM_META.facebook;
  const BrandIcon = meta.icon;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border bg-white text-left transition-all cursor-pointer ${
          open
            ? 'border-[#0176D3] ring-2 ring-[#0176D3]/15 shadow-xs'
            : selected
              ? 'border-slate-200/90 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
              : 'border-dashed border-slate-300 hover:border-slate-400 bg-slate-50/40'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0">
            <BrandIcon size={16} />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">
              {selected ? selected.display_name || selected.account_name : `No publicar en ${meta.label}`}
            </div>
            <div className="text-[10.5px] text-slate-500 flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${selected ? 'bg-emerald-500' : 'bg-slate-300'}`} />
              <span>{selected ? `${meta.label} conectado` : 'Omitido en esta publicación'}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {selected?.is_default && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${open ? 'rotate-180 text-[#0176D3]' : ''}`}
          />
        </div>
      </button>

      {open && (
        <div className="absolute top-full left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200/90 rounded-xl shadow-[0_16px_40px_rgba(15,23,42,0.14)] overflow-hidden p-1">
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            className={`w-full px-3 py-2 rounded-lg text-left text-xs font-medium transition cursor-pointer flex items-center justify-between ${
              !selected ? 'bg-slate-100 text-slate-900 font-semibold' : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <span>No publicar en {meta.label}</span>
            {!selected && <Check className="w-3.5 h-3.5 text-slate-700" />}
          </button>
          {accounts.map((a) => {
            const active = selected?.id === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onChange(a);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg text-left transition cursor-pointer flex items-center justify-between gap-2.5 ${
                  active ? 'bg-[#EEF5FC] text-[#0176D3]' : 'hover:bg-slate-50 text-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandIcon size={15} />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{a.display_name || a.account_name}</div>
                    <div className="text-[10px] text-slate-400 font-mono truncate">ID {a.account_id}</div>
                  </div>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-[#0176D3] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function dataURLtoFile(dataurl: string, filename: string): File {
  const arr = dataurl.split(',');
  const mime = arr[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mime });
}

export default function SocialHub() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const flyerUrl = searchParams.get('flyerUrl') || '';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { access: agencyAccess, policy: agencyPolicy, isAgencyScoped } = useSocialAgencyAccess();

  const [rawAccounts, setRawAccounts] = useState<SocialAccount[]>([]);
  const [rawRecentPosts, setRawRecentPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);

  // Strictly organic publishable platforms only (NEVER meta_ads!)
  const accounts = useMemo(() => {
    const scoped = isAgencyScoped ? filterAccountsForAgency(rawAccounts, agencyAccess) : rawAccounts;
    return scoped.filter((a) => a.platform !== 'meta_ads' && Boolean(PLATFORM_META[a.platform]));
  }, [rawAccounts, isAgencyScoped, agencyAccess]);

  const recentPosts = useMemo(() => {
    if (!isAgencyScoped) return rawRecentPosts;
    const allowedIds = new Set<string>();
    for (const a of accounts) {
      if (a.id) allowedIds.add(String(a.id));
      if (a.account_id) allowedIds.add(String(a.account_id));
      const pId = (a.metadata as any)?.page_id;
      if (pId) allowedIds.add(String(pId));
    }
    if (allowedIds.size === 0) return [];
    return rawRecentPosts.filter((p: any) => {
      const targets = Array.isArray(p.target_account_ids) ? p.target_account_ids : [];
      if (targets.length === 0) return false;
      return targets.some((t: any) => allowedIds.has(String(t?.account_id || '')));
    });
  }, [rawRecentPosts, isAgencyScoped, accounts]);

  const [contentUrl, setContentUrl] = useState(flyerUrl);
  const [contentType, setContentType] = useState<'image' | 'video' | 'reel'>('image');
  const [uploading, setUploading] = useState(false);

  const [captions, setCaptions] = useState<Record<string, string>>({ facebook: '', instagram: '' });
  const [generatingCaption, setGeneratingCaption] = useState<string | null>(null);
  const [selectedTone, setSelectedTone] = useState('Profesional');
  const [previewPlatform, setPreviewPlatform] = useState('facebook');
  const [publishing, setPublishing] = useState(false);
  const [showMetaTips, setShowMetaTips] = useState(false);
  const [generatingHashtags, setGeneratingHashtags] = useState(false);
  const [suggestedHashtags, setSuggestedHashtags] = useState<string[]>([]);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [associatedFlyerId, setAssociatedFlyerId] = useState<string | null>(null);

  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, SocialAccount | null>>({
    facebook: null,
    instagram: null,
  });

  useEffect(() => {
    loadData();
  }, [profile?.company_id]);

  // Read flyer from Flyer Studio via sessionStorage (non-agency only)
  useEffect(() => {
    if (!profile?.company_id || isAgencyScoped) return;

    const prefill = sessionStorage.getItem('socialhub_prefill_image');
    if (prefill) {
      if (prefill.startsWith('data:')) {
        setUploading(true);
        sessionStorage.removeItem('socialhub_prefill_image');
        const uploadPrefill = async () => {
          try {
            const file = dataURLtoFile(prefill, 'flyer.jpg');
            const url = await socialPublishService.uploadContent(file, profile.company_id!);
            setContentUrl(url);
            setContentType('image');
            toast.success('Flyer cargado desde Flyer Studio');
          } catch {
            toast.error('Error al procesar el flyer. Intenta subirlo manualmente.');
          } finally {
            setUploading(false);
          }
        };
        uploadPrefill();
      } else {
        setContentUrl(prefill);
        setContentType('image');
        sessionStorage.removeItem('socialhub_prefill_image');
        toast.success('Flyer cargado desde Flyer Studio');
      }

      const prefillMeta = sessionStorage.getItem('socialhub_prefill_meta');
      if (prefillMeta) {
        try {
          const meta = JSON.parse(prefillMeta);
          sessionStorage.removeItem('socialhub_prefill_meta');
          if (meta.flyerId) setAssociatedFlyerId(meta.flyerId);
          const context = meta.title
            ? `Flyer titulado "${meta.title}" con diseño: ${meta.prompt || ''}`
            : meta.prompt || 'Facturación instantánea y declaraciones para PYMEs';
          setGeneratingCaption('facebook');
          Promise.all([
            socialPublishService.generateCaption('facebook', context, selectedTone, profile.company_id),
            socialPublishService.generateCaption('instagram', context, selectedTone, profile.company_id),
          ])
            .then(([fbText, igText]) => {
              const link = meta.flyerId ? `\n\n${window.location.origin}/public/flyer/${meta.flyerId}` : '';
              setCaptions({ facebook: fbText + link, instagram: igText + link });
              toast.success('Copy sugerido con IA');
            })
            .catch(() => {})
            .finally(() => setGeneratingCaption(null));
        } catch {
          // ignore
        }
      }
    }
  }, [profile?.company_id, isAgencyScoped]);

  useEffect(() => {
    if (profile?.company_id && flyerUrl && !isAgencyScoped) {
      autoGenerateCaptions();
    }
  }, [profile?.company_id, flyerUrl, isAgencyScoped]);

  async function autoGenerateCaptions() {
    if (!profile?.company_id) return;
    setGeneratingCaption('facebook');
    try {
      const { data: flyerData } = await supabase
        .from('flyer_assets')
        .select('titulo, prompt_used')
        .eq('image_url', flyerUrl)
        .maybeSingle();

      const context = flyerData
        ? `Flyer titulado "${flyerData.titulo || ''}" con diseño: ${flyerData.prompt_used || ''}`
        : 'Facturación instantánea y declaraciones para PYMEs';

      const [fbText, igText] = await Promise.all([
        socialPublishService.generateCaption('facebook', context, selectedTone, profile.company_id),
        socialPublishService.generateCaption('instagram', context, selectedTone, profile.company_id),
      ]);
      setCaptions({ facebook: fbText, instagram: igText });
    } catch {
      // non-blocking
    } finally {
      setGeneratingCaption(null);
    }
  }

  async function loadData() {
    setLoading(true);
    try {
      const [accs, posts] = await Promise.all([
        socialPublishService.getAccounts(),
        socialPublishService.getPosts(),
      ]);
      setRawAccounts(accs);
      setRawRecentPosts(posts);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  const grouped = useMemo(() => groupByPlatform(accounts), [accounts]);
  const activePlatforms = useMemo(() => {
    const keys = Object.keys(grouped).filter((p) => PLATFORM_META[p]);
    return keys.length > 0 ? keys : ['facebook', 'instagram'];
  }, [grouped]);

  useEffect(() => {
    const autoSelect: Record<string, SocialAccount | null> = {};
    for (const [plat, list] of Object.entries(grouped)) {
      if (!PLATFORM_META[plat]) continue;
      autoSelect[plat] = list.find((a) => a.is_default) || list[0] || null;
    }
    setSelectedAccounts(autoSelect);
    if (Object.keys(grouped).length > 0 && !grouped[previewPlatform]) {
      setPreviewPlatform(Object.keys(grouped)[0]);
    }
  }, [grouped]);

  const viralityResult = useMemo(
    () => getViralityScore(captions[previewPlatform] || '', previewPlatform, Boolean(contentUrl)),
    [captions, previewPlatform, contentUrl],
  );

  async function handleGenerateHashtags() {
    const caption = captions[previewPlatform];
    if (!caption?.trim()) {
      toast.error('Escribe primero el texto del post');
      return;
    }
    setGeneratingHashtags(true);
    setSuggestedHashtags([]);
    try {
      const { data, error } = await supabase.functions.invoke('ai-chat', {
        body: {
          messages: [
            {
              role: 'system',
              content:
                'Eres un experto en marketing digital de El Salvador. Responde SOLO con una lista de hashtags separados por espacios, sin explicaciones.',
            },
            {
              role: 'user',
              content: `Genera exactamente ${previewPlatform === 'instagram' ? 5 : 2} hashtags de alto impacto para este caption de ${previewPlatform === 'instagram' ? 'Instagram' : 'Facebook'}: "${caption.substring(0, 200)}"`,
            },
          ],
          companyId: profile?.company_id,
        },
      });
      if (error) throw error;
      const raw: string = data?.content || data?.response || '';
      const tags = raw.match(/#\w+/g) || raw.split(/\s+/).filter((w: string) => w.startsWith('#'));
      if (tags.length === 0) throw new Error('No hashtags returned');
      setSuggestedHashtags(tags.slice(0, previewPlatform === 'instagram' ? 5 : 2));
    } catch {
      toast.error('Error generando hashtags');
    } finally {
      setGeneratingHashtags(false);
    }
  }

  function applyHashtags() {
    if (!suggestedHashtags.length) return;
    const current = captions[previewPlatform] || '';
    setCaptions((prev) => ({ ...prev, [previewPlatform]: `${current.trim()}\n\n${suggestedHashtags.join(' ')}` }));
    setSuggestedHashtags([]);
    toast.success('Hashtags agregados al texto');
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile?.company_id) return;
    const isVideoFile = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);
    if (isVideoFile && file.size > 100 * 1024 * 1024) {
      toast.error('El video supera los 100 MB recomendados para Reels/Video. Comprímelo a MP4 (H.264).');
      if (e.target) e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      let nextType: 'image' | 'video' | 'reel' = 'image';
      if (isVideoFile) {
        const isVertical = await new Promise<boolean>((resolve) => {
          try {
            const objUrl = URL.createObjectURL(file);
            const v = document.createElement('video');
            v.preload = 'metadata';
            const done = (val: boolean) => {
              try { URL.revokeObjectURL(objUrl); } catch {}
              resolve(val);
            };
            const timer = setTimeout(() => done(true), 2500);
            v.onloadedmetadata = () => {
              clearTimeout(timer);
              done(v.videoHeight > v.videoWidth);
            };
            v.onerror = () => {
              clearTimeout(timer);
              done(true);
            };
            v.src = objUrl;
          } catch {
            resolve(true);
          }
        });
        nextType = isVertical ? 'reel' : 'video';
      }
      const url = await socialPublishService.uploadContent(file, profile.company_id);
      setContentUrl(url);
      setContentType(nextType);
      toast.success(
        nextType === 'reel'
          ? 'Reel vertical (9:16) listo para publicar en FB e IG'
          : nextType === 'video'
            ? 'Video listo para publicar'
            : 'Archivo multimedia listo',
      );
      if (profile.company_id && !captions.facebook && !captions.instagram) {
        setGeneratingCaption('facebook');
        try {
          const context = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');
          const [fbText, igText] = await Promise.all([
            socialPublishService.generateCaption('facebook', context, selectedTone, profile.company_id),
            socialPublishService.generateCaption('instagram', context, selectedTone, profile.company_id),
          ]);
          setCaptions({ facebook: fbText, instagram: igText });
        } catch {
          // non-blocking
        } finally {
          setGeneratingCaption(null);
        }
      }
    } catch {
      toast.error('Error al subir archivo');
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  }

  async function handleAICaption(platform: string) {
    const originalText = captions[platform] || '';
    if (!contentUrl && !originalText.trim()) {
      toast.error('Escribe una idea o sube tu imagen/video primero');
      return;
    }
    setGeneratingCaption(platform);
    try {
      const seedContent = originalText.trim() || 'Contenido de marketing profesional para mi empresa';
      const text = await socialPublishService.generateCaption(
        platform,
        seedContent,
        selectedTone,
        profile?.company_id || '',
      );
      const link = associatedFlyerId ? `\n\n${window.location.origin}/public/flyer/${associatedFlyerId}` : '';
      setCaptions((prev) => ({ ...prev, [platform]: text + link }));
      toast.success(`Texto optimizado para ${PLATFORM_META[platform]?.label || platform}`);
    } catch (err: any) {
      setCaptions((prev) => ({ ...prev, [platform]: originalText }));
      toast.error(err.message || 'Error optimizando texto');
    } finally {
      setGeneratingCaption(null);
    }
  }

  function handleCopyCaptionToAll() {
    const src = (captions[previewPlatform] || '').trim();
    if (!src) {
      toast.error('Escribe un texto primero');
      return;
    }
    const next = { ...captions };
    for (const p of activePlatforms) {
      next[p] = src;
    }
    setCaptions(next);
    toast.success('Texto replicado en todas las redes activas');
  }

  async function handlePublish() {
    if (!contentUrl) {
      toast.error('Sube una imagen o video primero');
      return;
    }
    const toPublish = Object.entries(selectedAccounts).filter(
      ([plat, a]) => a !== null && Boolean(PLATFORM_META[plat]),
    ) as Array<[string, SocialAccount]>;
    if (!toPublish.length) {
      toast.error('Selecciona al menos una red de destino');
      return;
    }

    setPublishing(true);
    const requiresApproval = isAgencyScoped && agencyPolicy.publishRequiresApproval;
    const tid = toast.loading(requiresApproval ? 'Guardando borrador…' : 'Publicando…');
    try {
      const post = await socialPublishService.createPost({
        company_id: profile!.company_id!,
        content_url: contentUrl,
        content_type: contentType,
        captions,
        platforms: toPublish.map(([p]) => p),
        status: 'draft',
        target_account_ids: toPublish.map(([p, a]) => ({
          platform: p,
          account_id: a.account_id!,
          account_name: a.display_name || a.account_name,
        })),
      } as any);
      if (requiresApproval) {
        toast.dismiss(tid);
        toast.success('Guardado en Borradores para revisión del Administrador');
        loadData();
        return;
      }
      const results = await socialPublishService.publish(
        post.id,
        toPublish.map(([p, a]) => ({ platform: p, account_id: a.account_id! })),
      );
      toast.dismiss(tid);
      const ok = Object.entries(results)
        .filter(([, r]: any) => r?.success)
        .map(([p]) => p.split('_')[0]);
      const fail = Object.entries(results)
        .filter(([, r]: any) => r?.error)
        .map(([p]) => p.split('_')[0]);
      if (ok.length) toast.success(`Publicado en: ${ok.join(', ')}`);
      if (fail.length) toast.error(`Falló en: ${fail.join(', ')}`);
      loadData();
    } catch (err: any) {
      toast.dismiss(tid);
      toast.error(err.message || 'No se pudo completar la publicación');
    } finally {
      setPublishing(false);
    }
  }

  const selectedDestinations = useMemo(
    () =>
      Object.entries(selectedAccounts).filter(
        ([plat, a]) => a !== null && Boolean(PLATFORM_META[plat]),
      ) as Array<[string, SocialAccount]>,
    [selectedAccounts],
  );
  const selectedCount = selectedDestinations.length;
  const requiresApproval = isAgencyScoped && agencyPolicy.publishRequiresApproval;
  const currentCaption = captions[previewPlatform] || '';
  const activeAccountForPreview = selectedAccounts[previewPlatform] || grouped[previewPlatform]?.[0] || null;
  const activeAccountLabel =
    activeAccountForPreview?.display_name || activeAccountForPreview?.account_name || 'Tu página';

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#F8FAFC] flex flex-col">
      {/* Clean Executive Header */}
      <header className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {!isAgencyScoped && (
            <button
              type="button"
              onClick={() => navigate('/marketing/planning')}
              className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer shrink-0"
              title="Volver a Planning"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#032D60] leading-tight">
              Panel de Publicación
            </h1>
            <p className="text-[11.5px] text-slate-500">
              {requiresApproval
                ? 'Prepara tus artes y copys — se guardan como borrador para aprobación del Administrador.'
                : 'Sube tu arte o video, redacta el texto y publica en tus redes conectadas.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {requiresApproval && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-[11px] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Requiere aprobación del Admin (solo borradores)
            </span>
          )}
          {(!isAgencyScoped || agencyPolicy.canPlanning) && (
            <button
              type="button"
              onClick={() => navigate('/marketing/planning')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              Calendario Planning
            </button>
          )}
          {!isAgencyScoped && (
            <button
              type="button"
              onClick={() => navigate('/company/social-accounts')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#C6DEF7] bg-[#EEF5FC] hover:bg-[#E1EFFB] text-xs font-semibold text-[#032D60] transition cursor-pointer"
            >
              Gestionar cuentas
            </button>
          )}
        </div>
      </header>

      {/* Main 12-Column Responsive Workspace */}
      <div className="flex-1 max-w-[1540px] w-full mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ── LEFT (3 cols): Media + Tone + History ── */}
        <div className="lg:col-span-3 space-y-4">
          {/* Multimedia Uploader */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">1. Multimedia</span>
              {contentUrl && (
                <button
                  type="button"
                  onClick={() => setContentUrl('')}
                  className="text-[11px] font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  Quitar
                </button>
              )}
            </div>

            <div
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition flex flex-col items-center justify-center gap-2 ${
                contentUrl
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-200 hover:border-[#0176D3]/50 bg-slate-50/60 hover:bg-blue-50/20'
              }`}
            >
              {uploading ? (
                <>
                  <Loader2 className="w-6 h-6 text-[#0176D3] animate-spin" />
                  <span className="text-xs font-semibold text-slate-600">Subiendo archivo…</span>
                </>
              ) : contentUrl ? (
                <>
                  {contentType === 'image' ? (
                    <img
                      src={contentUrl}
                      alt="Vista previa"
                      className="max-h-36 w-full object-cover rounded-lg border border-slate-200/80"
                    />
                  ) : (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="w-full flex flex-col items-center gap-1.5"
                    >
                      <video
                        src={contentUrl}
                        controls
                        playsInline
                        muted
                        className={`rounded-lg border border-slate-200 bg-slate-950 ${
                          contentType === 'reel' ? 'max-h-44 aspect-[9/16] object-cover' : 'max-h-36 w-full object-contain'
                        }`}
                      />
                      <span className="text-[11px] font-semibold text-emerald-700">
                        {contentType === 'reel' ? 'Reel vertical (9:16) listo' : 'Video listo para publicar'}
                      </span>
                    </div>
                  )}
                  <span className="text-[11px] font-semibold text-[#0176D3] mt-1">Cambiar archivo</span>
                </>
              ) : (
                <>
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-center text-slate-500">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800">Subir imagen, video o Reel</div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">PNG, JPG, MP4 o MOV (Post o Reel 9:16)</div>
                  </div>
                </>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/mp4,video/quicktime,video/webm"
              onChange={handleUpload}
              className="hidden"
            />

            {contentUrl && (contentType === 'video' || contentType === 'reel') && (
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold text-slate-600">Formato de video</span>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setContentType('reel')}
                      className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                        contentType === 'reel' ? 'bg-[#032D60] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Reel (9:16)
                    </button>
                    <button
                      type="button"
                      onClick={() => setContentType('video')}
                      className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                        contentType === 'video' ? 'bg-[#032D60] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Video feed
                    </button>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 leading-snug">
                  Facebook publica como {contentType === 'reel' ? 'Reel nativo' : 'video de página'}; Instagram publica todo video como Reel (compartido en feed). Recomendado: MP4 H.264, 9:16, audio AAC, ≤ 90s.
                </p>
              </div>
            )}

            {!isAgencyScoped && (
              <button
                type="button"
                onClick={() => navigate('/marketing/flyers')}
                className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#0176D3]" />
                Importar desde Flyer Studio
              </button>
            )}
          </div>

          {/* Brand Tone */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Tono del copy IA</div>
            <div className="flex flex-wrap gap-1.5">
              {TONES.map((t) => {
                const active = selectedTone === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSelectedTone(t)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      active
                        ? 'bg-[#032D60] border-[#032D60] text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recent Activity */}
          {recentPosts.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Actividad reciente</div>
              <div className="divide-y divide-slate-100">
                {recentPosts.slice(0, 5).map((p) => {
                  const postDate = new Date(p.created_at);
                  const dateLabel = postDate.toLocaleDateString('es-SV', { day: '2-digit', month: 'short' });
                  const statusCfg =
                    p.status === 'published'
                      ? { dot: 'bg-emerald-500', text: 'Publicado', cls: 'text-emerald-700' }
                      : p.status === 'scheduled'
                        ? { dot: 'bg-[#0176D3]', text: 'Programado', cls: 'text-[#0176D3]' }
                        : p.status === 'failed'
                          ? { dot: 'bg-rose-500', text: 'Error', cls: 'text-rose-700' }
                          : { dot: 'bg-amber-500', text: 'Borrador', cls: 'text-amber-700' };
                  return (
                    <div key={p.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusCfg.dot}`} />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-semibold text-slate-800 capitalize truncate">
                            {(p.platforms || []).join(' · ')}
                          </div>
                          <div className={`text-[10px] font-semibold ${statusCfg.cls}`}>{statusCfg.text}</div>
                        </div>
                      </div>
                      <span className="text-[10.5px] text-slate-400 shrink-0">{dateLabel}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ── CENTER (5 cols): Destination + Copy Composer ── */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">2. Redactar publicación</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Ajusta destino y texto por red social antes de publicar.
              </p>
            </div>
            {activePlatforms.length > 1 && (
              <button
                type="button"
                onClick={handleCopyCaptionToAll}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 transition cursor-pointer"
                title="Copiar este texto a todas las redes"
              >
                <Copy className="w-3 h-3" />
                Aplicar a todas
              </button>
            )}
          </div>

          {/* Segmented Platform Switcher */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/70">
            {activePlatforms.map((p) => {
              const m = PLATFORM_META[p];
              if (!m) return null;
              const BrandIcon = m.icon;
              const isActive = previewPlatform === p;
              const isSelectedForPost = Boolean(selectedAccounts[p]);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPreviewPlatform(p)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <BrandIcon size={14} />
                  <span>{m.label}</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${isSelectedForPost ? 'bg-emerald-500' : 'bg-slate-300'}`}
                    title={isSelectedForPost ? 'Incluida en esta publicación' : 'Desactivada'}
                  />
                </button>
              );
            })}
          </div>

          {/* Destination Account Selector */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Cuenta destino ({PLATFORM_META[previewPlatform]?.label || previewPlatform})
            </label>
            <ModernAccountDropdown
              platform={previewPlatform}
              accounts={grouped[previewPlatform] || []}
              selected={selectedAccounts[previewPlatform] || null}
              onChange={(a) => setSelectedAccounts((prev) => ({ ...prev, [previewPlatform]: a }))}
            />
            {!loading && (grouped[previewPlatform] || []).length === 0 && (
              <div className="rounded-xl bg-rose-50/80 border border-rose-200 px-3 py-2 text-[11px] text-rose-800">
                {isAgencyScoped ? (
                  <span>
                    No tienes páginas asignadas de {PLATFORM_META[previewPlatform]?.label}. Solicita al Administrador
                    habilitar la marca.
                  </span>
                ) : (
                  <span>
                    Sin cuenta conectada de {PLATFORM_META[previewPlatform]?.label}.{' '}
                    <button
                      type="button"
                      onClick={() => navigate('/company/social-accounts')}
                      className="font-bold underline text-[#0176D3] cursor-pointer"
                    >
                      Conectar ahora
                    </button>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Caption Composer Card */}
          <div className="rounded-xl border border-slate-200/90 focus-within:border-[#0176D3] focus-within:ring-2 focus-within:ring-[#0176D3]/10 transition overflow-hidden bg-white">
            <div className="px-3.5 py-2 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Texto del post</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleGenerateHashtags}
                  disabled={generatingHashtags}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 transition cursor-pointer disabled:opacity-60"
                >
                  {generatingHashtags ? <Loader2 className="w-3 h-3 animate-spin" /> : <Hash className="w-3 h-3 text-slate-500" />}
                  Hashtags
                </button>
                <button
                  type="button"
                  onClick={() => handleAICaption(previewPlatform)}
                  disabled={generatingCaption === previewPlatform}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF5FC] hover:bg-[#E1EFFB] border border-[#C6DEF7] text-[11px] font-bold text-[#0176D3] transition cursor-pointer disabled:opacity-60"
                >
                  {generatingCaption === previewPlatform ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  Mejorar con IA
                </button>
              </div>
            </div>

            <textarea
              value={currentCaption}
              onChange={(e) => setCaptions((prev) => ({ ...prev, [previewPlatform]: e.target.value }))}
              placeholder={`Escribe el mensaje para ${PLATFORM_META[previewPlatform]?.label || previewPlatform}…`}
              rows={9}
              className="w-full px-3.5 py-3 text-[13px] text-slate-800 placeholder:text-slate-400 leading-relaxed focus:outline-none resize-y bg-white"
            />

            {suggestedHashtags.length > 0 && (
              <div className="px-3.5 py-2.5 bg-blue-50/60 border-t border-blue-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {suggestedHashtags.map((tag, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[#0176D3] text-[11px] font-semibold"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={applyHashtags}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0176D3] text-white text-[11px] font-bold cursor-pointer"
                >
                  <Check className="w-3 h-3" /> Insertar
                </button>
              </div>
            )}

            <div className="px-3.5 py-2 border-t border-slate-100 bg-slate-50/40 flex items-center justify-between text-[11px] text-slate-400">
              <span>{currentCaption.length} / 2,200 caracteres</span>
              <span className="font-medium text-slate-500">
                {previewPlatform === 'instagram' ? 'Ideal IG: 100–220 car.' : 'Ideal FB: 40–300 car.'}
              </span>
            </div>
          </div>

          {/* Quality Checklist (Calm & Collapsible) */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    viralityResult.tone === 'high'
                      ? 'bg-emerald-500'
                      : viralityResult.tone === 'mid'
                        ? 'bg-amber-500'
                        : viralityResult.tone === 'low'
                          ? 'bg-rose-500'
                          : 'bg-slate-300'
                  }`}
                />
                <span className="text-xs font-bold text-slate-800">{viralityResult.label}</span>
                {viralityResult.tone !== 'idle' && (
                  <span className="text-[11px] font-bold tabular-nums text-slate-500">
                    {viralityResult.score}/100
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowMetaTips((v) => !v)}
                className="text-[11px] font-semibold text-[#0176D3] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {showMetaTips ? 'Ocultar guía' : 'Ver guía Meta'}
                <ChevronDown className={`w-3 h-3 transition-transform ${showMetaTips ? 'rotate-180' : ''}`} />
              </button>
            </div>
            {viralityResult.tone !== 'idle' && (
              <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    viralityResult.tone === 'high'
                      ? 'bg-emerald-500'
                      : viralityResult.tone === 'mid'
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${viralityResult.score}%` }}
                />
              </div>
            )}
            {showMetaTips && (
              <div className="pt-2 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {viralityResult.tips.map((tip, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-[11px]">
                    {tip.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    )}
                    <span className={tip.ok ? 'text-slate-600' : 'text-slate-800 font-medium'}>{tip.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT (4 cols): Live Inline Feed Preview + Primary Action ── */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">3. Vista previa</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold capitalize">
                  {previewPlatform}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0176D3] hover:underline cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Ampliar
              </button>
            </div>

            {/* Clean Live Feed Card */}
            <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
              <div className="px-3 py-2.5 flex items-center gap-2.5 border-b border-slate-100">
                <div className="w-8 h-8 rounded-full bg-[#032D60] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                  {activeAccountLabel.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 truncate">{activeAccountLabel}</div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <span>Ahora</span>
                    <span>·</span>
                    <Globe className="w-2.5 h-2.5" />
                  </div>
                </div>
              </div>

              {previewPlatform === 'facebook' && (
                <div className="px-3 py-2.5 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed line-clamp-4">
                  {currentCaption || (
                    <span className="text-slate-400 italic">Tu copy aparecerá aquí en tiempo real…</span>
                  )}
                </div>
              )}

              <div
                className={`border-y border-slate-100 flex items-center justify-center overflow-hidden ${
                  contentUrl && contentType === 'reel' ? 'bg-slate-950/95 py-2' : 'bg-slate-50 aspect-[4/3]'
                }`}
              >
                {contentUrl ? (
                  contentType === 'image' ? (
                    <img src={contentUrl} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <video
                      src={contentUrl}
                      controls
                      playsInline
                      className={
                        contentType === 'reel'
                          ? 'aspect-[9/16] max-h-[300px] rounded-lg object-cover bg-black'
                          : 'w-full h-full object-contain bg-black'
                      }
                    />
                  )
                ) : (
                  <div className="text-center px-4">
                    <Upload className="w-5 h-5 text-slate-300 mx-auto mb-1" />
                    <span className="text-[11px] text-slate-400">Sube tu arte o Reel para previsualizar el feed</span>
                  </div>
                )}
              </div>

              {previewPlatform !== 'facebook' && (
                <div className="px-3 py-2.5 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed line-clamp-4">
                  <strong className="text-slate-900 mr-1.5">{activeAccountLabel}</strong>
                  {currentCaption || (
                    <span className="text-slate-400 italic">Tu copy de Instagram aparecerá aquí…</span>
                  )}
                </div>
              )}
            </div>

            {/* Publish / Save Draft CTA */}
            <div className="pt-1 space-y-2.5">
              {selectedDestinations.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedDestinations.map(([plat, acc]) => {
                    const Icon = PLATFORM_META[plat].icon;
                    return (
                      <span
                        key={plat}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-semibold text-slate-700"
                      >
                        <Icon size={12} />
                        <span className="truncate max-w-[140px]">{acc.display_name || acc.account_name}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing || !contentUrl || selectedCount === 0}
                className={`w-full py-3 px-4 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed shadow-xs ${
                  requiresApproval
                    ? 'bg-[#032D60] hover:bg-[#022249]'
                    : 'bg-[#0176D3] hover:bg-[#0160AC]'
                }`}
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {requiresApproval ? 'Guardando borrador…' : 'Publicando…'}
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    {requiresApproval ? 'Guardar Borrador (Aprobación)' : 'Publicar ahora'}
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-500 text-center font-medium">
                {selectedCount > 0
                  ? requiresApproval
                    ? `Guardará borrador para ${selectedCount} ${selectedCount === 1 ? 'red' : 'redes'} autorizadas`
                    : `Publicará inmediatamente en ${selectedCount} ${selectedCount === 1 ? 'red' : 'redes'}`
                  : 'Activa al menos una red de destino'}
              </p>
            </div>
          </div>

          {/* Shortcut to Planning */}
          {(!isAgencyScoped || agencyPolicy.canPlanning || agencyPolicy.canMetaAds) && (
            <button
              type="button"
              onClick={() =>
                navigate(
                  isAgencyScoped && !agencyPolicy.canPlanning && agencyPolicy.canMetaAds
                    ? '/marketing/planning?tab=analytics'
                    : '/marketing/planning',
                )
              }
              className="w-full text-left bg-white hover:bg-slate-50/80 rounded-2xl border border-slate-200/80 px-4 py-3 flex items-center justify-between gap-3 transition cursor-pointer shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <div>
                <div className="text-[11px] font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#0176D3]" />
                  {isAgencyScoped ? 'Calendario Planning y Meta Ads' : 'Programar en Planning'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {isAgencyScoped
                    ? 'Ver calendario semanal, borradores y campañas Meta →'
                    : 'Programar por fecha y hora, YouTube y analíticas →'}
                </div>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Full Preview Modal */}
      {isPreviewModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setIsPreviewModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">Vista previa completa</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#0176D3] text-[10.5px] font-bold capitalize">
                  {previewPlatform}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-slate-50 max-h-[75vh] overflow-y-auto">
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="px-4 py-3 flex items-center gap-2.5 border-b border-slate-100">
                  <div className="w-9 h-9 rounded-full bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center">
                    {activeAccountLabel.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">{activeAccountLabel}</div>
                    <div className="text-[11px] text-slate-400">Ahora · Público</div>
                  </div>
                </div>
                {previewPlatform === 'facebook' && (
                  <div className="px-4 py-3 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {currentCaption || 'Sin texto todavía'}
                  </div>
                )}
                {contentUrl && (
                  <div className="bg-slate-100 border-y border-slate-100">
                    {contentType === 'image' ? (
                      <img src={contentUrl} alt="" className="w-full max-h-96 object-contain" />
                    ) : (
                      <div className="py-16 flex flex-col items-center gap-2 text-slate-600">
                        <Video className="w-10 h-10 text-[#0176D3]" />
                        <span className="text-xs font-bold">Video adjunto</span>
                      </div>
                    )}
                  </div>
                )}
                {previewPlatform !== 'facebook' && (
                  <div className="px-4 py-3 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    <strong className="mr-1.5">{activeAccountLabel}</strong>
                    {currentCaption || 'Sin texto todavía'}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
