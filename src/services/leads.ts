import { supabase } from './supabase';
import type { Lead, FollowUp } from '../types';
import { logger } from '../utils/logger';
import { calculateLeadScore, persistLeadScore } from './leadScoringService';
import { safeSelect } from './safeQuery';
import { simGuard } from './simGuard';
import { resolveCompanyTimezone } from '../hooks/useTimezone';
import { getTodayBoundsUtc } from '../utils/followUpStatus';
import {
    buildFollowUpCancelReason,
    filterActiveCalendarFollowUps,
    shouldAutoCancelPendingFollowUps,
} from '../utils/leadLifecycle';

export const isAutoWhatsAppCampaignFollowUp = (notes?: string | null): boolean => {
    if (!notes) return false;
    return notes.includes('Mensaje enviado por WhatsApp:');
};

export const leadsService = {
    // Historical one-time cleanup already completed in production; kept as a fast no-op
    // to avoid full-table ILIKE scans on follow_ups and ticket_comments during startup.
    async purgeAutoCampaignFollowUps(): Promise<void> {
        return;
    },
    // Helper to get active company ID (respects simulation mode)
    async getActiveCompanyId() {
        const simId = localStorage.getItem('simulated_company_id');
        if (simId) return simId;

        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;

        const { data: profile } = await supabase
            .from('profiles')
            .select('company_id')
            .eq('id', user.id)
            .single();

        return profile?.company_id || null;
    },

    // Get leads with lightweight payload (optimized for List/Kanban views)
    // PROTECTED by safeSelect — if ANY column is missing, auto-fallback to SELECT *
    // Get leads with lightweight payload (optimized for List/Kanban views)
    // PROTECTED by safeSelect — if ANY column is missing, auto-fallback to SELECT *
    async getLeads(page = 1, pageSize = 1000, companyId?: string | string[]) {
        this.purgeAutoCampaignFollowUps().catch(() => {});
        const fields = 'id, name, company_name, email, phone, status, priority, value, assigned_to, created_at, source, next_followup_date, industry, document_path, internal_won_date, contact_count, closing_amount, address, lost_reason_id, lost_at_stage, lost_notes, next_action_notes, last_follow_up_at, first_follow_up_at, assigned_at, interested_product_id, meta_campaign_name, raw_meta_payload, whatsapp_unreachable_at';

        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;

        const resolvedCompanyId = companyId || (await this.getActiveCompanyId());
        const filters: any[] = [];

        if (Array.isArray(resolvedCompanyId)) {
            if (resolvedCompanyId.length === 1) {
                filters.push({ column: 'company_id', op: 'eq' as const, value: resolvedCompanyId[0] });
            } else if (resolvedCompanyId.length > 1) {
                filters.push({ column: 'company_id', op: 'in' as const, value: resolvedCompanyId });
            }
        } else if (resolvedCompanyId) {
            filters.push({ column: 'company_id', op: 'eq' as const, value: resolvedCompanyId });
        }

        const result = await safeSelect<Lead>({
            table: 'leads',
            fields,
            count: true,
            orderBy: 'created_at',
            orderAsc: false,
            rangeFrom: from,
            rangeTo: to,
            filters,
        });

        return { data: result.data, count: result.count };
    },

    // Cursor & Offset-based Pagination for ultra-fast performance on millions of rows
    // PROTECTED by safeSelect
    async getLeadsCursor(limit = 1000, offsetOrCursor?: string | number, companyId?: string | string[]) {
        this.purgeAutoCampaignFollowUps().catch(() => {});
        const fields = 'id, name, company_name, email, phone, status, priority, value, assigned_to, created_at, source, next_followup_date, industry, document_path, internal_won_date, contact_count, closing_amount, address, lost_reason_id, lost_at_stage, lost_notes, next_action_notes, last_follow_up_at, first_follow_up_at, assigned_at, interested_product_id, meta_campaign_name, raw_meta_payload, whatsapp_unreachable_at';

        const resolvedCompanyId = companyId || (await this.getActiveCompanyId());
        const filters: any[] = [];

        if (Array.isArray(resolvedCompanyId)) {
            if (resolvedCompanyId.length === 1) {
                filters.push({ column: 'company_id', op: 'eq' as const, value: resolvedCompanyId[0] });
            } else if (resolvedCompanyId.length > 1) {
                filters.push({ column: 'company_id', op: 'in' as const, value: resolvedCompanyId });
            }
        } else if (resolvedCompanyId) {
            filters.push({ column: 'company_id', op: 'eq' as const, value: resolvedCompanyId });
        }

        let rangeFrom: number | undefined;
        let rangeTo: number | undefined;

        if (typeof offsetOrCursor === 'number') {
            rangeFrom = offsetOrCursor;
            rangeTo = offsetOrCursor + limit - 1;
        } else if (offsetOrCursor && !isNaN(Number(offsetOrCursor))) {
            const num = Number(offsetOrCursor);
            rangeFrom = num;
            rangeTo = num + limit - 1;
        } else if (offsetOrCursor) {
            filters.push({ column: 'created_at', op: 'lt' as const, value: offsetOrCursor });
        } else {
            // First page by default uses range 0..limit-1
            rangeFrom = 0;
            rangeTo = limit - 1;
        }

        const result = await safeSelect<Lead>({
            table: 'leads',
            fields,
            orderBy: 'created_at',
            orderAsc: false,
            rangeFrom,
            rangeTo,
            limit: rangeFrom !== undefined ? undefined : limit,
            filters: filters.length > 0 ? filters : undefined,
        });

        let nextCursor: any = undefined;
        if (result.data.length === limit) {
            if (rangeFrom !== undefined) {
                nextCursor = rangeFrom + limit;
            } else {
                nextCursor = result.data[result.data.length - 1]?.created_at;
            }
        }

        return { data: result.data, nextCursor };
    },

    // Global search leveraging pg_trgm indices (Cmd+K Omni-Search)
    async searchLeads(query: string, limit = 10) {
        if (!query || query.trim().length < 2) return [];

        const searchTerm = `%${query.trim()}%`;
        const fields = 'id, name, company_name, email, phone, status, priority, value';

        const { data, error } = await simGuard(
            supabase
                .from('leads')
                .select(fields)
                .or(`name.ilike.${searchTerm},company_name.ilike.${searchTerm},email.ilike.${searchTerm},phone.ilike.${searchTerm}`)
        ).limit(limit);

        if (error) {
            logger.error('Error in searchLeads', error, { query });
            return [];
        }
        return data as Lead[];
    },

    // AI Analytics: Fast aggregation for Omni-Buscador insights
    async getLeadsAnalyticsSummary() {
        try {
            const now = new Date();
            const firstDayThisMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
            const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();

            // Get all Won (Ganado/Cerrado) leads for the last two months
            // Using a single query to minimize latency
            const { data, error } = await simGuard(
                supabase
                    .from('leads')
                    .select('id, created_at, status, value')
            ).gte('created_at', firstDayLastMonth);

            if (error) throw error;

            const leads = data || [];

            // Note: Adjust the exact status name if 'Ganado' is different in your DB
            const wonStatuses = ['Ganado', 'Cerrado', 'Cerrado Ganado', 'Venta'];

            let wonThisMonth = 0;
            let valueThisMonth = 0;
            let wonLastMonth = 0;
            let valueLastMonth = 0;

            leads.forEach(lead => {
                const isWon = wonStatuses.some(s => lead.status?.toLowerCase().includes(s.toLowerCase()));
                if (!isWon) return;

                if (lead.created_at >= firstDayThisMonth) {
                    wonThisMonth++;
                    valueThisMonth += (lead.value || 0);
                } else {
                    wonLastMonth++;
                    valueLastMonth += (lead.value || 0);
                }
            });

            // Calculate growth
            const growthPercentage = wonLastMonth === 0
                ? (wonThisMonth > 0 ? 100 : 0)
                : Math.round(((wonThisMonth - wonLastMonth) / wonLastMonth) * 100);

            const valueGrowth = valueLastMonth === 0
                ? (valueThisMonth > 0 ? 100 : 0)
                : Math.round(((valueThisMonth - valueLastMonth) / valueLastMonth) * 100);

            let aiMessage = '';
            if (growthPercentage > 0) {
                aiMessage = `¡Excelente ritmo! Has cerrado **${wonThisMonth} leads** este mes, lo que representa un crecimiento del **${growthPercentage}%** respecto al mes pasado. La facturación proyectada es de **$${valueThisMonth.toLocaleString()}**. ¡Sigue así!`;
            } else if (growthPercentage < 0) {
                aiMessage = `Actualmente has cerrado **${wonThisMonth} leads** este mes, un **${Math.abs(growthPercentage)}% menos** que el mes pasado (${wonLastMonth} leads). Es un buen momento para reactivar seguimientos pendientes y acelerar el pipeline.`;
            } else {
                aiMessage = `Mantienes el mismo ritmo del mes pasado con **${wonThisMonth} leads** cerrados. Con un empuje final en los próximos días podrías superar tu meta histórica.`;
            }

            return {
                wonThisMonth,
                wonLastMonth,
                growthPercentage,
                valueThisMonth,
                valueGrowth,
                aiMessage,
                type: 'leads'
            };
        } catch (err) {
            logger.error('Error in getLeadsAnalyticsSummary', err);
            return null;
        }
    },

    // AI Analytics: Consultant for Follow-Ups
    async getFollowUpsAnalyticsSummary() {
        try {
            const companyId = await this.getActiveCompanyId();
            const companyTimezone = await resolveCompanyTimezone(companyId);
            const now = new Date();
            const { startIso: todayStart, endIso: todayEnd } = getTodayBoundsUtc(companyTimezone, now);
            // Start of week
            const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()).toISOString();

            // 1. Get Overdue (pending and strictly before start of today in company TZ — i.e., missed past 23:59:59)
            const { count: overdueCount } = await simGuard(
                supabase
                    .from('follow_ups')
                    .select('*', { count: 'exact', head: true })
                    .eq('completed', false)
            ).lt('date', todayStart);

            // 2. Get Pending Today (pending and anywhere within today 00:00:00 -> 23:59:59 in company TZ)
            const { count: todayCount } = await simGuard(
                supabase
                    .from('follow_ups')
                    .select('*', { count: 'exact', head: true })
                    .eq('completed', false)
                    .gte('date', todayStart)
            ).lte('date', todayEnd);

            // 3. Get Completed This Week
            const { count: completedWeekCount } = await simGuard(
                supabase
                    .from('follow_ups')
                    .select('*', { count: 'exact', head: true })
                    .eq('completed', true)
            ).gte('date', weekStart);

            const overdue = overdueCount || 0;
            const today = todayCount || 0;
            const completed = completedWeekCount || 0;

            let aiMessage = '';
            let aiColor = '';

            if (overdue > 10) {
                aiColor = 'red';
                aiMessage = `**¡Alerta Roja!** Tienes **${overdue} seguimientos vencidos**. Tu equipo de ventas está perdiendo el control del pipeline. Te recomiendo tener una reunión urgente y asignar estos leads o marcarlos como perdidos. ¡El dinero se enfría!`;
            } else if (overdue > 0) {
                aiColor = 'amber';
                aiMessage = `**Precaución**: Hay **${overdue} seguimientos atrasados**. Aún estás a tiempo de rescatarlos. Además, tienes **${today} tareas** para hoy. Encomienda al equipo a limpiar los vencidos antes del mediodía.`;
            } else if (today > 0) {
                aiColor = 'emerald';
                aiMessage = `**Excelente control del pipeline**. Cero seguimientos vencidos. Tienes **${today} tareas** programadas para hoy y tu equipo ha completado **${completed} seguimientos** esta semana. ¡El ritmo de contacto es perfecto!`;
            } else {
                aiColor = 'blue';
                aiMessage = `Tu agenda está completamente limpia. **No hay seguimientos vencidos ni pendientes para hoy**. (Se han completado ${completed} esta semana). Es un buen momento para que tu equipo haga prospección en frío o asigne nuevos leads.`;
            }

            return {
                overdue,
                today,
                completed,
                aiMessage,
                aiColor,
                type: 'followups'
            };
        } catch (err) {
            logger.error('Error in getFollowUpsAnalyticsSummary', err);
            return null;
        }
    },

    // Get full details for a specific lead (called when opening the panel or deep-link)
    async getLeadById(id: string): Promise<Lead | null> {
        const result = await safeSelect<Lead>({
            table: 'leads',
            fields: '*',
            filters: [{ column: 'id', op: 'eq', value: id }],
            limit: 1,
        });
        return result.data[0] || null;
    },

    // Get lead statistics for Dashboard - Optimized selection
    async getLeadStats(startDate?: string, endDate?: string) {
        try {
            const companyId = await this.getActiveCompanyId();

            // First, get leads created in range — exclude statuses hidden by default in Leads.tsx
            // (Erróneo, Perdido, En Nutrición are auto-hidden unless explicitly filtered)
            let createdQuery = supabase.from('leads').select('id, value, created_at')
                .not('status', 'in', '("Erróneo","Perdido","En Nutrición")');
            if (companyId) createdQuery = createdQuery.eq('company_id', companyId);
            if (startDate) createdQuery = createdQuery.gte('created_at', startDate);
            if (endDate) createdQuery = createdQuery.lte('created_at', endDate);

            const { data: createdLeads, error: createdError } = await createdQuery;
            if (createdError) throw createdError;

            // Second, get leads WON in range (using internal_won_date)
            let wonQuery = supabase.from('leads').select('id, status, value, closing_amount, internal_won_date')
                .or('status.eq.Cerrado,status.eq.Cliente');
            if (companyId) wonQuery = wonQuery.eq('company_id', companyId);

            if (startDate) wonQuery = wonQuery.gte('internal_won_date', startDate);
            if (endDate) wonQuery = wonQuery.lte('internal_won_date', endDate);

            const { data: wonLeads, error: wonError } = await wonQuery;
            if (wonError) throw wonError;

            const totalLeads = createdLeads?.length || 0;
            const wonDealsCount = wonLeads?.length || 0;
            const totalWonAmount = wonLeads?.reduce((sum, l) => sum + (l.closing_amount || l.value || 0), 0) || 0;

            return {
                totalLeads,
                totalPipeline: createdLeads?.reduce((sum, l) => sum + (l.value || 0), 0) || 0,
                wonDeals: wonDealsCount,
                totalWonAmount,
                conversionRate: totalLeads > 0 ? Math.round((wonDealsCount / totalLeads) * 100) : 0,
            };
        } catch (err) {
            logger.error('Error in getLeadStats', err);
            throw err;
        }
    },

    // Get leads grouped by status for funnel chart
    async getLeadsByStatus(startDate?: string, endDate?: string) {
        const companyId = await this.getActiveCompanyId();
        let query = supabase
            .from('leads')
            .select('status, created_at');
        if (companyId) query = query.eq('company_id', companyId);

        if (startDate) query = query.gte('created_at', startDate);
        if (endDate) query = query.lte('created_at', endDate);

        const { data, error } = await query;

        if (error) throw error;

        const counts: Record<string, number> = {};
        data?.forEach(lead => {
            const status = lead.status || 'Prospecto';
            counts[status] = (counts[status] || 0) + 1;
        });

        return Object.entries(counts).map(([name, value]) => ({ name, value }));
    },

    // Get leads grouped by source for pie chart
    async getLeadsBySource(startDate?: string, endDate?: string) {
        const companyId = await this.getActiveCompanyId();
        let query = supabase
            .from('leads')
            .select('source, created_at');
        if (companyId) query = query.eq('company_id', companyId);

        if (startDate) query = query.gte('created_at', startDate);
        if (endDate) query = query.lte('created_at', endDate);

        const { data, error } = await query;

        if (error) throw error;

        const counts: Record<string, number> = {};
        data?.forEach(lead => {
            const source = lead.source || 'Directo';
            counts[source] = (counts[source] || 0) + 1;
        });

        return Object.entries(counts).map(([name, value]) => ({ name, value }));
    },

    // Get leads grouped by priority for charts
    async getLeadsByPriority(startDate?: string, endDate?: string) {
        const companyId = await this.getActiveCompanyId();
        let query = supabase
            .from('leads')
            .select('priority, created_at');
        if (companyId) query = query.eq('company_id', companyId);

        if (startDate) query = query.gte('created_at', startDate);
        if (endDate) query = query.lte('created_at', endDate);

        const { data, error } = await query;

        if (error) throw error;

        const counts: Record<string, number> = {};
        data?.forEach(lead => {
            const priority = lead.priority || 'medium';
            counts[priority] = (counts[priority] || 0) + 1;
        });

        return Object.entries(counts).map(([name, value]) => ({ name, value }));
    },

    // Get top opportunities (highest value leads)
    async getTopOpportunities(limit = 5, startDate?: string, endDate?: string) {
        const companyId = await this.getActiveCompanyId();
        let query = supabase
            .from('leads')
            .select('id, name, company_name, status, value, created_at, source');
        if (companyId) query = query.eq('company_id', companyId);

        query = query.order('value', { ascending: false }).limit(limit);

        if (startDate) query = query.gte('created_at', startDate);
        if (endDate) query = query.lte('created_at', endDate);

        const { data, error } = await query;

        if (error) throw error;
        return data;
    },

    // Create a new lead with self-healing profile
    // Create a new lead with self-healing profile
    async createLead(lead: Partial<Lead>) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');

        let companyId = await this.getActiveCompanyId();

        // Self-healing fallback if no company ID was found
        if (!companyId) {
            let { data: profile } = await supabase
                .from('profiles')
                .select('company_id')
                .eq('id', user.id)
                .single();

            if (!profile) {
                let { data: company } = await supabase.from('companies').select('id').limit(1).single();

                if (!company) {
                    const { data: newCompany, error: companyError } = await supabase
                        .from('companies')
                        .insert({ name: 'Mi Empresa CRM', license_status: 'active' })
                        .select('id')
                        .single();
                    if (companyError) throw new Error(`Failed to create company: ${companyError.message}`);
                    company = newCompany;
                }

                const { data: newProfile, error: profileError } = await supabase
                    .from('profiles')
                    .insert({
                        id: user.id,
                        email: user.email,
                        role: 'super_admin',
                        company_id: company?.id,
                        status: 'active'
                    })
                    .select('company_id')
                    .single();

                if (profileError) throw new Error(`Failed to create profile: ${profileError.message} `);
                profile = newProfile;
            }

            companyId = profile?.company_id || null;
        }

        if (!companyId) {
            throw new Error('Usuario sin empresa asignada.');
        }

        const { data, error } = await supabase
            .from('leads')
            .insert({
                ...lead,
                company_id: companyId,
                assigned_to: lead.assigned_to || user.id, // Auto-assign to creator if not specified
                priority: lead.priority || 'medium',
                value: lead.value || 0
            })
            .select()
            .single();

        if (error) throw error;

        // Fire-and-forget: dispatch lead.created webhook to all configured endpoints
        // No await — never blocks the UI or throws on webhook failures
        supabase.functions.invoke('dispatch-webhooks', {
            body: {
                event_type: 'lead.created',
                company_id: companyId,
                payload: { id: data.id, name: data.name, status: data.status, value: data.value }
            }
        }).catch(() => {/* webhook errors are silently ignored */ });

        // AI Lead Scoring — fire-and-forget, never blocks UI
        const score = calculateLeadScore(data as Partial<Lead>);
        persistLeadScore(data.id, score.total).catch(() => { });

        return data as Lead;
    },


    // Import multiple leads with pre-deduplication & high-speed batching
    async importLeads(leads: Partial<Lead>[]) {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Not authenticated');

            const companyId = await this.getActiveCompanyId();

            if (!companyId) {
                throw new Error('Usuario sin empresa asignada.');
            }

            // List of valid database columns for the leads table
            const VALID_COLUMNS = [
                'name', 'company_name', 'email', 'phone', 'source',
                'status', 'priority', 'value', 'closing_amount',
                'next_followup_date', 'next_followup_assignee', 'next_action_notes',
                'company_id', 'assigned_to', 'created_at', 'address', 'industry'
            ];

            // 1. Pre-fetch existing leads for this company to guarantee duplicate prevention
            const existingEmails = new Set<string>();
            const existingPhoneDigits = new Set<string>();
            const existingNames = new Set<string>();

            let page = 0;
            const FETCH_BATCH = 1000;
            while (true) {
                const { data: existingRows, error: fetchErr } = await supabase
                    .from('leads')
                    .select('email, phone, name')
                    .eq('company_id', companyId)
                    .range(page * FETCH_BATCH, (page + 1) * FETCH_BATCH - 1);

                if (fetchErr || !existingRows || existingRows.length === 0) break;

                for (const row of existingRows) {
                    if (row.email) {
                        existingEmails.add(row.email.trim().toLowerCase());
                    }
                    if (row.phone) {
                        const digits = String(row.phone).replace(/\D/g, '');
                        if (digits.length >= 7) {
                            existingPhoneDigits.add(digits);
                            if (digits.length > 8) {
                                existingPhoneDigits.add(digits.slice(-8));
                            }
                        }
                    }
                    if (row.name) {
                        existingNames.add(row.name.trim().toLowerCase());
                    }
                }

                if (existingRows.length < FETCH_BATCH) break;
                page++;
            }

            logger.info('Pre-import check: loaded existing lead identifiers', {
                emails: existingEmails.size,
                phones: existingPhoneDigits.size,
                names: existingNames.size
            });

            const results = {
                inserted: [] as Lead[],
                skipped: [] as Array<{ lead: any; reason: string }>,
                errors: [] as Array<{ lead: any; error: any }>
            };

            const seenEmails = new Set<string>(existingEmails);
            const seenPhones = new Set<string>(existingPhoneDigits);
            const leadsToInsert: any[] = [];

            for (const lead of leads) {
                const name = (lead.name || '').trim();
                if (!name) {
                    results.skipped.push({ lead, reason: 'Sin nombre' });
                    continue;
                }

                const email = lead.email ? String(lead.email).trim().toLowerCase() : null;
                const phone = lead.phone ? String(lead.phone).trim() : null;
                const phoneDigits = phone ? phone.replace(/\D/g, '') : null;
                const phoneLast8 = phoneDigits && phoneDigits.length >= 8 ? phoneDigits.slice(-8) : null;

                // Check duplicate email
                if (email && seenEmails.has(email)) {
                    results.skipped.push({ lead, reason: `Email ya registrado (${email})` });
                    continue;
                }

                // Check duplicate phone
                if (phoneDigits && phoneDigits.length >= 7) {
                    const isDupPhone = seenPhones.has(phoneDigits) || (phoneLast8 && seenPhones.has(phoneLast8));
                    if (isDupPhone) {
                        results.skipped.push({ lead, reason: `Teléfono ya registrado (${phone})` });
                        continue;
                    }
                }

                // Fallback check: If lead has neither email nor phone, check duplicate name
                if (!email && (!phoneDigits || phoneDigits.length < 7) && existingNames.has(name.toLowerCase())) {
                    results.skipped.push({ lead, reason: `Nombre ya registrado (${name})` });
                    continue;
                }

                const cleanedLead: any = {
                    company_id: companyId,
                    assigned_to: lead.assigned_to || user.id,
                    priority: lead.priority || 'medium',
                    status: lead.status || 'Prospecto',
                    value: lead.value || 0,
                    name: name
                };

                Object.keys(lead).forEach(key => {
                    if (VALID_COLUMNS.includes(key) && (lead as any)[key] !== undefined) {
                        cleanedLead[key] = (lead as any)[key];
                    }
                });

                cleanedLead.email = email || null;
                cleanedLead.phone = phone || null;

                leadsToInsert.push(cleanedLead);

                // Add to seen sets so intra-file duplicates are also skipped
                if (email) seenEmails.add(email);
                if (phoneDigits && phoneDigits.length >= 7) {
                    seenPhones.add(phoneDigits);
                    if (phoneLast8) seenPhones.add(phoneLast8);
                }
            }

            logger.info('Leads prepared for batch insert', {
                totalToInsert: leadsToInsert.length,
                skippedCount: results.skipped.length
            });

            // 2. Batch insert in chunks of 100 with automatic fallback to 1-by-1 if a chunk fails
            const CHUNK_SIZE = 100;
            for (let i = 0; i < leadsToInsert.length; i += CHUNK_SIZE) {
                const chunk = leadsToInsert.slice(i, i + CHUNK_SIZE);
                try {
                    const { data, error } = await supabase
                        .from('leads')
                        .insert(chunk)
                        .select();

                    if (error) {
                        logger.warn(`Batch insert failed for chunk starting at ${i}, retrying items individually`, { error: error.message });
                        for (const singleLead of chunk) {
                            try {
                                const { data: singleData, error: singleError } = await supabase
                                    .from('leads')
                                    .insert(singleLead)
                                    .select()
                                    .single();

                                if (singleError) {
                                    if (singleError.code === '23505') {
                                        results.skipped.push({ lead: singleLead, reason: 'Duplicado (BD constraint)' });
                                    } else {
                                        results.errors.push({ lead: singleLead, error: singleError });
                                    }
                                } else if (singleData) {
                                    results.inserted.push(singleData);
                                }
                            } catch (singleEx) {
                                results.errors.push({ lead: singleLead, error: singleEx });
                            }
                        }
                    } else if (data) {
                        results.inserted.push(...data);
                    }
                } catch (chunkErr: any) {
                    logger.error(`Exception during chunk insert at ${i}`, { error: chunkErr?.message || chunkErr });
                    for (const singleLead of chunk) {
                        try {
                            const { data: singleData, error: singleError } = await supabase
                                .from('leads')
                                .insert(singleLead)
                                .select()
                                .single();

                            if (singleError) {
                                results.errors.push({ lead: singleLead, error: singleError });
                            } else if (singleData) {
                                results.inserted.push(singleData);
                            }
                        } catch (singleEx) {
                            results.errors.push({ lead: singleLead, error: singleEx });
                        }
                    }
                }
            }

            // Create initial calendar follow_ups for any imported leads that include a next_followup_date
            const followUpsToInsert = results.inserted
                .filter(ins => Boolean(ins.next_followup_date))
                .map(ins => ({
                    lead_id: ins.id,
                    company_id: ins.company_id || companyId,
                    user_id: user?.id,
                    assigned_to: ins.next_followup_assignee || ins.assigned_to || user?.id || null,
                    date: ins.next_followup_date,
                    action_type: 'call' as const,
                    notes: ins.next_action_notes || 'Seguimiento programado',
                    completed: false,
                }));

            if (followUpsToInsert.length > 0) {
                try {
                    await supabase.from('follow_ups').insert(followUpsToInsert);
                } catch (fupErr) {
                    logger.error('Failed to insert initial follow_ups during lead import', fupErr as any);
                }
            }

            logger.info('Import finished successfully', {
                inserted: results.inserted.length,
                skipped: results.skipped.length,
                errors: results.errors.length
            });

            return results;
        } catch (error: any) {
            logger.error('Lead import service failed', error, { action: 'importLeads' });
            throw error;
        }
    },

    // Administratively cancel pending today/future commercial follow-ups when a lead enters
    // a terminal state (Perdido / Erróneo / Cerrado / Cliente). Preserves historical completed
    // and pre-closure follow-ups so KPIs and compliance audits are never distorted.
    async cancelPendingFollowUpsForTerminalStatus(
        leadId: string,
        status: string,
        companyId?: string | null,
        excludeFollowUpId?: string | null,
    ) {
        if (!leadId || !shouldAutoCancelPendingFollowUps(status)) return;
        try {
            const now = new Date();
            const nowIso = now.toISOString();
            const resolvedCompanyId = companyId || await this.getActiveCompanyId();
            const companyTimezone = await resolveCompanyTimezone(resolvedCompanyId || undefined);
            const { startIso: todayStartIso } = getTodayBoundsUtc(companyTimezone, now);

            let q = supabase
                .from('follow_ups')
                .update({
                    cancelled_at: nowIso,
                    cancelled_reason: buildFollowUpCancelReason(status),
                })
                .eq('lead_id', leadId)
                .eq('completed', false)
                .is('cancelled_at', null)
                .gte('date', todayStartIso);

            if (excludeFollowUpId) {
                q = q.neq('id', excludeFollowUpId);
            }

            await q;
        } catch (err) {
            console.warn('Non-fatal: could not cancel pending follow-ups for terminal lead:', err);
        }
    },

    // Update an existing lead
    async updateLead(id: string, updates: Partial<Lead>) {
        const effectiveUpdates: Partial<Lead> = { ...updates };
        const enteringTerminal = Boolean(
            effectiveUpdates.status && shouldAutoCancelPendingFollowUps(effectiveUpdates.status)
        );
        if (enteringTerminal && !('next_followup_date' in effectiveUpdates)) {
            effectiveUpdates.next_followup_date = null;
        }

        const { data, error } = await supabase
            .from('leads')
            .update(effectiveUpdates)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        if (enteringTerminal && effectiveUpdates.status) {
            await this.cancelPendingFollowUpsForTerminalStatus(id, effectiveUpdates.status, data?.company_id);
        }

        // Keep pending follow_ups synchronized when lead owner changes
        if (effectiveUpdates.assigned_to) {
            supabase
                .from('follow_ups')
                .update({ assigned_to: effectiveUpdates.assigned_to })
                .eq('lead_id', id)
                .eq('completed', false)
                .is('cancelled_at', null)
                .then(() => {});
        }

        // Dispatch lead.won webhook when a deal is closed
        const wonStatuses = ['Cerrado', 'Cliente', 'Ganado'];
        const isNowWon = updates.status && wonStatuses.some(s => updates.status!.toLowerCase().includes(s.toLowerCase()));
        if (isNowWon && data?.company_id) {
            supabase.functions.invoke('dispatch-webhooks', {
                body: {
                    event_type: 'lead.won',
                    company_id: data.company_id,
                    payload: { id: data.id, name: data.name, status: data.status, value: data.closing_amount || data.value }
                }
            }).catch(() => { });
        }

        // AI Lead Scoring — recalculate on every update
        const score = calculateLeadScore(data as Partial<Lead>);
        persistLeadScore(data.id, score.total).catch(() => { });

        return data as Lead;
    },

    // Delete a lead (cleans up child records first to avoid FK constraint errors)
    async deleteLead(id: string) {
        await supabase.from('follow_ups').delete().eq('lead_id', id);
        await supabase.from('call_activities').delete().eq('lead_id', id);
        await supabase.from('lead_ai_memory').delete().eq('lead_id', id);

        const { error } = await supabase
            .from('leads')
            .delete()
            .eq('id', id);

        if (error) {
            console.error(`[leadsService] Error deleting lead ${id}:`, error);
            throw error;
        }
    },

    // Delete multiple leads in bulk (single query with child cleanup)
    async deleteLeadsBulk(ids: string[]) {
        if (!ids.length) return;
        await supabase.from('follow_ups').delete().in('lead_id', ids);
        await supabase.from('call_activities').delete().in('lead_id', ids);
        await supabase.from('lead_ai_memory').delete().in('lead_id', ids);

        const { error } = await supabase
            .from('leads')
            .delete()
            .in('id', ids);

        if (error) {
            console.error(`[leadsService] Error bulk deleting leads:`, error);
            throw error;
        }
    },

    // Bulk assign leads to an agent — single SQL UPDATE (not N individual calls)
    // Used by: Leads page bulk action bar + Lead Hunter post-import assignment
    async bulkAssignLeads(leadIds: string[], agentId: string): Promise<number> {
        if (!leadIds.length) return 0;

        const { data, error } = await supabase
            .from('leads')
            .update({ assigned_to: agentId })
            .in('id', leadIds)
            .select('id');

        if (error) throw error;

        // Also update pending follow_ups for these leads so they immediately appear on the new agent's calendar
        await supabase
            .from('follow_ups')
            .update({ assigned_to: agentId })
            .in('lead_id', leadIds)
            .eq('completed', false);

        return data?.length ?? 0;
    },

    // Get follow-ups for a lead
    async getFollowUps(leadId: string) {
        this.purgeAutoCampaignFollowUps().catch(() => {});
        const { data, error } = await supabase
            .from('follow_ups')
            .select('*')
            .eq('lead_id', leadId)
            .order('date', { ascending: false });

        if (error) throw error;
        return ((data || []) as FollowUp[]).filter(f => !isAutoWhatsAppCampaignFollowUp(f.notes));
    },

    // Create a new follow-up (with assigned_to & clean reschedule support)
    // - Auto-completes TODAY's pending follow-ups (00:00 → 23:59:59 in company TZ) as on-time.
    // - NEVER retroactively completes past-day missed follow-ups (< todayStart).
    // - Supersedes/cancels replaced future pending follow-ups so rescheduling NEVER creates
    //   duplicate ghost tasks or leaves LeadDetailPanel stuck on an older scheduled date.
    async createFollowUp(
        followUp: Partial<FollowUp>,
        assignedTo?: string,
        options?: { replaceFollowUpId?: string | null; supersedePendingFuture?: boolean }
    ) {
        const { data: { user } } = await supabase.auth.getUser();

        // Resolve company_id — required by RLS CHECK (company_id = get_auth_company_id()).
        // If not explicitly passed, fetch active/simulated company ID or from the lead.
        let companyId = followUp.company_id;
        if (!companyId) {
            companyId = (await this.getActiveCompanyId()) || undefined;
        }

        let resolvedAssignee = assignedTo || followUp.assigned_to || null;

        if ((!companyId || !resolvedAssignee) && followUp.lead_id) {
            const { data: leadRow } = await supabase
                .from('leads')
                .select('company_id, assigned_to')
                .eq('id', followUp.lead_id)
                .single();
            if (!companyId && leadRow?.company_id) companyId = leadRow.company_id;
            if (!resolvedAssignee && leadRow?.assigned_to) resolvedAssignee = leadRow.assigned_to;
        }

        if (!resolvedAssignee && user?.id) {
            resolvedAssignee = user.id;
        }

        const effectiveActionType = followUp.action_type || 'call';

        const { data, error } = await supabase
            .from('follow_ups')
            .insert({
                ...followUp,
                company_id: companyId,
                user_id: user?.id,
                assigned_to: resolvedAssignee,
                action_type: effectiveActionType
            })
            .select('*')
            .single();

        if (error) throw error;

        // Auto-complete ONLY TODAY's pending follow-ups for this lead (00:00:00 → 23:59:59 in company TZ).
        // - Completing earlier OR later the same day (up to 11:59 PM) always counts as on-time.
        // - Past-day missed follow-ups (< todayStart) are NEVER retroactively completed so yesterday's
        //   missed commitments stay accurately recorded as overdue/missed.
        // - Future pending non-meeting follow-ups (or an explicitly replaced follow-up) are marked
        //   cancelled ('rescheduled') so rescheduling never produces duplicate active rows.
        if (followUp.lead_id) {
            const now = new Date();
            const nowIso = now.toISOString();
            if (!followUp.completed) {
                try {
                    const companyTimezone = await resolveCompanyTimezone(companyId);
                    const { startIso: todayStartIso, endIso: todayEndIso } = getTodayBoundsUtc(companyTimezone, now);

                    // 1) Complete today's pending non-future-meeting follow-ups on time
                    await supabase
                        .from('follow_ups')
                        .update({
                            completed: true,
                            completed_at: nowIso,
                            completed_by: user?.id
                        })
                        .eq('lead_id', followUp.lead_id)
                        .eq('completed', false)
                        .is('cancelled_at', null)
                        .gte('date', todayStartIso)
                        .lte('date', todayEndIso)
                        .or(`action_type.neq.meeting,date.lte.${nowIso}`)
                        .neq('id', data.id);

                    // 2) If explicitly rescheduling a specific follow-up (including a future meeting), cancel it cleanly
                    if (options?.replaceFollowUpId && options.replaceFollowUpId !== data.id) {
                        await supabase
                            .from('follow_ups')
                            .update({
                                cancelled_at: nowIso,
                                cancelled_reason: 'rescheduled',
                            })
                            .eq('id', options.replaceFollowUpId)
                            .eq('lead_id', followUp.lead_id)
                            .eq('completed', false)
                            .is('cancelled_at', null)
                            .gte('date', todayStartIso);
                    }

                    // 3) For commercial follow-ups (non-meeting), cancel any older pending FUTURE
                    //    non-meeting follow-ups (> todayEndIso) so the lead has a single authoritative
                    //    next commercial follow-up instead of duplicate future rows.
                    if (options?.supersedePendingFuture !== false && effectiveActionType !== 'meeting') {
                        await supabase
                            .from('follow_ups')
                            .update({
                                cancelled_at: nowIso,
                                cancelled_reason: 'rescheduled',
                            })
                            .eq('lead_id', followUp.lead_id)
                            .eq('completed', false)
                            .is('cancelled_at', null)
                            .gt('date', todayEndIso)
                            .neq('action_type', 'meeting')
                            .neq('id', data.id);
                    }
                } catch (prevErr) {
                    console.warn('Non-fatal: could not auto-complete/supersede follow-ups:', prevErr);
                }

                // Update lead with the new follow-up date, assignee, and last_follow_up_at
                try {
                    await supabase
                        .from('leads')
                        .update({
                            next_followup_date: followUp.date,
                            next_followup_assignee: resolvedAssignee,
                            ...(resolvedAssignee ? { assigned_to: resolvedAssignee } : {}),
                            last_follow_up_at: nowIso,
                        })
                        .eq('id', followUp.lead_id);
                } catch (leadUpdErr) {
                    console.warn('Non-fatal: could not update lead next_followup_date:', leadUpdErr);
                }
            }

            // Also set first_follow_up_at if this is the very first follow-up for this lead
            try {
                const { data: leadData } = await supabase
                    .from('leads')
                    .select('first_follow_up_at')
                    .eq('id', followUp.lead_id)
                    .single();

                if (!leadData?.first_follow_up_at) {
                    await supabase
                        .from('leads')
                        .update({ first_follow_up_at: nowIso })
                        .eq('id', followUp.lead_id);
                }
            } catch (firstErr) {
                console.warn('Non-fatal: could not set first_follow_up_at on lead:', firstErr);
            }
        }

        return data as FollowUp;
    },

    /**
     * Recomputes and synchronizes `leads.next_followup_date` & `next_followup_assignee`
     * from the lead's remaining open, non-cancelled follow_ups (e.g. after completing
     * or deleting a follow-up from the Calendar).
     */
    async syncLeadNextFollowUp(leadId: string, companyId?: string | null) {
        if (!leadId) return;
        try {
            const resolvedCompanyId = companyId || await this.getActiveCompanyId();
            const companyTimezone = await resolveCompanyTimezone(resolvedCompanyId || undefined);
            const { startIso: todayStartIso } = getTodayBoundsUtc(companyTimezone, new Date());

            const { data: openRows } = await supabase
                .from('follow_ups')
                .select('id, date, notes, assigned_to, completed, cancelled_at')
                .eq('lead_id', leadId)
                .eq('completed', false)
                .is('cancelled_at', null)
                .order('date', { ascending: true });

            const validOpen = ((openRows || []) as any[]).filter(
                (r) => r?.date && !isAutoWhatsAppCampaignFollowUp(r.notes)
            );
            const nextUpcoming = validOpen.find((r) => String(r.date) >= todayStartIso);
            const chosen = nextUpcoming || (validOpen.length > 0 ? validOpen[validOpen.length - 1] : null);

            await supabase
                .from('leads')
                .update({
                    next_followup_date: chosen?.date || null,
                    next_followup_assignee: chosen?.assigned_to || null,
                })
                .eq('id', leadId);
        } catch (syncErr) {
            console.warn('Non-fatal: could not sync lead next_followup_date:', syncErr);
        }
    },

    // Get active team members for assignee dropdown
    async getTeamMembers() {
        const companyId = await this.getActiveCompanyId();

        if (!companyId) return [];

        const { data, error } = await supabase
            .from('profiles')
            .select('id, email, role, full_name, avatar_url, is_active')
            .eq('company_id', companyId)
            .neq('is_active', false);

        if (error) throw error;
        return data;
    },

    // ─── Phase 1: Ultra-fast calendar counts — NO JOINs ────────────────────────
    // Only fetches lightweight fields (id, date, action_type, completed, assigned_to)
    // Used to render count badges and action-type dots instantly while Phase 2 loads
    // ~10x faster than getCalendarFollowUps because it avoids JOIN to leads + profiles
    async getCalendarFastCounts(startDate: string, endDate: string, assignedTo?: string) {
        await this.purgeAutoCampaignFollowUps();
        const companyId = await this.getActiveCompanyId();
        let query = supabase
            .from('follow_ups')
            .select('id, date, action_type, completed, assigned_to, notes')
            .gte('date', startDate)
            .lte('date', endDate)
            .order('date', { ascending: false })
            .limit(2000);

        if (companyId) query = query.eq('company_id', companyId);
        if (assignedTo) query = query.eq('assigned_to', assignedTo);

        const { data, error } = await query;
        if (error) throw error;
        return ((data || []) as any[])
            .filter(item => !isAutoWhatsAppCampaignFollowUp(item.notes)) as Array<{
            id: string;
            date: string;
            action_type: string;
            completed: boolean;
            assigned_to: string | null;
            lead_id: string | null;
        }>;
    },

    // ─── Phase 2: Full calendar data with JOINs ─────────────────────────────────
    // Get follow-ups for Calendar view — windowed date range query
    // Uses idx_follow_ups_company_id_date index for fast lookup
    // Only loads events for the visible months (not all 1,100+ records)
    async getCalendarFollowUps(startDate?: string, endDate?: string, assignedTo?: string) {
        await this.purgeAutoCampaignFollowUps();
        // Default: 1 month back + 2 months forward from today
        const defaultStart = new Date();
        defaultStart.setMonth(defaultStart.getMonth() - 1);
        defaultStart.setDate(1);

        const defaultEnd = new Date();
        defaultEnd.setMonth(defaultEnd.getMonth() + 2);
        defaultEnd.setDate(0); // Last day of month+1

        const from = startDate ?? defaultStart.toISOString();
        const to = endDate ?? defaultEnd.toISOString();

        const companyId = await this.getActiveCompanyId();

        let followUpsQuery = supabase
            .from('follow_ups')
            .select(`
                id, lead_id, date, created_at, notes, action_type, assigned_to,
                completed, completed_at, cancelled_at, cancelled_reason,
                lead:leads(id, name, company_name, phone, email, status, assigned_to)
            `)
            .is('cancelled_at', null)
            .gte('date', from)
            .lte('date', to)
            .order('date', { ascending: false })
            .limit(2000); // Reduced from 5000 — a month window never exceeds this

        if (companyId) {
            followUpsQuery = followUpsQuery.eq('company_id', companyId);
        }

        // ─── Parallel fetch — follow_ups + profiles run simultaneously ──────────
        // Profiles is tiny (team members only, filtered by RLS automatically).
        // Fetching all of them in parallel is faster than waiting for follow_ups
        // to complete first, extracting IDs, then doing a second sequential query.
        let profilesQuery = supabase.from('profiles').select('id, full_name, avatar_url');
        if (companyId) {
            profilesQuery = profilesQuery.eq('company_id', companyId);
        }

        const [followUpsResult, profilesResult] = await Promise.all([
            followUpsQuery,
            profilesQuery
        ]);

        if (followUpsResult.error) throw followUpsResult.error;

        const followUps = filterActiveCalendarFollowUps(
            (followUpsResult.data || []).filter(item => !isAutoWhatsAppCampaignFollowUp(item.notes)) as any[]
        );
        const profilesMap = new Map<string, { id: string; full_name: string | null; avatar_url: string | null }>();

        if (profilesResult.data) {
            profilesResult.data.forEach(p => profilesMap.set(p.id, p));
        }

        const mapped = followUps.map(item => {
            const effectiveAssignedTo = (item.lead as any)?.assigned_to || item.assigned_to || null;
            return {
                id: item.id,
                lead_id: item.lead_id || (item.lead as any)?.id || null,
                date: item.date,
                created_at: item.created_at || null,
                notes: item.notes,
                action_type: item.action_type,
                assigned_to: effectiveAssignedTo,
                completed: item.completed,
                completed_at: item.completed_at,
                lead: item.lead,
                assigned_profile: effectiveAssignedTo ? (profilesMap.get(effectiveAssignedTo) || null) : null
            };
        });

        const filteredMapped = assignedTo
            ? mapped.filter(ev => ev.assigned_to === assignedTo)
            : mapped;

        return filteredMapped as unknown as Array<{
            id: string;
            lead_id: string | null;
            date: string;
            created_at: string | null;
            notes: string | null;
            action_type: string;
            assigned_to: string | null;
            completed: boolean;
            completed_at: string | null;
            lead: {
                id: string;
                name: string;
                company_name: string | null;
                phone: string | null;
                email: string | null;
                status: string;
            } | null;
            assigned_profile: {
                id: string;
                full_name: string | null;
                avatar_url: string | null;
            } | null;
        }>;

    },

    // Mark a follow-up as completed (quick action from Calendar) and sync lead's next_followup_date
    async markFollowUpCompleted(followUpId: string, completed: boolean) {
        const { data: { user } } = await supabase.auth.getUser();
        const nowIso = new Date().toISOString();
        const updates: any = {
            completed,
            completed_at: completed ? nowIso : null,
            completed_by: completed ? user?.id : null,
        };
        const { data: row, error } = await supabase
            .from('follow_ups')
            .update(updates)
            .eq('id', followUpId)
            .select('lead_id, company_id')
            .maybeSingle();
        if (error) throw error;

        if (row?.lead_id) {
            if (completed) {
                await supabase
                    .from('leads')
                    .update({ last_follow_up_at: nowIso })
                    .eq('id', row.lead_id)
                    .then(() => {});
            }
            await this.syncLeadNextFollowUp(row.lead_id, row.company_id);
        }
    },

    // Delete a follow-up by ID and sync lead's next_followup_date
    async deleteFollowUp(followUpId: string) {
        const { data: existing } = await supabase
            .from('follow_ups')
            .select('lead_id, company_id')
            .eq('id', followUpId)
            .maybeSingle();
        const { error } = await supabase
            .from('follow_ups')
            .delete()
            .eq('id', followUpId);
        if (error) throw error;

        if (existing?.lead_id) {
            await this.syncLeadNextFollowUp(existing.lead_id, existing.company_id);
        }
    },

    // Get chat messages for a lead
    async getLeadMessages(leadId: string) {
        // 1. Get conversations for this lead
        const { data: conversations } = await supabase
            .from('marketing_conversations')
            .select('id, channel')
            .eq('lead_id', leadId);

        if (!conversations || conversations.length === 0) return [];

        const conversationIds = conversations.map(c => c.id);

        // 2. Get messages
        const { data: messages, error } = await supabase
            .from('marketing_messages')
            .select('*')
            .in('conversation_id', conversationIds)
            .order('created_at', { ascending: false });

        if (error) {
            logger.error('Error fetching messages', error, { action: 'getLeadMessages', leadId });
            return [];
        }

        // Enrich with channel info
        return messages.map(msg => ({
            ...msg,
            channel: conversations.find(c => c.id === msg.conversation_id)?.channel || 'unknown'
        }));
    },

    // ─── Create a Google Calendar event with optional Meet link ──────────────
    // Called by GoogleMeetScheduler after creating the CRM follow-up.
    // The edge function handles token refresh and Google API auth automatically.
    async createGoogleMeeting(params: {
        integrationId: string;
        followUpId?: string;
        title: string;
        description: string;
        start: string;
        end: string;
        attendees: string[];
        addMeetLink: boolean;
        sendInvites: boolean;
        timezone?: string;
    }): Promise<{ meet_link: string | null; html_link: string; google_event_id: string }> {
        const { data, error } = await supabase.functions.invoke('google-calendar-sync', {
            body: {
                action: 'create_event',
                integration_id: params.integrationId,
                event: {
                    title: params.title,
                    description: params.description,
                    start: params.start,
                    end: params.end,
                    attendees: params.attendees,
                    add_meet_link: params.addMeetLink,
                    send_invites: params.sendInvites,
                    follow_up_id: params.followUpId,
                    timezone: params.timezone || 'America/El_Salvador',
                },
            },
        });

        if (error) throw new Error(error.message || 'Error calling google-calendar-sync');
        if (!data?.success) throw new Error(data?.error || 'Failed to create Google Calendar event');

        return {
            meet_link: data.meet_link ?? null,
            html_link: data.html_link,
            google_event_id: data.google_event_id,
        };
    },
};

