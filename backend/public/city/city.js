if (new URLSearchParams(location.search).get('embedded') === '1') document.body.classList.add('embedded');
const $ = (id) => document.getElementById(id);
const paths = {
  spark: 'M10 4l2.2 6.8L19 13l-6.8 2.2L10 22l-2.2-6.8L1 13l6.8-2.2zM19 1v6m-3-3h6',
  pin: 'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  search: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  locate:
    'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  refresh: 'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
  close: 'M5 5l14 14M5 19L19 5',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M9 9h6v6H9z',
  list: 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  directions: 'M12 2l10 10-10 10L2 12ZM9 14v-3h6m-2-2 2 2-2 2',
};
function icon(name) {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="${paths[name]}"/></svg>`;
}
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));
const types = { 'KAPALI OTOPARK': 'Kapalı otopark', 'AÇIK OTOPARK': 'Açık otopark', 'YOL ÜSTÜ': 'Yol üstü' };
const title = (s) => s.toLocaleLowerCase('tr').replace(/(^|\s)\p{L}/gu, (c) => c.toLocaleUpperCase('tr'));
const normalize = (s) =>
  s.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i').trim();
const fmt = (n) => n.toLocaleString('tr-TR');
const clock = (d) =>
  new Date(d).toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  });
const small = matchMedia('(max-width:760px)');
const motion = matchMedia('(prefers-reduced-motion:reduce)');
const coords = (p) => [p.lng, p.lat];
const node = (tag, text, cls = '') => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  return el;
};
const kind = (p) => (p.open !== true || p.free === null ? 'muted' : p.free === 0 ? 'full' : 'free');
const summary = (p) =>
  p.open === false
    ? 'Kapalı'
    : p.open === null || p.free === null
      ? 'Belirsiz'
      : p.free === 0
        ? 'Dolu'
        : fmt(p.free) + ' boş';
const meta = (p) => [title(p.district), types[p.type] || p.type].filter(Boolean).join(' · ');
let parks = [],
  visible = [],
  map,
  markers = [],
  selected = null,
  position,
  me,
  onlyFree = false,
  detailRequest,
  horizon = 0,
  forecast,
  loadedAt,
  stale = false;
const byId = (id) => visible.find((p) => p.id === id);
const cityBounds = [
  [26.6, 39.55],
  [31.4, 42.6],
];
function problem(message) {
  $('problem').textContent = message;
  $('problem').hidden = !message;
}
function initMap() {
  try {
    map = new maplibregl.Map({
      container: 'map',
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: [28.98, 41.035],
      zoom: 10,
      maxBounds: cityBounds,
      maxZoom: 18,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('moveend', drawMarkers);
    map.on('resize', drawMarkers);
    map.on('error', () => {
      if (!map.isStyleLoaded() && !map.getStyle()?.layers?.length)
        problem('Harita zemini yüklenemedi. Tesisleri listeden seçebilirsiniz.');
    });
    map.on('style.load', () => {
      if (map.getLayer('water')) map.setPaintProperty('water', 'fill-color', '#a2cce6');
      if (map.getLayer('park')) map.setPaintProperty('park', 'fill-color', '#d4ebdf');
    });
    map.on('load', () => problem(''));
    map.on('click', (event) => {
      if (picking) chooseTarget(event.lngLat);
      else closeDetail();
    });
    new ResizeObserver(() => {
      if ($('map').clientWidth) map.resize();
    }).observe($('stage'));
  } catch {
    map = null;
    $('toggle').hidden = true;
    $('target-tools').hidden = true;
    $('notice').textContent = 'Harita açılamadı. Liste görünümü etkin.';
    problem('Bu cihazda harita açılamadı. Liste görünümünü kullanabilirsiniz.');
    toggleList(true);
  }
}
function toggleList(show) {
  document.body.classList.toggle('list', show);
  $('toggle').innerHTML = show ? icon('map') + 'Harita' : icon('list') + 'Liste';
  if (!show && map) {
    map.resize();
    fit(planner.active && position ? [position, ...visible] : visible);
  }
}
function fit(rows = visible, limit = 15) {
  if (!map || !rows.length) return;
  const bounds = new maplibregl.LngLatBounds();
  rows.forEach((p) => bounds.extend(coords(p)));
  map.fitBounds(bounds, {
    padding: { left: 42, right: 62, top: 78, bottom: 52 },
    duration: motion.matches ? 0 : 480,
    maxZoom: limit,
  });
}
// Group in projected screen pixels so nearby car parks remain selectable at city scale.
function drawMarkers() {
  if (!map || !$('map').clientWidth) return;
  markers.forEach((m) => m.remove());
  markers = [];
  const groups = [];
  const w = $('map').clientWidth,
    h = $('map').clientHeight;
  for (const p of visible) {
    const point = map.project(coords(p));
    if (point.x < -40 || point.x > w + 40 || point.y < -40 || point.y > h + 40) continue;
    let g =
      !planner.active &&
      map.getZoom() < 17 &&
      p.id !== selected &&
      groups.find((g) => g.rows[0].id !== selected && Math.hypot(point.x - g.x, point.y - g.y) < 49);
    if (!g) {
      g = { rows: [], x: point.x, y: point.y };
      groups.push(g);
    }
    g.rows.push(p);
    g.x += (point.x - g.x) / g.rows.length;
    g.y += (point.y - g.y) / g.rows.length;
  }
  for (const { rows, x, y } of groups) {
    const p = rows[0],
      group = rows.length > 1;
    const el = node(
      'button',
      '',
      'pin ' + (group ? 'group' : kind(p)) + (selected === p.id ? ' selected' : ''),
    );
    el.title = group ? rows.length + ' otopark' : p.name + ' · ' + summary(p);
    if (p.choice) {
      el.classList.add('rank-pin');
      el.title = p.rank + '. ' + el.title + ' · ' + p.choice.minutes + ' dk yürüyüş';
    }
    el.setAttribute('aria-label', el.title);
    el.append(node('span', p.rank ?? (group ? rows.length : kind(p) === 'free' ? fmt(p.free) : summary(p))));
    el.onclick = (e) => {
      e.stopPropagation();
      if (picking) return chooseTarget(map.unproject([x, y]));
      if (!group) return choose(p.id);
      closeDetail();
      const z = map.getZoom();
      const bounds = new maplibregl.LngLatBounds();
      rows.forEach((park) => bounds.extend(coords(park)));
      const camera = map.cameraForBounds(bounds, { padding: 65, maxZoom: 17 });
      map.easeTo({
        center: camera?.center ?? coords(p),
        zoom: Math.max(z + 1, camera?.zoom ?? 0),
        duration: motion.matches ? 0 : 440,
      });
    };
    markers.push(new maplibregl.Marker({ element: el }).setLngLat(map.unproject([x, y])).addTo(map));
  }
}
function distance(p) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((p.lat - position.lat) * rad) / 2) ** 2 +
    Math.cos(position.lat * rad) * Math.cos(p.lat * rad) * Math.sin(((p.lng - position.lng) * rad) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(a)));
}
function options(key, field) {
  const input = $(key),
    old = input.value;
  const values = [...new Set(parks.map((p) => p[field]).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'tr'),
  );
  if (input.dataset.keys === JSON.stringify(values)) return;
  input.dataset.keys = JSON.stringify(values);
  input.replaceChildren(input.options[0], ...values.map((v) => new Option(types[v] || title(v), v)));
  input.value = values.includes(old) ? old : '';
}
function viewAtArrival(p) {
  const estimate = forecast && !stale ? p.forecast?.[horizon] : null;
  if (!horizon) return p;
  return {
    ...p,
    live: p,
    free: estimate?.free ?? null,
    open: estimate?.reason === 'closed' ? false : p.open,
  };
}
const arrivalTime = (h) => clock(Date.parse(forecast.issuedAt) + h * 60000);
function updateTiming() {
  for (const btn of $('horizons').children)
    btn.setAttribute('aria-pressed', String(+btn.dataset.min === horizon));
  $('legend').textContent = horizon ? 'Tahmini boş' : 'Boş yer';
  const timing = $('timing');
  if (!horizon) {
    timing.textContent = stale ? 'Son kayıt' : 'Anlık boş yer';
    return;
  }
  const values = visible.map((p) => p.forecast?.[horizon]).filter((v) => v?.free != null);
  const any = parks.some((p) => p.forecast?.[horizon]?.free != null);
  if (!forecast || stale || !any) {
    timing.textContent = stale || !forecast ? 'Güncel tahmin yok' : 'Veri toplanıyor';
    return;
  }
  const label = values.some((v) => v.basis === 'projection')
    ? 'Uzatılmış tahmin'
    : values.some((v) => v.basis === 'city')
      ? 'Ön tahmin'
      : 'Tahmin';
  timing.textContent = arrivalTime(horizon) + ' · ' + (values.length ? label : 'Tahmin yok');
}
for (const btn of $('horizons').children)
  btn.onclick = () => {
    horizon = +btn.dataset.min;
    if (planner.active) return planner.changed();
    render();
    if (!selected) $('results').scrollTop = 0;
  };
function render(move = false) {
  if (planner.active) return planner.render(move);
  const words = normalize($('query').value).split(/\s+/);
  visible = parks
    .map(viewAtArrival)
    .filter(
      (p) =>
        (!$('district').value || $('district').value === p.district) &&
        (!$('type').value || $('type').value === p.type) &&
        (!onlyFree || kind(p) === 'free') &&
        words.every((w) => p.index.includes(w)),
    );
  visible.sort((a, b) =>
    position
      ? distance(a) - distance(b)
      : Number(kind(b) === 'free') - Number(kind(a) === 'free') ||
        (b.free ?? -1) - (a.free ?? -1) ||
        a.name.localeCompare(b.name, 'tr'),
  );
  updateTiming();
  if (selected && !byId(selected)) closeDetail();
  const oldFocus = document.activeElement?.dataset.park;
  const list = $('results'),
    scroll = list.scrollTop;
  const fragment = document.createDocumentFragment();
  for (const p of visible) {
    const row = node('button', '', 'row');
    row.dataset.park = p.id;
    row.setAttribute('aria-current', String(selected === p.id));
    const name = node('div', p.name, 'name');
    name.append(node('small', meta(p)));
    if (position) name.append(node('small', fmt(distance(p)) + ' m · kuş uçuşu'));
    const badge = node('div', kind(p) === 'free' ? fmt(p.free) : '', 'badge ' + kind(p));
    badge.append(node('span', kind(p) === 'free' ? (horizon ? 'tahmini boş' : 'boş') : summary(p)));
    row.append(name, badge);
    row.onclick = () => choose(p.id);
    fragment.append(row);
  }
  if (!visible.length)
    fragment.append(
      node(
        'p',
        parks.length
          ? 'Bu filtrelerle otopark bulunamadı. Filtreleri sıfırlamayı deneyin.'
          : 'İSPARK verisine ulaşılamıyor. Yenilemeyi deneyin.',
        'empty',
      ),
    );
  list.replaceChildren(fragment);
  list.scrollTop = move ? 0 : scroll;
  if (oldFocus) list.querySelector('[data-park="' + oldFocus + '"]')?.focus({ preventScroll: true });
  const districts = new Set(visible.map((p) => p.district).filter(Boolean));
  $('count').textContent = fmt(visible.length) + ' otopark · ' + districts.size + ' ilçe';
  if (selected) showInfo(byId(selected));
  drawMarkers();
  if (move && $('map').clientWidth) fit(position ? [position, ...visible.slice(0, 5)] : visible);
}
function closeDetail() {
  if (!selected) return;
  selected = null;
  detailRequest?.abort();
  $('detail').hidden = true;
  document.body.classList.remove('detail');
  $('results').querySelector('[aria-current=true]')?.setAttribute('aria-current', 'false');
  drawMarkers();
}
function occupancy(free, capacity) {
  const ratio = Math.round(100 * (1 - free / capacity));
  if (free > 0 && ratio === 100) return '>%99';
  if (free < capacity && ratio === 0) return '<%1';
  return '%' + ratio;
}
function showPrediction(p) {
  const panel = $('prediction');
  const expanded = panel.querySelector('details')?.open;
  panel.replaceChildren();
  const values = forecast && !stale && p.forecast;
  const hs = [15, 30, 60];
  const reasons = { closed: 'Kapalı', hours: 'Saat yok', learning: 'Veri az' };
  if (!values || !hs.some((h) => values[h]?.free != null)) {
    const message = stale
      ? 'Veri güncel olmadığı için tahmin gösterilmiyor.'
      : p.open === false
        ? 'Kapalı otopark için tahmin yapılmıyor.'
        : values?.[15]?.reason === 'closed'
          ? 'Varış saatlerinde otopark kapalı.'
          : values?.[15]?.reason === 'hours'
            ? 'Çalışma saatleri doğrulanamadı.'
            : values
              ? 'Tahmin için yeterli benzer ölçüm bekleniyor.'
              : 'Güncel tahmin yok.';
    panel.append(node('small', message));
    return;
  }
  const card = node('section', '', 'forecast');
  const head = node('div', '', 'forecast-head');
  const projections = hs.filter((h) => values[h].basis === 'projection');
  const projected = projections.length > 0;
  const early = projected || hs.some((h) => values[h].basis === 'city');
  head.append(node('b', 'Boş yer tahmini'), node('span', early ? 'Ön tahmin' : 'Tesis modeli'));
  const chart = node('div', '', 'timeline');
  for (const h of [0, ...hs]) {
    const v = h ? values[h] : p;
    const col = node('div', '', h === horizon ? 'active' : '');
    const label = h ? arrivalTime(h) : 'Şimdi';
    col.append(node('span', label), node('b', v.free != null ? fmt(v.free) : '—'));
    const bar = node('div', '', 'gauge');
    const amount = node('i', '');
    if (v.free != null) amount.style.width = 100 * (1 - v.free / p.capacity) + '%';
    bar.append(amount);
    col.append(
      bar,
      node('span', v.free != null ? occupancy(v.free, p.capacity) + ' dolu' : reasons[v.reason]),
    );
    chart.append(col);
  }
  const note = node(
    'p',
    projected
      ? projections.join(' ve ') + ' dk için kısa vadeli eğilimin süreceği varsayıldı.'
      : early
        ? 'Benzer İSPARK otoparklarının son ölçümlerine dayanır.'
        : 'Bu tesisin benzer saatlerdeki geçmişine dayanır.',
  );
  const details = node('details', '');
  details.open = !!expanded;
  details.append(node('summary', 'Model ve hata ölçümü'));
  for (const h of hs) {
    const v = values[h];
    if (v.free == null) continue;
    const basis =
      v.basis === 'site'
        ? 'bu tesisten ' + v.samples + ' benzer kayıt'
        : v.basis === 'projection'
          ? v.trainedMinutes + ' dakikalık eğilimin uzatılması'
          : v.samples + ' benzer otopark';
    details.append(
      node(
        'p',
        h +
          ' dk · ' +
          basis +
          (v.chance != null ? ' · Benzer kayıtlarda yer bulunma oranı %' + v.chance : '') +
          '.',
      ),
    );
  }
  const metrics = forecast.metrics;
  if (Object.keys(metrics).length) {
    details.append(
      node(
        'p',
        'Son 7 gün · İstanbul genelinde ortalama mutlak hata, boş yer sayısı cinsinden. Karşılaştırma için boş yer sayısını sabit kabul ediyoruz.',
      ),
    );
    for (const h of hs) {
      const m = metrics[h];
      if (m)
        details.append(
          node(
            'p',
            h + ' dk · Model ' + fmt(m.mae) + ' / sabit ' + fmt(m.baseline) + ' · ' + fmt(m.n) + ' sonuç',
          ),
        );
    }
  } else details.append(node('p', 'Hata ölçümü için tahminlerin gerçekleşmesi bekleniyor.'));
  details.append(node('p', 'Tahmin saati ' + clock(forecast.issuedAt) + ' · Boş yer garantisi vermez.'));
  card.append(head, chart, note, details);
  panel.append(card);
}
function showInfo(row) {
  const p = row.live ?? row;
  showPrediction(p);
  planner.detail(row);
  const badge = node('div', (stale ? 'Son kayıt · ' : 'Şimdi · ') + summary(p), 'status ' + kind(p));
  const facts = node('div', '', 'facts');
  for (const [label, value] of [
    ['Kapasite', p.capacity ? fmt(p.capacity) : '—'],
    ['Çalışma saatleri', p.hours || '—'],
  ]) {
    const cell = node('div', '');
    cell.append(node('small', label), value);
    facts.append(cell);
  }
  $('info').replaceChildren(
    badge,
    node('h2', p.name),
    node('small', meta(p) + (position && !row.choice ? ' · ' + fmt(distance(p)) + ' m kuş uçuşu' : '')),
    facts,
  );
}
async function choose(id) {
  if (picking) clearGeo();
  const p = byId(id);
  if (!p) return;
  detailRequest?.abort();
  const request = (detailRequest = new AbortController());
  selected = id;
  if (map && document.body.classList.contains('list')) toggleList(false);
  $('detail').hidden = false;
  document.body.classList.add('detail');
  $('close').focus({ preventScroll: true });
  $('detail').scrollTop = 0;
  showInfo(p);
  $('more').textContent = 'Adres ve tarife yükleniyor…';
  $('directions').href =
    'https://www.google.com/maps/dir/?api=1&destination=' + p.lat + ',' + p.lng + '&travelmode=driving';
  $('results').querySelector('[aria-current=true]')?.setAttribute('aria-current', 'false');
  const row = $('results').querySelector('[data-park="' + id + '"]');
  row?.setAttribute('aria-current', 'true');
  row?.scrollIntoView({ block: 'nearest' });
  drawMarkers();
  if (map)
    map.easeTo({
      center: coords(p),
      zoom: Math.max(14.7, map.getZoom()),
      offset: small.matches ? [0, -95] : [Math.min(190, $('map').clientWidth * 0.29), -45],
      duration: motion.matches ? 0 : 500,
    });
  try {
    const response = await fetch('/api/city/parks/' + id, { signal: request.signal });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (request.signal.aborted) return;
    const address = node('p', data.address || 'Adres bilgisi bulunmuyor.');
    $('more').replaceChildren(address);
    if (data.tariff.length) {
      const tariff = node('details', '');
      tariff.append(node('summary', 'Ücret tarifesi (TL)'));
      data.tariff.forEach((line) => tariff.append(node('p', line)));
      $('more').append(tariff);
    } else $('more').append(node('small', 'Tarife bilgisi bulunmuyor.'));
    if (data.stale) $('more').append(node('small', 'Önbellekteki tarife gösteriliyor.', 'warning'));
    if (data.updated) $('more').append(node('small', 'İSPARK detay kaydı · ' + data.updated));
  } catch {
    if (!request.signal.aborted) $('more').textContent = 'Adres ve tarife şu anda alınamıyor.';
  }
}
function showTime() {
  $('status').classList.toggle('stale', stale);
  $('status').textContent = loadedAt
    ? (stale ? 'Eski veri · ' : 'İSPARK · ') + clock(loadedAt)
    : 'Veri alınamadı';
}
async function load() {
  if ($('refresh').disabled) return;
  $('refresh').disabled = true;
  try {
    const response = await fetch('/api/city/parks');
    if (!response.ok) throw Error();
    const data = await response.json();
    const first = !parks.length;
    parks = data.parks.map((p) => ({ ...p, index: normalize(p.name + ' ' + p.district) }));
    forecast = data.forecast;
    loadedAt = data.fetchedAt;
    stale = data.stale;
    options('district', 'district');
    options('type', 'type');
    if (planner.active) planner.refresh();
    else render(first);
  } catch {
    stale = true;
    if (!loadedAt || Date.now() - Date.parse(loadedAt) > 900000) {
      parks = [];
      loadedAt = null;
    }
    if (planner.active) planner.refresh();
    else render();
  } finally {
    $('refresh').disabled = false;
    showTime();
  }
}
let debounce;
small.addEventListener('change', () => {
  if (map) toggleList(false);
});
function filter() {
  closeDetail();
  clearTimeout(debounce);
  debounce = setTimeout(() => render(true), 150);
}
$('query').oninput = filter;
$('type').onchange = $('district').onchange = filter;
$('available').onclick = () => {
  $('available').setAttribute('aria-pressed', String((onlyFree = !onlyFree)));
  filter();
};
$('toggle').onclick = () => {
  closeDetail();
  toggleList(!document.body.classList.contains('list'));
};
$('close').onclick = closeDetail;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeDetail();
    if (picking) {
      clearGeo();
      render();
    }
  }
});
$('refresh').onclick = load;
$('fit').onclick = () => {
  closeDetail();
  fit(planner.active && position ? [position, ...visible] : visible);
};
let geoRequest = 0,
  picking = false,
  targetChosen = false;
function targetState() {
  $('cross').hidden = $('accept').hidden = !picking;
  $('map').classList.toggle('picking', picking);
  $('target').innerHTML =
    icon(targetChosen || picking ? 'close' : 'pin') +
    (picking ? 'İptal' : targetChosen ? 'Hedefi kaldır' : 'Hedef seç');
}
function chooseTarget(point) {
  if (point.lng < 27.9 || point.lng > 30.1 || point.lat < 40.7 || point.lat > 41.65) {
    $('notice').textContent = 'İstanbul içinde bir nokta seçin.';
    return;
  }
  if (planner.active) return planner.select({ ...point, label: 'Haritada seçilen nokta' });
  position = { lat: point.lat, lng: point.lng };
  picking = false;
  targetChosen = true;
  targetState();
  $('notice').textContent = 'Hedefe kuş uçuşu mesafeye göre sıralandı.';
  me = new maplibregl.Marker({ color: '#195ac2' }).setLngLat(coords(position)).addTo(map);
  render(true);
}
$('target').onclick = () => {
  if (planner.active) return planner.pick();
  closeDetail();
  const start = !picking && !targetChosen;
  clearGeo();
  render();
  if (start) {
    picking = true;
    targetState();
    $('notice').textContent = 'Haritada gideceğiniz noktaya dokunun veya merkezi seçin.';
  }
};
$('accept').onclick = () => chooseTarget(map.getCenter());
function clearGeo() {
  geoRequest++;
  $('near').disabled = $('here').disabled = false;
  picking = targetChosen = false;
  targetState();
  position = null;
  me?.remove();
  me = null;
  $('near').setAttribute('aria-pressed', 'false');
  $('notice').textContent = '';
}
$('reset').onclick = () => {
  if (planner.active) return planner.reset();
  clearGeo();
  $('query').value = $('district').value = $('type').value = '';
  onlyFree = false;
  horizon = 0;
  $('available').setAttribute('aria-pressed', 'false');
  filter();
};
$('near').onclick = locate;
function locate() {
  closeDetail();
  if (position && !targetChosen) {
    clearGeo();
    render(true);
    return;
  }
  if (picking || targetChosen) {
    clearGeo();
    render();
  }
  if (!navigator.geolocation) {
    $('notice').textContent = 'Konum kullanılamıyor. İlçe seçerek arayabilirsiniz.';
    return;
  }
  const n = ++geoRequest;
  $('near').disabled = $('here').disabled = true;
  $('notice').textContent = 'Konum izni bekleniyor…';
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) => {
      if (n !== geoRequest) return;
      $('near').disabled = $('here').disabled = false;
      if (c.longitude < 27.9 || c.longitude > 30.1 || c.latitude < 40.7 || c.latitude > 41.65) {
        $('notice').textContent = 'İstanbul dışında görünüyorsunuz. İlçe seçerek arayabilirsiniz.';
        return;
      }
      if (planner.active) return planner.select({ lat: c.latitude, lng: c.longitude, label: 'Konumum' });
      position = { lat: c.latitude, lng: c.longitude };
      $('near').setAttribute('aria-pressed', 'true');
      $('notice').textContent = 'Kuş uçuşu mesafeye göre sıralandı.';
      if (map) me = new maplibregl.Marker({ color: '#1e60d9' }).setLngLat(coords(position)).addTo(map);
      render();
      $('results').scrollTop = 0;
      if ($('map').clientWidth) fit([position, ...visible.slice(0, 5)]);
    },
    () => {
      if (n !== geoRequest) return;
      $('near').disabled = $('here').disabled = false;
      $('notice').textContent = 'Konum alınamadı. İlçe seçerek arayabilirsiniz.';
    },
    { timeout: 10000, maximumAge: 30000 },
  );
}
const planner = createPlanner(render);
initMap();
if (new URLSearchParams(location.search).get('mode') === 'smart') $('smart').click();
load();
setInterval(() => {
  if (!document.hidden) load();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) load();
});
