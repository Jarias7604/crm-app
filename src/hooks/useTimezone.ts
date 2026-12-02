import { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';
import { DEFAULT_TIMEZONE } from '../utils/timezone';

const companyTimezoneCache = new Map<string, string>();

export function clearCompanyTimezoneCache(companyId?: string) {
    if (companyId) {
        companyTimezoneCache.delete(companyId);
    } else {
        companyTimezoneCache.clear();
    }
}

/**
 * Resolves and caches a company's IANA timezone for non-React service calls.
 * Falls back to DEFAULT_TIMEZONE if unavailable.
 */
export async function resolveCompanyTimezone(companyId?: string | null): Promise<string> {
    if (!companyId) return DEFAULT_TIMEZONE;
    const cached = companyTimezoneCache.get(companyId);
    if (cached) return cached;
    try {
        const { data } = await supabase
            .from('companies')
            .select('timezone')
            .eq('id', companyId)
            .single();
        const tz = data?.timezone || DEFAULT_TIMEZONE;
        companyTimezoneCache.set(companyId, tz);
        return tz;
    } catch {
        return DEFAULT_TIMEZONE;
    }
}

/**
 * Fetches and caches the IANA timezone for a given company.
 * Falls back to DEFAULT_TIMEZONE while loading or on error.
 *
 * Usage:
 *   const { timezone } = useTimezone(companyId);
 */
export function useTimezone(companyId: string | undefined | null): { timezone: string; loading: boolean } {
    const [timezone, setTimezone] = useState<string>(
        () => (companyId && companyTimezoneCache.get(companyId)) || DEFAULT_TIMEZONE
    );
    const [loading, setLoading] = useState<boolean>(
        () => Boolean(companyId && !companyTimezoneCache.has(companyId))
    );

    useEffect(() => {
        if (!companyId) {
            setLoading(false);
            return;
        }

        let cancelled = false;

        const fetchTimezone = async () => {
            try {
                const tz = await resolveCompanyTimezone(companyId);
                if (!cancelled && tz) {
                    setTimezone(tz);
                }
            } catch {
                // Use default timezone on error
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchTimezone();

        return () => { cancelled = true; };
    }, [companyId]);

    return { timezone, loading };
}
