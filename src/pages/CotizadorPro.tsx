import { useState, useEffect } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, FileText, Receipt, Search, X, Package, Globe, Link2, ChevronRight, Check, Edit2, LayoutGrid, List, ChevronDown } from 'lucide-react';
import { cotizadorService, type CotizadorPaquete, type CotizadorItem, type CotizacionCalculada } from '../services/cotizador';
import { pricingService } from '../services/pricing';
import type { FinancingPlan, PaymentSettings } from '../types/pricing';
import { leadsService } from '../services/leads';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { cotizacionesService } from '../services/cotizaciones';
import { supabase } from '../services/supabase';
import { useAuth } from '../auth/AuthProvider';
import { usePermissions } from '../hooks/usePermissions';
import { pdfService } from '../services/pdfService';
import { buildPlanBreakdownDisplay, shouldShowFinancingBreakdown, formatUnitLabel, getBaseUnit } from '../utils/quoteUtils';
import toast from 'react-hot-toast';
import { logger } from '../utils/logger';

export default function CotizadorPro() {
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const { profile } = useAuth();
    const { hasPermission } = usePermissions();
    const [loading, setLoading] = useState(true);
    const [pasoActual, setPasoActual] = useState(1);

    // Datos
    const [leads, setLeads] = useState<any[]>([]);
    const [paquetes, setPaquetes] = useState<CotizadorPaquete[]>([]);
    const [modulos, setModulos] = useState<CotizadorItem[]>([]);
    const [servicios, setServicios] = useState<CotizadorItem[]>([]);
    const [filtroStep3, setFiltroStep3] = useState<string>('todos');
    const [chipOrder, setChipOrder] = useState<string[]>([]);
    const [dragChip, setDragChip] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<'list' | 'card'>('list');
    const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
    const [searchLead, setSearchLead] = useState('');
    const [showLeadSelector, setShowLeadSelector] = useState(false);

    // Formulario
    const [formData, setFormData] = useState({
        // Paso 1: Cliente  
        usar_lead: false,
        lead_id: null as string | null,
        cliente_nombre: '',
        cliente_empresa: '',
        cliente_email: '',
        cliente_telefono: '',
        cliente_direccion: '',
        volumen_dtes: 0,

        // Paso 2: Paquete
        paquete_id: '',

        // Paso 3: Módulos y servicios
        modulos_ids: [] as string[],
        servicios_ids: [] as string[],

        // Paso 4: Descuento e IVA
        descuento_porcentaje: 0,
        iva_porcentaje: 13,
        incluir_implementacion: true,
        porcentaje_anticipo: undefined as number | undefined,

        // Forma de pago
        forma_pago: 'mensual' as 'anual' | 'mensual',
        meses_pago: 1, // Período de pago: 1, 3, 6, 9, o 12 meses
        recargo_mensual_porcentaje: 20,
        pago_anual_seleccionado: false,
        pago_mensual_seleccionado: false,

        // Notas
        notas: ''
    });

    const [paqueteSugerido, setPaqueteSugerido] = useState<CotizadorPaquete | null>(null);
    const [overrides, setOverrides] = useState<Record<string, number>>({});
    const [monthlyOverrides, setMonthlyOverrides] = useState<Record<string, number>>({});
    const [setupOverrides, setSetupOverrides] = useState<Record<string, number>>({});
    const [implementationOverride, setImplementationOverride] = useState<number | null>(null);
    const [paqueteOverride, setPaqueteOverride] = useState<number | null>(null);
    const [totales, setTotales] = useState<CotizacionCalculada | null>(null);

    // Nuevos estados para pagos dinámicos
    const [financingPlans, setFinancingPlans] = useState<FinancingPlan[]>([]);
    const [paymentSettings, setPaymentSettings] = useState<PaymentSettings | null>(null);
    const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
    // 🆕 Planes para comparativa: el agente selecciona hasta 2 para mostrar al prospecto
    const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>([]);

    // Estados para edición de etiqueta inline
    const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
    const [tempLabelValue, setTempLabelValue] = useState<string>('');
    // Cantidades por ítem (para modelos por_hora, por_unidad)
    const [itemQtys, setItemQtys] = useState<Record<string, number>>({});

    // Permisos de Cotizaciones — controlados desde Matriz de Seguridad (Roles y Permisos).
    // super_admin y company_admin tienen estos permisos habilitados por defecto vía migration.
    // Colaboradores los tienen en FALSE por defecto; el admin los activa desde la UI.
    const canChangePaymentMethod = hasPermission('cotizaciones.change_payment_method') || profile?.role === 'super_admin' || profile?.role === 'company_admin';
    const canEditPrices = hasPermission('cotizaciones.edit_prices') || profile?.role === 'super_admin' || profile?.role === 'company_admin';

    // Estado para widget de precio
    const [isWidgetOpen, setIsWidgetOpen] = useState(true);

    const location = useLocation();

    useEffect(() => {
        const init = async () => {
            const [catalog] = await Promise.all([loadData(), loadLeads()]);

            // Si venimos del chat con un lead específico
            if (location.state?.lead) {
                const l = location.state.lead;
                setFormData(prev => ({
                    ...prev,
                    usar_lead: true,
                    lead_id: l.id,
                    cliente_nombre: l.name || '',
                    cliente_empresa: l.company_name || '',
                    cliente_email: l.email || '',
                    cliente_telefono: l.phone || ''
                }));
            }

            if (id) {
                await loadExistingCotizacion(id, catalog);
            }
        };
        init();
    }, [id, location.state]);

    const loadExistingCotizacion = async (cotId: string, catalog?: { paqData: CotizadorPaquete[], modulosData: CotizadorItem[], serviciosData: CotizadorItem[], plansData: FinancingPlan[] }) => {
        try {
            const cot = await cotizacionesService.getCotizacion(cotId);
            if (!cot) return;

            // Usar catálogo pasado (fresco) o el estado actual como fallback
            const paqList = catalog?.paqData ?? paquetes;
            const modulosList = catalog?.modulosData ?? modulos;
            const serviciosList = catalog?.serviciosData ?? servicios;
            const allCatalogItems = [...modulosList, ...serviciosList];
            const plansData = catalog?.plansData ?? financingPlans;

            // 1. Restaurar paquete por nombre
            const paqueteFound = paqList.find((p: CotizadorPaquete) => p.paquete === cot.plan_nombre);

            // 2. Restaurar módulos y servicios por ID/nombre, separando setup único vs anualidad en híbridos
            const modulosArr = Array.isArray(cot.modulos_adicionales) ? cot.modulos_adicionales : [];
            const modulosIds: string[] = [];
            const serviciosIds: string[] = [];

            const restoredQtys: Record<string, number> = {};
            const restoredOverrides: Record<string, number> = {};
            const restoredMonthlyOverrides: Record<string, number> = {};
            const restoredSetupOverrides: Record<string, number> = {};
            modulosArr.forEach((m: any) => {
                const found = allCatalogItems.find((item: CotizadorItem) => (m.id && item.id === m.id) || item.nombre === m.nombre);
                if (found) {
                    if (found.tipo === 'modulo') modulosIds.push(found.id);
                    else serviciosIds.push(found.id);

                    if (m.cantidad) restoredQtys[found.id] = Number(m.cantidad);

                    const hasCatalogRecurring = (found.precio_anual || 0) > 0 || (found.precio_mensual || 0) > 0 || (found.precio_por_dte || 0) > 0;
                    const hasSavedRecurring = (Number(m.costo_anual) || 0) > 0 || (Number(m.costo_mensual) || 0) > 0;
                    const hasCatalogHybrid = (found.pago_unico || 0) > 0 && hasCatalogRecurring;
                    const hasSavedHybrid = (Number(m.pago_unico) || 0) > 0 && hasSavedRecurring;
                    const isHibrido = hasCatalogHybrid || hasSavedHybrid;

                    const isMonthlyOnlyCatalog = !(found.precio_anual > 0) && (found.precio_mensual > 0);
                    if (m.precio_mensual_explicito && Number(m.costo_mensual) > 0) {
                        restoredMonthlyOverrides[found.id] = Number(m.costo_mensual);
                    }

                    if (isHibrido) {
                        if (!isMonthlyOnlyCatalog && m.costo_anual !== undefined && Number(m.costo_anual) > 0) {
                            restoredOverrides[found.id] = Number(m.costo_anual);
                        }
                        if (m.pago_unico !== undefined) restoredSetupOverrides[found.id] = Number(m.pago_unico);
                    } else if (Number(m.pago_unico) > 0) {
                        restoredOverrides[found.id] = Number(m.pago_unico);
                    } else if (!isMonthlyOnlyCatalog && Number(m.costo_anual) > 0) {
                        restoredOverrides[found.id] = Number(m.costo_anual);
                    }
                }
            });

            if (cot.servicio_whatsapp) {
                const waItem = serviciosList.find((s: CotizadorItem) => s.nombre.toLowerCase().includes('whatsapp'));
                if (waItem && !serviciosIds.includes(waItem.id)) {
                    serviciosIds.push(waItem.id);
                    if (cot.costo_whatsapp != null) restoredOverrides[waItem.id] = Number(cot.costo_whatsapp);
                }
            }
            if ((cot as any).servicio_personalizacion) {
                const persItem = serviciosList.find((s: CotizadorItem) => s.nombre.toLowerCase().includes('personaliz'));
                if (persItem && !serviciosIds.includes(persItem.id)) {
                    serviciosIds.push(persItem.id);
                    if ((cot as any).costo_personalizacion != null) restoredOverrides[persItem.id] = Number((cot as any).costo_personalizacion);
                }
            }

            if (Object.keys(restoredQtys).length > 0) setItemQtys(prev => ({ ...prev, ...restoredQtys }));
            if (Object.keys(restoredOverrides).length > 0) setOverrides(prev => ({ ...prev, ...restoredOverrides }));
            if (Object.keys(restoredMonthlyOverrides).length > 0) setMonthlyOverrides(prev => ({ ...prev, ...restoredMonthlyOverrides }));
            if (Object.keys(restoredSetupOverrides).length > 0) setSetupOverrides(prev => ({ ...prev, ...restoredSetupOverrides }));

            // 3. Restaurar plan de financiamiento
            const planesComparativa = (cot as any).planes_comparativa as string[] | null;
            let primaryPlanId: string | null = null;
            if (planesComparativa && planesComparativa.length > 0) {
                primaryPlanId = planesComparativa[0];
                setSelectedPlanIds(planesComparativa);
            } else if (cot.cuotas) {
                const planByQuotas = plansData.find((p: FinancingPlan) =>
                    Number((p as any).cuotas) === Number(cot.cuotas) ||
                    Number((p as any).meses) === Number(cot.plazo_meses)
                );
                primaryPlanId = planByQuotas?.id ?? null;
                if (primaryPlanId) setSelectedPlanIds([primaryPlanId]);
            }
            if (primaryPlanId) setSelectedPlanId(primaryPlanId);

            // 4. Restaurar overrides de precio (del paquete guardado)
            if (paqueteFound && cot.costo_plan_anual !== paqueteFound.costo_paquete_anual) {
                setPaqueteOverride(cot.costo_plan_anual);
            }
            if (cot.costo_implementacion != null && paqueteFound &&
                cot.costo_implementacion !== paqueteFound.costo_implementacion) {
                setImplementationOverride(cot.costo_implementacion);
            }

            // 5. Restaurar todos los campos del formulario
            setFormData(prev => ({
                ...prev,
                lead_id: cot.lead_id,
                cliente_nombre: cot.nombre_cliente,
                cliente_empresa: cot.empresa_cliente || '',
                cliente_email: cot.email_cliente || '',
                cliente_telefono: cot.telefono_cliente || '',
                cliente_direccion: cot.direccion_cliente || '',
                volumen_dtes: cot.volumen_dtes,
                descuento_porcentaje: cot.descuento_porcentaje,
                iva_porcentaje: cot.iva_porcentaje,
                incluir_implementacion: cot.incluir_implementacion,
                porcentaje_anticipo: cot.metadata?.porcentaje_anticipo !== undefined ? cot.metadata.porcentaje_anticipo : undefined,
                paquete_id: paqueteFound?.id || prev.paquete_id,
                modulos_ids: Array.from(new Set(modulosIds)),
                servicios_ids: Array.from(new Set(serviciosIds)),
                notas: (cot as any).notas || ''
            }));

            // Saltar directo al paso 4 (resumen) si ya teníamos datos cargados
            if (paqueteFound || modulosIds.length > 0 || serviciosIds.length > 0) setPasoActual(4);

        } catch (error) {
            logger.error('Error loading existing cotizacion', error, { action: 'loadExistingCotizacion', cotId });
            toast.error('Error al cargar la cotización para editar');
        }
    };

    // Bloquear scroll del body cuando el modal está abierto
    useEffect(() => {
        if (showLeadSelector) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }

        // Cleanup al desmontar
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [showLeadSelector]);

    // Removed volumen_dtes auto-suggest effect

    useEffect(() => {
        calcularTotales();
    }, [
        formData.paquete_id,
        formData.modulos_ids,
        formData.servicios_ids,
        formData.volumen_dtes,
        formData.incluir_implementacion,
        formData.descuento_porcentaje,
        formData.iva_porcentaje,
        formData.recargo_mensual_porcentaje,
        formData.porcentaje_anticipo,
        overrides,
        monthlyOverrides,
        setupOverrides,
        itemQtys,
        implementationOverride,
        paqueteOverride,
        selectedPlanId,
        financingPlans
    ]);

    const loadData = async () => {
        try {
            setLoading(true);
            const [paqData, itemsData, plansData, settingsData, pricingItemsData] = await Promise.all([
                cotizadorService.getAllPaquetes(),
                cotizadorService.getAllItems(),
                pricingService.getFinancingPlans(profile?.company_id),
                pricingService.getPaymentSettings(profile?.company_id),
                pricingService.getAllPricingItems()
            ]);

            setPaquetes(paqData);

            // Merge pricing_items: deduplicar por ID (no por tipo)
            // Así, items de 'implementacion', 'equipo' o cualquier tipo del Catálogo
            // aparecen en el wizard aunque cotizador_items tenga items del mismo tipo.
            const existingIds = new Set(itemsData.map((i: CotizadorItem) => i.id));
            const extraItems: CotizadorItem[] = pricingItemsData
                .filter((p: any) => p.activo && !existingIds.has(p.id) && (p.tipo !== 'plan' || !paqData.some((paq: any) => (paq.paquete || '').trim().toLowerCase() === (p.nombre || '').trim().toLowerCase())))
                .map((p: any): CotizadorItem => {
                    const meta = p.metadata || {};
                    const isPhysical = p.tipo === 'equipo' || p.tipo === 'partes' || p.tipo === 'repuestos';
                    const controlaStock = Boolean(p.controla_stock ?? meta.controla_stock ?? isPhysical);
                    const modeloPrecio = p.modelo_precio ?? meta.modelo_precio ?? (controlaStock || isPhysical ? 'por_unidad' : undefined);
                    const stockActual = Number(p.stock_actual ?? meta.stock_actual ?? 0);
                    const stockMinimo = Number(p.stock_minimo ?? meta.stock_minimo ?? 0);
                    const precioCompra = Number(p.precio_compra ?? meta.precio_compra ?? 0);
                    const precioUnit = Number(p.precio_unitario ?? meta.precio_unitario ?? p.costo_unico ?? 0);
                    const unidadMedida = p.unidad || meta.unidad_medida || 'und';
                    const isRecurringCatalog = (Number(p.precio_anual) || 0) > 0 || (Number(p.precio_mensual) || 0) > 0 || (Number(p.precio_por_dte) || 0) > 0;

                    return {
                        id: p.id,
                        company_id: p.company_id ?? null,
                        tipo: p.tipo,
                        nombre: p.nombre,
                        codigo: p.codigo,
                        pago_unico: isRecurringCatalog ? (Number(p.costo_unico) || 0) : ((Number(p.costo_unico) || 0) > 0 ? Number(p.costo_unico) : precioUnit),
                        precio_anual: p.precio_anual ?? 0,
                        precio_mensual: p.precio_mensual ?? 0,
                        precio_mensual_explicito: (Number(p.precio_mensual) || 0) > 0,
                        precio_por_dte: p.precio_por_dte ?? 0,
                        incluye_en_paquete: false,
                        activo: p.activo,
                        orden: p.orden ?? 0,
                        descripcion: p.descripcion,
                        modelo_precio: modeloPrecio,
                        unidad: unidadMedida,
                        precio_unitario: precioUnit,
                        cantidad_default: p.cantidad_default ?? 1,
                        stock_actual: stockActual,
                        stock_minimo: stockMinimo,
                        controla_stock: controlaStock,
                        precio_compra: precioCompra,
                        metadata: p.metadata,
                        created_at: p.created_at,
                        updated_at: p.updated_at ?? p.created_at,
                    };
                });

            const rawAllItems: CotizadorItem[] = [...itemsData, ...extraItems];
            const allItems: CotizadorItem[] = rawAllItems.map(item => {
                const isPhysical = item.tipo === 'equipo' || item.tipo === 'partes' || item.tipo === 'repuestos' || item.tipo === 'producto' || item.tipo === 'hardware';
                const controlaStock = Boolean(item.controla_stock ?? item.metadata?.controla_stock ?? isPhysical);
                const modeloPrecio = item.modelo_precio ?? item.metadata?.modelo_precio ?? (controlaStock || isPhysical ? 'por_unidad' : undefined);
                const unitClean = getBaseUnit(item.unidad || item.metadata?.unidad_medida, item.tipo);

                return {
                    ...item,
                    controla_stock: controlaStock,
                    modelo_precio: modeloPrecio,
                    unidad: unitClean
                };
            });

            setModulos(allItems.filter(i => i.tipo === 'modulo'));
            // Capturar TODOS los ítems no-modulo (servicio, equipo, implementacion, etc.)
            setServicios(allItems.filter(i => i.tipo !== 'modulo'));
            setFinancingPlans(plansData);
            setPaymentSettings(settingsData);

            // Configuración Inicial Inteligente
            let defaultPlan: FinancingPlan | undefined = undefined;
            if (plansData.length > 0) {
                // Priorizar plan anual con descuento (pago contado)
                defaultPlan = plansData.find(p => p.tipo_ajuste === 'discount') || plansData[0];
                setSelectedPlanId(defaultPlan.id);
                if (!id) {
                    setSelectedPlanIds([defaultPlan.id]);
                }
            }

            if (settingsData || defaultPlan) {
                // Solo aplicar defaults si NO estamos editando
                if (!id) {
                    setFormData(prev => {
                        const isSingleOrDiscountPlan = defaultPlan?.tipo_ajuste === 'discount' || ((defaultPlan?.cuotas ?? defaultPlan?.meses ?? 1) <= 1);
                        return {
                            ...prev,
                            iva_porcentaje: settingsData?.iva_defecto ?? 13,
                            recargo_mensual_porcentaje: settingsData?.recargo_financiamiento_base ?? 20,
                            descuento_porcentaje: 0,
                            forma_pago: isSingleOrDiscountPlan ? 'anual' : 'mensual',
                            meses_pago: defaultPlan?.meses ?? 1
                        };
                    });
                } else {
                    // En modo edición solo actualizar IVA/recargo base si no están ya asignados
                    setFormData(prev => ({
                        ...prev,
                        recargo_mensual_porcentaje: settingsData?.recargo_financiamiento_base ?? prev.recargo_mensual_porcentaje
                    }));
                }
            }
            return { paqData, modulosData: allItems.filter((i: CotizadorItem) => i.tipo === 'modulo'), serviciosData: allItems.filter((i: CotizadorItem) => i.tipo !== 'modulo'), plansData };
        } catch (error) {
            logger.error('Error loading data', error, { action: 'loadData' });
            toast.error('Error al cargar datos dinámicos');
        } finally {
            setLoading(false);
        }
    };

    const loadLeads = async () => {
        try {
            const { data } = await leadsService.getLeads(1, 1000, profile?.company_id || undefined);
            setLeads(data || []);
        } catch (error) {
            logger.error('Error loading leads', error, { action: 'loadLeads' });
        }
    };

    const handleSeleccionarLead = (lead: any) => {
        setFormData({
            ...formData,
            usar_lead: true,
            lead_id: lead.id,
            cliente_nombre: lead.name || '',
            cliente_empresa: lead.company_name || '',
            cliente_email: lead.email || '',
            cliente_telefono: lead.phone || '',
            cliente_direccion: lead.address || lead.address_line1 || ''
        });
        setShowLeadSelector(false);
        setSearchLead('');
    };

    const buscarPaqueteSugerido = async () => {
        try {
            const paquete = await cotizadorService.buscarPaquetePorDTEs(formData.volumen_dtes);
            if (paquete) {
                setPaqueteSugerido(paquete);
                setFormData(prev => ({ ...prev, paquete_id: paquete.id }));
            }
        } catch (error) {
            logger.error('Error buscando paquete', error, { action: 'buscarPaqueteSugerido', volumenDtes: formData.volumen_dtes });
        }
    };

    // Fuente única de verdad para clasificar y valorar cada ítem (recurrente, setup único, híbrido, mensual/dual)
    const computeQuoteItemPricing = (item: CotizadorItem) => {
        const isPhysical = item.tipo === 'equipo' || item.tipo === 'partes' || item.tipo === 'repuestos';
        const tracksStock = Boolean(item.controla_stock ?? item.metadata?.controla_stock ?? isPhysical);
        const needsQty = item.modelo_precio === 'por_unidad' || item.modelo_precio === 'por_hora' || tracksStock;
        const qty = itemQtys[item.id] ?? (item.cantidad_default || 1);

        const hasAnnual = (item.precio_anual || 0) > 0;
        const hasMonthly = (item.precio_mensual || 0) > 0;
        const hasRecurring = hasAnnual || hasMonthly || (item.precio_por_dte || 0) > 0;
        const hasExplicitMonthly = hasMonthly || monthlyOverrides[item.id] !== undefined;
        const hasSetup = (item.pago_unico || 0) > 0;
        const isHibrido = hasRecurring && hasSetup;

        const baseUnit = item.precio_por_dte > 0
            ? item.precio_por_dte
            : hasRecurring
                ? (hasAnnual ? item.precio_anual : item.precio_mensual)
                : (item.precio_unitario || item.pago_unico || 0);

        const esPagoUnico = !hasRecurring && ((item.pago_unico || 0) > 0 || isPhysical || tracksStock || item.modelo_precio === 'por_unidad');

        const defaultMonthly = hasMonthly ? (needsQty ? item.precio_mensual * qty : item.precio_mensual) : 0;
        const recurringMonthly = esPagoUnico
            ? 0
            : (monthlyOverrides[item.id] !== undefined
                ? monthlyOverrides[item.id]
                : defaultMonthly);

        const defaultAnnual = item.precio_por_dte > 0
            ? (formData.volumen_dtes * item.precio_por_dte)
            : esPagoUnico
                ? (needsQty ? baseUnit * qty : (item.pago_unico || 0))
                : hasAnnual
                    ? (needsQty ? item.precio_anual * qty : item.precio_anual)
                    : Number((recurringMonthly * 12).toFixed(2));

        const calculatedTotal = overrides[item.id] !== undefined ? overrides[item.id] : defaultAnnual;

        const defaultSetup = needsQty ? (item.pago_unico || 0) * qty : (item.pago_unico || 0);
        const setupVal = isHibrido
            ? (formData.incluir_implementacion
                ? (setupOverrides[item.id] !== undefined ? setupOverrides[item.id] : defaultSetup)
                : 0)
            : (esPagoUnico ? calculatedTotal : 0);

        const recurringAnnual = esPagoUnico ? 0 : calculatedTotal;
        const finalMonthly = esPagoUnico
            ? 0
            : (hasExplicitMonthly ? recurringMonthly : Number((recurringAnnual / 12).toFixed(2)));

        return {
            isPhysical,
            tracksStock,
            needsQty,
            qty,
            isHibrido,
            esPagoUnico,
            hasAnnual,
            hasMonthly,
            hasExplicitMonthly,
            isMonthlyOnly: !hasAnnual && hasExplicitMonthly,
            hasDualPricing: hasAnnual && hasExplicitMonthly,
            baseUnit,
            calculatedTotal,
            setupVal,
            recurringAnnual,
            recurringMonthly: finalMonthly,
        };
    };

    const buildPackageWithOverride = (): CotizadorPaquete => {
        const paqueteSeleccionado = paquetes.find(p => p.id === formData.paquete_id);
        const paqueteBase: CotizadorPaquete = paqueteSeleccionado ?? {
            id: '__items_only__',
            company_id: profile?.company_id ?? null,
            paquete: 'Propuesta Personalizada',
            cantidad_dtes: 0,
            costo_paquete_anual: 0,
            costo_paquete_mensual: 0,
            costo_implementacion: 0,
            orden: 0,
            activo: true,
            metadata: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };
        return {
            ...paqueteBase,
            _orig_costo_implementacion: paqueteBase.costo_implementacion,
            ...(paqueteOverride !== null ? { costo_paquete_anual: paqueteOverride } : {}),
            ...(implementationOverride !== null ? { costo_implementacion: implementationOverride } : {})
        };
    };

    const buildSelectedItemsForCalc = (): CotizadorItem[] => {
        return [
            ...modulos.filter(m => formData.modulos_ids.includes(m.id)),
            ...servicios.filter(s => formData.servicios_ids.includes(s.id))
        ].map(item => {
            const p = computeQuoteItemPricing(item);
            return {
                ...item,
                pago_unico: p.setupVal,
                _orig_pago_unico: p.isHibrido ? (item.pago_unico || 0) : undefined,
                precio_anual: p.recurringAnnual,
                precio_mensual: p.recurringMonthly,
                precio_mensual_explicito: p.hasExplicitMonthly,
                es_solo_mensual: p.isMonthlyOnly,
                precio_por_dte: 0,
                cantidad_default: p.qty,
                precio_unitario: p.baseUnit,
                unidad: item.unidad || (item.modelo_precio === 'por_hora' ? 'hr' : 'und'),
            };
        });
    };

    const calcularTotales = () => {
        const paqueteSeleccionado = paquetes.find(p => p.id === formData.paquete_id);
        // Paquete es OPCIONAL: si no hay paquete pero sí hay módulos/servicios, calcular igual
        // usando un paquete vacío (precio 0) como base.
        const tieneItems = formData.modulos_ids.length > 0 || formData.servicios_ids.length > 0;
        if (!paqueteSeleccionado && !tieneItems) {
            setTotales(null);
            return;
        }

        const itemsSeleccionados = buildSelectedItemsForCalc();
        const packageWithOverride = buildPackageWithOverride();

        const selectedPlan = financingPlans.find(p => p.id === selectedPlanId);
        const isSingleOrDiscountPlan = selectedPlan?.tipo_ajuste === 'discount' || ((selectedPlan?.cuotas ?? selectedPlan?.meses ?? 1) <= 1);

        // MOTOR V2: Construir configuración unificada
        const config = {
            forma_pago: (isSingleOrDiscountPlan ? 'anual' : 'mensual') as 'anual' | 'mensual',
            meses: selectedPlan?.meses || 1,
            cuotas: selectedPlan?.cuotas, // V3: Inyectamos cuotas explícitas si existen
            tipo_ajuste: selectedPlan?.tipo_ajuste || 'none',
            tasa_ajuste: selectedPlan?.interes_porcentaje || 0,
            descuento_manual: formData.descuento_porcentaje || 0, // Descuento manual del campo UI
            iva_porcentaje: formData.iva_porcentaje,
            incluir_implementacion: formData.incluir_implementacion,
            metadata: {
                porcentaje_anticipo: formData.porcentaje_anticipo
            }
        };

        const cotizacion = cotizadorService.calcularCotizacion(
            packageWithOverride,
            itemsSeleccionados,
            formData.volumen_dtes,
            config
        );

        setTotales(cotizacion);
    };

    // —————————————————————————————————————————————————————
    // WIZARD INTELIGENTE: Paso 2 (Paquete) es OPCIONAL.
    // Si el tenant no tiene paquetes configurados, se salta automáticamente 1 → 3 → 4.
    // Si el tenant tiene paquetes, el flujo es normal: 1 → 2 → 3 → 4.
    // —————————————————————————————————————————————————————
    // Plan/Paquete ahora se selecciona desde el chip "Plan" en Paso 3 — Paso 2 eliminado del flujo
    const tienePaquetes = false;

    const handleSiguiente = () => {
        if (pasoActual === 1 && !formData.cliente_nombre) {
            toast.error('Ingresa el nombre del cliente');
            return;
        }
        // Auto-skip Paso 2 si el tenant no usa paquetes
        if (pasoActual === 1 && !tienePaquetes) {
            setPasoActual(3);
            return;
        }
        if (pasoActual === 2 && !tienePaquetes) {
            setPasoActual(3);
            return;
        }
        if (pasoActual < 4) {
            setPasoActual(pasoActual + 1);
        }
    };

    const handleAnterior = () => {
        // Al retroceder desde Paso 3 sin paquetes, volver directo a Paso 1
        if (pasoActual === 3 && !tienePaquetes) {
            setPasoActual(1);
            return;
        }
        if (pasoActual > 1) {
            setPasoActual(pasoActual - 1);
        }
    };

    const toggleModulo = (id: string) => {
        setFormData(prev => {
            const isRemoving = prev.modulos_ids.includes(id);
            if (!isRemoving && !itemQtys[id]) {
                setItemQtys(q => ({ ...q, [id]: 1 }));
            }
            return {
                ...prev,
                modulos_ids: isRemoving ? prev.modulos_ids.filter(m => m !== id) : [...prev.modulos_ids, id]
            };
        });
    };

    const toggleServicio = (id: string) => {
        setFormData(prev => {
            const isRemoving = prev.servicios_ids.includes(id);
            if (!isRemoving && !itemQtys[id]) {
                setItemQtys(q => ({ ...q, [id]: 1 }));
            }
            return {
                ...prev,
                servicios_ids: isRemoving ? prev.servicios_ids.filter(s => s !== id) : [...prev.servicios_ids, id]
            };
        });
    };

    const handleGenerar = async () => {
        try {
            const paqueteSeleccionado = paquetes.find(p => p.id === formData.paquete_id) || null;
            // Paquete es OPCIONAL — cotización puede basarse solo en módulos/servicios individuales

            if (!formData.cliente_nombre) {
                toast.error('Debe ingresar el nombre del cliente');
                return;
            }

            if (!profile?.company_id) {
                toast.error('Error: No se pudo obtener la información de la empresa');
                return;
            }

            if (!totales) {
                toast.error('Error: No se han calculado los totales');
                return;
            }

            if (totales.subtotal_recurrente_base > 0 && financingPlans.length > 0 && !selectedPlanId) {
                toast.error('Selecciona al menos una forma de pago');
                return;
            }

            // Detectar servicios seleccionados
            const whatsappSeleccionado = formData.servicios_ids.some(id => {
                const servicio = servicios.find(s => s.id === id);
                return servicio?.nombre.toLowerCase().includes('whatsapp');
            });

            const whatsappServicio = servicios.find(s =>
                formData.servicios_ids.includes(s.id) &&
                s.nombre.toLowerCase().includes('whatsapp')
            );

            const personalizacionSeleccionada = formData.servicios_ids.some(id => {
                const servicio = servicios.find(s => s.id === id);
                return servicio?.nombre.toLowerCase().includes('personaliz');
            });

            const personalizacionServicio = servicios.find(s =>
                formData.servicios_ids.includes(s.id) &&
                s.nombre.toLowerCase().includes('personaliz')
            );

            // Preparar modulos y servicios generales para modulos_adicionales con desglose completo
            const rawSelectedItems = [
                ...modulos.filter(m => formData.modulos_ids.includes(m.id)),
                ...servicios.filter(s =>
                    formData.servicios_ids.includes(s.id) &&
                    !s.nombre.toLowerCase().includes('whatsapp') &&
                    !s.nombre.toLowerCase().includes('personaliz')
                )
            ];

            const todosLosItems = rawSelectedItems.map(item => {
                const p = computeQuoteItemPricing(item);
                return {
                    id: item.id,
                    nombre: item.nombre,
                    tipo: item.tipo,
                    descripcion: item.descripcion || '',
                    cantidad: p.needsQty ? p.qty : 1,
                    precio_unitario: p.baseUnit,
                    total: p.isHibrido ? (p.setupVal + p.recurringAnnual) : p.calculatedTotal,
                    unidad: getBaseUnit(item.unidad || item.metadata?.unidad_medida, item.tipo),
                    // Si es híbrido, guardar setup independiente en pago_unico y suscripción en costo_anual
                    pago_unico: p.setupVal,
                    costo_anual: p.recurringAnnual,
                    costo_mensual: p.recurringMonthly,
                    precio_mensual_explicito: p.hasExplicitMonthly,
                    es_solo_mensual: p.isMonthlyOnly
                };
            });

            // Preparar datos para guardar (formato correcto)
            const cotizacionData = {
                company_id: profile.company_id,
                lead_id: formData.lead_id,
                nombre_cliente: formData.cliente_nombre,
                empresa_cliente: formData.cliente_empresa,
                email_cliente: formData.cliente_email,
                telefono_cliente: formData.cliente_telefono,
                direccion_cliente: formData.cliente_direccion,
                volumen_dtes: formData.volumen_dtes,
                // Si no hay paquete seleccionado, usar nombre genérico basado en ítems
                plan_nombre: paqueteSeleccionado?.paquete || 'Cotización Personalizada',
                costo_plan_anual: paqueteSeleccionado ? (paqueteOverride ?? paqueteSeleccionado.costo_paquete_anual) : 0,
                costo_plan_mensual: paqueteSeleccionado?.costo_paquete_mensual ?? 0,
                // La implementación de ítems híbridos vive en modulos_adicionales[].pago_unico (no duplicar aquí)
                costo_implementacion: formData.incluir_implementacion && paqueteSeleccionado
                    ? (implementationOverride ?? paqueteSeleccionado.costo_implementacion)
                    : 0,
                modulos_adicionales: todosLosItems,
                servicio_whatsapp: whatsappSeleccionado,
                costo_whatsapp: whatsappServicio
                    ? (overrides[whatsappServicio.id] !== undefined
                        ? overrides[whatsappServicio.id]
                        : (whatsappServicio.precio_por_dte > 0
                            ? formData.volumen_dtes * whatsappServicio.precio_por_dte
                            : whatsappServicio.precio_anual))
                    : 0,
                servicio_personalizacion: personalizacionSeleccionada,
                costo_personalizacion: personalizacionServicio
                    ? (overrides[personalizacionServicio.id] !== undefined
                        ? overrides[personalizacionServicio.id]
                        : (personalizacionServicio.pago_unico || personalizacionServicio.precio_anual))
                    : 0,
                subtotal_anual: totales.subtotal_recurrente_base + totales.subtotal_pagos_unicos,
                subtotal_mensual: totales.cuota_mensual,
                descuento_porcentaje: formData.descuento_porcentaje,
                descuento_monto: totales.descuento_monto,
                iva_porcentaje: formData.iva_porcentaje,
                iva_monto: totales.iva_pagos_unicos + totales.iva_monto_recurrente,
                total_anual: totales.total_general,
                total_mensual: (formData.forma_pago === 'mensual' ? totales.cuota_mensual : totales.total_recurrente),
                monto_anticipo: totales.total_pagos_unicos,
                subtotal_anticipo: totales.subtotal_pagos_unicos,
                iva_anticipo: totales.iva_pagos_unicos,
                // TODO: Re-enable after running EJECUTAR_EN_SUPABASE.sql migration
                // subtotal_recurrente: totales.subtotal_recurrente_base,
                // iva_recurrente: totales.iva_monto_recurrente,

                // CORRECCIÓN: Usar valores del plan de financiamiento seleccionado
                tipo_pago: (totales.es_financiado ? 'credito' : 'contado') as 'credito' | 'contado',
                plazo_meses: totales.cuotas, // Usar cuotas como plazo_meses para consistencia
                cuotas: totales.cuotas,
                descripcion_pago: financingPlans.find(p => p.id === selectedPlanId)?.titulo ||
                    (totales.cuotas > 1 ? `${totales.cuotas} Cuotas` : '1 Solo pago'),
                planes_comparativa: selectedPlanIds.length >= 2 ? selectedPlanIds : (selectedPlanId ? [selectedPlanId] : undefined),
                notas: formData.notas?.trim() || undefined,

                incluir_implementacion: formData.incluir_implementacion,
                metadata: {
                    porcentaje_anticipo: formData.porcentaje_anticipo
                },
                estado: 'borrador' as const
            };

            let result;
            if (id) {
                result = await cotizacionesService.updateCotizacion(id, cotizacionData);
                toast.success('✅ Cotización actualizada exitosamente');
            } else {
                result = await cotizacionesService.createCotizacion(cotizacionData);
                toast.success('✅ Cotización creada exitosamente');
            }

            if (location.state?.fromWaChat) {
                try {
                    if (formData.lead_id) {
                        await supabase
                            .from('leads')
                            .update({ status: 'Cotizado' })
                            .eq('id', formData.lead_id);
                    }
                } catch {
                    // soft update
                }
                navigate('/support/chat', {
                    state: {
                        waCircleId: location.state.waCircleId,
                        newWaQuoteId: result.id,
                    },
                    replace: true,
                });
            } else if (location.state?.fromChat) {
                try {
                    toast.loading('Generando PDF oficial...', { id: 'pdf-gen' });
                    const pdfUrl = await pdfService.generateAndUploadQuotePDF(result);
                    toast.success('PDF generado y listo', { id: 'pdf-gen' });

                    navigate('/marketing/chat', {
                        state: {
                            newQuote: { ...result, pdfUrl },
                            conversation_id: location.state.conversation_id,
                            lead: location.state.lead
                        },
                        replace: true
                    });
                } catch (pdfErr: any) {
                    logger.error('PDF generation failed', pdfErr, { action: 'handleGenerar', quoteId: result.id });
                    toast.error(`Falla al crear PDF: ${pdfErr.message || 'Error Desconocido'}`, { id: 'pdf-gen' });
                    navigate('/marketing/chat', {
                        state: {
                            newQuote: result,
                            conversation_id: location.state.conversation_id,
                            lead: location.state.lead
                        },
                        replace: true
                    });
                }
            } else {
                navigate('/cotizaciones');
            }
        } catch (error: any) {
            logger.error('Error procesando cotización', error, { action: 'handleGenerar' });
            const errorMessage = error?.message || error?.toString() || 'Error al procesar cotización';
            toast.error(`Error: ${errorMessage}`);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-4 text-gray-600">Cargando cotizador...</p>
                </div>
            </div>
        );
    }

    return (
        <>
            <div className="max-w-5xl mx-auto space-y-4 sm:space-y-6 pb-48 md:pb-10">
                {/* Header — compact on mobile */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-lg sm:text-2xl font-extrabold text-[#4449AA]">📋 Nueva Cotización</h1>
                        <p className="text-xs sm:text-sm text-gray-400 mt-0.5">Sistema de cotización profesional — Servicios, Productos y Paquetes</p>
                    </div>
                    {location.state?.fromWaChat ? (
                        <button
                            type="button"
                            onClick={() =>
                                navigate('/support/chat', {
                                    state: { waCircleId: location.state.waCircleId },
                                    replace: true,
                                })
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF0FF] hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 transition"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Volver al chat de WhatsApp{formData.cliente_nombre ? ` · ${formData.cliente_nombre}` : ''}</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Volver</span>
                        </button>
                    )}
                </div>

                {/* ── Indicador de Pasos: Progressive Compact ── */}
                <div className="bg-white rounded-2xl shadow-sm border border-gray-100 px-4 py-5">
                    <div className="flex items-center w-full">
                        {/* Si no tiene paquetes: mostrar 3 pasos en lugar de 4 */}
                        {(tienePaquetes ? [1, 2, 3, 4] : [1, 3, 4]).map((paso, idx, arr) => {
                            const LABELS: Record<number, string> = { 1: 'Cliente', 2: 'Paquete', 3: 'Ítems', 4: 'Resumen' };
                            const visualIndex = idx + 1;
                            const isCompleted = pasoActual > paso;
                            const isActive = paso === pasoActual;

                            return (
                                <div key={paso} className={`flex items-center ${idx < arr.length - 1 ? 'flex-1' : ''}`}>
                                    {/* ── Step node ── */}
                                    {isCompleted ? (
                                        // Completed → micro checkmark
                                        <div className="w-6 h-6 rounded-full bg-[#4449AA] flex-shrink-0 flex items-center justify-center shadow-sm ring-2 ring-[#4449AA]/10 transition-all duration-500">
                                            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                            </svg>
                                        </div>
                                    ) : isActive ? (
                                        // Active → branded pill with label
                                        <div className="flex-shrink-0 flex items-center gap-1.5 bg-[#4449AA] text-white px-3 py-1.5 rounded-full shadow-md shadow-[#4449AA]/25 transition-all duration-500">
                                            <span className="text-[11px] font-black w-4 h-4 bg-white/20 rounded-full flex items-center justify-center leading-none">{visualIndex}</span>
                                            <span className="text-[11px] font-black tracking-wide">{LABELS[paso]}</span>
                                        </div>
                                    ) : (
                                        // Future → small circle + mini label
                                        <div className="flex-shrink-0 flex flex-col items-center gap-0.5">
                                            <div className="w-7 h-7 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center transition-all duration-300">
                                                <span className="text-xs font-bold text-gray-400">{visualIndex}</span>
                                            </div>
                                        </div>
                                    )}

                                    {/* ── Connecting line ── */}
                                    {idx < arr.length - 1 && (
                                        <div className="flex-1 mx-2 h-[2px] bg-gray-100 relative overflow-hidden rounded-full">
                                            <div
                                                className="absolute inset-y-0 left-0 bg-[#4449AA] rounded-full transition-all duration-700 ease-out"
                                                style={{ width: isCompleted ? '100%' : '0%' }}
                                            />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Contenido */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
                    {/* PASO 1: Cliente */}
                    {pasoActual === 1 && (
                        <div className="space-y-6">
                            <div>
                                <h2 className="text-lg sm:text-2xl font-extrabold text-[#4449AA] mb-1">Información del Cliente</h2>
                                <p className="text-xs sm:text-sm text-gray-400">Configure los detalles del cliente para esta cotización</p>
                            </div>

                            {/* ── Inline Lead Link chip ── */}
                            {!formData.usar_lead ? (
                                // Empty state — compact tappable row
                                <button
                                    onClick={() => setShowLeadSelector(true)}
                                    className="w-full flex items-center gap-3 px-4 py-3.5 bg-gray-50 hover:bg-[#4449AA]/5 border border-dashed border-gray-200 hover:border-[#4449AA]/40 rounded-2xl transition-all duration-200 active:scale-[0.98] group"
                                >
                                    <div className="w-9 h-9 rounded-xl bg-[#4449AA]/10 flex items-center justify-center flex-shrink-0 group-hover:bg-[#4449AA]/15 transition-colors">
                                        <Link2 className="w-4 h-4 text-[#4449AA]" />
                                    </div>
                                    <div className="flex-1 text-left">
                                        <p className="text-sm font-semibold text-gray-700">Vincular a Lead existente</p>
                                        <p className="text-[11px] text-gray-400 leading-tight">Auto-completa nombre, email y empresa</p>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-[#4449AA] group-hover:translate-x-0.5 transition-all flex-shrink-0" />
                                </button>
                            ) : (
                                // Linked state — avatar + info chip
                                <div className="w-full flex items-center gap-3 px-4 py-3 bg-[#4449AA]/5 border border-[#4449AA]/20 rounded-2xl">
                                    <div className="w-9 h-9 rounded-full bg-[#4449AA] flex items-center justify-center flex-shrink-0 text-white font-black text-sm shadow-sm">
                                        {(formData.cliente_nombre || 'L')[0].toUpperCase()}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-bold text-gray-900 truncate leading-tight">{formData.cliente_nombre}</p>
                                        {formData.cliente_email && (
                                            <p className="text-[11px] text-gray-400 truncate leading-tight">{formData.cliente_email}</p>
                                        )}
                                    </div>
                                    <span className="text-[9px] font-black text-[#4449AA] bg-[#4449AA]/10 px-2 py-0.5 rounded-full uppercase tracking-widest flex-shrink-0">Lead</span>
                                    <button
                                        onClick={() => {
                                            setFormData({ ...formData, usar_lead: false, lead_id: null, cliente_nombre: '', cliente_email: '' });
                                        }}
                                        className="w-7 h-7 rounded-lg hover:bg-red-50 flex items-center justify-center text-gray-300 hover:text-red-400 transition-colors flex-shrink-0"
                                        title="Desvincular Lead"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            )}

                            {/* Formulario de Datos */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        Nombre del Cliente *
                                    </label>
                                    <Input
                                        value={formData.cliente_nombre}
                                        onChange={(e) => setFormData({ ...formData, cliente_nombre: e.target.value })}
                                        placeholder="Empresa ABC S.A."
                                        disabled={formData.usar_lead}
                                        className={formData.usar_lead ? 'bg-gray-100 cursor-not-allowed' : ''}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        Email
                                    </label>
                                    <Input
                                        type="email"
                                        value={formData.cliente_email}
                                        onChange={(e) => setFormData({ ...formData, cliente_email: e.target.value })}
                                        placeholder="contacto@empresa.com"
                                        disabled={formData.usar_lead}
                                        className={formData.usar_lead ? 'bg-gray-100 cursor-not-allowed border-gray-100' : ''}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        Empresa
                                    </label>
                                    <Input
                                        value={formData.cliente_empresa}
                                        onChange={(e) => setFormData({ ...formData, cliente_empresa: e.target.value })}
                                        placeholder="Nombre de la Empresa"
                                        disabled={formData.usar_lead}
                                        className={formData.usar_lead ? 'bg-gray-100 cursor-not-allowed border-gray-100' : ''}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        Teléfono
                                    </label>
                                    <Input
                                        value={formData.cliente_telefono}
                                        onChange={(e) => setFormData({ ...formData, cliente_telefono: e.target.value })}
                                        placeholder="7000-0000"
                                        disabled={formData.usar_lead}
                                        className={formData.usar_lead ? 'bg-gray-100 cursor-not-allowed border-gray-100' : ''}
                                    />
                                </div>

                                <div className="md:col-span-2">
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        Dirección Fiscal o Entrega
                                    </label>
                                    <Input
                                        value={formData.cliente_direccion}
                                        onChange={(e) => setFormData({ ...formData, cliente_direccion: e.target.value })}
                                        placeholder="Calle 123, Ciudad"
                                        disabled={formData.usar_lead}
                                        className={formData.usar_lead ? 'bg-gray-100 cursor-not-allowed border-gray-100' : ''}
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* PASO 2: Paquete (Opcional) */}
                    {pasoActual === 2 && (
                        <div className="space-y-4">
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <h2 className="text-lg font-bold text-[#4449AA]">Seleccionar Paquete Base</h2>
                                    <p className="text-xs text-gray-400 mt-0.5">Opcional — puedes cotizar solo con servicios o productos individuales</p>
                                </div>
                                {formData.paquete_id && (
                                    <button
                                        onClick={() => setFormData(prev => ({ ...prev, paquete_id: '' }))}
                                        className="text-xs text-gray-400 hover:text-red-500 transition-colors shrink-0 flex items-center gap-1"
                                    >
                                        <X className="w-3 h-3" /> Quitar selección
                                    </button>
                                )}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {paquetes.length === 0 ? (
                                    <div className="col-span-full py-10 text-center bg-indigo-50 rounded-2xl border-2 border-dashed border-indigo-200">
                                        <Package className="w-10 h-10 text-indigo-300 mx-auto mb-3" />
                                        <p className="text-gray-700 font-bold mb-1">Sin paquetes configurados</p>
                                        <p className="text-sm text-gray-500 mb-4">No hay problema — puedes agregar servicios y productos individuales en el siguiente paso.</p>
                                        <button
                                            onClick={handleSiguiente}
                                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#4449AA] text-white text-sm font-bold rounded-xl shadow-md hover:bg-[#3a3f99] transition-all"
                                        >
                                            Continuar sin paquete <ArrowRight className="w-4 h-4" />
                                        </button>
                                    </div>
                                ) : (
                                    paquetes.map((paquete) => (
                                        <div
                                            key={paquete.id}
                                            onClick={() => setFormData({ ...formData, paquete_id: paquete.id })}
                                            className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${formData.paquete_id === paquete.id
                                                ? 'border-blue-600 bg-blue-50'
                                                : 'border-gray-200 hover:border-blue-300'
                                                }`}
                                        >
                                            <div className="flex items-center justify-between mb-2">
                                                <h3 className="font-bold text-lg text-[#4449AA]">
                                                    {paquete.paquete}
                                                </h3>
                                            </div>
                                            <p className="text-2xl font-extrabold text-green-600">
                                                ${paquete.costo_paquete_anual.toFixed(2)}/año
                                            </p>
                                            <p className="text-sm text-gray-500">
                                                + ${paquete.costo_implementacion.toFixed(2)} implementación
                                            </p>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {/* PASO 3: Cat\u00e1logo — \u00cdtems, M\u00f3dulos y Servicios (Multi-industria) */}
                    {pasoActual === 3 && (() => {
                        const todosLosItems = [...modulos, ...servicios];
                        const MODELO_LABELS: Record<string, { label: string; color: string; icon: string }> = {
                            precio_fijo:         { label: 'Fijo',            color: '#6366f1', icon: '💰' },
                            por_hora:            { label: 'Por Hora',        color: '#f59e0b', icon: '⏱️' },
                            por_unidad:          { label: 'Und.',            color: '#10b981', icon: '📦' },
                            suscripcion_mensual: { label: 'Mensual',         color: '#3b82f6', icon: '🔁' },
                            suscripcion_anual:   { label: 'Anual',           color: '#8b5cf6', icon: '📅' },
                            suscripcion_dual:    { label: 'Mensual / Anual', color: '#4f46e5', icon: '🔁' },
                            implementacion:      { label: 'Setup+',          color: '#ef4444', icon: '🚀' },
                            por_volumen:         { label: 'Volumen',         color: '#14b8a6', icon: '📊' },
                        };

                        const updateItemQty = (itemId: string, q: number) => {
                            setItemQtys(prev => ({ ...prev, [itemId]: q }));
                            setOverrides(prev => { const n = { ...prev }; delete n[itemId]; return n; });
                            setMonthlyOverrides(prev => { const n = { ...prev }; delete n[itemId]; return n; });
                        };

                        const toggleExpand = (id: string, e: React.MouseEvent) => {
                            e.stopPropagation();
                            setExpandedItems(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
                        };

                        // ── CARD renderer (items) ──
                        const renderItemCard = (item: typeof todosLosItems[0], isModulo: boolean) => {
                            const isSelected = isModulo ? formData.modulos_ids.includes(item.id) : formData.servicios_ids.includes(item.id);
                            const toggle = isModulo ? () => toggleModulo(item.id) : () => toggleServicio(item.id);
                            const p = computeQuoteItemPricing(item);
                            const modelo = (p.tracksStock || p.isPhysical || (item as any).modelo_precio === 'por_unidad')
                                ? 'por_unidad'
                                : (p.hasDualPricing
                                    ? 'suscripcion_dual'
                                    : (p.isMonthlyOnly
                                        ? 'suscripcion_mensual'
                                        : ((item as any).modelo_precio || (p.esPagoUnico ? 'precio_fijo' : 'suscripcion_anual'))));
                            const meta = MODELO_LABELS[modelo] || MODELO_LABELS.precio_fijo;
                            const { needsQty, qty } = p;
                            const stockActual = Number(item.stock_actual ?? item.metadata?.stock_actual ?? 0);
                            const unitLabel = getBaseUnit(item.unidad, item.tipo);
                            const baseUnitPrice = p.baseUnit;
                            const currentPrice = p.isMonthlyOnly ? p.recurringMonthly : p.calculatedTotal;

                            return (
                                <div key={item.id} onClick={toggle}
                                    className={`relative flex flex-col p-5 rounded-2xl border-2 cursor-pointer transition-all duration-200 min-h-[180px] ${
                                        isSelected ? 'border-[#4449AA] bg-[#4449AA]/5 shadow-md' : 'border-gray-100 hover:border-[#4449AA]/40 bg-white hover:shadow-md'
                                    }`}>
                                    <div className="flex items-start justify-between mb-2">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full" style={{ backgroundColor: `${meta.color}15`, color: meta.color }}>{meta.icon} {meta.label}</span>
                                            {p.tracksStock && (
                                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                                                    stockActual <= 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'
                                                }`}>
                                                    Stock: {stockActual}
                                                </span>
                                            )}
                                        </div>
                                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${isSelected ? 'bg-[#4449AA] border-[#4449AA]' : 'border-gray-300'}`}>
                                            {isSelected && <Check className="w-3 h-3 text-white" />}
                                        </div>
                                    </div>
                                    <p className={`text-sm font-bold leading-snug ${isSelected ? 'text-[#4449AA]' : 'text-gray-800'}`}>{item.nombre}</p>
                                    {item.descripcion && <p className="text-[11px] text-gray-400 mt-1 line-clamp-2 flex-1 leading-relaxed">{item.descripcion}</p>}
                                    
                                    {isSelected && needsQty ? (
                                        <div className="flex items-center justify-between mt-auto pt-3 border-t border-gray-100" onClick={e => e.stopPropagation()}>
                                            <div className="flex items-center bg-amber-50 border border-amber-200 rounded-lg p-0.5">
                                                <button
                                                    type="button"
                                                    className="w-6 h-6 rounded flex items-center justify-center font-black text-amber-700 hover:bg-amber-100 text-xs"
                                                    onClick={() => updateItemQty(item.id, Math.max(1, qty - 1))}
                                                >-</button>
                                                <span className="w-7 text-center font-black text-amber-700 text-xs">{qty}</span>
                                                <button
                                                    type="button"
                                                    className="w-6 h-6 rounded flex items-center justify-center font-black text-amber-700 hover:bg-amber-100 text-xs"
                                                    onClick={() => updateItemQty(item.id, qty + 1)}
                                                >+</button>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-sm font-black text-[#4449AA]">${currentPrice.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</p>
                                                <p className="text-[9px] text-gray-400">${baseUnitPrice.toLocaleString()}/{unitLabel}</p>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="mt-auto pt-3 border-t border-gray-100 flex items-end justify-between gap-2">
                                            <div>
                                                <p className="text-[10px] text-gray-400">
                                                    {needsQty
                                                        ? `por ${unitLabel}`
                                                        : p.isHibrido
                                                            ? `${p.isMonthlyOnly ? '/mes' : '/año'} + $${(item.pago_unico || 0).toLocaleString()} setup`
                                                            : p.esPagoUnico
                                                                ? 'Pago único'
                                                                : item.precio_por_dte > 0
                                                                    ? 'Por volumen'
                                                                    : p.isMonthlyOnly
                                                                        ? '/mes'
                                                                        : '/año'}
                                                </p>
                                                {p.hasDualPricing && (
                                                    <p className="text-[10px] font-bold text-indigo-600 mt-0.5">
                                                        ${p.recurringMonthly.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}/mes
                                                    </p>
                                                )}
                                            </div>
                                            <p className={`text-base font-black ${isSelected ? 'text-[#4449AA]' : 'text-gray-700'}`}>${currentPrice.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</p>
                                        </div>
                                    )}
                                </div>
                            );
                        };

                        // ── CARD renderer (paquetes/plan) ──
                        const renderPaqueteCard = (paq: CotizadorPaquete) => {
                            const isSel = formData.paquete_id === paq.id;
                            return (
                                <div key={paq.id} onClick={() => setFormData(prev => ({ ...prev, paquete_id: isSel ? '' : paq.id }))}
                                    className={`relative flex flex-col p-5 rounded-2xl border-2 cursor-pointer transition-all duration-200 min-h-[180px] ${
                                        isSel ? 'border-[#4449AA] bg-[#4449AA]/5 shadow-md' : 'border-gray-100 hover:border-[#4449AA]/40 bg-white hover:shadow-md'
                                    }`}>
                                    <div className="flex items-start justify-between mb-3">
                                        <span className="text-[10px] font-black px-2 py-1 rounded-full bg-violet-50 text-violet-700">📦 Plan</span>
                                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center ${isSel ? 'bg-[#4449AA] border-[#4449AA]' : 'border-gray-300'}`}>
                                            {isSel && <Check className="w-3 h-3 text-white" />}
                                        </div>
                                    </div>
                                    <p className={`text-sm font-bold ${isSel ? 'text-[#4449AA]' : 'text-gray-800'}`}>{paq.paquete}</p>
                                    {paq.descripcion && <p className="text-[11px] text-gray-400 mt-2 line-clamp-3 flex-1 leading-relaxed">{paq.descripcion}</p>}
                                    <div className="mt-auto pt-3 border-t border-gray-100">
                                        <p className={`text-base font-black ${isSel ? 'text-[#4449AA]' : 'text-gray-700'}`}>${paq.costo_paquete_anual.toLocaleString()}</p>
                                        <p className="text-[10px] text-gray-400">/año{paq.costo_implementacion > 0 ? ` + $${paq.costo_implementacion.toLocaleString()} setup` : ''}</p>
                                    </div>
                                </div>
                            );
                        };

                        const renderItemRow = (item: typeof todosLosItems[0], isModulo: boolean) => {
                            const isSelected = isModulo
                                ? formData.modulos_ids.includes(item.id)
                                : formData.servicios_ids.includes(item.id);
                            const toggle = isModulo ? () => toggleModulo(item.id) : () => toggleServicio(item.id);
                            const p = computeQuoteItemPricing(item);
                            const modelo = (p.tracksStock || p.isPhysical || (item as any).modelo_precio === 'por_unidad')
                                ? 'por_unidad'
                                : (p.hasDualPricing
                                    ? 'suscripcion_dual'
                                    : (p.isMonthlyOnly
                                        ? 'suscripcion_mensual'
                                        : ((item as any).modelo_precio || (p.esPagoUnico ? 'precio_fijo' : 'suscripcion_anual'))));
                            const meta = MODELO_LABELS[modelo] || MODELO_LABELS.precio_fijo;
                            const { needsQty, qty } = p;
                            const stockActual = Number(item.stock_actual ?? item.metadata?.stock_actual ?? 0);
                            const unitLabel = getBaseUnit(item.unidad, item.tipo);
                            const baseUnitPrice = p.baseUnit;
                            const currentPrice = p.isMonthlyOnly ? p.recurringMonthly : p.calculatedTotal;

                            const isExpanded = expandedItems.has(item.id);
                            return (
                                <div key={item.id} className={`rounded-2xl border-2 overflow-hidden transition-all duration-200 ${isSelected ? 'border-[#4449AA] shadow-sm' : 'border-gray-100 hover:border-gray-200'}`}>
                                    <div onClick={toggle} className={`flex items-center justify-between p-4 cursor-pointer transition-all duration-150 ${isSelected ? 'bg-[#4449AA]/5' : 'bg-white hover:bg-gray-50/50'}`}>
                                        {/* Checkbox + Info */}
                                        <div className="flex items-center gap-3 flex-1 min-w-0">
                                            <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-all ${isSelected ? 'bg-[#4449AA] border-[#4449AA]' : 'border-gray-300'}`}>
                                                {isSelected && <Check className="w-3 h-3 text-white" />}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <p className={`text-sm font-bold truncate ${isSelected ? 'text-[#4449AA]' : 'text-gray-800'}`}>{item.nombre}</p>
                                                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full flex-shrink-0" style={{ backgroundColor: `${meta.color}15`, color: meta.color }}>{meta.icon} {meta.label}</span>
                                                    {p.tracksStock && (
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                            stockActual <= 0
                                                                ? 'bg-rose-100 text-rose-700'
                                                                : stockActual < qty && isSelected
                                                                    ? 'bg-amber-100 text-amber-800'
                                                                    : 'bg-emerald-50 text-emerald-700'
                                                        }`}>
                                                            {stockActual <= 0 ? 'Sin stock' : `Stock: ${stockActual}`}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.descripcion && <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-1">{item.descripcion}</p>}
                                            </div>
                                        </div>
                                        {/* Precio + expand */}
                                        <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                                            <div onClick={e => e.stopPropagation()}>
                                                {isSelected && needsQty ? (
                                                    <div className="flex flex-col items-end gap-1">
                                                        <div className="flex items-center bg-amber-50 border border-amber-200 rounded-lg p-0.5">
                                                            <button
                                                                type="button"
                                                                className="w-6 h-6 rounded flex items-center justify-center font-black text-amber-700 hover:bg-amber-200/60 transition-colors text-xs"
                                                                onClick={() => updateItemQty(item.id, Math.max(1, qty - 1))}
                                                            >-</button>
                                                            <input
                                                                type="number"
                                                                min={1}
                                                                className="w-12 text-center font-black text-amber-800 bg-transparent outline-none text-xs"
                                                                value={qty}
                                                                onChange={e => updateItemQty(item.id, Math.max(1, Number(e.target.value)))}
                                                            />
                                                            <button
                                                                type="button"
                                                                className="w-6 h-6 rounded flex items-center justify-center font-black text-amber-700 hover:bg-amber-200/60 transition-colors text-xs"
                                                                onClick={() => updateItemQty(item.id, qty + 1)}
                                                            >+</button>
                                                            <span className="text-[10px] text-amber-600 font-bold pr-1.5">{unitLabel}</span>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="text-sm font-black text-[#4449AA]">${currentPrice.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</p>
                                                            <p className="text-[10px] text-gray-400">${baseUnitPrice.toLocaleString()} / {unitLabel}</p>
                                                        </div>
                                                    </div>
                                                ) : isSelected && canEditPrices ? (
                                                    p.isMonthlyOnly ? (
                                                        <div className="flex flex-col items-end gap-0.5">
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-xs text-gray-400 font-bold">$</span>
                                                                <input
                                                                    type="number"
                                                                    className="w-24 text-right font-bold text-[#4449AA] border border-[#4449AA]/30 rounded-lg px-2 py-1 bg-white focus:ring-2 focus:ring-[#4449AA]/30 outline-none text-sm"
                                                                    value={monthlyOverrides[item.id] ?? p.recurringMonthly}
                                                                    onChange={e => {
                                                                        const raw = Number(e.target.value);
                                                                        const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                                                                        setMonthlyOverrides(prev => ({ ...prev, [item.id]: val }));
                                                                        setOverrides(prev => { const n = { ...prev }; delete n[item.id]; return n; });
                                                                    }}
                                                                />
                                                                <span className="text-[10px] text-gray-400 font-bold">/mes</span>
                                                            </div>
                                                            {p.isHibrido && (
                                                                <span className="text-[10px] text-gray-400">+ ${(item.pago_unico || 0).toLocaleString()} setup</span>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <div className="flex flex-col items-end gap-0.5">
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-xs text-gray-400 font-bold">$</span>
                                                                <input
                                                                    type="number"
                                                                    className="w-24 text-right font-bold text-[#4449AA] border border-[#4449AA]/30 rounded-lg px-2 py-1 bg-white focus:ring-2 focus:ring-[#4449AA]/30 outline-none text-sm"
                                                                    value={overrides[item.id] ?? p.calculatedTotal}
                                                                    onChange={e => setOverrides({ ...overrides, [item.id]: Number(e.target.value) })}
                                                                />
                                                                <span className="text-[10px] text-gray-400 font-bold">{p.esPagoUnico ? 'único' : item.precio_por_dte > 0 ? '/vol' : '/año'}</span>
                                                            </div>
                                                            {p.hasDualPricing && (
                                                                <span className="text-[10px] font-bold text-indigo-600">
                                                                    ${p.recurringMonthly.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}/mes
                                                                </span>
                                                            )}
                                                        </div>
                                                    )
                                                ) : (
                                                    <div className="text-right">
                                                        <p className={`text-sm font-black ${isSelected ? 'text-[#4449AA]' : 'text-gray-700'}`}>${currentPrice.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</p>
                                                        {item.precio_por_dte > 0 && !overrides[item.id] && <p className="text-[10px] text-gray-400">{formData.volumen_dtes} × ${item.precio_por_dte}</p>}
                                                        <p className="text-[10px] text-gray-400">
                                                            {needsQty
                                                                ? `por ${unitLabel}`
                                                                : p.isHibrido
                                                                    ? `${p.isMonthlyOnly ? '/mes' : '/año'} + $${(item.pago_unico || 0).toLocaleString()} setup`
                                                                    : p.esPagoUnico
                                                                        ? 'Pago único'
                                                                        : item.precio_por_dte > 0
                                                                            ? 'Por volumen'
                                                                            : p.isMonthlyOnly
                                                                                ? '/mes'
                                                                                : '/año'}
                                                        </p>
                                                        {p.hasDualPricing && (
                                                            <p className="text-[10px] font-bold text-indigo-600">
                                                                ${p.recurringMonthly.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}/mes
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            {item.descripcion && (
                                                <button onClick={e => toggleExpand(item.id, e)} className={`p-1.5 rounded-lg transition-all hover:bg-gray-100 ${isExpanded ? 'bg-gray-100' : ''}`}>
                                                    <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    {/* Expanded detail */}
                                    {isExpanded && item.descripcion && (
                                        <div className={`px-5 py-4 border-t ${isSelected ? 'bg-[#4449AA]/5 border-[#4449AA]/20' : 'bg-gray-50 border-gray-100'}`}>
                                            <p className="text-sm text-gray-600 leading-relaxed">{item.descripcion}</p>
                                            <div className="flex gap-2 mt-3 flex-wrap">
                                                {item.pago_unico > 0 && <span className="text-xs bg-purple-50 text-purple-700 font-bold px-2 py-1 rounded-lg">💳 {p.isHibrido ? 'Setup inicial' : 'Pago único'}: ${item.pago_unico.toLocaleString()}</span>}
                                                {item.precio_mensual > 0 && <span className="text-xs bg-blue-50 text-blue-700 font-bold px-2 py-1 rounded-lg">🔁 Mensual: ${item.precio_mensual.toLocaleString()}</span>}
                                                {item.precio_anual > 0 && <span className="text-xs bg-indigo-50 text-indigo-700 font-bold px-2 py-1 rounded-lg">📅 Anual: ${item.precio_anual.toLocaleString()}</span>}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        };

                        // Agrupar no-modulos por tipo
                        const gruposServicios = servicios.reduce((acc: Record<string, typeof servicios>, item) => {
                            const key = item.tipo || 'otros';
                            acc[key] = [...(acc[key] || []), item];
                            return acc;
                        }, {});
                        const TIPO_LABELS: Record<string, string> = {
                            plan: 'Plan', modulo: 'Módulos', servicio: 'Servicios',
                            implementacion: 'Implementación', equipo: 'Equipos', partes: 'Partes', repuestos: 'Repuestos', otros: 'Otros',
                        };
                        const hasPlanPaquetes = paquetes.length > 0;
                        const hasPlanItems = (gruposServicios['plan']?.length || 0) > 0;
                        const categoriasBase = [
                            ...(hasPlanPaquetes || hasPlanItems ? ['plan'] : []),
                            ...(modulos.length > 0 ? ['modulo'] : []),
                            ...Object.keys(gruposServicios).filter(t => t !== 'plan')
                        ];
                        const categoriasOrdenadas = chipOrder.length > 0
                            ? chipOrder.filter(c => categoriasBase.includes(c)).concat(categoriasBase.filter(c => !chipOrder.includes(c)))
                            : categoriasBase;
                        const conteo: Record<string, number> = {
                            plan: paquetes.length + (gruposServicios['plan']?.length || 0),
                            modulo: modulos.length,
                            ...Object.fromEntries(Object.entries(gruposServicios).filter(([t]) => t !== 'plan').map(([t, it]) => [t, it.length]))
                        };
                        const totalItems = paquetes.length + modulos.length + servicios.length;

                        // Render fila de plan/paquete
                        const renderPaqueteRow = (paq: CotizadorPaquete) => {
                            const isSel = formData.paquete_id === paq.id;
                            return (
                                <div key={paq.id} onClick={() => setFormData(prev => ({ ...prev, paquete_id: isSel ? '' : paq.id }))}
                                    className={`flex items-center justify-between p-4 rounded-2xl border-2 cursor-pointer transition-all duration-150 ${
                                        isSel ? 'border-[#4449AA] bg-[#4449AA]/5 shadow-sm' : 'border-gray-100 hover:border-gray-200 bg-white hover:bg-gray-50/50'
                                    }`}>
                                    <div className="flex items-center gap-3 flex-1 min-w-0">
                                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                                            isSel ? 'bg-[#4449AA] border-[#4449AA]' : 'border-gray-300'
                                        }`}>{isSel && <Check className="w-3 h-3 text-white" />}</div>
                                        <div className="min-w-0">
                                            <p className={`text-sm font-bold truncate ${isSel ? 'text-[#4449AA]' : 'text-gray-800'}`}>{paq.paquete}</p>
                                            {paq.descripcion && <p className="text-[11px] text-gray-400 line-clamp-1">{paq.descripcion}</p>}
                                        </div>
                                    </div>
                                    <div className="text-right flex-shrink-0 ml-4">
                                        <p className={`text-sm font-black ${isSel ? 'text-[#4449AA]' : 'text-gray-700'}`}>${paq.costo_paquete_anual.toLocaleString()}</p>
                                        <p className="text-[10px] text-gray-400">/año</p>
                                    </div>
                                </div>
                            );
                        };

                        // Drag handlers (solo reordena chips, cero impacto en lógica)
                        const onChipDragStart = (e: React.DragEvent, tipo: string) => { e.dataTransfer.effectAllowed = 'move'; setDragChip(tipo); };
                        const onChipDragOver = (e: React.DragEvent, tipo: string) => {
                            e.preventDefault();
                            if (dragChip && dragChip !== tipo) {
                                const base = chipOrder.length > 0 ? chipOrder : categoriasBase;
                                const fi = base.indexOf(dragChip), ti = base.indexOf(tipo);
                                if (fi !== -1 && ti !== -1) { const n = [...base]; n.splice(fi, 1); n.splice(ti, 0, dragChip); setChipOrder(n); }
                            }
                        };
                        const onChipDragEnd = () => setDragChip(null);

                        const chipClass = (tipo: string) => `relative flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border transition-all select-none cursor-grab active:cursor-grabbing ${
                            dragChip === tipo ? 'opacity-50 scale-95' : ''
                        } ${ filtroStep3 === tipo ? 'bg-[#4449AA] text-white border-[#4449AA]' : 'bg-white text-gray-500 border-gray-200 hover:border-[#4449AA]/50' }`;
                        const badgeClass = (tipo: string) => `text-[10px] font-black px-1 rounded-full ${
                            filtroStep3 === tipo ? 'bg-white/25 text-white' : 'bg-gray-100 text-gray-500'
                        }`;

                        return (
                            <div className="space-y-5">
                                <div className="flex items-start justify-between">
                                    <div>
                                        <h2 className="text-lg font-bold text-[#4449AA]">Catálogo de Productos, Equipos y Servicios</h2>
                                        <p className="text-xs text-gray-400 mt-0.5">Selecciona los ítems que forman esta propuesta</p>
                                    </div>
                                    {(formData.modulos_ids.length + formData.servicios_ids.length + (formData.paquete_id ? 1 : 0)) > 0 && (
                                        <span className="text-xs font-black text-[#4449AA] bg-[#4449AA]/10 px-3 py-1 rounded-full">
                                            {formData.modulos_ids.length + formData.servicios_ids.length + (formData.paquete_id ? 1 : 0)} seleccionados
                                        </span>
                                    )}
                                </div>

                                {/* Chips + View toggle */}
                                {categoriasOrdenadas.length >= 1 && (
                                    <div className="flex items-start gap-3">
                                    <div className="flex gap-2 flex-wrap flex-1">
                                        <button onClick={() => setFiltroStep3('todos')}
                                            className={`flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                                                filtroStep3 === 'todos' ? 'bg-[#4449AA] text-white border-[#4449AA]' : 'bg-white text-gray-500 border-gray-200 hover:border-[#4449AA]/50'
                                            }`}>
                                            Todos <span className={badgeClass('todos')}>{totalItems}</span>
                                        </button>
                                        {categoriasOrdenadas.map(tipo => (
                                            <button key={tipo} draggable
                                                onDragStart={e => onChipDragStart(e, tipo)}
                                                onDragOver={e => onChipDragOver(e, tipo)}
                                                onDragEnd={onChipDragEnd}
                                                onClick={() => setFiltroStep3(tipo)}
                                                className={chipClass(tipo)}>
                                                {TIPO_LABELS[tipo] || tipo.charAt(0).toUpperCase() + tipo.slice(1)}
                                                <span className={badgeClass(tipo)}>{conteo[tipo] ?? 0}</span>
                                            </button>
                                        ))}
                                    </div>
                                    {/* View toggle: Lista / Cards */}
                                    <div className="flex gap-1 flex-shrink-0">
                                        <button onClick={() => setViewMode('list')} title="Vista lista"
                                            className={`p-2 rounded-lg border transition-all ${viewMode === 'list' ? 'bg-[#4449AA] text-white border-[#4449AA]' : 'bg-white text-gray-400 border-gray-200 hover:border-[#4449AA]/50'}`}>
                                            <List className="w-4 h-4" />
                                        </button>
                                        <button onClick={() => setViewMode('card')} title="Vista cards"
                                            className={`p-2 rounded-lg border transition-all ${viewMode === 'card' ? 'bg-[#4449AA] text-white border-[#4449AA]' : 'bg-white text-gray-400 border-gray-200 hover:border-[#4449AA]/50'}`}>
                                            <LayoutGrid className="w-4 h-4" />
                                        </button>
                                    </div>
                                    </div>
                                )}

                                {paquetes.length === 0 && todosLosItems.length === 0 ? (
                                    <div className="py-12 text-center bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200">
                                        <p className="text-gray-500 font-bold mb-1">Sin ítems en el catálogo aún</p>
                                        <p className="text-sm text-gray-400">Ve a <strong>Configuración → Catálogo</strong> para agregar.</p>
                                    </div>
                                ) : (
                                    <>
                                        {/* Plan (paquetes ERP) */}
                                        {paquetes.length > 0 && (filtroStep3 === 'todos' || filtroStep3 === 'plan') && (
                                            <div>
                                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-wider px-1 mb-2">Planes ERP</h3>
                                                {viewMode === 'card'
                                                    ? <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{paquetes.map(p => renderPaqueteCard(p))}</div>
                                                    : <div className="space-y-2">{paquetes.map(p => renderPaqueteRow(p))}</div>}
                                            </div>
                                        )}
                                        {/* Planes individuales / catálogo (ej. Conta Multiempresa u otros planes) */}
                                        {(gruposServicios['plan']?.length || 0) > 0 && (filtroStep3 === 'todos' || filtroStep3 === 'plan') && (
                                            <div>
                                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-wider px-1 mb-2">Planes de Suscripción</h3>
                                                {viewMode === 'card'
                                                    ? <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{gruposServicios['plan'].map(s => renderItemCard(s, false))}</div>
                                                    : <div className="space-y-2">{gruposServicios['plan'].map(s => renderItemRow(s, false))}</div>}
                                            </div>
                                        )}
                                        {/* Módulos */}
                                        {modulos.length > 0 && (filtroStep3 === 'todos' || filtroStep3 === 'modulo') && (
                                            <div>
                                                <h3 className="text-xs font-black text-gray-400 uppercase tracking-wider px-1 mb-2">Módulos</h3>
                                                {viewMode === 'card'
                                                    ? <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{modulos.map(m => renderItemCard(m, true))}</div>
                                                    : <div className="space-y-2">{modulos.map(m => renderItemRow(m, true))}</div>}
                                            </div>
                                        )}
                                        {/* Grupos dinámicos (excluyendo 'plan' para no duplicar) */}
                                        {Object.entries(gruposServicios).filter(([tipo]) => tipo !== 'plan').map(([tipo, items]) =>
                                            (filtroStep3 === 'todos' || filtroStep3 === tipo) && (
                                                <div key={tipo}>
                                                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-wider px-1 mb-2">
                                                        {TIPO_LABELS[tipo] || tipo.charAt(0).toUpperCase() + tipo.slice(1).replace(/_/g, ' ')}
                                                    </h3>
                                                    {viewMode === 'card'
                                                        ? <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{items.map(s => renderItemCard(s, false))}</div>
                                                        : <div className="space-y-2">{items.map(s => renderItemRow(s, false))}</div>}
                                                </div>
                                            )
                                        )}
                                    </>
                                )}
                            </div>
                        );
                    })()}

                    {pasoActual === 3 && (() => {
                        const paqueteSeleccionado = paquetes.find(p => p.id === formData.paquete_id);
                        const costoImpPaqueteOrig = paqueteSeleccionado?.costo_implementacion || 0;
                        const costoImpPaquete = paqueteSeleccionado ? (implementationOverride ?? costoImpPaqueteOrig) : 0;
                        const hybridItemsSel = [
                            ...modulos.filter(m => formData.modulos_ids.includes(m.id)),
                            ...servicios.filter(s => formData.servicios_ids.includes(s.id))
                        ].filter(item => {
                            const hasRecurring = (item.precio_anual > 0 || item.precio_mensual > 0 || item.precio_por_dte > 0);
                            const hasSetup = (item.pago_unico || 0) > 0;
                            return hasRecurring && hasSetup;
                        });
                        const costoImpHibridos = hybridItemsSel.reduce(
                            (sum, item) => sum + (setupOverrides[item.id] ?? (item.pago_unico || 0)),
                            0
                        );
                        const costoImp = costoImpPaquete + costoImpHibridos;
                        const hasAnyImpl = costoImpPaqueteOrig > 0 || hybridItemsSel.length > 0;

                        return hasAnyImpl ? (
                            <div className="mt-4 flex items-center justify-between p-4 bg-amber-50 border border-amber-200 rounded-xl">
                                <div>
                                    <p className="font-bold text-sm text-amber-800">🔧 Costo de Implementación</p>
                                    <p className="text-xs text-amber-600 mt-0.5">
                                        ${costoImp.toFixed(2)} — pago único al activar
                                    </p>
                                </div>
                                <label className="flex items-center gap-3 cursor-pointer">
                                    <span className={`text-xs font-bold ${formData.incluir_implementacion ? 'text-green-600' : 'text-gray-400'}`}>
                                        {formData.incluir_implementacion ? 'INCLUIDA' : 'EXCLUIDA'}
                                    </span>
                                    <div
                                        onClick={() => {
                                            const turningOn = !formData.incluir_implementacion;
                                            if (turningOn) {
                                                if (implementationOverride === 0 && costoImpPaqueteOrig > 0) {
                                                    setImplementationOverride(costoImpPaqueteOrig);
                                                }
                                                setSetupOverrides(prev => {
                                                    const next = { ...prev };
                                                    hybridItemsSel.forEach(h => {
                                                        if (next[h.id] === 0) delete next[h.id];
                                                    });
                                                    return next;
                                                });
                                            }
                                            setFormData({ ...formData, incluir_implementacion: turningOn });
                                        }}
                                        className={`relative w-11 h-6 rounded-full transition-colors duration-200 cursor-pointer ${formData.incluir_implementacion ? 'bg-green-500' : 'bg-gray-300'}`}
                                    >
                                        <div className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${formData.incluir_implementacion ? 'translate-x-5' : 'translate-x-0'}`} />
                                    </div>
                                </label>
                            </div>
                        ) : null;
                    })()}

                    {/* PASO 4: Resumen */}
                    {pasoActual === 4 && (
                        <div className="space-y-6">
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                                <h2 className="text-lg font-bold text-[#4449AA]">💰 Resumen de Cotización</h2>
                                {formData.volumen_dtes > 0 && (
                                    <div className="sm:text-right">
                                        <p className="text-xs text-gray-500 font-bold uppercase">Volumen Contratado</p>
                                        <p className="text-sm font-black text-blue-600">
                                            {formData.volumen_dtes.toLocaleString()} DTEs/año
                                            <span className="text-gray-400 font-normal ml-2">({Math.round(formData.volumen_dtes / 12).toLocaleString()} mes)</span>
                                        </p>
                                    </div>
                                )}
                            </div>

                            {/* Desglose Premium */}
                            <div className="space-y-3">
                                {totales?.desglose
                                    // Ocultar el paquete base sintético que se usa cuando
                                    // el tenant no tiene paquetes — es solo un contenedor de cálculo,
                                    // no debe mostrarse al cliente en el resumen
                                    .filter(item => !(item.tipo === 'Paquete' && item.precio_anual === 0))
                                    .map((item, idx) => (
                                    <div key={idx} className="group relative bg-white border border-gray-100 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all">
                                        <div className="flex justify-between items-start gap-2">
                                            <div className="flex gap-3 flex-1 min-w-0">
                                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.tipo === 'Paquete' ? 'bg-blue-50 text-blue-600' :
                                                    item.tipo === 'Implementación' ? 'bg-orange-50 text-orange-600' :
                                                        'bg-purple-50 text-purple-600'
                                                    }`}>
                                                    <FileText className="w-5 h-5" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <p className="font-bold text-gray-900 text-sm sm:text-base truncate">{item.nombre}</p>
                                                        {item.es_pago_unico && (
                                                            <span className="bg-gray-100 text-gray-600 text-[8px] font-black px-2 py-0.5 rounded-full uppercase tracking-tighter">Pago Único</span>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-gray-500 mt-0.5">{item.descripcion}</p>
                                                </div>
                                            </div>

                                            <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">
                                                {canEditPrices ? (() => {
                                                    const allCatalog = [...modulos, ...servicios];
                                                    const itemOriginal = (item.tipo !== 'Paquete' && !(item.tipo === 'Implementación' && !item.es_setup_hibrido))
                                                        ? (item.item_id
                                                            ? allCatalog.find(i => i.id === item.item_id)
                                                            : allCatalog.find(i => i.nombre === item.nombre))
                                                        : null;
                                                    const isHybridSetup = Boolean(item.es_setup_hibrido && item.item_id);
                                                    const isRecurringCatalogItem = Boolean(
                                                        itemOriginal &&
                                                        !isHybridSetup &&
                                                        item.tipo !== 'Implementación' &&
                                                        item.tipo !== 'Paquete' &&
                                                        !item.es_pago_unico
                                                    );
                                                    const isDualCatalog = Boolean(
                                                        isRecurringCatalogItem &&
                                                        itemOriginal &&
                                                        (itemOriginal.precio_anual || 0) > 0 &&
                                                        (itemOriginal.precio_mensual || 0) > 0
                                                    );
                                                    const isMonthlyOnlyCatalog = Boolean(
                                                        isRecurringCatalogItem &&
                                                        itemOriginal &&
                                                        !(itemOriginal.precio_anual > 0) &&
                                                        (itemOriginal.precio_mensual || 0) > 0
                                                    );

                                                    if (isDualCatalog && itemOriginal) {
                                                        const origPricing = computeQuoteItemPricing(itemOriginal);
                                                        const annualVal = overrides[itemOriginal.id] !== undefined ? overrides[itemOriginal.id] : origPricing.recurringAnnual;
                                                        const monthlyVal = monthlyOverrides[itemOriginal.id] !== undefined ? monthlyOverrides[itemOriginal.id] : origPricing.recurringMonthly;
                                                        return (
                                                            <div className="flex flex-col items-end gap-1.5">
                                                                <div className="flex items-center gap-1">
                                                                    <span className="text-[10px] text-gray-500 font-bold">Anual $</span>
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        min={0}
                                                                        className="w-20 sm:w-24 text-right font-bold text-sm border rounded px-2 py-1 focus:ring-2 outline-none text-purple-700 border-purple-200 bg-purple-50/30 focus:ring-purple-400"
                                                                        value={annualVal}
                                                                        onChange={(e) => {
                                                                            const raw = Number(e.target.value);
                                                                            const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                                                                            setOverrides(prev => ({ ...prev, [itemOriginal.id]: val }));
                                                                        }}
                                                                    />
                                                                    <span className="text-[10px] text-gray-400 font-bold w-8">/año</span>
                                                                </div>
                                                                <div className="flex items-center gap-1">
                                                                    <span className="text-[10px] text-gray-500 font-bold">Mensual $</span>
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        min={0}
                                                                        className="w-20 sm:w-24 text-right font-bold text-sm border rounded px-2 py-1 focus:ring-2 outline-none text-indigo-700 border-indigo-200 bg-indigo-50/30 focus:ring-indigo-400"
                                                                        value={monthlyVal}
                                                                        onChange={(e) => {
                                                                            const raw = Number(e.target.value);
                                                                            const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                                                                            setMonthlyOverrides(prev => ({ ...prev, [itemOriginal.id]: val }));
                                                                        }}
                                                                    />
                                                                    <span className="text-[10px] text-gray-400 font-bold w-8">/mes</span>
                                                                </div>
                                                            </div>
                                                        );
                                                    }

                                                    if (isMonthlyOnlyCatalog && itemOriginal) {
                                                        const origPricing = computeQuoteItemPricing(itemOriginal);
                                                        const monthlyVal = monthlyOverrides[itemOriginal.id] !== undefined ? monthlyOverrides[itemOriginal.id] : origPricing.recurringMonthly;
                                                        return (
                                                            <div className="flex flex-col items-end gap-1">
                                                                <div className="flex items-center gap-1">
                                                                    <span className="text-xs text-gray-400 font-bold">$</span>
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        min={0}
                                                                        className="w-20 sm:w-28 text-right font-bold text-base border rounded px-2 py-1 focus:ring-2 outline-none text-indigo-700 border-indigo-200 bg-indigo-50/30 focus:ring-indigo-400"
                                                                        value={monthlyVal}
                                                                        onChange={(e) => {
                                                                            const raw = Number(e.target.value);
                                                                            const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                                                                            setMonthlyOverrides(prev => ({ ...prev, [itemOriginal.id]: val }));
                                                                            setOverrides(prev => { const n = { ...prev }; delete n[itemOriginal.id]; return n; });
                                                                        }}
                                                                    />
                                                                    <span className="text-[10px] text-gray-400 font-bold">/mes</span>
                                                                </div>
                                                                <span className="text-[10px] text-gray-400 font-medium">
                                                                    = ${item.precio_anual.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/año
                                                                </span>
                                                            </div>
                                                        );
                                                    }

                                                    const currentValue =
                                                        isHybridSetup && item.item_id
                                                            ? (setupOverrides[item.item_id] ?? item.precio_anual)
                                                            : item.tipo === 'Implementación'
                                                                ? (implementationOverride ?? item.precio_anual)
                                                                : item.tipo === 'Paquete'
                                                                    ? (paqueteOverride ?? item.precio_anual)
                                                                    : (itemOriginal && overrides[itemOriginal.id] !== undefined
                                                                        ? overrides[itemOriginal.id]
                                                                        : item.precio_anual);
                                                    return (
                                                        <div className="flex flex-col items-end gap-1">
                                                            <div className="flex items-center gap-1">
                                                                <span className="text-xs text-gray-400 font-bold">$</span>
                                                                <input
                                                                    type="number"
                                                                    step="0.01"
                                                                    min={0}
                                                                    className={`w-20 sm:w-28 text-right font-bold text-base border rounded px-2 py-1 focus:ring-2 outline-none ${item.tipo === 'Implementación'
                                                                        ? 'text-orange-600 border-orange-100 bg-orange-50/30 focus:ring-orange-400'
                                                                        : item.tipo === 'Paquete'
                                                                            ? 'text-blue-700 border-blue-200 bg-blue-50/30 focus:ring-blue-400'
                                                                            : 'text-purple-700 border-purple-200 bg-purple-50/30 focus:ring-purple-400'
                                                                        }`}
                                                                    value={currentValue}
                                                                    onChange={(e) => {
                                                                        const raw = Number(e.target.value);
                                                                        const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                                                                        if (isHybridSetup && item.item_id) {
                                                                            setSetupOverrides(prev => ({ ...prev, [item.item_id!]: val }));
                                                                        } else if (item.tipo === 'Implementación') {
                                                                            setImplementationOverride(val);
                                                                        } else if (item.tipo === 'Paquete') {
                                                                            setPaqueteOverride(val);
                                                                        } else if (itemOriginal) {
                                                                            setOverrides(prev => ({ ...prev, [itemOriginal.id]: val }));
                                                                        }
                                                                    }}
                                                                />
                                                            </div>
                                                            {/* Restore link — only for Implementación (paquete o setup híbrido) when price is 0 */}
                                                            {isHybridSetup && item.item_id && currentValue === 0 && (itemOriginal?.pago_unico || 0) > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setSetupOverrides(prev => ({ ...prev, [item.item_id!]: itemOriginal!.pago_unico }))}
                                                                    className="text-[10px] text-orange-500 hover:text-orange-700 font-bold flex items-center gap-0.5 transition-colors"
                                                                    title={`Restaurar precio original: $${itemOriginal!.pago_unico.toFixed(2)}`}
                                                                >
                                                                    <span>↺</span> Restaurar ${itemOriginal!.pago_unico.toFixed(2)}
                                                                </button>
                                                            )}
                                                            {item.tipo === 'Implementación' && !isHybridSetup && currentValue === 0 && (() => {
                                                                const origPrice = paquetes.find(p => p.id === formData.paquete_id)?.costo_implementacion || 0;
                                                                return origPrice > 0 ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setImplementationOverride(origPrice)}
                                                                        className="text-[10px] text-orange-500 hover:text-orange-700 font-bold flex items-center gap-0.5 transition-colors"
                                                                        title={`Restaurar precio original: $${origPrice.toFixed(2)}`}
                                                                    >
                                                                        <span>↺</span> Restaurar ${origPrice.toFixed(2)}
                                                                    </button>
                                                                ) : null;
                                                            })()}
                                                        </div>
                                                    );
                                                })() : (
                                                    <div className="text-right">
                                                        <p className="font-black text-gray-800 text-lg">
                                                            ${(item.precio_anual).toLocaleString()}
                                                        </p>
                                                        {item.usa_mensual_propio && (
                                                            <p className="text-[10px] font-bold text-indigo-600">
                                                                (${item.precio_mensual.toLocaleString()}/mes)
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>


                            {/* Forma de Pago - Selector Profesional de Períodos */}
                            <div className="mb-6">
                                <div className="flex items-center justify-between mb-4">
                                    <label className="text-sm font-bold text-gray-700">
                                        🎯 Forma de Pago
                                    </label>
                                    {!canChangePaymentMethod && (
                                        <span className="text-xs text-gray-500 bg-gray-100 px-3 py-1 rounded-full">
                                            🔒 Solo lectura
                                        </span>
                                    )}
                                </div>

                                {/* Opciones de Pago Dinámicas */}
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                                    {financingPlans.length > 0 ? (
                                        financingPlans.map((plan) => {
                                            const isAnual = plan.meses === 12 && plan.interes_porcentaje === 0 && plan.titulo.toLowerCase().includes('pago');


                                            return (
                                                <button
                                                    key={plan.id}
                                                    type="button"
                                                    onClick={() => {
                                                        if (canChangePaymentMethod) {
                                                            const resolveFormaPago = (p: FinancingPlan): 'anual' | 'mensual' => {
                                                                const pAnual = p.meses === 12 && p.interes_porcentaje === 0 && p.titulo.toLowerCase().includes('pago');
                                                                const isSingle = (p.cuotas ?? p.meses ?? 1) <= 1;
                                                                return (p.tipo_ajuste === 'discount' || pAnual || isSingle) ? 'anual' : 'mensual';
                                                            };

                                                            let next: string[];
                                                            if (selectedPlanIds.includes(plan.id)) {
                                                                next = selectedPlanIds.filter(pid => pid !== plan.id);
                                                                if (selectedPlanId === plan.id) {
                                                                    if (next.length > 0) {
                                                                        setSelectedPlanId(next[0]);
                                                                        const altPlan = financingPlans.find(p => p.id === next[0]);
                                                                        if (altPlan) {
                                                                            setFormData(f => ({ ...f, forma_pago: resolveFormaPago(altPlan), meses_pago: altPlan.meses, descuento_porcentaje: 0 }));
                                                                        }
                                                                    } else {
                                                                        setSelectedPlanId(null);
                                                                    }
                                                                }
                                                            } else if (selectedPlanIds.length >= 2) {
                                                                next = [selectedPlanIds[0], plan.id];
                                                            } else {
                                                                next = [...selectedPlanIds, plan.id];
                                                                if (selectedPlanIds.length === 0 || selectedPlanId === null) {
                                                                    setSelectedPlanId(plan.id);
                                                                    setFormData(f => ({ ...f, forma_pago: resolveFormaPago(plan), meses_pago: plan.meses, descuento_porcentaje: 0 }));
                                                                }
                                                            }
                                                            setSelectedPlanIds(next);
                                                        }
                                                    }}
                                                    disabled={!canChangePaymentMethod}
                                                    className={`relative p-4 rounded-xl border-2 transition-all group ${selectedPlanId === plan.id
                                                        ? isAnual
                                                            ? 'border-green-600 bg-gradient-to-br from-green-50 to-green-100 shadow-lg scale-[1.02]'
                                                            : 'border-blue-600 bg-gradient-to-br from-blue-50 to-blue-100 shadow-lg scale-[1.02]'
                                                        : selectedPlanIds.includes(plan.id)
                                                            ? 'border-indigo-400 bg-gradient-to-br from-indigo-50 to-purple-50 shadow-md scale-[1.01]'
                                                            : 'border-gray-200 hover:border-blue-300 hover:shadow-md'
                                                        } ${!canChangePaymentMethod ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                                                >
                                                    <div className="text-center">
                                                        <div className="text-2xl mb-2">
                                                            {plan.meses === 12 && plan.interes_porcentaje === 0 ? '💰' :
                                                                plan.meses === 3 ? '📊' :
                                                                    plan.meses === 6 ? '📈' :
                                                                        plan.meses === 9 ? '📉' : '📅'}
                                                        </div>
                                                        <p className="font-bold text-gray-900 text-sm">{plan.titulo}</p>
                                                        {plan.descripcion && (
                                                            <p className="text-[10px] text-gray-500 mt-1 truncate">
                                                                {plan.meses === 1 && plan.interes_porcentaje > 0 ? 'Mensual' : plan.descripcion}
                                                            </p>
                                                        )}
                                                        <div className="mt-2 pt-2 border-t border-gray-200">
                                                            {(() => {
                                                                const showPct = shouldShowFinancingBreakdown(plan, paymentSettings);
                                                                if (!showPct && plan.tipo_ajuste === 'recharge') {
                                                                    return (
                                                                        <p className="text-xs font-bold text-blue-600">
                                                                            {plan.cuotas || plan.meses} pagos
                                                                        </p>
                                                                    );
                                                                }
                                                                return (
                                                                    <p className={`text-xs font-bold ${plan.tipo_ajuste === 'discount' ? 'text-green-600' : plan.tipo_ajuste === 'recharge' ? 'text-blue-600' : 'text-gray-500'}`}>
                                                                        {plan.tipo_ajuste === 'discount' ? `-${plan.interes_porcentaje}% OFF` :
                                                                            plan.tipo_ajuste === 'recharge' ? `+${plan.interes_porcentaje}% Interés` :
                                                                                'Precio Base'}
                                                                    </p>
                                                                );
                                                            })()}
                                                        </div>
                                                    </div>
                                                    {selectedPlanId === plan.id && (
                                                        <div className={`absolute -top-2 -right-2 w-6 h-6 ${isAnual ? 'bg-green-600' : 'bg-blue-600'} rounded-full flex items-center justify-center shadow-lg`}>
                                                            <span className="text-white text-xs">✓</span>
                                                        </div>
                                                    )}
                                                    {selectedPlanIds.includes(plan.id) && selectedPlanId !== plan.id && (
                                                        <div className="absolute -top-2 -right-2 w-6 h-6 bg-indigo-500 rounded-full flex items-center justify-center shadow-lg">
                                                            <span className="text-white text-[9px] font-black">2</span>
                                                        </div>
                                                    )}
                                                    {/* Indicador de orden de selección */}
                                                    {selectedPlanIds.length >= 1 && selectedPlanIds[0] === plan.id && (
                                                        <div className="absolute top-1 left-1">
                                                            <span className="bg-orange-400 text-white text-[8px] font-black px-1.5 py-0.5 rounded-full">PEDIDO</span>
                                                        </div>
                                                    )}
                                                    {selectedPlanIds.length >= 2 && selectedPlanIds[1] === plan.id && (
                                                        <div className="absolute top-1 left-1">
                                                            <span className="bg-indigo-500 text-white text-[8px] font-black px-1.5 py-0.5 rounded-full">REC.</span>
                                                        </div>
                                                    )}
                                                    {plan.es_popular && !isAnual && (
                                                        <div className="absolute -top-2 -left-2">
                                                            <span className="bg-yellow-400 text-yellow-900 text-[9px] font-black px-2 py-0.5 rounded-full shadow-sm">
                                                                POPULAR
                                                            </span>
                                                        </div>
                                                    )}
                                                    {isAnual && (
                                                        <div className="absolute -top-2 -left-2">
                                                            <span className="bg-green-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full shadow-sm">
                                                                {paymentSettings?.nota_mejor_precio || 'MEJOR PRECIO'}
                                                            </span>
                                                        </div>
                                                    )}
                                                </button>
                                            );
                                        })
                                    ) : (
                                        <div className="col-span-full py-4 text-center text-gray-400 text-xs italic">
                                            Cargando planes de financiamiento...
                                        </div>
                                    )}
                                </div>

                                {/* Información contextual Dinámica */}
                                <div className="mt-4 p-4 bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl border border-blue-100">
                                    <div className="flex items-start gap-3">
                                        <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center flex-shrink-0">
                                            <span className="text-white text-sm">💡</span>
                                        </div>
                                        <div className="flex-1">
                                            <p className="text-sm font-bold text-gray-900 mb-1">
                                                {financingPlans.find(p => p.id === selectedPlanId)?.titulo || 'Forma de Pago'}
                                            </p>
                                            <p className="text-xs text-gray-600">
                                                {financingPlans.find(p => p.id === selectedPlanId)?.descripcion || 'Seleccione una opción de pago.'}
                                            </p>
                                            {formData.forma_pago === 'mensual' && (totales?.ahorro_pago_anual || 0) > 0 && (
                                                <div className="mt-2 pt-2 border-t border-blue-200">
                                                    <p className="text-xs font-bold text-blue-700">
                                                        💰 Ahorrá ${(totales?.ahorro_pago_anual || 0).toFixed(2)} eligiendo pago anual
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>


                            {/* CONFIGURACIÓN AVANZADA REMOVIDA A PETICIÓN */}

                            {totales?.es_financiado && (
                                <div className="bg-white border border-gray-150 rounded-2xl p-5 shadow-sm space-y-4">
                                    <div className="flex justify-between items-center">
                                        <div>
                                            <h4 className="text-sm font-black text-gray-800 uppercase tracking-wider">
                                                Anticipo / Prima Requerida
                                            </h4>
                                            <p className="text-[10px] text-gray-400">
                                                Porcentaje del total del contrato a pagar por adelantado
                                            </p>
                                        </div>
                                        <span className="text-xs font-black text-blue-600 bg-blue-50 px-3 py-1 rounded-xl">
                                            {formData.porcentaje_anticipo !== undefined ? `${formData.porcentaje_anticipo}%` : 'SaaS Estándar (Implementación upfront)'}
                                        </span>
                                    </div>

                                    <div className="flex flex-wrap gap-2">
                                        {[
                                            { label: 'SaaS Estándar', value: undefined },
                                            { label: 'Totalmente Financiado (0%)', value: 0 },
                                            { label: '10%', value: 10 },
                                            { label: '25%', value: 25 },
                                            { label: '50%', value: 50 }
                                        ].map((opt, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, porcentaje_anticipo: opt.value })}
                                                className={`px-3 py-2 text-xs font-bold rounded-xl transition-all ${
                                                    formData.porcentaje_anticipo === opt.value
                                                        ? 'bg-[#4449AA] text-white shadow-md'
                                                        : 'bg-gray-100 text-gray-650 hover:bg-gray-200'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>

                                    {formData.porcentaje_anticipo !== undefined && (
                                        <div className="flex items-center gap-3">
                                            <span className="text-xs text-gray-400 font-bold">Porcentaje Personalizado:</span>
                                            <input
                                                type="range"
                                                min="0"
                                                max="100"
                                                step="5"
                                                value={formData.porcentaje_anticipo}
                                                onChange={(e) => setFormData({ ...formData, porcentaje_anticipo: Number(e.target.value) })}
                                                className="flex-1 accent-[#4449AA] h-1 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                                            />
                                            <input
                                                type="number"
                                                min="0"
                                                max="100"
                                                value={formData.porcentaje_anticipo}
                                                onChange={(e) => {
                                                    const val = Math.max(0, Math.min(100, Number(e.target.value)));
                                                    setFormData({ ...formData, porcentaje_anticipo: val });
                                                }}
                                                className="w-16 h-8 text-center text-xs font-black text-gray-900 border border-gray-250 rounded-lg outline-none"
                                            />
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Descuento */}
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        Descuento (%)
                                    </label>
                                    <Input
                                        type="number"
                                        step="0.1"
                                        value={formData.descuento_porcentaje || ''}
                                        onChange={(e) => setFormData({ ...formData, descuento_porcentaje: Number(e.target.value) })}
                                        placeholder="0"
                                    />
                                </div>

                                {/* IVA */}
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        IVA (%)
                                    </label>
                                    <div className="space-y-3">
                                        <Input
                                            type="number"
                                            step="0.1"
                                            value={formData.iva_porcentaje || ''}
                                            onChange={(e) => setFormData({ ...formData, iva_porcentaje: Number(e.target.value) })}
                                            placeholder="13"
                                        />
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => setFormData({ ...formData, iva_porcentaje: 13 })}
                                                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${formData.iva_porcentaje === 13 ? 'bg-blue-600 text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                                            >
                                                13% (Estandar)
                                            </button>
                                            <button
                                                onClick={() => setFormData({ ...formData, iva_porcentaje: 0 })}
                                                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${formData.iva_porcentaje === 0 ? 'bg-green-600 text-white shadow-md' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                                            >
                                                Exento (0%)
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Resumen de Inversión - Profesional y Compacto */}
                            {totales && (
                                <div className="mt-6">
                                    <h3 className="font-bold text-xl text-gray-900 mb-4">Resumen de Inversión</h3>

                                    <div className="space-y-3">

                                        {/* 1. PAGO INICIAL (ORANGE) */}
                                        {totales.total_pagos_unicos > 0 && (
                                            <div className="bg-orange-50 border border-orange-200 rounded-2xl p-5 shadow-sm">
                                                <div className="flex justify-between items-center mb-3">
                                                    <div>
                                                        <h4 className="text-[10px] font-black text-orange-600 uppercase tracking-widest leading-none">PAGO INICIAL</h4>
                                                        <p className="text-[9px] text-orange-400 font-bold mt-0.5">Requerido antes de activar</p>
                                                    </div>
                                                    <div className="w-8 h-8 bg-orange-100 rounded-lg flex items-center justify-center text-orange-600">
                                                        <Package className="w-4 h-4" />
                                                    </div>
                                                </div>
                                                <div className="space-y-1.5">
                                                    {/* Listar cada ítem de pago único por separado con cantidades */}
                                                    {totales.desglose
                                                        .filter(d => d.es_pago_unico && d.precio_anual > 0)
                                                        .map((d, i) => (
                                                            <div key={i} className="flex justify-between text-[11px] text-gray-600 font-medium leading-none">
                                                                <span className="flex items-center gap-1.5 truncate pr-2">
                                                                    <span>{d.nombre}</span>
                                                                    {d.cantidad && d.cantidad > 1 && (
                                                                        <span className="text-[10px] text-orange-600/80 font-bold shrink-0">
                                                                            ({d.cantidad} {formatUnitLabel(d.unidad, d.cantidad, d.tipo)} × ${d.precio_unitario?.toLocaleString()})
                                                                        </span>
                                                                    )}
                                                                </span>
                                                                <span className="shrink-0 font-bold">${d.precio_anual.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                            </div>
                                                        ))
                                                    }
                                                    {(() => {
                                                        const rawUnicosSum = totales.desglose
                                                            .filter(d => d.es_pago_unico && d.precio_anual > 0)
                                                            .reduce((s, d) => s + d.precio_anual, 0);
                                                        const descUnicos = Math.max(0, Number((rawUnicosSum - totales.subtotal_pagos_unicos).toFixed(2)));
                                                        return descUnicos > 0 ? (
                                                            <div className="flex justify-between text-[11px] text-emerald-600 font-bold leading-none">
                                                                <span>- Descuento aplicado</span>
                                                                <span>-${descUnicos.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                            </div>
                                                        ) : null;
                                                    })()}
                                                    <div className="flex justify-between text-[11px] text-gray-500 font-medium leading-none pt-1 border-t border-orange-100">
                                                        <span>IVA ({formData.iva_porcentaje}%)</span>
                                                        <span className="text-orange-600">+${totales.iva_pagos_unicos.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                    </div>
                                                    <div className="pt-2 border-t border-orange-200 mt-2 flex justify-between items-end">
                                                        <span className="text-[10px] font-black text-gray-900 uppercase">Total inicial</span>
                                                        <span className="text-xl font-black text-orange-600 tracking-tighter leading-none">${totales.total_pagos_unicos.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* 2. OPCIONES DE PAGO — una card por plan seleccionado (fuente única compartida) */}
                                        {totales.subtotal_recurrente_base > 0 && selectedPlanIds.length > 0 && (() => {
                                            const pkgFinal = buildPackageWithOverride();
                                            const itemsSel = buildSelectedItemsForCalc();
                                            return (
                                                <div>
                                                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Opciones de Pago</p>
                                                    <div className={`grid gap-4 ${selectedPlanIds.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
                                                        {selectedPlanIds.map((planId, idx) => {
                                                            const plan = financingPlans.find(p => p.id === planId);
                                                            if (!plan) return null;
                                                            const isMain = planId === selectedPlanId;
                                                            const cfg = { forma_pago: (plan.tipo_ajuste === 'discount' || ((plan.cuotas ?? plan.meses ?? 1) <= 1) ? 'anual' : 'mensual') as 'anual' | 'mensual', meses: plan.meses || 1, cuotas: plan.cuotas, tipo_ajuste: plan.tipo_ajuste || 'none', tasa_ajuste: plan.interes_porcentaje || 0, descuento_manual: formData.descuento_porcentaje || 0, iva_porcentaje: formData.iva_porcentaje, incluir_implementacion: formData.incluir_implementacion, metadata: { porcentaje_anticipo: formData.porcentaje_anticipo } };
                                                            const pt = cotizadorService.calcularCotizacion(pkgFinal, itemsSel, formData.volumen_dtes, cfg);
                                                            const numCuotas = plan.cuotas || plan.meses || 1;
                                                            const isPU = numCuotas <= 1;
                                                            const displayAmt = isPU ? pt.total_recurrente : pt.cuota_mensual;
                                                            const recurringLines = pt.desglose.filter((d) => !d.es_pago_unico && d.precio_anual > 0);
                                                            const recurrenteLinesSum = recurringLines.reduce((s, d) => s + d.precio_anual, 0);
                                                            const planDiscAmt = plan.tipo_ajuste === 'discount' && plan.interes_porcentaje > 0
                                                                ? Number((recurrenteLinesSum * (plan.interes_porcentaje / 100)).toFixed(2))
                                                                : 0;
                                                            const manualDiscOnRec = Number(Math.max(0, (recurrenteLinesSum + (!isPU ? pt.recargo_mensual_monto : 0) - planDiscAmt) - pt.precio_anual_con_recargo).toFixed(2));
                                                            const bd = buildPlanBreakdownDisplay({
                                                                lines: recurringLines.map((d, i) => ({
                                                                    key: `rec-${i}`,
                                                                    label: `${d.nombre}${!isPU && d.usa_mensual_propio ? ` ($${d.precio_mensual.toLocaleString()}/mes)` : ''}`,
                                                                    baseAmount: d.precio_anual,
                                                                    isFinanceable: !d.usa_mensual_propio,
                                                                })),
                                                                plan,
                                                                paymentSettings,
                                                                isPagoUnico: isPU,
                                                                recargoMonto: pt.recargo_mensual_monto,
                                                                ajustePct: (plan.interes_porcentaje || 0) / 100,
                                                                tipoAjuste: plan.tipo_ajuste || 'none',
                                                                planDiscountAmount: planDiscAmt,
                                                            });
                                                            return (
                                                                <div key={planId} className={`rounded-2xl p-5 border-2 relative ${isMain ? 'border-[#4449AA] bg-gradient-to-br from-blue-50 to-indigo-50 shadow-lg shadow-[#4449AA]/10' : 'border-gray-200 bg-white shadow-sm'}`}>
                                                                    <div className="flex gap-1.5 mb-3 flex-wrap min-h-[22px]">
                                                                        {idx === 0 && selectedPlanIds.length >= 2 && <span className="text-[8px] font-black bg-orange-400 text-white px-2.5 py-1 rounded-full uppercase tracking-widest">Lo que pidió</span>}
                                                                        {idx === 1 && <span className="text-[8px] font-black bg-indigo-500 text-white px-2.5 py-1 rounded-full uppercase tracking-widest">★ Recomendado</span>}
                                                                        {plan.tipo_ajuste === 'discount' && <span className="text-[8px] font-black bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full uppercase">Mejor Precio</span>}
                                                                    </div>
                                                                    <h3 className={`text-base font-black uppercase tracking-tight leading-none mb-1 ${isMain ? 'text-[#4449AA]' : 'text-gray-900'}`}>{plan.titulo}</h3>
                                                                    {plan.descripcion && <p className="text-[10px] text-gray-400 mb-4 leading-relaxed">{plan.descripcion}</p>}
                                                                    <div className={`text-3xl font-black tracking-tighter leading-none mb-1 ${isMain ? 'text-[#4449AA]' : 'text-gray-900'}`}>
                                                                        ${displayAmt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                                        {!isPU && <span className="text-[11px] font-bold text-gray-400 ml-1">/cuota</span>}
                                                                    </div>
                                                                    <p className={`text-[10px] font-bold mb-4 ${isPU ? 'text-emerald-500' : 'text-blue-500'}`}>{isPU ? 'Pago único adelantado' : `${numCuotas} pagos consecutivos`}</p>
                                                                    <div className="space-y-1.5 mb-4 border-t border-gray-100 pt-3">
                                                                        {bd.lines.map((line) => (
                                                                            <div key={line.key} className="flex justify-between text-[10px] text-gray-500 font-medium">
                                                                                <span className="truncate">{line.label}</span>
                                                                                <span className="font-bold text-gray-700 ml-2 flex-shrink-0">${line.displayAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                                            </div>
                                                                        ))}
                                                                        {bd.showSubtotalLine && (
                                                                            <div className="flex justify-between text-[10px] text-gray-400 font-medium border-t border-gray-100 pt-1">
                                                                                <span>Subtotal recurrente</span>
                                                                                <span className="font-bold text-gray-600 ml-2 flex-shrink-0">${bd.subtotalDisplayed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                                                            </div>
                                                                        )}
                                                                        {bd.showFinancingLine && <div className="flex justify-between text-[10px] text-blue-500 font-medium"><span>{bd.financingLineLabel}</span><span>+${bd.financingLineAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>}
                                                                        {bd.showPlanDiscountLine && <div className="flex justify-between text-[10px] text-emerald-600 font-medium"><span>{bd.planDiscountLineLabel}</span><span>-${bd.planDiscountLineAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>}
                                                                        {manualDiscOnRec > 0 && <div className="flex justify-between text-[10px] text-emerald-600 font-medium"><span>- Descuento ({formData.descuento_porcentaje}%)</span><span>-${manualDiscOnRec.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>}
                                                                        <div className="flex justify-between text-[10px] text-gray-400 font-medium"><span>IVA ({formData.iva_porcentaje}%)</span><span className={isPU ? 'text-emerald-500' : 'text-blue-500'}>+${pt.iva_monto_recurrente.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                                                        <div className="pt-2 border-t border-gray-100 flex justify-between text-[11px] font-bold text-gray-700"><span>Total {isPU ? 'a pagar' : `(${numCuotas} cuotas)`}</span><span>${pt.total_recurrente.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                                                                    </div>
                                                                    <div className={`w-full h-9 rounded-xl flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-widest ${isMain ? 'bg-[#4449AA] text-white shadow-md shadow-[#4449AA]/25' : 'bg-gray-100 text-gray-600'}`}>
                                                                        {isMain ? <><Check className="w-3.5 h-3.5" />Plan Activo</> : 'Alternativa'}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })()}


                                        {/* 3. INVERSIÓN TOTAL (PURPLE) */}
                                        <div className="bg-gradient-to-br from-indigo-600 to-purple-600 rounded-2xl p-5 text-white shadow-lg relative overflow-hidden group">
                                            <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/5 rounded-full blur-2xl group-hover:bg-white/10 transition-all"></div>
                                            <div className="flex justify-between items-end relative z-10">
                                                <div>
                                                    <h4 className="text-[9px] font-black uppercase tracking-[0.2em] opacity-60 mb-1">INVERSIÓN TOTAL</h4>
                                                </div>
                                                <div className="text-right">
                                                    <p className="text-2xl font-black tracking-tighter leading-none">${totales.total_general.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Nota de validez */}
                                        <div className="text-center mt-3">
                                            <p className="text-[10px] text-gray-500 italic">
                                                Todos los valores expresados en USD
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Elaborado por */}
                            <div className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl border border-gray-100">
                                <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold">
                                    {(profile?.full_name || profile?.email || 'A').charAt(0).toUpperCase()}
                                </div>
                                <div>
                                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Propuesta Elaborada por</p>
                                    <p className="text-sm font-bold text-gray-900">{profile?.full_name || profile?.email || 'Agente Comercial'}</p>
                                </div>
                            </div>

                            {/* Notas de cotización */}
                            <div className="mt-6">
                                <label className="block text-[11px] font-black text-gray-700 uppercase tracking-widest mb-2">Notas adicionales de la cotización</label>
                                <textarea 
                                    className="w-full text-sm rounded-xl border-gray-200 focus:border-blue-500 focus:ring focus:ring-blue-200 transition-all p-4 resize-none h-24"
                                    placeholder="Agrega notas, condiciones especiales, o comentarios profesionales para el cliente..."
                                    value={formData.notas}
                                    onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
                                />
                            </div>
                        </div>
                    )}

                    {/* ── Navigation Buttons — Desktop ── */}
                    <div className="hidden md:flex justify-between mt-8">
                        <Button
                            onClick={handleAnterior}
                            variant="outline"
                            disabled={pasoActual === 1}
                        >
                            <ArrowLeft className="w-4 h-4 mr-2" />
                            Anterior
                        </Button>

                        {pasoActual < 4 ? (
                            <Button onClick={handleSiguiente} className="bg-[#4449AA] hover:bg-[#3a3f95] text-white">
                                Siguiente
                                <ArrowRight className="w-4 h-4 ml-2" />
                            </Button>
                        ) : (
                            <Button onClick={handleGenerar} className="bg-green-600 hover:bg-green-700 text-white">
                                <FileText className="w-4 h-4 mr-2" />
                                {location.state?.fromWaChat ? 'Generar y volver al chat de WhatsApp' : 'Generar Cotización'}
                            </Button>
                        )}
                    </div>
                </div>

                {/* ── Widget Flotante de Precio — Desktop / tablet ── */}
                {
                    pasoActual > 1 && totales && (
                        <>
                            {isWidgetOpen ? (
                                <div className="fixed top-24 right-6 bg-white border-2 border-green-500 rounded-xl shadow-2xl p-4 w-72 z-50">
                                    <div className="flex items-center justify-between mb-2">
                                        <h4 className="font-bold text-sm text-[#4449AA] flex items-center gap-2">
                                            <Receipt className="w-4 h-4" />
                                            Precio en Tiempo Real
                                        </h4>
                                        <button
                                            onClick={() => setIsWidgetOpen(false)}
                                            className="text-gray-400 hover:text-gray-600 transition-colors"
                                            title="Cerrar"
                                        >
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                    <div className="space-y-1 text-sm">
                                        {(() => {
                                            const paqSel = paquetes.find(p => p.id === formData.paquete_id);
                                            const costoImpPaqueteOrig = paqSel?.costo_implementacion || 0;
                                            const costoImpPaquete = paqSel ? (implementationOverride ?? costoImpPaqueteOrig) : 0;
                                            const hybridItemsSel = [
                                                ...modulos.filter(m => formData.modulos_ids.includes(m.id)),
                                                ...servicios.filter(s => formData.servicios_ids.includes(s.id))
                                            ].filter(item => {
                                                const hasRecurring = (item.precio_anual > 0 || item.precio_mensual > 0 || item.precio_por_dte > 0);
                                                const hasSetup = (item.pago_unico || 0) > 0;
                                                return hasRecurring && hasSetup;
                                            });
                                            const costoImpHibridos = hybridItemsSel.reduce(
                                                (sum, item) => sum + (setupOverrides[item.id] ?? (item.pago_unico || 0)),
                                                0
                                            );
                                            const costoImp = costoImpPaquete + costoImpHibridos;
                                            const hasAnyImpl = costoImpPaqueteOrig > 0 || hybridItemsSel.length > 0;

                                            if (!hasAnyImpl) return null;
                                            return (
                                                <div className="flex justify-between items-center bg-amber-50 p-2 rounded-lg border border-amber-200 mb-2">
                                                    <div>
                                                        <span className="text-[10px] font-black uppercase text-amber-700 tracking-tighter block">Implementación</span>
                                                        <span className="text-[10px] text-amber-500">${costoImp.toFixed(2)}</span>
                                                    </div>
                                                    <label className="flex items-center gap-2 cursor-pointer">
                                                        <span className={`text-[11px] font-bold ${formData.incluir_implementacion ? 'text-green-600' : 'text-gray-400'}`}>
                                                            {formData.incluir_implementacion ? 'SÍ' : 'NO'}
                                                        </span>
                                                        <div className={`w-8 h-4 rounded-full p-0.5 transition-colors ${formData.incluir_implementacion ? 'bg-green-500' : 'bg-gray-300'}`}>
                                                            <div className={`w-3 h-3 bg-white rounded-full transition-transform ${formData.incluir_implementacion ? 'translate-x-4' : 'translate-x-0'}`} />
                                                        </div>
                                                        <input
                                                            type="checkbox"
                                                            className="hidden"
                                                            checked={formData.incluir_implementacion}
                                                            onChange={(e) => {
                                                                const turningOn = e.target.checked;
                                                                if (turningOn) {
                                                                    if (implementationOverride === 0 && costoImpPaqueteOrig > 0) {
                                                                        setImplementationOverride(costoImpPaqueteOrig);
                                                                    }
                                                                    setSetupOverrides(prev => {
                                                                        const next = { ...prev };
                                                                        hybridItemsSel.forEach(h => {
                                                                            if (next[h.id] === 0) delete next[h.id];
                                                                        });
                                                                        return next;
                                                                    });
                                                                }
                                                                setFormData({ ...formData, incluir_implementacion: turningOn });
                                                            }}
                                                        />
                                                    </label>
                                                </div>
                                            );
                                        })()}
                                        <div className="flex justify-between">
                                            <span className="text-gray-600">Subtotal:</span>
                                            <span className="font-semibold">${(totales.subtotal_pagos_unicos + totales.subtotal_recurrente_base).toLocaleString()}</span>
                                        </div>
                                        {totales.descuento_monto > 0 && (
                                            <div className="flex justify-between text-red-600">
                                                <span>Descuento:</span>
                                                <span>-${totales.descuento_monto.toLocaleString()}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between items-center text-blue-600 bg-blue-50/50 p-1.5 rounded-lg border border-blue-100">
                                            <div className="flex items-center gap-1">
                                                <span className="text-[10px] font-black uppercase opacity-70">IVA:</span>
                                                <div className="flex items-center gap-1">
                                                    <input
                                                        type="number"
                                                        className="w-10 bg-white border border-blue-200 rounded px-1 text-[11px] font-black focus:ring-1 focus:ring-blue-400 outline-none"
                                                        value={formData.iva_porcentaje}
                                                        onChange={(e) => setFormData({ ...formData, iva_porcentaje: Number(e.target.value) })}
                                                    />
                                                    <span className="text-[10px] font-bold">%</span>
                                                </div>
                                            </div>
                                            <span className="font-black text-xs">+${(totales.iva_pagos_unicos + totales.iva_monto_recurrente).toLocaleString()}</span>
                                        </div>
                                        <div className="border-t pt-2 mt-2">
                                            <div className="flex justify-between text-lg font-bold text-green-600">
                                                <span>Total General:</span>
                                                <span>${totales.total_general.toLocaleString()}</span>
                                            </div>
                                            {totales.cuotas > 1 && (
                                                <p className="text-xs text-gray-500 text-right">
                                                    ${totales.cuota_mensual.toLocaleString()} / {totales.cuotas} cuotas
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={() => setIsWidgetOpen(true)}
                                    className="fixed top-24 right-6 bg-green-500 hover:bg-green-600 text-white rounded-full p-3 shadow-2xl z-50 transition-all"
                                    title="Ver precios"
                                >
                                    <Receipt className="w-5 h-5" />
                                </button>
                            )}
                        </>
                    )
                }
            </div>
            {/* ── Mobile Sticky Action Bar (Focused Wizard — bottom-0 without dock collision) ── */}
            <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] bg-white/95 backdrop-blur-xl border-t border-slate-200/80 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]">
                <div className="flex gap-3">
                    {/* Back button — hidden on step 1 */}
                    {pasoActual > 1 && (
                        <button
                            onClick={handleAnterior}
                            className="h-12 flex items-center justify-center gap-2 px-5 rounded-xl border-2 border-gray-200 bg-white text-gray-700 font-bold text-sm active:scale-95 transition-transform hover:border-gray-300"
                        >
                            <ArrowLeft className="w-4 h-4 flex-shrink-0" />
                            Atrás
                        </button>
                    )}

                    {/* Primary CTA */}
                    {pasoActual < 4 ? (
                        <button
                            onClick={handleSiguiente}
                            className="flex-1 h-12 flex items-center justify-center gap-2 rounded-xl bg-[#4449AA] text-white font-bold text-sm shadow-md shadow-[#4449AA]/30 active:scale-95 transition-all"
                        >
                            Siguiente
                            <ArrowRight className="w-4 h-4 flex-shrink-0" />
                        </button>
                    ) : (
                        <button
                            onClick={handleGenerar}
                            className="flex-1 h-12 flex items-center justify-center gap-2 rounded-xl bg-green-600 text-white font-bold text-sm shadow-md shadow-green-600/30 active:scale-95 transition-all"
                        >
                            <Receipt className="w-4 h-4 flex-shrink-0" />
                            {location.state?.fromWaChat ? 'Generar y volver al chat' : 'Generar Cotización'}
                        </button>
                    )}
                </div>
            </div>

            {/* Modal Selector de Leads - Cobertura Total Garantizada (Fuera de contenedores padres para evitar stacking context issues) */}
            {
                showLeadSelector && (
                    <div
                        className="fixed inset-0 bg-black flex items-center justify-center p-4"
                        style={{
                            zIndex: 9999999,
                            position: 'fixed',
                            top: 0,
                            left: 0,
                            right: 0,
                            bottom: 0,
                            width: '100vw',
                            height: '100vh',
                            backgroundColor: 'rgba(0, 0, 0, 0.7)',
                            backdropFilter: 'blur(4px)'
                        }}
                        onClick={() => { setShowLeadSelector(false); setSearchLead(''); }}
                    >
                        <div
                            className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
                            style={{ position: 'relative', zIndex: 10000000 }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* Header */}
                            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 flex-shrink-0">
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex-1 min-w-0">
                                        <h3 className="text-xl font-extrabold text-white mb-1 truncate">Seleccionar Lead</h3>
                                        <p className="text-blue-100 text-sm truncate">Elija un Lead para auto-completar los datos</p>
                                    </div>
                                    <button
                                        onClick={() => {
                                            setShowLeadSelector(false);
                                            setSearchLead('');
                                        }}
                                        className="flex-shrink-0 p-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors"
                                    >
                                        <X className="w-5 h-5 text-white" />
                                    </button>
                                </div>
                            </div>

                            {/* Search Bar */}
                            <div className="px-6 py-3 border-b border-gray-200 bg-gray-50 flex-shrink-0">
                                <div className="relative">
                                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                                    <input
                                        type="text"
                                        placeholder="Buscar por nombre, empresa o email..."
                                        value={searchLead}
                                        onChange={(e) => setSearchLead(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2.5 border-2 border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-gray-900 placeholder-gray-400 text-sm transition-all"
                                        autoFocus
                                    />
                                </div>
                            </div>

                            {/* Lista de Leads - Scrollable con más altura */}
                            <div className="overflow-y-auto flex-1 px-6 py-3" style={{ maxHeight: 'calc(90vh - 220px)' }}>
                                {leads
                                    .filter(lead => {
                                        const search = searchLead.toLowerCase();
                                        return !search ||
                                            lead.name?.toLowerCase().includes(search) ||
                                            lead.email?.toLowerCase().includes(search) ||
                                            lead.company_name?.toLowerCase().includes(search);
                                    })
                                    .map((lead) => (
                                        <div
                                            key={lead.id}
                                            onClick={() => handleSeleccionarLead(lead)}
                                            className="group cursor-pointer border-2 border-gray-200 rounded-xl p-3 mb-2 hover:border-blue-500 hover:bg-blue-50 hover:shadow-md transition-all duration-200"
                                        >
                                            <div className="flex items-center gap-3">
                                                {/* Avatar */}
                                                <div className="flex-shrink-0 w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-500 rounded-xl flex items-center justify-center text-white font-bold text-lg shadow-sm">
                                                    {(lead.name || 'L')[0].toUpperCase()}
                                                </div>

                                                {/* Info - Flexible width with truncation */}
                                                <div className="flex-1 min-w-0">
                                                    <h4 className="font-bold text-gray-900 group-hover:text-blue-600 transition-colors truncate">
                                                        {lead.name}
                                                    </h4>
                                                    {lead.company_name && (
                                                        <p className="text-sm text-gray-500 truncate">{lead.company_name}</p>
                                                    )}
                                                    {lead.email && (
                                                        <p className="text-sm text-gray-600 flex items-center gap-1 mt-1">
                                                            <span className="text-gray-400 flex-shrink-0">✉</span>
                                                            <span className="truncate">{lead.email}</span>
                                                        </p>
                                                    )}
                                                    {lead.phone && (
                                                        <p className="text-sm text-gray-600 flex items-center gap-1">
                                                            <span className="text-gray-400 flex-shrink-0">📞</span>
                                                            <span className="truncate">{lead.phone}</span>
                                                        </p>
                                                    )}
                                                </div>

                                                {/* Botón Seleccionar */}
                                                <div className="flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <div className="bg-blue-600 text-white px-4 py-2 rounded-lg font-bold text-sm whitespace-nowrap">
                                                        Seleccionar
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                {leads.filter(lead => {
                                    const search = searchLead.toLowerCase();
                                    return !search ||
                                        lead.name?.toLowerCase().includes(search) ||
                                        lead.email?.toLowerCase().includes(search) ||
                                        lead.company_name?.toLowerCase().includes(search);
                                }).length === 0 && (
                                        <div className="text-center py-12">
                                            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                                                <Search className="w-8 h-8 text-gray-400" />
                                            </div>
                                            <p className="text-gray-500 font-medium">No se encontraron Leads</p>
                                            <p className="text-gray-400 text-sm mt-1">Intenta con otro término de búsqueda</p>
                                        </div>
                                    )}
                            </div>

                            {/* Footer */}
                            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex-shrink-0">
                                <button
                                    onClick={() => {
                                        setShowLeadSelector(false);
                                        setSearchLead('');
                                    }}
                                    className="w-full bg-white border-2 border-gray-300 text-gray-700 px-6 py-3 rounded-xl font-bold hover:bg-gray-50 transition-colors"
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }
        </>
    );
}
