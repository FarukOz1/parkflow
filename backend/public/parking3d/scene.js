import * as T from './three/three.module.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const tr = new URLSearchParams(location.search).get('lang') === 'tr';
const native = window.ReactNativeWebView;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function emit(type, id) {
  const data = JSON.stringify({ source: 'parkflow-scene', type, id });
  if (native) native.postMessage(data);
  else if (parent !== window) parent.postMessage(data, '*');
}
function fail() {
  $('loading').hidden = false;
  $('loading').textContent = tr
    ? '3D desteklenmiyor. Kat planını kullanın.'
    : '3D unavailable. Use the 2D plan.';
  emit('unavailable');
}
try {
  init();
} catch (error) {
  console.warn(error);
  fail();
}

function init() {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  stage.append(canvas);
  canvas.addEventListener('webglcontextlost', fail);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-14, 14, 10, -10, 0.1, 150);
  const sun = new T.DirectionalLight(0xfff3db, 2.1);
  sun.position.set(-9, 14, 7);
  scene.add(sun, new T.HemisphereLight(0xffffff, 0xbacbdf, 1.65));
  const unit = new T.BoxGeometry();
  const tire = new T.CylinderGeometry(1, 1, 1, 16);
  const cabin = new T.BoxGeometry();
  const pos = cabin.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) {
      pos.setX(i, pos.getX(i) * 0.84);
      pos.setZ(i, pos.getZ(i) * 0.62 - 0.06);
    }
  }
  cabin.computeVertexNormals();
  // Taper the ends and shoulder of the body without scaling the wheels.
  const body = new T.CylinderGeometry(1, 1, 1, 12);
  const bodyPoints = body.attributes.position;
  for (let i = 0; i < bodyPoints.count; i++) {
    const x = bodyPoints.getX(i),
      z = bodyPoints.getZ(i);
    const shoulder = bodyPoints.getY(i) > 0 ? 0.976 : 1;
    bodyPoints.setX(i, Math.sign(x) * Math.pow(Math.abs(x), 0.27) * shoulder);
    bodyPoints.setZ(i, Math.sign(z) * Math.pow(Math.abs(z), 0.32) * shoulder);
  }
  body.computeVertexNormals();
  const paint = new T.MeshStandardMaterial({ roughness: 0.68, metalness: 0.08 });
  const flat = new T.MeshBasicMaterial();
  const batches = new Map();
  const dummy = new T.Object3D();
  let content = new T.Group(),
    labels = [],
    hits = [],
    packet,
    previous,
    marker,
    path,
    travel = 0;
  let yaw = -0.22,
    pitch = 0.91,
    zoom = 1,
    dirty = true,
    raised = 0,
    last = 0;
  const ray = new T.Raycaster();
  const v = new T.Vector3();
  const V = (x, y, z) => new T.Vector3(x, y, z);

  // Batch repeated parts by mesh shape, including cars and road markings.
  function part(geometry, mat, color, x, y, z, w, h, d, rotation = 0, yaw = 0) {
    const key = geometry.uuid + mat.uuid;
    if (!batches.has(key)) batches.set(key, { geometry, mat, parts: [] });
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, yaw, rotation);
    dummy.updateMatrix();
    batches.get(key).parts.push({ matrix: dummy.matrix.clone(), color: new T.Color(color) });
  }
  function box(color, x, y, z, w, h, d, mat = paint) {
    part(unit, mat, color, x, y, z, w, h, d);
  }
  function finish() {
    for (const { geometry, mat, parts } of batches.values()) {
      const mesh = new T.InstancedMesh(geometry, mat, parts.length);
      parts.forEach((p, i) => {
        mesh.setMatrixAt(i, p.matrix);
        mesh.setColorAt(i, p.color);
      });
      content.add(mesh);
    }
    batches.clear();
  }
  function tag(text, x, y, z, style, id) {
    const node = document.createElement('span');
    node.className = 'label ' + style;
    node.textContent = text;
    if (id) node.dataset.bay = id;
    stage.append(node);
    labels.push({ node, point: V(x, y, z), id });
  }
  function car(x, z, facing, color, large) {
    const glass = 0x183552;
    const height = large ? 0.98 : 0.78;
    const base = large ? 0.89 : 0.76;
    box(0x243b52, x, 0.072, z, 2.2, 0.04, 4.62, flat);
    box(0x152331, x, 0.39, z, 1.92, 0.34, 4.31);
    part(body, paint, color, x, base, z, 1.01, height, 2.25);
    box(color, x, base + 0.24, z, 1.86, height * 0.5, 4.23);
    box(0x243449, x, 0.43, z + facing * 2.17, 1.68, 0.1, 0.15);
    part(
      cabin,
      paint,
      glass,
      x,
      base + 0.64,
      z - 0.12 * facing,
      1.9,
      0.69,
      3.12,
      0,
      facing === 1 ? 0 : Math.PI,
    );
    box(color, x, base + 1, z - 0.31 * facing, 1.62, 0.09, 1.94);
    if (large) box(0x253e57, x, base + 1.05, z - 0.21 * facing, 1.38, 0.035, 1.23);
    for (const side of [-1, 1]) {
      box(0x466078, x + side * 0.77, base + 1.056, z - 0.31 * facing, 0.04, 0.04, 1.67);
      box(0x243348, x + side * 0.97, base + 0.08, z, 0.056, 0.06, 2.4);
    }
    box(0x112138, x, base - 0.07, z + 2.223 * facing, 0.95, 0.28, 0.07);
    box(0xe7effa, x, 0.63, z - 2.221 * facing, 0.68, 0.17, 0.07);
    for (const a of [-1, 1]) {
      box(color, x + a * 0.86, base + 0.65, z - 0.07 * facing, 0.12, 0.62, 0.12);
      box(color, x + a * 1.06, base + 0.51, z + facing * 0.94, 0.25, 0.14, 0.22);
      box(0xfff3c4, x + a * 0.72, base + 0.1, z + 2.22 * facing, 0.44, 0.16, 0.08, flat);
      box(0xff4c51, x + a * 0.69, base + 0.1, z - 2.22 * facing, 0.49, 0.2, 0.08, flat);
      for (const b of [-1, 1]) {
        part(tire, paint, 0x122035, x + a * 0.927, 0.416, z + b * 1.37, 0.38, 0.23, 0.38, Math.PI / 2);
        part(tire, paint, 0xa4b7c9, x + a * 1.049, 0.416, z + b * 1.37, 0.22, 0.025, 0.22, Math.PI / 2);
      }
    }
  }
  function build(data) {
    const swap = packet && data.floor !== packet.floor;
    packet = data;
    scene.remove(content);
    for (const child of content.children) {
      if (child.isInstancedMesh) child.dispose();
      else {
        child.geometry.dispose();
        child.material.dispose();
      }
    }
    labels.forEach((l) => l.node.remove());
    labels = [];
    hits = [];
    marker = null;
    path = null;
    content = new T.Group();
    scene.add(content);
    if (swap && !reduced.matches) raised = 0.95;
    $('floor').textContent = data.floor;
    // x=0 is the aisle midpoint. Bay centres use the same 3 m pitch as guidance.js.
    box(0x263e58, 0, -0.45, 0, 22, 0.72, 16.8);
    box(0x52667e, 0, -0.08, 0, 22, 0.16, 16.8, flat);
    box(0x354960, 0, 0.012, 0, 22, 0.02, 4.7, flat);
    for (let x = -10; x <= 10; x += 2) box(0xbac9dc, x, 0.028, 0, 1, 0.008, 0.072, flat);
    for (const sign of [-1, 1]) {
      box(0xb2c2ce, 0, 0.53, 8.24 * sign, 21, 0.12, 0.115);
      box(0xdee7eb, 0, 0.82, 8.24 * sign, 21, 0.12, 0.115);
      for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5])
        box(0xbbcdd9, x, 0.53, 8.24 * sign, 0.09, 0.66, 0.11);
      box(0xcddce8, 0, 0.13, 8.27 * sign, 22, 0.26, 0.22);
      box(0xf2f7ff, 0, 0.03, 2.48 * sign, 18, 0.02, 0.065);
      for (let i = -9; i <= 9; i += 3) box(0xe4ecf4, i, 0.043, 5.29 * sign, 0.073, 0.025, 5.63);
      for (const x of [-10.45, 0, 10.45]) {
        box(0xa6b6c6, x, 1.29, sign * 8, 0.48, 2.58, 0.49);
        box(0x183452, x, 0.5, sign * 8, 0.5, 0.95, 0.52);
        for (const y of [0.34, 0.78]) box(0xffbc46, x, y, sign * 8, 0.52, 0.2, 0.53, flat);
      }
    }
    const lift = data.lift === 'west' ? -1 : 1;
    const ramp = -lift;
    // Lift lobby and striped crossing at the aisle end.
    box(0x1b3856, 10 * lift, 1.35, -4, 1.75, 2.7, 2.6);
    for (const a of [-1, 1]) box(0x9cb1c9, 10 * lift + 0.32 * a, 1.13, -2.67, 0.59, 2.25, 0.07);
    box(0x53ead2, 10 * lift, 2.48, -2.65, 1.37, 0.18, 0.1, flat);
    for (let i = 0; i < 7; i++) box(0xf4f7fb, 9.94 * lift, 0.04, -2.2 + i * 0.7, 1.37, 0.03, 0.31);
    tag(tr ? 'Asansör' : 'Lift', lift * 10, 3.23, -4, 'anchor');
    for (let i = 0; i < 8; i++) {
      box(0x8b9eb2, 10 * ramp, 0.11 + i * 0.105, -2.7 - i * 0.57, 1.7, 0.22 + i * 0.21, 0.58);
      for (const side of [-1, 1])
        box(0xffbe54, 10 * ramp + side * 0.78, 0.32 + i * 0.21, -2.7 - i * 0.57, 0.1, 0.22, 0.58);
    }
    tag(tr ? 'Rampa' : 'Ramp', 10 * ramp, 2.35, -5, 'anchor');
    const paints = [0xfafcff, 0x3566ad, 0xda5a4a, 0xb1c4d5, 0x324460, 0xf9ac41, 0x218c8b];
    for (const bay of data.bays) {
      if (!/^[AB][1-6]$/.test(bay.code)) continue;
      const n = Number(bay.code[1]),
        sign = bay.code[0] === 'A' ? -1 : 1;
      const x = 3 * n - 10.5,
        z = 5.29 * sign;
      const selected = bay.id === data.selected,
        free = bay.status === 'free';
      const color = selected ? 0x266dfc : free ? 0x258d84 : 0x60758b;
      box(color, x, 0.037, z, 2.8, 0.03, 5.45, flat);
      box(selected ? 0x9adfff : free ? 0x68f7ce : 0xa3b7cb, x, 0.06, 2.72 * sign, 2.72, 0.02, 0.16, flat);
      box(0x172c48, x, 0.14, 7.43 * sign, 1.83, 0.19, 0.27);
      for (const a of [-0.58, 0.58]) box(0xffba39, x + a, 0.15, 7.43 * sign, 0.33, 0.2, 0.285);
      if (!free) car(x, z, -sign, paints[(n * 2 + sign + 2) % paints.length], n % 3 === 0);
      const suffix = bay.kind === 'ev' ? ' ⚡' : bay.kind === 'accessible' ? ' ♿' : '';
      tag(bay.code + suffix, x, free ? 0.22 : 2.24, z, selected ? 'active' : free ? 'free' : '', bay.id);
      hits.push({
        id: bay.id,
        bounds: new T.Box3(V(x - 1.47, 0, z - 2.76), V(x + 1.47, free ? 0.2 : 1.96, z + 2.76)),
      });
      if (bay.kind === 'ev') {
        box(0xf3f7fa, x, 0.65, 7.91 * sign, 0.8, 1.3, 0.46);
        box(0x125566, x, 0.98, 7.66 * sign, 0.56, 0.38, 0.05);
        box(0x47ffb7, x, 1.36, 7.91 * sign, 0.85, 0.1, 0.49, flat);
      }
      if (selected && data.from) {
        const start = data.from === 'west' ? -10.5 : 10.5;
        const dir = Math.sign(x - start);
        const approach =
          data.walk || data.transfer
            ? [V(start * 0.945, 0.12, -2.53), V(start * 0.945, 0.12, -0.6), V(start * 0.9, 0.12, 0)]
            : [V(start, 0.12, 0)];
        const points = [
          ...approach,
          V(x - dir * 0.95, 0.12, 0),
          V(x - dir * 0.27, 0.12, 0.23 * sign),
          V(x, 0.12, sign),
          V(x, 0.12, (free ? 4.6 : 2.88) * sign),
        ];
        path = new T.CatmullRomCurve3(points, false, 'catmullrom', 0.22);
        const line = new T.Mesh(
          new T.TubeGeometry(path, 60, 0.146, 8, false),
          new T.MeshBasicMaterial({ color: data.walk ? 0xffc454 : 0x55ffe1 }),
        );
        content.add(line);
        marker = new T.Mesh(new T.ConeGeometry(0.43, 0.88, 4), new T.MeshBasicMaterial({ color: 0xffffff }));
        content.add(marker);
        if (!data.transfer && !data.walk) tag(tr ? 'Giriş' : 'Entry', start, 0.86, 0.6, 'anchor');
      }
    }
    finish();
    dirty = true;
    $('loading').hidden = true;
  }
  function draw() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h) return;
    const size =
      Math.max(
        11 * Math.abs(Math.cos(yaw)) + 8.5 * Math.abs(Math.sin(yaw)) + 1.55,
        (((11 * Math.abs(Math.sin(yaw)) + 8.5 * Math.abs(Math.cos(yaw))) * Math.sin(pitch) + 1.77) * w) / h,
      ) / zoom;
    camera.left = -size;
    camera.right = size;
    camera.top = (size * h) / w;
    camera.bottom = -camera.top;
    camera.position.set(
      45 * Math.sin(yaw) * Math.cos(pitch),
      45 * Math.sin(pitch),
      45 * Math.cos(yaw) * Math.cos(pitch),
    );
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    content.position.y = raised;
    renderer.render(scene, camera);
    for (const { node, point } of labels) {
      v.copy(point);
      v.y += raised;
      v.project(camera);
      node.style.left = ((v.x + 1) * w) / 2 + 'px';
      node.style.top = ((1 - v.y) * h) / 2 + 'px';
    }
    $('top').setAttribute('aria-pressed', String(pitch > 1.56));
    $('orbit').setAttribute('aria-pressed', String(pitch <= 1.56));
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || !packet) return;
    if (!dirty && ((!raised && (!marker || reduced.matches)) || now - last < 32)) return;
    const dt = Math.min((now - last) / 1000, 0.06);
    last = now;
    raised = Math.max(0, raised - dt * 3.8);
    if (marker) {
      travel = reduced.matches ? 0.5 : (travel + (dt * 3.7) / path.getLength()) % 1;
      marker.position.copy(path.getPointAt(travel));
      marker.position.y = 0.38;
      marker.quaternion.setFromUnitVectors(V(0, 1, 0), path.getTangentAt(travel));
    }
    draw();
    dirty = false;
  }
  const observer = new ResizeObserver(() => {
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    dirty = true;
  });
  observer.observe(stage);
  let drag;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, yaw, pitch, moved: false };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) < 5 && !drag.moved) return;
    drag.moved = true;
    yaw = drag.yaw - dx * 0.009;
    pitch = T.MathUtils.clamp(drag.pitch + dy * 0.008, 0.55, 1.569);
    dirty = true;
  };
  canvas.onpointercancel = () => {
    drag = null;
  };
  canvas.onpointerup = (e) => {
    const click = drag && !drag.moved;
    drag = null;
    if (!click) return;
    for (const label of labels) {
      if (!label.id) continue;
      const b = label.node.getBoundingClientRect();
      if (e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom)
        return emit('pick', label.id);
    }
    ray.setFromCamera(
      { x: (e.clientX / stage.clientWidth) * 2 - 1, y: 1 - (e.clientY / stage.clientHeight) * 2 },
      camera,
    );
    let nearest = Infinity,
      id;
    for (const hit of hits) {
      if (!ray.ray.intersectBox(hit.bounds, v)) continue;
      const distance = v.distanceTo(ray.ray.origin);
      if (distance < nearest) {
        nearest = distance;
        id = hit.id;
      }
    }
    if (id) emit('pick', id);
  };
  function reset(top = false) {
    yaw = top ? 0 : -0.22;
    pitch = top ? 1.569 : 0.91;
    zoom = 1;
    dirty = true;
  }
  $('top').textContent = tr ? 'Üstten' : 'Top';
  $('top').onclick = () => reset(true);
  $('reset').onclick = $('orbit').onclick = () => reset();
  $('in').onclick = () => {
    zoom = Math.min(2.2, zoom + 0.2);
    dirty = true;
  };
  $('out').onclick = () => {
    zoom = Math.max(0.75, zoom - 0.2);
    dirty = true;
  };
  for (const [id, label] of Object.entries(
    tr
      ? { reset: 'Sıfırla', in: 'Yaklaş', out: 'Uzaklaş' }
      : { reset: 'Reset', in: 'Zoom in', out: 'Zoom out' },
  )) {
    $(id).setAttribute('aria-label', label);
    $(id).title = label;
  }
  function receive(event) {
    if (!native && event.source !== parent) return;
    if (typeof event.data !== 'string' || event.data === previous) return;
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (data.source !== 'parkflow-plan' || !Array.isArray(data.bays)) return;
    build(data);
    previous = event.data;
  }
  window.addEventListener('message', receive);
  if (native) document.addEventListener('message', receive);
  requestAnimationFrame(frame);
  emit('ready');
}
