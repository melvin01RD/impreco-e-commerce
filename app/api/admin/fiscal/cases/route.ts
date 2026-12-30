import * as z from "zod";
import { withApi } from "@/lib/api/handler";
import { FiscalCase } from "@/models/fiscal-case.model";
import { FiscalDgiiTestecfLink } from "@/models/fiscal-dgii-testecf-link.model";
import { WORK_STATES } from "@/lib/fiscal/manual/contracts";
import { manualResponse, readManualJson } from "@/lib/fiscal/manual/http";
import { prepareCase } from "@/lib/fiscal/manual/service";

export const GET = withApi({ auth: "admin" }, async ({ request }) => manualResponse(async () => {
  const query = z.object({ state: z.enum(WORK_STATES).optional(), page: z.coerce.number().int().min(1).max(1000).default(1) }).parse(Object.fromEntries(request.nextUrl.searchParams));
  const rows = await FiscalCase.find(query.state ? { state: query.state } : {}).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * 25).limit(26).lean();
  const pageRows=rows.slice(0,25);
  const links=await FiscalDgiiTestecfLink.find({caseId:{$in:pageRows.map(row=>row._id)}}).select("caseId status encf").lean();
  const byCase=new Map(links.map(link=>[String(link.caseId),{status:link.status,encf:link.encf}]));
  return { documents: pageRows.map(row=>({...row,dgiiTestecf:byCase.get(String(row._id))??null})),
    page: query.page, hasNext: rows.length > 25 };
}));
export const POST = withApi({ auth: "admin", demo: "block-mutations", rateLimit: { action: "fiscal:prepare", preset: "moderate" } }, async ({ request, session }) => manualResponse(async () => prepareCase(await readManualJson(request), session.user.id)));
