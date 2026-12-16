import { describe, expect, it } from 'vitest';
import { buildPickupNetwork, findPickupPoint, pickupCities } from './pickup-network';

describe('pickup-network (Gəl-Al hubs)', () => {
  const customHub = 'Bakı, Nərimanov r., Tabriz küç. 44';

  it('includes Bakı hub, Bakı branches/lockers, Gəncə hubs, Sumqayıt, Abşeron and Regional network', () => {
    const net = buildPickupNetwork(customHub);
    const ids = new Set(net.map((p) => p.id));
    expect(ids.has('pickup')).toBe(true);
    expect(ids.has('ganja_center_branch')).toBe(true);
    expect(ids.has('ganja_locker_247')).toBe(true);
    expect(ids.has('sumgayit_center_branch')).toBe(true);
    expect(ids.has('absheron_xirdalan_branch')).toBe(true);
    expect(ids.has('regions_partner_branch')).toBe(true);
    expect(findPickupPoint('pickup', customHub)?.desc.az).toBe(customHub);
  });

  it('exposes unique localized city dropdown entries with Bakı and Gəncə', () => {
    const cities = pickupCities(customHub, 'az');
    expect(cities.map((c) => c.id)).toEqual(['baku', 'ganja', 'sumgayit', 'absheron', 'regions']);
    expect(cities.find((c) => c.id === 'ganja')?.label).toBe('Gəncə');
  });
});
