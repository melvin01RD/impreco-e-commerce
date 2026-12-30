import { createConfiguredSigner } from "@/lib/fiscal/providers/dgii/pkcs12-signer";
import { dgiiTestecfConfigured } from "@/lib/fiscal/providers/dgii/config";
import { DgiiPilotClient } from "@/lib/fiscal/providers/dgii/client";
import { verifyCaseE32 } from "@/lib/fiscal/providers/dgii/verify-case-e32";
import { assertSameOrigin, readManualBody } from "@/lib/fiscal/manual/http";
import { ApiError } from "@/lib/api/errors";
import { objectIdSchema } from "@/lib/fiscal/manual/contracts";
import { FiscalCase } from "@/models/fiscal-case.model";
import { FiscalDgiiTestecfLink } from "@/models/fiscal-dgii-testecf-link.model";
import { withApi } from "@/lib/api/handler";
import { successResponse, errorResponse } from "@/lib/api/response";
import { serializeSnapshot } from "@/lib/fiscal/core/snapshot";
import { rfceTimbreUrl } from "@/lib/fiscal/providers/dgii/rfce-consult";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function present(link: {
  issuerTaxId: string; encf: string; securityCode: string; status: string;
  dgiiCode: string; sequenceUsed: boolean; verifiedAt: Date;
}, total: string) {
  return { environment: "testecf", issuerTaxId: link.issuerTaxId,
    encf: link.encf, status: link.status, dgiiCode: link.dgiiCode,
    sequenceUsed: link.sequenceUsed, verifiedAt: link.verifiedAt.toISOString(),
    timbreUrl: rfceTimbreUrl(link.issuerTaxId, link.encf, total, link.securityCode) };
}

export const GET = withApi<{id:string}>({auth:"admin"}, async ({params}) => {
  if (!objectIdSchema.safeParse(params.id).success) return errorResponse("ID_EXPEDIENTE_INVALIDO",400);
  const [doc, link] = await Promise.all([
    FiscalCase.findById(params.id).select("+snapshotJson").lean(),
    FiscalDgiiTestecfLink.findOne({caseId:params.id}).lean(),
  ]);
  if (!doc) return errorResponse("EXPEDIENTE_NO_ENCONTRADO",404);
  if (!link) return successResponse(null);
  const frozen = serializeSnapshot(JSON.parse(doc.snapshotJson));
  if (frozen.hash !== doc.snapshotHash || link.snapshotHash !== doc.snapshotHash)
    return errorResponse("INTEGRIDAD_EXPEDIENTE_INVALIDA",409);
  return successResponse(present(link,frozen.snapshot.totals.total));
});

/** Sólo lectura DGII + anotación histórica local. NUNCA crea/manda otro comprobante. */
export const POST = withApi<{id:string}>({auth:"admin",demo:"block-mutations",
  rateLimit:{action:"fiscal:testecf-link",preset:"strict"}}, async ({request,params,session}) => {
  if (!objectIdSchema.safeParse(params.id).success) return errorResponse("ID_EXPEDIENTE_INVALIDO",400);
  if (!dgiiTestecfConfigured()) return errorResponse("PILOTO_DGII_TESTECF_NO_CONFIGURADO",409);
  try { assertSameOrigin(request); }
  catch { return errorResponse("ORIGEN_NO_AUTORIZADO",403); }
  const mime=request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(mime)) return errorResponse("FORMULARIO_XML_INVALIDO",415);
  let file:FormDataEntryValue|null;
  try {
    const bytes=await readManualBody(request,320_000);
    const form=await new Response(new Uint8Array(bytes),{headers:{"content-type":mime}}).formData();
    if (Array.from(form.keys()).length!==1) return errorResponse("FORMULARIO_XML_INVALIDO",400);
    file=form.get("signedE32");
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error.message,error.statusCode);
    return errorResponse("FORMULARIO_XML_INVALIDO",400);
  }
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".xml") || file.size<300 || file.size>256*1024) {
    return errorResponse("ARCHIVO_XML_E32_REQUERIDO",400);
  }
  const doc=await FiscalCase.findById(params.id).select("+snapshotJson").lean();
  if (!doc) return errorResponse("EXPEDIENTE_NO_ENCONTRADO",404);
  if (doc.type!=="E32" || doc.issuerTaxId!==process.env.FISCAL_DGII_RNC) {
    return errorResponse("EXPEDIENTE_E32_O_RNC_NO_COMPATIBLE",409);
  }
  const {snapshot,hash}=serializeSnapshot(JSON.parse(doc.snapshotJson));
  if (hash!==doc.snapshotHash) return errorResponse("INTEGRIDAD_EXPEDIENTE_INVALIDA",409);
  let checked:ReturnType<typeof verifyCaseE32>;
  try {
    const signer=await createConfiguredSigner();
    checked=verifyCaseE32(await file.text(),snapshot,signer.certificateFingerprint);
    const previous=await FiscalDgiiTestecfLink.findOne({caseId:params.id}).lean();
    if (previous) {
      if (previous.snapshotHash !== hash || previous.signedEcfSha256 !== checked.xmlSha256 || previous.encf !== checked.encf)
        return errorResponse("EXPEDIENTE_YA_VINCULADO_A_OTRO_XML",409);
      return successResponse({linked:present(previous,snapshot.totals.total),replayed:true});
    }
    // init alone does not guarantee unique indexes when the deployment sets autoIndex=false.
    await FiscalDgiiTestecfLink.init();
    const indexes=await FiscalDgiiTestecfLink.collection.indexes();
    const hasUnique=(fields:string[])=>indexes.some(index=>index.unique===true && !index.sparse &&
      !index.partialFilterExpression && JSON.stringify(Object.entries(index.key))===
        JSON.stringify(fields.map(field=>[field,1])));
    if (!hasUnique(["caseId"]) || !hasUnique(["environment","issuerTaxId","encf"]))
      return errorResponse("INDICES_DE_VINCULACION_NO_DISPONIBLES",503);
    const client=new DgiiPilotClient({environment:"testecf",issuerTaxId:doc.issuerTaxId,
      signer:async xml=>signer.sign(xml,"SemillaModel"),timeoutMs:25_000});
    const result=await client.consultRfce(checked.encf,checked.securityCode);
    if (result.status!=="Aceptado" || result.sequenceUsed!==true || result.code!=="1") {
      return errorResponse("DGII_NO_CONFIRMÓ_E32_ACEPTADO_PARA_ESTA_SECUENCIA",409);
    }
    const created=await FiscalDgiiTestecfLink.create({caseId:doc._id,environment:"testecf",
      issuerTaxId:checked.issuerTaxId,encf:checked.encf,securityCode:checked.securityCode,
      snapshotHash:doc.snapshotHash,signedEcfSha256:checked.xmlSha256,
      status:"Aceptado",dgiiCode:result.code,sequenceUsed:true,
      verifiedAt:new Date(),actorId:session.user.id});
    return successResponse({linked:present(created,snapshot.totals.total),replayed:false});
  } catch (error) {
    if ((error as {code?:number})?.code===11000) return errorResponse("ENCF_YA_VINCULADO_A_OTRO_EXPEDIENTE",409);
    const reason=error instanceof Error ? error.message : "";
    if (/^XML_E32_/.test(reason)) return errorResponse(reason,422);
    return errorResponse("NO_SE_PUDO_VERIFICAR_O_VINCULAR_EN_DGII; NO_SE_ENVIO_UN_COMPROBANTE",502);
  }
});
