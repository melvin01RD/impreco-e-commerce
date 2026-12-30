"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "@/hooks/use-locale-navigation";
import { WORK_STATES, MANUAL_TYPES } from "@/lib/fiscal/manual/contracts";
import { useOfficePhrase } from "@/hooks/use-office-phrase";
import type { CaseSource } from "@/lib/fiscal/manual/requests";
import { useTranslations } from "next-intl";
import { useHydrated } from "@/hooks/use-client-value";

export interface CaseRow { _id: string; orderReference: string; type: string; state: string; officialStatus?: string; encf?: string; dgiiTestecf?: {status:string; encf:string}|null }
export async function fiscalRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : body.error?.message ?? body.message ?? "Operación no confirmada; recargue antes de reintentar.");
  return body.data;
}
export const fieldStyle = "rounded border bg-background px-3 py-2 text-sm";
export const buttonStyle = "rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50";
export function TextField({ label, name, required = true, type = "text", defaultValue }: { label: string; name: string; required?: boolean; type?: string; defaultValue?: string }) {
  return <label className="grid gap-1 text-sm">{label}<input className={fieldStyle} name={name} type={type} required={required} defaultValue={defaultValue} maxLength={300} /></label>;
}

/** A shopper who asked for fiscal value needs an E31; nobody else is assumed to. */
const suggestedType = (source: CaseSource | null) => (source?.fiscalInvoiceRequest ? "E31" : "E32");

export function ManualWorkbench({ initial, basePath, initialSource = null }: { initial: CaseRow[]; basePath: string; initialSource?: CaseSource | null }) {
  const tp = useOfficePhrase();
  const t = useTranslations("fiscalInvoiceRequest");
  // An order opened from a link is rendered before the page can handle its form:
  // submitted that early, the browser would put its fields in the URL.
  const hydrated = useHydrated();
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [source, setSource] = useState(initialSource);
  const [type, setType] = useState(suggestedType(initialSource));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("");
  const [hasNext, setHasNext] = useState(initial.length === 25);
  async function refresh(state: string, nextPage = 1) {
    try {
      const data = await fiscalRequest<{ documents: CaseRow[]; hasNext: boolean }>(`/api/admin/fiscal/cases?page=${nextPage}${state ? `&state=${state}` : ""}`);
      setRows(data.documents); setFilter(state); setPage(nextPage); setHasNext(data.hasNext);
    } catch (e) { setMessage((e as Error).message); }
  }
  async function loadOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const orderId = new FormData(event.currentTarget).get("orderId");
    try {
      const loaded = await fiscalRequest<CaseSource>(`/api/admin/fiscal/cases/source?orderId=${orderId}`);
      setSource(loaded); setType(suggestedType(loaded));
    }
    catch (e) { setSource(null); setMessage((e as Error).message); } finally { setBusy(false); }
  }
  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!source) return;
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "");
    const classification = (key: string) => ({ treatment: text(`${key}-treatment`), rate: text(`${key}-rate`), classificationReference: text(`${key}-reference`) });
    setBusy(true); setMessage("");
    try {
      const created = await fiscalRequest<{ id: string }>("/api/admin/fiscal/cases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        orderId: source._id, type, issuer: { taxId: text("issuerTaxId"), legalName: text("issuerName") },
        buyer: { ...(text("buyerTaxId") ? { taxId: text("buyerTaxId") } : {}), ...(text("buyerName") ? { legalName: text("buyerName") } : {}), ...(text("foreignId") ? { foreignId: text("foreignId") } : {}) },
        classifications: source.items.map((_, i) => classification(String(i))),
        ...(source.shippingCost ? { shippingClassification: classification("shipping") } : {}),
        ...(type === "E33" ? { originalCaseId: text("originalCaseId"), adjustmentReason: text("adjustmentReason") } : {}),
      }) });
      router.push(`${basePath}/cases/${created.id}`);
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  const classificationFields = (key: string, name: string) => <fieldset key={key} className="grid gap-3 rounded border p-3 md:grid-cols-3"><legend>{name}</legend>
    <label className="grid gap-1">{tp("Tratamiento")}<select name={`${key}-treatment`} required className={fieldStyle}><option value="">{tp("Seleccione")}</option><option value="taxable">{tp("Gravado")}</option><option value="exempt">{tp("Exento")}</option></select></label>
    <TextField label={tp("Tasa (%)")} name={`${key}-rate`} /><TextField label="Fundamento de clasificación" name={`${key}-reference`} />
  </fieldset>;
  return <div className="space-y-6">
    {message && <p role="alert" className="rounded border p-3">{message}</p>}
    <section id="preparar" className="scroll-mt-24 space-y-4 rounded border p-4"><h2 className="text-lg font-semibold">{tp("Preparar expediente desde pedido")}</h2>
      <form onSubmit={loadOrder} className="flex items-end gap-3"><TextField label="ID del pedido" name="orderId" defaultValue={initialSource?._id} /><button disabled={busy} className={buttonStyle}>{tp("Cargar pedido")}</button></form>
      {source && <form key={source._id} onSubmit={prepare} className="space-y-4">
        <p>{tp("Pedido")} {source.orderNumber} · {source.currency ?? "Sin moneda: requiere corrección comercial"} {tp("· Subtotal")} {source.subtotal} {tp("· Descuento")} {source.discount} {tp("· Impuesto")} {source.tax} · Envío {source.shippingCost} {tp("· Total")} {source.total}</p>
        {source.fiscalInvoiceRequest && <p className="rounded border border-primary/40 bg-primary/5 p-3">{t("admin.loaded")}</p>}
        <p>Se conserva el precio comercial sin impuestos incluidos. Clasifique cada línea; cualquier diferencia de importes bloquea la preparación.</p>
        <label className="grid gap-1">{tp("Tipo")}<select className={fieldStyle} value={type} onChange={e => setType(e.target.value)}>{MANUAL_TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
        <div className="grid gap-3 md:grid-cols-2"><TextField label="RNC emisor" name="issuerTaxId" /><TextField label="Razón social emisor" name="issuerName" /><TextField label="RNC/cédula receptor" name="buyerTaxId" required={false} defaultValue={source.fiscalInvoiceRequest?.taxId} /><TextField label="Razón social receptor" name="buyerName" required={false} defaultValue={source.fiscalInvoiceRequest?.legalName} /><TextField label="Identificación extranjera (si aplica)" name="foreignId" required={false} /></div>
        {type === "E33" && <><p>E33: este pedido debe representar el ajuste comercial, distinto del pedido original.</p><TextField label={tp("ID expediente original conciliado")} name="originalCaseId" /><TextField label="Motivo del ajuste" name="adjustmentReason" /></>}
        {source.items.map((item, i) => classificationFields(String(i), `${i + 1}. ${item.name} · ${item.quantity} × ${item.price}`))}
        {source.shippingCost > 0 && classificationFields("shipping", "Transporte")}
        <button disabled={busy || !hydrated} className={buttonStyle}>{tp("Preparar sin emitir")}</button>
      </form>}
    </section>
    <section className="space-y-3"><h2 className="text-lg font-semibold">Expedientes y conciliación</h2>
      <label className="grid gap-1">Estado interno<select className={fieldStyle} value={filter} onChange={e => void refresh(e.target.value)}><option value="">{tp("Todos")}</option>{WORK_STATES.map(s => <option key={s}>{s}</option>)}</select></label>
      <div className="overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th>{tp("Pedido")}</th><th>{tp("Tipo")}</th><th>{tp("e-NCF registrado")}</th><th>{tp("Trabajo interno")}</th><th>Estado manual reportado</th><th>{tp("DGII TesteCF")}</th></tr></thead><tbody>{rows.map(row => <tr className="border-t" key={row._id}><td className="py-3"><a className="underline" href={`${basePath}/cases/${row._id}`}>{row.orderReference}</a></td><td>{row.type}</td><td>{row.encf ?? tp("Sin registrar")}</td><td>{row.state}</td><td>{row.officialStatus ?? tp("No reportado")}</td><td>{row.dgiiTestecf ? `${row.dgiiTestecf.status} · ${row.dgiiTestecf.encf}` : tp("No vinculado")}</td></tr>)}</tbody></table></div>
      {!rows.length && <p>No hay expedientes para este filtro.</p>}
      <nav className="flex gap-3" aria-label="Paginación de expedientes"><button disabled={page === 1} onClick={() => void refresh(filter, page - 1)}>{tp("Anterior")}</button><span>Página {page}</span><button disabled={!hasNext} onClick={() => void refresh(filter, page + 1)}>{tp("Siguiente")}</button></nav>
    </section>
  </div>;
}
