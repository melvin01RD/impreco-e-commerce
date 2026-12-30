"use client";
import { useRef, useState, type FormEvent } from "react";
import type { FiscalSnapshot } from "@/lib/fiscal/core/snapshot";
import { DGII_STATES, type OfficialCapture } from "@/lib/fiscal/manual/contracts";
import { buttonStyle, fieldStyle, fiscalRequest, TextField } from "./manual-workbench";
import { DgiiTestecfCaseLink } from "./dgii-testecf-case-link";
import { useOfficePhrase } from "@/hooks/use-office-phrase";
import { useTranslations } from "next-intl";
import type { FiscalInvoiceRequest } from "@/lib/validations/fiscal-invoice-request";

interface Detail {
  _id: string; orderReference: string; type: string; state: string; officialStatus?: string; encf?: string;
  snapshotHash: string; snapshot: FiscalSnapshot; capture: OfficialCapture | null; version: number;
  request: FiscalInvoiceRequest | null;
  capturedBy?: string; capturedAt?: string; reviewedBy?: string; reviewedAt?: string; originalEncf?: string;
  evidence: { _id: string; mime: string; sha256: string; actorId: string; createdAt: string; sourceReference: string }[];
  events: { _id: string; action: string; actorId: string; version: number; occurredAt: string; detail: Record<string, unknown> }[];
}
export function ManualCaseDetail({ initial }: { initial: Detail }) {
  const tp = useOfficePhrase();
  const t = useTranslations("fiscalInvoiceRequest");
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [dgiiLinked, setDgiiLinked] = useState(false);
  const retry = useRef<{ signature: string; requestId: string } | null>(null);
  const api = `/api/admin/fiscal/cases/${data._id}`;
  async function reload() { setData(await fiscalRequest<Detail>(api)); }
  async function command(payload: Record<string, unknown>) {
    setBusy(true); setMessage("");
    const input = { ...payload, expectedVersion: data.version };
    const signature = JSON.stringify(input);
    if (retry.current?.signature !== signature) retry.current = { signature, requestId: crypto.randomUUID() };
    try {
      await fiscalRequest(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...input, requestId: retry.current.requestId }) });
      await reload(); retry.current = null; setMessage("Operación registrada. Consulte el estado interno y la trazabilidad.");
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  async function downloadPreSignature(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPreparing(true); setMessage("");
    const form = new FormData(event.currentTarget);
    const payload = { encf: String(form.get("encf") || "").trim(),
      itemKind: String(form.get("itemKind") || "1"),
      issuerAddress: String(form.get("issuerAddress") || "").trim(),
      issuedOn: String(form.get("issuedOn") || ""),
      paymentType: String(form.get("paymentType") || "1"),
      ...(form.get("paymentType") === "2" ? { dueOn: String(form.get("dueOn") || "") } : {}),
    };
    try {
      const response = await fetch(`${api}/prepare-ecf`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(`Preparación fallida (HTTP ${response.status}). Revisa e-NCF, dirección, fecha y totales.`);
      const blob = await response.blob();
      if (blob.size > 4 * 1024 * 1024) throw new Error("XML excede el tamaño permitido.");
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a"); anchor.href = url;
        anchor.download = `E32_${payload.encf}_PREFIRMA_NO_EMITIDO.xml`;
        document.body.appendChild(anchor); anchor.click(); anchor.remove();
      } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
      setMessage("XML para firma descargado. NO es un comprobante emitido. Validar con XSD y firmar antes de cualquier envío.");
    } catch (e) { setMessage((e as Error).message); } finally { setPreparing(false); }
  }
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const file = form.get("file") as File;
    if (!file?.size || file.size > 4 * 1024 * 1024) { setMessage(tp("Seleccione evidencia de hasta 4 MiB.")); return; }
    setBusy(true); setMessage("");
    try {
      await fiscalRequest(`${api}/evidence`, { method: "POST", headers: { "Content-Type": file.type, "x-fiscal-source-reference": encodeURIComponent(String(form.get("sourceReference"))) }, body: file });
      await reload(); setMessage("Evidencia almacenada. Su origen deberá ser revisado manualmente.");
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "");
    void command({ action: "register", reason: text("reason"), official: {
      type: data.type, encf: text("encf"), issuerTaxId: text("issuerTaxId"), issuedOn: text("issuedOn"), status: text("status"),
      buyer: { ...(text("buyerTaxId") ? { taxId: text("buyerTaxId") } : {}), ...(text("buyerName") ? { legalName: text("buyerName") } : {}), ...(text("foreignId") ? { foreignId: text("foreignId") } : {}) },
      currency: "DOP", base: text("base"), tax: text("tax"), total: text("total"),
      ...(data.type === "E33" ? { originalEncf: text("originalEncf") } : {}),
      evidenceId: text("evidenceId"), source: "FACTURADOR_GRATUITO_DGII", sourceReference: text("sourceReference"),
    } });
  }
  const evidenceSelect = <label className="grid gap-1">{tp("Evidencia oficial")}<select className={fieldStyle} name="evidenceId" required><option value="">{tp("Seleccione evidencia adjunta")}</option>{data.evidence.map(item => <option key={item._id} value={item._id}>{item.sourceReference} · {item.createdAt}</option>)}</select></label>;
  const statusSelect = <label className="grid gap-1">Estado DGII observado<select className={fieldStyle} name="status" required defaultValue=""><option value="">{tp("Seleccione lo observado")}</option>{DGII_STATES.map(s => <option key={s}>{s}</option>)}</select></label>;
  return <div className="space-y-6">
    <h1 className="text-2xl font-semibold">{tp("Expediente fiscal ·")} {data.orderReference}</h1>
    <div className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
      <div className="space-y-1"><h2 className="font-semibold">Facturador Gratuito · Histórico manual</h2>
        <p className="text-sm">{tp("Trabajo interno:")} <strong data-testid="work-state">{data.state}</strong></p>
        <p className="text-sm">Estado registrado manualmente: <strong>{data.officialStatus ?? tp("No reportado")}</strong></p>
        <p className="text-sm">{tp("e-NCF manual:")} <strong>{data.encf ?? tp("Sin registrar")}</strong></p>
      </div>
      <div className="space-y-1"><h2 className="font-semibold">{tp("DGII directa · Ambiente de pruebas")}</h2>
        <p className="text-sm">Las verificaciones de TesteCF se muestran por separado debajo. No representan emisión productiva.</p>
      </div>
    </div>
    <DgiiTestecfCaseLink caseId={data._id} orderReference={data.orderReference} eligible={data.type === "E32"} onLinked={setDgiiLinked} />
    {message && <p role="alert" className="rounded border p-3">{message}</p>}
    <button type="button" className={buttonStyle} disabled={busy} onClick={() => void reload().catch(e => setMessage(e.message))}>{tp("Recargar expediente")}</button>
    <section className="space-y-3 rounded border p-4"><h2 className="text-lg font-semibold">Datos inmutables para copiar hacia DGII</h2>
      <p>Emisor: {data.snapshot.issuer.taxId} · {data.snapshot.issuer.legalName}</p><p>Receptor: {data.snapshot.buyer.taxId ?? data.snapshot.buyer.foreignId ?? tp("No identificado")} · {data.snapshot.buyer.legalName}</p>
      {data.request?.email && <p>{t("admin.contact")}: {data.request.email} · {data.request.address}</p>}
      <div className="overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th>Descripción</th><th>{tp("Cantidad")}</th><th>{tp("Precio")}</th><th>{tp("Descuento")}</th><th>{tp("Base")}</th><th>{tp("ITBIS")}</th><th>{tp("Total")}</th></tr></thead><tbody>{data.snapshot.lines.map(line => <tr key={line.id}><td>{line.description}</td><td>{line.quantity}</td><td>{line.unitPrice}</td><td>{line.discount}</td><td>{line.base}</td><td>{line.tax} ({line.rate}%)</td><td>{line.total}</td></tr>)}</tbody></table></div>
      <p>{data.snapshot.currency} {tp("· Base")} {data.snapshot.totals.base} {tp("· Impuesto")} {data.snapshot.totals.tax} {tp("· Total")} {data.snapshot.totals.total}</p>
      <p className="break-all text-xs">{tp("SHA-256:")} {data.snapshotHash}</p>
      <button className={buttonStyle} onClick={() => void navigator.clipboard.writeText(JSON.stringify(data.snapshot, null, 2)).then(() => setMessage(tp("Datos comerciales copiados; no constituyen un e-CF.")), () => setMessage("No se pudo copiar. Puede seleccionar los datos del detalle."))}>{tp("Copiar datos comerciales")}</button>
      {data.type === "E32" && !dgiiLinked && <div className="space-y-1"><a className={buttonStyle} href={`${api}/draft-xml`}>{tp("Descargar XML E32 borrador (NO emitido)")}</a><p className="text-xs text-amber-700">Borrador incompleto: no tiene e-NCF, firma digital ni validación XSD. No enviarlo a la DGII.</p></div>}
      {data.type === "E32" && !dgiiLinked && data.state === "PENDIENTE_EMISION" && !data.encf && <form onSubmit={downloadPreSignature} className="grid gap-2 rounded border p-3" autoComplete="off">
        <h3 className="font-semibold">Preparar XML E32 para validación y firma (sin emitir)</h3>
        <p className="text-sm text-amber-700">Sólo E32 DOP con ITBIS 18%, sin descuentos ni otros impuestos. Utiliza e-NCF autorizado para pruebas DGII; la descarga no reserva secuencias ni consulta DGII.</p>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <label className="grid gap-1 text-sm">{tp("e-NCF E32 (13 caracteres)")}<input className={fieldStyle} name="encf" placeholder="E32 + 10 dígitos" required pattern="E32[0-9]{10}" maxLength={13} /></label>
          <label className="grid gap-1 text-sm">Dirección del emisor<input className={fieldStyle} name="issuerAddress" defaultValue={data.snapshot.issuer.address ?? ""} required minLength={5} maxLength={100} /></label>
          <label className="grid gap-1 text-sm">Fecha de emisión<input className={fieldStyle} name="issuedOn" type="date" required /></label>
          <label className="grid gap-1 text-sm">Tipo de ítem (todas las líneas)<select className={fieldStyle} name="itemKind" defaultValue="1"><option value="1">{tp("Bien")}</option><option value="2">{tp("Servicio")}</option></select></label>
          <label className="grid gap-1 text-sm">{tp("Tipo de pago")}<select className={fieldStyle} name="paymentType" defaultValue="1"><option value="1">{tp("Contado")}</option><option value="2">Crédito</option></select></label>
          <label className="grid gap-1 text-sm">Fecha límite de pago (solo crédito)<input className={fieldStyle} type="date" name="dueOn" /></label>
        </div>
        <button className={buttonStyle} type="submit" disabled={busy || preparing}>{preparing ? tp("Generando...") : "Descargar E32 para firma (NO emitido)"}</button>
        <p className="text-xs text-amber-700">El campo FechaHoraFirma se recalcula al aplicar la firma digital. Es obligatorio verificar luego XMLDSig + XSD oficial. No se transmite nada.</p>
      </form>}
      {dgiiLinked && <p className="text-sm">El E32 de esta prueba ya está vinculado a la DGII. La descarga de nuevos borradores se oculta para evitar confusiones y reutilización del e-NCF.</p>}
    </section>
    <section className="space-y-3 rounded border p-4"><h2 className="text-lg font-semibold">{tp("Evidencia de origen oficial")}</h2>
      <p>Adjunte PDF, PNG o JPEG obtenido del Facturador Gratuito/consulta oficial. Máximo 4 MiB. No adjunte credenciales ni certificados digitales.</p>
      <form onSubmit={upload} className="grid gap-3"><label>{tp("Evidencia fiscal")}<input name="file" type="file" accept="application/pdf,image/png,image/jpeg" required /></label><TextField label={tp("Referencia de origen oficial")} name="sourceReference" /><button disabled={busy} className={buttonStyle}>{tp("Adjuntar evidencia")}</button></form>
      <ul>{data.evidence.map(item => <li key={item._id} className="py-2 text-sm"><a className="underline" href={`${api}/evidence/${item._id}`}>{tp("Descargar")} {item.sourceReference}</a><p className="break-all">{item.createdAt} · {item.actorId} {tp("· SHA-256")} {item.sha256}</p></li>)}</ul>
    </section>
    <section className="space-y-3 rounded border p-4"><h2 className="text-lg font-semibold">Registrar o corregir captura del e-CF oficial</h2>
      <p>Transcriba los importes del documento oficial. Cada registro vuelve a PENDIENTE_VERIFICACION y conserva el historial anterior.</p>
      <form key={data.version} onSubmit={register} className="grid gap-3 md:grid-cols-2">
        <TextField label={tp("e-NCF oficial")} name="encf" defaultValue={data.capture?.encf} /><TextField label="RNC emisor oficial" name="issuerTaxId" defaultValue={data.capture?.issuerTaxId} />
        <TextField label="RNC/cédula receptor oficial" name="buyerTaxId" required={false} defaultValue={data.capture?.buyer.taxId} /><TextField label="Razón social receptor oficial" name="buyerName" required={false} defaultValue={data.capture?.buyer.legalName} /><TextField label="Identificación extranjera oficial" name="foreignId" required={false} defaultValue={data.capture?.buyer.foreignId} />
        <TextField label="Fecha de emisión oficial" name="issuedOn" type="date" defaultValue={data.capture?.issuedOn} />
        {data.type === "E33" && <TextField label="e-NCF original del ajuste" name="originalEncf" defaultValue={data.capture?.originalEncf} />}
        <TextField label={tp("Base oficial DOP (0.00)")} name="base" defaultValue={data.capture?.base} /><TextField label={tp("ITBIS oficial DOP (0.00)")} name="tax" defaultValue={data.capture?.tax} /><TextField label={tp("Total oficial DOP (0.00)")} name="total" defaultValue={data.capture?.total} />
        {statusSelect}{evidenceSelect}<TextField label={tp("Referencia oficial de captura")} name="sourceReference" /><TextField label="Motivo de registro o corrección" name="reason" />
        <button disabled={busy || !data.evidence.length} className={buttonStyle}>{tp("Registrar e-CF sin verificar")}</button>
      </form>
    </section>
    <section className="space-y-3 rounded border p-4"><h2 className="text-lg font-semibold">Verificación manual y conciliación</h2>
      <p>No se realiza una consulta automatizada. Revise el origen oficial, identidad, número, fecha e importes antes de confirmar. Una diferencia o rechazo requiere corrección.</p>
      <p>{tp("Captura:")} {data.capturedBy ?? "Pendiente"} · {data.capturedAt}. Revisión manual: {data.reviewedBy ?? "Pendiente"} · {data.reviewedAt}.</p>
      <form onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); void command({ action: "verify", status: form.get("status"), evidenceId: form.get("evidenceId"), sourceReference: form.get("sourceReference"), reason: form.get("reason"), checkedOfficialSource: form.get("checked") === "on" }); }} className="grid gap-3">
        {statusSelect}{evidenceSelect}<TextField label={tp("Referencia de consulta oficial revisada")} name="sourceReference" /><TextField label="Resultado y observaciones de revisión" name="reason" />
        <label><input type="checkbox" name="checked" required /> Revisé manualmente la evidencia oficial y los datos completos del comprobante.</label>
        <button disabled={busy || !data.capture} className={buttonStyle}>Registrar revisión manual</button>
      </form>
      <form className="flex items-end gap-3" onSubmit={event => { event.preventDefault(); void command({ action: "correction", reason: new FormData(event.currentTarget).get("reason") }); }}><TextField label="Motivo de corrección requerida" name="reason" /><button disabled={busy} className={buttonStyle}>Marcar requiere corrección</button></form>
    </section>
    <section><h2 className="text-lg font-semibold">Historial auditable (últimos 200 eventos)</h2><ol>{data.events.map(event => <li className="border-b py-3" key={event._id}><p>v{event.version} · {event.action} · {event.actorId} · {event.occurredAt}</p><details><summary>{tp("Ver cambios y motivo")}</summary><pre className="overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(event.detail, null, 2)}</pre></details></li>)}</ol></section>
  </div>;
}
