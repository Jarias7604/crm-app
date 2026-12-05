-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: Argoz Real Go-Live Pilot — Clean Test Data & Import 35 Excel Items
-- Target:    Portal account slug = 'argoz' (SIPLE — Argoz y Prototal) ONLY.
-- Isolation: ZERO changes to Inmalux, other portal accounts, or non-Argoz tickets.
-- Safety:    Fully transactional; no-ops safely on environments without 'argoz'.
-- ═══════════════════════════════════════════════════════════════════════════════

DO $mig$
DECLARE
    v_acc public.client_portal_accounts%ROWTYPE;
    v_user_id uuid;
    v_user_name text;
    v_user_email text;
    v_old_ticket_ids uuid[];
    v_deleted_reqs integer := 0;
    v_deleted_tickets integer := 0;
    v_items jsonb;
    v_item jsonb;
    v_req_id uuid;
    v_ticket_id uuid;
    v_req_status text;
    v_ticket_status text;
    v_ticket_priority text;
    v_requested_at timestamptz;
    v_completed_at timestamptz;
    v_approved_by text;
    v_approved_at timestamptz;
BEGIN
    -- 1. Locate Argoz portal account strictly by slug
    SELECT * INTO v_acc
    FROM public.client_portal_accounts
    WHERE slug = 'argoz'
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE NOTICE '[argoz-pilot] Portal account slug=argoz not found in this environment — skipping safely.';
        RETURN;
    END IF;

    -- 2. Locate primary active Argoz portal user (Jo) without altering user access
    SELECT id, full_name, email
    INTO v_user_id, v_user_name, v_user_email
    FROM public.client_portal_users
    WHERE portal_account_id = v_acc.id
      AND company_id = v_acc.company_id
      AND is_active = true
    ORDER BY last_login_at DESC NULLS LAST, created_at ASC
    LIMIT 1;

    v_user_name := COALESCE(NULLIF(trim(v_user_name), ''), 'Equipo Argoz');
    v_user_email := COALESCE(NULLIF(trim(v_user_email), ''), 'soporte@argoz.com');

    -- 3. Surgical wipe of Argoz test requests + their linked mirror tickets ONLY
    PERFORM set_config('app.portal_chain_sync', 'on', true);

    SELECT COALESCE(array_agg(linked_ticket_id) FILTER (WHERE linked_ticket_id IS NOT NULL), ARRAY[]::uuid[])
    INTO v_old_ticket_ids
    FROM public.client_requests
    WHERE portal_account_id = v_acc.id
      AND company_id = v_acc.company_id;

    DELETE FROM public.client_requests
    WHERE portal_account_id = v_acc.id
      AND company_id = v_acc.company_id;
    GET DIAGNOSTICS v_deleted_reqs = ROW_COUNT;

    IF array_length(v_old_ticket_ids, 1) IS NOT NULL THEN
        DELETE FROM public.tickets
        WHERE id = ANY(v_old_ticket_ids)
          AND company_id = v_acc.company_id;
        GET DIAGNOSTICS v_deleted_tickets = ROW_COUNT;
    END IF;

    -- 4. Update Argoz modules & atomic code sequence (next new request = SOL-036)
    UPDATE public.client_portal_accounts
    SET modules = '[
          "Facturación / DTE",
          "Reportes / Hacienda",
          "Liquidaciones y Socios",
          "Finanzas / Cheques y Caja",
          "Usuarios y Permisos",
          "Interfaz / Búsquedas",
          "Inventario",
          "Otro"
        ]'::jsonb,
        next_request_seq = 36,
        updated_at = now()
    WHERE id = v_acc.id
      AND company_id = v_acc.company_id;

    -- 5. Official 35-item Excel catalog (SOL-001..SOL-035 = Excel N° 1..35, 1-to-1)
    v_items := $json$[
      {
        "n": 1,
        "code": "SOL-001",
        "type": "bug",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "ready_for_approval",
        "rank": 0,
        "requested_at": "2026-11-28T16:00:00Z",
        "title": "Reporte de ventas personalizado muestra códigos 540 y 541 en lugar de 539",
        "description": "Comportamiento actual:\nEn el reporte de ventas personalizado se muestran ventas con códigos de proyecto 539, 540 y 541.\n\nCambio solicitado:\nDebe mostrar únicamente el código 539, ya que con ese código se emitieron las facturas correspondientes.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 1 (estado inicial: Revisar)."
      },
      {
        "n": 2,
        "code": "SOL-002",
        "type": "bug",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "completed",
        "rank": 0,
        "requested_at": "2026-11-28T16:01:00Z",
        "completed_at": "2026-12-04T18:00:00Z",
        "title": "Reporte de ventas personalizado muestra código 1295 en lugar de 1294",
        "description": "Comportamiento actual:\nEn el reporte de ventas personalizado se mostraban ventas con códigos de proyecto 1294 y 1295.\n\nCambio solicitado:\nMostrar únicamente el código 1294, que corresponde al código con el que se emitieron las facturas.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 2 (marcado como Hecho)."
      },
      {
        "n": 3,
        "code": "SOL-003",
        "type": "bug",
        "module": "Facturación / DTE",
        "urgency": "high",
        "status": "in_progress",
        "rank": 0,
        "requested_at": "2026-11-28T16:02:00Z",
        "title": "Impresión de DTE debe mostrar dirección de Casa Matriz en facturas, CCF y liquidaciones",
        "description": "Comportamiento actual:\nLa dirección de la agencia se registra dependiendo del lugar donde se emite el documento.\n\nCambio solicitado:\nTodas las facturas, créditos fiscales (los que son por comisión) y comprobantes de liquidación deben emitirse e imprimirse con la dirección de Casa Matriz.\n\nObservación del cliente:\nSigue sin resolverse la impresión del DTE con la información errónea.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 3 (en proceso)."
      },
      {
        "n": 4,
        "code": "SOL-004",
        "type": "bug",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "queued",
        "rank": 1,
        "requested_at": "2026-11-28T16:03:00Z",
        "title": "Ajustar formato de Reporte de Sujetos Excluidos (Anexo 5 · Casilla #66) para Hacienda",
        "description": "Comportamiento actual:\nEl reporte de Sujetos Excluidos (Anexo 5) generado no cumple con el formato de la Casilla #66, por lo cual al subirlo a la plataforma de Hacienda no lo toma como válido.\n\nCambio solicitado:\nAplicar el formato oficial requerido según la Casilla #66 para validación exitosa en Hacienda.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 4."
      },
      {
        "n": 5,
        "code": "SOL-005",
        "type": "bug",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "queued",
        "rank": 2,
        "requested_at": "2026-11-28T16:04:00Z",
        "title": "Habilitar exportación CSV de reportes de ventas (Consumidor Final, Contribuyentes y Casilla #108)",
        "description": "Comportamiento actual:\nLos reportes de facturación de ventas a Consumidor Final, Contribuyentes y Casilla #108 no permiten generarse.\n\nCambio solicitado:\nHabilitar la generación de estos informes en formato CSV para poder probarlos y presentarlos en Hacienda.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 5."
      },
      {
        "n": 6,
        "code": "SOL-006",
        "type": "bug",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "queued",
        "rank": 3,
        "requested_at": "2026-11-28T16:05:00Z",
        "title": "Reporte de ventas personalizado muestra código 5256 en lugar de 5253",
        "description": "Comportamiento actual:\nEn el reporte de ventas personalizado se muestran ventas con códigos de proyecto 5253 y 5256.\n\nCambio solicitado:\nDebe mostrar únicamente el código 5253, ya que con ese código se emitieron las facturas.\n\nNota:\nSi deseas adjuntar la captura del Excel, puedes pegarla con Ctrl + V desde el botón Editar mientras sigue en cola.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 6."
      },
      {
        "n": 7,
        "code": "SOL-007",
        "type": "feature",
        "module": "Finanzas / Cheques y Caja",
        "urgency": "high",
        "status": "queued",
        "rank": 4,
        "requested_at": "2026-11-28T16:06:00Z",
        "title": "Permitir anular cheques aprobados (correlativo faltante, valor o banco incorrecto)",
        "description": "Comportamiento actual:\nNo se pueden anular cheques que ya fueron aprobados.\n\nCambio solicitado:\nEn la ventana de cheques aprobados debe existir la opción para anular un cheque cuando falte digitar el correlativo (ej. quedó como 0001), el valor sea incorrecto o el banco elegido no corresponda.\n\nNota:\nPuedes pegar la captura de ejemplo con Ctrl + V desde el botón Editar mientras sigue en cola.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 7."
      },
      {
        "n": 8,
        "code": "SOL-008",
        "type": "bug",
        "module": "Interfaz / Búsquedas",
        "urgency": "low",
        "status": "queued",
        "rank": 5,
        "requested_at": "2026-11-28T16:07:00Z",
        "title": "Corregir datos del Dashboard por agencia (ej. San Miguel) y agregar filtro por agencia",
        "description": "Comportamiento actual:\nEl Dashboard no muestra información en varias agencias (por ejemplo, la agencia de San Miguel no muestra información).\n\nCambio solicitado:\nMostrar ingresos y moras pendientes de cobro correspondientes a cada agencia para usuarios de sucursal (ej. San Salvador), y vista consolidada con filtro por agencia para usuarios de Casa Matriz para toma de decisiones sin imprimir reportes.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 8."
      },
      {
        "n": 9,
        "code": "SOL-009",
        "type": "feature",
        "module": "Interfaz / Búsquedas",
        "urgency": "low",
        "status": "queued",
        "rank": 6,
        "requested_at": "2026-11-28T16:08:00Z",
        "title": "Agregar barra de desplazamiento vertical en todas las pantallas CRUD",
        "description": "Comportamiento actual:\nFalta la barra de desplazamiento vertical en algunas pantallas CRUD, provocando que la información se vea cortada (solo se ha agregado en algunas vistas).\n\nCambio solicitado:\nHabilitar desplazamiento vertical consistente en todas las pantallas del sistema.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 9."
      },
      {
        "n": 10,
        "code": "SOL-010",
        "type": "feature",
        "module": "Reportes / Hacienda",
        "urgency": "normal",
        "status": "queued",
        "rank": 7,
        "requested_at": "2026-11-28T16:09:00Z",
        "title": "Crear reporte de Estado de Cuenta por Lotificación / Proyecto (CxC y deudores)",
        "description": "Comportamiento actual:\nEl reporte no existe actualmente.\n\nCambio solicitado:\nCrear un reporte ubicado en la ventana de Proyectos que muestre el estado de cuenta de cada lotificación o proyecto, detallando las cuentas por cobrar y todos los clientes o lotehabientes deudores.\n\nNota:\nSi tienes la imagen con los campos requeridos, puedes adjuntarla con Ctrl + V desde el botón Editar.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 10."
      },
      {
        "n": 11,
        "code": "SOL-011",
        "type": "bug",
        "module": "Finanzas / Cheques y Caja",
        "urgency": "normal",
        "status": "queued",
        "rank": 8,
        "requested_at": "2026-11-28T16:10:00Z",
        "title": "Revisar discrepancia de cuotas y saldo en cuenta IMP-543-10-14 (Deysi Magaly Rochac)",
        "description": "Comportamiento actual:\nCliente Deysi Magaly Rochac (código 58745, cuenta IMP-543-10-14) pagó una prima de $1,036 y ha pagado normal, pero el estado de cuenta indica 7 cuotas pendientes con saldo de $98.00.\n\nCambio solicitado:\nVerificar y corregir el cálculo: según control del cliente debe pagar únicamente 4 cuotas con saldo total de $56.00 hasta septiembre.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 11."
      },
      {
        "n": 12,
        "code": "SOL-012",
        "type": "feature",
        "module": "Liquidaciones y Socios",
        "urgency": "normal",
        "status": "queued",
        "rank": 9,
        "requested_at": "2026-11-28T16:11:00Z",
        "title": "Verificar forma de pago 'Otro' (descuento de comisión sin afectar caja) en liquidaciones",
        "description": "Comportamiento actual:\nNo existía una opción 'Otro' para comisiones descontadas directamente de los ingresos recibidos (no recibidas en efectivo).\n\nCambio solicitado / seguimiento:\nYa se resolvió cuando el CCF o factura es manual; falta verificar y garantizar que al emitirse desde Liquidaciones tampoco afecte caja.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 12."
      },
      {
        "n": 13,
        "code": "SOL-013",
        "type": "feature",
        "module": "Interfaz / Búsquedas",
        "urgency": "normal",
        "status": "queued",
        "rank": 10,
        "requested_at": "2026-11-28T16:12:00Z",
        "title": "Mostrar siempre el código del proyecto en todas las búsquedas de proyectos",
        "description": "Comportamiento actual:\nNo aparece el código del proyecto en todas las búsquedas relacionadas con proyectos, obligando a buscar uno a uno.\n\nCambio solicitado:\nMostrar siempre el código del proyecto junto al nombre en todas las búsquedas para poder digitar y verificar el código al instante.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 13."
      },
      {
        "n": 14,
        "code": "SOL-014",
        "type": "feature",
        "module": "Finanzas / Cheques y Caja",
        "urgency": "high",
        "status": "queued",
        "rank": 11,
        "requested_at": "2026-11-28T16:13:00Z",
        "title": "Implementar proceso de Cesión de Derecho actualizando crédito y código de nuevo cliente",
        "description": "Comportamiento actual:\nLa opción disponible en el submenú Generar Recibo solo agrega un cliente nuevo, pero no lo relaciona con el crédito existente.\n\nCambio solicitado:\nImplementar la Cesión de Derecho para actualizar el crédito del dueño anterior asignando los datos del nuevo cliente y aplicando el cambio de código según el flujograma enviado.\n\nNota:\nSi deseas adjuntar el flujograma directo aquí, usa el botón Editar mientras sigue en cola.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 14."
      },
      {
        "n": 15,
        "code": "SOL-015",
        "type": "feature",
        "module": "Usuarios y Permisos",
        "urgency": "normal",
        "status": "queued",
        "rank": 12,
        "requested_at": "2026-11-28T16:14:00Z",
        "title": "Crear usuario Sandra Rivera (Cajera de Casa Matriz)",
        "description": "Comportamiento actual:\nNo existe el usuario Sandra Rivera (Cajera de Casa Matriz).\n\nCambio solicitado:\nCrear el usuario con el mismo perfil y permisos de los usuarios cajeros de cada agencia.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 15."
      },
      {
        "n": 16,
        "code": "SOL-016",
        "type": "feature",
        "module": "Interfaz / Búsquedas",
        "urgency": "normal",
        "status": "queued",
        "rank": 13,
        "requested_at": "2026-11-28T16:15:00Z",
        "title": "Mostrar código antepuesto al nombre en todas las búsquedas de clientes",
        "description": "Comportamiento actual:\nLas búsquedas de clientes no muestran el código antepuesto al nombre, dificultando identificar clientes con nombres similares.\n\nCambio solicitado:\nEn todas las pantallas relacionadas con clientes, permitir buscar digitando y mostrar el código antepuesto al nombre del cliente (igual que en búsquedas de proyectos).\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 16."
      },
      {
        "n": 17,
        "code": "SOL-017",
        "type": "feature",
        "module": "Usuarios y Permisos",
        "urgency": "normal",
        "status": "queued",
        "rank": 14,
        "requested_at": "2026-11-28T16:16:00Z",
        "title": "Crear usuario Wendy Hernández para sociedad Proyectos Totales S.A. de C.V.",
        "description": "Comportamiento actual:\nNo existe el usuario Wendy Hernández para la sociedad Proyectos Totales S.A. de C.V.\n\nCambio solicitado:\nCrear el usuario con los mismos permisos que los usuarios administradores, pero sin acceso a configuraciones del sistema.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 17."
      },
      {
        "n": 18,
        "code": "SOL-018",
        "type": "feature",
        "module": "Liquidaciones y Socios",
        "urgency": "high",
        "status": "queued",
        "rank": 15,
        "requested_at": "2026-11-28T16:17:00Z",
        "title": "Aplicar reparto de ingresos por tipo de proyecto (administrado) para socios no contribuyentes",
        "description": "Comportamiento actual:\nPara socios no contribuyentes el reparto de ingresos depende de si la factura se reportó como venta a cuenta de tercero; aunque se cambió el campo 'se liquida' de No a Sí, no realiza el reparto del ingreso.\n\nCambio solicitado:\nLa regla de reparto debe definirse desde la clasificación del proyecto (propio vs. administrado), ejecutando siempre el reparto en proyectos administrados sin exigir que el socio no contribuyente esté reportado como venta a tercero.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 18."
      },
      {
        "n": 19,
        "code": "SOL-019",
        "type": "feature",
        "module": "Liquidaciones y Socios",
        "urgency": "high",
        "status": "queued",
        "rank": 16,
        "requested_at": "2026-11-28T16:18:00Z",
        "title": "Habilitar descarga masiva de PDF y JSON por proyecto para liquidaciones de socios",
        "description": "Comportamiento actual:\nNo existe descarga masiva de archivos PDF y JSON por proyecto.\n\nCambio solicitado:\nHabilitar la descarga masiva de PDF y JSON por proyecto a la mayor brevedad para notificar a los socios sobre su liquidación y cheque. Idealmente que los PDF se adjunten directamente en las liquidaciones de los socios.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 19."
      },
      {
        "n": 20,
        "code": "SOL-020",
        "type": "feature",
        "module": "Reportes / Hacienda",
        "urgency": "normal",
        "status": "queued",
        "rank": 17,
        "requested_at": "2026-11-28T16:19:00Z",
        "title": "Crear reporte de Cheques Emitidos exportable a Excel y PDF",
        "description": "Comportamiento actual:\nNo existe reporte de cheques emitidos a la fecha.\n\nCambio solicitado:\nCrear el reporte de cheques emitidos con exportación en formatos Excel y PDF.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 20."
      },
      {
        "n": 21,
        "code": "SOL-021",
        "type": "feature",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "queued",
        "rank": 18,
        "requested_at": "2026-11-28T16:20:00Z",
        "title": "Crear reporte desglosado de Otros Ingresos por código de inventario (diario, semanal, mensual)",
        "description": "Comportamiento actual:\nNo existe un reporte desglosado de los otros ingresos obtenidos.\n\nCambio solicitado:\nDesglosar el reporte con base en los códigos ya configurados en el inventario, permitiendo consultarlo en rango diario, semanal o mensual e incluirlo en el reporte personalizado.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 21."
      },
      {
        "n": 22,
        "code": "SOL-022",
        "type": "feature",
        "module": "Liquidaciones y Socios",
        "urgency": "high",
        "status": "queued",
        "rank": 19,
        "requested_at": "2026-11-28T16:21:00Z",
        "title": "Agrupar en Liquidaciones facturas, DTE de comisión, comprobante y liquidación por cada socio",
        "description": "Comportamiento actual:\nEn Liquidaciones no existe opción para agrupar o ver todas las facturas emitidas de un proyecto junto con el DTE de comisión, comprobante de liquidación y la liquidación respectiva por socio (incluso si no es el socio principal).\n\nCambio solicitado:\nGenerar una vista/comprobante consolidado por socio (similar al comprobante de liquidaciones) incluyendo toda la documentación de respaldo para administrar de manera transparente los proyectos de Corporación Argoz.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 22."
      },
      {
        "n": 23,
        "code": "SOL-023",
        "type": "bug",
        "module": "Facturación / DTE",
        "urgency": "high",
        "status": "queued",
        "rank": 20,
        "requested_at": "2026-11-28T16:22:00Z",
        "title": "Eliminar código de cliente duplicado junto al nombre en el PDF del DTE",
        "description": "Comportamiento actual:\nAl visualizar el PDF de los DTE emitidos, el sistema coloca el código del cliente a la par del nombre y también lo vuelve a mostrar en la fila siguiente de código.\n\nCambio solicitado:\nQuitar el código del cliente del campo Nombre y dejarlo únicamente en el apartado de Código.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 23."
      },
      {
        "n": 24,
        "code": "SOL-024",
        "type": "feature",
        "module": "Liquidaciones y Socios",
        "urgency": "normal",
        "status": "queued",
        "rank": 21,
        "requested_at": "2026-11-28T16:23:00Z",
        "title": "Agregar filtro de búsqueda por nombre de socio en Liquidaciones / Historial",
        "description": "Comportamiento actual:\nEn Liquidaciones / Historial no hay filtro de búsqueda, por lo que hay que recorrer página por página.\n\nCambio solicitado:\nAgregar buscador por nombre del socio directamente dentro del apartado de Historial de Liquidaciones.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 24."
      },
      {
        "n": 25,
        "code": "SOL-025",
        "type": "bug",
        "module": "Facturación / DTE",
        "urgency": "normal",
        "status": "queued",
        "rank": 22,
        "requested_at": "2026-11-28T16:24:00Z",
        "title": "Autocompletar nombre, correo y teléfono de quien cancela en PDF de CCF y Factura",
        "description": "Comportamiento actual:\nEn el PDF de CCF o Factura, si no se llenan manualmente nombre, correo y teléfono de la persona que cancela, solo aparece el número de DUI o documento de identificación.\n\nCambio solicitado:\nAsumir automáticamente los datos del cliente (nombre, correo y teléfono) cuando no se digiten manualmente en la emisión.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 25."
      },
      {
        "n": 26,
        "code": "SOL-026",
        "type": "bug",
        "module": "Reportes / Hacienda",
        "urgency": "normal",
        "status": "queued",
        "rank": 23,
        "requested_at": "2026-11-28T16:25:00Z",
        "title": "Separar reportes de ingresos por sociedad (Argoz vs. Prototal / El Coco)",
        "description": "Comportamiento actual:\nLos reportes de ingresos mezclan movimientos de ambas sociedades (por ejemplo, aparecen movimientos del proyecto El Coco dentro de reportes emitidos en Corporación Argoz).\n\nCambio solicitado:\nSeparar estrictamente la información de ingresos por sociedad / asociación.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 26."
      },
      {
        "n": 27,
        "code": "SOL-027",
        "type": "feature",
        "module": "Finanzas / Cheques y Caja",
        "urgency": "normal",
        "status": "queued",
        "rank": 24,
        "requested_at": "2026-11-28T16:26:00Z",
        "title": "Identificar aperturas diarias de caja por agencia como Turno 1 y Turno 2",
        "description": "Comportamiento actual:\nEn las agencias se abren dos cajas al día sin distinción de turno.\n\nCambio solicitado:\nNombrar automáticamente como 'Turno 1' la primera caja que se aperture en el día y 'Turno 2' la segunda caja.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 27."
      },
      {
        "n": 28,
        "code": "SOL-028",
        "type": "feature",
        "module": "Usuarios y Permisos",
        "urgency": "high",
        "status": "queued",
        "rank": 25,
        "requested_at": "2026-11-28T16:27:00Z",
        "title": "Crear Bitácora de acciones por usuario (3 administradores) y corregir apellidos repetidos",
        "description": "Comportamiento actual:\nNo existe una bitácora de movimientos por usuario, y algunos usuarios muestran el apellido repetido.\n\nCambio solicitado:\nAgregar una bitácora de acciones donde se visualicen todos los movimientos de cada usuario, visible únicamente para los tres administradores: Yanci Deodanes, Alexander Avalos y Jonathan Cornejo. Además corregir la duplicación de apellidos en usuarios.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 28."
      },
      {
        "n": 29,
        "code": "SOL-029",
        "type": "feature",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "queued",
        "rank": 26,
        "requested_at": "2026-11-28T16:28:00Z",
        "title": "Agregar código de proyecto junto al nombre en el buscador de Reporte de Ventas",
        "description": "Comportamiento actual:\nEn el Reporte de Ventas solo se puede buscar por nombre de proyecto, lo que genera confusión cuando existen varios proyectos con el mismo nombre.\n\nCambio solicitado:\nMostrar y permitir buscar por código de proyecto junto al nombre para identificar el proyecto exacto sin ambigüedad.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 29."
      },
      {
        "n": 30,
        "code": "SOL-030",
        "type": "feature",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "queued",
        "rank": 27,
        "requested_at": "2026-11-28T16:29:00Z",
        "title": "Separar ventas a cuenta de terceros en Libros de Ventas (contribuyentes vs. no contribuyentes)",
        "description": "Comportamiento actual:\nLos Libros de Ventas no separan las ventas a cuenta de terceros por condición fiscal.\n\nCambio solicitado:\nSeparar en los Libros de Ventas las ventas a cuenta de terceros dividiéndolas en Terceros Contribuyentes y Terceros No Contribuyentes.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 30."
      },
      {
        "n": 31,
        "code": "SOL-031",
        "type": "feature",
        "module": "Reportes / Hacienda",
        "urgency": "high",
        "status": "queued",
        "rank": 28,
        "requested_at": "2026-11-28T16:30:00Z",
        "title": "Habilitar reportes de archivos para declaraciones de ventas (Consumidor Final, Contribuyentes, Casillas 66, 108 y 163)",
        "description": "Comportamiento actual:\nNo están habilitados todos los archivos de declaración requeridos para el área de ventas.\n\nCambio solicitado:\nHabilitar generación de archivos para declaraciones: Ventas a Consumidor Final (incluyendo ventas a cuenta de terceros no contribuyentes), Contribuyentes, Casilla 66, Casilla 108 y Casilla 163.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 31."
      },
      {
        "n": 32,
        "code": "SOL-032",
        "type": "feature",
        "module": "Liquidaciones y Socios",
        "urgency": "high",
        "status": "queued",
        "rank": 29,
        "requested_at": "2026-10-28T16:00:00Z",
        "title": "Generar archivo previo de verificación e histórico de datos antes de emitir liquidaciones",
        "description": "Comportamiento actual:\nNo existe un archivo previo para revisar los datos consolidados antes de emitir las liquidaciones.\n\nCambio solicitado:\nGenerar un archivo previo de verificación con todos los datos que llevará la liquidación (según el ejemplo mostrado en la reunión del 28/10/26) y conservar un archivo histórico de todas las liquidaciones emitidas.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 32."
      },
      {
        "n": 33,
        "code": "SOL-033",
        "type": "feature",
        "module": "Facturación / DTE",
        "urgency": "high",
        "status": "queued",
        "rank": 30,
        "requested_at": "2026-12-03T16:00:00Z",
        "title": "Anulación masiva y reemisión de DTE por proyecto/fecha/agencia sin revertir abonos de crédito",
        "description": "Comportamiento actual:\nNo existe anulación masiva y reemisión de DTE que preserve los pagos aplicados al crédito cuando el cobro no tuvo error de valores.\n\nCambio solicitado:\nHabilitar anulación masiva y reemisión de DTE por proyectos, rangos de fechas o agencias (cubriendo octubre, noviembre y operaciones futuras): si no hay error en valores del cobro, permitir solo anular y reemitir el DTE sin modificar el crédito ni repetir el cobro de la cuota; si existe error de valores, proceder con la anulación total del movimiento.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 33 (03/12/2026)."
      },
      {
        "n": 34,
        "code": "SOL-034",
        "type": "feature",
        "module": "Liquidaciones y Socios",
        "urgency": "high",
        "status": "queued",
        "rank": 31,
        "requested_at": "2026-12-04T16:00:00Z",
        "title": "Permitir selección múltiple y agrupación de proyectos en Liquidaciones",
        "description": "Comportamiento actual:\nEn el apartado de Liquidaciones no permite seleccionar más de un proyecto a liquidar a la vez.\n\nCambio solicitado:\nDesplegar un listado con selección múltiple (o agrupación según búsqueda) para poder liquidar en bloque los proyectos que no tienen problemas de emisión de documento de liquidación.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 34 (04/12/2026)."
      },
      {
        "n": 35,
        "code": "SOL-035",
        "type": "feature",
        "module": "Facturación / DTE",
        "urgency": "high",
        "status": "queued",
        "rank": 32,
        "requested_at": "2026-12-04T16:05:00Z",
        "title": "Validar y notificar existencia de ficha de socio antes de ejecutar el cobro de cuota",
        "description": "Comportamiento actual:\nEn el proceso de facturación / cobro de cuota no existe notificación previa de existencia de socio.\n\nCambio solicitado:\nAl ejecutar el cobro de una cuota, validar automáticamente la existencia de socios y mostrar un mensaje de revisión antes de procesar el cobro para actualizar de inmediato la ficha del socio en el sistema.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 35 (04/12/2026)."
      }
    ]$json$::jsonb;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
        v_req_status := v_item->>'status';
        v_ticket_status := public.map_client_request_status_to_ticket(v_req_status);
        v_ticket_priority := public.map_client_urgency_to_ticket_priority(v_item->>'urgency');
        v_requested_at := (v_item->>'requested_at')::timestamptz;
        v_completed_at := CASE
            WHEN v_item ? 'completed_at' THEN (v_item->>'completed_at')::timestamptz
            ELSE NULL
        END;
        v_approved_by := CASE
            WHEN v_req_status = 'completed' THEN 'Confirmado en listado inicial'
            ELSE NULL
        END;
        v_approved_at := v_completed_at;

        INSERT INTO public.client_requests (
            company_id,
            portal_account_id,
            requester_user_id,
            requester_name,
            requester_email,
            request_code,
            request_type,
            title,
            description,
            module_name,
            status,
            client_priority_rank,
            urgency,
            due_date,
            attachments,
            approved_by_name,
            approved_at,
            completed_at,
            requested_at,
            created_at,
            updated_at
        ) VALUES (
            v_acc.company_id,
            v_acc.id,
            v_user_id,
            v_user_name,
            v_user_email,
            v_item->>'code',
            v_item->>'type',
            v_item->>'title',
            v_item->>'description',
            v_item->>'module',
            v_req_status,
            (v_item->>'rank')::integer,
            v_item->>'urgency',
            NULL,
            '[]'::jsonb,
            v_approved_by,
            v_approved_at,
            v_completed_at,
            v_requested_at,
            v_requested_at,
            COALESCE(v_completed_at, v_requested_at)
        )
        RETURNING id INTO v_req_id;

        -- Synchronized operational Ticket in public.tickets (zero false overdue dates)
        INSERT INTO public.tickets (
            company_id,
            title,
            description,
            status,
            priority,
            lead_name,
            due_date,
            last_status_change_at,
            resolved_at,
            created_at,
            updated_at,
            metadata
        ) VALUES (
            v_acc.company_id,
            '[' || (v_item->>'code') || '] ' || (v_item->>'title'),
            v_item->>'description',
            v_ticket_status,
            v_ticket_priority,
            '🌐 ' || v_acc.name || ' · ' || (v_item->>'code'),
            NULL,
            COALESCE(v_completed_at, v_requested_at),
            v_completed_at,
            v_requested_at,
            COALESCE(v_completed_at, v_requested_at),
            jsonb_build_object(
                'source', 'client_portal',
                'client_request_id', v_req_id,
                'client_request_code', v_item->>'code',
                'portal_account_id', v_acc.id,
                'portal_account_name', v_acc.name,
                'portal_slug', v_acc.slug,
                'software_name', v_acc.software_name,
                'request_type', v_item->>'type',
                'module_name', v_item->>'module',
                'requester_name', v_user_name,
                'requester_email', v_user_email,
                'client_priority_rank', (v_item->>'rank')::integer,
                'portal_status', v_req_status,
                'portal_attachments', '[]'::jsonb,
                'import_batch', 'argoz_pilot_excel_2026_12_04'
            )
        )
        RETURNING id INTO v_ticket_id;

        UPDATE public.client_requests
        SET linked_ticket_id = v_ticket_id
        WHERE id = v_req_id;

        INSERT INTO public.client_request_comments (
            company_id,
            request_id,
            author_type,
            author_name,
            author_email,
            is_internal,
            body,
            created_at
        ) VALUES (
            v_acc.company_id,
            v_req_id,
            'system',
            v_user_name,
            v_user_email,
            false,
            'Solicitud importada del listado oficial Argoz / Prototal (Ref. Excel #' || (v_item->>'n') || ').',
            v_requested_at
        );
    END LOOP;

    PERFORM set_config('app.portal_chain_sync', 'off', true);

    RAISE NOTICE '[argoz-pilot] Done: deleted % test requests & % linked tickets; imported 35 real Excel requests (SOL-001..SOL-035, next_request_seq=36).',
        v_deleted_reqs, v_deleted_tickets;
END $mig$;
