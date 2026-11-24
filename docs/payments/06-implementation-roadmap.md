# IMP-PAY-001 — Roadmap incremental

Propuesta para aprobación; no se inició implementación. Estimación en días-persona de ingeniería/QA, no plazo calendario ni cotización. Supone acceso al equipo y al repositorio, infraestructura QA aislada y alcance inicial web ordinario. No incluye espera comercial, certificación externa, nuevas exigencias de AZUL ni expansión a móvil/preventas/suscripciones.

## Sin credenciales AZUL

### IMP-PAY-002 — Recuperación durable de pagos y reservas

- **Descripción:** cerrar SEC-01/02/04 antes de reutilizar settlement para AZUL.
- **Alcance:** mapa de ventanas de fallo, movimientos/efectos idempotentes, outbox/estado de recuperación y fencing; índices de identidad de transacción con auditoría previa de duplicados.
- **Dependencias:** aprobación de esta auditoría; QA MongoDB aislada. No requiere AZUL.
- **Prioridad:** P0. **Riesgos:** cambios en servicios compartidos e índices; compatibilidad con órdenes antiguas.
- **Aceptación:** interrupción tras paid, promoción y release no pierde efectos; replay/concurrencia no duplica stock/charge; COD/proveedores actuales conservan comportamiento; plan de recuperación de datos antes de cualquier migración futura.
- **Esfuerzo:** 6–10 días-persona.
- **Archivos:** `lib/payments/finalize-order.ts`, `finalize-attempt.ts`, `payment-transactions.ts`, `lib/checkout/attempt-stock-hold.ts`, `checkout-attempt-store.ts`, modelos relacionados, tests.

### IMP-PAY-003 — Configuración segura y capacidades AZUL

- **Descripción:** integrar tarjeta admin y disponibilidad cerrada por defecto.
- **Alcance:** campos no secretos, resolver server-only, certificación/ambiente, DTO público, labels y validación; Auth Key solo presencia de entorno.
- **Dependencias:** decisiones de alcance de IMP-PAY-001; formato final de campos sujeto a contrato.
- **Prioridad:** P0. **Riesgos:** exponer credenciales por sanitización incompleta; gate solo frontend.
- **Aceptación:** admin autorizado; no secreto/hint; método no disponible sin todas las condiciones; cambiar flag no rompe resolución de pagos existentes; locales consistentes.
- **Esfuerzo:** 3–5 días-persona.
- **Archivos:** Settings, credential registry/resolver/sanitizer, section-registry, API admin/public, checkout-gateways, payment-settings-tab, tipos/locales.

### IMP-PAY-004 — Checkout HPP mock y contrato interno

- **Descripción:** validar el flujo completo sin dinero real.
- **Alcance:** resultado post-form, intento/snapshot, referencia única, UI de retorno y mock aprobado/rechazado/cancelado/unknown; sin declarar firma mock compatible con AZUL.
- **Dependencias:** IMP-PAY-002/003 para finalización estable.
- **Prioridad:** P0. **Riesgos:** copiar semántica de otro gateway; doble submit; ruptura de otros canales.
- **Aceptación:** importes servidor, identidad durable, una promoción, POST cross-origin probado, mock imposible en PROD, AZUL ausente en capacidades no soportadas.
- **Esfuerzo:** 4–6 días-persona.
- **Archivos:** nuevos gateway-start/azul y azul-mock/contract; checkout route/UI/schema, modelos de referencia, success-content y tests.

### IMP-PAY-005 — Reconciliación y pruebas de fallos con mock

- **Descripción:** recuperar resultados inciertos y efectos incompletos.
- **Alcance:** scheduler protegido, backoff, aging/alertas, dedupe y transiciones monotónicas; tarea manual cuando no hay consulta remota.
- **Dependencias:** IMP-PAY-002/004; contrato de consulta real todavía pendiente.
- **Prioridad:** P0. **Riesgos:** expirar cobro real o reintentar pago ambiguo; lease sin fencing.
- **Aceptación:** casos unknown, fuera de orden, caída y segundo cobro de QA resueltos; ningún timeout confirma impago; no emisión fiscal por callback.
- **Esfuerzo:** 4–6 días-persona.
- **Archivos:** nuevos azul-reconcile/cron, checkout-expiry, transacciones/listados, pruebas Integration/API/Security.

## Con documentación y acceso Sandbox

### IMP-PAY-006 — Protocolo oficial y certificación técnica Sandbox

- **Descripción:** sustituir transporte mock con contrato aprobado de HPP.
- **Alcance:** endpoints confirmados, serialización/firma, comparación segura, parser retorno, binding monto/moneda/referencia, consulta autorizada y manejo de contingencia.
- **Dependencias:** IMP-PAY-003/004/005; documentación vigente, vectores, claves, merchant, dominio y tarjetas Sandbox.
- **Prioridad:** P0. **Riesgos:** ambigüedad UTF/Unicode, unidades de importes, retorno sin entrega durable, API de consulta no incluida comercialmente.
- **Aceptación:** vectores oficiales exactos; captura válida/firma inválida; retorno y reconciliación autenticados; evidencia de cierre de navegador/timeout; ningún secreto en artefactos.
- **Esfuerzo:** 4–7 días-persona.
- **Archivos:** nuevos azul.ts, azul-signature.ts, azul-contract.ts, callback/status routes, azul-orders/reconcile, pruebas y documentación contractual.

### IMP-PAY-007 — Refunds y regresión integral

- **Descripción:** validar devoluciones y coexistencia con proveedores actuales.
- **Alcance:** refund real si está autorizado o tarea manual trazable; prueba de stock/ledger/fiscal, QA web y contrato móvil sin AZUL.
- **Dependencias:** IMP-PAY-006, contrato de refunds y acceso Sandbox; responsables operativos.
- **Prioridad:** P1. **Riesgos:** contabilizar como devuelto sin confirmación, nota de crédito indebida, regresiones del pipeline compartido.
- **Aceptación:** matriz P0/P1 aprobada, una restitución cuando procede, ninguna emisión/NC automática, COD y ocho proveedores con regresión mock documentada.
- **Esfuerzo:** 4–6 días-persona.
- **Archivos:** refund services, ledger, QA tests, listados transacciones y documentación; módulo fiscal solo pruebas de no regresión.

## Con certificación comercial y autorización de salida

### IMP-PAY-008 — Preparación operativa y rollout PROD

- **Descripción:** habilitación controlada después de certificación.
- **Alcance:** secretos independientes, dominios HTTPS, evidencia de certificación, verificación read-only de índices, alertas, runbooks, reconciliación bancaria, plan de rollback.
- **Dependencias:** IMP-PAY-007; afiliación, credenciales comerciales, certificación, decisión PCI con adquirente y aprobación de despliegue.
- **Prioridad:** P1. **Riesgos:** mezcla ambientes, falta de soporte o de conciliación, rollback que abandone pagos pendientes.
- **Aceptación:** nadie puede activar sin gates; monitoreo y responsables asignados; rollback probado conserva operaciones en vuelo. Cualquier transacción real requiere autorización separada y plan de certificación.
- **Esfuerzo:** 2–4 días-persona.
- **Archivos:** configuración del despliegue y runbooks, readiness y monitoreo; cambios externos solo en tarea autorizada futura.

## Estimación y siguiente paso

Total base: **27–44 días-persona** (17–27 sin credenciales, 8–13 Sandbox, 2–4 rollout). Reserva de incertidumbre recomendada: 20–30%, especialmente por recuperación compartida y contrato de consulta. No equivale a un compromiso de entrega: confirmar tras IMP-PAY-002 y recepción contractual.

**Siguiente ticket recomendado: IMP-PAY-002.** En paralelo organizativo puede solicitarse documentación/afiliación, pero esta auditoría no envía mensajes ni solicita credenciales por chat. Inmediatamente, tras aprobación funcional, pueden desarrollarse recuperación, UI/gates seguros, mock HPP, pruebas y reconciliación simulada. La firma oficial y cobros Sandbox esperan contrato/vectores/acceso; PROD espera certificación. Detener aquí hasta aprobación.
