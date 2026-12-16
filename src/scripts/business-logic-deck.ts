interface SimItem {
  id: string;
  brand: string;
  name: string;
  mode: 'baku_stock' | 'europe_preorder';
  country: string;
  cargoClass: string;
  priceAzn: number;
  grams: number;
  checked: boolean;
}

interface StageInfo {
  stepNo: string;
  title: string;
  desc: string;
  notify: string;
}

interface DeckPayload {
  usdAzn: number;
  customsFreeLimitUsd: number;
  customsDutyRate: number;
  simulatorItems: SimItem[];
  shipmentStages: StageInfo[];
}

function classifyParcel(item: SimItem): 'baku_stock' | 'eu_dry' | 'eu_liquid' | 'uk_dry' | 'uk_liquid' {
  if (item.mode === 'baku_stock') return 'baku_stock';
  const isLiq = item.cargoClass === 'perfume_aerosol_liquid';
  if (item.country === 'GB') return isLiq ? 'uk_liquid' : 'uk_dry';
  return isLiq ? 'eu_liquid' : 'eu_dry';
}

function cargoFee(grams: number, wh: 'BAKU' | 'DE' | 'UK'): { min: number; max: number } {
  if (wh === 'BAKU') return { min: 0, max: 0 };
  const g = grams > 0 ? grams : 200;
  if (g <= 250) return { min: 5, max: 8 };
  if (g <= 500) return { min: 8, max: 13 };
  if (g <= 1000) return { min: 13, max: 20 };
  const blocks = Math.ceil(g / 500);
  return { min: blocks * 6, max: blocks * 9 };
}

export function initBusinessLogicDeck(): void {
  const root = document.getElementById('bl-deck-root');
  const dataEl = document.getElementById('bl-data');
  if (!root || !dataEl) return;

  let payload: DeckPayload;
  try {
    payload = JSON.parse(dataEl.textContent || '{}') as DeckPayload;
  } catch {
    return;
  }

  const slides = Array.from(root.querySelectorAll<HTMLElement>('.bl-slide'));
  const pills = Array.from(root.querySelectorAll<HTMLButtonElement>('.bl-pill'));
  const counter = document.getElementById('bl-counter');
  const btnPrev = document.getElementById('bl-prev');
  const btnNext = document.getElementById('bl-next');
  const btnTheme = document.getElementById('bl-theme');
  const btnPrint = document.getElementById('bl-print');
  const btnFullscreen = document.getElementById('bl-fullscreen');
  const btnOverview = document.getElementById('bl-overview-open');
  const btnCloseOverview = document.getElementById('bl-overview-close');
  const overviewModal = document.getElementById('bl-overview');
  const overviewGrid = document.getElementById('bl-overview-grid');

  let current = 0;

  const showSlide = (idx: number) => {
    current = (idx + slides.length) % slides.length;
    slides.forEach((el, i) => el.classList.toggle('is-active', i === current));
    pills.forEach((pill, i) => {
      const on = i === current;
      pill.classList.toggle('is-active', on);
      if (on) pill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    });
    if (counter) {
      counter.textContent = `${String(current + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
    }
  };

  pills.forEach((p) => p.addEventListener('click', () => showSlide(Number(p.dataset.goto ?? 0))));
  btnPrev?.addEventListener('click', () => showSlide(current - 1));
  btnNext?.addEventListener('click', () => showSlide(current + 1));

  if (overviewGrid) {
    overviewGrid.replaceChildren();
    slides.forEach((s, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bl-overview__item';
      const numEl = document.createElement('div');
      numEl.style.cssText = 'font-size:12px;font-weight:700;color:var(--l-emerald-mid)';
      numEl.textContent = `SLAYD ${String(i + 1).padStart(2, '0')}`;
      const titleEl = document.createElement('div');
      titleEl.style.cssText = 'font-size:12px;font-weight:600;margin-top:4px';
      titleEl.textContent = s.dataset.title || `Slayd ${i + 1}`;
      btn.append(numEl, titleEl);
      btn.addEventListener('click', () => {
        showSlide(i);
        overviewModal?.setAttribute('hidden', '');
      });
      overviewGrid.appendChild(btn);
    });
  }

  btnOverview?.addEventListener('click', () => overviewModal?.removeAttribute('hidden'));
  btnCloseOverview?.addEventListener('click', () => overviewModal?.setAttribute('hidden', ''));
  overviewModal?.addEventListener('click', (e) => {
    if (e.target === overviewModal) overviewModal.setAttribute('hidden', '');
  });

  btnTheme?.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'pearl' ? 'emerald-night' : 'pearl';
    root.setAttribute('data-theme', next);
    btnTheme.textContent = next === 'pearl' ? 'Gecə · Obsidian' : 'Gündüz · Porcelain';
  });

  btnPrint?.addEventListener('click', () => window.print());
  btnFullscreen?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      root.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  document.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      showSlide(current + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      showSlide(current - 1);
    } else if (e.key === 'g' || e.key === 'G') {
      if (overviewModal?.hasAttribute('hidden')) overviewModal.removeAttribute('hidden');
      else overviewModal?.setAttribute('hidden', '');
    } else if (e.key === 'Escape') {
      overviewModal?.setAttribute('hidden', '');
    } else if (e.key === 'f' || e.key === 'F') {
      btnFullscreen?.click();
    }
  });

  /* SLIDE 03: Swimlane Stage Inspector */
  const STAGE_DATA = [
    { badge: 'MƏRHƏLƏ ①', title: 'Müştəri Sifariş Verir (1 Dəqiqə)', desc: 'Müştəri ad/soyad (latın), +994 telefon, Bakı filialı və 7 simvollu FİN kodunu daxil edir, məhsul qiymətini ödəyir və IRZ-XXXXXX kodu alır.' },
    { badge: 'MƏRHƏLƏ ②', title: 'Cavid (Bakı) Təsdiqi & Avtomatik Bağlama Bölgüsü', desc: 'Sistem Bakı stokunu dərhal rezerv edir; Avropa Quru, Avropa Maye (aylıq) və UK məhsullarını ayrı bağlama qruplarına ayırır.' },
    { badge: 'MƏRHƏLƏ ③', title: 'Samira (Danimarka) Alır & Çek Yükləyir', desc: 'Samira öz panelində yalnız almalı olduğu malları görür; rəsmi mağaza/saytdan alır, qəbzi (“Orijinallıq Pasportu”) yükləyir və anbara göndərir.' },
    { badge: 'MƏRHƏLƏ ④–⑤', title: 'Karqoya 7 Məlumat Ötürülür & Anbardan Uçuş', desc: 'Cavid (Bakı) karqoya API və ya CSV ilə FİN/ad/filial/invoys göndərir; DE/UK anbarı çəkini ölçür, quru və mayeni ayrı reyslə Bakıya göndərir.' },
    { badge: 'MƏRHƏLƏ ⑥–⑦', title: `Gömrük & Smart Customs Təsdiqi ($${payload.customsFreeLimitUsd})`, desc: `Karqo invoysu gömrüyə ötürür; müştəri Smart Customs tətbiqində SİMA/ASAN İmza ilə təsdiqləyir ($${payload.customsFreeLimitUsd}-ə qədər rüsum 0 ₼; Bakı stoku limitə sayılmır).` },
    { badge: 'MƏRHƏLƏ ⑧', title: 'Bakı Filialında Təhvil & Karqo Ödənişi', desc: 'Müştəri filialda çəkiyə görə karqo haqqını ödəyib bağlamanı yerində yoxlayaraq götürür — İrzano-da çəki fərqi riski qalmır.' },
  ];
  const stagePills = Array.from(root.querySelectorAll<HTMLButtonElement>('.bl-stage-pill'));
  const swNodes = Array.from(root.querySelectorAll<SVGGElement>('.bl-sw-node'));
  const elStageBadge = document.getElementById('bl-stage-badge');
  const elStageTitle = document.getElementById('bl-stage-title');
  const elStageDesc = document.getElementById('bl-stage-desc');

  const renderStage = (idx: number) => {
    const d = STAGE_DATA[idx] ?? STAGE_DATA[0];
    if (elStageBadge) elStageBadge.textContent = d.badge;
    if (elStageTitle) elStageTitle.textContent = d.title;
    if (elStageDesc) elStageDesc.textContent = d.desc;
    stagePills.forEach((b, i) => b.classList.toggle('is-active', i === idx));
  };
  stagePills.forEach((b) => b.addEventListener('click', () => renderStage(Number(b.dataset.stage ?? 0))));
  swNodes.forEach((n) => n.addEventListener('click', () => renderStage(Number(n.dataset.stage ?? 0))));
  renderStage(0);

  /* SLIDE 08: Live SVG Routing Simulator (driven by live settings + catalog items) */
  const simItems = payload.simulatorItems.map((x) => ({ ...x }));
  const elSimList = document.getElementById('bl-sim-list');
  const elSimTip = document.getElementById('bl-sim-tip');

  const updateGroupNode = (
    key: string,
    g: { items: string[]; grams: number; azn: number } | undefined,
    edgeInId: string,
    edgeOutId: string,
    nodeId: string,
    txtItemsId: string,
    txtFeeId: string,
    whKey: 'BAKU' | 'DE' | 'UK',
    activeColor: string,
  ) => {
    const edgeIn = document.getElementById(edgeInId);
    const edgeOut = document.getElementById(edgeOutId);
    const node = document.getElementById(nodeId);
    const txtItems = document.getElementById(txtItemsId);
    const txtFee = document.getElementById(txtFeeId);
    const has = Boolean(g);

    if (node) node.style.opacity = has ? '1' : '0.32';
    if (edgeIn) {
      edgeIn.style.opacity = has ? '1' : '0.2';
      edgeIn.setAttribute('stroke', has ? activeColor : '#b8c4bd');
    }
    if (edgeOut) edgeOut.style.opacity = has ? '1' : '0.18';

    if (!txtItems || !txtFee) return;
    if (!has || !g) {
      txtItems.textContent = 'Seçilməyib';
      txtFee.textContent = key === 'baku_stock' ? '$0 Gömrük' : '0 ₼';
    } else {
      txtItems.textContent = `${g.items.join(' + ')} (${g.grams}q)`;
      const fee = cargoFee(g.grams, whKey);
      txtFee.textContent = fee.max === 0 ? '$0 Gömrük · 0 ₼' : `~${fee.min}–${fee.max} ₼ karqo`;
    }
  };

  const renderSim = () => {
    if (!elSimList) return;
    elSimList.replaceChildren();
    simItems.forEach((item, i) => {
      const label = document.createElement('label');
      label.className = `bl-sim-item ${item.checked ? 'is-checked' : ''}`;

      const left = document.createElement('div');
      left.className = 'bl-sim-item__left';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(item.checked);
      cb.addEventListener('change', () => {
        simItems[i].checked = cb.checked;
        renderSim();
      });

      const info = document.createElement('div');
      info.style.minWidth = '0';

      const title = document.createElement('div');
      title.className = 'bl-sim-item__title';
      title.textContent = `${item.brand} · ${item.name}`;

      const meta = document.createElement('div');
      meta.className = 'bl-sim-item__meta';
      meta.textContent = `${item.grams} qram`;

      info.append(title, meta);
      left.append(cb, info);

      const price = document.createElement('span');
      price.className = 'bl-sim-item__price';
      price.textContent = `${item.priceAzn} ₼`;

      label.append(left, price);
      elSimList.appendChild(label);
    });

    const selected = simItems.filter((x) => x.checked);
    let totalAzn = 0;
    let bakuAzn = 0;
    let cbAzn = 0;
    let reqFin = false;
    const groups = new Map<string, { items: string[]; grams: number; azn: number }>();

    selected.forEach((item) => {
      const pType = classifyParcel(item);
      totalAzn += item.priceAzn;
      if (pType === 'baku_stock') bakuAzn += item.priceAzn;
      else {
        cbAzn += item.priceAzn;
        reqFin = true;
      }
      const g = groups.get(pType) ?? { items: [], grams: 0, azn: 0 };
      g.items.push(item.brand);
      g.grams += item.grams;
      g.azn += item.priceAzn;
      groups.set(pType, g);
    });

    const rate = payload.usdAzn > 0 ? payload.usdAzn : 1.7;
    const limitUsd = payload.customsFreeLimitUsd > 0 ? payload.customsFreeLimitUsd : 300;
    const usd = Math.round((cbAzn / rate) * 100) / 100;
    const over = usd > limitUsd;
    const duty = over ? Math.round((usd - limitUsd) * rate * payload.customsDutyRate * 100) / 100 : 0;
    const pct = Math.min(1, usd / limitUsd);

    const setText = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setText('bl-sim-total', `${totalAzn} ₼`);
    setText('bl-sim-parcels', `${groups.size} ayrı bağlama`);
    setText('bl-sim-fin', reqFin ? 'FİN: Tələb olunur' : 'FİN: Lazım deyil');
    setText('bl-sim-usd', `$${usd.toFixed(2)}`);
    setText('bl-sim-baku', `${bakuAzn} ₼`);
    setText('bl-sim-duty', duty > 0 ? `${duty.toFixed(2)} ₼` : '0 ₼');
    document.getElementById('bl-sim-duty')?.setAttribute('fill', duty > 0 ? 'var(--l-danger)' : 'var(--l-emerald-mid)');

    const arc = document.getElementById('bl-gauge-arc');
    if (arc) {
      arc.setAttribute('stroke-dashoffset', (204.2 * (1 - pct)).toFixed(1));
      arc.setAttribute('stroke', over ? 'var(--l-danger)' : pct > 0.8 ? 'var(--l-gold-bright)' : 'var(--l-emerald-mid)');
    }

    const pill = document.getElementById('bl-sim-status-pill');
    const pillTxt = document.getElementById('bl-sim-status-txt');
    if (pill && pillTxt) {
      pill.setAttribute('fill', over ? '#fdf1ef' : '#edf2ec');
      pillTxt.setAttribute('fill', over ? '#8c2d19' : '#0f1610');
      pillTxt.textContent = over
        ? `LİMİT AŞILDI (+$${(usd - limitUsd).toFixed(0)})`
        : `Güzəşt ($${Math.max(0, limitUsd - usd).toFixed(0)} qalıq)`;
    }

    updateGroupNode('baku_stock', groups.get('baku_stock'), 'bl-edge-baku', 'bl-out-baku', 'bl-node-baku', 'bl-txt-baku-items', 'bl-txt-baku-fee', 'BAKU', '#165335');
    updateGroupNode('eu_dry', groups.get('eu_dry'), 'bl-edge-eudry', 'bl-out-eudry', 'bl-node-eudry', 'bl-txt-eudry-items', 'bl-txt-eudry-fee', 'DE', '#9a804f');
    updateGroupNode('eu_liquid', groups.get('eu_liquid'), 'bl-edge-euliq', 'bl-out-euliq', 'bl-node-euliq', 'bl-txt-euliq-items', 'bl-txt-euliq-fee', 'DE', '#a4640f');
    updateGroupNode('uk_dry', groups.get('uk_dry'), 'bl-edge-ukdry', 'bl-out-ukdry', 'bl-node-ukdry', 'bl-txt-ukdry-items', 'bl-txt-ukdry-fee', 'UK', '#2b3821');

    const euDry = groups.get('eu_dry');
    if (elSimTip) {
      if (euDry && euDry.grams > 0 && euDry.grams < 250) {
        elSimTip.removeAttribute('hidden');
        const head = document.createElement('strong');
        head.textContent = '250q Qazanc İpucu:';
        const gEl = document.createElement('strong');
        gEl.textContent = `${euDry.grams} q`;
        const remEl = document.createElement('strong');
        remEl.textContent = `${250 - euDry.grams} q`;
        elSimTip.replaceChildren(
          head,
          document.createTextNode(' Almaniya Quru bağlamanız '),
          gEl,
          document.createTextNode('-dır. Eyni baza tarifi daxilində daha '),
          remEl,
          document.createTextNode(' əlavə edə bilərsiniz!')
        );
      } else {
        elSimTip.setAttribute('hidden', '');
      }
    }
  };

  document.getElementById('bl-sim-normal')?.addEventListener('click', () => {
    simItems.forEach((x, idx) => {
      x.checked = idx === 0 || idx === 1 || idx === simItems.length - 1;
    });
    renderSim();
  });
  document.getElementById('bl-sim-over')?.addEventListener('click', () => {
    simItems.forEach((x) => {
      x.checked = true;
    });
    renderSim();
  });
  document.getElementById('bl-sim-autofit')?.addEventListener('click', () => {
    const rate = payload.usdAzn > 0 ? payload.usdAzn : 1.7;
    const maxAzn = payload.customsFreeLimitUsd * rate;
    let running = 0;
    simItems.forEach((item) => {
      if (!item.checked || item.mode === 'baku_stock') return;
      if (running + item.priceAzn <= maxAzn) running += item.priceAzn;
      else item.checked = false;
    });
    renderSim();
  });
  renderSim();

  /* SLIDE 09: 8-Node Tracking Inspector */
  const stNodes = Array.from(root.querySelectorAll<SVGGElement>('.bl-st-node'));
  const elStName = document.getElementById('bl-st-name');
  const elStDesc = document.getElementById('bl-st-desc');
  const elStNotify = document.getElementById('bl-st-notify');

  const renderSt = (idx: number) => {
    const s = payload.shipmentStages[idx] ?? payload.shipmentStages[0];
    if (!s) return;
    if (elStName) elStName.textContent = `${s.stepNo} · ${s.title}:`;
    if (elStDesc) elStDesc.textContent = s.desc;
    if (elStNotify) elStNotify.textContent = s.notify;
    stNodes.forEach((n, i) => {
      const rect = n.querySelector('rect');
      if (rect) rect.setAttribute('stroke-width', i === idx ? '3' : i === 0 || i === 7 ? '2' : '1.8');
    });
  };
  stNodes.forEach((n) => n.addEventListener('click', () => renderSt(Number(n.dataset.st ?? 0))));
  renderSt(0);
}
