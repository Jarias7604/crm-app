-- =============================================================================
-- Dynamic Multi-Tenant Specialist Identity (WhatsApp Persona Name)
-- Zero hardcoded brand/bot names: each SaaS tenant configures how their
-- specialist introduces themselves on WhatsApp (e.g., "Ari" for Arias Defense),
-- never exposing "Calificador IA", "Asistente IA" or "bot" to end clients.
-- =============================================================================

ALTER TABLE public.lead_qualifier_configs
    ADD COLUMN IF NOT EXISTS assistant_name text NOT NULL DEFAULT 'Ari',
    ADD COLUMN IF NOT EXISTS assistant_role_title text NOT NULL DEFAULT 'especialista de atención';

ALTER TABLE public.support_ai_configs
    ADD COLUMN IF NOT EXISTS assistant_name text NOT NULL DEFAULT 'Ari';
