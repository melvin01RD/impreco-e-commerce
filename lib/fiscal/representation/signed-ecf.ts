import 'server-only';
import {createHash,X509Certificate} from 'node:crypto';
import {DOMParser} from '@xmldom/xmldom';
import {SignedXml} from 'xml-crypto';
import {buildTestecfTimbre,assertTimbreMatchesSignedSnapshot} from './timbre-core.mjs';
import type {FiscalSnapshot} from '../core/snapshot';
const DS='http://www.w3.org/2000/09/xmldsig#';
function fail(code:string):never{throw new Error('H3_XML_'+code)}
type XmlElement=NonNullable<ReturnType<DOMParser['parseFromString']>['documentElement']>;
function child(el:XmlElement,name:string):XmlElement {
 const found=Array.from(el.childNodes).find(n=>n && n.nodeType===1&&(n as XmlElement).tagName===name) as XmlElement|undefined;
 if(!found)fail('CAMPO_FALTANTE_'+name);return found;
}
function path(el:XmlElement,names:string):string{
 const target=names.split('/').reduce((node,name)=>child(node,name),el);
 if(!target.textContent?.trim())fail('CAMPO_VACIO_'+names);
 return target.textContent.trim();
}
/** Verificación criptográfica; sin confiar en XML anidado/externo o certificado cualquiera.
 * El fingerprint del P12 configurado debe coincidir con el certificado que firmó.
 */
export function inspectTrustedSignedEcf(xml:string,expectedFingerprint:string,snapshot?:FiscalSnapshot){
 if(typeof xml!=='string'||Buffer.byteLength(xml,'utf8')>4*1024*1024||/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml))fail('ENTRADA_NO_PERMITIDA');
 if(!/^[A-F0-9]{64}$/.test(expectedFingerprint))fail('FINGERPRINT_REQUERIDO');
 let bad=false;
 const doc=new DOMParser({onError:()=>{bad=true}}).parseFromString(xml,'application/xml');
 const root=doc.documentElement as XmlElement|null;
 if(bad||!root||root.tagName!=='ECF'||root.namespaceURI||doc.getElementsByTagName('parsererror').length)fail('XML_INVALIDO');
 const sigs=doc.getElementsByTagNameNS(DS,'Signature');
 const certs=doc.getElementsByTagNameNS(DS,'X509Certificate');
 if(sigs.length!==1||certs.length!==1)fail('FIRMA_UNICA_REQUERIDA');
 const base64=certs.item(0)?.textContent?.replace(/\s/g,'')??'';
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)||base64.length<500)fail('CERTIFICADO_INVALIDO');
 let cert:X509Certificate;try{cert=new X509Certificate(Buffer.from(base64,'base64'))}catch{fail('CERTIFICADO_INVALIDO')}
 if(cert.fingerprint256.replace(/:/g,'').toUpperCase()!==expectedFingerprint)fail('CERTIFICADO_NO_CONFIABLE');
 const verifier=new SignedXml({publicCert:cert.toString()});
 try{verifier.loadSignature(sigs.item(0)! as unknown as Parameters<SignedXml['loadSignature']>[0]);
 if(!verifier.checkSignature(xml))fail('FIRMA_CRIPTOGRAFICA_INVALIDA');}
 catch{fail('FIRMA_CRIPTOGRAFICA_INVALIDA')}
 const signatureValue=sigs.item(0)!.getElementsByTagNameNS(DS,'SignatureValue').item(0)?.textContent?.replace(/\s/g,'')??'';
 if(!/^[A-Za-z0-9+/=]{50,}$/.test(signatureValue))fail('SIGNATURE_VALUE_INVALIDO');
 const encf=path(root,'Encabezado/IdDoc/eNCF');
 const issuerTaxId=path(root,'Encabezado/Emisor/RNCEmisor');
 const type=path(root,'Encabezado/IdDoc/TipoeCF');
 const total=path(root,'Encabezado/Totales/MontoTotal');
 const issuedOn=path(root,'Encabezado/Emisor/FechaEmision');
 const signedAt=path(root,'FechaHoraFirma');
 let buyerTaxId='';try{buyerTaxId=path(root,'Encabezado/Comprador/RNCComprador')}catch{buyerTaxId=''}
 if(`E${type}`!==encf.slice(0,3))fail('TIPO_NO_COINCIDE');
 const attributes={environment:'testecf',encf,issuerTaxId,buyerTaxId,total,issuedOn,signedAt,securityCode:signatureValue.slice(0,6)};
 const timbre=buildTestecfTimbre(attributes);
 if(snapshot)assertTimbreMatchesSignedSnapshot({...attributes},snapshot,encf);
 return Object.freeze({...attributes,qrUrl:timbre.url,channel:timbre.channel,
  certificateFingerprint:expectedFingerprint,signedXmlSha256:createHash('sha256').update(xml,'utf8').digest('hex')});
}
