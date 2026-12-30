# Entrega H1–H3

Base técnica para validación offline. No equivale a aceptación operativa, certificación DGII ni aprobación para transmitir. El [flujo manual vigente](../README.md) se mantiene independiente.

| Hito | Alcance | Validación pendiente |
| --- | --- | --- |
| H1 — Emisores, rangos y reservas | Borradores y revisión de emisores, históricos y rangos; controles de identidad, vigencia, solapamiento, unicidad y reserva transaccional. Una revisión interna no verifica autorización DGII. | Índices, concurrencia multiproceso, idempotencia, recuperación de resultado incierto y permisos con sesiones separadas en QA aislado. |
| H2 — Documentos de ventas | Construcción offline de XML E31/E32 para un subconjunto estricto en DOP a partir del snapshot fiscal. E31 usa e-CF completo; E32 por debajo de RD$250,000 incluye RFCE y desde ese monto usa e-CF completo sin RFCE. E33/E34: esquemas y validación local, sin flujo de notas. | Ampliar cobertura de montos, impuestos, datos del comprador y casos no soportados; contrastar reglas DGII aplicables. |
| H3 — Firma y artefactos | Preparación, firma local, validación XSD, timbre, QR, PDF y resguardo privado. | Ver [cierre técnico y criterios H3](H3-CIERRE-Y-CRITERIOS.md). |
| H4 — Transmisión | No integrado. La existencia de un cliente piloto o una outbox bloqueada no implica emisión. | Trabajo futuro separado: intentos durables, recuperación de resultados inciertos, conciliación y pruebas simuladas que eviten duplicar envíos. |

## Invariantes

- Pedido, expediente manual, documento fiscal y transmisión tienen identidades y estados separados.
- La numeración usa rangos controlados e identidad por emisor, ambiente, tipo y e-NCF; no depende del navegador ni de un contador de sucursal. Una reserva firmada o de resultado incierto no se devuelve automáticamente al rango.
- Los artefactos conservan los bytes firmados y la representación deriva de su contenido. Una respuesta HTTP exitosa, un TrackId y una aceptación fiscal no son equivalentes.
- Las pruebas del origen no sustituyen las del destino. Registrar comandos, códigos de salida y casos no ejecutados sin adjuntar datos reales.
