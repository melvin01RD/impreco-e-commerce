#!/usr/bin/env python3
"""Verificador XSD local: stdin, sin red ni DTD, fallo cerrado.
Uso explícito (RFCE): python scripts/validate-ecf-xsd.py ruta.xsd < xml
Uso e-CF seguro:      python scripts/validate-ecf-xsd.py --ecf-auto < xml
El modo e-CF selecciona el XSD desde TipoeCF y valida la identidad del eNCF.
"""
import sys, os, re
from pathlib import Path
try:
    from lxml import etree
except ImportError:
    print('H3_XSD_LXML_NO_DISPONIBLE', file=sys.stderr);sys.exit(3)
if len(sys.argv)!=2 or (sys.argv[1]!='--ecf-auto' and not os.path.isfile(sys.argv[1])):
    print('H3_XSD_RUTA_INVALIDA', file=sys.stderr);sys.exit(3)
SCHEMAS={
    '31':'ecf-v1.0-2025-10-16.xsd',
    '32':'ecf-v1.0-2025-10-16.xsd',
    '33':'ecf-33-v1.0-2026-04-01.xsd',
    '34':'ecf-34-v1.0-2026-04-01.xsd',
}

try:
    parser=etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False,huge_tree=False)
    raw=sys.stdin.buffer.read(4*1024*1024+1)
    if not raw or len(raw)>4*1024*1024 or b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():
        raise ValueError('XML_ENTRADA_NO_PERMITIDA')
    doc=etree.fromstring(raw,parser=parser)
    if sys.argv[1]=='--ecf-auto':
        # Los XSD dedicados no siempre restringen TipoeCF a su propio tipo.
        # Confirmar identidad aquí impide validar un E33 usando el esquema de E34.
        if doc.tag!='ECF': raise ValueError('H3_ECF_RAIZ_INVALIDA')
        tipo_nodes=doc.xpath('./Encabezado/IdDoc/TipoeCF')
        encf_nodes=doc.xpath('./Encabezado/IdDoc/eNCF')
        if len(tipo_nodes)!=1 or len(encf_nodes)!=1:
            raise ValueError('H3_ECF_IDENTIDAD_INCOMPLETA')
        tipo=tipo_nodes[0].text or ''
        encf=encf_nodes[0].text or ''
        if tipo not in SCHEMAS or not re.fullmatch(r'E'+tipo+r'[0-9]{10}',encf):
            raise ValueError('H3_ECF_TIPO_ENCF_NO_CONCILIA')
        xsd_path=Path(__file__).resolve().parent.parent/'resources'/'dgii'/'xsd'/SCHEMAS[tipo]
    else:
        xsd_path=Path(sys.argv[1])
    schema=etree.XMLSchema(etree.parse(str(xsd_path),parser=parser))
    if not schema.validate(doc):
        print('H3_XSD_RECHAZADO: '+str(schema.error_log.last_error)[:250],file=sys.stderr);sys.exit(2)
    print('H3_XSD_VALIDO')
except Exception as exc:
    print('H3_XSD_ERROR: '+str(exc)[:250],file=sys.stderr);sys.exit(2)
