# H3 — Cierre técnico offline y criterios de aceptación

El alcance termina en preparar, firmar, validar localmente y resguardar artefactos E31/E32, incluido RFCE donde aplica. El PDF y el QR derivan del contenido firmado; no alteran el XML. La descarga es administrativa y el almacenamiento privado comprueba la integridad de los bytes. H3 no transmite ni cambia el documento a aceptado.

## Validación reproducible y pendientes

- Ejecutar `pnpm test:fiscal` con Python y lxml para comprobar XSD localmente. Usar fixtures y certificados sintéticos; un XSD aprobado no sustituye la verificación de la firma.
- En el entorno objetivo, revisar visualmente importes, detalle extenso y paginación del PDF y decodificar el QR offline, sin abrir su destino.
- Comprobar ACL de Windows, integridad en escritura, descarga y restauración y denegación de acceso sin sesión o rol. El directorio privado debe estar fuera del árbol de la aplicación.
- En QA aislado, comprobar coherencia de factura, reserva, evento y referencias tras fallos y confirmar la outbox bloqueada con cero intentos.
- La aceptación operativa con certificado autorizado es una validación separada y no se ejecuta en esta entrega.

Para alcance y dependencias, ver [entrega H1–H3](H1-H3-RESULTADOS-Y-PENDIENTES.md).
