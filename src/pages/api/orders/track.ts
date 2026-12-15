import type { APIRoute } from 'astro';
import { trackOrder } from '../../../lib/orders-repo';
import { guestTracking } from '../../../lib/tracking-input';

export const prerender = false;
const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
export const GET: APIRoute = () =>
  Response.json({ success: false, error: 'post_required' }, { status: 405, headers: { ...headers, Allow: 'POST' } });

export const POST: APIRoute = async ({ request }) => {
  const parsed = guestTracking.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ success: false, error: 'missing_code_or_phone' }, { status: 400, headers });
  }
  const order = await trackOrder(parsed.data.code, parsed.data.phone4);
  if (!order) return Response.json({ success: false, error: 'not_found' }, { status: 404, headers });
  // Never return raw DB rows, customer details, internal notes or the guest credential.
  const { code, status, paymentStatus, createdAt, totalMinAzn, totalMaxAzn } = order;
  const shipments = order.shipments.map(({ status, parcelType, cargoCompany, cargoTrackingId, etaText }) =>
    ({ status, parcelType, cargoCompany, cargoTrackingId, etaText }));
  const events = order.events.map(({ type, createdAt }) => ({ type, createdAt }));
  return Response.json({ success: true, data: { code, status, paymentStatus, createdAt, totalMinAzn, totalMaxAzn, shipments, events } }, { headers });
};
