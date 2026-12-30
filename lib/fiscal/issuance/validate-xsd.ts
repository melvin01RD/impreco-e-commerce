import 'server-only';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
const XSD_DIR=join(process.cwd(),'resources','dgii','xsd');
/** Ejecuta lxml Python en un proceso sin shell; si no está disponible, NO permite firma. */
export async function assertDgiiXsd(xml:string,kind:'ECF'|'RFCE'){
 if(typeof xml!=='string'||Buffer.byteLength(xml,'utf8')>4*1024*1024)throw new Error('H3_XSD_TAMANO_INVALIDO');
 const xsd=kind==='ECF'?'--ecf-auto':join(XSD_DIR,'rfce-v1.0-libxml2-compat.xsd');
 const python=process.env.FISCAL_XSD_PYTHON||'python';
 await new Promise<void>((resolve,reject)=>{
  const proc=spawn(python,[join(process.cwd(),'scripts','validate-ecf-xsd.py'),xsd],{shell:false,stdio:['pipe','pipe','pipe'],windowsHide:true});
  let err='';let out='';
  proc.stderr.setEncoding('utf8');proc.stderr.on('data',(s:string)=>{err+=s.slice(0,400)});
  proc.stdout.setEncoding('utf8');proc.stdout.on('data',(s:string)=>{out+=s.slice(0,100)});
  proc.on('error',()=>reject(new Error('H3_XSD_VALIDATOR_NO_DISPONIBLE')));
  proc.on('close',code=>code===0 && out.includes('H3_XSD_VALIDO')?resolve():reject(new Error('H3_XSD_NO_CONFORME '+err.slice(0,250))));
  proc.stdin.on('error',()=>{});proc.stdin.end(xml,'utf8');
 });
}
/** El XSD eCF requiere Signature; el marcador solo prueba la gramática PRE-firma.
 * Siempre se valida de nuevo el XML firmado real, de forma obligatoria. */
export async function assertUnsignedEcfGrammar(xml:string){
 if(!/<ECF>/.test(xml)||!/<\/ECF>\s*$/.test(xml))throw new Error('H3_XML_PRE_FIRMA_INCORRECTO');
 await assertDgiiXsd(xml.replace(/<\/ECF>\s*$/,'<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></ECF>'),'ECF');
}
