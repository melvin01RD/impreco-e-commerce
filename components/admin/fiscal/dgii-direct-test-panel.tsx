"use client";
import { useEffect, useState, type FormEvent } from "react";
import { fiscalRequest, fieldStyle, buttonStyle } from "./manual-workbench";
import { useOfficePhrase } from "@/hooks/use-office-phrase";

type Health = { ready: boolean; environment: string; issuerTaxId: string | null; transmissionEnabled: false };
type Result = { environment: string; issuerTaxId: string; encf?: string; status?: string;
  code?: string | null; sequenceUsed?: boolean | null; messages?: { code: string; value: string }[];
  authenticated?: boolean; certificateExpiresAt?: string };

const api = "/api/admin/fiscal/dgii-direct";
export function DgiiDirectTestPanel() {
  const tp = useOfficePhrase();
  const [health, setHealth] = useState<Health | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => { void fiscalRequest<Health>(api).then(setHealth).catch(() => setMessage("No se pudo comprobar la configuración DGII.")); }, []);
  async function perform(payload: Record<string, string>) {
    setBusy(true); setMessage(""); setResult(null);
    try {
      const response = await fiscalRequest<Result>(api, { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setResult(response);
      setMessage(payload.action === "authenticate" ? "Autenticación nativa confirmada; no se envió ningún comprobante." :
        "Consulta real completada; no se reenvió el RFCE.");
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }
  function consult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    void perform({ action: tp("consultRfce"), encf: String(form.get("encf") || "").trim(),
      securityCode: String(form.get("securityCode") || "").trim() });
  }
  return <section className="space-y-4 rounded-lg border p-4" aria-label="Conexión directa DGII TesteCF">
    <h2 className="text-lg font-semibold">Integración directa DGII · TesteCF</h2>
    <p className="text-sm">Prueba nativa desde Next.js/TypeScript: autenticación con P12 y consulta RFCE.
      No utiliza PowerShell, no emite comprobantes y no habilita producción.</p>
    <p className="text-sm">Estado: <strong>{health === null ? tp("Comprobando...") : health.ready ? "Configurado para pruebas" : "Faltan variables de configuración local"}</strong>
      {health?.issuerTaxId ? tp("· RNC {issuerTaxId}", { issuerTaxId: health.issuerTaxId }) : ""} {tp("· Ambiente fijo testecf")}</p>
    <button type="button" className={buttonStyle} disabled={busy || !health?.ready}
      onClick={() => void perform({ action: "authenticate" })}>Probar autenticación DGII desde Impreco</button>
    <form className="grid gap-3 md:grid-cols-3" onSubmit={consult} autoComplete="off">
      <label className="grid gap-1 text-sm">{tp("e-NCF E32 registrado")}
        <input className={fieldStyle} name="encf" pattern="E32[0-9]{10}" maxLength={13} required placeholder="E32..." /></label>
      <label className="grid gap-1 text-sm">Código de seguridad (6 caracteres)
        <input className={fieldStyle} name="securityCode" pattern="[A-Za-z0-9+/]{6}" maxLength={6} required placeholder={tp("XXXXXX")} /></label>
      <div className="self-end"><button className={buttonStyle} disabled={busy || !health?.ready}>{tp("Consultar RFCE (solo lectura)")}</button></div>
    </form>
    {message && <p role="status" className="rounded border p-3 text-sm">{message}</p>}
    {result && <div className="space-y-1 rounded border p-3 text-sm">
      <p><strong>{result.authenticated ? tp("Autenticado") : result.status ?? "Estado no determinado"}</strong>{result.encf ? ` · ${result.encf}` : ""}</p>
      {result.code !== undefined && <p>Código DGII: {result.code ?? tp("No informado")} · Secuencia utilizada: {String(result.sequenceUsed ?? "No informado")}</p>}
      {result.certificateExpiresAt && <p>{tp("Certificado vigente hasta:")} {result.certificateExpiresAt}</p>}
      {result.messages?.filter(m => m.value).map((m, index) => <p key={index}>{tp("DGII")} {m.code}: {m.value}</p>)}
    </div>}
    <p className="text-xs text-muted-foreground">Este piloto no emite ni reenvía comprobantes.</p>
  </section>;
}
