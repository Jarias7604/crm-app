import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import type { DropResult } from '@hello-pangea/dnd';
import type { Lead, LeadStatus } from '../types';
import { SOURCE_CONFIG } from '../types';
import {
    User
} from 'lucide-react';
import React, { useRef, useEffect, useCallback, useMemo, useState } from 'react';

interface LeadKanbanProps {
    leads: Lead[];
    teamMembers: any[];
    onUpdateStatus: (leadId: string, newStatus: LeadStatus) => Promise<void>;
    onOpenDetail: (lead: Lead) => void;
}

const COLUMNS: LeadStatus[] = [
    'Prospecto',
    'Llamada fría',
    'En Nutrición',
    'Lead calificado',
    'En seguimiento',
    'Negociación',
    'Cerrado',
    'Cliente'
];

const COLUMN_COLORS: Record<LeadStatus, string> = {
    'Prospecto': 'bg-slate-700',
    'Llamada fría': 'bg-orange-700',
    'En Nutrición': 'bg-teal-600',
    'Lead calificado': 'bg-blue-800',
    'En seguimiento': 'bg-indigo-700',
    'Negociación': 'bg-cyan-700',
    'Cerrado': 'bg-emerald-700',
    'Cliente': 'bg-blue-600',
    'Perdido': 'bg-gray-500',
    'Erróneo': 'bg-red-800',
};

// ─── Auto-scroll zone width in px (how close to the edge triggers scroll)
const SCROLL_ZONE = 120;
// ─── Max scroll speed in px per frame
const MAX_SPEED = 18;
// ─── Initial cards rendered per Kanban column (prevents 1,000+ Draggable DOM freeze)
const KANBAN_INITIAL_LIMIT = 25;

export const LeadKanban = React.memo(function LeadKanban({ leads, teamMembers, onUpdateStatus, onOpenDetail }: LeadKanbanProps) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const animFrameRef = useRef<number | null>(null);
    const mouseXRef = useRef<number>(0);
    const [columnLimits, setColumnLimits] = useState<Partial<Record<LeadStatus, number>>>({});

    const onDragEnd = async (result: DropResult) => {
        const { destination, source, draggableId } = result;

        if (!destination) return;
        if (destination.droppableId === source.droppableId && destination.index === source.index) return;

        const newStatus = destination.droppableId as LeadStatus;
        await onUpdateStatus(draggableId, newStatus);
    };

    // Single O(N) pass to bucket leads + sum column totals (eliminates 24x repeated full scans)
    const { leadsByStatus, totalsByStatus } = useMemo(() => {
        const grouped: Record<string, Lead[]> = {};
        const totals: Record<string, number> = {};
        for (const col of COLUMNS) {
            grouped[col] = [];
            totals[col] = 0;
        }
        for (const lead of leads) {
            const bucket = grouped[lead.status];
            if (bucket) {
                bucket.push(lead);
                totals[lead.status] += lead.value || 0;
            }
        }
        return { leadsByStatus: grouped, totalsByStatus: totals };
    }, [leads]);

    // O(1) team member lookup map
    const teamMemberById = useMemo(() => {
        const map = new Map<string, any>();
        for (const m of teamMembers) {
            if (m?.id) map.set(m.id, m);
        }
        return map;
    }, [teamMembers]);

    // ── Auto-scroll logic ──────────────────────────────────────────────────
    const autoScroll = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;

        const { left, right } = el.getBoundingClientRect();
        const mouseX = mouseXRef.current;

        let speed = 0;

        if (mouseX < left + SCROLL_ZONE) {
            // Near left edge → scroll left
            const dist = mouseX - left;
            speed = -MAX_SPEED * (1 - Math.max(dist, 0) / SCROLL_ZONE);
        } else if (mouseX > right - SCROLL_ZONE) {
            // Near right edge → scroll right
            const dist = right - mouseX;
            speed = MAX_SPEED * (1 - Math.max(dist, 0) / SCROLL_ZONE);
        }

        if (speed !== 0) {
            el.scrollLeft += speed;
        }

        animFrameRef.current = requestAnimationFrame(autoScroll);
    }, []);

    const handleMouseMove = useCallback((e: MouseEvent) => {
        mouseXRef.current = e.clientX;
    }, []);

    const handleMouseEnter = useCallback(() => {
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = requestAnimationFrame(autoScroll);
    }, [autoScroll]);

    const handleMouseLeave = useCallback(() => {
        if (animFrameRef.current) {
            cancelAnimationFrame(animFrameRef.current);
            animFrameRef.current = null;
        }
    }, []);

    useEffect(() => {
        const el = scrollRef.current;
        if (!el) return;

        el.addEventListener('mousemove', handleMouseMove);
        el.addEventListener('mouseenter', handleMouseEnter);
        el.addEventListener('mouseleave', handleMouseLeave);

        return () => {
            el.removeEventListener('mousemove', handleMouseMove);
            el.removeEventListener('mouseenter', handleMouseEnter);
            el.removeEventListener('mouseleave', handleMouseLeave);
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        };
    }, [handleMouseMove, handleMouseEnter, handleMouseLeave]);
    // ──────────────────────────────────────────────────────────────────────

    return (
        <DragDropContext onDragEnd={onDragEnd}>
            <div
                ref={scrollRef}
                className="flex gap-1 overflow-x-auto pb-6 -mx-4 px-4 min-h-[calc(100vh-250px)] scroll-smooth"
                style={{ scrollbarWidth: 'thin', scrollbarColor: '#e2e8f0 transparent' }}
            >
                {COLUMNS.map((status, idx) => {
                    const columnLeads = leadsByStatus[status] || [];
                    const columnTotal = totalsByStatus[status] || 0;
                    const visibleLimit = columnLimits[status] ?? KANBAN_INITIAL_LIMIT;
                    const visibleLeads = columnLeads.slice(0, visibleLimit);
                    const remainingCount = columnLeads.length - visibleLeads.length;

                    return (
                    <div key={status} className="flex-shrink-0 w-80 flex flex-col group">
                        {/* Column Header - Arrow Style */}
                        <div className="relative mb-6 pr-4">
                            <div className={`${COLUMN_COLORS[status]} h-16 flex flex-col justify-center px-6 relative z-10 shadow-lg`}
                                style={{
                                    clipPath: idx === COLUMNS.length - 1
                                        ? 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)'
                                        : 'polygon(0% 0%, 85% 0%, 100% 50%, 85% 100%, 0% 100%)'
                                }}>
                                <div className="flex items-center justify-between text-white pr-4">
                                    <div>
                                        <h3 className="font-black text-[11px] uppercase tracking-[0.2em] opacity-80 leading-none mb-1">
                                            {status}
                                        </h3>
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-lg font-black tracking-tighter">
                                                {columnLeads.length}
                                            </span>
                                            <span className="text-[10px] font-bold opacity-60">LEADS</span>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[9px] font-bold opacity-60 uppercase tracking-widest leading-none mb-1">Valor Total</p>
                                        <p className="text-sm font-black tracking-tight text-white/90">
                                            ${columnTotal.toLocaleString()}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Droppable Area */}
                        <Droppable droppableId={status}>
                            {(provided, snapshot) => (
                                <div
                                    {...provided.droppableProps}
                                    ref={provided.innerRef}
                                    className={`flex-1 rounded-2xl transition-colors duration-150 ${snapshot.isDraggingOver
                                        ? 'bg-blue-50/50 ring-2 ring-blue-200 ring-inset'
                                        : 'bg-transparent'
                                        } p-2 space-y-2 min-h-[300px]`}
                                >
                                    {visibleLeads.map((lead, index) => (
                                        <Draggable key={lead.id} draggableId={lead.id} index={index}>
                                            {(provided, snapshot) => (
                                                <div
                                                    ref={provided.innerRef}
                                                    {...provided.draggableProps}
                                                    {...provided.dragHandleProps}
                                                    onClick={() => onOpenDetail(lead)}
                                                    className={`bg-white rounded-2xl border border-slate-200/60 px-4 py-3 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.05)] hover:shadow-[0_6px_20px_-5px_rgba(0,0,0,0.1)] hover:-translate-y-0.5 transition-all duration-200 group/card cursor-pointer relative overflow-hidden ${snapshot.isDragging ? 'rotate-1 scale-105 shadow-2xl ring-2 ring-blue-500/20 z-50' : ''
                                                        }`}
                                                >
                                                    {/* Lead Name + Priority Dot */}
                                                    <div className="flex items-start gap-2 mb-2">
                                                        <div className="mt-1.5 shrink-0">
                                                            {(() => {
                                                                const priorityColors = {
                                                                    very_high: 'bg-rose-500',
                                                                    high: 'bg-orange-500',
                                                                    medium: 'bg-amber-400',
                                                                    low: 'bg-blue-400'
                                                                };
                                                                return (
                                                                    <div className={`w-2 h-2 rounded-full ${priorityColors[lead.priority as keyof typeof priorityColors]}`}></div>
                                                                );
                                                            })()}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <h4 className="font-bold text-[13px] text-slate-900 group-hover/card:text-blue-600 transition-colors leading-tight truncate">
                                                                {lead.name}
                                                            </h4>
                                                            {lead.company_name && (
                                                                <p className="text-[11px] text-slate-400 truncate">{lead.company_name}</p>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Source Badge */}
                                                    {lead.source && SOURCE_CONFIG[lead.source] && (
                                                        <div className="mb-2">
                                                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-md border ${SOURCE_CONFIG[lead.source].bgColor} ${SOURCE_CONFIG[lead.source].color} border-current opacity-80`}>
                                                                {SOURCE_CONFIG[lead.source].icon} {SOURCE_CONFIG[lead.source].label}
                                                            </span>
                                                            {(lead.contact_count || 0) > 0 && (
                                                                <span className={`ml-1 px-1.5 py-0.5 text-[9px] font-black rounded-md border ${(lead.contact_count || 0) >= 6 ? 'bg-red-50 text-red-600 border-red-200' :
                                                                    (lead.contact_count || 0) >= 4 ? 'bg-amber-50 text-amber-600 border-amber-200' :
                                                                        'bg-emerald-50 text-emerald-600 border-emerald-200'
                                                                    }`}>
                                                                    📞 {lead.contact_count}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Value + Assignee Row */}
                                                    <div className="flex items-center justify-between pt-2 border-t border-slate-50">
                                                        <span className="text-sm font-black text-slate-900 tracking-tight">
                                                            ${lead.value?.toLocaleString() || '0'}
                                                        </span>

                                                        {lead.assigned_to ? (() => {
                                                            const assignee = teamMemberById.get(lead.assigned_to);
                                                            return assignee?.avatar_url ? (
                                                                <img src={assignee.avatar_url} alt="" className="w-7 h-7 rounded-full object-cover border-2 border-white shadow-sm" />
                                                            ) : (
                                                                <div className="w-7 h-7 rounded-full bg-slate-50 flex items-center justify-center border border-slate-200">
                                                                    <User className="w-3.5 h-3.5 text-slate-400" />
                                                                </div>
                                                            );
                                                        })() : (
                                                            <div className="w-7 h-7 rounded-full bg-slate-50 flex items-center justify-center border border-dashed border-slate-300">
                                                                <User className="w-3.5 h-3.5 text-slate-300" />
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </Draggable>
                                    ))}
                                    {provided.placeholder}
                                    {remainingCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setColumnLimits((prev) => ({
                                                    ...prev,
                                                    [status]: (prev[status] ?? KANBAN_INITIAL_LIMIT) + KANBAN_INITIAL_LIMIT,
                                                }))
                                            }
                                            className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-300 bg-white/80 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
                                        >
                                            Mostrar +{Math.min(KANBAN_INITIAL_LIMIT, remainingCount)} más ({remainingCount} restantes)
                                        </button>
                                    )}
                                </div>
                            )}
                        </Droppable>
                    </div>
                    );
                })}
            </div>
        </DragDropContext>
    );
});
