import { supabase } from '../../../../services/supabase';

export type SupportAiMode = 'off' | 'copilot' | 'auto';
export type SupportAiGroupScope = 'all_client_groups' | 'selected';
export type SupportAiEventStatus =
  | 'draft_ready'
  | 'auto_queued'
  | 'auto_sent'
  | 'needs_tech'
  | 'taken'
  | 'dismissed'
  | 'ignored';

export interface SupportAiMediaItem {
  storage_path?: string;
  url: string;
  file_name: string;
  mime: string;
  mediatype: 'image' | 'document' | 'video';
}

export interface SupportAiConfig {
  company_id: string;
  mode: SupportAiMode;
  assistant_name: string;
  confidence_threshold: number;
  group_scope: SupportAiGroupScope;
  selected_group_jids: string[];
  human_pause_minutes: number;
  auto_reply_delay_seconds: number;
  max_auto_replies_per_hour: number;
  alarm_sound_enabled: boolean;
  alarm_repeat_minutes: number;
  sla_minutes: number;
  sla_notify_user_ids: string[];
}

export interface SupportAiSolution {
  id: string;
  company_id: string;
  title: string;
  category: string;
  symptom_summary: string;
  symptom_keywords: string[];
  answer_text: string;
  media_items: SupportAiMediaItem[];
  auto_approved: boolean;
  is_active: boolean;
  usage_count: number;
  source_ticket_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportAiEvent {
  id: string;
  company_id: string;
  ticket_id: string;
  group_jid: string;
  group_name: string;
  trigger_wa_message_id?: string | null;
  trigger_sender_name: string;
  trigger_text: string;
  trigger_media_path?: string | null;
  status: SupportAiEventStatus;
  confidence: number;
  reason: string;
  escalation_kind?: string | null;
  matched_solution_id?: string | null;
  suggested_reply?: string | null;
  suggested_media: SupportAiMediaItem[];
  auto_send_after?: string | null;
  taken_by?: string | null;
  taken_by_name?: string | null;
  taken_at?: string | null;
  sla_notified_at?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface SupportAiGroupOption {
  jid: string;
  name: string;
}

export interface SupportAiTeamMember {
  id: string;
  full_name: string;
  email?: string;
  role: string;
  phone: string;
}

export interface SupportAiStateResponse {
  ok: boolean;
  is_admin: boolean;
  config: SupportAiConfig;
  solutions: SupportAiSolution[];
  events: SupportAiEvent[];
  groups: SupportAiGroupOption[];
  team: SupportAiTeamMember[];
  error?: string;
}

async function callSupportGroupAi<T = any>(payload: Record<string, any>): Promise<T> {
  const { data: sessionRes } = await supabase.auth.getSession();
  const token = sessionRes?.session?.access_token;
  if (!token) throw new Error('Sesión no iniciada');

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  const resp = await fetch(`${supabaseUrl}/functions/v1/support-group-ai`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(anonKey ? { apikey: anonKey } : {}),
    },
    body: JSON.stringify(payload),
  });

  const data = await resp.json().catch(() => ({ ok: false, error: `Error HTTP ${resp.status}` }));
  if (!resp.ok || data?.ok === false) {
    throw new Error(data?.error || `Error HTTP ${resp.status}`);
  }
  return data as T;
}

export async function fetchSupportAiState(companyId?: string): Promise<SupportAiStateResponse> {
  return await callSupportGroupAi<SupportAiStateResponse>({
    action: 'get_state',
    ...(companyId ? { company_id: companyId } : {}),
  });
}

export async function saveSupportAiConfig(
  patch: Partial<SupportAiConfig>,
  companyId?: string,
): Promise<SupportAiConfig> {
  const res = await callSupportGroupAi<{ ok: boolean; config: SupportAiConfig }>({
    action: 'save_config',
    config: patch,
    ...(companyId ? { company_id: companyId } : {}),
  });
  return res.config;
}

export async function saveSupportAiSolution(
  solution: {
    id?: string;
    title: string;
    category: string;
    symptom_summary: string;
    symptom_keywords: string[] | string;
    answer_text: string;
    media_items: SupportAiMediaItem[];
    auto_approved?: boolean;
    source_ticket_id?: string | null;
  },
  companyId?: string,
): Promise<SupportAiSolution> {
  const res = await callSupportGroupAi<{ ok: boolean; solution: SupportAiSolution }>({
    action: 'save_solution',
    solution,
    ...(companyId ? { company_id: companyId } : {}),
  });
  return res.solution;
}

export async function toggleSupportAiSolutionApproved(
  solutionId: string,
  autoApproved: boolean,
  companyId?: string,
): Promise<SupportAiSolution> {
  const res = await callSupportGroupAi<{ ok: boolean; solution: SupportAiSolution }>({
    action: 'toggle_solution_approved',
    solution_id: solutionId,
    auto_approved: autoApproved,
    ...(companyId ? { company_id: companyId } : {}),
  });
  return res.solution;
}

export async function deleteSupportAiSolution(solutionId: string, companyId?: string): Promise<void> {
  await callSupportGroupAi({
    action: 'delete_solution',
    solution_id: solutionId,
    ...(companyId ? { company_id: companyId } : {}),
  });
}

export async function uploadSupportSolutionMedia(
  file: File,
  companyId?: string,
): Promise<SupportAiMediaItem> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('El archivo debe pesar máximo 8 MB.');
  }
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
  const res = await callSupportGroupAi<{ ok: boolean; media: SupportAiMediaItem }>({
    action: 'upload_solution_media',
    base64,
    file_name: file.name,
    mime: file.type || 'image/png',
    ...(companyId ? { company_id: companyId } : {}),
  });
  return res.media;
}

export async function extractSolutionsFromHistory(
  companyId?: string,
): Promise<{ inserted: number; scanned_groups: number; message: string }> {
  return await callSupportGroupAi({
    action: 'extract_from_history',
    ...(companyId ? { company_id: companyId } : {}),
  });
}

export async function sendSupportAiDraft(
  eventId: string,
  replyText?: string,
  companyId?: string,
): Promise<{ ok: boolean; outbox_ids: string[] }> {
  return await callSupportGroupAi({
    action: 'send_draft',
    event_id: eventId,
    ...(typeof replyText === 'string' ? { reply_text: replyText } : {}),
    ...(companyId ? { company_id: companyId } : {}),
  });
}

export async function takeSupportAiCase(
  params: { eventId?: string; ticketId?: string },
  companyId?: string,
): Promise<{ ok: boolean; taken_by: string }> {
  return await callSupportGroupAi({
    action: 'take_case',
    ...(params.eventId ? { event_id: params.eventId } : {}),
    ...(params.ticketId ? { ticket_id: params.ticketId } : {}),
    ...(companyId ? { company_id: companyId } : {}),
  });
}

export async function dismissSupportAiEvent(eventId: string, companyId?: string): Promise<void> {
  await callSupportGroupAi({
    action: 'dismiss_event',
    event_id: eventId,
    ...(companyId ? { company_id: companyId } : {}),
  });
}
