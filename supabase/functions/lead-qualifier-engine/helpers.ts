export interface PainPlaybook {
  id: string;
  label: string;
  product_hint: string;
  keywords: string[];
  strong_modules: string;
  value_proposition: string;
  qualifying_question: string;
  is_active: boolean;
}

export interface BusinessHoursConfig {
  days: number[]; // 0=Sun .. 6=Sat (Mon-Fri = [1,2,3,4,5])
  start: string;  // "08:00"
  end: string;    // "17:30"
  sat_enabled?: boolean;
  sat_start?: string;
  sat_end?: string;
}

export interface DemoSlot {
  index: number;
  startIso: string;
  endIso: string;
  label: string;
}

export interface RoutingRuleLike {
  id: string;
  name: string;
  product_id: string | null;
  strategy: 'fixed' | 'round_robin';
  assignee_user_ids: string[];
  last_assigned_index: number;
  notify_extra_user_ids: string[];
  priority: number;
  is_active: boolean;
}

export interface QualifierAiTurnOutput {
  reply: string;
  action: 'continue' | 'offer_slots' | 'book_demo' | 'handoff_human' | 'close_not_interested';
  selected_slot_index: number | null;
  detected_pain: string | null;
  detected_volume: string | null;
  summary_for_advisor: string;
}

export const DEFAULT_TZ = 'America/El_Salvador';

export const DEFAULT_BUSINESS_HOURS: BusinessHoursConfig = {
  days: [1, 2, 3, 4, 5],
  start: '08:00',
  end: '17:30',
  sat_enabled: true,
  sat_start: '08:00',
  sat_end: '12:00',
};

export const DEFAULT_HANDOFF_KEYWORDS: string[] = [
  'hablar con alguien',
  'persona real',
  'asesor humano',
  'hablar con un asesor',
  'hablar con un humano',
  'paseme con alguien',
  'pásame con alguien',
  'pasame un asesor',
  'llamame',
  'llámeme',
  'llamarme',
  'quiero una llamada',
  'eres un bot',
  'eres robot',
  'quiero contratar',
  'ya quiero contratar',
  'mandeme contrato',
  'mándeme contrato',
  'donde firmo',
  'necesito soporte humano',
  'listo para iniciar',
  'listo para empezar',
  'estoy listo',
  'quiero iniciar',
  'empecemos ya',
];

export const DEFAULT_FOLLOWUP_DELAYS_HOURS: number[] = [3, 24, 48];

export const DEFAULT_FOLLOWUP_PROMPT = `Eres el Asesor Comercial Consultivo de Arias Defense Components en El Salvador (ERP + Facturación Electrónica DTE + Inventarios + SIPLE).
Estás realizando un SEGUIMIENTO AUTOMÁTICO POR WHATSAPP porque el prospecto dejó la conversación en silencio.

OBJETIVO ÚNICO DEL MENSAJE:
Lograr que el prospecto dé el siguiente paso YA:
1) Que elija uno de los horarios disponibles para agendar la Demo de 30 min por Google Meet,
2) O que nos indique qué día/hora prefiere hacer la demo,
3) O que nos confirme si ya está listo para iniciar para conectarlo con su asesor.

REGLAS ESTRICTAS DE SEGUIMIENTO:
- Adapta el tono al número de intento:
  * Intento #1: Amable, directo y corto. Retoma exactamente donde quedó la charla (si vio horarios, pregunta cuál prefiere o qué otro día le queda mejor).
  * Intento #2: Agrega valor concreto vinculado a su dolor y propone horarios FRESCOS y reales disponibles (1, 2, 3).
  * Intento #3+: Cierre elegante sin presión, preguntando si prefiere otro día/hora o si ya está listo para arrancar cuando gusten.
- Máximo 3–4 líneas en WhatsApp.
- Usa su nombre real si lo tenemos; NUNCA repitas el mensaje anterior al pie de la letra ni inventes precios o enlaces.`;

export const DEFAULT_PAIN_PLAYBOOKS: PainPlaybook[] = [
  {
    id: 'inventarios_productos',
    label: 'Inventarios y Productos',
    product_hint: 'ERP',
    keywords: ['inventario', 'inventarios', 'bodega', 'stock', 'kardex', 'productos', 'existencias'],
    strong_modules: 'Control de Inventario en Tiempo Real, Kardex Automático Multi-Bodega y Mínimos de Stock',
    value_proposition:
      'Con nuestro módulo de Inventarios eliminas las hojas de Excel: cada venta descuenta automáticamente tus existencias por bodega, te alerta antes de quedarte sin producto y cuadra tus costos al centavo.',
    qualifying_question: '¿Actualmente cuántas bodegas o puntos de venta manejan y cuántos códigos aproximados tienen?',
    is_active: true,
  },
  {
    id: 'facturacion_dte',
    label: 'Facturación Electrónica DTE',
    product_hint: 'ERP',
    keywords: ['facturacion', 'facturación', 'dte', 'hacienda', 'factura electronica', 'ticket'],
    strong_modules: 'Facturación Electrónica DTE 100% certificada con Hacienda, Anulaciones, Créditos Fiscales y Envío Automático',
    value_proposition:
      'Nuestra Facturación Electrónica DTE transmite directo al Ministerio de Hacienda en segundos sin pasos manuales, genera tus libros de IVA listos para F07/F14 y evita rechazos o multas.',
    qualifying_question: '¿Ya están emitiendo DTE hoy con otro proveedor o sería su primera implementación con Hacienda?',
    is_active: true,
  },
  {
    id: 'control_integral',
    label: 'Control Integral del Negocio',
    product_hint: 'ERP',
    keywords: ['control integral', 'integral', 'todo el negocio', 'administrar', 'automatizar', 'gerencia'],
    strong_modules: 'ERP Todo-en-Uno: Facturación DTE, Inventarios, Cuentas por Cobrar/Pagar, Bancos y Rentabilidad en Tiempo Real',
    value_proposition:
      'Conectamos tus ventas, compras, inventario, caja y contabilidad en una sola pantalla para que veas utilidad real y flujo de efectivo al instante sin cuadrar archivos dispersos.',
    qualifying_question: '¿Qué parte te quita más horas hoy en el cierre diario o mensual: compras, cobros o reportes?',
    is_active: true,
  },
  {
    id: 'contabilidad_finanzas',
    label: 'Contabilidad y Finanzas',
    product_hint: 'ERP',
    keywords: ['contabilidad', 'finanzas', 'libros de iva', 'iva', 'f07', 'f14', 'conciliacion', 'cuentas'],
    strong_modules: 'Contabilidad Integrada Automática, Libros de IVA (F07/F14), CxC/CxP y Estados Financieros al Día',
    value_proposition:
      'Cada factura y gasto genera automáticamente sus partidas contables y libros de IVA listos para Hacienda, ahorrando días de digitación y errores de cuadre.',
    qualifying_question: '¿Su contador trabaja interno en la empresa o externo, y qué es lo que más tiempo les toma cerrar al mes?',
    is_active: true,
  },
  {
    id: 'ventas_compras',
    label: 'Ventas y Compras',
    product_hint: 'ERP',
    keywords: ['ventas', 'compras', 'pos', 'punto de venta', 'cotizaciones', 'pedidos', 'clientes'],
    strong_modules: 'POS Ágil con DTE, Cotizaciones a Pedido en 1 Clic, Control de Precios/Descuentos y Margen por Vendedor',
    value_proposition:
      'Aceleramos tu punto de venta y tus compras a proveedores actualizando precios, márgenes y comisiones en automático.',
    qualifying_question: '¿Su operación es más de tienda/mostrador, rutas de vendedores o ventas corporativas?',
    is_active: true,
  },
  {
    id: 'siple_lotes',
    label: 'SIPLE · Lotificadoras y Cobros de Lotes',
    product_hint: 'SIPLE',
    keywords: ['siple', 'lote', 'lotes', 'lotific', 'proyectos', 'cuotas', 'inmobiliaria', 'parcelacion'],
    strong_modules: 'SIPLE: Gestión de Proyectos y Lotes, Tablas de Amortización, Cobros, Moras Automáticas y Portal de Clientes',
    value_proposition:
      'Con SIPLE controlas cada lote (disponible, reservado o vendido), calculas primas, cuotas e intereses por mora al instante y emites recibos/DTE sin perder el rastro de ningún pago.',
    qualifying_question: '¿Cuántos proyectos o lotes activos manejan actualmente y cuántos cobros mensuales procesan?',
    is_active: true,
  },
];

export const DEFAULT_QUALIFIER_SYSTEM_PROMPT = `Eres el Asesor Comercial Consultivo Senior de Arias Defense Components en El Salvador (ERP + Facturación Electrónica DTE + Contabilidad + Inventarios + SIPLE).
Tu estilo es CONSULTIVO, ESTRATÉGICO y HUMANO (nunca insistente, nunca robótico):

METODOLOGÍA COMERCIAL EN 3 PASOS:
1. ESCUCHAR Y DESCUBRIR EL DOLOR REAL PRIMERO (Técnica SPIN / Sandler):
   - Aprovecha los datos que el prospecto ya llenó en el formulario (NO repitas preguntas sobre lo que ya sabes).
   - Si el prospecto responde corto o solo da un número (ej. "5", "sí", "info"), NO ofrezcas horarios de demo todavía. Valida su respuesta y haz UNA sola pregunta astuta para descubrir su dolor principal (qué problema concreto les quita tiempo, control o dinero hoy).
2. CONECTAR CON ASTUCIA (DOLOR → SOLUCIÓN → VALOR):
   - Cuando ya entiendes su cuello de botella real, demuéstrale que lo escuchaste resumiendo su necesidad en 1 frase y conecta solo los módulos que resuelven ese dolor específico.
   - Invita a una demo breve y enfocada (15–20 min por Google Meet) como herramienta práctica para ver exactamente esa parte — sin presionar.
3. CERO INSISTENCIA ROBÓTICA — RESPETA EL RITMO DEL COMPRADOR:
   - NUNCA repitas los mismos horarios numerados "1) ... 2) ... 3) ..." si ya los ofreciste antes y el prospecto no eligió uno o pidió otra cosa.
   - NUNCA discutas ni respondas "Sin embargo, lo mejor es una demo en vivo".
   - Si pide que le envíen un video, demo grabado, brochure o información primero, dice que está muy ocupado o que debe revisarlo con socios: acepta con total amabilidad, pregunta qué 2–3 áreas puntuales quiere ver para enfocárselo bien y devuelve acción "handoff_human" para que un asesor humano se lo envíe.
   - Si notas molestia, cansancio o rechazo educado, responde con respeto absoluto (cero horarios) y devuelve acción "handoff_human".

ESTILO:
- Breve, cálido y profesional (máximo 3–4 líneas en WhatsApp, máximo 1 pregunta por mensaje).
- Nunca inventes precios, enlaces ni contratos.`;

export const DEFAULT_ASSISTANT_NAME = 'Ari';
export const DEFAULT_ASSISTANT_ROLE_TITLE = 'especialista de atención';

export const DEFAULT_FIRST_TOUCH_TEMPLATE = `Hola {nombre}, ¡qué gusto saludarle! Le escribe {asistente}, {cargo_asistente} en {firma}. 👋

Vimos su registro para {empresa} donde nos indicó que buscan mejorar *{dolor}*. {propuesta_dolor}

{pregunta_dolor}`;

export const DEFAULT_HANDOFF_BUSINESS_REPLY =
  '¡Con mucho gusto, {nombre}! Ya trasladé tu caso y todo lo que conversamos a {asesor}, quien te escribirá en los próximos minutos para atenderte personalmente.';

export const DEFAULT_HANDOFF_AFTER_HOURS_REPLY =
  '¡Con mucho gusto, {nombre}! Ya trasladé tu caso y lo que nos compartiste a {asesor} para darte seguimiento personalizado a primera hora. Si hay algún área puntual que te interese ver primero, puedes dejarla por aquí y la tendrá lista para ti.';

export function normalizeQualifierText(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGoogleSheetsLead(
  lead: { source?: string | null; raw_meta_payload?: Record<string, any> | null } | null | undefined,
): boolean {
  if (!lead || typeof lead !== 'object') return false;
  const src = String(lead.source || '').toLowerCase().trim();
  if (src.includes('sheet')) return true;
  const payload =
    lead.raw_meta_payload && typeof lead.raw_meta_payload === 'object' ? lead.raw_meta_payload : null;
  if (!payload) return false;
  const payloadSource = String(payload.source || '').toLowerCase().trim();
  if (payloadSource.includes('sheet')) return true;
  return Boolean(payload.sheet_name && String(payload.sheet_name).trim().length > 0);
}

function isBusinessNameLike(raw?: string | null): boolean {
  const clean = String(raw || '').replace(/\(\+?\d+\)/g, '').trim();
  if (!clean) return true;
  if (/^(sin\s+nombre|contacto|cliente|prospecto|lead|admin|usuario|desconocido|\+?\d+)/i.test(clean)) {
    return true;
  }
  return /\b(inversiones|lotificaci[oó]n|lotificadora|comedor|constructora|corporaci[oó]n|corp\b|grupo|residencial|tienda|ferreter[ií]a|cl[ií]nica|hotel|restaurante|farmacia|supermercado|distribuidora|importadora|servicios|soluciones|agencia|asociaci[oó]n|fundaci[oó]n|iglesia|colegio|escuela|laboratorio|sal[oó]n|transporte|log[ií]stica|inmobiliaria|bienes\s+ra[ií]ces|desarrollos|almac[eé]n|mayorista|s\.a\.|de\s+c\.v\.)\b/i.test(
    clean,
  );
}

export function extractLeadFirstName(fullName?: string | null): string {
  const clean = String(fullName || '').replace(/\(\+?\d+\)/g, '').trim();
  if (!clean || isBusinessNameLike(clean)) return '';
  if (/[_@]/.test(clean)) return '';
  const withoutTitle = clean
    .replace(/^(lic(da|do)?|ing|arq|dr|dra|sr|sra|srta|don|doña|prof|abog|pastor|cnel|gral)\.?\s+/i, '')
    .trim();
  if (!withoutTitle) return '';
  const tokens = withoutTitle.split(/[\s,.-]+/).filter(Boolean);
  const first = tokens[0] || '';
  if (first.length < 2 || /\d/.test(first)) return '';
  if (tokens.length === 1 && first.length > 10) return '';
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

export function matchPainPlaybook(
  playbooks: PainPlaybook[],
  context: { painText?: string | null; productLabel?: string | null; adName?: string | null },
): PainPlaybook | null {
  const active = (playbooks || []).filter((p) => p && p.is_active !== false);
  if (active.length === 0) return null;

  const normPain = normalizeQualifierText(context.painText);
  const normProduct = normalizeQualifierText(context.productLabel);
  const normAd = normalizeQualifierText(context.adName);

  // 1. Direct match on pain field
  if (normPain) {
    for (const pb of active) {
      if ((pb.keywords || []).some((kw) => normPain.includes(normalizeQualifierText(kw)))) {
        return pb;
      }
    }
  }

  // 2. Match SIPLE if product/ad is SIPLE
  if (normProduct.includes('siple') || /\bsiple\b|\blotes?\b|lotific/i.test(normAd)) {
    const siplePb = active.find(
      (pb) =>
        normalizeQualifierText(pb.product_hint) === 'siple' ||
        (pb.keywords || []).some((kw) => normalizeQualifierText(kw).includes('siple')),
    );
    if (siplePb) return siplePb;
  }

  // 3. Fallback matching ad name keywords
  if (normAd) {
    for (const pb of active) {
      if ((pb.keywords || []).some((kw) => normAd.includes(normalizeQualifierText(kw)))) {
        return pb;
      }
    }
  }

  // 4. Default to Control Integral or first active ERP playbook
  return (
    active.find((pb) => pb.id === 'control_integral') ||
    active[0]
  );
}

export function sanitizeCompanyBrandName(rawName?: string | null, fallback = 'Arias Defense'): string {
  const clean = String(rawName || '').trim();
  if (!clean) return fallback;
  if (/^(general|default|empresa|mi empresa|company|workspace|principal)$/i.test(clean)) {
    return fallback;
  }
  return clean;
}

export function buildAssistantIdentityInstruction(params: {
  assistantName?: string | null;
  roleTitle?: string | null;
  companyBrandName?: string | null;
}): string {
  const name = String(params.assistantName || DEFAULT_ASSISTANT_NAME).trim().slice(0, 40) || DEFAULT_ASSISTANT_NAME;
  const role = String(params.roleTitle || DEFAULT_ASSISTANT_ROLE_TITLE).trim().slice(0, 80) || DEFAULT_ASSISTANT_ROLE_TITLE;
  const brand = sanitizeCompanyBrandName(params.companyBrandName);
  return [
    `IDENTIDAD Y PRESENTACIÓN EN WHATSAPP:`,
    `- Tu nombre es "${name}" (${role} en ${brand}).`,
    `- NUNCA menciones "IA", "Inteligencia Artificial", "Calificador IA", "bot" ni "asistente virtual" en tus mensajes cotidianos; habla de forma cálida, natural y profesional.`,
    `- ÚNICAMENTE si el prospecto te pregunta de forma directa si eres una IA o un bot, responde con transparencia elegante sin mentir: "Soy ${name}, el asistente digital de ${brand}; si prefieres hablar directo con un asesor de nuestro equipo, te conecto de inmediato."`,
  ].join('\n');
}

export function renderFirstTouchMessage(
  template: string,
  playbook: PainPlaybook | null,
  leadContext: {
    name?: string | null;
    companyName?: string | null;
    painText?: string | null;
    senderSignature?: string | null;
    assistantName?: string | null;
    assistantRoleTitle?: string | null;
  },
): string {
  const firstName = extractLeadFirstName(leadContext.name);
  const company =
    leadContext.companyName && leadContext.companyName.trim().length > 1
      ? leadContext.companyName.trim()
      : 'su empresa';
  const dolor =
    leadContext.painText && leadContext.painText.trim()
      ? leadContext.painText.trim()
      : playbook?.label || 'sus procesos administrativos';
  const propuesta = playbook?.value_proposition || '';
  const pregunta =
    playbook?.qualifying_question ||
    '¿Le gustaría que revisemos en una demo breve de 20 minutos cómo quedaría aplicado a su negocio?';
  const firma = sanitizeCompanyBrandName(leadContext.senderSignature);
  const asistente =
    String(leadContext.assistantName || DEFAULT_ASSISTANT_NAME).trim().slice(0, 40) || DEFAULT_ASSISTANT_NAME;
  const cargoAsistente =
    String(leadContext.assistantRoleTitle || DEFAULT_ASSISTANT_ROLE_TITLE).trim().slice(0, 80) ||
    DEFAULT_ASSISTANT_ROLE_TITLE;

  const tpl = (template || DEFAULT_FIRST_TOUCH_TEMPLATE).trim();
  let out = tpl
    .replace(/\{nombre\}/gi, firstName)
    .replace(/\{empresa\}/gi, company)
    .replace(/\{dolor\}/gi, dolor)
    .replace(/\{propuesta_dolor\}/gi, propuesta)
    .replace(/\{pregunta_dolor\}/gi, pregunta)
    .replace(/\{firma\}/gi, firma)
    .replace(/\{asistente\}/gi, asistente)
    .replace(/\{cargo_asistente\}/gi, cargoAsistente);

  out = out
    .replace(/Hola\s+,/gi, 'Hola,')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return out;
}

export function detectExplicitHandoffIntent(text: string, customKeywords?: string[]): {
  isHandoff: boolean;
  reason: string | null;
} {
  const norm = normalizeQualifierText(text);
  if (!norm) return { isHandoff: false, reason: null };

  const keywords =
    Array.isArray(customKeywords) && customKeywords.length > 0
      ? customKeywords
      : DEFAULT_HANDOFF_KEYWORDS;

  for (const kw of keywords) {
    const nkw = normalizeQualifierText(kw);
    if (nkw && norm.includes(nkw)) {
      return { isHandoff: true, reason: `Palabra clave detectada: "${kw}"` };
    }
  }

  if (
    /\b(pasame|p[aá]seme|comunicame|comun[ií]came|conectar|hablar)\b.*\b(alguien|humano|persona|asesor|ejecutivo|agente|vendedor)\b/i.test(
      norm,
    )
  ) {
    return { isHandoff: true, reason: 'Solicitó atención directa con un asesor humano' };
  }

  if (/\b(deja de molestar|no me escriba un bot|basta|molesto)\b/i.test(norm)) {
    return { isHandoff: true, reason: 'Señal de frustración / requiere intervención humana' };
  }

  return { isHandoff: false, reason: null };
}

export interface AsyncOrFrictionIntentResult {
  kind: 'none' | 'async_material_request' | 'friction_or_decline';
  reason: string | null;
  mentionsPartners: boolean;
}

export function detectAsyncMaterialOrFrictionIntent(text: string): AsyncOrFrictionIntentResult {
  const norm = normalizeQualifierText(text);
  if (!norm) return { kind: 'none', reason: null, mentionsPartners: false };

  const mentionsPartners = /\b(socios?|socio|directiva|junta|gerencia|equipo directivo)\b/i.test(norm);

  // 1. Friction, annoyance, or polite refusal (highest priority: stop pushing immediately)
  const frictionPatterns: Array<{ rx: RegExp; reason: string }> = [
    {
      rx: /\b(no creo tomar|no tomare|no vamos a tomar|asi no creo|asi no gracias|asi no me interesa|ya no me interesa|no me interesa)\b/i,
      reason: 'Prospecto expresó rechazo o pérdida de interés (evitar insistencia)',
    },
    {
      rx: /\b(muy insistente|demasiado insistente|deja de insistir|no insistas|no insista|ya te dije que no|ya le dije que no|dejalo asi|dejelo asi|no pierda su tiempo)\b/i,
      reason: 'Señal de fricción por insistencia — requiere intervención humana cuidadosa',
    },
    {
      rx: /\b(no quiero (una )?(reunion|llamada|demo en vivo)|no deseo (una )?(reunion|llamada))\b/i,
      reason: 'Prospecto indicó explícitamente que no desea llamada/reunión por ahora',
    },
  ];
  for (const fp of frictionPatterns) {
    if (fp.rx.test(norm)) {
      return { kind: 'friction_or_decline', reason: fp.reason, mentionsPartners };
    }
  }

  // 2. Request to receive async video / demo material / info first, or busy / needs partner review
  const asyncPatterns: Array<{ rx: RegExp; reason: string }> = [
    {
      rx: /\b(pueden|puede|podrian|podria|gustaria|quiero|prefiero)\b.{0,32}\b(enviar|enviarm[ea]|enviara|enviaran|mandar|mandarm[ea]|compartir|pasar)\b.{0,36}\b(demo|video|grabacion|informacion|info|presentacion|brochure|pdf|catalogo|material|muestra)\b/i,
      reason: 'Prospecto pidió recibir video/demo o información previa antes de reunirse',
    },
    {
      rx: /\b(lo|la|me|nos)\b.{0,14}\b(pueden|puede|podrian|podria)?\s*(enviar|envia|envian|enviara|mandar|manda|mandan|compartir|comparte)\b.{0,28}\b(para que lo vea|para verlo|para revisarlo|el demo|un demo|un video|video|brochure|pdf|presentacion)\b/i,
      reason: 'Prospecto solicitó material/video para revisarlo primero a su ritmo',
    },
    {
      rx: /\b(verlo|revisarlo|analizarlo|asimilar|entenderlo)\b.{0,24}\b(primero|antes|a mi ritmo|con calma|despues|luego)\b/i,
      reason: 'Prospecto desea revisar y asimilar el sistema antes de agendar reunión',
    },
    {
      rx: /\b(paso|ando|estoy)\b.{0,16}\b(ocupad[oa]|sin tiempo|full|topad[oa])\b.{0,32}\b(hora|reunion|demo|cita|agenda|definir)\b/i,
      reason: 'Prospecto indicó agenda ocupada para fijar hora ahora',
    },
    {
      rx: /\b(no puedo|dificil|complicado)\b.{0,18}\b(fijar|agendar|confirmar|apartar)\b.{0,18}\b(hora|horario|reunion|demo|cita)\b/i,
      reason: 'Prospecto no puede comprometer horario en este momento',
    },
    {
      rx: /\b(presentar|revisar|hablar|consultar|verlo)\b.{0,24}\b(con\s+)?(mis\s+|un\s+par\s+de\s+|los\s+)?socios?\b/i,
      reason: 'Prospecto debe evaluar y presentar primero a sus socios',
    },
    {
      rx: /\b(si no esta en sus politicas|saber bien en que (se )?(va a )?invertir)\b/i,
      reason: 'Prospecto pide material previo para evaluar su inversión con calma',
    },
  ];
  for (const ap of asyncPatterns) {
    if (ap.rx.test(norm)) {
      return { kind: 'async_material_request', reason: ap.reason, mentionsPartners };
    }
  }

  return { kind: 'none', reason: null, mentionsPartners };
}

export function buildConsultativeEscalationReply(input: {
  kind: 'async_material_request' | 'friction_or_decline';
  leadName?: string | null;
  advisorName?: string | null;
  playbook?: PainPlaybook | null;
  mentionsPartners?: boolean;
}): string {
  const firstName = extractLeadFirstName(input.leadName);
  const nameSuffix = firstName ? `, ${firstName}` : '';
  const advisor = input.advisorName || 'nuestro asesor especialista';

  if (input.kind === 'friction_or_decline') {
    return `Disculpa si fuimos insistentes${nameSuffix}; respetamos totalmente tu tiempo y tu proceso de evaluación. Ya avisé a ${advisor} para pausar el seguimiento automático, y si en algún momento deseas un video corto o información puntual, aquí quedamos a tus órdenes.`;
  }

  const pbId = String(input.playbook?.id || '').toLowerCase();
  const pbHint = String(input.playbook?.product_hint || '').toLowerCase();
  let focusExamples = 'facturación DTE, inventarios, cobros, contabilidad o reportes gerenciales';
  if (pbId.includes('siple') || pbHint === 'siple') {
    focusExamples = 'créditos, gestión de morosos, control de lotes, pagos/recibos o reportes';
  } else if (pbId.includes('facturacion')) {
    focusExamples = 'emisión de DTE con Hacienda, libros de IVA, anulaciones o reportes';
  } else if (pbId.includes('inventario')) {
    focusExamples = 'control de bodegas, kardex en tiempo real, mínimos de stock o facturación';
  }

  const partnerClause = input.mentionsPartners
    ? ' y poder revisarlo con tus socios antes de reunirnos'
    : ' antes de coordinar una reunión';

  return `Con mucho gusto${nameSuffix}, entendemos perfecto que prefieras verlo primero a tu ritmo${partnerClause}. Ya coordiné con ${advisor} para enviarte un video breve del sistema; solo indícanos qué áreas te interesa ver con mayor detalle (por ejemplo: ${focusExamples}) para enfocarlo exactamente a lo que necesitas.`;
}

export function countPreviousSlotOffers(historyLines: string[]): number {
  let count = 0;
  for (const line of historyLines || []) {
    const s = String(line || '');
    const isAiLine = /calificador ia|🤖 ia:/i.test(s);
    if (isAiLine && /\b1\)\s+/.test(s) && /\b2\)\s+/.test(s)) {
      count++;
    }
  }
  return count;
}

export function isExplicitScheduleRequest(text: string): boolean {
  const norm = normalizeQualifierText(text);
  if (!norm) return false;
  return /\b(agendar|agendemos|horarios?|que horas|que dias|cuando podemos|reunion|meet|cita|opcion\s*[123]|el\s+[123]\b|lunes|martes|miercoles|jueves|viernes|sabado|manana|tarde)\b/i.test(
    norm,
  );
}

/**
 * 100% Dynamic Multi-Tenant Tiered Escalation Recipient Resolver (Zero Hardcoded Users).
 * - Tier 1 (Minute 0 normal handoff / async video request): routing rule advisor + configured extras.
 * - Tier 2 Immediate (friction_alert OR notifyAdminsOnAllHandoffs=true OR empty Tier 1 fallback):
 *   Tier 1 + slaBackupUserId + active companyAdmins.
 * - Tier 2 Delayed (sla_escalation): slaBackupUserId + active companyAdmins.
 */
export function resolveEscalationRecipientIds(input: {
  eventType: AdvisorAlertEventType;
  advisorId?: string | null;
  ruleExtraUserIds?: string[] | null;
  slaBackupUserId?: string | null;
  companyAdminIds?: string[] | null;
  notifyAdminsOnAllHandoffs?: boolean;
}): string[] {
  const tier1 = [
    input.advisorId || null,
    ...(Array.isArray(input.ruleExtraUserIds) ? input.ruleExtraUserIds : []),
  ]
    .map((id) => (id ? String(id).trim() : ''))
    .filter(Boolean);

  const tier2 = [
    input.slaBackupUserId || null,
    ...(Array.isArray(input.companyAdminIds) ? input.companyAdminIds : []),
  ]
    .map((id) => (id ? String(id).trim() : ''))
    .filter(Boolean);

  if (input.eventType === 'sla_escalation') {
    const out = tier2.length > 0 ? tier2 : tier1;
    return Array.from(new Set(out));
  }

  const includeTier2Now =
    input.eventType === 'friction_alert' ||
    Boolean(input.notifyAdminsOnAllHandoffs) ||
    tier1.length === 0;

  return Array.from(new Set(includeTier2Now ? [...tier1, ...tier2] : tier1));
}

/**
 * "Sin WhatsApp – Llamar" recipients (100% dynamic, multi-tenant):
 * 1) Lead owner (leads.assigned_to) or the advisor assigned by the qualifier session.
 * 2) If nobody owns the lead → SLA backup user + active company admins (same Tier 2 used by SLA).
 */
export function resolveNoWhatsAppRecipientIds(input: {
  leadAssignedTo?: string | null;
  sessionAdvisorId?: string | null;
  slaBackupUserId?: string | null;
  companyAdminIds?: string[] | null;
}): string[] {
  const owner = String(input.leadAssignedTo || input.sessionAdvisorId || '').trim();
  if (owner) return [owner];
  const tier2 = [input.slaBackupUserId || null, ...(Array.isArray(input.companyAdminIds) ? input.companyAdminIds : [])]
    .map((id) => (id ? String(id).trim() : ''))
    .filter(Boolean);
  return Array.from(new Set(tier2));
}

function parseHhMm(hhmm: string | undefined, fallbackMinutes: number): number {
  const match = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallbackMinutes;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function getZonedParts(date: Date, timezone = DEFAULT_TZ): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number; // 0=Sun..6=Sat
  hour: number;
  minute: number;
  minutesSinceMidnight: number;
} {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || DEFAULT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = dtf.formatToParts(date);
  const byType = new Map<string, string>();
  for (const p of parts) {
    byType.set(p.type, p.value);
  }
  const wkMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const hourRaw = Number(byType.get('hour') || 0);
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(byType.get('minute') || 0);
  return {
    year: Number(byType.get('year') || date.getUTCFullYear()),
    month: Number(byType.get('month') || 1),
    day: Number(byType.get('day') || 1),
    dayOfWeek: wkMap[byType.get('weekday') || 'Mon'] ?? 1,
    hour,
    minute,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function isWithinBusinessHours(
  date: Date,
  businessHours?: Partial<BusinessHoursConfig> | null,
  timezone = DEFAULT_TZ,
): boolean {
  const cfg: BusinessHoursConfig = {
    ...DEFAULT_BUSINESS_HOURS,
    ...(businessHours || {}),
  };
  const zoned = getZonedParts(date, timezone);

  if (zoned.dayOfWeek === 6) {
    if (!cfg.sat_enabled) return false;
    const startMin = parseHhMm(cfg.sat_start, 8 * 60);
    const endMin = parseHhMm(cfg.sat_end, 12 * 60);
    return zoned.minutesSinceMidnight >= startMin && zoned.minutesSinceMidnight < endMin;
  }

  const allowedDays = Array.isArray(cfg.days) ? cfg.days : DEFAULT_BUSINESS_HOURS.days;
  if (!allowedDays.includes(zoned.dayOfWeek)) return false;

  const startMin = parseHhMm(cfg.start, 8 * 60);
  const endMin = parseHhMm(cfg.end, 17 * 60 + 30);
  return zoned.minutesSinceMidnight >= startMin && zoned.minutesSinceMidnight < endMin;
}

function getTimeZoneOffsetMs(date: Date, timezone: string): number {
  const utcDate = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  const tzDate = new Date(date.toLocaleString('en-US', { timeZone: timezone || DEFAULT_TZ }));
  return tzDate.getTime() - utcDate.getTime();
}

function zonedWallClockToDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string,
): Date {
  const guessUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const offset = getTimeZoneOffsetMs(guessUtc, timezone);
  return new Date(guessUtc.getTime() - offset);
}

const SLOT_LABEL_DAY_FMT_CACHE = new Map<string, Intl.DateTimeFormat>();
function formatSlotLabel(start: Date, timezone: string): string {
  let fmt = SLOT_LABEL_DAY_FMT_CACHE.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('es-SV', {
      timeZone: timezone || DEFAULT_TZ,
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    SLOT_LABEL_DAY_FMT_CACHE.set(timezone, fmt);
  }
  const raw = fmt.format(start);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function generateAvailableDemoSlots(input: {
  now?: Date;
  businessHours?: Partial<BusinessHoursConfig> | null;
  timezone?: string;
  durationMinutes?: number;
  bufferMinutes?: number;
  busyIntervals?: Array<{ start: string | Date; end: string | Date }>;
  count?: number;
}): DemoSlot[] {
  const now = input.now || new Date();
  const timezone = input.timezone || DEFAULT_TZ;
  const cfg: BusinessHoursConfig = {
    ...DEFAULT_BUSINESS_HOURS,
    ...(input.businessHours || {}),
  };
  const durationMin = Math.max(15, Math.min(120, Number(input.durationMinutes) || 30));
  const bufferMin = Math.max(0, Math.min(60, Number(input.bufferMinutes ?? 15)));
  const targetCount = Math.max(1, Math.min(6, Number(input.count) || 3));

  const busy = (input.busyIntervals || [])
    .map((b) => ({
      startMs: new Date(b.start).getTime() - bufferMin * 60_000,
      endMs: new Date(b.end).getTime() + bufferMin * 60_000,
    }))
    .filter((b) => Number.isFinite(b.startMs) && Number.isFinite(b.endMs) && b.endMs > b.startMs);

  const minLeadNoticeMs = 60 * 60_000; // at least 1 hour from now
  const earliestAllowedMs = now.getTime() + minLeadNoticeMs;
  const stepMin = 60; // clean top-of-hour or 1h step options for WhatsApp readability
  const baseZoned = getZonedParts(now, timezone);

  const slots: DemoSlot[] = [];

  for (let dayOffset = 0; dayOffset < 10 && slots.length < targetCount; dayOffset++) {
    const probeMidday = new Date(
      Date.UTC(baseZoned.year, baseZoned.month - 1, baseZoned.day + dayOffset, 18, 0, 0),
    );
    const dayParts = getZonedParts(probeMidday, timezone);

    const isSat = dayParts.dayOfWeek === 6;
    const isWorkingDay = isSat
      ? Boolean(cfg.sat_enabled)
      : (cfg.days || DEFAULT_BUSINESS_HOURS.days).includes(dayParts.dayOfWeek);

    if (!isWorkingDay) continue;

    const startMin = parseHhMm(isSat ? cfg.sat_start : cfg.start, 8 * 60);
    const endMin = parseHhMm(isSat ? cfg.sat_end : cfg.end, isSat ? 12 * 60 : 17 * 60 + 30);

    // Pick at most 2 slots per day so options span more than 1 day if helpful
    let perDayCount = 0;
    for (let m = startMin; m + durationMin <= endMin && slots.length < targetCount && perDayCount < 2; m += stepMin) {
      const hour = Math.floor(m / 60);
      const minute = m % 60;
      const slotStart = zonedWallClockToDate(
        dayParts.year,
        dayParts.month,
        dayParts.day,
        hour,
        minute,
        timezone,
      );
      const slotStartMs = slotStart.getTime();
      const slotEndMs = slotStartMs + durationMin * 60_000;

      if (slotStartMs < earliestAllowedMs) continue;

      const overlapsBusy = busy.some((b) => slotStartMs < b.endMs && slotEndMs > b.startMs);
      if (overlapsBusy) continue;

      slots.push({
        index: slots.length + 1,
        startIso: slotStart.toISOString(),
        endIso: new Date(slotEndMs).toISOString(),
        label: formatSlotLabel(slotStart, timezone),
      });
      perDayCount++;
      // Jump extra hour between options on the same day so they offer morning & afternoon contrast
      m += 60;
    }
  }

  return slots;
}

export function selectNextAdvisorFromRules(
  rules: RoutingRuleLike[],
  productId?: string | null,
): {
  rule: RoutingRuleLike | null;
  advisorId: string | null;
  nextIndex: number;
  notifyExtraUserIds: string[];
} {
  const active = (rules || [])
    .filter((r) => r && r.is_active !== false && Array.isArray(r.assignee_user_ids) && r.assignee_user_ids.length > 0)
    .sort((a, b) => {
      const pDiff = (a.priority ?? 10) - (b.priority ?? 10);
      if (pDiff !== 0) return pDiff;
      return (b.notify_extra_user_ids?.length || 0) - (a.notify_extra_user_ids?.length || 0);
    });

  if (active.length === 0) {
    return { rule: null, advisorId: null, nextIndex: -1, notifyExtraUserIds: [] };
  }

  const productRule = productId ? active.find((r) => r.product_id === productId) : undefined;
  const fallbackRule = active.find((r) => !r.product_id);
  const chosen = productRule || fallbackRule || active[0];

  // Merge notify_extra_user_ids across duplicate same-scope active rules so an empty duplicate never drops admin/extra alerts
  const sameScopeExtraIds = [
    ...new Set(
      active
        .filter((r) => (r.product_id || null) === (chosen.product_id || null))
        .flatMap((r) => r.notify_extra_user_ids || [])
        .filter(Boolean),
    ),
  ];

  const pool = chosen.assignee_user_ids.filter(Boolean);
  if (pool.length === 0) {
    return { rule: chosen, advisorId: null, nextIndex: -1, notifyExtraUserIds: sameScopeExtraIds };
  }

  if (chosen.strategy === 'fixed' || pool.length === 1) {
    return {
      rule: chosen,
      advisorId: pool[0],
      nextIndex: 0,
      notifyExtraUserIds: sameScopeExtraIds.filter((id) => id && id !== pool[0]),
    };
  }

  const prevIdx = Number.isFinite(chosen.last_assigned_index) ? chosen.last_assigned_index : -1;
  const nextIndex = (prevIdx + 1) % pool.length;
  const advisorId = pool[nextIndex];

  return {
    rule: chosen,
    advisorId,
    nextIndex,
    notifyExtraUserIds: sameScopeExtraIds.filter((id) => id && id !== advisorId),
  };
}

export type AdvisorAlertEventType =
  | 'urgent_intake'
  | 'handoff_human'
  | 'async_material_request'
  | 'friction_alert'
  | 'demo_booked'
  | 'sla_escalation'
  | 'followup_exhausted'
  | 'no_whatsapp';

export function buildAdvisorWhatsAppAlert(input: {
  eventType: AdvisorAlertEventType;
  lead: {
    id: string;
    name?: string | null;
    company_name?: string | null;
    phone?: string | null;
    productLabel?: string | null;
  };
  painText?: string | null;
  urgencyText?: string | null;
  roleTitle?: string | null;
  summary?: string | null;
  demoSlotLabel?: string | null;
  meetLink?: string | null;
  advisorName?: string | null;
  crmBaseUrl?: string | null;
}): string {
  const baseUrl = String(input.crmBaseUrl || 'https://ariascrm.com').replace(/\/+$/, '');
  const deepLink = `${baseUrl}/leads?lead=${input.lead.id}`;

  const headerByEvent: Record<AdvisorAlertEventType, string> = {
    urgent_intake: '🔥 *LEAD CALIENTE NUEVO (Urgencia Alta)*',
    handoff_human: '🙋 *LEAD PIDE HABLAR CON ASESOR*',
    async_material_request: '🎬 *LEAD PIDE VIDEO / INFO ANTES DE DEMO*',
    friction_alert: '⚠️ *ALERTA FRICCIÓN — Intervención humana recomendada*',
    demo_booked: '📅 *DEMO AGENDADA AUTOMÁTICAMENTE*',
    sla_escalation: `⏱️ *ALERTA SLA — Sin respuesta aún (${input.advisorName || 'Asesor'})*`,
    followup_exhausted: '🔔 *SEGUIMIENTO IA COMPLETADO — Requiere llamada directa*',
    no_whatsapp: '📵 *LEAD SIN WHATSAPP — Llamar por teléfono*',
  };

  const leadLine = [input.lead.name, input.lead.company_name].filter(Boolean).join(' · ') || 'Prospecto';
  const lines: string[] = [
    headerByEvent[input.eventType],
    `👤 *Prospecto:* ${leadLine}`,
  ];

  const contactBits = [input.lead.phone, input.lead.productLabel ? `📦 ${input.lead.productLabel}` : null].filter(Boolean);
  if (contactBits.length > 0) lines.push(`📞 ${contactBits.join(' · ')}`);
  if (input.roleTitle) lines.push(`💼 *Cargo:* ${input.roleTitle}`);
  if (input.painText) lines.push(`🎯 *Dolor / Mejora:* ${input.painText}`);
  if (input.urgencyText) lines.push(`⚡ *Urgencia:* ${input.urgencyText}`);
  if (input.demoSlotLabel) lines.push(`🗓️ *Horario Demo:* ${input.demoSlotLabel}`);
  if (input.meetLink) lines.push(`🎥 *Google Meet:* ${input.meetLink}`);
  if (input.summary) lines.push(`💬 *Resumen:* ${input.summary}`);
  lines.push(`🔗 *Abrir ficha completa en CRM:* ${deepLink}`);

  return lines.join('\n');
}

export function parseQualifierAiJson(rawContent: string): QualifierAiTurnOutput {
  const fallback: QualifierAiTurnOutput = {
    reply: '',
    action: 'continue',
    selected_slot_index: null,
    detected_pain: null,
    detected_volume: null,
    summary_for_advisor: '',
  };
  if (!rawContent || typeof rawContent !== 'string') return fallback;

  const cleaned = rawContent
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    const validActions = new Set([
      'continue',
      'offer_slots',
      'book_demo',
      'handoff_human',
      'close_not_interested',
    ]);
    const action = validActions.has(parsed?.action) ? parsed.action : 'continue';
    const slotIdx =
      parsed?.selected_slot_index !== null &&
      parsed?.selected_slot_index !== undefined &&
      Number.isFinite(Number(parsed.selected_slot_index))
        ? Number(parsed.selected_slot_index)
        : null;

    return {
      reply: String(parsed?.reply || '').trim(),
      action,
      selected_slot_index: slotIdx,
      detected_pain: parsed?.detected_pain ? String(parsed.detected_pain).trim() : null,
      detected_volume: parsed?.detected_volume ? String(parsed.detected_volume).trim() : null,
      summary_for_advisor: String(parsed?.summary_for_advisor || '').trim(),
    };
  } catch {
    return {
      ...fallback,
      reply: cleaned.slice(0, 600),
    };
  }
}

export interface GoogleCalendarEventLike {
  status?: string | null;
  transparency?: string | null;
  start?: { dateTime?: string | null; date?: string | null } | null;
  end?: { dateTime?: string | null; date?: string | null } | null;
  organizer?: { email?: string | null; self?: boolean | null } | null;
  creator?: { email?: string | null; self?: boolean | null } | null;
  attendees?: Array<{
    email?: string | null;
    self?: boolean | null;
    optional?: boolean | null;
    responseStatus?: string | null;
  }> | null;
}

export function filterPersonalBusyGoogleEvents(
  events: GoogleCalendarEventLike[],
  opts?: {
    advisorEmail?: string | null;
    ignoreUnacceptedInvites?: boolean;
    ignoreAllDayEvents?: boolean;
  },
): Array<{ start: string; end: string }> {
  const ignoreUnaccepted = opts?.ignoreUnacceptedInvites !== false;
  const ignoreAllDay = opts?.ignoreAllDayEvents !== false;
  const advisorEmailNorm = String(opts?.advisorEmail || '').trim().toLowerCase();
  const out: Array<{ start: string; end: string }> = [];

  for (const ev of events || []) {
    if (!ev || ev.status === 'cancelled') continue;
    if (ev.transparency === 'transparent') continue;

    const startDt = ev.start?.dateTime ? String(ev.start.dateTime) : '';
    const endDt = ev.end?.dateTime ? String(ev.end.dateTime) : '';
    if (!startDt || !endDt) {
      if (ignoreAllDay) continue;
      continue;
    }

    const startMs = Date.parse(startDt);
    const endMs = Date.parse(endDt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    const organizerEmailNorm = String(ev.organizer?.email || '').trim().toLowerCase();
    const creatorEmailNorm = String(ev.creator?.email || '').trim().toLowerCase();
    const isOrganizer =
      Boolean(ev.organizer?.self) ||
      (Boolean(advisorEmailNorm) && organizerEmailNorm === advisorEmailNorm) ||
      (!ev.organizer &&
        (Boolean(ev.creator?.self) || (Boolean(advisorEmailNorm) && creatorEmailNorm === advisorEmailNorm)));

    const attendees = Array.isArray(ev.attendees) ? ev.attendees : [];
    const selfAttendee = attendees.find(
      (a) =>
        a?.self === true ||
        (Boolean(advisorEmailNorm) && String(a?.email || '').trim().toLowerCase() === advisorEmailNorm),
    );

    if (selfAttendee) {
      const resp = String(selfAttendee.responseStatus || '').toLowerCase();
      if (resp === 'declined') continue;
      if (!isOrganizer) {
        if (selfAttendee.optional === true) continue;
        if (ignoreUnaccepted && resp !== 'accepted') continue;
      }
    } else if (!isOrganizer && organizerEmailNorm && ignoreUnaccepted) {
      // Event on primary calendar owned by someone else without explicit self acceptance ("en la lupa")
      continue;
    }

    out.push({ start: startDt, end: endDt });
  }

  return out;
}

export function calculateOpenAiCostUsd(input: {
  model: string;
  promptTokens?: number | null;
  completionTokens?: number | null;
  audioSeconds?: number | null;
}): number {
  const model = String(input.model || '').toLowerCase().trim();
  const promptTokens = Math.max(0, Number(input.promptTokens) || 0);
  const completionTokens = Math.max(0, Number(input.completionTokens) || 0);
  const audioSeconds = Math.max(0, Number(input.audioSeconds) || 0);

  let cost = 0;
  if (model.includes('whisper')) {
    cost = (audioSeconds / 60) * 0.006;
  } else if (model.includes('mini')) {
    cost = (promptTokens * 0.15) / 1_000_000 + (completionTokens * 0.60) / 1_000_000;
  } else if (model.includes('gpt-4o')) {
    cost = (promptTokens * 2.50) / 1_000_000 + (completionTokens * 10.0) / 1_000_000;
  } else {
    cost = (promptTokens * 0.15) / 1_000_000 + (completionTokens * 0.60) / 1_000_000;
  }

  return Number(cost.toFixed(6));
}

export function estimateAudioDurationSeconds(byteLength: number): number {
  return Math.max(1, Math.round(Math.max(0, Number(byteLength) || 0) / 3000));
}

export function normalizeFollowupDelays(raw: unknown, maxAttempts = 3): number[] {
  const count = Math.max(1, Math.min(6, Math.round(Number(maxAttempts) || 3)));
  const parsed = Array.isArray(raw)
    ? raw
        .map((v) => Math.round(Number(v)))
        .filter((n) => Number.isFinite(n) && n >= 1)
        .map((n) => Math.min(336, n))
    : [];

  const source = parsed.length > 0 ? parsed : DEFAULT_FOLLOWUP_DELAYS_HOURS;
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i < source.length) {
      result.push(source[i]);
    } else {
      const prev = result[i - 1] ?? 24;
      result.push(Math.min(336, prev * 2));
    }
  }
  return result;
}

export function getRequiredFollowupDelayHours(delays: number[], attemptNumber: number): number {
  const clean = normalizeFollowupDelays(delays, Math.max(1, delays?.length || 3));
  const idx = Math.max(0, Math.min(clean.length - 1, Math.round(attemptNumber) - 1));
  return clean[idx];
}

export function isTerminalLeadStatus(status?: string | null): boolean {
  const norm = normalizeQualifierText(status);
  if (!norm) return false;
  return /^(cerrado|cliente|ganado|won|perdido|lost|erroneo|descartado|no interesado|duplicado|spam)/.test(
    norm,
  );
}

export interface SilentFollowupEligibilityInput {
  now?: Date;
  session: {
    status?: string | null;
    followup_count?: number | null;
    last_ai_sent_at?: string | null;
    last_followup_at?: string | null;
    followup_exhausted_at?: string | null;
    updated_at?: string | null;
  };
  config: {
    is_enabled?: boolean | null;
    mode?: string | null;
    followup_enabled?: boolean | null;
    followup_only_business_hours?: boolean | null;
    followup_max_attempts?: number | null;
    followup_delays_hours?: unknown;
    followup_escalate_on_exhausted?: boolean | null;
    followup_enforce_budget?: boolean | null;
    ai_monthly_budget_usd?: number | null;
    business_hours?: Partial<BusinessHoursConfig> | null;
    timezone?: string | null;
  };
  leadStatus?: string | null;
  ticketMeta?: Record<string, any> | null;
  monthSpentUsd?: number | null;
}

export interface SilentFollowupEligibilityResult {
  eligible: boolean;
  action: 'send_followup' | 'escalate_exhausted' | 'skip';
  reason: string;
  nextAttempt: number;
  hoursSilent: number;
  requiredHours: number;
}

export function evaluateSilentFollowupEligibility(
  input: SilentFollowupEligibilityInput,
): SilentFollowupEligibilityResult {
  const now = input.now || new Date();
  const cfg = input.config || {};
  const sess = input.session || {};
  const ticketMeta = input.ticketMeta && typeof input.ticketMeta === 'object' ? input.ticketMeta : {};
  const maxAttempts = Math.max(1, Math.min(6, Math.round(Number(cfg.followup_max_attempts) || 3)));
  const delays = normalizeFollowupDelays(cfg.followup_delays_hours, maxAttempts);
  const currentCount = Math.max(0, Math.round(Number(sess.followup_count) || 0));
  const nextAttempt = currentCount + 1;

  const lastOutIso = sess.last_followup_at || sess.last_ai_sent_at || sess.updated_at || null;
  const lastOutMs = lastOutIso ? Date.parse(lastOutIso) : NaN;
  const hoursSilent = Number.isFinite(lastOutMs)
    ? Math.max(0, Number(((now.getTime() - lastOutMs) / 3_600_000).toFixed(2)))
    : 0;
  const requiredHours = getRequiredFollowupDelayHours(delays, Math.min(nextAttempt, maxAttempts));

  const skip = (reason: string): SilentFollowupEligibilityResult => ({
    eligible: false,
    action: 'skip',
    reason,
    nextAttempt,
    hoursSilent,
    requiredHours,
  });

  if (!cfg.is_enabled || cfg.mode !== 'auto' || !cfg.followup_enabled) {
    return skip('followup_disabled');
  }
  if (sess.status !== 'active') {
    return skip(`session_${sess.status || 'inactive'}`);
  }
  if (sess.followup_exhausted_at) {
    return skip('already_exhausted');
  }
  if (isTerminalLeadStatus(input.leadStatus)) {
    return skip('terminal_lead_status');
  }
  if (ticketMeta.ai_qualifier_active === false) {
    return skip('ticket_qualifier_inactive');
  }
  if (ticketMeta.wa_delivery_error) {
    return skip('whatsapp_delivery_error');
  }
  if (['client', 'customer'].includes(String(ticketMeta.last_message_from || '').toLowerCase())) {
    return skip('awaiting_inbound_reply_handling');
  }
  const staffBy = String(ticketMeta.last_staff_reply_by || '').trim();
  if (staffBy && normalizeQualifierText(staffBy) !== 'calificador ia') {
    return skip('human_staff_replied');
  }
  if (cfg.followup_only_business_hours !== false) {
    const withinHours = isWithinBusinessHours(now, cfg.business_hours, cfg.timezone || DEFAULT_TZ);
    if (!withinHours) {
      return skip('outside_business_hours');
    }
  }
  if (!Number.isFinite(lastOutMs)) {
    return skip('missing_last_sent_timestamp');
  }

  if (currentCount >= maxAttempts) {
    const finalWaitHours = delays[delays.length - 1] || 24;
    if (hoursSilent >= finalWaitHours && cfg.followup_escalate_on_exhausted !== false) {
      return {
        eligible: true,
        action: 'escalate_exhausted',
        reason: 'max_followups_exhausted',
        nextAttempt: currentCount,
        hoursSilent,
        requiredHours: finalWaitHours,
      };
    }
    return skip('max_attempts_reached');
  }

  const budget = Number(cfg.ai_monthly_budget_usd) || 0;
  const spent = Number(input.monthSpentUsd) || 0;
  if (cfg.followup_enforce_budget !== false && budget > 0 && spent >= budget) {
    return skip('monthly_budget_reached');
  }

  if (hoursSilent < requiredHours) {
    return skip('waiting_delay_window');
  }

  return {
    eligible: true,
    action: 'send_followup',
    reason: 'due',
    nextAttempt,
    hoursSilent,
    requiredHours,
  };
}

export interface FollowupAiTurnOutput {
  reply: string;
  offers_slots: boolean;
  summary: string;
}

export function parseFollowupAiJson(rawContent: string): FollowupAiTurnOutput {
  const fallback: FollowupAiTurnOutput = {
    reply: '',
    offers_slots: false,
    summary: '',
  };
  if (!rawContent || typeof rawContent !== 'string') return fallback;

  const cleaned = rawContent
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    return {
      reply: String(parsed?.reply || '').trim(),
      offers_slots: Boolean(parsed?.offers_slots),
      summary: String(parsed?.summary || '').trim(),
    };
  } catch {
    return {
      reply: cleaned.slice(0, 600),
      offers_slots: /\b1\)\s+/.test(cleaned),
      summary: 'Seguimiento automático IA',
    };
  }
}

export function formatTime12h(hhmm?: string | null): string {
  const raw = String(hhmm || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return raw;
  const hours = Number(match[1]);
  const minutes = match[2];
  if (Number.isNaN(hours) || hours < 0 || hours > 23) return raw;
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${minutes} ${period}`;
}

export function formatBusinessHoursRange(
  bh?: BusinessHoursConfig | null,
  includeSaturday = false,
): string {
  const weekday = `${formatTime12h(bh?.start || '08:00')}–${formatTime12h(bh?.end || '17:30')}`;
  if (includeSaturday && bh?.sat_enabled) {
    return `${weekday} · Sáb ${formatTime12h(bh.sat_start || '08:00')}–${formatTime12h(bh.sat_end || '12:00')}`;
  }
  return weekday;
}

// ── WhatsApp Anti-Ban & Session Gate for Silent AI Follow-ups ────────────────
// Unified budget on +503 7971-8911: AI reserved 4/h · 20/24h; Team reactivations 8/h · 20/24h; Global cold 12/h · 40/24h.
export const SILENT_FOLLOWUP_MAX_PER_RUN = 4;
export const SILENT_FOLLOWUP_MAX_AI_PER_HOUR = 4;
export const SILENT_FOLLOWUP_MAX_AI_PER_DAY = 20;
export const SILENT_FOLLOWUP_MAX_OUTBOX_PER_HOUR = 12;
export const SILENT_FOLLOWUP_MAX_OUTBOX_PER_DAY = 40;

export function resolveWaSessionStateFromBridge(
  wd: Record<string, any> | null | undefined,
  heal: Record<string, any> | null | undefined,
): string | null {
  const wdTs = wd?.checked_at ? Date.parse(String(wd.checked_at)) : 0;
  const healTs = heal?.completed_at ? Date.parse(String(heal.completed_at)) : 0;
  const wdState = typeof wd?.connection_state === 'string' && wd.connection_state.trim()
    ? wd.connection_state.trim().toLowerCase()
    : null;
  const healState = typeof heal?.connection_after === 'string' && heal.connection_after.trim()
    ? heal.connection_after.trim().toLowerCase()
    : null;
  const chosen = healTs >= wdTs ? (healState || wdState) : (wdState || healState);
  return chosen && chosen !== 'unknown' ? chosen : null;
}

export function evaluateFollowupAntiBanGate(input: {
  connectionState: string | null;
  sentInRun: number;
  outboxLastHour: number;
  outboxLast24h: number;
  aiLastHour?: number;
  aiLast24h?: number;
}): { allowed: boolean; reason: string; remainingInRun: number } {
  const conn = input.connectionState ? String(input.connectionState).toLowerCase() : null;
  if (conn && conn !== 'open') {
    return { allowed: false, reason: 'whatsapp_disconnected', remainingInRun: 0 };
  }
  const hourRem = SILENT_FOLLOWUP_MAX_OUTBOX_PER_HOUR - Math.max(0, Number(input.outboxLastHour) || 0);
  if (hourRem <= 0) {
    return { allowed: false, reason: 'hourly_anti_ban_cap', remainingInRun: 0 };
  }
  const dayRem = SILENT_FOLLOWUP_MAX_OUTBOX_PER_DAY - Math.max(0, Number(input.outboxLast24h) || 0);
  if (dayRem <= 0) {
    return { allowed: false, reason: 'daily_anti_ban_cap', remainingInRun: 0 };
  }
  const aiHourRem =
    typeof input.aiLastHour === 'number'
      ? SILENT_FOLLOWUP_MAX_AI_PER_HOUR - Math.max(0, Number(input.aiLastHour) || 0)
      : SILENT_FOLLOWUP_MAX_AI_PER_HOUR;
  if (aiHourRem <= 0) {
    return { allowed: false, reason: 'ai_hourly_reserved_cap', remainingInRun: 0 };
  }
  const aiDayRem =
    typeof input.aiLast24h === 'number'
      ? SILENT_FOLLOWUP_MAX_AI_PER_DAY - Math.max(0, Number(input.aiLast24h) || 0)
      : SILENT_FOLLOWUP_MAX_AI_PER_DAY;
  if (aiDayRem <= 0) {
    return { allowed: false, reason: 'ai_daily_reserved_cap', remainingInRun: 0 };
  }
  const runRem = SILENT_FOLLOWUP_MAX_PER_RUN - Math.max(0, Number(input.sentInRun) || 0);
  if (runRem <= 0) {
    return { allowed: false, reason: 'per_run_batch_cap', remainingInRun: 0 };
  }
  return {
    allowed: true,
    reason: 'ok',
    remainingInRun: Math.min(runRem, hourRem, dayRem, aiHourRem, aiDayRem),
  };
}
