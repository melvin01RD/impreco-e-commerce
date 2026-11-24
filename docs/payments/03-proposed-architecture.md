# IMP-PAY-001 — Arquitectura propuesta, no implementada

## Decisión y alcance inicial

Incorporar AZUL al checkout web existente, usando `prepareCheckout`, `CheckoutAttempt`, snapshot y pipeline de finalización. No crear un checkout, carrito o ledger paralelo. Preferir intento pendiente antes de HPP y pedido solo tras confirmación; el flujo esperado de «pedido o referencia pendiente» queda satisfecho por un intento durable. Si AZUL exige un número con formato incompatible con `_id`, generar referencia mercantil propia con índice único, sin inventar un pedido confirmado. Validar restricciones de OrderNumber primero.

Primera entrega: compra web ordinaria en moneda contractual aprobada, sin guardado de tarjeta, cobros recurrentes, suscripciones, boosts ni captura de PAN/CVV. Preventas, crédito parcial, pagos por enlace, POS y móvil se mantienen fuera de la habilitación inicial de AZUL hasta aprobar su semántica; deben seguir funcionando con proveedores actuales. Documentar esta capacidad en servidor y UI para no rechazar tarde una selección ofrecida.

## Reutilización y cambios futuros

| Componente | Reutilizar | Modificación prevista |
|---|---|---|
| Config UI | ProviderCard, SettingRow, Segmented, EnvSourceHint | `payment-settings-tab.tsx`, `types.ts`, locales, badges y logo |
| Config servidor | Settings, sección payment, validación y sanitización | `models/settings.model.ts`, `lib/settings/section-registry.ts`, `credentials.ts`, `credential-fields.ts`, `sanitize-settings.ts`, API admin |
| Disponibilidad | readiness, moneda, custodia y flags | `checkout-gateways.ts`, `gateway-currencies.ts`, `payment-custody.ts`, `attempt-gateways.ts`, API settings públicos |
| Entrada web | Formulario, CheckoutSchema y draft | `components/checkout/checkout-content.tsx`, `lib/validations/index.ts`, `app/api/payments/checkout/route.ts` |
| Referencias | Intento y pedido | `models/checkout-attempt.model.ts`, `models/order.model.ts`; refs y ambiente/comercio inmutables |
| Liquidación | `FinalizeCapturedOrderParams`, promoción, charge, audit | Finalizadores y `payment-transactions.ts`; recuperación durable de efectos antes de activar AZUL |
| Resultado cliente | success-content y vistas de pedidos | Mostrar pending/reconciliación y resultado servidor; nunca confiar en query approved |
| Operación | Expiry, cron, listados transacciones | Consultas AZUL y alertas; `payment-transaction-list.ts`, metadata de método, dashboard |
| Reembolsos | Refund existente y ledger | Rama AZUL solo cuando contrato o procedimiento manual verificable exista |

Archivos nuevos propuestos (nombres de diseño, no presentes hoy):

- `lib/payments/azul.ts`: configuración y cliente de consulta cuando exista contrato autorizado.
- `lib/payments/azul-signature.ts`: serialización/firma/verificación, marcado server-only.
- `lib/payments/azul-contract.ts`: esquemas de entrada/salida y normalización; no secretos ni endpoints arbitrarios enviados por usuario.
- `lib/checkout/gateway-start/azul.ts`: crear/reutilizar intento y preparar formulario firmado desde snapshot.
- `lib/payments/azul-orders.ts`: convertir evidencia verificada a `CapturedPaymentVerification` y llamar finalización común.
- `lib/payments/azul-reconcile.ts`: consultar pendientes y recuperar resultados sin duplicar cobros.
- `lib/payments/azul-mock.ts`: comportamiento determinista en DEV/QA, imposible de habilitar en producción.
- `app/api/payments/azul/callback/route.ts`: retorno POST verificado; variantes de URLs según contrato, sin asumir webhook.
- `app/api/payments/azul/status/route.ts`: consulta local con ámbito de comprador o token opaco para invitado.
- `app/api/cron/azul-reconcile/route.ts`: tarea protegida según patrón de cron existente.
- Tests de firma, contratos, concurrencia, recuperación y E2E en ubicación acordada.

## Contratos internos propuestos

No constituyen el contrato externo AZUL. Evitar refactor general de todos los proveedores en el primer ticket.

```ts
type HostedPaymentStart = {
  kind: "post-form";
  attemptId: string;
  action: string; // elegido exclusivamente de configuración servidor permitida
  fields: Record<string, string>; // allowlist: nunca Auth Key, PAN o CVV
};
type VerifiedPaymentOutcome =
  | { state: "paid"; externalId: string; amountMinor: bigint; currency: string }
  | { state: "declined"; reason: string }
  | { state: "cancelled" }
  | { state: "unknown"; retryAfter?: Date };
```

La evidencia interna debe incluir ambiente, comercio, referencia del intento, fecha, identidad del recibo y versión de contrato/claves. `bigint` es interno; serializar cantidades de API como strings/enteros seguros según contrato. No introducir Number flotante en la firma. Los campos externos, códigos y codificación siguen pendientes de confirmación.

## Admin y secretos

| Campo | Gestión propuesta |
|---|---|
| Enabled | Booleano de intención; no garantiza disponibilidad |
| Environment | Sandbox/Production, permitido por despliegue; no conmutar una operación en curso |
| Merchant ID/Name/Type | Config servidor validada con contrato; ID por ambiente |
| Currency Code | Mapeo explícito desde moneda de snapshot; allowlist contractual |
| Auth Key | Secreto de entorno servidor independiente por ambiente; UI solo presencia/origen, sin hint parcial ni campo de lectura |
| Estado configuración | Derivado: falta campo, moneda incompatible, secreto ausente, listo técnico |
| Estado certificación | Evidencia operativa auditable por ambiente/comercio; no un check autoatribuido por guardar formulario |

Disponibilidad efectiva = flag de despliegue ∧ enabled ∧ ambiente permitido ∧ campos válidos ∧ secreto disponible ∧ moneda admitida ∧ capacidad del carrito ∧ certificación en PROD. Repetir en inicio servidor, no solo settings públicos. Desactivar nuevos cobros no debe impedir verificar/reconciliar operaciones previas. Rotación debe conservar versión de clave para operaciones pendientes bajo política segura.

El resolver actual prioriza DB sobre env y no cifra los strings: no copiar esa regla para Auth Key sin decisión explícita. Preferir secreto solo de entorno/gestor del despliegue, sin prefijo público. Si se requiere edición posterior por admin, diseñar cifrado autenticado con claves fuera de DB, rotación, auditoría sin valores y campos write-only; queda fuera de la primera propuesta de interfaz. La exigencia de no exponer Auth Key al navegador también excluye mostrar fragmentos.

## Secuencia e idempotencia

```mermaid
sequenceDiagram
  participant C as Comprador
  participant B as Backend IMPRECO
  participant D as MongoDB
  participant A as AZUL HPP
  C->>B: Checkout con método AZUL
  B->>B: Validar carrito, gate, monto e impuesto
  B->>D: Persistir intento, snapshot, referencia y reserva
  B->>C: POST form firmado, sin secreto
  C->>A: Formulario HTTPS
  Note over C,A: Tarjeta capturada exclusivamente por AZUL
  A-->>B: Retorno según contrato aprobado
  B->>B: Verificar autenticidad y correspondencia
  B->>D: Recibo durable, claim y resultado monotónico
  B->>D: Crear pedido único y efectos recuperables
  B-->>C: 303 a resultado local opaco
  Note over B,A: Consulta/reconciliación independiente del navegador
```

1. Idempotencia de inicio: identidad del carrito+fingerprint+proveedor+ambiente y referencia durable. Repetir submit devuelve el mismo intento seguro; resultado desconocido bloquea generar otro cobro sin reconciliación.
2. Autenticidad antes de mutación: validar esquema/tamaño, firma con comparación de longitud y `timingSafeEqual`, referencia local, comercio/ambiente por vínculo local, moneda y monto del snapshot. Si un campo no está autenticado por contrato, no confiar en él; verificar por consulta cuando sea posible.
3. Idempotencia financiera: clave única de operación/evento autenticado, scoped por proveedor/ambiente/comercio y tipo. No deduplicar solo por orderId: un segundo cobro real requiere registrar anomalía y devolución, no esconderlo como replay.
4. Reutilizar unicidad pedido-intento y claims con lease. Añadir fencing/versionado para que un trabajador cuyo lease venció no escriba después del nuevo ganador. Declarar y comprobar índices en QA antes de habilitar.
5. Ledger durable de efectos: cobro confirmado, charge/ledger, transferencia o toma de stock, auditoría y notificaciones con claves independientes. Transacción MongoDB para estado local y outbox cuando corresponda; efectos externos con reintento idempotente. Un paid existente no debe ocultar trabajo pendiente.
6. Estado monotónico: paid no retrocede a failed por retorno tardío; refund exige evidencia específica. Cancel navegador no convierte automáticamente una transacción en cancelada. Conservar trazabilidad de eventos fuera de orden.
7. Reconciliación: barrido por checkedAt con backoff, límites, timeout y alerta de antigüedad. Nunca expirar por timeout ni reenviar cobro a contingencia mientras su resultado sea incierto. Sin API de consulta autorizada, cola manual con referencia y evidencia bancaria; esto es dependencia de salida a producción.

## Inventario y fiscal

Antes del rollout resolver recuperación de reservas: un movimiento durable por hold/acción impide doble decremento o restitución, y permite reanudar tras caída. Callback no toca stock directamente: delega al pipeline común. Si reserva venció, revalida; si no hay mercancía, cancela lo procedente y registra devolución pendiente real. No declarar dinero reembolsado solo porque se creó un registro.

AZUL no llama al módulo fiscal. La acción administrativa existente prepara expediente y mantiene índices de unicidad. Si en otro proyecto se automatiza, usar evento comercial propio con clave ambiente+emisor+operación y outbox fiscal existente, nunca un ID de callback como nueva venta. El refund bancario y la nota de crédito son procesos distintos. No modificar fiscal para integrar HPP.

## Ambientes y operación

DEV: mock local sin salida bancaria, datos sintéticos y casos aprobados/rechazados/cancelados/desconocidos. QA: dominio HTTPS y secretos Sandbox independientes; Playwright prueba principalmente mock; tarjetas Sandbox solo en ventana autorizada. PROD: secretos comerciales, certificación documentada, flags cerrados por defecto, monitoreo y responsables de reconciliación.

Validar separación de DB, dominios, callbacks, key version y merchant por ambiente; el repositorio no prueba cómo están configurados Vercel/Atlas hoy. Métricas: aprobados, rechazados, firma inválida, mismatch, duplicados, unknown antiguos, efectos incompletos, reservas huérfanas y refunds pendientes. Logs con IDs internos y códigos permitidos, sin cuerpos POST, firmas, claves ni PII innecesaria.
