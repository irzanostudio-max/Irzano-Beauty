import { account } from '../i18n/account';
import {
  BAKU_CENTER,
  ESRI_IMAGERY_TILE,
  ESRI_TOPO_TILE,
  formatCoords,
  isValidCoordPair,
  roundCoord,
  type GeoPlace,
} from '../lib/geo';
import { closeDialog, openDialog } from './dialog';
import { toast } from './toast';

type LeafletMod = typeof import('leaflet');

const TILE_URLS = {
  topo: `${ESRI_TOPO_TILE}/{z}/{y}/{x}`,
  satellite: `${ESRI_IMAGERY_TILE}/{z}/{y}/{x}`,
} as const;

const TILE_ATTRIBUTION = 'Tiles &copy; Esri &middot; OSM';

const langAttr = document.documentElement.lang;
const lang = langAttr === 'ru' || langAttr === 'en' ? langAttr : 'az';
const a = account(lang);

interface ActiveMapState {
  dialog: HTMLDialogElement;
  L: LeafletMod;
  map: import('leaflet').Map;
  layer: import('leaflet').TileLayer;
  style: 'topo' | 'satellite';
  reverseTimer: number;
  searchTimer: number;
  reverseAbort: AbortController | null;
  searchAbort: AbortController | null;
  suppressNextAutoFill: boolean;
  results: GeoPlace[];
  activeResultIndex: number;
}

let active: ActiveMapState | null = null;
let leafletPromise: Promise<LeafletMod> | null = null;

async function loadLeaflet(): Promise<LeafletMod> {
  if (!leafletPromise) {
    leafletPromise = Promise.all([
      import('leaflet'),
      import('leaflet/dist/leaflet.css'),
    ]).then(([mod]) => (mod.default ?? mod) as LeafletMod);
  }
  return leafletPromise;
}

function getForm(dialog: HTMLDialogElement): HTMLFormElement | null {
  return dialog.querySelector<HTMLFormElement>('[data-addr-form="modal"]');
}

function setFieldValue(form: HTMLFormElement, name: string, value: string): void {
  const field = form.elements.namedItem(name);
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    field.value = value;
  }
}

function getFieldValue(form: HTMLFormElement, name: string): string {
  const field = form.elements.namedItem(name);
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) return field.value;
  return '';
}

function syncLabelChips(dialog: HTMLDialogElement): void {
  const form = getForm(dialog);
  const current = form ? getFieldValue(form, 'label').trim().toLowerCase() : '';
  dialog.querySelectorAll<HTMLButtonElement>('[data-addr-label-chip]').forEach((chip) => {
    const target = (chip.dataset.addrLabelChip ?? '').trim().toLowerCase();
    chip.setAttribute('aria-pressed', current === target ? 'true' : 'false');
  });
}

function updatePinBadge(dialog: HTMLDialogElement): void {
  const form = getForm(dialog);
  const badge = dialog.querySelector<HTMLElement>('[data-addr-pin-badge]');
  if (!form || !badge) return;
  const lat = Number(getFieldValue(form, 'latitude'));
  const lon = Number(getFieldValue(form, 'longitude'));
  const has = getFieldValue(form, 'latitude') !== '' && getFieldValue(form, 'longitude') !== '' && isValidCoordPair(lat, lon);
  badge.hidden = !has;
}

function updateStatusCard(
  dialog: HTMLDialogElement,
  status: 'idle' | 'loading' | 'resolved' | 'error',
  chipText: string,
  title: string,
  subtitle: string,
  lat: number,
  lon: number,
): void {
  const card = dialog.querySelector<HTMLElement>('[data-addr-map-status]');
  const chip = dialog.querySelector<HTMLElement>('[data-addr-map-chip-text]');
  const titleEl = dialog.querySelector<HTMLElement>('[data-addr-map-title]');
  const subEl = dialog.querySelector<HTMLElement>('[data-addr-map-subtitle]');
  const coordsEl = dialog.querySelector<HTMLElement>('[data-addr-map-coords]');
  if (card) card.dataset.addrMapStatus = status;
  if (chip) chip.textContent = chipText;
  if (titleEl) titleEl.textContent = title;
  if (subEl) subEl.textContent = subtitle;
  if (coordsEl) coordsEl.textContent = formatCoords(lat, lon);
}

function applyPlaceToForm(dialog: HTMLDialogElement, place: GeoPlace, overwriteAddress = true): void {
  const form = getForm(dialog);
  if (!form) return;
  setFieldValue(form, 'latitude', String(roundCoord(place.lat)));
  setFieldValue(form, 'longitude', String(roundCoord(place.lon)));
  setFieldValue(form, 'placeName', place.placeName || place.title);
  if (overwriteAddress) {
    if (place.line1) setFieldValue(form, 'line1', place.line1);
    if (place.city) setFieldValue(form, 'city', place.city);
    setFieldValue(form, 'region', place.region || '');
    if (place.postal) setFieldValue(form, 'postal', place.postal);
  }
  updatePinBadge(dialog);
}

function hideResults(state: ActiveMapState): void {
  const list = state.dialog.querySelector<HTMLUListElement>('[data-addr-map-results]');
  const input = state.dialog.querySelector<HTMLInputElement>('[data-addr-map-search-input]');
  const landmarks = state.dialog.querySelector<HTMLElement>('[data-addr-map-landmarks]');
  if (list) list.hidden = true;
  if (landmarks) landmarks.hidden = false;
  if (input) input.setAttribute('aria-expanded', 'false');
  state.activeResultIndex = -1;
}

function renderResults(state: ActiveMapState, places: GeoPlace[], message = ''): void {
  const list = state.dialog.querySelector<HTMLUListElement>('[data-addr-map-results]');
  const input = state.dialog.querySelector<HTMLInputElement>('[data-addr-map-search-input]');
  const landmarks = state.dialog.querySelector<HTMLElement>('[data-addr-map-landmarks]');
  if (!list || !input) return;

  list.replaceChildren();
  state.results = places;
  state.activeResultIndex = -1;

  if (message) {
    const li = document.createElement('li');
    li.className = 'addr-map-results__msg';
    li.textContent = message;
    list.append(li);
    list.hidden = false;
    if (landmarks) landmarks.hidden = true;
    input.setAttribute('aria-expanded', 'true');
    return;
  }

  if (places.length === 0) {
    hideResults(state);
    return;
  }

  if (landmarks) landmarks.hidden = true;

  places.forEach((place, idx) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'addr-map-result';
    btn.dataset.resultIdx = String(idx);

    const svgNS = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(svgNS, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z');
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('cx', '12');
    dot.setAttribute('cy', '10');
    dot.setAttribute('r', '2.5');
    icon.append(path, dot);

    const textWrap = document.createElement('span');
    const title = document.createElement('span');
    title.className = 'addr-map-result__title';
    title.textContent = place.title;
    const sub = document.createElement('span');
    sub.className = 'addr-map-result__sub';
    sub.textContent = place.subtitle || formatCoords(place.lat, place.lon);
    textWrap.append(title, sub);

    btn.append(icon, textWrap);
    btn.addEventListener('click', () => selectSearchResult(state, place));
    li.append(btn);
    list.append(li);
  });

  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}

function setActiveResult(state: ActiveMapState, nextIdx: number): void {
  const list = state.dialog.querySelector<HTMLUListElement>('[data-addr-map-results]');
  if (!list || state.results.length === 0) return;
  const clamped = ((nextIdx % state.results.length) + state.results.length) % state.results.length;
  state.activeResultIndex = clamped;
  list.querySelectorAll<HTMLElement>('.addr-map-result').forEach((el, i) => {
    const isAct = i === clamped;
    el.classList.toggle('is-active', isAct);
    el.parentElement?.setAttribute('aria-selected', isAct ? 'true' : 'false');
    if (isAct) el.scrollIntoView({ block: 'nearest' });
  });
}

function selectSearchResult(state: ActiveMapState, place: GeoPlace): void {
  const input = state.dialog.querySelector<HTMLInputElement>('[data-addr-map-search-input]');
  const clearBtn = state.dialog.querySelector<HTMLButtonElement>('[data-addr-map-search-clear]');
  if (input) input.value = place.title;
  if (clearBtn) clearBtn.hidden = false;
  hideResults(state);

  applyPlaceToForm(state.dialog, place, true);
  updateStatusCard(state.dialog, 'resolved', a.mapPinConfirmed, place.title, place.subtitle, place.lat, place.lon);

  // Prevent the resulting flyTo moveend from overwriting the crisp selected search result.
  state.suppressNextAutoFill = true;
  state.map.flyTo([place.lat, place.lon], Math.max(state.map.getZoom(), 16), {
    animate: true,
    duration: 0.7,
  });
}

async function runSearch(state: ActiveMapState, query: string, autoSelectTop = false, fromSubmit = false): Promise<void> {
  const trimmed = query.trim();
  const btn = state.dialog.querySelector<HTMLButtonElement>('[data-addr-map-search-btn]');
  if (trimmed.length < 2) {
    hideResults(state);
    if (fromSubmit) toast(a.mapSearchShort, { type: 'warning', id: 'addr-map-search-msg' });
    return;
  }

  state.searchAbort?.abort();
  const controller = new AbortController();
  state.searchAbort = controller;

  if (btn) {
    btn.disabled = true;
    btn.textContent = a.mapSearching;
  }

  try {
    const res = await fetch(
      `/api/geo?mode=search&q=${encodeURIComponent(trimmed)}&lang=${lang}`,
      { signal: controller.signal, headers: { Accept: 'application/json' } },
    );
    if (!res.ok) throw new Error('search_failed');
    const data = (await res.json()) as { ok?: boolean; results?: GeoPlace[] };
    if (state !== active || controller.signal.aborted) return;

    const results = Array.isArray(data.results) ? data.results : [];
    if (results.length === 0) {
      renderResults(state, [], a.mapNoResults);
      if (fromSubmit) toast(a.mapNoResults, { type: 'info', id: 'addr-map-search-msg' });
      return;
    }
    if (autoSelectTop) {
      selectSearchResult(state, results[0]);
      return;
    }
    renderResults(state, results);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (state !== active) return;
    renderResults(state, [], a.mapSearchUnavailable);
    if (fromSubmit) toast(a.mapSearchUnavailable, { type: 'error', id: 'addr-map-search-msg' });
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = a.mapSearchAction;
    }
  }
}

async function runReverseGeocode(state: ActiveMapState, lat: number, lon: number, overwriteForm = true): Promise<void> {
  state.reverseAbort?.abort();
  const controller = new AbortController();
  state.reverseAbort = controller;

  updateStatusCard(state.dialog, 'loading', a.mapResolving, a.mapResolving, '', lat, lon);

  try {
    const res = await fetch(
      `/api/geo?mode=reverse&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&lang=${lang}`,
      { signal: controller.signal, headers: { Accept: 'application/json' } },
    );
    if (!res.ok) throw new Error('reverse_failed');
    const data = (await res.json()) as { ok?: boolean; results?: GeoPlace[] };
    if (state !== active || controller.signal.aborted) return;

    const place = Array.isArray(data.results) ? data.results[0] : undefined;
    if (place) {
      applyPlaceToForm(state.dialog, { ...place, lat: roundCoord(lat), lon: roundCoord(lon) }, overwriteForm);
      updateStatusCard(state.dialog, 'resolved', a.mapPinConfirmed, place.title, place.subtitle, lat, lon);
    } else {
      const form = getForm(state.dialog);
      if (form && overwriteForm) {
        setFieldValue(form, 'latitude', String(roundCoord(lat)));
        setFieldValue(form, 'longitude', String(roundCoord(lon)));
        updatePinBadge(state.dialog);
      }
      updateStatusCard(state.dialog, 'resolved', a.mapPinConfirmed, formatCoords(lat, lon), '', lat, lon);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (state !== active) return;
    const form = getForm(state.dialog);
    if (form && overwriteForm) {
      setFieldValue(form, 'latitude', String(roundCoord(lat)));
      setFieldValue(form, 'longitude', String(roundCoord(lon)));
      updatePinBadge(state.dialog);
    }
    updateStatusCard(state.dialog, 'error', a.mapPinConfirmed, formatCoords(lat, lon), a.mapReadyHint, lat, lon);
  }
}

function destroyActive(): void {
  if (!active) return;
  window.clearTimeout(active.reverseTimer);
  window.clearTimeout(active.searchTimer);
  active.reverseAbort?.abort();
  active.searchAbort?.abort();
  try {
    active.map.remove();
  } catch {
    // Ignore if already torn down during DOM swap.
  }
  active = null;
}

function bindDialogControls(state: ActiveMapState): void {
  const { dialog } = state;
  if (dialog.dataset.addrControlsBound === '1') return;
  dialog.dataset.addrControlsBound = '1';

  const searchForm = dialog.querySelector<HTMLFormElement>('[data-addr-map-search-form]');
  const searchInput = dialog.querySelector<HTMLInputElement>('[data-addr-map-search-input]');
  const searchClear = dialog.querySelector<HTMLButtonElement>('[data-addr-map-search-clear]');
  const zoomInBtn = dialog.querySelector<HTMLButtonElement>('[data-addr-map-zoom-in]');
  const zoomOutBtn = dialog.querySelector<HTMLButtonElement>('[data-addr-map-zoom-out]');
  const locateBtn = dialog.querySelector<HTMLButtonElement>('[data-addr-map-locate]');
  const styleBtn = dialog.querySelector<HTMLButtonElement>('[data-addr-map-style]');
  const expandBtn = dialog.querySelector<HTMLButtonElement>('[data-addr-map-expand]');
  const shell = dialog.querySelector<HTMLElement>('[data-addr-map-shell]');
  const pinResetBtn = dialog.querySelector<HTMLButtonElement>('[data-addr-pin-reset]');
  const form = getForm(dialog);

  // Explicit search button / Enter submission
  searchForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!active || active.dialog !== dialog || !searchInput) return;
    if (active.activeResultIndex >= 0 && active.results[active.activeResultIndex]) {
      selectSearchResult(active, active.results[active.activeResultIndex]);
      return;
    }
    window.clearTimeout(active.searchTimer);
    void runSearch(active, searchInput.value, true, true);
  });

  // Live debounced autocomplete
  searchInput?.addEventListener('input', () => {
    if (!active || active.dialog !== dialog) return;
    const val = searchInput.value;
    if (searchClear) searchClear.hidden = val.length === 0;
    window.clearTimeout(active.searchTimer);
    if (val.trim().length < 2) {
      hideResults(active);
      return;
    }
    active.searchTimer = window.setTimeout(() => {
      if (active && active.dialog === dialog) void runSearch(active, val, false);
    }, 320);
  });

  searchInput?.addEventListener('keydown', (e) => {
    if (!active || active.dialog !== dialog) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveResult(active, active.activeResultIndex + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveResult(active, active.activeResultIndex - 1);
    } else if (e.key === 'Escape') {
      const list = dialog.querySelector<HTMLElement>('[data-addr-map-results]');
      if (list && !list.hidden) {
        e.stopPropagation();
        e.preventDefault();
        hideResults(active);
      }
    }
  });

  searchClear?.addEventListener('click', () => {
    if (!active || active.dialog !== dialog || !searchInput) return;
    searchInput.value = '';
    searchClear.hidden = true;
    hideResults(active);
    searchInput.focus();
  });

  // Hide dropdown on outside click inside modal
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      closeDialog(dialog);
      return;
    }
    if (!active || active.dialog !== dialog) return;
    if (!(e.target as HTMLElement).closest('.addr-map-search-wrap')) hideResults(active);
  });

  // Landmark quick chips
  dialog.querySelectorAll<HTMLButtonElement>('[data-addr-map-landmark]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (!active || active.dialog !== dialog) return;
      try {
        const lm = JSON.parse(chip.dataset.addrMapLandmark ?? '{}') as { lat?: number; lon?: number; zoom?: number };
        if (!isValidCoordPair(lm.lat, lm.lon)) return;
        hideResults(active);
        active.map.flyTo([lm.lat!, lm.lon!], lm.zoom ?? 16, { animate: true, duration: 0.65 });
      } catch {
        // Ignore malformed preset.
      }
    });
  });

  // Custom map controls
  zoomInBtn?.addEventListener('click', () => active?.dialog === dialog && active.map.zoomIn());
  zoomOutBtn?.addEventListener('click', () => active?.dialog === dialog && active.map.zoomOut());

  locateBtn?.addEventListener('click', () => {
    if (!active || active.dialog !== dialog) return;
    if (!navigator.geolocation) {
      toast(a.mapLocateFailed, { type: 'error' });
      return;
    }
    locateBtn.classList.add('is-loading');
    locateBtn.disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        locateBtn.classList.remove('is-loading');
        locateBtn.disabled = false;
        if (!active || active.dialog !== dialog) return;
        const { latitude, longitude } = pos.coords;
        active.map.flyTo([latitude, longitude], 17, { animate: true, duration: 0.8 });
        toast(a.mapLocated, { type: 'success', id: 'addr-map-locate' });
      },
      (err) => {
        locateBtn.classList.remove('is-loading');
        locateBtn.disabled = false;
        const denied = err.code === err.PERMISSION_DENIED;
        toast(denied ? a.mapLocateDenied : a.mapLocateFailed, { type: 'error' });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });

  styleBtn?.addEventListener('click', () => {
    if (!active || active.dialog !== dialog) return;
    const nextStyle: 'topo' | 'satellite' = active.style === 'topo' ? 'satellite' : 'topo';
    const canvas = dialog.querySelector<HTMLElement>('[data-addr-map-canvas]');
    active.style = nextStyle;
    active.layer.setUrl(TILE_URLS[nextStyle]);
    canvas?.classList.toggle('is-satellite', nextStyle === 'satellite');
    styleBtn.setAttribute('aria-pressed', nextStyle === 'satellite' ? 'true' : 'false');
    styleBtn.title = nextStyle === 'satellite' ? a.mapStyleEditorial : a.mapStyleMinimal;
    styleBtn.setAttribute('aria-label', styleBtn.title);
    toast(nextStyle === 'satellite' ? a.mapStyleSwitchedSat : a.mapStyleSwitchedMap, {
      type: 'info',
      id: 'addr-map-style',
      duration: 2400,
    });
  });

  expandBtn?.addEventListener('click', () => {
    if (!active || active.dialog !== dialog || !shell) return;
    const expanded = shell.dataset.mapExpanded === 'true';
    shell.dataset.mapExpanded = expanded ? 'false' : 'true';
    expandBtn.setAttribute('aria-pressed', expanded ? 'false' : 'true');
    expandBtn.title = expanded ? a.mapExpand : a.mapCollapse;
    expandBtn.setAttribute('aria-label', expandBtn.title);
    window.setTimeout(() => active?.map.invalidateSize({ animate: false }), 240);
  });

  // Label selector chips
  dialog.querySelectorAll<HTMLButtonElement>('[data-addr-label-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (!form) return;
      setFieldValue(form, 'label', chip.dataset.addrLabelChip ?? '');
      syncLabelChips(dialog);
    });
  });

  const labelField = form?.elements.namedItem('label');
  if (labelField instanceof HTMLInputElement) {
    labelField.addEventListener('input', () => syncLabelChips(dialog));
  }

  pinResetBtn?.addEventListener('click', () => {
    if (!form) return;
    setFieldValue(form, 'latitude', '');
    setFieldValue(form, 'longitude', '');
    setFieldValue(form, 'placeName', '');
    updatePinBadge(dialog);
    toast(a.mapPinReset, { type: 'info' });
  });
}

async function mountMap(dialog: HTMLDialogElement, initialLat: number, initialLon: number, hasExistingCoords: boolean, existingTitle = '', existingSub = ''): Promise<void> {
  destroyActive();

  const canvas = dialog.querySelector<HTMLElement>('[data-addr-map-canvas]');
  if (!canvas) return;
  canvas.replaceChildren();

  const L = await loadLeaflet();
  if (!dialog.open) return;

  const pin = dialog.querySelector<HTMLElement>('[data-addr-center-pin]');
  const map = L.map(canvas, {
    center: [initialLat, initialLon],
    zoom: hasExistingCoords ? 16 : 14,
    zoomControl: false,
    attributionControl: true,
    maxZoom: 19,
    minZoom: 6,
  });

  const layer = L.tileLayer(TILE_URLS.topo, {
    maxNativeZoom: 18,
    maxZoom: 19,
    attribution: TILE_ATTRIBUTION,
  }).addTo(map);
  map.attributionControl.setPrefix(false);

  const state: ActiveMapState = {
    dialog,
    L,
    map,
    layer,
    style: 'topo',
    reverseTimer: 0,
    searchTimer: 0,
    reverseAbort: null,
    searchAbort: null,
    suppressNextAutoFill: false,
    results: [],
    activeResultIndex: -1,
  };
  active = state;

  bindDialogControls(state);

  if (hasExistingCoords) {
    updateStatusCard(dialog, 'resolved', a.mapPinConfirmed, existingTitle || formatCoords(initialLat, initialLon), existingSub, initialLat, initialLon);
  } else {
    updateStatusCard(dialog, 'idle', a.mapDragHint, a.mapReadyHint, '', initialLat, initialLon);
  }

  map.on('movestart', () => {
    pin?.classList.remove('is-dropping');
    pin?.classList.add('is-dragging');
  });

  map.on('moveend', () => {
    if (active !== state) return;
    pin?.classList.remove('is-dragging');
    pin?.classList.remove('is-dropping');
    // Force reflow so ripple replays cleanly on every drop.
    if (pin) void pin.offsetWidth;
    pin?.classList.add('is-dropping');

    const center = map.getCenter();
    if (state.suppressNextAutoFill) {
      state.suppressNextAutoFill = false;
      return;
    }

    window.clearTimeout(state.reverseTimer);
    state.reverseTimer = window.setTimeout(() => {
      if (active === state) void runReverseGeocode(state, center.lat, center.lng, true);
    }, 320);
  });

  // Invalidate size after dialog open animation settles so zero grey corner tiles appear.
  window.requestAnimationFrame(() => map.invalidateSize({ animate: false }));
  window.setTimeout(() => {
    if (active === state) map.invalidateSize({ animate: false });
  }, 260);
}

function resetFormForNew(dialog: HTMLDialogElement): void {
  const form = getForm(dialog);
  if (!form) return;
  form.reset();
  form.querySelector('[data-save-error]')?.remove();
  setFieldValue(form, 'id', '');
  setFieldValue(form, 'latitude', '');
  setFieldValue(form, 'longitude', '');
  setFieldValue(form, 'placeName', '');
  setFieldValue(form, 'recipient', dialog.dataset.defaultRecipient ?? '');
  setFieldValue(form, 'phone', dialog.dataset.defaultPhone ?? '');
  setFieldValue(form, 'city', lang === 'ru' ? 'Баку' : lang === 'en' ? 'Baku' : 'Bakı');
  setFieldValue(form, 'region', '');
  setFieldValue(form, 'postal', '');
  setFieldValue(form, 'line1', '');
  setFieldValue(form, 'line2', '');
  setFieldValue(form, 'notes', '');
  setFieldValue(form, 'label', '');
  const titleEl = dialog.querySelector<HTMLElement>('[data-addr-studio-title]');
  if (titleEl) titleEl.textContent = a.addAddress;
  const searchInput = dialog.querySelector<HTMLInputElement>('[data-addr-map-search-input]');
  const searchClear = dialog.querySelector<HTMLButtonElement>('[data-addr-map-search-clear]');
  if (searchInput) searchInput.value = '';
  if (searchClear) searchClear.hidden = true;
  const shell = dialog.querySelector<HTMLElement>('[data-addr-map-shell]');
  if (shell) shell.dataset.mapExpanded = 'false';
  syncLabelChips(dialog);
  updatePinBadge(dialog);
}

function populateFormForEdit(dialog: HTMLDialogElement, addr: Record<string, unknown>): void {
  const form = getForm(dialog);
  if (!form) return;
  form.reset();
  form.querySelector('[data-save-error]')?.remove();
  for (const [key, value] of Object.entries(addr)) {
    const field = form.elements.namedItem(key);
    if (field instanceof HTMLInputElement && field.type === 'checkbox') {
      field.checked = Boolean(value);
    } else if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      field.value = value === null || value === undefined ? '' : String(value);
    }
  }
  const titleEl = dialog.querySelector<HTMLElement>('[data-addr-studio-title]');
  if (titleEl) titleEl.textContent = a.editAddress;
  const searchInput = dialog.querySelector<HTMLInputElement>('[data-addr-map-search-input]');
  const searchClear = dialog.querySelector<HTMLButtonElement>('[data-addr-map-search-clear]');
  if (searchInput) searchInput.value = '';
  if (searchClear) searchClear.hidden = true;
  const shell = dialog.querySelector<HTMLElement>('[data-addr-map-shell]');
  if (shell) shell.dataset.mapExpanded = 'false';
  syncLabelChips(dialog);
  updatePinBadge(dialog);
}

/**
 * Delegated click controller for opening the luxury Address Map Studio (Add or Edit)
 * and tearing down Leaflet cleanly on close. Safe across account.ts DOM swaps.
 */
export function initAddressMapConcierge(): void {
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const dialog = document.querySelector<HTMLDialogElement>('[data-address-editor]');
    if (!dialog) return;

    if (target.closest('[data-cancel-address]')) {
      closeDialog(dialog);
      return;
    }

    const addTrigger = target.closest<HTMLElement>('[data-addr-open]');
    if (addTrigger) {
      resetFormForNew(dialog);
      openDialog(dialog, {
        trigger: addTrigger,
        initialFocus: dialog.querySelector<HTMLElement>('[data-addr-map-search-input]'),
        onAfterClose: () => destroyActive(),
      });
      void mountMap(dialog, BAKU_CENTER.lat, BAKU_CENTER.lon, false);
      return;
    }

    const editTrigger = target.closest<HTMLElement>('[data-edit-address]');
    if (editTrigger && editTrigger.dataset.editAddress) {
      try {
        const addr = JSON.parse(editTrigger.dataset.editAddress) as Record<string, unknown>;
        populateFormForEdit(dialog, addr);
        const lat = Number(addr.latitude);
        const lon = Number(addr.longitude);
        const hasCoords = addr.latitude !== null && addr.latitude !== undefined && addr.latitude !== '' && isValidCoordPair(lat, lon);
        openDialog(dialog, {
          trigger: editTrigger,
          initialFocus: dialog.querySelector<HTMLElement>('[name=recipient]'),
          onAfterClose: () => destroyActive(),
        });
        const existingTitle = String(addr.placeName || addr.line1 || '');
        const existingSub = [addr.region, addr.city, addr.postal].filter(Boolean).map(String).join(', ');
        void mountMap(
          dialog,
          hasCoords ? lat : BAKU_CENTER.lat,
          hasCoords ? lon : BAKU_CENTER.lon,
          hasCoords,
          existingTitle,
          existingSub,
        );
      } catch {
        // Ignore malformed payload.
      }
    }
  });
}

export function teardownAddressMap(): void {
  destroyActive();
}
