import 'server-only';
import { connectDB } from '@/lib/db';
import { buildSequenceDashboard } from './admin-dashboard.mjs';

function todayInDominicanRepublic() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit',
  }).formatToParts(new Date());
  const p=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/**
 * Solo consulta colecciones (driver MongoDB). No importa modelos Mongoose nuevos,
 * no inicializa índices, no escribe y no proporciona endpoints de mutación.
 * GET lee la BD activa configurada en .env, NUNCA la base H1B_QA_DB automáticamente.
 */
export async function readFiscalSequenceDashboard() {
  const connection = await connectDB();
  const db=connection.connection.db;
  if (!db) throw new Error('H1C_SIN_BASE_DE_DATOS');
  const filter={environment:'testecf'};
  const [issuers,ranges,controls,reservationCounts,externalHistoryCount]=await Promise.all([
    db.collection('fiscalissuers').find(filter,{
      projection:{_id:1,environment:1,issuerTaxId:1,legalName:1,status:1},
    }).sort({issuerTaxId:1}).limit(101).toArray(),
    db.collection('fiscalsequenceranges').find(filter,{
      projection:{_id:1,environment:1,issuerTaxId:1,type:1,state:1,startNumber:1,
        endNumber:1,nextNumber:1,validFrom:1,expiresOn:1,authorizationReference:1,
        authorizationVerified:1,exclusiveOwnershipVerified:1,reconciled:1,reviewedAt:1,reviewedBy:1},
    }).sort({issuerTaxId:1,type:1,startNumber:1}).limit(201).toArray(),
    db.collection('fiscalsequencecontrols').find(filter,{
      projection:{_id:0,environment:1,issuerTaxId:1,type:1,state:1},
    }).limit(201).toArray(),
    db.collection('fiscalsequencereservations').aggregate<{_id:unknown;count:number}>([
      {$match:filter},{$group:{_id:'$rangeId',count:{$sum:1}}},{$limit:501},
    ]).toArray(),
    db.collection('fiscalsequencehistories').countDocuments(filter),
  ]);
  // Si el conjunto quedó truncado, este informe no debe asumirse completo.
  const truncated = issuers.length>100||ranges.length>200||controls.length>200||reservationCounts.length>500;
  return buildSequenceDashboard({
    issuers:issuers.slice(0,100),ranges:ranges.slice(0,200),controls:controls.slice(0,200),
    reservationCounts:reservationCounts.slice(0,500),externalHistoryCount,
    todayIso:todayInDominicanRepublic(),truncated,
  });
}
