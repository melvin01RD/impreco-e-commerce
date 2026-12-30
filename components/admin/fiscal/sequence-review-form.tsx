'use client';
import {useEffect,useState} from 'react';
import { useOfficePhrase } from "@/hooks/use-office-phrase";
type Gate={enabled:boolean;environment:'testecf'};
const iClass='w-full rounded-md border bg-background p-2 text-sm';
export function SequenceReviewForm(){
  const tp = useOfficePhrase();
 const [gate,setGate]=useState<Gate|null>(null);const [working,setWorking]=useState(false);
 const [message,setMessage]=useState('');const [issuerTaxId,setIssuerTaxId]=useState('');
 const [rangeId,setRangeId]=useState('');const [type,setType]=useState<'E31'|'E32'|'E33'|'E34'>('E32');
 const [auth,setAuth]=useState('');const [ownership,setOwnership]=useState('');const [reconciliation,setReconciliation]=useState('');
 const [history,setHistory]=useState('');const [source,setSource]=useState<'previous-system'|'dgii-confirmed'|'manual-evidence'>('previous-system');
 const [confirmIssuer,setConfirmIssuer]=useState(false);const [confirmRange,setConfirmRange]=useState(false);
 useEffect(()=>{let alive=true;fetch('/api/admin/fiscal/sequences/reviews',{cache:'no-store',credentials:'same-origin'}).then(r=>r.json()).then(r=>{if(alive)setGate(r.data??null)}).catch(()=>{if(alive)setGate(null)});return()=>{alive=false}},[]);
 async function submit(action:'issuerReview'|'importHistory'|'activateRange'){
  if(!gate?.enabled||working)return;
  setMessage('');setWorking(true);
  try{
   const shared={environment:'testecf',issuerTaxId:issuerTaxId.trim(),type,rangeId:rangeId.trim()};
   const input=action==='issuerReview'?{environment:'testecf',issuerTaxId:issuerTaxId.trim(),
     authorizationSha256:auth.trim().toLowerCase(),attestation:'CONFIRMO_EMISOR_AUTORIZADO_EN_DGII',officialVerificationCompleted:true}:
    action==='importHistory'?{...shared,source,evidenceSha256:reconciliation.trim().toLowerCase(),
     encfs:history.split(/[\n,;]+/).map(s=>s.trim().toUpperCase()).filter(Boolean)}:
    {...shared,authorizationSha256:auth.trim().toLowerCase(),ownershipSha256:ownership.trim().toLowerCase(),
      reconciliationSha256:reconciliation.trim().toLowerCase(),
      attestation:'CONFIRMO_CONCILIACION_COMPLETA_Y_AUTORIZACION_DGII',
      externalSystemsReviewed:true,dgiiRangeVerified:true,exclusiveOwnershipConfirmed:true};
   const response=await fetch('/api/admin/fiscal/sequences/reviews',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action,input})});
   const result=await response.json();if(!response.ok||result.success!==true)throw new Error(result.error||'No se confirmó el resultado');
   setMessage('Operación administrativa registrada. Pulsa Actualizar en el panel superior para ver el estado.');
  }catch(err){setMessage('No confirmado: '+(err instanceof Error?err.message:'error de validación')+'. Consulta el historial antes de repetir.')}
  finally{setWorking(false)}
 }
 return <section className="space-y-3 rounded-xl border bg-card p-4 md:p-6" aria-label="Revisión de rangos H1">
  <h2 className="text-lg font-semibold">H1-C/C-2 · Revisión de emisores, históricos y rangos</h2>
  <p className="text-sm text-muted-foreground">Exclusivamente TesteCF. La revisión es humana y documentada, no una certificación automática de DGII. Prohibido usar números ficticios en la base principal.</p>
  {!gate?.enabled?<p className="rounded-md border p-3 text-sm">Revisión deshabilitada. Requiere autorización y habilitación expresa en desarrollo. La emisión DGII permanece bloqueada.</p>:
  <div className="space-y-3">
   <div className="grid gap-3 sm:grid-cols-3">
    <label className="text-xs">RNC del emisor<input className={iClass} value={issuerTaxId} onChange={e=>setIssuerTaxId(e.target.value)} /></label>
    <label className="text-xs">{tp("Tipo")}<select className={iClass} value={type} onChange={e=>setType(e.target.value as typeof type)}>{(['E31','E32','E33','E34'] as const).map(v=><option key={v}>{v}</option>)}</select></label>
    <label className="text-xs">ID del rango (MongoDB)<input className={iClass} value={rangeId} onChange={e=>setRangeId(e.target.value)} /></label>
   </div>
   <label className="block text-xs">SHA-256 del documento de autorización<input className={iClass} value={auth} onChange={e=>setAuth(e.target.value)}/></label>
   <label className="block text-xs">{tp("SHA-256 de propiedad exclusiva")}<input className={iClass} value={ownership} onChange={e=>setOwnership(e.target.value)}/></label>
   <label className="block text-xs">SHA-256 de conciliación del histórico<input className={iClass} value={reconciliation} onChange={e=>setReconciliation(e.target.value)}/></label>
   <div className="rounded-md border p-3 space-y-2">
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmIssuer} onChange={e=>setConfirmIssuer(e.target.checked)}/> Confirmo que verifiqué los documentos oficiales del emisor y que soy revisor distinto del creador.</label>
    <button type="button" className="rounded border px-3 py-2 text-sm" disabled={!confirmIssuer||working} onClick={()=>void submit('issuerReview')}>Registrar revisión del emisor</button>
   </div>
   <div className="rounded-md border p-3 space-y-2">
    <label className="text-xs">Origen del histórico<select className={iClass} value={source} onChange={e=>setSource(e.target.value as typeof source)}><option value="previous-system">{tp("Odoo / sistema anterior")}</option><option value="dgii-confirmed">{tp("Confirmado DGII")}</option><option value="manual-evidence">{tp("Evidencia manual")}</option></select></label>
    <label className="block text-xs">e-NCF ya utilizados (uno por línea, máximo 500)<textarea className={iClass} rows={3} value={history} onChange={e=>setHistory(e.target.value)}/></label>
    <button type="button" className="rounded border px-3 py-2 text-sm" disabled={working||!history.trim()} onClick={()=>void submit('importHistory')}>Importar histórico revisado</button>
   </div>
   <div className="rounded-md border border-amber-500 p-3 space-y-2">
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmRange} onChange={e=>setConfirmRange(e.target.checked)}/> Revisé rango autorizado, vencimiento, propiedad exclusiva y todas las secuencias utilizadas en los sistemas anteriores.</label>
    <button type="button" className="rounded border px-3 py-2 text-sm" disabled={!confirmRange||working} onClick={()=>void submit('activateRange')}>{tp("Activar rango solo TesteCF")}</button>
   </div>
   {message&&<p role="status" className="text-sm">{message}</p>}
  </div>}
 </section>
}
