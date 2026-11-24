# IMP-PAY-001 — Estrategia QA

## Infraestructura constatada

`package.json` declara Playwright, `test:e2e`, `test:e2e:fiscal`, `test:fiscal` y `test:fiscal:integration`. `playwright.config.ts` apunta a `e2e/dev`, un worker, setup y servidor local; el setup/servidor puede usar MongoDB. `playwright.fiscal.config.ts` usa `e2e/fiscal`, identidad sintética y traces off. Existen `tests/fiscal/*.test.ts`, pruebas de auth/aislamiento y runner `scripts/test-fiscal.mjs`. No se identificó una suite dedicada AZUL ni pruebas HPP ejecutadas. No se instaló ni ejecutó framework durante auditoría.

Unit prueba funciones puras; Integration comprueba DB/servicios y concurrencia; API valida rutas; E2E Playwright ejercita navegador; Security prueba controles; Manual cubre procesador/certificación. P0: obligatorio antes de cobros; P1: obligatorio antes de PROD; P2: ampliación. Todos los casos de pago empiezan con mock; solo los marcados Sandbox requieren credenciales.

## Matriz de escenarios

| Caso | Prioridad | Nivel | Oráculo de aceptación | Dependencia |
|---|---|---|---|---|
| Aprobado | P0 | Integration, API, E2E Playwright | Un pedido, un charge, stock una vez, monto/moneda idénticos | Mock; repetir Sandbox |
| Rechazado | P0 | API, E2E Playwright | Sin paid; rechazo normalizado; posibilidad de retry controlado | Mock/Sandbox |
| Cancelado por cliente | P0 | API, E2E Playwright | No supone impago bancario; hold/cierre según evidencia | Mock/Sandbox |
| Firma inválida | P0 | Unit, API, Security | Rechazo sin mutar pago, stock o fiscal | Vectores oficiales para aceptación final |
| Codificación y campos vacíos/duplicados | P0 | Unit, Security | Serialización exacta, parse ambiguo rechazado, comparación segura | Contrato/vectores |
| Manipulación monto | P0 | API, Security | Ignora totales cliente; mismatch callback no acredita | Mock |
| Moneda incorrecta/cambiada en tienda | P0 | Unit, Integration, Security | Verifica moneda snapshot; no moneda mutable actual | Mock |
| Pedido/intento inexistente | P0 | API, Security | No crea venta desde respuesta huérfana; alerta controlada | Mock |
| Callback duplicado concurrente | P0 | Integration, API | Una transición, una promoción, un movimiento stock/ledger | MongoDB QA aislada |
| Fuera de orden: decline después de paid | P0 | Integration | No degrada pago; conserva evento | Mock |
| Segundo cobro distinto mismo pedido | P0 | Integration | No ocultarlo como replay; anomalía y resolución financiera | Mock |
| Resultado unknown | P0 | Integration, E2E Playwright | Sigue pendiente, sin nuevo cobro automático, reconciliación visible | Mock |
| Timeout inicio/consulta | P0 | Integration, API | No failover con doble cobro; backoff y estado durable | Mock |
| Retry mismo carrito | P0 | Integration, E2E Playwright | Reutiliza referencia segura; sin duplicar pedido/reserva | Mock |
| Cambio de carrito durante HPP | P0 | Integration, E2E Playwright | Snapshot anterior preservado; intento superseded; pago tardío gestionado | Mock |
| Credenciales inválidas | P0 | API, Manual | Error seguro sin secreto; no paid | Mock/Sandbox |
| Proveedor desactivado | P0 | API, E2E Playwright | No aparece ni inicia; pagos en curso todavía reconciliables | Mock |
| Usuario no admin | P0 | API, Security | 401/403 en GET/PUT de config; sin lectura de secretos | Cuenta sintética |
| CSRF y redirect malicioso | P0 | API, Security | Inicio/admin protegidos; retorno externo válido permitido; destinos fijos | Mock |
| Lectura de otro comprador/invitado | P0 | API, Security | Sin IDOR ni PII; token/ownership validado | Mock |
| Secreto en HTML/API/log/traza | P0 | Security | Auth Key nunca serializada, ni hint; logs allowlist | Secreto sintético canario |
| Stock descontado dos veces | P0 | Integration | Reserva transferida no se vuelve a descontar | MongoDB QA |
| Restitución duplicada/fallida | P0 | Integration | Recuperación ejecuta movimiento pendiente una sola vez | Fallos inyectados |
| Última unidad concurrente | P0 | Integration | Política de stock respetada; no paid sin resolución si agotado | QA, oversell desactivado |
| Abandono/cierre navegador | P0 | Integration, E2E Playwright | Reconciliación no depende de UI; hold libera por política | Mock; validar Sandbox |
| Caída después de paid y antes de stock/ledger | P0 | Integration | Recupera efectos sin cobrar o descontar dos veces | Fallos inyectados |
| Lease vence con worker antiguo vivo | P0 | Integration | Fencing impide escritura tardía del antiguo | Mock/DB |
| Pago tardío tras cancelar o vencer reserva | P0 | Integration | No resucita pedido cancelado; stock o devolución real trazable | Mock |
| Emisión fiscal duplicada | P0 | Integration, API | N callbacks no crean expedientes ni emiten e-CF; unicidad fiscal intacta | QA fiscal sintética |
| Impuesto/descuento/envío/redondeo | P0 | Unit, Integration | Snapshot comercial y HPP coinciden; incompatibilidad fiscal se detecta | Política aprobada |
| Separación DEV/QA/PROD | P0 | API, Security, Manual | Mock/credencial/merchant cruzado rechazados; PROD cerrado sin certificación | Config sintética + revisión despliegue |
| Regresión proveedores existentes | P1 | Integration, E2E Playwright | Stripe intent/hosted, PayPal capture, Razorpay callback, Paystack, Pesapal, ioTec, Orange, MTN mantienen contratos | Mocks propios |
| Regresión COD | P0 | Integration, E2E Playwright | Pedido pendiente de cobro, stock una vez, compensación de fallo y cancelación | Mock/DB |
| Refund parcial/total/manual | P1 | Integration, Manual | Estado financiero refleja movimiento confirmado; no NC automática | Contrato Sandbox o procedimiento |
| Regresión preventas/crédito/móvil | P1 | API, Integration | AZUL no anunciado en capacidad no soportada; otros métodos intactos | Contratos actuales |
| Locales, accesibilidad, volver/recargar | P1 | E2E Playwright | Mensajes coherentes, foco, botón alternativo POST, no doble envío | Mock |
| Liquidación y conciliación bancaria | P1 | Manual | Bruto/comisión/neto y referencias reconciliables | AZUL/banco |

## Automatización propuesta

Playwright puede mantenerse en repositorio E2E independiente: fijar versión del contrato backend y URL QA, usar cuentas y catálogo sintéticos, setup/cleanup autorizado e idempotente por runId. Mantener pruebas Unit/Integration cerca del backend. Mock de HPP debe simular salto de origen, retorno POST sin cookies, callbacks repetidos y respuestas demoradas; un mock que solo navega a success no prueba el protocolo.

No automatizar entradas de tarjetas reales ni eludir controles de AZUL. Las pruebas Sandbox y certificación se ejecutan aparte con tarjetas oficiales, dominios aprobados y evidencia redactada. No guardar HAR, traces o capturas con claves/datos de tarjeta. El mock valida diseño, no sustituye certificación.

Salida QA: todos P0/P1 relevantes pasan, índices reales comprobados, recuperación demostrada, cero discrepancias de importe/stock, rollback que bloquea nuevos inicios conservando callbacks/reconciliación, y aceptación operativa de unknown/refund manual. No se reporta ningún escenario como aprobado en esta auditoría.
