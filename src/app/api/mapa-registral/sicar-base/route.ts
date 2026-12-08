import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralAccess } from '@/lib/mapa-registral/permissions';
import { obterStatusBaseSicar } from '@/lib/mapa-registral/sicar-matcher';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireMapaRegistralAccess();
    const status = await obterStatusBaseSicar();
    return mapaJsonReply(status, 200);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
