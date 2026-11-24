# IMP-PAY-001 — Flujo actual

Estado observado en el HEAD de [00-audit](00-audit.md). Los diagramas describen código, no configuración activa de DEV/QA/PROD.

## Desde carrito a pago

1. `hooks/use-cart.tsx:addItem` inicia incorporación; `lib/cart/cart-service.ts:addCartLine/setCartLine` resuelve identidad, producto, variante y cantidad. El carrito persistido no garantiza precio ni stock futuro.
2. `components/checkout/checkout-content.tsx` obtiene settings públicos, métodos disponibles y cotizaciones. El formulario tiene su propio enum. `CheckoutSchema` valida nuevamente en servidor.
3. `app/api/payments/checkout/route.ts` autentica opcionalmente al comprador, aplica límites por usuario/sesión/IP y `assertShopperSession`, y llama `prepareCheckout`.
4. `prepareCheckout` carga carrito/productos, valida disponibilidad y vendedores, recalcula precios vivos (`:604`), envío, recogida, cupón y moneda. Puede rechazar cambios de precio para nueva aceptación. Totales no se aceptan libremente desde el navegador.
5. `calculateCheckoutTotals` en `lib/catalog/discounts.ts` redondea por moneda: subtotal menos descuento de mercancía, envío menos descuento de envío; impuesto = subtotal descontado × taxRate; total = mercancía descontada + envío descontado + impuesto. `prepareCheckout.ts:956` añade derechos aduaneros cuando corresponden. No es un motor universal de ITBIS por clasificación fiscal: no asumir 18% fijo ni igualdad automática con DGII.
6. Se separa saldo de preventa y crédito de tienda (`prepare-checkout.ts:991`); `paymentDueNow` puede ser menor que `Order.total`. El campo ITBIS futuro necesita política explícita para pagos parciales. Primera versión AZUL propuesta limita estos casos.
7. Se despacha por método; el navegador recibe URL alojada, datos SDK o indicador de polling. Stripe dispone también de PaymentIntent. COD llama `placeCodOrder`; crédito total liquida sin pasarela.

```mermaid
flowchart TD
  A[Agregar producto] --> B[Cart por usuario o sesión]
  B --> C[Checkout y métodos públicos]
  C --> D[CheckoutSchema y prepareCheckout]
  D --> E[Precio vivo cupón envío impuesto moneda]
  E --> F{Método}
  F -->|COD| G[Stock y creación pedido pendiente de cobro]
  F -->|Crédito total| H[Pedido pagado y settlement]
  F -->|Pasarela| I[Inicio específico]
  I --> J{Flujo del proveedor y rollout}
  J --> K[Pedido pendiente legado]
  J --> L[CheckoutAttempt con snapshot y hold]
  J --> M[Stripe captura antes de crear pedido]
  K --> N[Pago externo o SDK]
  L --> N
  M --> N
  N --> O[Retorno o notificación específica]
  O --> P[Verificación y finalizador]
  P --> Q[Transacción stock auditoría carrito notificaciones]
```

## Confirmación, errores y reintentos

`finalizeCapturedOrder` (`lib/payments/finalize-order.ts:357`) localiza por referencia y ámbito, rechaza incoherencias, maneja cancelaciones tardías y llama el verificador del proveedor. Una actualización condicional (`:414`) cambia pago y logística; únicamente su ganador ejecuta `settleCapturedOrder` (`:702`). Este registra charge/ledger, auditoría, disponibilidad, reservas, cupones, perfiles, carrito y notificaciones. Los efectos no forman una sola transacción con el cobro remoto.

`finalizeCapturedAttempt` (`finalize-attempt.ts:88`) busca intento primero y luego pedido legado, sin depender del flag actual; reclama lease, verifica, crea un pedido desde snapshot y liquida. `Order.checkoutAttemptId` tiene índice único parcial (`models/order.model.ts:1809`). Existe detección de promoción interrumpida y alerta al administrador (`finalize-attempt.ts:195`), pero no se debe confundir una alerta con recuperación automática completa.

`success-content.tsx` verifica referencias en endpoints del proveedor; el mero retorno a una pantalla success no debe convertirse en prueba nueva de pago. Razorpay usa POST de retorno y redirección 303 a página local; la siguiente verificación recupera cookies que un POST cross-site puede omitir (`lib/payments/razorpay-callback.ts`). Para AZUL se necesita guardar y verificar respuesta en backend, sin depender de que el comprador vuelva.

Los iniciadores como `startPaystackCheckout` reutilizan intento/referencia cuando coincide fingerprint. Si cambia carrito, existen supersession y expiración (`lib/checkout/superseded-orders.ts`, `checkout-attempt-store.ts`). `checkout-expiry.ts` diferencia paid/unpaid/unknown: timeout no demuestra impago. ioTec/MTN/Orange tienen rutas propias; no todos usan el mismo ledger de eventos.

## Estados reales

| Concepto | Representación actual | Restricción de diseño AZUL |
|---|---|---|
| Pending | paymentStatus pending; intento open; transacción pending | No habilita fulfillment |
| Processing | Order.status processing es logístico; intento finalizing es trabajo en curso | No usar processing logístico como resultado bancario |
| Paid | paid o partially_paid; transacción succeeded | Solo evidencia autenticada y monto/moneda/referencia coincidentes |
| Failed | transacción failed, tries.lastFailureCode | No existe PAYMENT_STATUS.FAILED |
| Cancelled | Order.status cancelled; transacción cancelled; intento puede cerrarse | Cancelación del navegador no demuestra cancelación financiera |
| Refunded | refunded/partially_refunded; tipo refund | Confirmar si movimiento remoto o registro manual |
| Unknown | Resultado interno de probes; no enum genérico en Order/PaymentTransaction | Conservar pending y añadir estado operativo de reconciliación futuro |
| Expired | paymentStatus expired; intento expired | Solo tras evidencia suficiente, no por reloj únicamente |

Logística: `preordered`, `pending`, `processing`, `shipped`, `delivered`, `cancelled`. Finanzas: `pending`, `paid`, `partially_paid`, `refunded`, `partially_refunded`, `expired` (`config/app.config.ts:78,115`). Intentos: `open`, `finalizing`, `completed`, `superseded`, `expired`. Son tres ciclos distintos.

## Inventario

La premisa de descontar siempre al crear pedido no es universal. COD descuenta antes de crear y compensa si la persistencia falla (`place-cod-order.ts:143,213`). Los pagos con reserva previa no deben descontar de nuevo: `settleCapturedOrder` comprueba flags de todas las consignaciones vivas (`:759`). Otros flujos descuentan después de captura; pueden detectar falta de stock entonces y cancelar/reembolsar, incluso parcialmente por vendedor.

Los intentos reservan mercancía estándar por 15 minutos por defecto (`attempt-stock-hold.ts:38,86`). Preventas usan cupos/reservas propios. La reserva expira independientemente del resultado financiero; se transfiere al pedido si sigue disponible. No es una garantía indefinida durante la página de pagos.

```mermaid
flowchart TD
  A[Intento abierto] --> B[Descontar stock y guardar hold]
  B --> C{Evento posterior}
  C -->|Pago validado| D[Claim de promoción]
  D --> E{Hold todavía disponible}
  E -->|Sí| F[Transferir al pedido y flags]
  E -->|No| G[Intentar obtener stock actual]
  G -->|Disponible| F
  G -->|Agotado| H[Cancelar parte o todo y gestionar refund]
  C -->|Vence hold| I[Claim releasedAt]
  I --> J[Restituir unidades]
  J --> K[Intento puede seguir pendiente]
```

`decrementSingleLine` usa condiciones atómicas por producto; `decrementInventory` compensa líneas aplicadas cuando otra falla (`inventory.ts:603`). No garantiza atomicidad de todo carrito/pedido/pago; además existe venta sin stock configurada. `restoreOrderInventory` reclama consignaciones para evitar doble restitución. `releaseAttemptStock` marca releasedAt **antes** de restituir: si falla, deja log y no reintenta (`:151`); riesgo High documentado en seguridad. Un callback duplicado normalmente se corta antes de stock; una caída entre escrituras requiere recuperación, no volver a ejecutar settlement a ciegas.

Rechazo o abandono no implica automáticamente cancelar pedido ni liberar toda reserva en ese instante. Depende del estado, del hold y del cron. Pago tardío tras liberación requiere stock nuevo o devolución pendiente de confirmación.

## Fiscal

No se encontró llamada de pagos/pedidos a `prepareFiscalDraft` o `requestFiscalIssuance` que emita automáticamente e-CF. El evento explícito actual es una acción administrativa: POST `app/api/admin/fiscal/cases/route.ts` → `prepareCase`; comandos posteriores registran evidencia del Facturador Gratuito DGII. `requestFiscalIssuance` continúa bloqueado (`services/issuance.ts:65`). La factura PDF comercial aclara que no es e-CF (`lib/orders/order-invoice.ts:136`).

`buildOrderSnapshot` exige DOP, pedido no cancelado, clasificación de líneas/envío y coincidencia de impuesto y total; no exige simplemente que paymentStatus sea paid (`manual/snapshot.ts:19`). Hay unicidad emisor+pedido en FiscalCase, emisor+eNCF en OfficialClaim y ambiente+emisor+operationKey en FiscalInvoice. Reembolsar dinero no crea por sí mismo nota de crédito: validar documento original, proceso manual y política fiscal aparte. AZUL debe preservar este desacoplamiento y no alterar snapshots fiscales ya preparados.
