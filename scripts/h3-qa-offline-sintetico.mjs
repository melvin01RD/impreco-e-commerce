/**
 * H3 QA offline, exclusivamente con emisor/certificado/e-NCF ficticios.
 * Sin MongoDB, sin red DGII, sin modificaciones a .env, sin datos de Corotos.
 * Requiere: node --require ./scripts/lib/finance-cli.cjs --import tsx scripts/h3-qa-offline-sintetico.mjs
 * No usar en produccion. Evidencias PDF/XML de PRUEBA en carpeta temporal del usuario.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, unlink, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const REQUIRED = 'SOLO_SINTETICO_SIN_DGII';
const REQUIRED_PACKAGES = ['tsx','server-only','node-forge','zod','@xmldom/xmldom','xml-crypto','@react-pdf/renderer','qrcode'];
const oldEnv = {};
function ensure(cond, msg){if(!cond)throw new Error(msg);}
function say(msg){console.log(`OK_H3 | ${msg}`);}
function currentDominicanTime(){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(v=>[v.type,v.value]));
 return {issuedOn:`${p.year}-${p.month}-${p.day}`,signedAt:`${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}:${p.second}`};
}
function setTemporaryEnv(key,value){oldEnv[key]=process.env[key];process.env[key]=value;}
function restoreEnv(){for(const [key,value] of Object.entries(oldEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
function fileHash(buffer){return createHash('sha256').update(buffer).digest('hex');}
function assertFixturePath(p){ensure(resolve(p).startsWith(resolve(tmpdir())+'\\')||resolve(p).startsWith(resolve(tmpdir())+'/'), 'H3_QA_RUTA_NO_TEMPORAL');}
function makeSnapshot(type){
 return {
  version:1,type,
  source:{kind:'order',id:`QA-H3-${type}-SIN-VENTA-REAL`,reference:`QA-H3-${type}`},
  issuer:{taxId:'999999999',legalName:'EMISOR SINTETICO DE PRUEBAS'},
  buyer:{taxId:'888888888',legalName:'COMPRADOR SINTETICO DE PRUEBAS'},
  currency:'DOP',
  lines:[{id:'qa-1',description:'SERVICIO DE PRUEBA H3',quantity:'1',unitPrice:'100.00',discount:'0.00',priceIncludesTax:false,
    treatment:'taxable',rate:'18',base:'100.00',tax:'18.00',total:'118.00',classificationReference:'QA-ITBIS18'}],
  totals:{base:'100.00',tax:'18.00',total:'118.00',nonBillable:'0.00'},
  ruleVersion:'h3-qa-sintetico-v1'
 };
}
function syntheticP12(forge,password){
 // Identidad inventada, cadena deliberadamente NO confiable fiscalmente.
 // No se usará certificado real. El firmador valida par criptográfico y vigencia, NO una CA de DGII.
 const keys=forge.pki.rsa.generateKeyPair(2048);
 const cert=forge.pki.createCertificate();
 cert.publicKey=keys.publicKey;
 cert.serialNumber='42';
 cert.validity.notBefore=new Date(Date.now()-60*60*1000);
 cert.validity.notAfter=new Date(Date.now()+60*60*1000);
 cert.setSubject([{name:'commonName',value:'Impreco QA Synthetic ECF'}]);
 cert.setIssuer([{name:'commonName',value:'Impreco QA Synthetic CA (not DGII)'}]);
 cert.sign(keys.privateKey,forge.md.sha256.create());
 const asn1=forge.pkcs12.toPkcs12Asn1(keys.privateKey,[cert],password,{algorithm:'3des'});
 return Buffer.from(forge.asn1.toDer(asn1).getBytes(),'binary');
}
async function main(){
 ensure(process.env.H3_OFFLINE_QA_CONFIRM===REQUIRED,'H3_QA_NO_CONFIRMADA: configure H3_OFFLINE_QA_CONFIRM=SOLO_SINTETICO_SIN_DGII');
 ensure(process.env.NODE_ENV!=='production','H3_QA_PRODUCCION_PROHIBIDA');
 ensure(process.cwd()===resolve(process.cwd()),'H3_QA_RUTA_INVALIDA');
 for(const dependency of REQUIRED_PACKAGES){try{require.resolve(dependency)}catch{throw new Error(`H3_QA_DEPENDENCIA_FALTANTE: ${dependency}`)}}
 const forge=(await import('node-forge')).default;
 const {serializeSnapshot}=await import('../lib/fiscal/core/snapshot.ts');
 const {buildSignedTestecfBundle}=await import('../lib/fiscal/issuance/signed-bundle.ts');
 const {readPrivateArtifact}=await import('../lib/fiscal/artifacts/private-store.ts');
 const {inspectTrustedSignedEcf}=await import('../lib/fiscal/representation/signed-ecf.ts');
 const {DOMParser}=await import('@xmldom/xmldom');
 const dir=await mkdtemp(join(tmpdir(),'impreco-h3-qa-'));
 assertFixturePath(dir);
 const certificatePath=join(dir,'synthetic-qa.p12');
 const privateDir=join(dir,'almacen-privado');
 const evidenceDir=join(dir,'EVIDENCIAS_SINTETICAS');
 const secret=randomBytes(25).toString('hex');
 await writeFile(certificatePath,syntheticP12(forge,secret),{mode:0o600});
 await mkdir(evidenceDir,{recursive:true,mode:0o700});
 setTemporaryEnv('NODE_ENV','development');
 setTemporaryEnv('FISCAL_DGII_TRANSMIT','false');
 setTemporaryEnv('FISCAL_DGII_NETWORK','false');
 setTemporaryEnv('FISCAL_H3_DOCUMENTS_ENABLED','true');
 setTemporaryEnv('FISCAL_DGII_P12_PATH',certificatePath);
 setTemporaryEnv('FISCAL_DGII_P12_PASSWORD',secret);
 setTemporaryEnv('FISCAL_PRIVATE_STORAGE_DIR',privateDir);
 const time=currentDominicanTime();
 const manifest={safety:'SOLO_QA_SINTETICO_SIN_VALIDEZ_FISCAL',dgiiNetwork:false,dgiiTransmit:false,createdAt:new Date().toISOString(),cases:[]};
 try{
  for(const type of ['E31','E32']){
   const snapshot=makeSnapshot(type);
   const sealed=serializeSnapshot(snapshot);
   const encf=`${type}0000009001`; // numero ficticio, sin rango ni autorizacion DGII
   const proof={environment:'testecf',type,issuerTaxId:'999999999',encf,snapshotHash:sealed.hash,state:'reserved'};
   const bundle=await buildSignedTestecfBundle(sealed.snapshot,proof,{...time,encf,issuerAddress:'CALLE FICTICIA 1',paymentType:'1'});
   ensure(bundle.state==='offline_signed_not_sent','H3_QA_ESTADO_INESPERADO');
   ensure(bundle.channel===(type==='E32'?'RFCE':'ECF'),'H3_QA_CANAL_ERRONEO');
   ensure(bundle.qrUrl.startsWith('https://')&&bundle.qrUrl.includes('/testecf/'),'H3_QA_QR_URL_ERRONEA');
   ensure(bundle.qrUrl.includes('999999999'),'H3_QA_QR_RNC_ERRONEO');
   ensure(bundle.qrUrl.includes(encf),'H3_QA_QR_ENCF_ERRONEO');
   const xml=await readPrivateArtifact(bundle.ecf.key);
   const pdf=await readPrivateArtifact(bundle.pdf.key);
   assert.equal(fileHash(xml),bundle.ecf.sha256);
   assert.equal(fileHash(pdf),bundle.pdf.sha256);
   assert.equal(pdf.subarray(0,5).toString('ascii'),'%PDF-');
   ensure(pdf.byteLength>1000,'H3_QA_PDF_VACIO');
   const inspected=inspectTrustedSignedEcf(xml.toString('utf8'),bundle.certificateFingerprint,sealed.snapshot);
   assert.equal(inspected.encf,encf);
   assert.equal(inspected.qrUrl,bundle.qrUrl);
   ensure(inspected.signedXmlSha256===bundle.ecf.sha256,'H3_QA_FIRMA_HASH_NO_CONCILIA');
   // Ningun dato alterado deberia superar XMLDSig.
   assert.throws(()=>inspectTrustedSignedEcf(xml.toString('utf8').replace('SERVICIO DE PRUEBA H3','SERVICIO ALTERADO'),bundle.certificateFingerprint,sealed.snapshot));
   let rfcePath=null;
   if(type==='E32'){
    ensure(!!bundle.rfce,'H3_QA_RFCE_FALTANTE');
    const rfce=await readPrivateArtifact(bundle.rfce.key);
    assert.equal(fileHash(rfce),bundle.rfce.sha256);
    const dom=new DOMParser().parseFromString(rfce.toString('utf8'),'application/xml');
    assert.equal(dom.documentElement.tagName,'RFCE');
    rfcePath=join(evidenceDir,'E32_RFCE_FIRMADO_SINTETICO.xml');
    await writeFile(rfcePath,rfce,{mode:0o600});
    say('RFCE E32 sintético firmado y XSD validado');
   }
   const xmlPath=join(evidenceDir,`${type}_ECF_FIRMADO_SINTETICO.xml`);
   const pdfPath=join(evidenceDir,`${type}_PDF_NO_EMITIDO.pdf`);
   await writeFile(xmlPath,xml,{mode:0o600});
   await writeFile(pdfPath,pdf,{mode:0o600});
   manifest.cases.push({type,encf,channel:bundle.channel,state:bundle.state,xmlSha256:bundle.ecf.sha256,
    pdfSha256:bundle.pdf.sha256,qrUrl:bundle.qrUrl,xmlPath,pdfPath,rfcePath});
   say(`${type} firmado, XMLDSig verificado, XSD validado, PDF creado, archivos privados leídos por hash`);
  }
  // Protección ante modificación maliciosa de un artefacto: lectura por hash debe fallar.
  const target=manifest.cases[0];
  const proofKey=`sha256/${target.pdfSha256.slice(0,2)}/${target.pdfSha256}.pdf`;
  const bytes=await readPrivateArtifact(proofKey);
  assert.ok(bytes.length>1000);
  const {writeFile:write}=await import('node:fs/promises');
  const corruptPath=join(privateDir,target.pdfSha256.slice(0,2),`${target.pdfSha256}.pdf`);
  await write(corruptPath,Buffer.concat([bytes,Buffer.from('qa-mutacion')]));
  await assert.rejects(readPrivateArtifact(proofKey),/H3_ALMACEN_CORRUPTO/);
  // Restauración solo en carpeta sintética, sin permisos para tocar repositorio ni BD.
  await write(corruptPath,bytes);
  say('Lectura de objeto privado detecta alteración de contenido');
  const report=join(evidenceDir,'RESULTADOS_H3_QA.json');
  await writeFile(report,JSON.stringify({...manifest,result:'H3_QA_OFFLINE_OK',note:'Ningún comprobante transmitido ni aceptado por DGII. QR del PDF debe escanearse manualmente.'},null,2),'utf8');
  console.log(`H3_QA_OFFLINE_OK: ${manifest.cases.length} e-CF firmados, 1 RFCE firmado, PDF E31/E32, hashes y privacidad`);
  console.log(`CARPETA_EVIDENCIAS_QA=${evidenceDir}`);
  console.log('ATENCION: Los QR apuntan a consulta TesteCF pero NO tienen aceptación DGII; no abrir como evidencia fiscal.');
  console.log('PENDIENTE: escanear ambos QR en los PDF, revisar contenido visual y verificar permisos del servidor real.');
 }finally{
  try{await unlink(certificatePath)}catch{}
  restoreEnv();
  // El folder de pruebas conserva solo XML/PDF sintéticos, nunca el P12 ni la clave.
 }
}
main().catch(err=>{console.error('H3_QA_OFFLINE_FAIL:',err instanceof Error?err.message:String(err));process.exitCode=1});
