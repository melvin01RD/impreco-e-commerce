import {withApi} from '@/lib/api/handler';
import {errorResponse} from '@/lib/api/response';
import {FiscalInvoice} from '@/models/fiscal-invoice.model';
import {FiscalOutbox} from '@/models/fiscal-outbox.model';
import {FiscalSequenceReservation} from '@/models/fiscal-sequence-reservation.model';
import {readPrivateArtifact} from '@/lib/fiscal/artifacts/private-store';

export const runtime='nodejs';
export const dynamic='force-dynamic';

/**
 * Descarga autenticada SOLO para administradores durante TesteCF offline.
 * El cliente solo aporta el ID de la factura y el tipo de objeto; jamás una
 * ruta del sistema de archivos, objeto arbitrario o clave SHA256.
 * Esta ruta no crea enlaces públicos ni modifica estados fiscales.
 */
export const GET=withApi<{id:string;kind:string}>({auth:'admin',rateLimit:{action:'admin:fiscal:artifacts:read',preset:'moderate'}},
 async ({params})=>{
  if(process.env.NODE_ENV!=='development'||process.env.FISCAL_H3_DOCUMENTS_ENABLED!=='true'||
     process.env.FISCAL_DGII_TRANSMIT!=='false'||process.env.FISCAL_DGII_NETWORK==='true')
   return errorResponse('H3_DESCARGA_DESHABILITADA',503);
  if(!/^[a-f0-9]{24}$/i.test(params.id)||!['ecf','rfce','pdf'].includes(params.kind))
   return errorResponse('H3_DOCUMENTO_NO_ENCONTRADO',404);
  const invoice=await FiscalInvoice.findById(params.id)
   .select('+xmlObjectKey +printObjectKey +rfceObjectKey').lean();
  if(!invoice||invoice.environment!=='sandbox'||invoice.transmission!=='prepared'||
     invoice.fiscalStatus!=='unverified'||!invoice.encf||!['E31','E32'].includes(invoice.type))
   return errorResponse('H3_DOCUMENTO_NO_ENCONTRADO',404);
  if(params.kind==='rfce'&&invoice.type!=='E32')return errorResponse('H3_DOCUMENTO_NO_ENCONTRADO',404);
  const [reservation,outbox]=await Promise.all([
   FiscalSequenceReservation.findOne({invoiceId:invoice._id}).lean(),
   FiscalOutbox.findOne({invoiceId:invoice._id}).lean(),
  ]);
  if(!reservation||reservation.environment!=='testecf'||reservation.state!=='signed'||
     reservation.encf!==invoice.encf||reservation.issuerTaxId!==invoice.issuerTaxId||
     !reservation.signedXmlSha256||outbox?.status!=='blocked'||outbox.attempts!==0)
   return errorResponse('H3_DOCUMENTO_NO_ENCONTRADO',404);
  const key=params.kind==='ecf'?invoice.xmlObjectKey:
    params.kind==='rfce'?invoice.rfceObjectKey:invoice.printObjectKey;
  if(!key)return errorResponse('H3_DOCUMENTO_NO_ENCONTRADO',404);
  // La firma guardada por H1 debe apuntar al XML ECF que se descargará.
  if(!invoice.xmlObjectKey?.endsWith(`${reservation.signedXmlSha256}.xml`))
   return errorResponse('H3_INTEGRIDAD_NO_CONFIRMADA',409);
  try{
   const bytes=await readPrivateArtifact(key);
   const pdf=params.kind==='pdf';const ext=pdf?'pdf':'xml';
   const filename=`QA_${invoice.encf}_${params.kind.toUpperCase()}.${ext}`;
   return new Response(new Uint8Array(bytes),{
    status:200,headers:{
     'Content-Type':pdf?'application/pdf':'application/xml; charset=utf-8',
     'Content-Disposition':`attachment; filename="${filename}"`,
     'Cache-Control':'private, no-store, max-age=0',
     'X-Content-Type-Options':'nosniff',
     'Referrer-Policy':'no-referrer',
     'Content-Security-Policy':"default-src 'none'; sandbox",
    },
   });
  }catch{return errorResponse('H3_DESCARGA_NO_DISPONIBLE',503);}
 });
