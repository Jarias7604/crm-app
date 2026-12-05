
export interface CotizacionItem {
    nombre: string;
    tipo: 'modulo' | 'servicio';
    descripcion?: string;
    pago_unico?: number;
    costo_anual: number;
    costo_mensual: number;
    precio_mensual_explicito?: boolean;
    es_solo_mensual?: boolean;
}

export interface ModulePlanPricing {
    amount: number;
    usesExplicitMonthly: boolean;
    monthlyRate: number;
    annualRate: number;
}

/**
 * Resuelve el monto recurrente anual equivalente de un módulo según el plan de Motor de Precios:
 * - Plan de 12+ cuotas: si el ítem tiene tarifa mensual explícita, usa `costo_mensual * 12` sin doble financiamiento.
 * - Planes de 3 / 6 cuotas: ítem dual usa su precio anual + recargo del plan; ítem solo-mensual mantiene `costo_mensual * 12` sin recargo extra.
 * - 1 Solo Pago (cuotas <= 1): usa el precio anual (o `costo_mensual * 12` si es solo mensual).
 */
export function getModulePlanPricing(mod: any, cuotas: number): ModulePlanPricing {
    const isPagoUnico = cuotas <= 1;
    const explicitMonthly = Boolean(mod?.precio_mensual_explicito) && (Number(mod?.costo_mensual) || 0) > 0;
    const monthlyRate = Number(mod?.costo_mensual) || 0;
    const rawAnnual = Number(mod?.costo_anual) || Number(mod?.costo) || 0;
    const isMonthlyOnly = explicitMonthly && (Boolean(mod?.es_solo_mensual) || rawAnnual === 0);
    const annualRate = rawAnnual > 0 ? rawAnnual : (explicitMonthly ? Number((monthlyRate * 12).toFixed(2)) : 0);

    const usesExplicitMonthly = !isPagoUnico && explicitMonthly && (cuotas >= 12 || isMonthlyOnly);
    if (usesExplicitMonthly) {
        return {
            amount: Number((monthlyRate * 12).toFixed(2)),
            usesExplicitMonthly: true,
            monthlyRate,
            annualRate,
        };
    }
    return {
        amount: Number(annualRate.toFixed(2)),
        usesExplicitMonthly: false,
        monthlyRate,
        annualRate,
    };
}

export interface CotizacionData {
    id: string;
    created_at: string;
    nombre_cliente: string;
    empresa_cliente?: string;
    email_cliente?: string;
    telefono_cliente?: string;
    direccion_cliente?: string;
    volumen_dtes: number;
    plan_nombre: string;
    costo_plan_anual: number;
    costo_plan_mensual: number;
    costo_implementacion: number;
    modulos_adicionales: any; // Can be string or array
    servicio_whatsapp: boolean;
    costo_whatsapp: number;
    descuento_porcentaje: number;
    iva_porcentaje: number;
    recargo_mensual_porcentaje: number;
    total_anual: number;
    monto_anticipo: number;
    tipo_pago: 'mensual' | 'anual';
    plazo_meses?: number;
    estado: string;
    subtotal_anticipo: number;
    iva_anticipo: number;
    total_mensual: number;
    notas?: string;
    incluir_implementacion: boolean;
    cuotas?: number;
    descripcion_pago?: string; // Para almacenar la firma/confirmación digital
    metadata?: any;
    company_id?: string;
    company?: {
        name: string;
        logo_url?: string;
        website?: string;
        address?: string;
        phone?: string;
        terminos_condiciones?: string;
    };
    creator?: {
        full_name: string;
        email: string;
        avatar_url?: string;
    };
}

export const calculateQuoteFinancials = (cotizacion: Partial<CotizacionData>) => {
    const isAnual = cotizacion.tipo_pago === 'anual';
    const ivaPct = (cotizacion.iva_porcentaje || 13) / 100;
    const baseSurchargePct = (cotizacion.recargo_mensual_porcentaje || 20) / 100;
    const totalGeneral = cotizacion.total_anual || 0;
    const pagoInicial = cotizacion.monto_anticipo || 0;
    const plazoMeses = cotizacion.plazo_meses || (isAnual ? 12 : 1);

    // Determinamos el recargo basado en el plazo REAL
    let termSurchargePct = 0;
    if (!isAnual) {
        if (plazoMeses === 1) termSurchargePct = baseSurchargePct;
        else if (plazoMeses === 3) termSurchargePct = baseSurchargePct * 0.75;
        else if (plazoMeses === 6) termSurchargePct = baseSurchargePct * 0.5;
        else if (plazoMeses === 9) termSurchargePct = baseSurchargePct * 0.25;
    }

    // El totalGeneral = Pagos Únicos (pagoInicial) + Recurrente 12 Meses con Recargo
    const recurring12MonthsConIVA = totalGeneral - pagoInicial;

    // A. Desglose ANUAL (Para la lista detallada)
    // Formula: TotalAnual = BaseAnual * (1 + surcharge) * (1 + iva)
    const subtotalRecurrenteBaseAnual = recurring12MonthsConIVA / ((1 + termSurchargePct) * (1 + ivaPct));
    const recargoFinanciamientoAnual = subtotalRecurrenteBaseAnual * termSurchargePct;
    const ivaRecurrenteAnual = (subtotalRecurrenteBaseAnual + recargoFinanciamientoAnual) * ivaPct;

    // B. Cuota (Monto real por pago según divisor de cuotas)
    const divisor = cotizacion.cuotas || (isAnual ? 1 : (plazoMeses || 1));
    const cuotaMensual = recurring12MonthsConIVA / divisor;

    // C. Total del PERIODO (El pago que toca hacer ahora o en 1 mes)
    const montoPeriodo = cuotaMensual * plazoMeses;

    // Totales para el Pago Inicial
    const subtotalAnticipo = pagoInicial / (1 + ivaPct);
    const ivaAnticipo = pagoInicial - subtotalAnticipo;

    return {
        isMonthly: !isAnual,
        plazoMeses,
        ivaPct,
        termSurchargePct,
        totalAnual: totalGeneral,
        pagoInicial,
        // Usamos los valores anuales para el desglose visual de la tarjeta
        subtotalRecurrenteBase: subtotalRecurrenteBaseAnual,
        recargoFinanciamiento: recargoFinanciamientoAnual,
        ivaRecurrente: ivaRecurrenteAnual,
        // Totales de pago
        cuotaMensual,
        montoPeriodo,
        totalRecurrenteConIVA: montoPeriodo, // Alias para compatibilidad parcial
        subtotalAnticipo,
        ivaAnticipo
    };
};

/**
 * 🎯 LÓGICA CENTRALIZADA DE CÁLCULO DE CUOTAS
 * Esta función implementa la jerarquía correcta: cuotas > plazo_meses > 1
 * Todas las vistas (web, móvil, PDF) DEBEN usar esta función
 */
export interface QuoteFinancialsV2 {
    // Configuración de pago
    cuotas: number;                    // Número real de cuotas (después de jerarquía)
    isPagoUnico: boolean;              // true si cuotas === 1

    // Valores base
    licenciaAnual: number;             // Costo base de licencia sin ajustes
    implementacion: number;            // Costo de implementación
    ivaPct: number;                    // Porcentaje de IVA (ej: 0.13)

    // Ajustes de financiamiento
    ajustePct: number;                 // Porcentaje de recargo/descuento
    tipoAjuste: 'discount' | 'recharge' | 'none';
    recargoMonto: number;              // Monto del recargo en dinero
    ajusteLabel: string;               // Label para mostrar (ej: "Financiamiento (20%)")

    // Licencia ajustada
    licenciaAjustada: number;          // Licencia con recargo/descuento aplicado
    ivaLicencia: number;               // IVA sobre licencia ajustada
    totalLicencia: number;             // Total licencia + IVA
    cuotaMensual: number;              // Pago mensual (totalLicencia / cuotas)

    // Implementación
    ivaImplementacion: number;         // IVA sobre implementación
    totalImplementacion: number;       // Total implementación + IVA

    // Display
    planTitulo: string;                // Título del plan (ej: "12 CUOTAS CONSECUTIVAS")
    planDescripcion: string;           // Descripción del plan

    // Descuento manual del agente
    descuentoManualPct: number;        // Porcentaje (ej: 10)
    descuentoManualMonto: number;      // Monto en $ del descuento manual
    descuentoImplementacionMonto: number; // Monto en $ del descuento sobre implementación/pago único
}

export const calculateQuoteFinancialsV2 = (
    cotizacion: Partial<CotizacionData>,
    financingPlan?: {
        titulo?: string;
        descripcion?: string;
        interes_porcentaje?: number;
        tipo_ajuste?: 'discount' | 'recharge' | 'none';
    }
): QuoteFinancialsV2 => {
    // 1. JERARQUÍA DE CUOTAS (LA LÓGICA MAESTRA)
    const cuotasVal = Number(cotizacion.cuotas);
    const plazoVal = Number(cotizacion.plazo_meses) || 0;

    let cuotas = 1;

    // Si cuotas está definido y es un número válido (incluso 1), usarlo
    if (!isNaN(cuotasVal) && cuotasVal >= 1) {
        cuotas = cuotasVal;
    }
    // Solo si cuotas NO está definido o es 0, usar plazo_meses como fallback
    else if (plazoVal > 1) {
        cuotas = plazoVal;
    }

    const isPagoUnico = cuotas <= 1;

    // 2. VALORES BASE - SEPARAR PAGOS ÚNICOS DE RECURRENTES
    const licenciaBase = Number(cotizacion.costo_plan_anual) || 0;

    // Parsear módulos adicionales
    const modulosAdicionales = parseModules(cotizacion.modulos_adicionales);

    // SEPARAR: Pagos únicos vs Recurrentes en módulos/servicios
    let costoModulosRecurrentes = 0;
    let costoModulosFinanciables = 0;
    let costoServiciosUnicos = 0;

    modulosAdicionales.forEach((mod: any) => {
        const pagoUnico = Number(mod.pago_unico) || 0;
        const planPrice = getModulePlanPricing(mod, cuotas);

        if (pagoUnico > 0) {
            // Servicio o Setup inicial con pago único → Va al Pago Inicial
            costoServiciosUnicos += pagoUnico;
        }
        if (planPrice.amount > 0) {
            // Módulo, servicio o plan recurrente → Va al Pago Recurrente (Licencia Anual)
            costoModulosRecurrentes += planPrice.amount;
            if (!planPrice.usesExplicitMonthly) {
                costoModulosFinanciables += planPrice.amount;
            }
        }
    });

    // Sumar WhatsApp si está habilitado (RECURRENTE - se diluye en cuotas)
    const costoWhatsApp = cotizacion.servicio_whatsapp ? (Number(cotizacion.costo_whatsapp) || 0) : 0;

    // LICENCIA ANUAL = Licencia base + Módulos recurrentes + WhatsApp (todos los recurrentes)
    const licenciaAnual = licenciaBase + costoModulosRecurrentes + costoWhatsApp;
    const baseFinanciable = licenciaBase + costoModulosFinanciables + costoWhatsApp;

    // IMPLEMENTACIÓN = Implementación + Servicios únicos (todo lo que se paga una vez)
    const implementacionBase = Number(cotizacion.costo_implementacion) || 0;
    const implementacion = implementacionBase + costoServiciosUnicos;

    const ivaPct = (cotizacion.iva_porcentaje || 13) / 100;

    const ajustePct = Number(financingPlan?.interes_porcentaje || cotizacion.recargo_mensual_porcentaje || 0) / 100;
    const tipoAjuste = financingPlan?.tipo_ajuste || (ajustePct > 0 ? 'recharge' : 'none');

    const pctAnticipo = cotizacion.metadata?.porcentaje_anticipo !== undefined && cotizacion.metadata?.porcentaje_anticipo !== null
        ? Number(cotizacion.metadata.porcentaje_anticipo)
        : null;

    if (pctAnticipo !== null) {
        // --- MODELO GENERAL DE PROYECTO / SERVICIO CON ANTICIPO DINÁMICO ---
        const totalBase = licenciaAnual + implementacion;

        let totalBaseAjustado = totalBase;
        let recargoMonto = 0;
        let descuentoPlanMonto = 0;
        let ajusteLabel = '';

        if (tipoAjuste === 'discount') {
            descuentoPlanMonto = totalBase * ajustePct;
            totalBaseAjustado = totalBase - descuentoPlanMonto;
            ajusteLabel = `Descuento ${Math.round(ajustePct * 100)}%`;
        } else if (tipoAjuste === 'recharge' && ajustePct > 0) {
            recargoMonto = (baseFinanciable + implementacion) * ajustePct;
            totalBaseAjustado = totalBase + recargoMonto;
            ajusteLabel = recargoMonto > 0 ? `Financiamiento (${Math.round(ajustePct * 100)}%)` : '';
        }

        const descuentoManualPct = Number(cotizacion.descuento_porcentaje || 0);
        const descuentoManualMonto = descuentoManualPct > 0
            ? totalBaseAjustado * (descuentoManualPct / 100)
            : 0;
        const totalBaseFinal = totalBaseAjustado - descuentoManualMonto;

        // Total general con IVA incluido
        const totalGeneralIVA = totalBaseFinal * (1 + ivaPct);

        // Desglose de anticipo/prima
        const totalAnticipoConIVA = totalGeneralIVA * (pctAnticipo / 100);
        const implementacionAjustada = totalAnticipoConIVA / (1 + ivaPct);
        const ivaImplementacion = totalAnticipoConIVA - implementacionAjustada;

        // Desglose financiado
        const totalFinanciadoConIVA = totalGeneralIVA - totalAnticipoConIVA;
        const licenciaConDescuento = totalFinanciadoConIVA / (1 + ivaPct);
        const ivaLicencia = totalFinanciadoConIVA - licenciaConDescuento;

        // Cuotas periódicas
        const cuotaMensual = cuotas > 1 ? totalFinanciadoConIVA / cuotas : totalFinanciadoConIVA;

        const planTitulo = financingPlan?.titulo || cotizacion.descripcion_pago || (isPagoUnico ? '1 Solo pago' : `${cuotas} Meses`);
        const planDescripcion = financingPlan?.descripcion || (isPagoUnico ? 'Pago único adelantado' : `${cuotas} cuotas consecutivas`);

        // Descuento prorrateado para el pago inicial (para visualización)
        const descuentoImplementacionMonto = (descuentoPlanMonto + descuentoManualMonto) * (pctAnticipo / 100);

        return {
            cuotas,
            isPagoUnico,
            licenciaAnual: licenciaConDescuento,
            implementacion: implementacionAjustada,
            ivaPct,
            ajustePct,
            tipoAjuste,
            recargoMonto,
            ajusteLabel,
            licenciaAjustada: licenciaConDescuento,
            ivaLicencia,
            totalLicencia: totalFinanciadoConIVA,
            cuotaMensual,
            ivaImplementacion,
            totalImplementacion: totalAnticipoConIVA,
            planTitulo,
            planDescripcion,
            descuentoManualPct,
            descuentoManualMonto,
            descuentoImplementacionMonto
        };
    }

    const baseLicenseCost = Number(cotizacion.costo_plan_anual) || 0;

    // 3. AJUSTES DE FINANCIAMIENTO (SaaS / CLÁSICO)
    let licenciaAjustada = licenciaAnual;
    let ajusteLabel = '';
    let recargoMonto = 0;

    if (tipoAjuste === 'discount') {
        licenciaAjustada = licenciaAnual * (1 - ajustePct);
        ajusteLabel = `Descuento ${Math.round(ajustePct * 100)}%`;
    } else if (tipoAjuste === 'recharge' && ajustePct > 0) {
        recargoMonto = baseFinanciable * ajustePct;
        licenciaAjustada = licenciaAnual + recargoMonto;
        ajusteLabel = recargoMonto > 0 ? `Financiamiento (${Math.round(ajustePct * 100)}%)` : '';
    }

    // 5. CÁLCULOS DE IMPLEMENTACIÓN & DESCUENTOS DE PLAN CROSS-ITEM
    let implementacionAjustada = implementacion;
    let descuentoImplementacionMonto = 0;
    if (tipoAjuste === 'discount' && ajustePct > 0 && implementacion > 0) {
        if (baseLicenseCost === 0 || licenciaAnual === 0) {
            descuentoImplementacionMonto = implementacion * ajustePct;
            implementacionAjustada = implementacion - descuentoImplementacionMonto;
        }
    }

    // 3b. DESCUENTO MANUAL DEL AGENTE (aplicado sobre licenciaAjustada, y sobre implementacionAjustada si el costo de licencia base es cero/null)
    const descuentoManualPct = Number(cotizacion.descuento_porcentaje || 0);
    let descuentoManualMonto = 0;
    let licenciaConDescuento = licenciaAjustada;

    if (baseLicenseCost === 0) {
        if (descuentoManualPct > 0) {
            const descPct = descuentoManualPct / 100;
            descuentoManualMonto = licenciaAjustada * descPct;
            descuentoImplementacionMonto += implementacionAjustada * descPct;
            licenciaConDescuento = licenciaAjustada * (1 - descPct);
            implementacionAjustada = implementacionAjustada * (1 - descPct);
        }
    } else {
        if (licenciaAnual > 0) {
            descuentoManualMonto = descuentoManualPct > 0
                ? licenciaAjustada * (descuentoManualPct / 100)
                : 0;
            licenciaConDescuento = licenciaAjustada - descuentoManualMonto;
        } else if (implementacion > 0) {
            const descImp = descuentoManualPct > 0
                ? implementacionAjustada * (descuentoManualPct / 100)
                : 0;
            descuentoManualMonto = descImp;
            descuentoImplementacionMonto += descImp;
            implementacionAjustada = implementacionAjustada - descImp;
        }
    }

    // 4. CÁLCULOS DE LICENCIA
    const ivaLicencia = licenciaConDescuento * ivaPct;
    const totalLicencia = licenciaConDescuento + ivaLicencia;
    const cuotaMensual = cuotas > 1 ? totalLicencia / cuotas : totalLicencia;

    const ivaImplementacion = implementacionAjustada * ivaPct;
    const totalImplementacion = implementacionAjustada + ivaImplementacion;

    // 6. DISPLAY
    const planTitulo = financingPlan?.titulo || cotizacion.descripcion_pago || (isPagoUnico ? '1 Solo pago' : `${cuotas} Meses`);
    const planDescripcion = financingPlan?.descripcion || (isPagoUnico ? 'Pago único adelantado' : `${cuotas} cuotas consecutivas`);

    return {
        cuotas,
        isPagoUnico,
        licenciaAnual,
        implementacion: implementacionAjustada,
        ivaPct,
        ajustePct,
        tipoAjuste,
        recargoMonto,
        ajusteLabel,
        licenciaAjustada,
        ivaLicencia,
        totalLicencia,
        cuotaMensual,
        ivaImplementacion,
        totalImplementacion,
        planTitulo,
        planDescripcion,
        descuentoManualPct,
        descuentoManualMonto,
        descuentoImplementacionMonto
    };
};

export const parseModules = (modules: any): CotizacionItem[] => {
    if (!modules) return [];
    if (Array.isArray(modules)) return modules;
    try {
        if (typeof modules === 'string') return JSON.parse(modules);
    } catch (e) {
        console.error('Error parsing modules', e);
    }
    return [];
};

export function getVolumeLabel(industry?: string | null): string {
    if (!industry) return 'DTEs/año';
    const ind = industry.toLowerCase();
    if (ind.includes('defensa') || ind.includes('seguridad') || ind.includes('dte') || ind.includes('factura')) {
        return 'DTEs/año';
    }
    if (ind.includes('tecnología') || ind.includes('retail') || ind.includes('comercio') || ind.includes('manufactura')) {
        return 'Transacciones/año';
    }
    if (ind.includes('iglesia') || ind.includes('ministerio') || ind.includes('educación')) {
        return 'Miembros/año';
    }
    if (ind.includes('servicios') || ind.includes('salud') || ind.includes('profesionales')) {
        return 'Contactos/año';
    }
    return 'DTEs/año';
}

/**
 * Retorna la unidad de medida humanizada y respetando plural/singular.
 * Protege contra items físicos/productos/equipos que tengan 'servicio' como default de base de datos.
 */
export function formatUnitLabel(rawUnit?: string, qty = 1, tipo?: string): string {
    const isPhysical = tipo === 'equipo' || tipo === 'partes' || tipo === 'repuestos' || tipo === 'producto' || tipo === 'hardware';
    let base = (rawUnit || '').trim().toLowerCase();

    // Si es un ítem físico y la unidad vino como "servicio" (por default de base de datos) o vacía
    if (isPhysical && (!base || base === 'servicio')) {
        base = 'unidad';
    }

    if (!base) {
        base = isPhysical ? 'unidad' : (tipo === 'servicio' ? 'servicio' : 'unidad');
    }

    // Normalizaciones
    if (base === 'und' || base === 'ud') {
        return qty === 1 ? 'und' : 'unds';
    }
    if (base === 'unidad') {
        return qty === 1 ? 'unidad' : 'unidades';
    }
    if (base === 'servicio') {
        return qty === 1 ? 'servicio' : 'servicios';
    }
    if (base === 'equipo') {
        return qty === 1 ? 'equipo' : 'equipos';
    }
    if (base === 'parte') {
        return qty === 1 ? 'parte' : 'partes';
    }
    if (base === 'pieza') {
        return qty === 1 ? 'pieza' : 'piezas';
    }
    if (base === 'hora' || base === 'hr') {
        return qty === 1 ? 'hora' : 'horas';
    }
    if (base === 'mes') {
        return qty === 1 ? 'mes' : 'meses';
    }
    if (base === 'año') {
        return qty === 1 ? 'año' : 'años';
    }
    if (base === 'licencia') {
        return qty === 1 ? 'licencia' : 'licencias';
    }
    if (base === 'usuario') {
        return qty === 1 ? 'usuario' : 'usuarios';
    }
    if (base === 'dte') {
        return qty === 1 ? 'DTE' : 'DTEs';
    }

    if (qty > 1 && !base.endsWith('s')) {
        return `${base}s`;
    }
    return base;
}

/**
 * Retorna la unidad base (singular) limpia para etiquetas tipo "por unidad"
 */
export function getBaseUnit(rawUnit?: string, tipo?: string): string {
    const isPhysical = tipo === 'equipo' || tipo === 'partes' || tipo === 'repuestos' || tipo === 'producto' || tipo === 'hardware';
    let base = (rawUnit || '').trim().toLowerCase();
    if (isPhysical && (!base || base === 'servicio')) {
        return 'unidad';
    }
    if (!base) {
        return isPhysical ? 'unidad' : (tipo === 'servicio' ? 'servicio' : 'und');
    }
    return base;
}

// ─── UNIFIED FINANCING BREAKDOWN VISIBILITY & CONSOLIDATION ──────────────────

export interface BreakdownLineInput {
    key: string;
    label: string;
    baseAmount: number;
    isFinanceable: boolean;
}

export interface BreakdownLineOutput extends BreakdownLineInput {
    displayAmount: number;
}

export interface PlanBreakdownDisplay {
    showBreakdown: boolean;
    showFinancingLine: boolean;
    showPlanDiscountLine: boolean;
    lines: BreakdownLineOutput[];
    subtotalDisplayed: number;
    showSubtotalLine: boolean;
    financingLineLabel: string;
    financingLineAmount: number;
    planDiscountLineLabel: string;
    planDiscountLineAmount: number;
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Single Source of Truth for whether a quote payment plan should show its
 * financing/adjustment % as a separate line or consolidate it seamlessly into base prices.
 *
 * Returns `false` (hide + consolidate) if EITHER:
 * - Company global setting `payment_settings.show_financing_breakdown === false`, OR
 * - Individual plan setting `financing_plans.show_breakdown === false`.
 */
export function shouldShowFinancingBreakdown(
    plan?: { show_breakdown?: boolean | null } | null,
    paymentSettings?: { show_financing_breakdown?: boolean | null } | null,
): boolean {
    if (paymentSettings && paymentSettings.show_financing_breakdown === false) {
        return false;
    }
    if (plan && plan.show_breakdown === false) {
        return false;
    }
    return true;
}

/**
 * Sanitizes discount labels on PAGO INICIAL cards so a recharge/financing label
 * (e.g. "Financiamiento (20%)") can NEVER leak onto a green discount line.
 */
export function sanitizeDiscountLabel(
    ajusteLabel?: string | null,
    descuentoManualPct?: number | null,
): string {
    const clean = String(ajusteLabel || '').trim();
    if (clean && !/financiamiento|recargo|inter[eé]s/i.test(clean)) {
        return clean;
    }
    if (descuentoManualPct && Number(descuentoManualPct) > 0) {
        return `Descuento (${Number(descuentoManualPct)}%)`;
    }
    return 'Descuento aplicado';
}

/**
 * Builds the penny-exact visual breakdown lines for any quote view (CotizadorPro,
 * CotizacionDetalle, PublicQuoteView, CotizacionesMobileView, and PDF).
 *
 * When financing is hidden (`showBreakdown === false`):
 * - Removes the "+ Financiamiento (X%)" line completely (never shows the text or %).
 * - Absorbs `recargoMonto` proportionally across financeable lines with penny-exact
 *   reconciliation so `sum(lines.displayAmount) + IVA - manualDiscount === total` to the cent.
 * - Preserves all modules & WhatsApp lines (never hides add-on items by mistake).
 */
export function buildPlanBreakdownDisplay(params: {
    lines: BreakdownLineInput[];
    plan?: {
        show_breakdown?: boolean | null;
        etiqueta_ajuste?: string | null;
        interes_porcentaje?: number | null;
        tipo_ajuste?: 'discount' | 'recharge' | 'none' | null;
    } | null;
    paymentSettings?: { show_financing_breakdown?: boolean | null } | null;
    isPagoUnico: boolean;
    recargoMonto: number;
    ajustePct: number; // decimal, e.g. 0.20
    tipoAjuste: 'discount' | 'recharge' | 'none';
    planDiscountAmount?: number;
}): PlanBreakdownDisplay {
    const {
        plan,
        paymentSettings,
        isPagoUnico,
        recargoMonto,
        ajustePct,
        tipoAjuste,
        planDiscountAmount,
    } = params;

    const activeLines = (params.lines || []).filter((l) => Number(l.baseAmount) > 0);
    const rawSum = round2(activeLines.reduce((acc, l) => acc + Number(l.baseAmount), 0));

    const showBreakdown = shouldShowFinancingBreakdown(plan, paymentSettings);
    const effectiveRecargo = !isPagoUnico && Number(recargoMonto) > 0 ? round2(recargoMonto) : 0;
    const effectivePlanDiscount =
        tipoAjuste === 'discount' && Number(ajustePct) > 0
            ? round2(planDiscountAmount !== undefined ? planDiscountAmount : rawSum * ajustePct)
            : 0;

    // Hide plan discount line only if the specific plan explicitly toggled show_breakdown = false
    const hidePlanDiscount = plan?.show_breakdown === false && effectivePlanDiscount > 0;
    const hideSurcharge = !showBreakdown && effectiveRecargo > 0;

    let displayLines: BreakdownLineOutput[] = activeLines.map((l) => ({
        ...l,
        displayAmount: round2(l.baseAmount),
    }));

    // Helper: distribute delta across eligible indices with exact penny reconciliation on largest eligible item
    const distributeDelta = (delta: number, eligibleIndices: number[]) => {
        if (delta === 0 || eligibleIndices.length === 0) return;
        const eligibleSum = eligibleIndices.reduce((s, idx) => s + displayLines[idx].displayAmount, 0);
        if (eligibleSum <= 0) return;

        let allocated = 0;
        let largestIdx = eligibleIndices[0];
        let largestVal = -1;

        for (const idx of eligibleIndices) {
            const base = displayLines[idx].displayAmount;
            if (base > largestVal) {
                largestVal = base;
                largestIdx = idx;
            }
            const share = round2(delta * (base / eligibleSum));
            displayLines[idx] = {
                ...displayLines[idx],
                displayAmount: round2(base + share),
            };
            allocated = round2(allocated + share);
        }

        const drift = round2(delta - allocated);
        if (drift !== 0) {
            displayLines[largestIdx] = {
                ...displayLines[largestIdx],
                displayAmount: round2(displayLines[largestIdx].displayAmount + drift),
            };
        }
    };

    if (hideSurcharge) {
        const finIndices = displayLines
            .map((l, idx) => (l.isFinanceable ? idx : -1))
            .filter((idx) => idx >= 0);
        const targetIndices = finIndices.length > 0 ? finIndices : displayLines.map((_, idx) => idx);
        distributeDelta(effectiveRecargo, targetIndices);
    }

    if (hidePlanDiscount) {
        const allIndices = displayLines.map((_, idx) => idx);
        distributeDelta(-effectivePlanDiscount, allIndices);
    }

    const subtotalDisplayed = round2(displayLines.reduce((s, l) => s + l.displayAmount, 0));
    const pctDisplay = Math.round(
        (ajustePct > 0 ? ajustePct * 100 : Number(plan?.interes_porcentaje || 0))
    );

    const financingTag = plan?.etiqueta_ajuste?.trim() || 'Financiamiento';
    const discountTag = plan?.etiqueta_ajuste?.trim() || 'Descuento anticipado';

    return {
        showBreakdown,
        showFinancingLine: !hideSurcharge && effectiveRecargo > 0,
        showPlanDiscountLine: !hidePlanDiscount && effectivePlanDiscount > 0,
        lines: displayLines,
        subtotalDisplayed,
        showSubtotalLine: displayLines.length > 1,
        financingLineLabel: `+ ${financingTag} (${pctDisplay}%)`,
        financingLineAmount: effectiveRecargo,
        planDiscountLineLabel: `- ${discountTag} (${pctDisplay}%)`,
        planDiscountLineAmount: effectivePlanDiscount,
    };
}

/**
 * Convenience builder to extract recurring (or service-only) breakdown lines from a CotizacionData record.
 */
export function buildQuoteBreakdownLines(
    cotizacion: Partial<CotizacionData>,
    cuotas: number,
    options?: { isServiceOnly?: boolean; compactMonthlySuffix?: boolean },
): BreakdownLineInput[] {
    const isServiceOnly = Boolean(options?.isServiceOnly);
    const compactMonthlySuffix = Boolean(options?.compactMonthlySuffix);
    const lines: BreakdownLineInput[] = [];
    const modulos = parseModules(cotizacion.modulos_adicionales);

    const licenciaBase = Number(cotizacion.costo_plan_anual) || 0;
    if (licenciaBase > 0) {
        const planLabel = cotizacion.plan_nombre ? ` ${cotizacion.plan_nombre}` : '';
        lines.push({
            key: 'base-license',
            label: `Licencia${planLabel}`,
            baseAmount: licenciaBase,
            isFinanceable: true,
        });
    }

    modulos.forEach((mod: any, idx: number) => {
        const mp = getModulePlanPricing(mod, cuotas);
        if (mp.amount > 0) {
            const suffix = mp.usesExplicitMonthly
                ? (compactMonthlySuffix ? ' (Mensual)' : ` ($${mp.monthlyRate.toLocaleString()}/mes)`)
                : (Number(mod.pago_unico) > 0 && !compactMonthlySuffix ? ' (Suscripción)' : '');
            lines.push({
                key: `mod-rec-${idx}`,
                label: `${mod.nombre || 'Módulo'}${suffix}`,
                baseAmount: mp.amount,
                isFinanceable: !mp.usesExplicitMonthly,
            });
        } else if (isServiceOnly && Number(mod.pago_unico) > 0) {
            lines.push({
                key: `mod-once-${idx}`,
                label: mod.nombre || 'Servicio',
                baseAmount: Number(mod.pago_unico),
                isFinanceable: true,
            });
        }
    });

    if (isServiceOnly && Number(cotizacion.costo_implementacion) > 0) {
        lines.push({
            key: 'impl-base',
            label: 'Implementación',
            baseAmount: Number(cotizacion.costo_implementacion),
            isFinanceable: true,
        });
    }

    if (cotizacion.servicio_whatsapp && Number(cotizacion.costo_whatsapp) > 0) {
        lines.push({
            key: 'whatsapp-ai',
            label: compactMonthlySuffix ? 'WhatsApp' : 'WhatsApp AI',
            baseAmount: Number(cotizacion.costo_whatsapp),
            isFinanceable: true,
        });
    }

    return lines;
}


