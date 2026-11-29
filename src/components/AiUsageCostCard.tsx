import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bot, Clock, Coins, Mic, MessageSquare, RefreshCw } from 'lucide-react';
import {
    aiUsageService,
    createEmptyAiUsageSummary,
    type AiUsageSummary,
} from '../services/aiUsageService';

export interface AiUsageHeroOpsMetrics {
    activeSilent: number;
    sentFollowups: number;
    demosBooked: number;
    recovered: number;
}

interface AiUsageCostCardProps {
    companyId: string;
    startDate?: string;
    periodLabel?: string;
    budgetUsd?: number;
    variant?: 'compact' | 'bi' | 'hero';
    showConfigLink?: boolean;
    opsMetrics?: AiUsageHeroOpsMetrics;
}

export function formatUsd(amount: number): string {
    const val = Number(amount) || 0;
    if (val === 0) return '$0.00';
    if (val < 0.01) return `$${val.toFixed(4)}`;
    if (val < 1) return `$${val.toFixed(3)}`;
    return `$${val.toFixed(2)}`;
}

export function AiUsageCostCard({
    companyId,
    startDate,
    periodLabel = 'Mes actual',
    budgetUsd = 20,
    variant = 'compact',
    showConfigLink = false,
    opsMetrics,
}: AiUsageCostCardProps) {
    const [summary, setSummary] = useState<AiUsageSummary>(() => createEmptyAiUsageSummary());
    const [loading, setLoading] = useState(true);

    const loadSummary = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const res = await aiUsageService.getUsageSummary(companyId, startDate);
            setSummary(res);
        } finally {
            setLoading(false);
        }
    }, [companyId, startDate]);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);

    const safeBudget = budgetUsd > 0 ? budgetUsd : 20;
    const budgetPct = Math.min(100, Math.round((summary.totalCostUsd / safeBudget) * 100));
    const budgetReached = summary.totalCostUsd >= safeBudget;

    if (variant === 'hero') {
        const activeSilent = opsMetrics?.activeSilent ?? 0;
        const sentFollowups = opsMetrics?.sentFollowups ?? 0;
        const demosBooked = opsMetrics?.demosBooked ?? 0;
        const recovered = opsMetrics?.recovered ?? 0;
        return (
            <div className="bg-[#F4F7FC] border border-slate-200/80 rounded-2xl px-5 py-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-slate-200/80">
                    <div className="lg:pr-5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-600">Consumo OpenAI (mes)</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 flex-wrap">
                            <span className="text-2xl font-extrabold tracking-tight text-[#1D4ED8] tabular-nums">
                                {formatUsd(summary.totalCostUsd)}
                            </span>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    budgetReached
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-[#E5EDFF] text-[#1D4ED8]'
                                }`}
                            >
                                {budgetReached ? 'Tope alcanzado' : `${budgetPct}% de ${formatUsd(safeBudget)}`}
                            </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                            Chat {formatUsd(summary.qualifierChatCostUsd)} ({summary.qualifierChatCalls}) · Seguim.{' '}
                            {formatUsd(summary.followupCostUsd)} ({summary.followupCalls}) · Voz{' '}
                            {formatUsd(summary.whisperCostUsd)}
                        </p>
                    </div>

                    <div className="lg:px-5">
                        <span className="text-xs font-medium text-slate-600">En vigilancia activa</span>
                        <div className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                            {activeSilent}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                            {sentFollowups} seguimiento(s) enviado(s)
                        </p>
                    </div>

                    <div className="lg:px-5">
                        <span className="text-xs font-medium text-slate-600">Demos y rescates</span>
                        <div className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                            {demosBooked + recovered}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                            {demosBooked} demo(s) · {recovered} rescatado(s)
                        </p>
                    </div>

                    <div className="lg:pl-5 relative">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-600">Costo promedio / lead</span>
                            <button
                                type="button"
                                onClick={loadSummary}
                                disabled={loading}
                                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/80 transition"
                                title="Actualizar consumo"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                            </button>
                        </div>
                        <div className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                            {formatUsd(summary.avgCostPerLeadUsd)}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                            {summary.uniqueLeadsCount} lead(s) · Hoy {formatUsd(summary.todayCostUsd)} · WhatsApp $0/msg
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    if (variant === 'bi') {
        return (
            <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm relative overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                    <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-[#4449AA]">
                            <Coins className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-black text-gray-900">Consumo Estimado OpenAI (IA)</h3>
                            <p className="text-xs text-gray-500">
                                {periodLabel} · WhatsApp Evolution: $0/msg · Solo se mide consumo real de OpenAI
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {budgetReached && (
                            <span className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">
                                Tope mensual alcanzado
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={loadSummary}
                            disabled={loading}
                            className="p-2 rounded-xl border border-gray-200 text-gray-500 hover:bg-gray-50 transition"
                            title="Actualizar consumo IA"
                        >
                            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        </button>
                        {showConfigLink && (
                            <Link
                                to="/leads/calificador-ia"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-[#4449AA] transition"
                            >
                                Configurar Calificador IA
                                <ArrowUpRight className="w-3.5 h-3.5" />
                            </Link>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-100">
                        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">
                            Gasto Total ({periodLabel})
                        </p>
                        <p className="text-2xl font-black text-gray-900">{formatUsd(summary.totalCostUsd)} USD</p>
                        <p className="text-[11px] text-gray-500 mt-1">
                            {summary.totalCalls} mensajes IA · {summary.totalTokens.toLocaleString()} tokens
                        </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-100">
                        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">
                            Consumo Hoy
                        </p>
                        <p className="text-2xl font-black text-indigo-600">{formatUsd(summary.todayCostUsd)} USD</p>
                        <p className="text-[11px] text-gray-500 mt-1">{summary.todayCalls} interacciones hoy</p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-100">
                        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">
                            Costo Promedio / Lead
                        </p>
                        <p className="text-2xl font-black text-emerald-600">
                            {formatUsd(summary.avgCostPerLeadUsd)}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-1">
                            {summary.uniqueLeadsCount} lead(s) · {formatUsd(summary.avgCostPerMessageUsd)}/msg
                        </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-100 space-y-1.5">
                        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Desglose por Uso</p>
                        <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <Bot className="w-3.5 h-3.5 text-[#4449AA]" /> Chat Calificador
                            </span>
                            <span className="font-bold text-slate-900">
                                {formatUsd(summary.qualifierChatCostUsd)} ({summary.qualifierChatCalls})
                            </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <Clock className="w-3.5 h-3.5 text-indigo-600" /> Seguimientos IA
                            </span>
                            <span className="font-bold text-slate-900">
                                {formatUsd(summary.followupCostUsd)} ({summary.followupCalls})
                            </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <Mic className="w-3.5 h-3.5 text-amber-600" /> Audios Whisper
                            </span>
                            <span className="font-bold text-slate-900">
                                {formatUsd(summary.whisperCostUsd)} ({summary.whisperMinutes}m)
                            </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" /> Soporte IA
                            </span>
                            <span className="font-bold text-slate-900">
                                {formatUsd(summary.supportCostUsd)} ({summary.supportCalls})
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <Coins className="w-3.5 h-3.5 text-[#4449AA]" />
                            Consumo IA ({periodLabel})
                        </span>
                        <span
                            className={`text-[11px] font-semibold ${
                                budgetReached ? 'text-rose-600 font-bold' : 'text-slate-400'
                            }`}
                        >
                            {budgetReached ? 'Tope alcanzado' : `Meta ${formatUsd(safeBudget)}`}
                        </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                        <span className="text-xl font-black text-slate-900">
                            {formatUsd(summary.totalCostUsd)} USD
                        </span>
                        <span className="text-[11px] text-slate-500">
                            ({summary.totalTokens.toLocaleString()} tok)
                        </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all ${
                                budgetPct >= 85 ? 'bg-rose-500' : 'bg-[#4449AA]'
                            }`}
                            style={{ width: `${Math.max(budgetPct > 0 ? 4 : 0, budgetPct)}%` }}
                        />
                    </div>
                </div>

                <div className="sm:border-l sm:border-slate-100 sm:pl-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Gasto Hoy</p>
                    <p className="text-xl font-black text-indigo-600 mt-0.5">{formatUsd(summary.todayCostUsd)} USD</p>
                    <p className="text-[11px] text-slate-500">{summary.todayCalls} llamada(s) IA hoy</p>
                </div>

                <div className="sm:border-l sm:border-slate-100 sm:pl-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Promedio / Lead
                    </p>
                    <p className="text-xl font-black text-emerald-600 mt-0.5">
                        {formatUsd(summary.avgCostPerLeadUsd)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                        {summary.uniqueLeadsCount} lead(s) · {formatUsd(summary.avgCostPerMessageUsd)}/msg
                    </p>
                </div>

                <div className="sm:border-l sm:border-slate-100 sm:pl-4 flex items-center justify-between gap-2">
                    <div className="space-y-1 text-[11px]">
                        <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
                            <Bot className="w-3.5 h-3.5 text-[#4449AA]" />
                            Chat IA: {formatUsd(summary.qualifierChatCostUsd)} ({summary.qualifierChatCalls})
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
                            <Clock className="w-3.5 h-3.5 text-indigo-600" />
                            Seguimientos: {formatUsd(summary.followupCostUsd)} ({summary.followupCalls})
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
                            <Mic className="w-3.5 h-3.5 text-amber-600" />
                            Voz Whisper: {formatUsd(summary.whisperCostUsd)} ({summary.whisperMinutes}m)
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                            Soporte: {formatUsd(summary.supportCostUsd)} ({summary.supportCalls})
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={loadSummary}
                        disabled={loading}
                        className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 transition shrink-0"
                        title="Recargar consumo IA"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                    WhatsApp vía Evolution API: <strong className="text-slate-600">$0.00 por mensaje</strong>. Solo se contabiliza consumo real de tokens OpenAI (~$0.0002 por seguimiento).
                </span>
                <span>
                    Tokens mes: <strong className="text-slate-600">{summary.totalTokens.toLocaleString()}</strong>
                </span>
            </div>
        </div>
    );
}
