import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  Cloud,
  Coins,
  ExternalLink,
  Gauge,
  Loader2,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';
import Switch from '../ui/Switch';
import { ModernSelect } from './ModernSelect';
import {
  creativeAgentService,
  type CreativeOverviewResponse,
  type CreativePermissionKey,
  type CreativePlanTier,
  type SuperAdminTenantQuotaRow,
} from '../../services/creativeAgentService';

interface QuotaAndAccessTabProps {
  overview: CreativeOverviewResponse;
  onRefresh: () => Promise<void>;
}

const PLAN_PRESETS: Record<CreativePlanTier, { credits: number; label: string }> = {
  starter: { credits: 60, label: 'Starter (60 cr.)' },
  pro: { credits: 200, label: 'Pro (200 cr.)' },
  enterprise: { credits: 500, label: 'Enterprise (500 cr.)' },
  custom: { credits: 100, label: 'Personalizado' },
  unlimited: { credits: 0, label: 'Ilimitado (Interno)' },
};

export function QuotaAndAccessTab({ overview, onRefresh }: QuotaAndAccessTabProps) {
  const { viewer, quota, team_members, ledger, super_admin_overview } = overview;
  const qEval = quota.evaluation;

  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);
  const [savingTenantId, setSavingTenantId] = useState<string | null>(null);
  const [tenantDrafts, setTenantDrafts] = useState<
    Record<string, { enabled: boolean; planTier: CreativePlanTier; limit: number; bonus: number }>
  >({});

  // Dynamic Super-Admin Cloud Budget Guard state ($5, $10, $20, $50, or custom)
  const cloudBudget = super_admin_overview?.cloud_budget || null;
  const [capUsdDraft, setCapUsdDraft] = useState<number>(cloudBudget?.monthly_cloud_cap_usd ?? 5);
  const [warnPctDraft, setWarnPctDraft] = useState<number>(cloudBudget?.warning_threshold_pct ?? 80);
  const [hardStopDraft, setHardStopDraft] = useState<boolean>(cloudBudget?.hard_stop_enabled !== false);
  const [emailAlertsDraft, setEmailAlertsDraft] = useState<boolean>(cloudBudget?.email_alerts_enabled !== false);
  const [alertEmailDraft, setAlertEmailDraft] = useState<string>(cloudBudget?.alert_email || '');
  const [savingBudget, setSavingBudget] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);

  useEffect(() => {
    if (!cloudBudget) return;
    setCapUsdDraft(Number(cloudBudget.monthly_cloud_cap_usd ?? 5));
    setWarnPctDraft(Number(cloudBudget.warning_threshold_pct ?? 80));
    setHardStopDraft(cloudBudget.hard_stop_enabled !== false);
    setEmailAlertsDraft(cloudBudget.email_alerts_enabled !== false);
    setAlertEmailDraft(cloudBudget.alert_email || '');
  }, [
    cloudBudget?.monthly_cloud_cap_usd,
    cloudBudget?.warning_threshold_pct,
    cloudBudget?.hard_stop_enabled,
    cloudBudget?.email_alerts_enabled,
    cloudBudget?.alert_email,
  ]);

  const handleSaveCloudBudget = async (sendTest = false) => {
    const cleanAlertEmail = alertEmailDraft.trim();
    if (sendTest && !cleanAlertEmail) {
      toast.error('Ingresa un correo de alarmas antes de enviar una prueba.');
      return;
    }
    if (sendTest) setTestingAlert(true);
    else setSavingBudget(true);
    try {
      const res = await creativeAgentService.adminSaveCloudBudget({
        monthlyCloudCapUsd: Math.max(1, Number(capUsdDraft) || 5),
        warningThresholdPct: Math.max(50, Math.min(95, Number(warnPctDraft) || 80)),
        hardStopEnabled: hardStopDraft,
        emailAlertsEnabled: emailAlertsDraft,
        alertEmail: cleanAlertEmail,
        sendTestAlert: sendTest,
      });
      if (sendTest) {
        if (res.test_alert_sent) {
          toast.success(`Alarma de prueba enviada a ${cleanAlertEmail}`);
        } else {
          toast.error('Límites guardados, pero Resend no confirmó el envío de prueba.');
        }
      } else {
        toast.success(`Tope mensual de nube actualizado a $${Number(capUsdDraft).toFixed(2)} USD`);
      }
      await onRefresh();
    } catch (e: any) {
      toast.error(e?.message || 'Error guardando límites de nube');
    } finally {
      setSavingBudget(false);
      setTestingAlert(false);
    }
  };

  const nonSuperEnabledCount = team_members.filter(
    (m) => m.role !== 'super_admin' && Boolean(m.permissions?.['creative_agent.view']),
  ).length;

  const barColor =
    qEval.level === 'exceeded' || qEval.level === 'critical'
      ? 'bg-rose-500'
      : qEval.level === 'warning'
        ? 'bg-amber-500'
        : 'bg-[#0176D3]';

  const handleToggleMember = async (
    memberId: string,
    key: CreativePermissionKey,
    nextVal: boolean,
  ) => {
    setSavingMemberId(`${memberId}:${key}`);
    try {
      await creativeAgentService.toggleMemberAccess(overview.company.id, memberId, { [key]: nextVal });
      toast.success('Permiso actualizado y sincronizado con Roles y Permisos');
      await onRefresh();
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo actualizar el permiso');
    } finally {
      setSavingMemberId(null);
    }
  };

  const getTenantDraft = (t: SuperAdminTenantQuotaRow) =>
    tenantDrafts[t.company_id] || {
      enabled: t.creative_agent_enabled,
      planTier: t.is_unlimited ? 'unlimited' : t.plan_tier,
      limit: t.monthly_credits_limit,
      bonus: t.bonus_credits,
    };

  const handleSaveTenantQuota = async (t: SuperAdminTenantQuotaRow) => {
    const draft = getTenantDraft(t);
    setSavingTenantId(t.company_id);
    try {
      await creativeAgentService.adminSetCompanyQuota({
        targetCompanyId: t.company_id,
        planTier: draft.planTier,
        monthlyCreditsLimit: draft.planTier === 'unlimited' ? 0 : draft.limit,
        bonusCredits: draft.bonus,
        isUnlimited: draft.planTier === 'unlimited',
        enableModule: draft.enabled,
      });
      toast.success(`Licencia y cuota guardadas para ${t.company_name}`);
      await onRefresh();
    } catch (e: any) {
      toast.error(e?.message || 'Error actualizando cuota de la empresa');
    } finally {
      setSavingTenantId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Credit Consumption Card (Tenant-safe view) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/90 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] flex items-center justify-center text-[#0176D3]">
                <Gauge className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-[#032D60]">Consumo Mensual de Créditos Creativos</h3>
                  <SecurityHelpTip
                    align="left"
                    title="Cómo funcionan los Créditos Creativos"
                    text="Cada pieza descuenta créditos de forma atómica en el servidor antes de generarse. Si ocurre un error técnico, los créditos se reembolsan automáticamente."
                    bullets={[
                      'Análisis / Copy IA = 1 crédito',
                      'Flyer 4:5 HD = 2 créditos',
                      'Carrusel (4 láminas) = 5 créditos',
                      'Reel 9:16 HD (30 s) = 10 créditos',
                    ]}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  {qEval.isUnlimited
                    ? 'Plan Interno Ilimitado (Super Admin) — sin bloqueo de cuota.'
                    : `Cuota asignada a ${overview.company.name}. Bloqueo automático al 100% para proteger costos.`}
                </p>
              </div>
            </div>

            <span
              className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                qEval.isUnlimited
                  ? 'bg-[#EEF5FC] text-[#0176D3] border-[#C6DEF7]'
                  : qEval.level === 'exceeded'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : qEval.level === 'warning' || qEval.level === 'critical'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {qEval.isUnlimited ? 'Ilimitado' : `${qEval.used} / ${qEval.totalLimit} créditos (${qEval.pctUsed}%)`}
            </span>
          </div>

          {!qEval.isUnlimited && (
            <div className="space-y-2">
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                  style={{ width: `${Math.min(100, qEval.pctUsed)}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500">
                <span>
                  Disponibles este mes: <strong className="text-slate-800">{qEval.remaining} créditos</strong> (≈{' '}
                  {qEval.equivalents.flyers} Flyers ó {qEval.equivalents.reels} Reels)
                </span>
                {quota.reset_at && (
                  <span>Reinicio: {new Date(quota.reset_at).toLocaleDateString('es-SV')}</span>
                )}
              </div>
            </div>
          )}

          {/* Weight table */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            {(['brief_copy', 'flyer_4_5', 'carousel_4_5', 'reel_9_16'] as const).map((fmt) => {
              const spec = overview.credit_costs[fmt];
              return (
                <div key={fmt} className="rounded-xl bg-[#F8FAFC] border border-slate-200/70 px-3 py-2.5">
                  <p className="text-[10.5px] font-semibold text-slate-500 truncate">{spec.label}</p>
                  <p className="text-sm font-black text-[#032D60] mt-0.5">
                    {spec.credits} <span className="text-[10.5px] font-semibold text-slate-500">cr.</span>
                  </p>
                  <p className="text-[10px] text-slate-400">{spec.dimensions}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Ledger */}
        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-bold text-[#032D60]">Bitácora de consumo</h4>
            <span className="text-[10px] font-semibold text-slate-400">Últimos {ledger.length} mov.</span>
          </div>
          {ledger.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 text-slate-400">
              <Coins className="w-6 h-6 mb-1.5 opacity-40" />
              <p className="text-[11px] font-medium">Aún no hay consumo registrado este mes.</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {ledger.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-100 text-[11px]"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">
                      {item.metadata?.topic || item.action_type}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {new Date(item.created_at).toLocaleString('es-SV', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <span
                    className={`font-bold shrink-0 ${
                      item.credits_delta < 0 ? 'text-emerald-600' : 'text-[#032D60]'
                    }`}
                  >
                    {item.credits_delta < 0 ? `+${Math.abs(item.credits_delta)}` : `-${item.credits_delta}`} cr.
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. Fast RBAC User Access Matrix (Solo Jimmy hoy -> 1 clic para Patricia / Grecia) */}
      {viewer.can_admin && (
        <div
          data-testid="creative-agent-rbac-panel"
          className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] flex items-center justify-center text-[#0176D3]">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-[#032D60]">Control de Accesos del Equipo (Roles y Permisos)</h3>
                  <SecurityHelpTip
                    align="left"
                    title="Seguridad estricta por usuario"
                    text="Por defecto nadie de tu equipo tiene acceso a Creative Agent (solo Super Admin). Cuando quieras habilitar a Patricia, Grecia u otro colaborador, enciende aquí su interruptor."
                    bullets={[
                      'Ver: acceso de solo lectura a la galería y radar',
                      'Generar: puede crear Flyers, Carruseles o Reels (consume créditos)',
                      'Publicar: puede enviar a Planning o Meta ($0 extra)',
                      'Admin: edita Brand Kits y Piloto Automático',
                    ]}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  {nonSuperEnabledCount === 0
                    ? 'Acceso restringido: actualmente solo Super Admin puede ver y operar Creative Agent.'
                    : `${nonSuperEnabledCount} colaborador(es) adicional(es) con acceso habilitado en esta empresa.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {nonSuperEnabledCount === 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold">
                  <Lock className="w-3 h-3" /> Solo Super Admin
                </span>
              )}
              <Link
                to="/company/permissions"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0176D3] text-[11px] font-semibold text-slate-700"
              >
                Roles y Permisos <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 text-[10.5px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3 font-bold">Colaborador</th>
                  <th className="px-3 py-3 font-bold text-center">Ver</th>
                  <th className="px-3 py-3 font-bold text-center">Generar</th>
                  <th className="px-3 py-3 font-bold text-center">Publicar</th>
                  <th className="px-3 py-3 font-bold text-center">Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {team_members.map((m) => {
                  const isSuper = m.role === 'super_admin';
                  const p = m.permissions || {};
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#EEF5FC] text-[#0176D3] font-bold text-xs flex items-center justify-center shrink-0">
                            {(m.full_name || m.email || 'U')[0].toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{m.full_name || m.email}</p>
                            <p className="text-[10.5px] text-slate-400 truncate">
                              {m.email} · {isSuper ? 'Super Admin' : m.role === 'company_admin' ? 'Admin Empresa' : 'Colaborador'}
                            </p>
                          </div>
                        </div>
                      </td>
                      {(['creative_agent.view', 'creative_agent.generate', 'creative_agent.publish', 'creative_agent.admin'] as CreativePermissionKey[]).map(
                        (permKey) => {
                          const checked = isSuper ? true : Boolean(p[permKey]);
                          const busy = savingMemberId === `${m.id}:${permKey}`;
                          return (
                            <td key={permKey} className="px-3 py-3 text-center">
                              {isSuper ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0176D3] bg-[#EEF5FC] px-2 py-0.5 rounded-full">
                                  <ShieldCheck className="w-3 h-3" /> Total
                                </span>
                              ) : (
                                <div className="inline-flex items-center justify-center">
                                  {busy ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-[#0176D3]" />
                                  ) : (
                                    <Switch
                                      checked={checked}
                                      onChange={(val) => handleToggleMember(m.id, permKey, val)}
                                    />
                                  )}
                                </div>
                              )}
                            </td>
                          );
                        },
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. PRIVATE SUPER ADMIN PANEL (ONLY Jimmy — NEVER visible to other company admins!) */}
      {viewer.is_super_admin && super_admin_overview && (
        <div
          data-testid="creative-agent-super-admin-panel"
          className="space-y-4 rounded-2xl border-2 border-[#C6DEF7] bg-gradient-to-b from-[#EEF5FC]/60 to-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#032D60] text-white flex items-center justify-center">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-[#032D60]">
                    Consola Privada SaaS · Precios y Cuotas por Empresa
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#032D60] text-white text-[9.5px] font-bold uppercase tracking-wider">
                    Solo Super Admin
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Esta sección es invisible para los administradores de empresas clientes. Controla licencias, límites de créditos y rentabilidad real.
                </p>
              </div>
            </div>
          </div>

          {/* Dynamic Cloud Run & AI FinOps Guardrail (Solo Super Admin — $5 / $10 / $20 / custom) */}
          {cloudBudget && (
            <div
              data-testid="creative-agent-cloud-budget-panel"
              className="rounded-2xl bg-white border border-slate-200 p-4 space-y-4 shadow-2xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                      cloudBudget.evaluation.status === 'hard_stopped'
                        ? 'bg-rose-50 border-rose-200 text-rose-600'
                        : cloudBudget.evaluation.status === 'warning'
                          ? 'bg-amber-50 border-amber-200 text-amber-600'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    }`}
                  >
                    {cloudBudget.evaluation.status === 'hard_stopped' ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <Cloud className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-black text-[#032D60]">
                        Control Financiero de Nube (Google Cloud Run + IA)
                      </h4>
                      <SecurityHelpTip
                        align="left"
                        title="Doble protección de presupuesto"
                        text="Google Cloud avisa por correo al 50%, 80% y 100%, pero NO frena solo los cobros. Este candado en tu CRM sí pausa automáticamente nuevos renders de video al llegar al 100% de tu tope dinámico ($5, $10, $20, etc.) y te manda alarma por correo."
                        bullets={[
                          'Durante tus 90 días gratis ($300 crédito), Google NO cobra tu tarjeta.',
                          '~$0.025 USD por Reel 9:16 real después de la capa gratuita ($5 ≈ 200 Reels/mes).',
                          'Sube o baja el tope al instante según crezcan tus clientes SaaS.',
                        ]}
                      />
                    </div>
                    <p className="text-[10.5px] text-slate-500">
                      Proyecto <code>{cloudBudget.gcp_project_id}</code> · Tope dinámico editable al instante + alarma por correo
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold border ${
                      cloudBudget.evaluation.trialActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {cloudBudget.evaluation.trialActive
                      ? `Prueba gratis: ${cloudBudget.evaluation.trialDaysRemaining} días ($${cloudBudget.evaluation.trialCreditsUsd.toFixed(0)} crédito)`
                      : 'Modo Facturación Activa'}
                  </span>
                  <a
                    href={`https://console.cloud.google.com/billing/${cloudBudget.gcp_billing_account_id}/budgets`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-slate-200 hover:border-[#0176D3] text-[10.5px] font-semibold text-slate-700 bg-[#F8FAFC]"
                  >
                    Presupuesto Google Cloud <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Live Monthly Spend Gauge */}
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#032D60]">
                    Gasto estimado del mes:{' '}
                    <span className="text-sm font-black text-[#0176D3]">
                      ${cloudBudget.evaluation.usedTotalUsd.toFixed(2)}
                    </span>{' '}
                    / ${cloudBudget.evaluation.monthlyCapUsd.toFixed(2)} USD ({cloudBudget.evaluation.pctUsed}%)
                  </span>
                  <span className="text-[11px] font-semibold text-slate-600">
                    {cloudBudget.evaluation.reelsRenderedThisMonth} Reels Cloud Run (~${cloudBudget.evaluation.usedCloudRunUsd.toFixed(2)}) · IA (~${cloudBudget.evaluation.usedAiUsd.toFixed(2)}) ·{' '}
                    <strong className="text-emerald-700">
                      ≈ {cloudBudget.evaluation.estReelsRemainingUnderCap} Reels restantes bajo tu tope
                    </strong>
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      cloudBudget.evaluation.status === 'hard_stopped'
                        ? 'bg-rose-600'
                        : cloudBudget.evaluation.status === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, cloudBudget.evaluation.pctUsed)}%` }}
                  />
                </div>
                {cloudBudget.evaluation.status === 'hard_stopped' && cloudBudget.evaluation.hardStopEnabled && (
                  <p className="text-[11px] font-bold text-rose-700">
                    Candado 100% activado: los nuevos renders de video en Cloud Run están pausados. Sube tu tope abajo (ej. $10 o $20) y presiona Guardar para reactivarlos al instante.
                  </p>
                )}
              </div>

              {/* Dynamic Cap Presets ($5 / $10 / $20 / $50 / $100) + Custom Controls */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
                <div className="md:col-span-5 space-y-1.5">
                  <label className="block text-[11px] font-bold text-[#032D60]">
                    Tope mensual dinámico (USD)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[5, 10, 20, 50, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCapUsdDraft(preset)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                          Number(capUsdDraft) === preset
                            ? 'bg-[#0176D3] text-white border-[#0176D3]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#0176D3]'
                        }`}
                      >
                        ${preset}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      step={1}
                      value={capUsdDraft}
                      onChange={(e) => setCapUsdDraft(Math.max(1, Number(e.target.value) || 5))}
                      className="w-20 h-8 px-2 rounded-lg border border-slate-200 text-xs font-black text-[#032D60] text-center"
                    />
                  </div>
                </div>

                <div className="md:col-span-2 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">Avisar al (%)</label>
                  <input
                    type="number"
                    min={50}
                    max={95}
                    value={warnPctDraft}
                    onChange={(e) => setWarnPctDraft(Math.max(50, Math.min(95, parseInt(e.target.value || '80', 10) || 80)))}
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-800"
                  />
                </div>

                <div className="md:col-span-5 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">Correo de alarmas</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="email"
                      value={alertEmailDraft}
                      onChange={(e) => setAlertEmailDraft(e.target.value)}
                      className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-4 text-[11px]">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <Switch checked={hardStopDraft} onChange={setHardStopDraft} />
                    Pausar Cloud Run automáticamente al 100%
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <Switch checked={emailAlertsDraft} onChange={setEmailAlertsDraft} />
                    Alarmas por correo ({warnPctDraft}% y 100%)
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={testingAlert || savingBudget}
                    onClick={() => handleSaveCloudBudget(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#0176D3] text-[#032D60] text-[11px] font-bold cursor-pointer disabled:opacity-60"
                  >
                    {testingAlert ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5 text-[#0176D3]" />}
                    Probar alarma
                  </button>
                  <button
                    type="button"
                    disabled={savingBudget || testingAlert}
                    onClick={() => handleSaveCloudBudget(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#032D60] hover:bg-[#022147] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                  >
                    {savingBudget ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Guardar límites (${Number(capUsdDraft || 5).toFixed(0)}/mes)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Private SaaS Pricing Guide (-20% LATAM/SV competitive tiers) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {super_admin_overview.pricing_guide.map((plan) => (
              <div key={plan.tier} className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#032D60]">{plan.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                    ~{plan.estGrossMarginPct}% margen
                  </span>
                </div>
                <p className="text-2xl font-black text-[#0176D3]">
                  {plan.tier === 'unlimited' ? 'Interno' : `$${plan.priceUsdMonthly}`}
                  {plan.tier !== 'unlimited' && (
                    <span className="text-xs font-semibold text-slate-400"> /mes</span>
                  )}
                </p>
                <p className="text-[11px] font-bold text-slate-700">
                  {plan.tier === 'unlimited' ? 'Créditos ilimitados' : `${plan.monthlyCredits} créditos / mes`}
                </p>
                <p className="text-[10.5px] text-slate-500 leading-snug">{plan.examplePack}</p>
                {plan.tier !== 'unlimited' && (
                  <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-100">
                    Costo prov. est.: ~${plan.estProviderCostUsd.toFixed(2)} USD/mes
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-white border border-slate-200/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 text-slate-700">
              <Sparkles className="w-3.5 h-3.5 text-[#0176D3]" />
              <span>
                <strong>Paquete de Recarga Extra sugerido:</strong> ${super_admin_overview.refill_pack.priceUsd} USD ={' '}
                <strong>+{super_admin_overview.refill_pack.credits} créditos</strong> (
                {super_admin_overview.refill_pack.examplePack} · costo aprox. $
                {super_admin_overview.refill_pack.estProviderCostUsd.toFixed(2)})
              </span>
            </div>
            <Link to="/admin/companies" className="font-bold text-[#0176D3] hover:underline">
              Abrir Admin → Empresas
            </Link>
          </div>

          {/* Multi-tenant quota enforcement table */}
          <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#032D60]" />
                <span className="text-xs font-bold text-[#032D60]">
                  Empresas del CRM ({super_admin_overview.tenants.length}) — Control de Licencia y Cuota
                </span>
              </div>
              <SecurityHelpTip
                title="Aislamiento SaaS por empresa"
                text="Apagar el switch bloquea por completo el módulo para esa empresa. El tope de créditos limita al Administrador cliente sin afectar tu acceso Super Admin."
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Empresa</th>
                    <th className="px-3 py-2.5 font-bold text-center">Módulo</th>
                    <th className="px-3 py-2.5 font-bold">Plan / Paquete</th>
                    <th className="px-3 py-2.5 font-bold">Límite cr.</th>
                    <th className="px-3 py-2.5 font-bold">Uso mes</th>
                    <th className="px-3 py-2.5 font-bold">Costo est.</th>
                    <th className="px-4 py-2.5 font-bold text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {super_admin_overview.tenants.map((t) => {
                    const draft = getTenantDraft(t);
                    const saving = savingTenantId === t.company_id;
                    return (
                      <tr key={t.company_id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5">
                          <p className="font-bold text-slate-900">{t.company_name}</p>
                          <p className="text-[10px] text-slate-400">
                            {t.planning_enabled ? 'Con Planning' : 'Sin Planning (Independiente)'} · {t.license_status}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <Switch
                            checked={draft.enabled}
                            onChange={(val) =>
                              setTenantDrafts((prev) => ({
                                ...prev,
                                [t.company_id]: { ...draft, enabled: val },
                              }))
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5 min-w-[175px]">
                          <ModernSelect
                            size="sm"
                            dropUp
                            value={draft.planTier}
                            onChange={(val) => {
                              const nextTier = val as CreativePlanTier;
                              setTenantDrafts((prev) => ({
                                ...prev,
                                [t.company_id]: {
                                  ...draft,
                                  planTier: nextTier,
                                  limit: nextTier === 'custom' ? draft.limit : PLAN_PRESETS[nextTier].credits,
                                },
                              }));
                            }}
                            options={Object.entries(PLAN_PRESETS).map(([k, v]) => ({
                              value: k,
                              label: v.label,
                              ...(k === 'pro' ? { badge: 'Popular', badgeTone: 'sky' as const } : {}),
                            }))}
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min={0}
                            disabled={draft.planTier === 'unlimited'}
                            value={draft.planTier === 'unlimited' ? 0 : draft.limit}
                            onChange={(e) =>
                              setTenantDrafts((prev) => ({
                                ...prev,
                                [t.company_id]: {
                                  ...draft,
                                  planTier: 'custom',
                                  limit: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                                },
                              }))
                            }
                            className="w-20 h-8 px-2 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-[11px]">
                          <span className="font-bold text-slate-800">{t.credits_used_this_month} cr.</span>
                          <span className="block text-[10px] text-slate-400">
                            {t.monthly_tokens_used.toLocaleString()} tok.
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] font-semibold text-emerald-700">
                          ${Number(t.monthly_estimated_cost_usd || 0).toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSaveTenantQuota(t)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                            Guardar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
