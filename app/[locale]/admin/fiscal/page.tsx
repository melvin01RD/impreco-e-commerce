import { setRequestLocale } from "next-intl/server";
import { requireAdminPageAccess } from "@/lib/access/admin-page-guard";
import { connectDB } from "@/lib/db";
import { FiscalCase } from "@/models/fiscal-case.model";
import { FiscalDgiiTestecfLink } from "@/models/fiscal-dgii-testecf-link.model";
import { localeHref } from "@/lib/i18n/locale-routing";
import { FiscalRequestsPanel } from "@/components/admin/fiscal/fiscal-requests-panel";
import { objectIdSchema } from "@/lib/fiscal/manual/contracts";
import { getCaseSource } from "@/lib/fiscal/manual/requests";
import { ManualWorkbench } from "@/components/admin/fiscal/manual-workbench";
import { DgiiDirectTestPanel } from "@/components/admin/fiscal/dgii-direct-test-panel";
import { SequenceAdminPanel } from "@/components/admin/fiscal/sequence-admin-panel";
import { SequenceReviewForm } from "@/components/admin/fiscal/sequence-review-form";
import { SequenceDraftForm } from "@/components/admin/fiscal/sequence-draft-form";
import { officePhraseFor } from "@/lib/i18n/phrases/office";
export default async function FiscalPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ orderId?: string | string[] }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tp = officePhraseFor(locale);
  await requireAdminPageAccess(locale);
  await connectDB();
  const cases = await FiscalCase.find().sort({ createdAt: -1, _id: -1 }).limit(25).lean();
  const links = await FiscalDgiiTestecfLink.find({caseId:{$in:cases.map(row=>row._id)}})
    .select("caseId status encf").lean();
  const byCase = new Map(links.map(link=>[String(link.caseId),{status:link.status,encf:link.encf}]));
  const rows = cases.map(row=>({...row,dgiiTestecf:byCase.get(String(row._id))??null}));
  const basePath = await localeHref(locale, "/admin/fiscal");
  // Set by the links that open an order here: the requests above and the order page.
  const requested = objectIdSchema.safeParse((await searchParams).orderId);
  const source = requested.success ? await getCaseSource(requested.data).catch(() => null) : null;
  return <div className="space-y-6"><h1 className="text-2xl font-semibold">Facturación electrónica DGII · Gestión fiscal</h1>
    <p>Los expedientes manuales y la integración directa de precertificación se muestran por separado. Una prueba DGII aceptada no debe confundirse con una factura emitida en producción.</p>
    <p>Registrar un número no acredita aceptación. La conciliación documenta una revisión humana de evidencia oficial; no es una certificación de IMPRECO.</p>
    <FiscalRequestsPanel basePath={basePath} />
    <SequenceAdminPanel />
    <SequenceDraftForm />
    <SequenceReviewForm />
    <DgiiDirectTestPanel />
    <ManualWorkbench key={source?._id} initialSource={source} initial={JSON.parse(JSON.stringify(rows))} basePath={basePath} />
    <a className="underline" href={basePath + "/legacy"}>{tp("Consultar registros fiscales anteriores (solo lectura)")}</a>
  </div>;
}
