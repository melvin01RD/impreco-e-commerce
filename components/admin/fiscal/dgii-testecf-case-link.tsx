"use client";
import { useEffect, useState, type FormEvent } from "react";
import { buttonStyle, fiscalRequest } from "./manual-workbench";
import { useOfficePhrase } from "@/hooks/use-office-phrase";

type Verified = { environment:"testecf"; issuerTaxId:string; encf:string; status:string;
  dgiiCode:string; sequenceUsed:boolean; verifiedAt:string; timbreUrl:string };

/** No altera ni concilia el expediente manual ni transmite comprobantes. */
export function DgiiTestecfCaseLink({ caseId, orderReference, eligible, onLinked }: {
  caseId:string; orderReference:string; eligible:boolean; onLinked?: (linked:boolean)=>void;
}) {
  const tp = useOfficePhrase();
  const api=`/api/admin/fiscal/cases/${caseId}/dgii-testecf-link`;
  const [linked,setLinked]=useState<Verified|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{ void fiscalRequest<Verified|null>(api).then(value=>{setLinked(value); onLinked?.(!!value);})
    .catch(e=>setMessage(`No se pudo consultar la vinculación local: ${(e as Error).message}`))
    .finally(()=>setLoading(false)); },[api]);
  async function importSigned(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file=new FormData(event.currentTarget).get("signedE32");
    if (!(file instanceof File) || file.size>256*1024) {setMessage(tp("Seleccione un E32 firmado de hasta 256 KiB."));return;}
    setBusy(true);setMessage("");
    try {
      const data=new FormData();data.set("signedE32",file);
      const result=await fiscalRequest<{linked:Verified;replayed:boolean}>(api,{method:"POST",body:data});
      setLinked(result.linked);onLinked?.(true);
      setMessage(result.replayed?"La verificación ya estaba vinculada; no se reenvió nada.":
        "E32 verificado frente al expediente y DGII TesteCF; vinculación registrada sin emitir.");
    } catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="space-y-3 rounded-lg border p-4" aria-label="Verificación directa DGII de este expediente">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Verificación directa DGII · TesteCF</h2>
      <span className="rounded border px-3 py-1 text-sm">{loading?tp("Comprobando"):linked?"Aceptado en precertificación":tp("No vinculado")}</span>
    </div>
    <p className="text-sm">Este bloque es distinto del Facturador Gratuito. Asociamos una respuesta real de DGII al pedido {orderReference}{tp(", sin cambiar su expediente manual.")}</p>
    {linked ? <div className="space-y-2 rounded border p-3 text-sm" aria-live="polite">
      <p><strong>{tp("DGII TesteCF:")} {linked.status}</strong> · {linked.encf}</p>
      <p>{tp("RNC")} {linked.issuerTaxId} · Código DGII {linked.dgiiCode} · Secuencia utilizada: {linked.sequenceUsed?"Sí":tp("No")}</p>
      <p>Verificado el {new Date(linked.verifiedAt).toLocaleString("es-DO")}</p>
      <a href={linked.timbreUrl} target="_blank" rel="noopener noreferrer" className="underline">{tp("Verificar timbre E32 en TesteCF")}</a>
      <p className="text-xs text-muted-foreground">Aceptación de precertificación; no equivale a una factura de producción ni modifica el historial de conciliación manual.</p>
    </div> : eligible ? <form onSubmit={importSigned} className="space-y-2">
      <label className="grid gap-2 text-sm">Importar el E32 firmado que ya fue enviado a la DGII
        <input type="file" name="signedE32" accept=".xml,application/xml,text/xml" required disabled={busy||loading} />
      </label>
      <p className="text-xs text-muted-foreground">El servidor verifica XMLDSig, certificado, emisor, comprador, líneas e importes contra el pedido y consulta el estado real del e-NCF. La operación no transmite RFCE.</p>
      <button type="submit" disabled={busy||loading} className={buttonStyle}>{busy?tp("Verificando..."):tp("Vincular E32 aceptado al expediente")}</button>
    </form> : <p className="text-sm">La vinculación directa de esta fase solo está habilitada para expedientes E32.</p>}
    {message && <p role="status" className="rounded border p-3 text-sm">{message}</p>}
  </section>;
}
