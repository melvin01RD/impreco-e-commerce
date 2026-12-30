'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOfficePhrase } from "@/hooks/use-office-phrase";

type Issuer = { id:string;issuerTaxId:string;legalName:string;status:string };
type Range = { id:string;issuerTaxId:string;type:string;state:string;startNumber:number;endNumber:number;
  nextNumber:number|null;remaining:number;persistedReservations:number;validFrom:string|null;expiresOn:string|null;
  authorizationReference:string|null;issuerStatus:string;controlState:string;basicChecks:boolean;reason:string;
  checks:{authorization:boolean;exclusive:boolean;reconciliation:boolean};issues:string[] };
type MatrixRow = { issuerTaxId:string;type:string;rangeCount:number;remainingByCounter:number;
  persistedReservations:number;basicCheckedRanges:number };
type Overview = {environment:'testecf';todayIso:string;issuers:Issuer[];ranges:Range[];matrix:MatrixRow[];
  externalHistoryCount:number;reservationCount:number;alerts:{rangeId:string;code:string}[];
  truncated:boolean;transmissionEnabled:false };

const TYPES=['Todos','E31','E32','E33','E34'] as const;
const formatCount=(value:number)=>new Intl.NumberFormat('es-DO').format(value);

export function SequenceAdminPanel() {
  const tp = useOfficePhrase();
  const [data,setData]=useState<Overview|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [issuer,setIssuer]=useState('Todos');
  const [type,setType]=useState<(typeof TYPES)[number]>('Todos');
  const load=useCallback(async (signal?:AbortSignal)=>{
    setLoading(true);setError('');
    try {
      const response=await fetch('/api/admin/fiscal/sequences', {
        method:'GET',credentials:'same-origin',cache:'no-store',signal,
      });
      const body:unknown=await response.json();
      if (!response.ok || !body || typeof body!=='object' || !('success' in body) || body.success!==true ||
        !('data' in body) || !body.data || typeof body.data!=='object') {
        throw new Error(tp("H1C_CONSULTA_NO_DISPONIBLE"));
      }
      if (!signal?.aborted) setData(body.data as Overview);
    } catch(err) {
      if (!signal?.aborted) setError('No se pudo cargar el panel de secuencias. Comprueba la conexión y tu sesión de administrador.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    void load(controller.signal);
    return ()=>controller.abort();
  },[load]);
  const filtered=useMemo(()=>data?.ranges.filter(r=>(issuer==='Todos'||r.issuerTaxId===issuer)&&
    (type==='Todos'||r.type===type))??[],[data,issuer,type]);
  return <section aria-label="Administración fiscal de emisores y secuencias" className="space-y-4 rounded-xl border bg-card p-4 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">{tp("Emisores y secuencias e-NCF")}</h2>
        <p className="text-sm text-muted-foreground">H1-C/B · Consulta administrativa de TesteCF. Sin emisión, activación ni consumo de secuencias.</p></div>
      <button type="button" className="rounded-md border px-3 py-2 text-sm disabled:opacity-50"
        disabled={loading} onClick={()=>void load()}>{tp("Actualizar")}</button>
    </div>
    {loading&&<p role="status" className="text-sm">{tp("Consultando datos fiscales…")}</p>}
    {error&&<p role="alert" className="rounded-md border p-3 text-sm">{error}</p>}
    {data&&<>
      <p className="text-xs text-muted-foreground">{tp("Ambiente:")} {data.environment} · Fecha local RD: {data.todayIso}. Se muestran los datos de la base configurada en Impreco, no de la base de pruebas aislada H1-B.</p>
      {data.truncated&&<p role="alert" className="rounded-md border border-amber-500 p-3 text-sm">Hay más datos de los que admite esta vista. La información está incompleta; no utilizarla para decisiones de rangos.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric name="Emisores" value={data.issuers.length}/>
        <Metric name="Rangos declarados" value={data.ranges.length}/>
        <Metric name="Reservas locales visibles" value={data.reservationCount}/>
        <Metric name="Históricos externos" value={data.externalHistoryCount}/>
      </div>
      <p className="text-xs text-muted-foreground">Una reserva no equivale a un comprobante emitido o aceptado por DGII. “Restantes por contador” tampoco acredita disponibilidad oficial.</p>
      {data.alerts.length>0&&<div role="alert" className="rounded-md border border-amber-500 p-3 text-sm">
        <strong>Revisión necesaria: {data.alerts.length} {tp("alerta(s) estructural(es).")}</strong>
        <ul className="mt-2 list-inside list-disc">{data.alerts.slice(0,10).map((a,i)=><li key={`${a.rangeId}-${i}`}>{a.code} {tp("· Rango")} {a.rangeId}</li>)}</ul>
      </div>}
      <h3 className="font-semibold">{tp("Emisores TesteCF")}</h3>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="sr-only">{tp("Empresas emisoras registradas en este ambiente")}</caption>
        <thead><tr className="border-b"><th scope="col" className="p-2">{tp("RNC")}</th><th scope="col" className="p-2">Razón social</th><th scope="col" className="p-2">Estado interno</th></tr></thead>
        <tbody>{data.issuers.map(x=><tr key={x.id} className="border-b"><td className="p-2">{x.issuerTaxId}</td><td className="p-2">{x.legalName}</td><td className="p-2">{x.status}</td></tr>)}
          {data.issuers.length===0&&<tr><td colSpan={3} className="p-3 text-muted-foreground">Sin emisores configurados en esta base. La base QA de H1-B está separada.</td></tr>}</tbody>
      </table></div>
      <h3 className="font-semibold">Cobertura por tipo de comprobante</h3>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="sr-only">Resumen por emisor y tipo fiscal</caption>
        <thead><tr className="border-b"><th scope="col" className="p-2">Emisor / Tipo</th><th scope="col" className="p-2">{tp("Rangos")}</th><th scope="col" className="p-2">{tp("Restantes por contador")}</th><th scope="col" className="p-2">{tp("Reservas")}</th></tr></thead>
        <tbody>{data.matrix.map(x=><tr key={`${x.issuerTaxId}-${x.type}`} className="border-b">
          <td className="p-2">{x.issuerTaxId} · {x.type}</td><td className="p-2">{x.rangeCount||tp("Sin rango")}</td>
          <td className="p-2">{formatCount(x.remainingByCounter)}</td><td className="p-2">{formatCount(x.persistedReservations)}</td>
        </tr>)}{data.matrix.length===0&&<tr><td colSpan={4} className="p-3 text-muted-foreground">{tp("No hay emisores que mostrar.")}</td></tr>}</tbody>
      </table></div>
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1 text-sm">Emisor
          <select className="rounded-md border bg-background p-2" value={issuer} onChange={e=>setIssuer(e.target.value)}>
            <option value="Todos">{tp("Todos")}</option>{data.issuers.map(x=><option key={x.id} value={x.issuerTaxId}>{x.issuerTaxId} · {x.legalName}</option>)}
          </select></label>
        <label className="grid gap-1 text-sm">{tp("Tipo")}
          <select className="rounded-md border bg-background p-2" value={type} onChange={e=>setType(e.target.value as (typeof TYPES)[number])}>
            {TYPES.map(x=><option key={x} value={x}>{x}</option>)}
          </select></label>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="sr-only">Rangos electrónicos registrados, sin acciones de modificación</caption>
        <thead><tr className="border-b"><th scope="col" className="p-2">{tp("RNC / Tipo")}</th><th scope="col" className="p-2">{tp("Rango")}</th><th scope="col" className="p-2">Estado</th><th scope="col" className="p-2">Próximo</th><th scope="col" className="p-2">{tp("Restantes")}</th><th scope="col" className="p-2">{tp("Reservas")}</th><th scope="col" className="p-2">Validaciones básicas</th></tr></thead>
        <tbody>{filtered.map(r=><tr key={r.id} className="border-b">
          <td className="p-2">{r.issuerTaxId} · {r.type}</td>
          <td className="p-2">{formatCount(r.startNumber)}–{formatCount(r.endNumber)}</td>
          <td className="p-2">{r.state}</td>
          <td className="p-2">{r.nextNumber===null?'Agotado / inválido':formatCount(r.nextNumber)}</td>
          <td className="p-2">{formatCount(r.remaining)}</td>
          <td className="p-2">{formatCount(r.persistedReservations)}</td>
          <td className="p-2">{r.basicChecks?tp("Completas en esta vista"):`Revisión: ${r.reason}`}</td>
        </tr>)}{filtered.length===0&&<tr><td colSpan={7} className="p-3 text-muted-foreground">No hay rangos para los filtros seleccionados.</td></tr>}</tbody>
      </table></div>
      <p className="text-xs text-muted-foreground">Esta vista no valida autorizaciones oficiales ni índices de MongoDB. Para esa verificación se aplican los controles H1-B+ y H1-C/C. No hay botones para reservar, verificar, activar o transmitir.</p>
    </>}
  </section>;
}

function Metric({name,value}:{name:string;value:number}) {
  const tp = useOfficePhrase();
  return <div className="rounded-md border p-3"><p className="text-xs text-muted-foreground">{name}</p>
    <p className="text-2xl font-semibold tabular-nums">{formatCount(value)}</p></div>;
}
