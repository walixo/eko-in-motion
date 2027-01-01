// Hand-modelled landmarks. Outlines and positions come from the map data;
// heights in the comments say where they come from. Metres: x east, y up, z south.
const Landmarks = (() => {
  const LIST = [
    { name: 'National Arts Theatre', x: -1162, z: 2602, y: 38, d: 520, az: .6, text: 'Shaped like a military cap and opened for the FESTAC ’77 arts festival. Renamed the Wole Soyinka Centre for Culture and the Creative Arts in 2025.' },
    { name: 'Lekki–Ikoyi Link Bridge', x: 8021, z: 5534, y: 96, d: 780, az: .5, text: 'Its single pylon is about 90 m tall and holds 28 cables.' },
    { name: 'Lagos Central Mosque', x: 903, z: 4714, y: 44, d: 330, az: .3, text: 'Four minarets around a golden dome on Nnamdi Azikiwe Street.' },
    { name: 'NECOM House', x: 1946, z: 5945, y: 178, d: 720, az: -.7, text: 'A 160 m, 32-storey tower finished in 1979. The spire on top is a lighthouse for Lagos Harbour.' },
    { name: 'Teslim Balogun Stadium', x: -2127, z: 33, y: 24, d: 620, az: .9, text: 'Football stadium in Surulere.' },
    { name: 'Union Bank Building', x: 877, z: 5269, y: 128, d: 640, az: -.5, text: 'A 28-storey bank tower on Lagos Island, mapped at 124 m.' },
    { name: 'Oshodi Transport Interchange', x: -3143, z: -6166, y: 26, d: 620, az: .4, text: 'Three bus terminals at one of the busiest road junctions in Lagos.' },
    { name: 'Eko Hotel', x: 5572, z: 8122, y: 60, d: 620, az: .2, text: 'A long-standing hotel and events venue on Victoria Island.' }
  ];

  // ---- the raised part of the Lekki-Ikoyi bridge; road vehicles climb it too
  const A = [7702, 5564], B = [8341, 5504.5], LEN = Math.hypot(B[0] - A[0], B[1] - A[1]), UX = (B[0] - A[0]) / LEN, UZ = (B[1] - A[1]) / LEN, RISE = 9;
  const deck = t => t <= 0 || t >= 1 ? 0 : RISE * Math.sin(Math.PI * t) ** 2;
  function height(x, z) {
    const dx = x - A[0], dz = z - A[1], along = dx * UX + dz * UZ;
    return along < 0 || along > LEN || Math.abs(dz * UX - dx * UZ) > 14 ? 0 : deck(along / LEN);
  }

  // 0 at the hand-made bridge, 1 well away from it, so the roads on both sides meet it at ground level
  function away(x, z) { const dx = x - A[0], dz = z - A[1], t = Math.max(0, Math.min(LEN, dx * UX + dz * UZ)), f = Math.min(1, Math.max(0, Math.hypot(dx - UX * t, dz - UZ * t) - 40) / 160); return f * f * (3 - 2 * f); }

  const parts = [];
  const add = (g, colour) => { parts.push([g.index ? g.toNonIndexed() : g, new THREE.Color(colour)]); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  function beam(a, b, w, colour, w2 = w, sides = 4) {           // straight bar between two points
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(w2 / 2, w / 2, d.length(), sides, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); add(g, colour);
  }
  const block = (cx, cz, w, d, y0, y1, turn, colour) => add(new THREE.BoxGeometry(w, y1 - y0, d).rotateY(turn).translate(cx, (y0 + y1) / 2, cz), colour);
  // surface through rows of points; every row has the same number of points
  function skin(rows, colour) {
    const p = [];
    for (let i = 1; i < rows.length; i++) for (let k = 1; k < rows[i].length; k++) { const a = rows[i - 1][k - 1], b = rows[i - 1][k], c = rows[i][k], d = rows[i][k - 1]; for (const v of [a, c, b, a, d, c]) p.push(v.x, v.y, v.z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); add(g, colour);
  }

  function bridge() {
    const at = (t, side, y) => V(A[0] + UX * LEN * t - UZ * side, deck(t) + y, A[1] + UZ * LEN * t + UX * side), n = 64;
    const row = (side, y) => Array.from({ length: n + 1 }, (_, i) => at(i / n, side, y));
    const W = 10.7;                                            // 21.4 m wide
    skin([row(-W, .05), row(W, .05)], '#8d8a85'); skin([row(-W, -1.8), row(-W, .9)], '#e6e2da'); skin([row(W, -1.8), row(W, .9)], '#e6e2da');
    skin([row(-W, .9), row(-W + .5, .9)], '#f4f1ea'); skin([row(W - .5, .9), row(W, .9)], '#f4f1ea'); skin([row(-.8, .3), row(.8, .3)], '#d9d4c8');
    for (const lane of [-5.3, 5.3]) for (let i = 4; i < 160; i += 2) { const s = x => at(x, lane - .12, .09), e = x => at(x, lane + .12, .09); skin([[s(i / 162), s((i + .8) / 162)], [e(i / 162), e((i + .8) / 162)]], '#ffffff'); }
    for (let t = .08; t < .95; t += .07) if (Math.abs(t - .5) > .19) for (const s of [-5, 5]) { const top = at(t, s, -1.6); if (top.y > .8) beam(V(top.x, -.5, top.z), top, 2.6, '#cfcac0', 2.6, 8); }
    // pylon: A shape to 50 m, one mast above that, 91 m in all
    const foot = s => { const p = at(.5, s, 0); p.y = 0; return p; }, mid = foot(0), high = y => V(mid.x, y, mid.z);
    for (const s of [-1, 1]) { beam(foot(14 * s), high(50), 5, '#f1eee6', 3.4); beam(foot(15 * s).setY(-1), foot(15 * s).setY(2), 9, '#cfcac0', 9, 8); }
    beam(high(48), high(91), 5.2, '#f1eee6', 3.2);
    // 28 cables, 55 to 119 m long: seven on each side of the road, both ways
    for (const way of [-1, 1]) for (const s of [-1, 1]) for (let i = 0; i < 7; i++) beam(at(.5 + way * (32 + i * 13.2) / LEN, s * (W - .8), .6), high(58 + i * 4.4), .34, '#fdfbf4', .34, 3);
  }

  // cap-shaped hall over four low wings. Rim is 31 m at the front; its tilt and direction are approximate
  const WINGS = [-1070, 2604, -1101, 2604, -1105, 2578, -1120, 2557, -1099, 2535, -1118, 2521, -1145, 2511, -1170, 2509, -1168, 2540, -1186, 2543, -1202, 2554, -1222, 2531, -1239, 2549, -1251, 2575, -1255, 2598, -1223, 2597, -1221, 2623, -1206, 2646, -1227, 2670, -1208, 2684, -1181, 2693, -1154, 2694, -1156, 2664, -1132, 2655, -1122, 2649, -1102, 2673, -1081, 2649, -1071, 2620];
  function prism(flat, h, wall, roof) {
    const v = []; for (let i = 0; i < flat.length; i += 2) v.push(new THREE.Vector2(flat[i], flat[i + 1]));
    const ring = y => [...v, v[0]].map(p => V(p.x, y, p.y)); skin([ring(0), ring(h)], wall);
    const p = []; for (const f of THREE.ShapeUtils.triangulateShape(v, [])) { const [a, b, c] = f.map(i => v[i]), up = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) > 0; for (const e of up ? [a, b, c] : [a, c, b]) p.push(e.x, h, e.y); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); add(g, roof);
  }
  function theatre() {
    const cx = -1162, cz = 2602, front = 1.1, n = 72;
    const ring = (r, y) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI * 2, f = (1 + Math.cos(a - front)) / 2; return V(cx + r * Math.sin(a), typeof y === 'function' ? y(f) : y, cz + r * Math.cos(a)); });
    prism(WINGS, 6, '#d8d0c0', '#b9b1a2');
    skin([ring(45, 0), ring(46, 13)], '#54616a');
    for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; beam(V(cx + 46.5 * Math.sin(a), 0, cz + 46.5 * Math.cos(a)), V(cx + 48 * Math.sin(a), 14, cz + 48 * Math.cos(a)), 1.3, '#efeadd'); }
    const rim = f => 23 + 8 * f * f;
    skin([ring(46, 12.5), ring(58, f => rim(f) - 9)], '#cfc6b4');
    skin([ring(58, f => rim(f) - 9), ring(62, rim)], '#f3eee2');
    skin([ring(58.4, f => rim(f) - 8.4), ring(59.1, f => rim(f) - 6.8)], '#a98a4e');
    skin([ring(62, rim), ring(59, rim)], '#ffffff'); skin([ring(59, rim), ring(56, f => rim(f) - 2.5)], '#cfc6b4');
    skin([ring(56, f => rim(f) - 2.5), ring(28, f => 21 + 3 * f), ring(.01, 24)], '#ddd6c8');
  }

  function mosque() {               // layout from the outline; heights estimated from Google's 33 m reading
    const cx = 903, cz = 4712, turn = Math.atan2(6, 28), c = Math.cos(turn), s = Math.sin(turn), P = (u, w) => [cx + u * c + w * s, cz - u * s + w * c];
    const [hx, hz] = P(0, 4), [px, pz] = P(6, -19); block(hx, hz, 50, 38, 0, 13, turn, '#efe9da'); block(px, pz, 44, 8, 0, 9, turn, '#e4dccb');
    block(hx, hz, 51, 39, 12.4, 13.6, turn, '#c9a24a'); block(hx, hz, 22, 22, 13, 17, turn, '#f7f2e6');
    for (let k = -5; k <= 5; k++) for (const w of [-15.4, 23.4]) { const [x, z] = P(k * 4.4, w); block(x, z, 2, .5, 2, 10.5, turn, '#4d6a63'); }
    const gold = '#d9a92f', dome = (x, z, r, y) => { add(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1).translate(x, y, z), gold); beam(V(x, y + r * 1.1, z), V(x, y + r * 1.15 + r * .5, z), r * .1, gold, .05, 5); };
    dome(hx, hz, 9.5, 17);
    for (const u of [-24, 24]) for (const w of [-14, 22]) { const [x, z] = P(u, w); beam(V(x, 0, z), V(x, 29, z), 4, '#f3eddf', 3, 8); beam(V(x, 22, z), V(x, 23.4, z), 5.4, '#c9a24a', 5.4, 8); beam(V(x, 28.6, z), V(x, 29.8, z), 5, '#c9a24a', 5, 8); beam(V(x, 29.8, z), V(x, 33, z), 2.6, '#f3eddf', 2.6, 8); dome(x, z, 1.7, 33); }
  }

  function necom() {                // the 160 m tower itself is in the city data; this adds its rooftop spire
    beam(V(1946, 159, 5945), V(1946, 166, 5945), 9, '#d9d4c8', 7, 8); beam(V(1946, 166, 5945), V(1946, 176, 5945), 1.6, '#e0472f', .8, 6); beam(V(1946, 176, 5945), V(1946, 184, 5945), .8, '#ffffff', .2, 6);
  }

  function stadium() {              // bowl drawn inside the mapped outline; stand height is a guess
    const o = [-2221, 88, -2212, 110, -2201, 126, -2183, 140, -2164, 149, -2136, 151, -2117, 149, -2096, 140, -2077, 121, -2067, 104, -2061, 89, -2033, 12, -2032, -16, -2036, -31, -2043, -46, -2054, -62, -2075, -79, -2099, -86, -2118, -85, -2141, -80, -2159, -71, -2174, -58, -2184, -44, -2193, -29, -2218, 39, -2222, 68, -2221, 88], cx = -2127, cz = 33;
    const ring = (f, y) => { const r = []; for (let i = 0; i < o.length; i += 2) r.push(V(cx + (o[i] - cx) * f, y, cz + (o[i + 1] - cz) * f)); return r.reverse(); };
    skin([ring(1, 0), ring(1, 17)], '#e9e4d8'); skin([ring(1, 17), ring(.97, 17)], '#ffffff');
    const tint = ['#2f7d4f', '#f0ece2', '#2f7d4f', '#f0ece2']; for (let i = 0; i < 4; i++) skin([ring(.97 - i * .07, 16.5 - i * 3.6), ring(.90 - i * .07, 12.9 - i * 3.6)], tint[i]);
    skin([ring(.69, 2), ring(.69, .3)], '#d8d2c4'); skin([ring(.69, .3), ring(.001, .3)], '#a8523c');
    const turn = Math.atan2(230, 84) , c = Math.cos(turn), s = Math.sin(turn), g = (u, w) => V(cx - u * c + w * s, 0, cz + u * s + w * c);
    const pad = (u0, u1, w0, w1, y, col) => skin([[g(u0, w0).setY(y), g(u1, w0).setY(y)], [g(u0, w1).setY(y), g(u1, w1).setY(y)]], col);
    for (let i = 0; i < 10; i++) pad(-52.5 + i * 10.5, -42 + i * 10.5, -34, 34, .5, i % 2 ? '#3f9a45' : '#368a3d');
    for (const u of [-52.5, 0, 52.2]) pad(u, u + .3, -34, 34, .6, '#ffffff'); for (const w of [-34, 33.7]) pad(-52.5, 52.5, w, w + .3, .6, '#ffffff');
    for (const u of [-86, 86]) for (const w of [-52, 52]) { const p = g(u, w); beam(p, p.clone().setY(38), 1.8, '#dfe3e4', 1, 6); block(p.x, p.z, 9, 1.4, 36, 42, turn, '#f7f7ee'); }
  }

  let mat;
  function build(scene, shadowMat) {
    bridge(); theatre(); mosque(); necom(); stadium();
    let n = 0; for (const [g] of parts) n += g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let k = 0;
    for (const [g, c] of parts) { P.set(g.attributes.position.array, k * 3); N.set(g.attributes.normal.array, k * 3); for (let i = 0; i < g.attributes.position.count; i++, k++) { C[k * 3] = c.r; C[k * 3 + 1] = c.g; C[k * 3 + 2] = c.b; } g.dispose(); }
    parts.length = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat), s = new THREE.Mesh(g, shadowMat); m.renderOrder = 10; s.renderOrder = 9; m.frustumCulled = s.frustumCulled = false; scene.add(s, m);
  }
  const CLEAR = [[-1162, 2602, 120], [903, 4712, 42], [-2127, 33, 135]];      // ground kept free of trees: x, z, radius
  return { LIST, CLEAR, build, height, away, tint: c => mat.color.copy(c).lerp(new THREE.Color('#fff'), .15) };
})();
