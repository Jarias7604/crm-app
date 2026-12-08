import React, { useState, useEffect } from 'react';
import { Loader2, Palette, ShieldCheck, X } from 'lucide-react';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';
import type { CreativeBrandKit } from '../../services/creativeAgentService';

interface BrandKitModalProps {
  open: boolean;
  initial?: Partial<CreativeBrandKit> | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (kit: Partial<CreativeBrandKit>) => Promise<void>;
}

const PRESET_PALETTES = [
  { name: 'Arias CRM (Azul)', primary: '#0176D3', secondary: '#032D60', accent: '#EEF5FC' },
  { name: 'Arias ERP (Carmesí)', primary: '#A71929', secondary: '#24070B', accent: '#FDF2F3' },
  { name: 'Ejecutivo Esmeralda', primary: '#059669', secondary: '#064E3B', accent: '#ECFDF5' },
  { name: 'Tech Índigo', primary: '#4449AA', secondary: '#1E1B4B', accent: '#EEF2FF' },
];

export function BrandKitModal({ open, initial, saving, onClose, onSave }: BrandKitModalProps) {
  const [form, setForm] = useState<Partial<CreativeBrandKit>>({});

  useEffect(() => {
    if (!open) return;
    setForm({
      id: initial?.id,
      name: initial?.name || '',
      primary_color: initial?.primary_color || '#0176D3',
      secondary_color: initial?.secondary_color || '#032D60',
      accent_color: initial?.accent_color || '#EEF5FC',
      surface_color: initial?.surface_color || '#FFFFFF',
      logo_url: initial?.logo_url || '',
      logo_white_url: initial?.logo_white_url || '',
      voice_locale: initial?.voice_locale || 'es-GT-AndresNeural',
      tone: initial?.tone || 'corporativo',
      audience_address: initial?.audience_address || 'usted',
      tagline: initial?.tagline || '',
      default_cta: initial?.default_cta || 'Solicite su demostración',
      privacy_guard_enabled: initial?.privacy_guard_enabled !== false,
      is_default: Boolean(initial?.is_default),
    });
  }, [open, initial]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(form);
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nombre de la marca *</label>
              <input
                required
                value={form.name || ''}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ej. ARIAS ERP, Iclesia, Mi Negocio"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Llamado a la acción (CTA)</label>
              <input
                value={form.default_cta || ''}
                onChange={(e) => setForm((p) => ({ ...p, default_cta: e.target.value }))}
                placeholder="Solicite su demostración"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Propuesta de valor / Tagline</label>
            <input
              value={form.tagline || ''}
              onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
              placeholder="Ej. Ventas, POS, inventario y facturación DTE en una sola plataforma"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
            />
          </div>

          {/* Preset palettes + custom hex */}
          <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-[#032D60]">Paleta de colores oficial</span>
                <SecurityHelpTip
                  align="left"
                  title="Paleta de Brand Kit"
                  text="El compositor HD usa exactamente estos códigos hexadecimales para cintillos, titulares y botones CTA. Cada marca conserva su identidad sin mezclarse con otras."
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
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

            <div className="grid grid-cols-3 gap-2.5">
              {[
                { key: 'primary_color', label: 'Primario' },
                { key: 'secondary_color', label: 'Secundario' },
                { key: 'accent_color', label: 'Suave / Fondo' },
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
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">URL Logo oficial (fondos claros)</label>
              <input
                value={form.logo_url || ''}
                onChange={(e) => setForm((p) => ({ ...p, logo_url: e.target.value }))}
                placeholder="https://.../logo.png"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">URL Logo blanco (fondos oscuros)</label>
              <input
                value={form.logo_white_url || ''}
                onChange={(e) => setForm((p) => ({ ...p, logo_white_url: e.target.value }))}
                placeholder="https://.../logo-blanco.png"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Voz comercial (Reels)</label>
              <select
                value={form.voice_locale || 'es-GT-AndresNeural'}
                onChange={(e) => setForm((p) => ({ ...p, voice_locale: e.target.value }))}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-slate-800"
              >
                <option value="es-GT-AndresNeural">Centroamérica Comercial (Andrés)</option>
                <option value="es-GT-MartaNeural">Centroamérica Femenina (Marta)</option>
                <option value="es-SV-RodrigoNeural">El Salvador (Rodrigo)</option>
                <option value="es-MX-JorgeNeural">LATAM Neutro (Jorge)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Trato al cliente</label>
              <select
                value={form.audience_address || 'usted'}
                onChange={(e) => setForm((p) => ({ ...p, audience_address: e.target.value as any }))}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-slate-800"
              >
                <option value="usted">Usted (Ejecutivo B2B)</option>
                <option value="vos">Vos (Cercano SV)</option>
                <option value="tu">Tú (Moderno)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tono visual</label>
              <select
                value={form.tone || 'corporativo'}
                onChange={(e) => setForm((p) => ({ ...p, tone: e.target.value }))}
                className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-slate-800"
              >
                <option value="corporativo">Corporativo limpio</option>
                <option value="moderno">Moderno SaaS</option>
                <option value="amigable">Cercano / Comercio</option>
                <option value="urgente">Oferta / Acción rápida</option>
              </select>
            </div>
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
