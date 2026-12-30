/**
 * Pruebas de estructura XSD E31-E34 con XML y e-NCF SINTÉTICOS.
 * Signature es un MARCADOR: NO firma ni emite ningún comprobante.
 * Requiere Python 3 y lxml; no necesita Atlas, P12 o acceso DGII.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const python = process.env.FISCAL_XSD_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const validator = resolve('scripts/validate-ecf-xsd.py');

function makeXml(type, { reference = true, expiry = true, indicator = true, encfType = type } = {}) {
  const idExtra = type === '33' && expiry
    ? '<FechaVencimientoSecuencia>31-12-2026</FechaVencimientoSecuencia>'
    : type === '34' && indicator
      ? '<IndicadorNotaCredito>0</IndicadorNotaCredito>'
      : '';
  const info = reference
    ? '<InformacionReferencia><NCFModificado>E310000000001</NCFModificado><FechaNCFModificado>06-12-2026</FechaNCFModificado><CodigoModificacion>3</CodigoModificacion></InformacionReferencia>'
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?><ECF><Encabezado><Version>1.0</Version><IdDoc><TipoeCF>${type}</TipoeCF><eNCF>E${encfType}0000000001</eNCF>${idExtra}<IndicadorMontoGravado>0</IndicadorMontoGravado><TipoIngresos>01</TipoIngresos><TipoPago>1</TipoPago></IdDoc><Emisor><RNCEmisor>999999999</RNCEmisor><RazonSocialEmisor>EMISOR SINTETICO SIN VALOR FISCAL</RazonSocialEmisor><DireccionEmisor>CALLE FICTICIA 1</DireccionEmisor><FechaEmision>06-12-2026</FechaEmision></Emisor><Comprador><RNCComprador>888888888</RNCComprador><RazonSocialComprador>COMPRADOR SINTETICO</RazonSocialComprador></Comprador><Totales><MontoGravadoTotal>100.00</MontoGravadoTotal><MontoGravadoI1>100.00</MontoGravadoI1><ITBIS1>18</ITBIS1><TotalITBIS>18.00</TotalITBIS><TotalITBIS1>18.00</TotalITBIS1><MontoTotal>118.00</MontoTotal></Totales></Encabezado><DetallesItems><Item><NumeroLinea>1</NumeroLinea><IndicadorFacturacion>1</IndicadorFacturacion><NombreItem>ITEM SINTETICO</NombreItem><IndicadorBienoServicio>1</IndicadorBienoServicio><CantidadItem>1</CantidadItem><PrecioUnitarioItem>100.00</PrecioUnitarioItem><MontoItem>100.00</MontoItem></Item></DetallesItems>${info}<FechaHoraFirma>06-12-2026 13:14:00</FechaHoraFirma><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></ECF>`;
}
function check(xml) {
  return spawnSync(python, [validator, '--ecf-auto'], { input: xml, encoding: 'utf8', timeout: 15000 });
}

for (const type of ['31', '32', '33', '34']) {
  test(`H23-XSD: e-CF ${type} sintético corresponde a su esquema`, () => {
    const result = check(makeXml(type, { reference: type === '33' || type === '34' }));
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /H3_XSD_VALIDO/);
  });
}
for (const [name, type, opts] of [
  ['E33 sin factura modificada', '33', { reference: false }],
  ['E34 sin factura modificada', '34', { reference: false }],
  ['E33 sin vencimiento secuencia', '33', { expiry: false }],
  ['E34 sin indicador nota credito', '34', { indicator: false }],
  ['E34 con e-NCF E33', '34', { encfType: '33' }],
]) {
  test(`H23-XSD: rechazo ${name}`, () => {
    const result = check(makeXml(type, opts));
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 2, `Se aceptó un documento inválido: ${result.stdout}`);
  });
}
