import { useEffect, useState } from 'react';
import { Briefcase, Loader2, Search, Sparkles, Tag, Users, X } from 'lucide-react';
import {
    META_B2B_TARGETING_PRESETS,
    metaAdsService,
    type MetaTargetingItem,
    type MetaTargetingSearchOption,
} from '../../services/social/metaAdsService';

export interface MetaTargetingSelection {
    mode: 'open' | 'b2b';
    advantageAudience: boolean;
    interests: MetaTargetingItem[];
    workPositions: MetaTargetingItem[];
    behaviors: MetaTargetingItem[];
}

interface MetaTargetingPickerProps {
    companyId: string;
    adAccountId?: string | null;
    value: MetaTargetingSelection;
    onChange: (next: MetaTargetingSelection) => void;
    compact?: boolean;
}

export function MetaTargetingPicker({
    companyId,
    adAccountId,
    value,
    onChange,
    compact = false,
}: MetaTargetingPickerProps) {
    const [query, setQuery] = useState('');
    const [searching, setSearching] = useState(false);
    const [results, setResults] = useState<MetaTargetingSearchOption[]>([]);

    useEffect(() => {
        if (value.mode !== 'b2b') {
            setResults([]);
            return;
        }
        const q = query.trim();
        if (q.length < 2) {
            setResults([]);
            return;
        }
        let cancelled = false;
        const timer = setTimeout(async () => {
            setSearching(true);
            try {
                const res = await metaAdsService.searchTargeting(companyId, q, adAccountId);
                if (!cancelled) {
                    setResults(res.items || []);
                }
            } catch {
                if (!cancelled) setResults([]);
            } finally {
                if (!cancelled) setSearching(false);
            }
        }, 320);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [companyId, adAccountId, query, value.mode]);

    const applyPreset = (presetId: string) => {
        const preset = META_B2B_TARGETING_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        onChange({
            mode: 'b2b',
            advantageAudience: preset.advantage_audience,
            interests: [...preset.interests],
            workPositions: [...preset.work_positions],
            behaviors: [...preset.behaviors],
        });
    };

    const addOption = (opt: MetaTargetingSearchOption) => {
        if (opt.type === 'work_position') {
            if (value.workPositions.some((w) => w.id === opt.id)) return;
            onChange({
                ...value,
                mode: 'b2b',
                workPositions: [...value.workPositions, { id: opt.id, name: opt.name }],
            });
        } else {
            if (value.interests.some((i) => i.id === opt.id)) return;
            onChange({
                ...value,
                mode: 'b2b',
                interests: [...value.interests, { id: opt.id, name: opt.name }],
            });
        }
    };

    const removeItem = (bucket: 'interests' | 'workPositions' | 'behaviors', id: string) => {
        onChange({
            ...value,
            [bucket]: value[bucket].filter((item) => item.id !== id),
        });
    };

    const totalSelected =
        value.interests.length + value.workPositions.length + value.behaviors.length;

    return (
        <div
            data-testid="meta-targeting-picker"
            className={`rounded-xl border border-slate-200 bg-slate-50/70 ${compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'}`}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#0176D3]" />
                        Segmentación de Audiencia (Conjunto)
                    </div>
                    <p className="text-[10.5px] text-slate-500">
                        Elige público abierto o segmenta por intereses y cargos B2B desde el catálogo oficial de Meta.
                    </p>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                    <button
                        type="button"
                        onClick={() =>
                            onChange({
                                ...value,
                                mode: 'open',
                                interests: [],
                                workPositions: [],
                                behaviors: [],
                            })
                        }
                        className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                            value.mode === 'open'
                                ? 'bg-[#032D60] text-white'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        Audiencia abierta
                    </button>
                    <button
                        type="button"
                        onClick={() => onChange({ ...value, mode: 'b2b' })}
                        className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                            value.mode === 'b2b'
                                ? 'bg-[#0176D3] text-white'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        Intereses / Cargos B2B
                    </button>
                </div>
            </div>

            {value.mode === 'b2b' && (
                <div className="space-y-2.5">
                    {/* Quick presets */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            Plantillas rápidas:
                        </span>
                        {META_B2B_TARGETING_PRESETS.map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => applyPreset(preset.id)}
                                title={preset.description}
                                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0176D3] hover:text-[#0176D3] text-[10.5px] font-semibold text-slate-700 transition cursor-pointer"
                            >
                                + {preset.label}
                            </button>
                        ))}
                        {totalSelected > 0 && (
                            <button
                                type="button"
                                onClick={() =>
                                    onChange({
                                        ...value,
                                        interests: [],
                                        workPositions: [],
                                        behaviors: [],
                                    })
                                }
                                className="px-2 py-1 text-[10.5px] font-semibold text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                                Limpiar ({totalSelected})
                            </button>
                        )}
                    </div>

                    {/* Live Meta Search */}
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Buscar interés o cargo en Meta (ej. Gerente, Contabilidad, Construcción, Restaurante)..."
                            className="w-full pl-8 pr-8 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#0176D3]"
                        />
                        {searching && (
                            <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                        )}
                    </div>

                    {results.length > 0 && (
                        <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 shadow-sm">
                            {results.map((opt) => {
                                const already =
                                    opt.type === 'work_position'
                                        ? value.workPositions.some((w) => w.id === opt.id)
                                        : value.interests.some((i) => i.id === opt.id);
                                return (
                                    <button
                                        key={`${opt.type}:${opt.id}`}
                                        type="button"
                                        disabled={already}
                                        onClick={() => addOption(opt)}
                                        className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
                                    >
                                        <div className="min-w-0">
                                            <div className="text-[11.5px] font-semibold text-slate-800 truncate">
                                                {opt.name}
                                            </div>
                                            {opt.topic && (
                                                <div className="text-[10px] text-slate-400 truncate">
                                                    {opt.topic}
                                                </div>
                                            )}
                                        </div>
                                        <span
                                            className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                                                opt.type === 'work_position'
                                                    ? 'bg-amber-50 text-amber-800'
                                                    : 'bg-[#EEF5FC] text-[#0176D3]'
                                            }`}
                                        >
                                            {opt.type === 'work_position' ? (
                                                <>
                                                    <Briefcase className="w-2.5 h-2.5" /> Cargo
                                                </>
                                            ) : (
                                                <>
                                                    <Tag className="w-2.5 h-2.5" /> Interés
                                                </>
                                            )}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Selected chips */}
                    {totalSelected > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {value.interests.map((item) => (
                                <span
                                    key={`int-${item.id}`}
                                    className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-full bg-[#EEF5FC] border border-[#C6DEF7] text-[#0176D3] text-[10.5px] font-semibold"
                                >
                                    <Tag className="w-2.5 h-2.5" />
                                    {item.name}
                                    <button
                                        type="button"
                                        onClick={() => removeItem('interests', item.id)}
                                        className="hover:text-rose-600 cursor-pointer"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </span>
                            ))}
                            {value.workPositions.map((item) => (
                                <span
                                    key={`wp-${item.id}`}
                                    className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10.5px] font-semibold"
                                >
                                    <Briefcase className="w-2.5 h-2.5" />
                                    {item.name}
                                    <button
                                        type="button"
                                        onClick={() => removeItem('workPositions', item.id)}
                                        className="hover:text-rose-600 cursor-pointer"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </span>
                            ))}
                            {value.behaviors.map((item) => (
                                <span
                                    key={`bh-${item.id}`}
                                    className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10.5px] font-semibold"
                                >
                                    {item.name}
                                    <button
                                        type="button"
                                        onClick={() => removeItem('behaviors', item.id)}
                                        className="hover:text-rose-600 cursor-pointer"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </span>
                            ))}
                        </div>
                    ) : (
                        <div className="text-[10.5px] text-slate-400">
                            Usa una plantilla rápida o busca arriba cualquier interés/cargo para agregarlo al conjunto.
                        </div>
                    )}
                </div>
            )}

            {/* Advantage+ Audience toggle */}
            <label className="flex items-start justify-between gap-3 pt-1.5 border-t border-slate-200/80 cursor-pointer">
                <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-[#0176D3]" />
                        Advantage+ Audience (expansión inteligente de Meta)
                    </div>
                    <p className="text-[10px] text-slate-500">
                        {value.advantageAudience
                            ? 'Activo: Meta usa tus intereses/edad como guía y amplía automáticamente si encuentra leads más baratos.'
                            : 'Desactivado: Meta respeta estrictamente el rango de edad y los intereses seleccionados.'}
                    </p>
                </div>
                <input
                    type="checkbox"
                    checked={value.advantageAudience}
                    onChange={(e) => onChange({ ...value, advantageAudience: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0176D3] focus:ring-[#0176D3]"
                />
            </label>
        </div>
    );
}
