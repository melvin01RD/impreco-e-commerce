'use client';

import { useCallback, useEffect, useState } from 'react';
import { useOfficePhrase } from "@/hooks/use-office-phrase";

type Gate = { enabled:boolean; environment:'testecf'; activationEnabled:false; transmissionEnabled:false };
type Api<T> = { success:boolean; data?:T; error?:string };
type DraftResult = { id:string; replayed:boolean; kind:'issuer'|'range'; state?:string; status?:string };
type FiscalType = 'E31'|'E32'|'E33'|'E34';

const COMMON_INPUT='w-full rounded-md border bg-background p-2 text-sm';

async function postDraft(action:'issuerDraft'|'rangeDraft',input:Record<string,unknown>):Promise<DraftResult> {
  const response=await fetch('/api/admin/fiscal/sequences/drafts',{
    method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'content-type':'application/json'},body:JSON.stringify({action,input}),
  });
  const body=await response.json() as Api<DraftResult>;
  if (!response.ok || body.success!==true || !body.data) {
    throw new Error(body.error || 'No se pudo confirmar el registro; consulte el panel antes de reintentar.');
  }
  return body.data;
}

export function SequenceDraftForm(){
  const tp = useOfficePhrase();
  const [gate,setGate]=useState<Gate|null>(null);
  const [loading,setLoading]=useState(true);
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState('');
  const [failed,setFailed]=useState(false);
  const [issuerTaxId,setIssuerTaxId]=useState('');
  const [legalName,setLegalName]=useState('');
  const [issuerAuthorizationRef,setIssuerAuthorizationRef]=useState('');
  const [rangeIssuer,setRangeIssuer]=useState('');
  const [type,setType]=useState<FiscalType>('E32');
  const [startNumber,setStartNumber]=useState('');
  const [endNumber,setEndNumber]=useState('');
  const [validFrom,setValidFrom]=useState('');
  const [expiresOn,setExpiresOn]=useState('');
  const [authorizationRef,setAuthorizationRef]=useState('');
  const [evidenceHash,setEvidenceHash]=useState('');

  const refreshGate=useCallback(async()=>{
    setLoading(true);
    try {
      const response=await fetch('/api/admin/fiscal/sequences/drafts',{cache:'no-store',credentials:'same-origin'});
      const body=await response.json() as Api<Gate>;
      if(!response.ok || body.success!==true || !body.data)throw new Error('No se pudo leer la configuración');
      setGate(body.data);
    }catch{
      setGate(null);setFailed(true);setMessage('No se pudo verificar el permiso de registro de borradores.');
    }finally{setLoading(false);}
  },[]);
  useEffect(()=>{void refreshGate();},[refreshGate]);
  const notice=(ok:boolean,text:string)=>{setFailed(!ok);setMessage(text);};

  async function createIssuer(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(working||!gate?.enabled)return;
    setWorking(true);setMessage('');
    try{
      const data=await postDraft('issuerDraft',{
        environment:'testecf',issuerTaxId:issuerTaxId.trim(),legalName:legalName.trim(),
        ...(issuerAuthorizationRef.trim()?{authorizationReference:issuerAuthorizationRef.trim()}:{})
      });
      notice(true,data.replayed?'Emisor ya registrado; se recuperó el borrador.':'Emisor registrado solo como borrador.');
    }catch(e){notice(false,e instanceof Error?e.message:'No se pudo confirmar el alta.');}
    finally{setWorking(false);}
  }

  async function createRange(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(working||!gate?.enabled)return;
    if (!/^\d{1,10}$/.test(startNumber)||!/^\d{1,10}$/.test(endNumber)) {
      notice(false,'La numeración debe contener únicamente dígitos, sin separadores.');return;
    }
    setWorking(true);setMessage('');
    try{
      const data=await postDraft('rangeDraft',{
        environment:'testecf',issuerTaxId:rangeIssuer.trim(),type,
        startNumber:Number(startNumber),endNumber:Number(endNumber),
        validFrom:validFrom||null,expiresOn:expiresOn||null,
        authorizationReference:authorizationRef.trim(),authorizationEvidenceSha256:evidenceHash.trim().toLowerCase(),
      });
      notice(true,data.replayed?'Rango ya registrado; se recuperó el borrador.':'Rango registrado como borrador, no activo.');
    }catch(e){notice(false,e instanceof Error?e.message:'No se pudo confirmar el registro.');}
    finally{setWorking(false);}
  }

  async function hashLocalFile(file:File|undefined){
    if(!file)return;
    if(file.size>10*1024*1024){notice(false,'Archivo superior a 10 MB: calcule SHA-256 con Get-FileHash en PowerShell.');return;}
    try{
      const buffer=await file.arrayBuffer();
      const digest=await crypto.subtle.digest('SHA-256',buffer);
      setEvidenceHash(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));
      notice(true,'SHA-256 calculado en tu navegador. El archivo no se subió al servidor.');
    }catch{notice(false,'No fue posible calcular el hash localmente.');}
  }

  return <section className="space-y-4 rounded-xl border bg-card p-4 md:p-6" aria-label={tp("Registro seguro de borradores fiscales")}>
    <h2 className="text-lg font-semibold">{tp("H1-C/C · Registrar borradores fiscales")}</h2>
    <p className="text-sm text-muted-foreground">Solo TesteCF. Registrar NO autoriza ni activa un rango, NO reserva números y NO envía facturas a DGII.</p>
    {loading?<p role="status">Comprobando habilitación...</p>:gate?.enabled?
      <p className="rounded-md border p-3 text-sm">Registro de borradores habilitado en la base de desarrollo. Las evidencias deben proceder de fuentes autorizadas; el hash no valida su autenticidad.</p>:
      <p className="rounded-md border border-amber-500 p-3 text-sm">Registro deshabilitado. Para probar borradores en desarrollo configura FISCAL_H1C_DRAFTS_ENABLED=true en .env y reinicia pnpm dev. La transmisión DGII debe seguir desactivada.</p>}
    {message&&<p role="status" className={`rounded-md border p-3 text-sm ${failed?'border-amber-500':'border-green-500'}`}>{message}</p>}
    {gate?.enabled&&<div className="grid gap-6 lg:grid-cols-2">
      <form className="space-y-3 rounded-lg border p-4" onSubmit={e=>void createIssuer(e)}>
        <h3 className="font-semibold">1. Emisor · borrador</h3>
        <label className="block text-sm">RNC del emisor<input required pattern="[0-9]{9}|[0-9]{11}" inputMode="numeric" maxLength={11} className={COMMON_INPUT} value={issuerTaxId} onChange={e=>setIssuerTaxId(e.target.value)}/></label>
        <label className="block text-sm">Razón social<input required minLength={2} maxLength={200} className={COMMON_INPUT} value={legalName} onChange={e=>setLegalName(e.target.value)}/></label>
        <label className="block text-sm">Referencia de autorización, si existe<input minLength={8} maxLength={250} className={COMMON_INPUT} value={issuerAuthorizationRef} onChange={e=>setIssuerAuthorizationRef(e.target.value)}/></label>
        <button disabled={working} type="submit" className="rounded-md border bg-secondary px-4 py-2 text-sm disabled:opacity-50">Guardar emisor en borrador</button>
      </form>
      <form className="space-y-3 rounded-lg border p-4" onSubmit={e=>void createRange(e)}>
        <h3 className="font-semibold">{tp("2. Rango · borrador")}</h3>
        <label className="block text-sm">{tp("RNC ya registrado")}<input required pattern="[0-9]{9}|[0-9]{11}" inputMode="numeric" maxLength={11} className={COMMON_INPUT} value={rangeIssuer} onChange={e=>setRangeIssuer(e.target.value)}/></label>
        <label className="block text-sm">{tp("Tipo e-CF")}<select className={COMMON_INPUT} value={type} onChange={e=>setType(e.target.value as FiscalType)}>
          {(['E31','E32','E33','E34'] as const).map(v=><option key={v} value={v}>{v}</option>)}
        </select></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">{tp("Inicio")}<input required pattern="[0-9]{1,10}" inputMode="numeric" className={COMMON_INPUT} value={startNumber} onChange={e=>setStartNumber(e.target.value)}/></label>
          <label className="block text-sm">{tp("Fin")}<input required pattern="[0-9]{1,10}" inputMode="numeric" className={COMMON_INPUT} value={endNumber} onChange={e=>setEndNumber(e.target.value)}/></label>
          <label className="block text-sm">Válido desde<input type="date" className={COMMON_INPUT} value={validFrom} onChange={e=>setValidFrom(e.target.value)}/></label>
          <label className="block text-sm">Vence el<input type="date" className={COMMON_INPUT} value={expiresOn} onChange={e=>setExpiresOn(e.target.value)}/></label>
        </div>
        <label className="block text-sm">Referencia de autorización DGII<input required minLength={8} maxLength={250} className={COMMON_INPUT} value={authorizationRef} onChange={e=>setAuthorizationRef(e.target.value)}/></label>
        <label className="block text-sm">Documento de evidencia (solo cálculo local de hash)<input type="file" accept=".pdf,.xml,.txt,.json" className={COMMON_INPUT} onChange={e=>void hashLocalFile(e.currentTarget.files?.[0])}/></label>
        <label className="block text-sm">{tp("SHA-256 de la evidencia (64 caracteres)")}<input required pattern="[a-fA-F0-9]{64}" maxLength={64} className={COMMON_INPUT} value={evidenceHash} onChange={e=>setEvidenceHash(e.target.value)}/></label>
        <p className="text-xs text-muted-foreground">No inventes ni importes rangos de QA. El hash comprueba integridad de un archivo, no autorización oficial.</p>
        <button disabled={working} type="submit" className="rounded-md border bg-secondary px-4 py-2 text-sm disabled:opacity-50">Guardar rango en borrador</button>
      </form>
    </div>}
    <p className="text-xs text-muted-foreground">Después de guardar, pulsa «Actualizar» en el panel superior. Ningún registro en borrador se considera disponible para emitir.</p>
  </section>;
}
