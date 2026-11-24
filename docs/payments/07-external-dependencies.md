# IMP-PAY-001 — Dependencias externas

## Fuentes y vigencia

Consulta pública: 2026-11-23. No se encontró manual AZUL en las carpetas de código/documentación inspeccionadas. El [catálogo oficial de documentos](https://dev.azul.com.do/Pages/developer/pages/documents/index.aspx) enlaza Página de Pagos a [Documento E-Commerce AZUL Página Pagos, nombre fechado 2023-08](https://dev.azul.com.do/Pages/developer/documentos/plugins/Documento-E-Commerce-AZUL-Pagina-Pagos-%28Espanol%29-2023-08.pdf). El texto indexado del PDF fue accesible; su apertura completa agotó el tiempo de descarga. La fecha del nombre no demuestra la versión contractual vigente ni que se revisó todo el PDF.

La [biblioteca técnica oficial](https://dev.azul.com.do/Pages/developer/pages/lib/index.aspx) describe HPP, datos comerciales, retorno, AuthHash y opciones de presentación. Es evidencia preliminar suficiente para la propuesta, no para fijar contratos finales.

El extracto oficial de autenticación describe HMAC SHA-512, concatenación ordenada de valores comerciales y uso de Auth Key que no se envía en el POST. Para respuesta enumera referencia, monto, autorización, fecha y códigos, entre otros. Menciona diferencias UTF-8/Unicode entre generación y respuesta. **No se fija aquí una interpretación de encoding, representación de digest o normalización**: obtener ejemplos de bytes y vectores oficiales antes de codificar. No copiar un ejemplo de otro procesador ni confundir hash con clave.

No se incorporan endpoints de cobro, credenciales, tarjetas ni códigos de aprobación a estos documentos. Tampoco se asume webhook independiente o consulta REST disponible para un afiliado HPP. Confirmar por escrito contrato y capacidades contratadas.

## Solicitudes a AZUL y al negocio

| Información requerida | Preguntas/evidencia solicitada | Bloquea |
|---|---|---|
| Afiliación comercial | Entidad contratante, RNC, rubro, Merchant Type, canales habilitados, requisitos de web y políticas de devolución | Sandbox según proceso y PROD |
| Bancos y liquidación | Cuenta/banco admitido, moneda, plazos/cortes, comisiones, retenciones, impuestos sobre comisiones y contracargos | Operación financiera PROD |
| Manual vigente | Número de versión, fecha, changelog, HPP vs API y contactos oficiales de soporte | Contrato final |
| Sandbox | Merchant ID/Name/Type, Auth Key por canal seguro, dominios aprobados, habilitación, límites y vigencia | Pruebas reales Sandbox |
| Producción | Credenciales independientes, procedimiento de entrega/rotación/revocación y merchant separado | PROD |
| URLs principal/contingencia | Endpoints por ambiente, TLS, allowlist de dominios, reglas de conmutación y prevención de duplicados | Transporte y contingencia |
| Campos de solicitud | Obligatoriedad, longitudes, charset, nombres/capitalización, blancos/vacíos, custom fields y campos nuevos no firmados | Serialización |
| Order Number | Formato/longitud, unicidad por comercio/ambiente, reuse/retry y búsqueda posterior | Identidad de intento |
| Amount/ITBIS/Currency | Unidades, decimales, códigos de moneda, impuesto incluido/excluido, descuentos/envío, importe cero y pagos parciales | Exactitud monetaria |
| Auth Hash | Orden exacto, bytes de Auth Key, encoding por dirección, salida hex/base64/case, normalización, ejemplos y vectores Unicode | Firma y verificación |
| Respuesta | Método/content-type, campos obligatorios, firma de cada resultado, significado de autorización/RRN, zona horaria y códigos documentados | Acreditación segura |
| Entrega y callbacks | Retorno solo navegador o notificación adicional; reintentos, timeout, duplicados, orden y autenticación; comportamiento al cerrar navegador | Recuperación |
| Consulta/reconciliación | API o portal/archivo, permisos HPP, identificación por merchant+referencia, resultados finales vs pendientes, SLA/rate limits | Unknown en producción |
| Cancelaciones | Diferencia abandonar HPP, anular autorización y reversar cobro; ventanas y confirmación | Semántica de cancel |
| Refunds | Total/parcial, API o portal, permisos, idempotencia, estado pendiente/confirmado, vínculo a cargo, SLA y comisiones | Devoluciones |
| Tarjetas y pruebas | Tarjetas oficiales y escenarios de aprobación/declinación, 3DS, expiración, duplicado, timeout y cancelación | QA Sandbox |
| Certificación | Checklist, evidencias, responsables, plazos, aceptación y recertificación por cambios | Gate PROD |
| Seguridad/PCI | Evidencia del proveedor, obligaciones del comercio, TLS, escaneo, políticas de datos y alcance SAQ aplicable | Salida PROD |
| Soporte/incidentes | Contacto técnico/operativo, horario, escalamiento de desconocidos y conciliación, avisos de cambios | Runbook |

No es necesario recibir secretos para iniciar tickets de mock/configuración/recuperación. Nunca entregarlos en Markdown, issues, capturas o chat. Gestionarlos con el mecanismo de secretos autorizado por el equipo.

## Decisiones internas pendientes

Responsables negocio/fiscal deben aprobar moneda inicial, política ITBIS/redondeo/envío, alcance de pagos parciales, reserva/caducidad, responsabilidad sobre devoluciones manuales y evento comercial fiscal. DevOps confirma dominios DEV/QA/PROD, aislamiento Atlas/Vercel y scheduler real. QA define repositorio E2E, dataset y evidencias redactadas. Seguridad define retención de eventos/PII, gestión de claves y validación PCI con adquirente.

Si no existe consulta automatizada para HPP, se necesita procedimiento manual fiable y métricas de pendientes antes del lanzamiento; un retorno perdido no se resuelve suponiendo que el pago falló. No reenviar a contingencia una operación incierta sin resolverla.
