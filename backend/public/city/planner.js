// The planner reuses the map, time selector and live detail card from city.js.
function createPlanner(renderBrowse) {
  let active = false,
    request,
    places = [],
    result,
    loading = '',
    error = '';
  const empty = {
    stale: 'Güncel İSPARK verisi bekleniyor. Eski ölçümlerle öneri yapılmıyor.',
    forecast: 'Bu varış için henüz tahmin yok. Şimdi seçeneğini deneyin.',
    nearby:
      'Yakında, seçtiğiniz süre boyunca açık ve boş yeri olan bir tesis bulunamadı. Süreyi veya hedefi değiştirebilirsiniz.',
    walk: '30 dakika içinde yürünebilecek bir rota bulunamadı. Başka bir hedef seçin.',
  };
  const price = (p) => (p.price == null ? 'Ücret belirsiz' : fmt(p.price) + ' ₺');
  const walk = (p) => p.minutes + ' dk · ' + fmt(p.meters) + ' m';
  function cancel() {
    request?.abort();
    request = null;
    loading = error = '';
  }
  function clear() {
    cancel();
    clearTimeout(debounce);
    closeDetail();
    clearGeo();
    $('destination').removeAttribute('title');
    places = [];
    result = null;
  }
  function switchTo(on) {
    if (active === on) return;
    const target = on && targetChosen ? { ...position, label: 'Haritada seçilen nokta' } : null;
    clear();
    active = on;
    document.body.classList.toggle('planning', on);
    $('browse-fields').hidden = $('key').hidden = on;
    $('plan-fields').hidden = $('sharing').hidden = $('rank-key').hidden = !on;
    $('smart').setAttribute('aria-pressed', String(on));
    $('browse').setAttribute('aria-pressed', String(!on));
    $('destination').value = '';
    $('pick').hidden = !map;
    if (map) toggleList(false);
    if (target) return select(target);
    if (on && map) fit(parks);
    if (on) render(true);
    else {
      $('target-tools').hidden = !map;
      renderBrowse(true);
    }
  }
  function reset() {
    clear();
    $('destination').value = '';
    $('hours').value = '2';
    $('priority').value = 'balanced';
    horizon = 0;
    if (map) {
      toggleList(false);
      fit(parks);
    }
    render(true);
  }
  function pick() {
    const start = !picking;
    clear();
    $('destination').value = '';
    if (map) toggleList(false);
    picking = start;
    targetState();
    if (start) $('notice').textContent = 'Gideceğiniz noktaya dokunun veya merkezi seçin.';
    render();
  }
  async function post(path, body, busy, apply, quiet = false) {
    cancel();
    const current = (request = new AbortController());
    if (!quiet) {
      loading = busy;
      render(false);
    }
    try {
      const r = await fetch('/api/city/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.any([current.signal, AbortSignal.timeout(17000)]),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      if (!current.signal.aborted) apply(data);
    } catch (e) {
      if (!current.signal.aborted) {
        result = null;
        error = e.name === 'Error' ? e.message : 'Bağlantı kurulamadı. Tekrar deneyin.';
      }
    } finally {
      if (request === current) {
        request = null;
        loading = '';
        render(!quiet);
      }
    }
  }
  function select(point) {
    clear();
    position = { lat: point.lat, lng: point.lng };
    targetChosen = true;
    targetState();
    $('destination').value = point.label;
    $('destination').title = point.label;
    if (map) me = new maplibregl.Marker({ color: '#195ac2' }).setLngLat(coords(position)).addTo(map);
    if (small.matches) toggleList(true);
    refresh();
  }
  function refresh(quiet = true) {
    if (!position) {
      render();
      return;
    }
    if (stale) {
      cancel();
      result = null;
      error = empty.stale;
      render();
      return;
    }
    if (quiet && request) return;
    const plan = { ...position, horizon, hours: +$('hours').value, mode: $('priority').value };
    post(
      'recommendations',
      plan,
      'Rotalar ve tarifeler karşılaştırılıyor…',
      (data) => {
        result = data;
      },
      quiet && !!result,
    );
  }
  function changed() {
    if (position) {
      closeDetail();
      result = null;
      refresh(false);
    } else render();
  }
  function summaryRow(p) {
    const c = p.choice,
      row = node('button', '', 'row suggestion');
    row.dataset.park = p.id;
    row.setAttribute('aria-current', String(selected === p.id));
    const top = node('div', '', 'choice-head');
    top.append(node('b', p.rank, 'rank'), node('span', p.name, 'name'));
    const facts = node('div', '', 'choice-facts');
    for (const [main, caption] of [
      [c.minutes + ' dk', fmt(c.meters) + ' m yürüme'],
      [price(c), $('hours').value + ' saat'],
      [fmt(c.free), horizon ? 'tahmini boş' : 'boş yer'],
    ]) {
      const fact = node('div', '');
      fact.append(node('b', main), node('span', caption));
      facts.append(fact);
    }
    const reason = node('div', '', 'choice-reason');
    const labels = [...c.reasons];
    if (!labels.length) labels.push(meta(p));
    if (c.free <= 3) labels.push('Az yer kaldı');
    reason.append(node('span', labels.join(' · ')));
    reason.insertAdjacentHTML('beforeend', icon('directions'));
    row.append(top, facts, reason);
    row.onclick = () => choose(p.id);
    return row;
  }
  function render(move = false) {
    if (!active) return;
    visible = [];
    for (const item of result?.items ?? []) {
      const live = parks.find((p) => p.id === item.id);
      if (!live) continue;
      visible.push({ ...live, live, free: item.free, choice: item, rank: visible.length + 1 });
    }
    if (selected && !byId(selected)) closeDetail();
    updateTiming();
    const fragment = document.createDocumentFragment();
    if (small.matches && position && !visible.length && !loading && (error || result?.reason))
      toggleList(true);
    let label = 'Hedef seçin';
    if (loading || error || result?.reason) {
      label = loading ? 'Hesaplanıyor…' : 'Sonuç alınamadı';
      fragment.append(node('p', loading || error || empty[result.reason], 'empty'));
      if (error && position) {
        const retry = node('button', 'Tekrar dene', 'retry');
        retry.onclick = () => (stale ? load() : refresh(false));
        fragment.append(retry);
      }
    } else if (places.length) {
      label = 'Hedefi doğrulayın';
      for (const place of places) {
        const button = node('button', place.label, 'row place');
        button.insertAdjacentHTML('afterbegin', icon('pin'));
        button.onclick = () => select(place);
        fragment.append(button);
      }
    } else if (result) {
      label = visible.length + ' öneri · ' + result.compared + ' aday';
      for (const p of visible) fragment.append(summaryRow(p));
      const explainer = node('details', '', 'method');
      explainer.append(
        node('summary', 'Nasıl sıralandı?'),
        node(
          'p',
          'Yakındaki en fazla 16 uygun tesisin yaya rotaları incelenir. 30 dakika içinde ulaşılabilen en yakın 8 seçenek karşılaştırılır. Tesisin park süresince açık olması gerekir.',
        ),
        node(
          'p',
          'Dengeli sıralamada yürüyüş %45, boş yer %30, ücret %25 ağırlık taşır. Diğer tercihler seçtiğiniz ölçütü önce kullanır.',
        ),
        node(
          'p',
          result.compared +
            ' seçenekten ' +
            result.priced +
            ' tanesinin tarifesi hesaplandı. Belirsiz ücretler ücretsiz sayılmaz. Tutarlar standart araç içindir.',
        ),
        node(
          'p',
          'Yürüyüş süreleri tahminidir. ' +
            (horizon ? 'Boş yer tahminleri ' + clock(result.issuedAt) + ' verisine dayanır. ' : '') +
            'Yer garantisi yoktur.',
        ),
      );
      fragment.append(explainer);
    } else if (!picking) {
      const hint = node('div', '', 'plan-hint');
      hint.append(
        node('b', 'Hedefinize en uygun 3 otopark'),
        node('p', 'Adres veya yer adı arayın. Yürüyüş süresini, toplam ücreti ve boş yerleri karşılaştırın.'),
      );
      fragment.append(hint);
    }
    const list = $('results'),
      expanded = list.querySelector('.method')?.open,
      scroll = list.scrollTop;
    list.replaceChildren(fragment);
    if (expanded && list.querySelector('.method')) list.querySelector('.method').open = true;
    list.scrollTop = move ? 0 : scroll;
    $('count').textContent = label;
    if (horizon && result?.issuedAt && visible.length) {
      const early = visible.some((p) => p.choice.basis !== 'site');
      $('timing').textContent =
        clock(Date.parse(result.issuedAt) + horizon * 60000) + ' · ' + (early ? 'Ön tahmin' : 'Tahmin');
    }
    $('pick').innerHTML = icon('map') + (picking ? 'İptal' : 'Haritadan seç');
    $('rank-key').hidden = !position || !visible.length;
    $('target-tools').hidden = !picking;
    if (selected) showInfo(byId(selected));
    drawMarkers();
    if (move && map && position && $('map').clientWidth) fit([position, ...visible]);
  }
  function detail(p) {
    const panel = $('walk-info');
    panel.hidden = !p.choice;
    panel.replaceChildren();
    if (!p.choice) return;
    const c = p.choice,
      link = node('a', 'Yürüme rotası ↗');
    link.href =
      'https://www.google.com/maps/dir/?api=1&origin=' +
      p.lat +
      ',' +
      p.lng +
      '&destination=' +
      position.lat +
      ',' +
      position.lng +
      '&travelmode=walking';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    panel.append(node('b', walk(c) + ' · ' + price(c) + ' / ' + $('hours').value + ' saat'), link);
    if (horizon)
      panel.append(
        node(
          'div',
          clock(Date.parse(result.issuedAt) + horizon * 60000) + ' için tahmini ' + fmt(c.free) + ' boş yer',
        ),
      );
  }
  $('browse').onclick = () => switchTo(false);
  $('smart').onclick = () => switchTo(true);
  $('priority').onchange = $('hours').onchange = changed;
  $('pick').onclick = pick;
  $('here').onclick = () => {
    clear();
    $('destination').value = '';
    render();
    locate();
  };
  $('destination').oninput = () => {
    clear();
    render();
  };
  $('destination-form').onsubmit = (e) => {
    e.preventDefault();
    const q = $('destination').value.trim();
    if (q.length < 3) return;
    clear();
    $('destination').blur();
    if (small.matches) toggleList(true);
    post('places', { q }, 'Adres aranıyor…', (data) => {
      places = data.places;
      if (!places.length) error = 'Bu adres bulunamadı. İlçe adını ekleyin veya haritadan seçin.';
    });
  };
  return {
    get active() {
      return active;
    },
    select,
    render,
    changed,
    refresh,
    detail,
    pick,
    reset,
  };
}
