import * as z from "zod";
import { withApi } from "@/lib/api/handler";
import { ApiError } from "@/lib/api/errors";
import { errorResponse, successResponse } from "@/lib/api/response";
import { readManualJson } from "@/lib/fiscal/manual/http";
import { DgiiPilotClient } from "@/lib/fiscal/providers/dgii/client";
import { dgiiTestecfConfigured, DgiiTransportError } from "@/lib/fiscal/providers/dgii/config";
import { createConfiguredSigner, DgiiSignatureError } from "@/lib/fiscal/providers/dgii/pkcs12-signer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("authenticate") }).strict(),
  z.object({ action: z.literal("consultRfce"), encf: z.string().regex(/^E32\d{10}$/),
    securityCode: z.string().regex(/^[A-Za-z0-9+/]{6}$/) }).strict(),
]);

export const GET = withApi({ auth: "admin", db: false }, async () => successResponse({
  environment: "testecf", ready: dgiiTestecfConfigured(), transmissionEnabled: false,
  issuerTaxId: /^\d{9}$/.test(process.env.FISCAL_DGII_RNC ?? "") ? process.env.FISCAL_DGII_RNC : null,
}));

export const POST = withApi({ auth: "admin", db: false, demo: "block-mutations",
  rateLimit: { action: "fiscal:dgii-native-readonly", preset: "strict" } }, async ({ request }) => {
  if (!dgiiTestecfConfigured()) return errorResponse("PILOTO_DGII_TESTECF_NO_CONFIGURADO", 409);
  let input: z.infer<typeof schema>;
  try { input = schema.parse(await readManualJson(request)); }
  catch (error) {
    if (error instanceof ApiError) return errorResponse(error.message, error.statusCode);
    return errorResponse("PARAMETROS_CONSULTA_INVALIDOS", 400);
  }
  try {
    const issuerTaxId = process.env.FISCAL_DGII_RNC!;
    const signer = await createConfiguredSigner();
    const client = new DgiiPilotClient({ environment: "testecf", issuerTaxId,
      signer: async xml => signer.sign(xml, "SemillaModel"), timeoutMs: 25_000 });
    if (input.action === "authenticate") {
      await client.verifyAuthentication();
      return successResponse({ environment: "testecf", issuerTaxId, authenticated: true,
        certificateExpiresAt: signer.certificateExpiresAt,
        // No retornar el token ni los datos del certificado, ni la contraseña.
      });
    }
    const result = await client.consultRfce(input.encf, input.securityCode);
    return successResponse(result);
  } catch (error) {
    if (error instanceof DgiiTransportError) return errorResponse(error.code, error.httpStatus === 400 ? 400 : 502);
    if (error instanceof DgiiSignatureError) return errorResponse(error.code, 422);
    return errorResponse("ERROR_DGII_NATIVO_NO_CONFIRMADO", 503);
  }
});
