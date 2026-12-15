import type { ClientItem } from './basket-client';

// All consumers in a document share a snapshot. A failed fetch must not poison retries.
let pending: Promise<ClientItem[]> | undefined;

export function catalogFeed(): Promise<ClientItem[]> {
  pending ??= fetch('/basket-data.json')
    .then(async response => {
      if (!response.ok) throw new Error('Catalog HTTP ' + response.status);
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error('Invalid catalog');
      return items as ClientItem[];
    })
    .catch(error => {
      pending = undefined;
      throw error;
    });
  return pending;
}
