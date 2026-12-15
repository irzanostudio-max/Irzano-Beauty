import type { APIRoute } from 'astro';
import { z } from 'zod';
import { canAccess } from '../../../../lib/auth';
import { SHIPMENT_STATUSES, type ShipmentStatus } from '../../../../lib/checkout';
import { bulkAdvanceShipments } from '../../../../lib/orders-repo';

export const prerender = false;

const batchSchema = z.object({
  shipmentIds: z.array(z.string().trim().min(1)).max(100).optional(),
  batchCodeFilter: z.string().trim().max(80).optional(),
  warehouseFilter: z.string().trim().max(16).optional(),
  targetStatus: z.enum(SHIPMENT_STATUSES),
  note: z.string().trim().max(300).optional(),
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  const user = locals.user;
  if (!user || !canAccess(user.role, 'orders')) {
    return json({ success: false, error: 'forbidden' }, user ? 403 : 401);
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ success: false, error: 'invalid_json' }, 400);
  }
  const parsed = batchSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ success: false, error: 'validation_failed', issues: z.flattenError(parsed.error).fieldErrors }, 400);
  }
  try {
    const res = await bulkAdvanceShipments({
      shipmentIds: parsed.data.shipmentIds,
      batchCodeFilter: parsed.data.batchCodeFilter,
      warehouseFilter: parsed.data.warehouseFilter,
      targetStatus: parsed.data.targetStatus as ShipmentStatus,
      note: parsed.data.note,
      actorName: user.name,
    });
    return json({ success: true, data: res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'batch_failed';
    if (msg === 'batch_scope_required' || msg === 'zoll_routing_forbidden') {
      return json({ success: false, error: msg }, 400);
    }
    return json({ success: false, error: 'batch_failed' }, 500);
  }
};
