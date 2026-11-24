# IMP-PAY-001 — Auditoría técnica de pagos

Fecha: 2026-11-23. Alcance: análisis estático y documentación, sin implementación ni acceso a datos o transacciones reales.

## Base y límites de evidencia

- Repositorio: `Storify-main-app-v3.0`; rama `feat/IMP-FE-015-dgii-free`; HEAD `f470bddc686ddc0a36f98cc3245973e98bf40d24`.
- `git status -sb` inicial: limpio, con upstream homónimo. Git advierte que no puede leer el ignore global; la carpeta contenedora no es un repositorio.
- No se encontraron instrucciones `AGENTS.md` en el repositorio principal ni en las carpetas contenedoras inspeccionadas. El cliente móvil tiene instrucciones propias, pero no se modificó ni se auditó internamente ese repositorio.
- No existía `docs/payments/`. Se preserva `docs/fiscal/` y la documentación restante.
- Dependencias declaradas: Next 16.3.6, React 19.2.8, Mongoose ~9.10.2, Better Auth 1.6.33, pnpm 10.24.0 (`package.json`). No se verificaron versiones instaladas ni despliegues.
- Se inspeccionaron fuentes y búsquedas de llamadas. No se leyeron `.env`, credenciales ni datos de MongoDB. Los índices descritos son declaraciones de esquema, no evidencia de índices desplegados.
- No se ejecutaron suites, servidores, cron, migraciones ni llamadas de pago: algunas pruebas existentes crean fixtures en MongoDB. No se afirma cobertura exhaustiva dinámica ni ausencia de vulnerabilidades.
- No se encontró documentación AZUL en `docs`, `lib`, `app` o `models`. Hay documentación pública oficial; su vigencia contractual debe confirmarse con AZUL (ver [dependencias](07-external-dependencies.md)).

## Conclusión

**Viabilidad técnica: Alta, condicionada a endurecimiento de recuperación y validación del contrato AZUL.** Existen cálculo servidor, inicio por proveedor, finalización compartida, intentos, reservas, transacciones y UI administrativa reutilizables. No es una integración puramente declarativa: listas de proveedores, validadores, esquemas y despacho están distribuidos. No existe AZUL implementado en el alcance inspeccionado.

La arquitectura es híbrida: registro de IDs/readiness, funciones por pasarela y una interfaz común parcial de finalización (`FinalizeCapturedOrderParams`). No hay una factory universal que encapsule iniciar, verificar, consultar y reembolsar todos los proveedores. Stripe incluye flujos particulares; Paystack/Pesapal y Razorpay ya ofrecen precedentes de pago externo. Por tanto, una HPP no requiere crear un checkout independiente.

## Mapa de evidencia principal

Rutas relativas a la raíz del repositorio. Las líneas corresponden al HEAD auditado; las funciones permiten localizar el código si cambian.

| Área | Archivo y referencia | Comportamiento verificado |
|---|---|---|
| Registro | `lib/payments/checkout-gateways.ts:19`, `resolveCheckoutGatewayReadiness:155` | Stripe, PayPal, Razorpay, Paystack, Pesapal, ioTec, Orange Money y MTN MoMo; presencia de claves y moneda |
| Custodia y ámbito | `lib/payments/payment-custody.ts`, `config/app.config.ts:379`, `lib/payments/platform-payments.ts` | Pagos de pedidos y pagos de plataforma tienen clasificaciones distintas; no habilitar AZUL implícitamente en suscripciones/boosts |
| Configuración | `models/settings.model.ts:1550`, `lib/settings/section-registry.ts:57` | Subdocumentos por proveedor y allowlist de sección payment |
| Admin UI | `components/admin/settings/sections/payment-settings-tab.tsx:55` | `PaymentSettingsTab`, tarjetas y toggles por proveedor, estado readiness y pruebas de configuración |
| Componentes admin | `components/admin/settings/fields/provider-card.tsx`, `secret-input.tsx`, `use-credential-meta.ts`, `env-source-hint.tsx` | Reutilización de presentación; ocultar una clave no cifra su persistencia |
| Formulario | `components/admin/settings/use-admin-settings.tsx`, `types.ts`, `settings-sections.tsx` | Estado, guardado y navegación por sección; no hace falta otra pantalla |
| API admin | `app/api/admin/settings/route.ts:1285`, `:1295`, `:1308` | GET/PUT con `withApi(auth: admin)`; Zod valida envoltorio, allowlist y validaciones específicas; control de versión de sección y rate limit |
| Activación | `app/api/admin/settings/route.ts:1237` | `validatePaymentSettings` impide habilitar sin claves resueltas; esto no certifica credenciales ni contrato comercial |
| Secretos | `lib/settings/credentials.ts:136`, `lib/settings/credential-fields.ts:25`, `sanitize-settings.ts:36` | Valor DB prevalece sobre entorno; eliminación de campos registrados y metadatos de presencia/hint en respuesta |
| Métodos públicos | `app/api/settings/public/route.ts:128` | Expone enabled y disponibilidad enabled+ready; claves públicas cuando corresponden |
| Carrito | `hooks/use-cart.tsx:193`, `lib/cart/cart-service.ts:178`, `:200`, `:629`, `models/cart.model.ts` | `addItem`, `addCartLine`, `setCartLine`, `getCartView`; identidad cuenta o sesión invitada |
| Checkout UI | `components/checkout/checkout-content.tsx:500`, `:2203` | Enum frontend y `paymentMethods`; selección y despacho explícitos |
| Validación servidor | `lib/validations/index.ts:1317`, `lib/checkout/prepare-checkout.ts:245` | `CheckoutSchema`, `prepareCheckout`; carga de carrito, productos, precio vivo, dirección, moneda, envío y cupón |
| Inicio | `app/api/payments/checkout/route.ts:109`, `:409`, `lib/checkout/gateway-start/*.ts` | Draft común, ramas por método; devuelve URL, datos SDK o polling |
| Stripe | `app/api/payments/stripe/intent/route.ts`, `lib/checkout/stripe-card-intent.ts`, `lib/payments/stripe-orders.ts` | PaymentIntent y ruta hosted separada; no equiparar Stripe a todos los proveedores |
| Rollout de intentos | `lib/payments/attempt-gateways.ts:56`, `:82` | `settings.payment.attemptGateways`; default sin proveedores; valor real desplegado no inspeccionado |
| Inicio HPP existente | `lib/checkout/gateway-start/paystack.ts:34` | Reutiliza intento/fingerprint; referencia y URL persistidas; alternativa de pedido pendiente |
| Finalización | `lib/payments/finalize-order.ts:80`, `:357`, `:702`; `finalize-attempt.ts:88` | Verificación específica, actualización condicional, promoción de intento, cobro/stock/auditoría/notificaciones compartidos |
| Verificación | `lib/payments/*-orders.ts`, `*-verify.ts`, `checkout-payment-check.ts` | Contratos por proveedor; Paystack verifica referencia, moneda y monto en `paystack-orders.ts:42` |
| Retorno | `components/checkout/success-content.tsx:264`, `:369`, `:408`, `:480`; `lib/payments/razorpay-callback.ts` | Página consulta/verifica; Razorpay usa puente POST→303 por cookies SameSite |
| Eventos | `models/webhookEvent.model.ts`, `lib/payments/webhook-event-lease.ts` | Dedupe único proveedor+evento y leases; enum actual solo Stripe/Shippo/Shiprocket |
| Dinero | `models/payment-transaction.model.ts`, `lib/payments/payment-transactions.ts:227`, `lib/finance/payment-ledger.ts` | Charge/refund/adjustment y contabilización; `platformPayment` no es sustituto de la transacción de pedido |
| Inventario | `lib/inventory/inventory.ts:386`, `:603`, `:894`; `lib/orders/order-inventory.ts:583` | Decrementos condicionales por producto, compensación y restitución con claims |
| Reservas | `lib/checkout/attempt-stock-hold.ts:38`, `:86`, `:151`; `checkout-attempt-store.ts:358` | Hold estándar de 15 minutos, liberación y transferencia al pedido |
| COD | `lib/checkout/place-cod-order.ts:44`, `:143`, `:213`; `lib/payments/cod-collection.ts` | Descuenta antes de persistir; compensación si falla creación; cobro diferido |
| Caducidad | `lib/orders/checkout-expiry.ts:576`, `:748`; `app/api/cron/checkout-expiry/route.ts:28` | Consulta proveedor antes de expirar; unknown no equivale a impago; liberación de holds separada |
| Cancelación/reembolso | `lib/orders/order-status-apply.ts`, `order-refund.ts`, `preorder-cancel-refund.ts`; `lib/payments/gateway-refund-sync.ts` | Flujos compartidos con ramas por proveedor; registrar refund no siempre implica devolución remota |
| Permisos | `lib/api/handler.ts:153`, `lib/access/rbac.ts`, `staff-authz.ts`, `config/permissions.config.ts` | Admin para settings; otros endpoints pueden usar permisos staff; no asumir mismo alcance |
| Fiscal | `lib/fiscal/manual/service.ts:16`, `manual/snapshot.ts:19`, `services/issuance.ts:14`, `:65` | Preparación manual; validación DOP y montos; emisión automática bloqueada |
| Internacionalización | `locales/es.json`, `locales/en.json`, `config/i18n.config.ts`, `lib/i18n/request.ts` | next-intl; existen 18 archivos de locales, no limitar actualización futura a dos sin validar checker |

El inventario ampliado al final incluye rutas relacionadas descubiertas; su presencia no significa que todas recibieron revisión línea por línea. El mapa anterior identifica las fuentes de las conclusiones.

## Persistencia reutilizable y brechas

| Dato solicitado | Situación actual | Para AZUL |
|---|---|---|
| Pedido y número | `Order._id`, `orderNumber`; `PaymentTransaction.orderId/orderNumber` | Reutilizar; referencia mercantil previa puede pertenecer a intento |
| Transacción/proveedor | `Order.paymentId/paymentMethod`; `PaymentTransaction.externalId/provider/paymentMethod` | Reutilizar con identidad inequívoca ambiente/comercio/proveedor |
| Monto/moneda | `Order.subtotal/tax/discount/shippingCost/total/currency`; `PaymentTransaction.grossAmount/currency` | Snapshot inmutable y unidades menores; no usar moneda actual al resolver pago antiguo |
| Estado/fecha | `Order.paymentStatus`, `paidAt`; timestamps y status en transacciones | Mantener separados estado financiero, logístico y de intento |
| Referencia externa | Campos específicos en Order y `CheckoutAttempt.gateway` | Extender esquema/índices para referencia AZUL; no guardar en campo PayPal/Stripe |
| Autorización | No se encontró campo genérico tipado de autorización | Campo específico o metadata estructurada permitida; no inferir de gatewayCode |
| Intentos/rechazos | `CheckoutAttempt.tries`; failureCode/gatewayCode/gatewayMessage/source en transacción | Reutilizar; normalizar códigos solo con contrato oficial |
| Reembolsos | Transacciones tipo refund, refundedAmount, refundAllocation y servicios compartidos | Diferenciar solicitud, confirmación remota y registro manual |
| Historial | `lib/orders/audit-order.ts`, `models/audit-log.model.ts`; timestamps no son historial completo | Evidencia mínima validada y eventos de reconciliación, sin cuerpos sensibles |
| Idempotencia | Order.checkoutAttemptId único parcial, idempotencyKey único parcial; refs específicas únicas; leases de intento | Extender identidad AZUL y recuperación de efectos; verificar índices reales en QA futura |
| Dedupe transacciones | externalId y metadata.dedupeKey tienen índices **no únicos**; bizOperationId+leg sí tiene unicidad parcial | Riesgo de concurrencia en find/create o upsert; diseñar índice de identidad por operación antes del rollout |
| Inventario | Product stock/variants/locationInventory; InventoryLocation; flags en subOrders y stockHold en intento | No existe un único modelo Inventory que deba reemplazarse |
| Fiscal | FiscalCase/Event/OfficialClaim/Evidence, FiscalInvoice/Event/Outbox/Settings/Period | Preservar límites; no crear emisión a partir del callback |

No se localizaron modelos independientes llamados PaymentMethod o PaymentProvider: su representación efectiva son strings, enums, configuración y listas de capacidades. `PaymentTransaction.provider` admite strings, pero eso por sí solo no habilita checkout, refunds, ledger ni UI.

## Lectura del resto del paquete

- [Flujo actual y estados](01-current-flow.md).
- [Brechas por requisito](02-azul-gap-analysis.md).
- [Arquitectura propuesta](03-proposed-architecture.md).
- [Seguridad y riesgos](04-security-assessment.md).
- [QA](05-qa-strategy.md).
- [Roadmap y estimación](06-implementation-roadmap.md).
- [Dependencias externas](07-external-dependencies.md).

## Validación de la entrega

Se comprobaron ocho Markdown nuevos: enlaces internos, cierre de bloques y whitespace; también `git diff --no-index --check` para cada archivo nuevo. `git diff --stat` y `git diff --check` no reportaron cambios rastreados. `git status -sb` únicamente añade `docs/payments/`; `git ls-files --others --exclude-standard` enumera exactamente los ocho entregables. Cero archivos rastreados modificados y cero archivos staged. Git mantiene la advertencia de acceso al ignore global; también informó normalización CRLF/LF, sin errores de whitespace. No se hicieron commits ni se ejecutaron pruebas funcionales o financieras.

## Inventario ampliado de rutas relacionadas

Generado de archivos rastreados con patrones por subsistema. Excluye secretos, builds, dependencias y copias __MACOSX. Es un índice de navegación; la evidencia revisada y sus límites están en el mapa principal.

### Proveedores, transacciones, callbacks y webhooks

- `app/api/payments/checkout/route.ts`
- `app/api/payments/iotec/callback/route.ts`
- `app/api/payments/iotec/verify/route.ts`
- `app/api/payments/mtn-momo/callback/route.ts`
- `app/api/payments/mtn-momo/verify/route.ts`
- `app/api/payments/orange-money/callback/route.ts`
- `app/api/payments/orange-money/verify/route.ts`
- `app/api/payments/paypal/capture/route.ts`
- `app/api/payments/paypal/webhook/route.ts`
- `app/api/payments/paystack/verify/route.ts`
- `app/api/payments/paystack/webhook/route.ts`
- `app/api/payments/pesapal/ipn/route.ts`
- `app/api/payments/pesapal/verify/route.ts`
- `app/api/payments/razorpay/callback/route.ts`
- `app/api/payments/razorpay/verify/route.ts`
- `app/api/payments/razorpay/webhook/route.ts`
- `app/api/payments/stripe/intent/route.ts`
- `app/api/payments/verify/route.ts`
- `app/api/payments/webhook/route.ts`
- `components/admin/payments/payments-overview-content.tsx`
- `components/admin/payments/payment-transactions-table.tsx`
- `lib/finance/payment-ledger.ts`
- `lib/payments/attempt-gateways.ts`
- `lib/payments/balance-methods.ts`
- `lib/payments/biz-refund-reconciliation.ts`
- `lib/payments/card-payment-outcome.ts`
- `lib/payments/checkout-gateways.ts`
- `lib/payments/checkout-payment-check.ts`
- `lib/payments/cod-collection.ts`
- `lib/payments/deferred-balance.ts`
- `lib/payments/dispute-gateways.ts`
- `lib/payments/failure-codes.ts`
- `lib/payments/finalize-attempt.ts`
- `lib/payments/finalize-order.ts`
- `lib/payments/gateway-api-error.ts`
- `lib/payments/gateway-currencies.ts`
- `lib/payments/gateway-disputes.ts`
- `lib/payments/gateway-fee.ts`
- `lib/payments/gateway-health.ts`
- `lib/payments/gateway-refund-sync.ts`
- `lib/payments/iotec.ts`
- `lib/payments/iotec-orders.ts`
- `lib/payments/iotec-verify.ts`
- `lib/payments/mtn-momo.ts`
- `lib/payments/mtn-momo-orders.ts`
- `lib/payments/mtn-momo-reconcile.ts`
- `lib/payments/mtn-momo-verify.ts`
- `lib/payments/orange-money.ts`
- `lib/payments/orange-money-orders.ts`
- `lib/payments/orange-money-reconcile.ts`
- `lib/payments/orange-money-verify.ts`
- `lib/payments/order-pay.ts`
- `lib/payments/order-pay-push.ts`
- `lib/payments/payment-custody.ts`
- `lib/payments/payment-transaction-list.ts`
- `lib/payments/payment-transactions.ts`
- `lib/payments/paypal.ts`
- `lib/payments/paypal-orders.ts`
- `lib/payments/paypal-verify.ts`
- `lib/payments/paystack.ts`
- `lib/payments/paystack-orders.ts`
- `lib/payments/paystack-verify.ts`
- `lib/payments/pesapal.ts`
- `lib/payments/pesapal-orders.ts`
- `lib/payments/pesapal-verify.ts`
- `lib/payments/platform-payments.ts`
- `lib/payments/platform-refund-sync.ts`
- `lib/payments/preorder-balance.ts`
- `lib/payments/preorder-balance-charge.ts`
- `lib/payments/preorder-balance-link.ts`
- `lib/payments/preorder-balance-paypal.ts`
- `lib/payments/preorder-balance-reference.ts`
- `lib/payments/preorder-balance-request.ts`
- `lib/payments/preorder-mandate.ts`
- `lib/payments/razorpay.ts`
- `lib/payments/razorpay-callback.ts`
- `lib/payments/razorpay-orders.ts`
- `lib/payments/razorpay-verify.ts`
- `lib/payments/stripe.ts`
- `lib/payments/stripe-customer.ts`
- `lib/payments/stripe-orders.ts`
- `lib/payments/stripe-verify.ts`
- `lib/payments/stripe-wallet.ts`
- `lib/payments/webhook-event-lease.ts`
- `models/payment-transaction.model.ts`
- `models/platformPayment.model.ts`
- `models/webhookEvent.model.ts`

### Checkout, carrito y canales API

- `app/[locale]/(store)/cart/layout.tsx`
- `app/[locale]/(store)/cart/page.tsx`
- `app/[locale]/(store)/checkout/(form)/loading.tsx`
- `app/[locale]/(store)/checkout/(form)/page.tsx`
- `app/[locale]/(store)/checkout/layout.tsx`
- `app/[locale]/(store)/checkout/success/page.tsx`
- `app/api/cart/items/[itemId]/route.ts`
- `app/api/cart/items/route.ts`
- `app/api/cart/route.ts`
- `app/api/checkout/abandoned/route.ts`
- `app/api/checkout/address-check/route.ts`
- `app/api/checkout/pickup-availability/route.ts`
- `app/api/checkout/recover/route.ts`
- `app/api/checkout/shipping-rates/route.ts`
- `app/api/checkout/store-credit/route.ts`
- `components/cart/cart-drawer.tsx`
- `components/cart/cart-page-content.tsx`
- `components/cart/cart-page-content-lazy.tsx`
- `components/cart/cart-shipping-estimator.tsx`
- `components/cart/free-shipping-progress.tsx`
- `components/cart/use-cart-page-state.ts`
- `components/checkout/address-review-dialog.tsx`
- `components/checkout/checkout-chrome.tsx`
- `components/checkout/checkout-content.tsx`
- `components/checkout/checkout-helpers.tsx`
- `components/checkout/checkout-skeleton.tsx`
- `components/checkout/coupon-input.tsx`
- `components/checkout/pickup-fulfillment-selector.tsx`
- `components/checkout/saved-address-selector.tsx`
- `components/checkout/shipping-method-selector.tsx`
- `components/checkout/staff-checkout-notice.tsx`
- `components/checkout/success-content.tsx`
- `components/checkout/turnstile-check.tsx`
- `contracts/mobile/shop/v1/cart.ts`
- `contracts/mobile/shop/v1/checkout.ts`
- `hooks/use-cart.tsx`
- `lib/api-core/shop/cart/app-cart.ts`
- `lib/api-core/shop/cart/get-cart.ts`
- `lib/api-core/shop/cart/merge-cart.ts`
- `lib/api-core/shop/cart/registry.ts`
- `lib/api-core/shop/cart/remove-cart-line.ts`
- `lib/api-core/shop/cart/set-cart-line.ts`
- `lib/api-core/shop/checkout/app-checkout.ts`
- `lib/api-core/shop/checkout/app-push.ts`
- `lib/api-core/shop/checkout/place-order.ts`
- `lib/api-core/shop/checkout/push.ts`
- `lib/api-core/shop/checkout/push-verify.ts`
- `lib/api-core/shop/checkout/quote.ts`
- `lib/api-core/shop/checkout/quote-dto.ts`
- `lib/api-core/shop/checkout/redirect.ts`
- `lib/api-core/shop/checkout/redirect-payment.ts`
- `lib/api-core/shop/checkout/redirect-verify.ts`
- `lib/api-core/shop/checkout/registry.ts`
- `lib/api-core/shop/checkout/stripe-confirm.ts`
- `lib/api-core/shop/checkout/stripe-intent.ts`
- `lib/cart/cart-item-quantity.ts`
- `lib/cart/cart-products.ts`
- `lib/cart/cart-refusal.ts`
- `lib/cart/cart-response.ts`
- `lib/cart/cart-sellers.ts`
- `lib/cart/cart-service.ts`
- `lib/cart/cart-session-cookie.ts`
- `lib/cart/variant-options.ts`
- `lib/checkout/app-payment-reference.ts`
- `lib/checkout/app-payment-return.ts`
- `lib/checkout/attempt-stock-hold.ts`
- `lib/checkout/card-testing-guard.ts`
- `lib/checkout/cart-price-change.ts`
- `lib/checkout/checkout-attempts.ts`
- `lib/checkout/checkout-attempt-store.ts`
- `lib/checkout/checkout-cart-fingerprint.ts`
- `lib/checkout/checkout-config.ts`
- `lib/checkout/checkout-form-policy.ts`
- `lib/checkout/checkout-guest-contact.ts`
- `lib/checkout/checkout-order-document.ts`
- `lib/checkout/checkout-pickup.ts`
- `lib/checkout/checkout-quote.ts`
- `lib/checkout/checkout-shipping.ts`
- `lib/checkout/checkout-submission.ts`
- `lib/checkout/cod-eligibility.ts`
- `lib/checkout/cod-limits.ts`
- `lib/checkout/contact-channel.ts`
- `lib/checkout/gateway-start/attempt.ts`
- `lib/checkout/gateway-start/iotec.ts`
- `lib/checkout/gateway-start/mtn-momo.ts`
- `lib/checkout/gateway-start/orange-money.ts`
- `lib/checkout/gateway-start/paypal.ts`
- `lib/checkout/gateway-start/paystack.ts`
- `lib/checkout/gateway-start/pesapal.ts`
- `lib/checkout/gateway-start/razorpay.ts`
- `lib/checkout/gateway-start/types.ts`
- `lib/checkout/marketing-preselect.ts`
- `lib/checkout/pickup-distance.ts`
- `lib/checkout/pickup-fulfillment.ts`
- `lib/checkout/pickup-fulfillment-shared.ts`
- `lib/checkout/pickup-hours.ts`
- `lib/checkout/pickup-locations.ts`
- `lib/checkout/place-cod-order.ts`
- `lib/checkout/preorder-cart-lines.ts`
- `lib/checkout/prepare-checkout.ts`
- `lib/checkout/sellable-vendors.ts`
- `lib/checkout/shipping-presets.ts`
- `lib/checkout/shopper-account.ts`
- `lib/checkout/stripe-card-intent.ts`
- `lib/checkout/superseded-orders.ts`
- `lib/checkout/turnstile.ts`
- `models/abandoned-checkout.model.ts`
- `models/cart.model.ts`
- `models/checkout-attempt.model.ts`

### Pedidos, inventario, cancelaciones y devoluciones

- `app/api/admin/orders/[id]/address/route.ts`
- `app/api/admin/orders/[id]/address-hold/route.ts`
- `app/api/admin/orders/[id]/chargebacks/[transactionId]/attribute/route.ts`
- `app/api/admin/orders/[id]/comments/[commentId]/route.ts`
- `app/api/admin/orders/[id]/comments/route.ts`
- `app/api/admin/orders/[id]/consignments/[subOrderId]/cancel/route.ts`
- `app/api/admin/orders/[id]/invoice/route.ts`
- `app/api/admin/orders/[id]/payment-link/route.ts`
- `app/api/admin/orders/[id]/pickup/route.ts`
- `app/api/admin/orders/[id]/route.ts`
- `app/api/admin/orders/[id]/shipments/[shipmentId]/label/route.ts`
- `app/api/admin/orders/[id]/shipments/[shipmentId]/purchase/route.ts`
- `app/api/admin/orders/[id]/shipments/[shipmentId]/refresh-tracking/route.ts`
- `app/api/admin/orders/[id]/shipments/[shipmentId]/void/route.ts`
- `app/api/admin/orders/[id]/shipments/rates/route.ts`
- `app/api/admin/orders/[id]/shipments/route.ts`
- `app/api/admin/orders/[id]/shipping-label/route.ts`
- `app/api/admin/orders/route.ts`
- `app/api/admin/returns/[id]/exchange/products/route.ts`
- `app/api/admin/returns/[id]/exchange/route.ts`
- `app/api/admin/returns/[id]/label/route.ts`
- `app/api/admin/returns/[id]/refund-options/route.ts`
- `app/api/admin/returns/[id]/return-to/route.ts`
- `app/api/admin/returns/[id]/route.ts`
- `app/api/admin/returns/new/route.ts`
- `app/api/admin/returns/route.ts`
- `app/api/orders/[id]/address/confirm/route.ts`
- `app/api/orders/[id]/address/route.ts`
- `app/api/orders/[id]/downloads/[assetId]/route.ts`
- `app/api/orders/[id]/downloads/route.ts`
- `app/api/orders/[id]/invoice/route.ts`
- `app/api/orders/[id]/pay/confirm/route.ts`
- `app/api/orders/[id]/pay/paypal/route.ts`
- `app/api/orders/[id]/pay/push/route.ts`
- `app/api/orders/[id]/pay/route.ts`
- `app/api/orders/[id]/preorder-address/route.ts`
- `app/api/orders/[id]/preorder-balance/confirm/route.ts`
- `app/api/orders/[id]/preorder-balance/paypal/route.ts`
- `app/api/orders/[id]/preorder-balance/route.ts`
- `app/api/orders/[id]/preorder-cancel/route.ts`
- `app/api/orders/[id]/route.ts`
- `app/api/orders/review-eligibility/route.ts`
- `app/api/orders/route.ts`
- `app/api/orders/track/invoice/route.ts`
- `app/api/orders/track/route.ts`
- `components/account/order-details.tsx`
- `components/account/order-downloads.tsx`
- `components/account/orders-list.tsx`
- `components/admin/order-details/order-consignments.tsx`
- `components/admin/order-details/order-customer.tsx`
- `components/admin/order-details/order-details-skeleton.tsx`
- `components/admin/order-details/order-header.tsx`
- `components/admin/order-details/order-items.tsx`
- `components/admin/order-details/order-payment-attempts.tsx`
- `components/admin/order-details/order-timeline.tsx`
- `components/admin/order-details/order-timeline-feed.tsx`
- `components/common/payment-method-meta.ts`
- `lib/inventory/inventory.ts`
- `lib/inventory/inventory-list.ts`
- `lib/inventory/inventory-location-scope.ts`
- `lib/inventory/low-stock.ts`
- `lib/inventory/pickup-branch-stock.ts`
- `lib/inventory/stock-adjust.ts`
- `lib/inventory/stock-breakdown.ts`
- `lib/inventory/stock-edit.ts`
- `lib/inventory/stock-edit-audit.ts`
- `lib/inventory/stock-movements.ts`
- `lib/inventory/store-profile.ts`
- `lib/inventory/transfer-api.ts`
- `lib/inventory/transfer-catalog.ts`
- `lib/inventory/transfer-incoming.ts`
- `lib/inventory/transfer-list.ts`
- `lib/inventory/transfer-rules.ts`
- `lib/inventory/transfers.ts`
- `lib/orders/abandoned-checkout-export.ts`
- `lib/orders/abandoned-checkout-list.ts`
- `lib/orders/abandoned-checkout-row.ts`
- `lib/orders/abandoned-checkouts.ts`
- `lib/orders/abandoned-checkout-stats.ts`
- `lib/orders/abandoned-checkout-vendors.ts`
- `lib/orders/abandoned-checkout-vendor-view.ts`
- `lib/orders/abandoned-offers.ts`
- `lib/orders/abandoned-offer-state.ts`
- `lib/orders/address-hold.ts`
- `lib/orders/address-hold-policy.ts`
- `lib/orders/async-push-inventory.ts`
- `lib/orders/audit-order.ts`
- `lib/orders/audit-preorder.ts`
- `lib/orders/checkout-expiry.ts`
- `lib/orders/cod-collection.ts`
- `lib/orders/consignment-cancel.ts`
- `lib/orders/coupon-line-split.ts`
- `lib/orders/create-admin-order.ts`
- `lib/orders/create-biz-manual-order.ts`
- `lib/orders/customer-cancel.ts`
- `lib/orders/customer-cancel-policy.ts`
- `lib/orders/deposit-refund-shortfall.ts`
- `lib/orders/dispute-readings.ts`
- `lib/orders/fulfillment-payment-gate.ts`
- `lib/orders/guest-order-tracking.ts`
- `lib/orders/invoice-pdf.tsx`
- `lib/orders/manual-creation-transaction.ts`
- `lib/orders/manual-payment-status.ts`
- `lib/orders/order-actions.ts`
- `lib/orders/order-address.ts`
- `lib/orders/order-contact-email.ts`
- `lib/orders/order-contact-match.ts`
- `lib/orders/order-customer-view.ts`
- `lib/orders/order-details.ts`
- `lib/orders/order-digital-downloads.ts`
- `lib/orders/order-inventory.ts`
- `lib/orders/order-invoice.ts`
- `lib/orders/order-list.ts`
- `lib/orders/order-number.ts`
- `lib/orders/order-payment-failed-email.ts`
- `lib/orders/order-payment-status.ts`
- `lib/orders/order-refund.ts`
- `lib/orders/order-refund-room.ts`
- `lib/orders/order-refund-sync.ts`
- `lib/orders/order-save-guard.ts`
- `lib/orders/order-settings.ts`
- `lib/orders/order-shipment-view.ts`
- `lib/orders/order-status-apply.ts`
- `lib/orders/order-status-reconcile.ts`
- `lib/orders/order-status-workflow.ts`
- `lib/orders/order-time.ts`
- `lib/orders/order-vendors.ts`
- `lib/orders/pending-payment-lock.ts`
- `lib/orders/persist-order.ts`
- `lib/orders/pos-sold-by.ts`
- `lib/orders/pos-walk-in.ts`
- `lib/orders/preorder-action-responses.ts`
- `lib/orders/preorder-address.ts`
- `lib/orders/preorder-allocation.ts`
- `lib/orders/preorder-cancellation.ts`
- `lib/orders/preorder-cancel-refund.ts`
- `lib/orders/preorder-collection.ts`
- `lib/orders/preorder-coupon-split.ts`
- `lib/orders/preorder-cron.ts`
- `lib/orders/preorder-delay.ts`
- `lib/orders/preorder-expiry.ts`
- `lib/orders/preorder-gating.ts`
- `lib/orders/preorder-jobs.ts`
- `lib/orders/preorder-list.ts`
- `lib/orders/preorder-notice.ts`
- `lib/orders/preorder-operations.ts`
- `lib/orders/preorder-release.ts`
- `lib/orders/preorder-reliability-report.ts`
- `lib/orders/preorders.ts`
- `lib/orders/preorder-scope.ts`
- `lib/orders/preorder-status-label.ts`
- `lib/orders/preorder-terms.ts`
- `lib/orders/preorder-terms-sync.ts`
- `lib/orders/preorder-waitlist.ts`
- `lib/orders/refund-in-flight.ts`
- `lib/orders/refund-payment-status.ts`
- `lib/orders/refund-recorded-late.ts`
- `lib/orders/refused-gateway-order.ts`
- `lib/orders/shipment-progress.ts`
- `lib/orders/vendor-abandoned-checkout-access.ts`
- `lib/returns/audit-return.ts`
- `lib/returns/close-refunded-returns.ts`
- `lib/returns/create-return.ts`
- `lib/returns/exchange.ts`
- `lib/returns/final-sale.ts`
- `lib/returns/final-sale-collections.ts`
- `lib/returns/final-sale-lines.ts`
- `lib/returns/held-units.ts`
- `lib/returns/held-units-actions.ts`
- `lib/returns/open-return-routes.ts`
- `lib/returns/refund-allocation.ts`
- `lib/returns/refund-settlement.ts`
- `lib/returns/return-copy.ts`
- `lib/returns/return-customer-view.ts`
- `lib/returns/return-destination.ts`
- `lib/returns/return-estimate.ts`
- `lib/returns/return-exchange.ts`
- `lib/returns/return-label-file.ts`
- `lib/returns/return-number.ts`
- `lib/returns/return-plan.ts`
- `lib/returns/return-policy.ts`
- `lib/returns/return-price-overrides.ts`
- `lib/returns/return-restock.ts`
- `lib/returns/return-route-access.ts`
- `lib/returns/returns.ts`
- `lib/returns/return-shipping.ts`
- `lib/returns/return-staff-scope.ts`
- `lib/returns/return-stats.ts`
- `lib/returns/return-terms.ts`
- `lib/returns/return-walk-in.ts`
- `lib/returns/return-window.ts`
- `models/finance-operation.model.ts`
- `models/finance-recovery.model.ts`
- `models/idempotency-record.model.ts`
- `models/inventory-location.model.ts`
- `models/ledger-entry.model.ts`
- `models/order.model.ts`
- `models/order-comment.model.ts`
- `models/product.model.ts`
- `models/return-request.model.ts`

### Configuración, permisos e internacionalización

- `app/api/admin/settings/carriers/[provider]/register-webhook/route.ts`
- `app/api/admin/settings/carriers/disconnect/route.ts`
- `app/api/admin/settings/carriers/shiprocket/pickup-locations/route.ts`
- `app/api/admin/settings/notifications/audience/route.ts`
- `app/api/admin/settings/pesapal/register-ipn/route.ts`
- `app/api/admin/settings/route.ts`
- `app/api/admin/settings/test-ai/route.ts`
- `app/api/admin/settings/test-carrier/route.ts`
- `app/api/admin/settings/test-email/route.ts`
- `app/api/admin/settings/test-oauth/route.ts`
- `app/api/admin/settings/test-payment/route.ts`
- `app/api/admin/settings/test-sms/route.ts`
- `app/api/admin/settings/test-storage/route.ts`
- `app/api/settings/public/route.ts`
- `components/admin/settings/admin-settings-context.tsx`
- `components/admin/settings/branding-save.ts`
- `components/admin/settings/delivery-logs.tsx`
- `components/admin/settings/dirty-sections.ts`
- `components/admin/settings/fields/env-source-hint.tsx`
- `components/admin/settings/fields/feature-row.tsx`
- `components/admin/settings/fields/final-sale-collections-field.tsx`
- `components/admin/settings/fields/image-upload-field.tsx`
- `components/admin/settings/fields/platform-payment-methods-field.tsx`
- `components/admin/settings/fields/provider-card.tsx`
- `components/admin/settings/fields/return-window-overrides-field.tsx`
- `components/admin/settings/fields/secret-input.tsx`
- `components/admin/settings/fields/segmented.tsx`
- `components/admin/settings/fields/setting-row.tsx`
- `components/admin/settings/fields/setting-switch-row.tsx`
- `components/admin/settings/fields/use-credential-meta.ts`
- `components/admin/settings/fields/webhook-url-row.tsx`
- `components/admin/settings/general/brand-asset-card.tsx`
- `components/admin/settings/general/brand-asset-fields.tsx`
- `components/admin/settings/general/constants.ts`
- `components/admin/settings/preorder-rule-keys.ts`
- `components/admin/settings/section-loader.tsx`
- `components/admin/settings/sections/ai-settings-tab.tsx`
- `components/admin/settings/sections/analytics-settings-tab.tsx`
- `components/admin/settings/sections/boosting-settings-tab.tsx`
- `components/admin/settings/sections/email/email-setup-guide.tsx`
- `components/admin/settings/sections/email/mail-server-card.tsx`
- `components/admin/settings/sections/email/sender-card.tsx`
- `components/admin/settings/sections/email/smtp-hints.ts`
- `components/admin/settings/sections/email/stuck-emails-banner.tsx`
- `components/admin/settings/sections/email/test-email-popover.tsx`
- `components/admin/settings/sections/email/use-email-queue.ts`
- `components/admin/settings/sections/email/verification-card.tsx`
- `components/admin/settings/sections/email-settings-tab.tsx`
- `components/admin/settings/sections/general-settings-tab.tsx`
- `components/admin/settings/sections/maintenance-settings-tab.tsx`
- `components/admin/settings/sections/marketplace-settings-tab.tsx`
- `components/admin/settings/sections/meta-catalog/api.ts`
- `components/admin/settings/sections/meta-catalog/live-rejected-list.tsx`
- `components/admin/settings/sections/meta-catalog/live-sync-panel.tsx`
- `components/admin/settings/sections/meta-catalog-settings-tab.tsx`
- `components/admin/settings/sections/mobile-app-settings-tab.tsx`
- `components/admin/settings/sections/notifications/channel-header.tsx`
- `components/admin/settings/sections/notifications/notification-audiences.ts`
- `components/admin/settings/sections/notifications-settings-tab.tsx`
- `components/admin/settings/sections/oauth-settings-tab.tsx`
- `components/admin/settings/sections/orders-settings-tab.tsx`
- `components/admin/settings/sections/payment-brand-logos.tsx`
- `components/admin/settings/sections/payment-settings-tab.tsx`
- `components/admin/settings/sections/pos-settings-tab.tsx`
- `components/admin/settings/sections/preorder-settings-tab.tsx`
- `components/admin/settings/sections/products-settings-tab.tsx`
- `components/admin/settings/sections/security-settings-tab.tsx`
- `components/admin/settings/sections/seo-settings-tab.tsx`
- `components/admin/settings/sections/settings-tab-header.tsx`
- `components/admin/settings/sections/shipping/address-hold-card.tsx`
- `components/admin/settings/sections/shipping/automation-card.tsx`
- `components/admin/settings/sections/shipping/carrier-brand-logos.tsx`
- `components/admin/settings/sections/shipping/carriers-card.tsx`
- `components/admin/settings/sections/shipping/carriers-labels-card.tsx`
- `components/admin/settings/sections/shipping/courier-links-card.tsx`
- `components/admin/settings/sections/shipping/customs-card.tsx`
- `components/admin/settings/sections/shipping/dialog-fields.tsx`
- `components/admin/settings/sections/shipping/dispatch-card.tsx`
- `components/admin/settings/sections/shipping/item-row.tsx`
- `components/admin/settings/sections/shipping/packages-card.tsx`
- `components/admin/settings/sections/shipping/rate-dialog.tsx`
- `components/admin/settings/sections/shipping/rate-summary.ts`
- `components/admin/settings/sections/shipping/shipping-rates-card.tsx`
- `components/admin/settings/sections/shipping/vendor-shipping-card.tsx`
- `components/admin/settings/sections/shipping/zone-dialog.tsx`
- `components/admin/settings/sections/shipping-settings-tab.tsx`
- `components/admin/settings/sections/sms-message-preview.tsx`
- `components/admin/settings/sections/sms-settings-tab.tsx`
- `components/admin/settings/sections/social-settings-tab.tsx`
- `components/admin/settings/sections/sticky-save-footer.tsx`
- `components/admin/settings/sections/two-factor-settings-tab.tsx`
- `components/admin/settings/sections/vendor-config-settings-tab.tsx`
- `components/admin/settings/sections/vendor-permissions-settings-tab.tsx`
- `components/admin/settings/settings-leave-check.ts`
- `components/admin/settings/settings-nav-status.ts`
- `components/admin/settings/settings-sections.tsx`
- `components/admin/settings/settings-shell.tsx`
- `components/admin/settings/settings-sidebar-nav.tsx`
- `components/admin/settings/types.ts`
- `components/admin/settings/use-admin-settings.tsx`
- `components/admin/settings/use-boosting-overview.ts`
- `components/admin/settings/use-pos-locations.ts`
- `components/admin/settings/use-staff-notification-audience.ts`
- `components/admin/settings/use-unsaved-navigation.ts`
- `components/admin/settings/utils.ts`
- `config/app.config.ts`
- `config/i18n.config.ts`
- `config/permissions.config.ts`
- `lib/access/admin-page-guard.ts`
- `lib/access/audit-staff.ts`
- `lib/access/customer-account.ts`
- `lib/access/rbac.ts`
- `lib/access/role-dashboard.ts`
- `lib/access/staff-area-guard.ts`
- `lib/access/staff-authz.ts`
- `lib/access/staff-export.ts`
- `lib/access/staff-list.ts`
- `lib/access/staff-member-status.ts`
- `lib/access/staff-orders.ts`
- `lib/access/staff-ownership.ts`
- `lib/access/staff-page-guard.ts`
- `lib/access/staff-role.ts`
- `lib/access/staff-scope.ts`
- `lib/access/team-roles.ts`
- `lib/access/user-role.ts`
- `lib/access/vendor-area-guard.ts`
- `lib/access/vendor-guard.ts`
- `lib/access/vendor-staff-guard.ts`
- `lib/api/handler.ts`
- `lib/i18n/locale-prefix.ts`
- `lib/i18n/locale-routing.ts`
- `lib/i18n/localized-setting.ts`
- `lib/i18n/message-template.ts`
- `lib/i18n/request.ts`
- `lib/i18n/surface-messages.ts`
- `lib/settings/credential-fields.ts`
- `lib/settings/credentials.ts`
- `lib/settings/mobile-app.ts`
- `lib/settings/mobile-app-links.ts`
- `lib/settings/sanitize-settings.ts`
- `lib/settings/save-warnings.ts`
- `lib/settings/section-registry.ts`
- `lib/settings/section-versions.ts`
- `lib/settings/store-profile-status.ts`
- `lib/validations/auth.ts`
- `lib/validations/index.ts`
- `lib/validations/list-query.ts`
- `lib/validations/pickup.ts`
- `locales/af.json`
- `locales/ar.json`
- `locales/bn.json`
- `locales/de.json`
- `locales/en.json`
- `locales/es.json`
- `locales/fr.json`
- `locales/ha.json`
- `locales/hi.json`
- `locales/ig.json`
- `locales/ja.json`
- `locales/nl.json`
- `locales/sw.json`
- `locales/tr.json`
- `locales/xh.json`
- `locales/yo.json`
- `locales/zh.json`
- `locales/zu.json`
- `models/settings.model.ts`
- `providers/app-settings-provider.tsx`
- `stores/app-settings.ts`

### Fiscal, tareas, notificaciones y QA

- `app/api/admin/fiscal/[id]/route.ts`
- `app/api/admin/fiscal/capabilities/route.ts`
- `app/api/admin/fiscal/cases/[id]/evidence/[evidenceId]/route.ts`
- `app/api/admin/fiscal/cases/[id]/evidence/route.ts`
- `app/api/admin/fiscal/cases/[id]/route.ts`
- `app/api/admin/fiscal/cases/route.ts`
- `app/api/admin/fiscal/cases/source/route.ts`
- `app/api/admin/fiscal/route.ts`
- `app/api/cron/checkout-expiry/route.ts`
- `app/api/cron/mtn-momo-reconcile/route.ts`
- `app/api/cron/orange-money-reconcile/route.ts`
- `e2e/dev/access.spec.ts`
- `e2e/dev/setup.ts`
- `e2e/fiscal/access.spec.ts`
- `e2e/fiscal/fixtures.ts`
- `e2e/fiscal/manual.spec.ts`
- `e2e/fiscal/setup.ts`
- `lib/email/order-emails.ts`
- `lib/fiscal/core/document-resolver.ts`
- `lib/fiscal/core/document-types.ts`
- `lib/fiscal/core/fiscal-errors.ts`
- `lib/fiscal/core/fiscal-validator.ts`
- `lib/fiscal/core/party.ts`
- `lib/fiscal/core/snapshot.ts`
- `lib/fiscal/core/state-machine.ts`
- `lib/fiscal/core/tax-calculator.ts`
- `lib/fiscal/manual/contracts.ts`
- `lib/fiscal/manual/http.ts`
- `lib/fiscal/manual/service.ts`
- `lib/fiscal/manual/snapshot.ts`
- `lib/fiscal/providers/fiscal-provider.interface.ts`
- `lib/fiscal/providers/medasoft/client.ts`
- `lib/fiscal/providers/medasoft/mapper.ts`
- `lib/fiscal/providers/medasoft/schemas.ts`
- `lib/fiscal/providers/mode.ts`
- `lib/fiscal/services/fiscal-audit.ts`
- `lib/fiscal/services/issuance.ts`
- `lib/fiscal/services/queries.ts`
- `lib/notifications/order-status-messages.ts`
- `models/fiscal-case.model.ts`
- `models/fiscal-event.model.ts`
- `models/fiscal-invoice.model.ts`
- `models/fiscal-outbox.model.ts`
- `models/fiscal-period.model.ts`
- `models/fiscal-settings.model.ts`
- `playwright.config.ts`
- `playwright.fiscal.config.ts`
- `scripts/test-fiscal.mjs`
- `tests/dev-env.test.mjs`
- `tests/fiscal/commercial-pdf.test.ts`
- `tests/fiscal/document-types.test.ts`
- `tests/fiscal/fixtures.ts`
- `tests/fiscal/manual.integration.test.ts`
- `tests/fiscal/manual.test.ts`
- `tests/fiscal/manual-fixtures.ts`
- `tests/fiscal/medasoft.test.ts`
- `tests/fiscal/mongo.integration.test.ts`
- `tests/fiscal/persistence.test.ts`
- `tests/fiscal/sales-selection.test.ts`
- `tests/fiscal/state-machine.test.ts`
- `tests/fiscal/tax-calculator.test.ts`
- `tests/fiscal-dev-isolation.test.ts`
- `tests/local-auth-recovery.test.mjs`
- `tests/mongodb-diagnostic.test.mjs`
- `tests/preview-auth.test.ts`
- `tests/recovery-input.test.mjs`
- `vercel.json`
