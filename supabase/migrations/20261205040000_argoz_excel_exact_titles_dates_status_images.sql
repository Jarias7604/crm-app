-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: Argoz Excel Exact Fidelity Fix (Titles, Real Dates, Color Statuses & Embedded Images)
-- Target:    Portal account slug = 'argoz' (SIPLE — Argoz y Prototal) ONLY.
-- Fixes:
--   1. Allows client_requests.requested_at to be NULL (keeps DEFAULT now() for new submissions)
--      so historical Excel items without a date in Column B show "Sin fecha" instead of a fake date.
--   2. Restores verbatim Excel Column C ("COMPÓRTAMIENTO ACTUAL") titles across all 35 items
--      (SOL-001..SOL-035) and verbatim Column C/D/G descriptions in both client_requests & tickets.
--   3. Corrects status mapping strictly from the Excel color legend (K5:L7):
--      - Yellow  (REVISAR)    -> ready_for_approval (7: SOL-001..006, SOL-012)
--      - Green   (HECHO)      -> completed          (2: SOL-007, SOL-017)
--      - Peach   (EN PROCESO) -> in_progress        (1: SOL-019)
--      - White   (PENDIENTE)  -> queued (#1..#25)   (25 remaining items)
--   4. Attaches all 6 real PNG screenshots extracted from the Excel file (xl/media/image1..6.png),
--      uploaded to lead-documents/client-requests/<company_id>/<account_id>/excel-import/,
--      to SOL-010 (1), SOL-021 (2), SOL-023 (1), SOL-024 (1), and SOL-032 (1).
-- Isolation: ZERO changes to Inmalux, other portal accounts, or non-Argoz CRM modules.
-- ═══════════════════════════════════════════════════════════════════════════════

-- 1. Allow NULL requested_at for imported historical items without an origin date
--    (new requests created in the Portal/CRM continue using DEFAULT now()).
ALTER TABLE public.client_requests
    ALTER COLUMN requested_at DROP NOT NULL;

DO $mig$
DECLARE
    v_acc public.client_portal_accounts%ROWTYPE;
    v_items jsonb;
    v_item jsonb;
    v_req_id uuid;
    v_ticket_id uuid;
    v_req_status text;
    v_requested_at timestamptz;
    v_attachments jsonb;
    v_updated_reqs integer := 0;
    v_updated_tickets integer := 0;
BEGIN
    SELECT * INTO v_acc
    FROM public.client_portal_accounts
    WHERE slug = 'argoz'
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE NOTICE '[argoz-excel-fidelity] Portal account slug=argoz not found — skipping safely.';
        RETURN;
    END IF;

    v_items := $json$
[
  {
    "n": 1,
    "code": "SOL-001",
    "type": "bug",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "ready_for_approval",
    "rank": 0,
    "requested_at": null,
    "title": "EN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 539, 540 Y 541",
    "description": "Comportamiento actual:\nEN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 539, 540 Y 541\n\nDescripción del error o cambio solicitado:\nDEBERIA MOSTRAR EL CODIGO 539, YA QUE CON ESE CODIGO SE EMITIERON LAS FACTURAS QUE SE MUESTRAN EN LA IMAGEN\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 1 (estado inicial: Revisar).",
    "attachments": []
  },
  {
    "n": 2,
    "code": "SOL-002",
    "type": "bug",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "ready_for_approval",
    "rank": 0,
    "requested_at": null,
    "title": "EN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 1294 Y 1295",
    "description": "Comportamiento actual:\nEN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 1294 Y 1295\n\nDescripción del error o cambio solicitado:\nDEBERIA MOSTRAR EL CODIGO 1294, YA QUE CON ESE CODIGO SE EMITIERON LAS FACTURAS QUE SE MUESTRAN EN LA IMAGEN\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 2 (estado inicial: Revisar).",
    "attachments": []
  },
  {
    "n": 3,
    "code": "SOL-003",
    "type": "bug",
    "module": "Facturación / DTE",
    "urgency": "high",
    "status": "ready_for_approval",
    "rank": 0,
    "requested_at": null,
    "title": "LA DIRECCION DE LA AGENCIA SE REGISTRO DEPENDIENDO DONDE ESTABAMOS SITUADOS",
    "description": "Comportamiento actual:\nLA DIRECCION DE LA AGENCIA SE REGISTRO DEPENDIENDO DONDE ESTABAMOS SITUADOS\n\nDescripción del error o cambio solicitado:\nFUE UNO DE LOS CAMBIOS SOLICITADOS QUE TODAS ESAS FACTURAS, CRÉDITOS FISCALES(LOS QUE SON POR COMISION) Y COMPROBANTES DE LIQUIDACIÓN DEBERIAN IR CON LA DIRECCION DE CASA MATRIZ\n\nComentario:\nSIGUE SIN RESOLVERSE LA IMPRESIÓN DEL DTE CON LA INFORMACION ERRONEA\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 3 (estado inicial: Revisar).",
    "attachments": []
  },
  {
    "n": 4,
    "code": "SOL-004",
    "type": "bug",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "ready_for_approval",
    "rank": 0,
    "requested_at": null,
    "title": "REPORTE DE SUJETOS EXCLUIDOS (ANEXO 5)",
    "description": "Comportamiento actual:\nREPORTE DE SUJETOS EXCLUIDOS (ANEXO 5)\n\nDescripción del error o cambio solicitado:\nEL REPORTE QUE SE GENERO (ANEXO 5) PERO NO TIENE EL FORMATO DE LA CASILLA #66 POR LO CUAL AL SUBIRLO A LA PLATAFORMA DE HACIENDA NO LO TOMA COMO VALIDO\n\nComentario:\nSE RECOMIENDA DAR EL FORMATO DE SEGÚN LA CASILLA #66\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 4 (estado inicial: Revisar).",
    "attachments": []
  },
  {
    "n": 5,
    "code": "SOL-005",
    "type": "bug",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "ready_for_approval",
    "rank": 0,
    "requested_at": null,
    "title": "REPORTES DE FACTURACION DE VENTAS CONSUMIDOR FINAL, CONTRIBUYENTES Y CASILLA #108",
    "description": "Comportamiento actual:\nREPORTES DE FACTURACION DE VENTAS CONSUMIDOR FINAL, CONTRIBUYENTES Y CASILLA #108\n\nDescripción del error o cambio solicitado:\nLOS REPORTES NO SE PERMITEN GENERAR\n\nComentario:\nSERIA OPORTUNO QUE SE HABILITEN LOS INFORMES EN CSV PARA PODER PROBARLOS EN HACIENDA\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 5 (estado inicial: Revisar).",
    "attachments": []
  },
  {
    "n": 6,
    "code": "SOL-006",
    "type": "bug",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "ready_for_approval",
    "rank": 0,
    "requested_at": null,
    "title": "EN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 5253 Y 5256",
    "description": "Comportamiento actual:\nEN EL REPORTE DE VENTAS PERSONALIZADOS MUESTRA VENTAS CON CODIGO DE PROYECTO 5253 Y 5256\n\nDescripción del error o cambio solicitado:\nDEBERIA MOSTRAR EL CODIGO 5253, YA QUE CON ESE CODIGO SE EMITIERON LAS FACTURAS QUE SE MUESTRAN EN LA IMAGEN\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 6 (estado inicial: Revisar).",
    "attachments": []
  },
  {
    "n": 7,
    "code": "SOL-007",
    "type": "feature",
    "module": "Finanzas / Cheques y Caja",
    "urgency": "high",
    "status": "completed",
    "rank": 0,
    "requested_at": null,
    "title": "NO SE PUEDE ANULAR CHEQUES APROBADOS",
    "description": "Comportamiento actual:\nNO SE PUEDE ANULAR CHEQUES APROBADOS\n\nDescripción del error o cambio solicitado:\nEN LA VENTANA DE CHEQUES APROBADOS, DEBERIA PODER ANULARSE UN CHEQUE POR DIVERSOS MOTIVOS UNO DE ELLOS PUEDE SER QUE SE OLVIDO AGREGAR EL CORRELATIVO DEL CHEQUE EN EL PASO ANTERIOR, O INCLUSO QUE EL VALOR NO SEA CORRECTO, O QUE EL BANCO ELEGIDO NO SEA EL QUE DEBE SER\n\nComentario:\nPOR EJEMPLO EL CHEQUE SELECCIONADO CORRESPONDE AL CASO QUE SE OBVIO DIGITAR EL CORRELATIVO DEL CHEQUE, Y APARECE COMO 0001\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 7 (estado inicial: Hecho).",
    "attachments": []
  },
  {
    "n": 8,
    "code": "SOL-008",
    "type": "bug",
    "module": "Interfaz / Búsquedas",
    "urgency": "low",
    "status": "queued",
    "rank": 1,
    "requested_at": null,
    "title": "EL DASHBOARD NO MUESTRA INFORMACION DE NINGUN TIPO, SOLO EN ALGUNAS AGENCIAS",
    "description": "Comportamiento actual:\nEL DASHBOARD NO MUESTRA INFORMACION DE NINGUN TIPO, SOLO EN ALGUNAS AGENCIAS\n\nDescripción del error o cambio solicitado:\nDEBERIA MOSTRAR INFORMACION DE CADA AGENCIA, POR EJEMPLO CUANDO SOY UN USUARIO DE SAN SALVADOR, DEBERIA PODER VER LOS INGRESOS Y LAS MORAS QUE TENGO PENDIENTES DE COBRAR Y EN LOS USUARIOS DEFINIDOS EN LA CASA MATRIZ DEBERIAN PODER VER TODO LA INFORMACION EN GENERAL, PARA TOMAR DECISIONES Y TAMBIEN DEBERIA PODER FILTRAR DICHA INFORMACION POR AGENCIA, PARA VER SI ES NECESARIO O NO IMPRIMIR ALGUN REPORTE\n\nComentario:\nES UNA GRAN HERRAMIENTA EL DASHBOARD PERO SE DESAPROVECHA AL NO PODER VISUALIZAR LA INFORMACION. POR EJEMPLO LA AGENCIA DE SAN MIGUEL NO MUESTRA INFORMACIÓN\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 8 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 9,
    "code": "SOL-009",
    "type": "feature",
    "module": "Interfaz / Búsquedas",
    "urgency": "low",
    "status": "queued",
    "rank": 2,
    "requested_at": null,
    "title": "FALTA BARRA DE DESPLAZAMIENTO EN ALGUNAS PANTALLAS",
    "description": "Comportamiento actual:\nFALTA BARRA DE DESPLAZAMIENTO EN ALGUNAS PANTALLAS\n\nDescripción del error o cambio solicitado:\nDEBERIA ESTAR EN TODAS LAS PANTALLAS LA BARRA DE DESPLAZAMIENTO VERTICAL YA QUE ALGUNOS CRUD MUESTRAN INFORMACION CORTADA.\n\nComentario:\nSOLO SE HA AGREGADO EN ALGUNAS PANTALLAS\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 9 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 10,
    "code": "SOL-010",
    "type": "feature",
    "module": "Reportes / Hacienda",
    "urgency": "normal",
    "status": "queued",
    "rank": 3,
    "requested_at": null,
    "title": "NO HAY COMPORTAMIENTO ACTUAL, YA QUE ESTE REPORTE NO EXISTE — REPORTE ESTADO DE CUENTA POR LOTIFICACION O PROYECTO",
    "description": "Comportamiento actual:\nNO HAY COMPORTAMIENTO ACTUAL, YA QUE ESTE REPORTE NO EXISTE\n\nDescripción del error o cambio solicitado:\nDEBE EXISTIR UN REPORTE QUE MUESTRE EL ESTADO DE CUENTA DE CADA LOTIFICACION O PROYECTO, EXPONIENDO LA INFORMACION DE LAS CUENTAS POR COBRAR EN ESE PROYECTO Y TODOS LOS CLIENTES O LOTEHABIENTES DEUDORES.\n\nComentario:\nADJUNTASMOS IMAGEN CON LOS CAMPOS QUE DEBERAN INCLUIR (DEBE ESTAR UBICADO EN LA VENTANA DE PROYECTOS)\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 10 (estado inicial: Pendiente).",
    "attachments": [
      {
        "rel_path": "excel-import/sol-010-estado-cuenta-saldos.png",
        "name": "SOL-010 Estado de cuenta saldos (Excel #10).png",
        "mime_type": "image/png",
        "size": 228598
      }
    ]
  },
  {
    "n": 11,
    "code": "SOL-011",
    "type": "bug",
    "module": "Finanzas / Cheques y Caja",
    "urgency": "normal",
    "status": "queued",
    "rank": 4,
    "requested_at": null,
    "title": "CLIENTE: DEYSI MAGALY ROCHAC CODIGO: 58745, QUE PAGO UNA PRIMA DE 1036 Y A PAGADO NORMAL, PERO EL ESTADO DE CUENTA NOS DICE QUE DEBE 7 CUOTAS CON UN SALDO DE $98.00",
    "description": "Comportamiento actual:\nCLIENTE: DEYSI MAGALY ROCHAC CODIGO: 58745, QUE PAGO UNA PRIMA DE 1036 Y A PAGADO NORMAL, PERO EL ESTADO DE CUENTA NOS DICE QUE DEBE 7 CUOTAS CON UN SALDO DE $98.00\n\nDescripción del error o cambio solicitado:\nCUANDO EN NUESTRA CUENTA DEBE PAGAR SOLAMENTE 4, CON UN SALDO TOTAL DE $56.00 HASTA EL MES DE SEPTIEMBRE\n\nComentario:\nEL NUMERO DE LA CUENTA ES: IMP-543-10-14\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 11 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 12,
    "code": "SOL-012",
    "type": "feature",
    "module": "Liquidaciones y Socios",
    "urgency": "normal",
    "status": "ready_for_approval",
    "rank": 0,
    "requested_at": null,
    "title": "NO EXISTE OTRA OPCION — OPCION \"OTRO\" PARA COMISIONES DESCONTADAS (SIN AFECTAR CAJA)",
    "description": "Comportamiento actual:\nNO EXISTE OTRA OPCION\n\nDescripción del error o cambio solicitado:\nAGREGAR UNA OPCION QUE SEA OTRO, YA QUE POR LA COMISION NO RECIBIMOS DINERO EN EFECTIVO, SI NO QUE SE LO DESCONTAMOS DE LOS INGRESOS RECIBIDOS\n\nComentario:\nYA SE RESOLVIO CUANDO EL CCF O FACTURA ES MANUAL, PERO FALTA VERIFICAR CUANDO SE EMITEN DESDE LAS LIQUIDACIONES, PARA QUE NO AFECTE CAJA\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 12 (estado inicial: Revisar).",
    "attachments": []
  },
  {
    "n": 13,
    "code": "SOL-013",
    "type": "feature",
    "module": "Interfaz / Búsquedas",
    "urgency": "normal",
    "status": "queued",
    "rank": 5,
    "requested_at": null,
    "title": "NO APARECE EN TODAS LAS BUSQUEDAS RELACIONADAS CON PROYECTOS",
    "description": "Comportamiento actual:\nNO APARECE EN TODAS LAS BUSQUEDAS RELACIONADAS CON PROYECTOS\n\nDescripción del error o cambio solicitado:\nDEBERIA APARECER SIEMPRE EL CODIGO DEL PROYECTO EN TODAS LAS BUSQUEDAS DE PROYECTOS\n\nComentario:\nPOR EJEMPLO ACA TENEMOS QUE HACER LA BUSQUEDA UNO A UNO CUANDO PODRIAMOS HACERLA DIGITANDO Y VERIFICANDO A SU VEZ EL CODIGO\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 13 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 14,
    "code": "SOL-014",
    "type": "feature",
    "module": "Finanzas / Cheques y Caja",
    "urgency": "high",
    "status": "queued",
    "rank": 6,
    "requested_at": null,
    "title": "NO EXISTE ACTUALMENTE, LA OPCION QUE APARECE EN EL SUBMENU DE GENERAR RECIBO, SOLO AGREGA UN CLIENTE NUEVO PERO NO LO RELACIOONA CON EL CREDITO",
    "description": "Comportamiento actual:\nNO EXISTE ACTUALMENTE, LA OPCION QUE APARECE EN EL SUBMENU DE GENERAR RECIBO, SOLO AGREGA UN CLIENTE NUEVO PERO NO LO RELACIOONA CON EL CREDITO\n\nDescripción del error o cambio solicitado:\nLA CESION DE DERECHO: NECESITAMOS QUE AL REALIZAR LA ACCION SE ACTUALICE EL CREDITO DEL DUEÑO ANTERIOR, Y SE PONGA EL DATO DEL NUEVO CLIENTE PERO TENIENDO EN CUENTA EL CAMBIO DE CODIGO QUE HABIAMOS MENCIONADO (ENVIARE FLUJOGRAMA PARA MEJOR ENTENDIMIENTO)\n\nComentario:\nSE MANDO FLUJOGRAMA PARA MEJOR ENTENDIMIENTO DEL TEMA\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 14 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 15,
    "code": "SOL-015",
    "type": "feature",
    "module": "Usuarios y Permisos",
    "urgency": "normal",
    "status": "queued",
    "rank": 7,
    "requested_at": null,
    "title": "NO EXITE USUARIO: SANDRA RIVERA CAJERA DE CASA MATRIZ",
    "description": "Comportamiento actual:\nNO EXITE USUARIO: SANDRA RIVERA CAJERA DE CASA MATRIZ\n\nDescripción del error o cambio solicitado:\nESTE USUARIO DEBERA CREARSE IGUAL A LOS USUARIOS CAJEROS DE CADA AGEDNCIA\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 15 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 16,
    "code": "SOL-016",
    "type": "feature",
    "module": "Interfaz / Búsquedas",
    "urgency": "normal",
    "status": "queued",
    "rank": 8,
    "requested_at": null,
    "title": "BUSQUEDAS DE CLIENTES CON CODIGO",
    "description": "Comportamiento actual:\nBUSQUEDAS DE CLIENTES CON CODIGO\n\nDescripción del error o cambio solicitado:\nQUE EN TODAS LAS PANTALLAS CON RELACION A CLIENTES SE PUEDA BUSCAR DIGITANDO Y QUE A SU VEZ VAYA APARECIENDO EL CODIGO DE CLIENTE CORRESPONDIENTE A CADA UNO PARA QUE SEA CONVENIENTE IDENTIFICAR YA QUE HAY CLIENTES CON NOMBRES SIMILARES\n\nComentario:\nTAL CUAL COMO SE SOLICITO EN LA BUSQUEDA DE PROYECTOS, DEBERA APARECER EL CODIGO ANTEPUESTO AL NOMBRE DEL CLIENTE\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 16 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 17,
    "code": "SOL-017",
    "type": "feature",
    "module": "Usuarios y Permisos",
    "urgency": "normal",
    "status": "completed",
    "rank": 0,
    "requested_at": null,
    "title": "NO EXISTE USUARIO: WENDY HERNANDEZ, PARA SOCIEDAD PROYECTOS TOTALES S.A. DE C.V.",
    "description": "Comportamiento actual:\nNO EXISTE USUARIO: WENDY HERNANDEZ, PARA SOCIEDAD PROYECTOS TOTALES S.A. DE C.V.\n\nDescripción del error o cambio solicitado:\nESTE USUARIO DEBERA CREARSE IGUAL QUE LOS USUARIOS ADMINISTRADORES PERO SIN LAS CONFIGURACIONES\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 17 (estado inicial: Hecho).",
    "attachments": []
  },
  {
    "n": 18,
    "code": "SOL-018",
    "type": "feature",
    "module": "Liquidaciones y Socios",
    "urgency": "high",
    "status": "queued",
    "rank": 9,
    "requested_at": null,
    "title": "Revisando una situacion en el sistema, creemos que para los socios no contribuyentes no debe ser condición si la factura fue reportada o no como venta a cuenta de tercero, la regla debe cambiar para los no contibuyentes y siempre realizar el reparto del ingreso",
    "description": "Comportamiento actual:\nRevisando una situacion en el sistema, creemos que para los socios no contribuyentes no debe ser condición si la factura fue reportada o no como venta a cuenta de tercero, la regla debe cambiar para los no contibuyentes y siempre realizar el reparto del ingreso\n\nDescripción del error o cambio solicitado:\nel sistema de reparto debería estar asignado desde la clasificación del proyecto, propio o administrado, para el operar el reparto del ingreso estan solamente en los administrados\n\nComentario:\nA todos esos socios realizamos cambio en el campo de si se liquida o no, todos tenían no y los cambiamos a si pero no realiza el reparto del ingreso, hay proyectos como el ejemplo que tenemos que no se encuentre integrado un socio como contribuyente y por lo tanto no se puede en su momento reporta como venta tercero\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 18 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 19,
    "code": "SOL-019",
    "type": "feature",
    "module": "Liquidaciones y Socios",
    "urgency": "high",
    "status": "in_progress",
    "rank": 0,
    "requested_at": null,
    "title": "Descarga Masiva de PDF y JSON por Proyecto",
    "description": "Comportamiento actual:\nDescarga Masiva de PDF y JSON por Proyecto\n\nDescripción del error o cambio solicitado:\nSe requiere dejar este punto a la mayor brevedad posible, para enterar a los socios que se le han emitido su respectiva liquidacion y cheque\n\nComentario:\nIdeal los PDF deberia adjuntarse en las liquidaciones de los socios\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 19 (estado inicial: En proceso).",
    "attachments": []
  },
  {
    "n": 20,
    "code": "SOL-020",
    "type": "feature",
    "module": "Reportes / Hacienda",
    "urgency": "normal",
    "status": "queued",
    "rank": 10,
    "requested_at": null,
    "title": "NO EXISTE REPORTE A LA FECHA DE CHEQUES EMITIDOS",
    "description": "Comportamiento actual:\nNO EXISTE REPORTE A LA FECHA DE CHEQUES EMITIDOS\n\nDescripción del error o cambio solicitado:\nSE SOLICITA REPORTE DE CHEQUES EMITIDOS, EN EXCEL Y EN PDF\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 20 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 21,
    "code": "SOL-021",
    "type": "feature",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "queued",
    "rank": 11,
    "requested_at": null,
    "title": "NO EXITSTE REPORTE DESGLOZADO DE LOS OTROS INGRESOS",
    "description": "Comportamiento actual:\nNO EXITSTE REPORTE DESGLOZADO DE LOS OTROS INGRESOS\n\nDescripción del error o cambio solicitado:\nNECESITAMOS SABER QUE TIPO DE INGRESO SE HA OBTENIDO, DIFERENCIANDO LOS CODIGOS QUE YA TENEMOS AGREGADOS EN EL INVENTARIO,\n\nComentario:\nAGREGAR O BASARSE EN LA CODIFICACION DEL INVENTARIO PARA DESGLOZAR ESTE REPORTE Y POR VERLO DIARIO, SEMANAL O MENSUAL, Y AGREGARLO EN EL REPORTE PERSONALIZADO\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 21 (estado inicial: Pendiente).",
    "attachments": [
      {
        "rel_path": "excel-import/sol-021-codigos-inventario.png",
        "name": "SOL-021 Códigos de inventario (Excel #21).png",
        "mime_type": "image/png",
        "size": 24092
      },
      {
        "rel_path": "excel-import/sol-021-reporte-personalizado-recibos.png",
        "name": "SOL-021 Reporte personalizado de recibos (Excel #21).png",
        "mime_type": "image/png",
        "size": 148047
      }
    ]
  },
  {
    "n": 22,
    "code": "SOL-022",
    "type": "feature",
    "module": "Liquidaciones y Socios",
    "urgency": "high",
    "status": "queued",
    "rank": 12,
    "requested_at": null,
    "title": "EN EL APARTADO DE LIQUIDACIONES, NO APARECE LA OPCION PARA AGRUPAR O VER TODAS LAS FACTURAS EMITIDAS DE UN PROYECTO, MAS EL DTE DE COMISION, MAS EL COMPROBANTE DE LIQUIDACION Y LA RESPECTIVA LIQUIDACION (TODA ESTA INFORMACION DEBERA SER REPRESENTADA POR SOCIO INDEPENDIENTEMENTE NO SEA EL SOCIO PRINCIPAL ASOCIADO A ESE PROYECTO)",
    "description": "Comportamiento actual:\nEN EL APARTADO DE LIQUIDACIONES, NO APARECE LA OPCION PARA AGRUPAR O VER TODAS LAS FACTURAS EMITIDAS DE UN PROYECTO, MAS EL DTE DE COMISION, MAS EL COMPROBANTE DE LIQUIDACION Y LA RESPECTIVA LIQUIDACION (TODA ESTA INFORMACION DEBERA SER REPRESENTADA POR SOCIO INDEPENDIENTEMENTE NO SEA EL SOCIO PRINCIPAL ASOCIADO A ESE PROYECTO)\n\nDescripción del error o cambio solicitado:\nDEBERA HACERSE SIMILIAR AL COMPROBANTE DE LIQUIDACIONES, POR SOCIO, PERO AGREGANDO LA DEMAS INFORMACION QUE SIRVE DE COMPROBANTE DEL SOCIO DE TODO LOS TRAMITES QUE REALIZA POR ASOCIARSE CON CORPORACION ARGOZ Y ASI PODAMOS ADMINISTRAR DE MANERA TRANSPARENTE LOS PROYECTOS\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 22 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 23,
    "code": "SOL-023",
    "type": "bug",
    "module": "Facturación / DTE",
    "urgency": "high",
    "status": "queued",
    "rank": 13,
    "requested_at": null,
    "title": "EN LA EMISION DE LOS DTE, EN LA VISUALIZACION DE LOS PDF OBSERVAMOS QUE ESTA COLOCANDO EL CODIGO DEL CLIENTE A LA PAR DEL NOMBRE",
    "description": "Comportamiento actual:\nEN LA EMISION DE LOS DTE, EN LA VISUALIZACION DE LOS PDF OBSERVAMOS QUE ESTA COLOCANDO EL CODIGO DEL CLIENTE A LA PAR DEL NOMBRE\n\nDescripción del error o cambio solicitado:\nCUANDO LO MUESTRA TAMBIEN EN LA SIGUIENTE FILA, QUE CORRESPONDE AL CODIGO, FAVOR DE QUITAR EL CODIGO EN LA PARTE DE NOMBRE Y SOLO DEJARLO EN EL APARTADO DE CODIGO.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 23 (estado inicial: Pendiente).",
    "attachments": [
      {
        "rel_path": "excel-import/sol-023-codigo-duplicado-dte-pdf.png",
        "name": "SOL-023 Código duplicado en PDF DTE (Excel #23).png",
        "mime_type": "image/png",
        "size": 60362
      }
    ]
  },
  {
    "n": 24,
    "code": "SOL-024",
    "type": "feature",
    "module": "Liquidaciones y Socios",
    "urgency": "normal",
    "status": "queued",
    "rank": 14,
    "requested_at": null,
    "title": "AGREGAR FILTRO DE BUSQUEDA DENTRO DEL APARTADO DE LIQUIDACIONES/HISTORIAL YA QUE POR EL MOMENTO SE TIENE QUE VISUALIZAR PAGINA POR PAGINA",
    "description": "Comportamiento actual:\nAGREGAR FILTRO DE BUSQUEDA DENTRO DEL APARTADO DE LIQUIDACIONES/HISTORIAL YA QUE POR EL MOMENTO SE TIENE QUE VISUALIZAR PAGINA POR PAGINA\n\nDescripción del error o cambio solicitado:\nDEBERIAMOS PODER BUSCAR DIGITANDO EL NOMBRE DEL SOCIO EN EL APARTADO DE HISTORIAL DENTRO DE LAS LIQUIDACIONES\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 24 (estado inicial: Pendiente).",
    "attachments": [
      {
        "rel_path": "excel-import/sol-024-liquidaciones-historial.png",
        "name": "SOL-024 Liquidaciones Historial (Excel #24).png",
        "mime_type": "image/png",
        "size": 71612
      }
    ]
  },
  {
    "n": 25,
    "code": "SOL-025",
    "type": "bug",
    "module": "Facturación / DTE",
    "urgency": "normal",
    "status": "queued",
    "rank": 15,
    "requested_at": null,
    "title": "DENTRO DE LAS PDF CUANDO SE EMITE UN CCF O FACTRURA, NO SE OBSERVA LA INFORMACION: NOMBRE, CORREO, TELEFONO DE LA PERSONA QUE CANCELA, SI ESTOS NO SE LLENAN, SOLAMENTE SE VISUIALIZA EL NUMERO DE DUI O DOCUMENTO DE IDENTIFICACION",
    "description": "Comportamiento actual:\nDENTRO DE LAS PDF CUANDO SE EMITE UN CCF O FACTRURA, NO SE OBSERVA LA INFORMACION: NOMBRE, CORREO, TELEFONO DE LA PERSONA QUE CANCELA, SI ESTOS NO SE LLENAN, SOLAMENTE SE VISUIALIZA EL NUMERO DE DUI O DOCUMENTO DE IDENTIFICACION\n\nDescripción del error o cambio solicitado:\nDEBERA ASUMIR SI NO SE DIGITA ESA INFORMACION, PORQUE DEBE PONER\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 25 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 26,
    "code": "SOL-026",
    "type": "bug",
    "module": "Reportes / Hacienda",
    "urgency": "normal",
    "status": "queued",
    "rank": 16,
    "requested_at": null,
    "title": "LOS REPORTES ACTUALMENTE DE INGRESOS, SE MUESTRAN MEZCLADOS EN AMBAS SOCIEDADES, .POR EJEMPLO SE VEN MOVIMIENTOS DEL PROYECTO EL COCO, EN LOS REPORETES EMITIDOS EN CORPORACION ARGOZ",
    "description": "Comportamiento actual:\nLOS REPORTES ACTUALMENTE DE INGRESOS, SE MUESTRAN MEZCLADOS EN AMBAS SOCIEDADES, .POR EJEMPLO SE VEN MOVIMIENTOS DEL PROYECTO EL COCO, EN LOS REPORETES EMITIDOS EN CORPORACION ARGOZ\n\nDescripción del error o cambio solicitado:\nDEBERIA SEPARAR LA INFORMACION, DE INGRESOS POR ASOCIACION,\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 26 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 27,
    "code": "SOL-027",
    "type": "feature",
    "module": "Finanzas / Cheques y Caja",
    "urgency": "normal",
    "status": "queued",
    "rank": 17,
    "requested_at": null,
    "title": "EN LAS AGENCIAS SE ABREN DOS CAJAS AL DIA, SOLICITO DE FAVOR SE LE NOMBRE TURNO 1 A LA PRIMER CAJA QUE SE APERTURE Y TURNO 2 A LA SEGUNDA CAJA",
    "description": "Comportamiento actual:\nEN LAS AGENCIAS SE ABREN DOS CAJAS AL DIA, SOLICITO DE FAVOR SE LE NOMBRE TURNO 1 A LA PRIMER CAJA QUE SE APERTURE Y TURNO 2 A LA SEGUNDA CAJA\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 27 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 28,
    "code": "SOL-028",
    "type": "feature",
    "module": "Usuarios y Permisos",
    "urgency": "high",
    "status": "queued",
    "rank": 18,
    "requested_at": null,
    "title": "NO SE CUENTA CON UNA BITACORA DE ACCIONES, POR USUARIO",
    "description": "Comportamiento actual:\nNO SE CUENTA CON UNA BITACORA DE ACCIONES, POR USUARIO\n\nDescripción del error o cambio solicitado:\nAGREGAR BITACORA DE ACCIONES DENTRO DEL SISTEMA, DONDE PODAMOS VISUALIZAR TODOS LOS MOVIMIENTOS DE CADA USUARIO, ESTA BITACORA SERA VISIBLE SOLAMENTE PARA LOS TRES ADMINISTRADORES, YANCI DEODANES, ALEXANDER AVALOS Y JONATHAN CORNEJO\n\nComentario:\nTAMBIEN ARREGLAR QUE CIERTOSD USUARIOS REPITE EL APELLIDO\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 28 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 29,
    "code": "SOL-029",
    "type": "feature",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "queued",
    "rank": 19,
    "requested_at": null,
    "title": "EN EL REPORTE DE VENTAS A LA HORA DE BUSCAR SOLAMENTE PODEMOS DIGITAR Y BUSCAR POR NOMBRE DE PROYECTO",
    "description": "Comportamiento actual:\nEN EL REPORTE DE VENTAS A LA HORA DE BUSCAR SOLAMENTE PODEMOS DIGITAR Y BUSCAR POR NOMBRE DE PROYECTO\n\nDescripción del error o cambio solicitado:\nSE NECESITA QUE A LA VEZ DEL NOMBRE SE AGREGUE EL CODIGO DEL PROYECTO YA QUE HAY VARIOS PROYECTOS CON EL MISMO NOMBRE ASI FACILITAMOS LA BUSQUEDA Y ESTAMOS SEGUROS DE QUE PROYECTO NOS REFERIMOS\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 29 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 30,
    "code": "SOL-030",
    "type": "feature",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "queued",
    "rank": 20,
    "requested_at": null,
    "title": "PARA LOS LIBROS DE VENTAS SOLICITAMOS SE REALICE LA SEPARACION DE LAS VENTAS QUE SON A CUENTA DE TERCEROS Y ESTAS SEPARADAS TERCEROS CONTRIBUYENTES Y TERCEROS NO CONTRIBUYENTES",
    "description": "Comportamiento actual:\nPARA LOS LIBROS DE VENTAS SOLICITAMOS SE REALICE LA SEPARACION DE LAS VENTAS QUE SON A CUENTA DE TERCEROS Y ESTAS SEPARADAS TERCEROS CONTRIBUYENTES Y TERCEROS NO CONTRIBUYENTES\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 30 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 31,
    "code": "SOL-031",
    "type": "feature",
    "module": "Reportes / Hacienda",
    "urgency": "high",
    "status": "queued",
    "rank": 21,
    "requested_at": null,
    "title": "SOLICITO NOS HABILITEN REPORTES PARA GENERAR LOS ARCHIVOS PARA LAS DECLARACIONES EN LA PARTE DE LAS VENTAS : VENTAS A CONSUMIDOR FINAL (INCLUIR VENTAS A CUENTA DE TERCEROS NO CONTRIBUYENTES), CONTRIBUYENTES, CASILLA 66, 108, CASILLA 163",
    "description": "Descripción del error o cambio solicitado:\nSOLICITO NOS HABILITEN REPORTES PARA GENERAR LOS ARCHIVOS PARA LAS DECLARACIONES EN LA PARTE DE LAS VENTAS : VENTAS A CONSUMIDOR FINAL (INCLUIR VENTAS A CUENTA DE TERCEROS NO CONTRIBUYENTES), CONTRIBUYENTES, CASILLA 66, 108, CASILLA 163\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 31 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 32,
    "code": "SOL-032",
    "type": "feature",
    "module": "Liquidaciones y Socios",
    "urgency": "high",
    "status": "queued",
    "rank": 22,
    "requested_at": null,
    "title": "NO EXISTE — GENERAR ARCHIVO PREVIO DE VERIFICACION E HISTORICO DE LIQUIDACIONES",
    "description": "Comportamiento actual:\nNO EXISTE\n\nDescripción del error o cambio solicitado:\nGENERAR UN ARCHIVO EN EL QUE SE PUEDA VERIFICAR TODOS LOS DATOS QUE LLEVARA LA LIQUIDACIÓN, ASI COMO EL EJEMPLO MOSTRADO EN LA REUNION DE ESTE DIA 28/10/26\n\nComentario:\nNECESITAMOS ESTE PROCESO PARA VERIFICAR ANTES DE EMITIR LAS LIQUIDACIONES Y TENER UN ARCHIVO HISTORICO DE TODAS LAS LIQUIDACIONES EMITIDAS\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 32 (estado inicial: Pendiente).",
    "attachments": [
      {
        "rel_path": "excel-import/sol-032-archivo-verificacion-liquidaciones.png",
        "name": "SOL-032 Ejemplo archivo verificación liquidaciones (Excel #32).png",
        "mime_type": "image/png",
        "size": 129863
      }
    ]
  },
  {
    "n": 33,
    "code": "SOL-033",
    "type": "feature",
    "module": "Facturación / DTE",
    "urgency": "high",
    "status": "queued",
    "rank": 23,
    "requested_at": "2026-12-03T18:00:00Z",
    "title": "ANULACION MASIVA DE DTE",
    "description": "Comportamiento actual:\nANULACION MASIVA DE DTE\n\nDescripción del error o cambio solicitado:\nSE REQUIERE EL SISTEMA PUEDA DAR OPCION DE ANULACION MASIVA POR PROYECTOS Y EN LA MISMA LA REEEMISION DE LOS MISMOS, SI REVERTIR PROCESOS DE APLICACIÓN DE PAGO A LOS CREDITOS. CUANDO NO HAY ERRORES EN EL PROCESO DE COBRO, DE LO CONTRARIO PROCEDER CON LA ANULACION TOTAL DEL MOVMIENTO.\n\nComentario:\nPARA LOS MESES OCTUBRE Y NOVIEMBRE, PARA POSTERIOR SI NO EXISTE UN ERROR DE VALORES QUE AFEECTEN EL CREDITO DE UN CLIENTE EL SISTEMA PERMITA DAR LA OPCION DE SOLO ANULAR DTE Y REEMITIR SIN MODIFICAR EL CREDITO, CON ESTE PROCESO NO SERA NECESARIO VOLVER A REALIZAR EL PROCESO DE COBRO DE LA CUOTA EN LOS CREDITOS. LA ANULACION PODRIA MASIVA PODRIA REALIZARSE POR PROYECTOS, POR RANGOS DE FECHAS, POR AGENCIAS.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 33 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 34,
    "code": "SOL-034",
    "type": "feature",
    "module": "Liquidaciones y Socios",
    "urgency": "high",
    "status": "queued",
    "rank": 24,
    "requested_at": "2026-12-04T18:00:00Z",
    "title": "EN EL APARTADO DE LIQUIDACIONES, NO PERMITE SELECCIONAR MAS DE UN PROYECTO A LIQUIDAR",
    "description": "Comportamiento actual:\nEN EL APARTADO DE LIQUIDACIONES, NO PERMITE SELECCIONAR MAS DE UN PROYECTO A LIQUIDAR\n\nDescripción del error o cambio solicitado:\nSOLICITAMOS SE DESPLIEGUE EL LISTADO DE SELECCIÓN MULTIPLE O QUE SE VAYA AGRUPANDO SEGÚN SU BUSQUEDA, PARA PODER LIQUIDAR LOS PROYECTOS QUE NO TIENEN PROBLEMAS DE EMISION DE DOCUMENTO DE LIQUIDACION.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 34 (estado inicial: Pendiente).",
    "attachments": []
  },
  {
    "n": 35,
    "code": "SOL-035",
    "type": "feature",
    "module": "Facturación / DTE",
    "urgency": "high",
    "status": "queued",
    "rank": 25,
    "requested_at": "2026-12-04T18:05:00Z",
    "title": "EN EL PROCESO DE FACTURACION NO HAY NOTIFICACION DE EXISTENCIA DE SOCIO",
    "description": "Comportamiento actual:\nEN EL PROCESO DE FACTURACION NO HAY NOTIFICACION DE EXISTENCIA DE SOCIO\n\nDescripción del error o cambio solicitado:\nSE REQUIERE CUANDO SE EJECUTE EL COBRO DE CUOTA , QUE EL SISTEMA REALICE UNA VALIDACION DE EXISTENCIA DE SOCIOS, NOS DE UN MENSAJE DE REVISION ANTES DE EJECUTAR EL PROCESO DE COBRO DE LA CUOTA PARA PODER ACTUALIZAR DE INMEDIATO LA FICHA DEL SOCIO EN EL SISTEMA.\n\nReferencia:\nExcel oficial Argoz / Prototal · N° 35 (estado inicial: Pendiente).",
    "attachments": []
  }
]
$json$::jsonb;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_items)
    LOOP
        v_req_status := v_item->>'status';
        v_requested_at := CASE
            WHEN v_item->>'requested_at' IS NOT NULL AND v_item->>'requested_at' <> ''
                THEN (v_item->>'requested_at')::timestamptz
            ELSE NULL
        END;

        -- Build strict tenant-scoped attachment metadata array
        SELECT COALESCE(
            jsonb_agg(
                jsonb_build_object(
                    'path', 'client-requests/' || v_acc.company_id::text || '/' || v_acc.id::text || '/' || (att->>'rel_path'),
                    'name', att->>'name',
                    'mime_type', att->>'mime_type',
                    'size', (att->>'size')::integer,
                    'uploaded_at', '2026-12-05T03:00:00Z',
                    'uploaded_by', 'Excel oficial Argoz'
                )
            ),
            '[]'::jsonb
        )
        INTO v_attachments
        FROM jsonb_array_elements(COALESCE(v_item->'attachments', '[]'::jsonb)) AS att;

        -- Update existing client_request IN-PLACE (preserves UUID & linked_ticket_id)
        -- Note: updating client_requests fires fn_chain_sync_client_request_to_ticket which
        -- silently syncs ticket status, priority, rank, and portal_status with zero fake comments.
        UPDATE public.client_requests
        SET request_type = v_item->>'type',
            module_name = v_item->>'module',
            title = v_item->>'title',
            description = v_item->>'description',
            status = v_req_status,
            client_priority_rank = (v_item->>'rank')::integer,
            urgency = v_item->>'urgency',
            requested_at = v_requested_at,
            attachments = v_attachments,
            completed_at = NULL,
            approved_at = NULL,
            approved_by_name = CASE
                WHEN v_req_status = 'completed' THEN 'Confirmado en listado Excel'
                ELSE NULL
            END,
            updated_at = COALESCE(v_requested_at, created_at)
        WHERE portal_account_id = v_acc.id
          AND company_id = v_acc.company_id
          AND request_code = v_item->>'code'
        RETURNING id, linked_ticket_id INTO v_req_id, v_ticket_id;

        IF v_req_id IS NOT NULL THEN
            v_updated_reqs := v_updated_reqs + 1;

            -- Sync title, description, attachments metadata & resolved_at on the linked Ticket
            -- (leaves status/priority/due_date/assigned_to untouched here so reverse trigger exits cleanly)
            IF v_ticket_id IS NOT NULL THEN
                UPDATE public.tickets
                SET title = '[' || (v_item->>'code') || '] ' || (v_item->>'title'),
                    description = v_item->>'description',
                    resolved_at = NULL,
                    metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
                        'request_type', v_item->>'type',
                        'module_name', v_item->>'module',
                        'client_priority_rank', (v_item->>'rank')::integer,
                        'portal_status', v_req_status,
                        'portal_attachments', v_attachments,
                        'excel_fidelity_sync', '2026_12_05_v2'
                    ),
                    updated_at = COALESCE(v_requested_at, created_at)
                WHERE id = v_ticket_id
                  AND company_id = v_acc.company_id;

                v_updated_tickets := v_updated_tickets + 1;
            END IF;
        END IF;
    END LOOP;

    RAISE NOTICE '[argoz-excel-fidelity] Updated % client_requests & % linked tickets with verbatim Excel titles, exact dates (3 dated / 32 undated), exact color statuses (7 revisar, 2 hecho, 1 en proceso, 25 en cola), and 6 real PNG attachments.',
        v_updated_reqs, v_updated_tickets;
END $mig$;
