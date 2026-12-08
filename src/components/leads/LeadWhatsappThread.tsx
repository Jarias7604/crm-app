import React, { useEffect, useState } from 'react';
import { MessageSquare, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../services/supabase';
import { useAuth } from '../../auth/AuthProvider';

interface Props {
    leadId: string;
    navigate: (to: string) => void;
}

interface Line {
    id: string;
    created_at: string;
    is_internal: boolean;
    sender: string;
    text: string;
    fromTeam: boolean;
}

// Shows the lead's WhatsApp conversation inside the Lead Detail Drawer.
// Supports BOTH:
//   1. Multi-tenant WhatsApp Cloud API / Tenant QR (`marketing_conversations` + `marketing_messages`)
//   2. Evolution Support Bridge (`tickets` + `ticket_comments`)
// Hides the "Abrir chat" button cleanly if the company does not license the Chat module.
export const LeadWhatsappThread: React.FC<Props> = ({ leadId, navigate }) => {
    const { profile } = useAuth();
    const { i18n } = useTranslation();
    const isEn = i18n.language?.startsWith('en');
    const [jid, setJid] = useState<string | null>(null);
    const [sourceLabel, setSourceLabel] = useState<string>('WhatsApp');
    const [lines, setLines] = useState<Line[]>([]);
    const [total, setTotal] = useState(0);

    const perms = (profile?.permissions || {}) as Record<string, any>;
    const canOpenChat = Boolean(
        profile?.role === 'super_admin' ||
        (profile as any)?.is_platform_owner ||
        perms.chat === true ||
        perms.tickets === true ||
        perms.wa_chat_all === true ||
        perms.wa_chat_leads === true
    );

    useEffect(() => {
        let cancelled = false;
        (async () => {
            // 1. Try Evolution tickets thread first (existing Arias behavior)
            const { data: tks } = await supabase
                .from('tickets')
                .select('id, metadata')
                .eq('lead_id', leadId)
                .eq('metadata->>source', 'whatsapp_evolution')
                .order('updated_at', { ascending: false })
                .limit(10);

            if (!cancelled && tks && tks.length > 0) {
                const ids = tks.map((t) => t.id);
                const { data: cm, count } = await supabase
                    .from('ticket_comments')
                    .select('id, body, created_at, is_internal', { count: 'exact' })
                    .in('ticket_id', ids)
                    .order('created_at', { ascending: false })
                    .limit(8);
                if (cancelled) return;
                const meta = (tks[0].metadata as Record<string, unknown>) || {};
                setJid(String(meta.whatsapp_jid || '') || null);
                setSourceLabel(meta.support_phone ? `WhatsApp · +${String(meta.support_phone)}` : 'WhatsApp');
                setTotal(count || 0);
                setLines(
                    (cm || [])
                        .map((c) => {
                            const raw = String(c.body || '')
                                .replace(/👨‍💻\s*Simulaci[oó]n:\s*[a-zA-Z0-9_-]+:/gi, '👨‍💻 Asesor:')
                                .replace(/Simulaci[oó]n:\s*[a-zA-Z0-9_-]+/gi, 'Asesor Comercial')
                                .replace(/\bPlatform Owner\b/gi, 'Asesor Comercial');
                            const m = raw.match(/^\[[^\]]+\]\s*(👤|👨‍💻)?\s*([^:\n]+):\s*([\s\S]*)$/);
                            return {
                                id: c.id,
                                created_at: c.created_at,
                                is_internal: c.is_internal,
                                sender: m ? m[2].replace(/\(Reporte Inicial\)/i, '').trim() : '',
                                text: (m ? m[3] : raw).split('\n📝')[0].trim(),
                                fromTeam: m ? m[1] === '👨‍💻' : true,
                            };
                        })
                        .reverse()
                );
                return;
            }

            // 2. Fallback: Multi-Tenant WhatsApp Cloud API / Tenant QR (`marketing_conversations` + `marketing_messages`)
            const { data: convs } = await supabase
                .from('marketing_conversations')
                .select('id, channel, external_id, metadata')
                .eq('lead_id', leadId)
                .eq('channel', 'whatsapp')
                .order('last_message_at', { ascending: false })
                .limit(3);

            if (cancelled || !convs || convs.length === 0) {
                if (!cancelled) {
                    setJid(null);
                    setLines([]);
                    setTotal(0);
                }
                return;
            }

            const convIds = convs.map((c) => c.id);
            const { data: msgs, count } = await supabase
                .from('marketing_messages')
                .select('id, content, direction, created_at', { count: 'exact' })
                .in('conversation_id', convIds)
                .order('created_at', { ascending: false })
                .limit(8);

            if (cancelled) return;
            setJid(null);
            setSourceLabel(isEn ? 'WhatsApp · Inbound Lead Messages' : 'WhatsApp · Mensajes del Prospecto');
            setTotal(count || 0);
            setLines(
                (msgs || [])
                    .map((m) => ({
                        id: m.id,
                        created_at: m.created_at,
                        is_internal: false,
                        sender: m.direction === 'outbound' ? (isEn ? 'Team' : 'Equipo') : (isEn ? 'Prospect' : 'Prospecto'),
                        text: String(m.content || '').trim(),
                        fromTeam: m.direction === 'outbound',
                    }))
                    .reverse()
            );
        })();
        return () => {
            cancelled = true;
        };
    }, [leadId, isEn]);

    if (!jid && lines.length === 0) return null;

    const dateLocale = isEn ? 'en-US' : 'es-SV';

    return (
        <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-white p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-800">
                    <MessageSquare className="w-3.5 h-3.5" />
                    {sourceLabel}
                    <span className="font-semibold normal-case text-emerald-700/80">
                        ({total} {isEn ? 'messages' : 'mensajes'})
                    </span>
                </span>
                {jid && canOpenChat && (
                    <button
                        type="button"
                        onClick={() => navigate(`/support/chat?jid=${encodeURIComponent(jid)}`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                        {isEn ? 'Open chat' : 'Abrir chat'}
                        <ExternalLink className="w-3 h-3" />
                    </button>
                )}
            </div>
            <div className="space-y-1.5">
                {lines.map((l) =>
                    l.is_internal ? (
                        <p key={l.id} className="text-[10px] text-amber-800 bg-amber-50 rounded px-2 py-0.5">
                            {l.text.replace(/^🏷️\s*/, '')}
                        </p>
                    ) : (
                        <div key={l.id} className={`flex ${l.fromTeam ? 'justify-end' : 'justify-start'}`}>
                            <div
                                className={`max-w-[85%] rounded-xl px-2.5 py-1.5 text-[11px] ${
                                    l.fromTeam ? 'bg-indigo-50 text-slate-800' : 'bg-white border border-slate-200 text-slate-800'
                                }`}
                            >
                                <span className="font-bold text-[10px] text-slate-500 block">
                                    {l.sender} ·{' '}
                                    {new Date(l.created_at).toLocaleString(dateLocale, {
                                        day: '2-digit',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    })}
                                </span>
                                <span className="whitespace-pre-wrap break-words">{l.text}</span>
                            </div>
                        </div>
                    )
                )}
            </div>
        </div>
    );
};
