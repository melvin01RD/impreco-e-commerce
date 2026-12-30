# Piloto DGII TesteCF y consola fiscal

La consola administrativa (`/admin/fiscal`, con prefijo de idioma) separa el [Facturador Gratuito](README.md) de la precertificación. El expediente manual conserva su snapshot, captura de evidencia, conciliación humana e historial.

- **Emisores y secuencias:** estado de emisores, cobertura, borradores y revisión. Aprobar una revisión interna no demuestra autorización DGII ni emite.
- **Integración directa — TesteCF:** diagnóstico, autenticación y consulta RFCE. Las pruebas usan respuestas simuladas. Mantener `FISCAL_DGII_PILOT`, `FISCAL_DGII_NETWORK` y `FISCAL_DGII_TRANSMIT` en `false` durante la validación.
- **Vinculación:** anota localmente una aceptación explícita de TesteCF con identidad coincidente y E32 firmado. No crea ni envía otro comprobante, no cambia el estado del flujo manual y no reemplaza su conciliación.

## Registro histórico no verificado

La documentación de origen menciona un E32 reportado como aceptado en TesteCF. Este resultado no se verificó de forma independiente. No se incluyen identificadores ni evidencia: no reenviar el documento ni reutilizar su e-NCF. El registro no demuestra certificación ni emisión en producción.

No cargar material real ni ejecutar operaciones contra DGII para validar esta entrega. H4 queda fuera del [alcance](entregas/H1-H3-RESULTADOS-Y-PENDIENTES.md).
