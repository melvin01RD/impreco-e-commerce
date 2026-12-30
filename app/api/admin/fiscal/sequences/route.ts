import { withApi } from '@/lib/api/handler';
import { successResponse } from '@/lib/api/response';
import { readFiscalSequenceDashboard } from '@/lib/fiscal/sequences/admin-dashboard-query';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Solo GET, protegido por el control de acceso administrativo existente.
// No hay POST/PATCH/DELETE ni operaciones de emisión o activación de rangos.
export const GET = withApi({ auth: 'admin' }, async () => {
  return successResponse(await readFiscalSequenceDashboard());
});
