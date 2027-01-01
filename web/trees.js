// Trees. The ground picture says where it is green; each tree's exact spot, kind and size is invented.
// Nothing is planted on buildings, roads, routes, rails, water, the airfield or the hand-made landmarks.
const Trees = (() => {
  const T = 1500, PX = 500, M = T / PX;              // tile size in metres, mask size in pixels, metres per pixel
  let most = 2600;                                   // trees in one tile
  let U, calm, ground, mat, shadeMat, geos, green, state = 'waiting', lines, stop = 0;
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* ---------- shapes ---------- */
  // leaf: kind (0 wood, 1 crown, 2 frond), how far along the frond, how far across it
  function shape() {
    const P = [], N = [], C = [], F = [], c = new THREE.Color();
    const vert = (p, n, col, f) => { P.push(...p); N.push(...n); c.set(col); C.push(c.r, c.g, c.b); F.push(...f); };
    return {
      trunk(pts, r0, r1, sides, col) {
        const ring = (p, r) => Array.from({ length: sides + 1 }, (_, i) => { const a = i / sides * Math.PI * 2; return [[p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)]]; });
        for (let k = 1; k < pts.length; k++) {
          const at = i => r0 + (r1 - r0) * i / (pts.length - 1), A = ring(pts[k - 1], at(k - 1)), B = ring(pts[k], at(k));
          for (let i = 0; i < sides; i++) for (const v of [A[i], B[i], B[i + 1], A[i], B[i + 1], A[i + 1]]) vert(v[0], v[1], col, [0, 0, 0]);
        }
      },
      crown(x, y, z, r, flat, detail, col, low) {
        const g = new THREE.IcosahedronGeometry(1, detail), a = g.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const nx = a.getX(i), ny = a.getY(i), nz = a.getZ(i), lump = 1 + .16 * Math.sin(nx * 5.1 + x * 3 + ny * 2.3) * Math.cos(nz * 4.3 + y) + .07 * Math.sin(ny * 9 + nx * 7);
          c.set(low).lerp(new THREE.Color(col), smooth(-.9, .7, ny)); const k = '#' + c.getHexString();
          vert([x + nx * r * lump, y + ny * r * flat * lump, z + nz * r * lump], [nx, ny * .8 + .25, nz], k, [1, 0, 0]);
        }
      },
      frond(top, turn, len, wide, rise, drop, steps, col) {
        const dx = Math.cos(turn), dz = Math.sin(turn), at = t => [top[0] + dx * len * t, top[1] + rise * t - drop * t * t, top[2] + dz * len * t], w = t => wide * (t < .15 ? .35 + t * 4.3 : 1 - .75 * (t - .15));
        for (let i = 0; i < steps; i++) {
          const t0 = i / steps, t1 = (i + 1) / steps, a = at(t0), b = at(t1), side = (p, t, s) => [p[0] - dz * w(t) * s, p[1] - .28 * w(t), p[2] + dx * w(t) * s];
          for (const s of [-1, 1]) for (const [p, f] of [[a, [2, t0, 0]], [b, [2, t1, 0]], [side(b, t1, s), [2, t1, 1]], [a, [2, t0, 0]], [side(b, t1, s), [2, t1, 1]], [side(a, t0, s), [2, t0, 1]]]) vert(p, [dx * .25, .95, dz * .25], col, f);
        }
      },
      done() {
        const g = new THREE.BufferGeometry(), set = (n, a) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); set('position', P); set('normal', N); set('color', C); set('leaf', F); return g;
      }
    };
  }
  function shapes() {
    const WOOD = '#6b5644', PALM = '#8a7a66', A = '#4d6f34', D = '#1b3018', kinds = [];
    const build = f => { const s = shape(); f(s); return s.done(); };
    // spreading tree such as mango or almond
    kinds.push([build(s => { s.trunk([[0, 0, 0], [.15, 3.4, .1]], .38, .24, 5, WOOD); s.trunk([[.1, 2.6, .1], [1.7, 4.6, .6]], .16, .1, 3, WOOD); s.crown(0, 5.9, 0, 3.1, .78, 2, A, D); s.crown(2.1, 5.1, .7, 1.9, .8, 1, A, D); s.crown(-1.8, 5.2, -1, 2, .8, 1, A, D); s.crown(-.3, 5, 2.1, 1.7, .8, 1, A, D); }),
      build(s => { s.trunk([[0, 0, 0], [0, 3.8, 0]], .38, .25, 3, WOOD); s.crown(0, 5.6, 0, 3.6, .74, 1, A, D); }),
      build(s => { s.trunk([[0, 0, 0], [0, 3.8, 0]], .38, .25, 3, WOOD); s.crown(0, 5.6, 0, 3.8, .74, 0, A, D); })]);
    // taller, narrower crown
    kinds.push([build(s => { s.trunk([[0, 0, 0], [-.1, 3.2, 0]], .32, .22, 5, WOOD); s.crown(0, 5.2, 0, 2.3, 1, 1, A, D); s.crown(.3, 7.6, .2, 2, 1.05, 2, A, D); s.crown(-.9, 6.2, .9, 1.5, 1, 1, A, D); }),
      build(s => { s.trunk([[0, 0, 0], [0, 3.6, 0]], .32, .22, 3, WOOD); s.crown(0, 6.4, 0, 2.5, 1.35, 1, A, D); }),
      build(s => { s.trunk([[0, 0, 0], [0, 3.6, 0]], .32, .22, 3, WOOD); s.crown(0, 6.4, 0, 2.7, 1.35, 0, A, D); })]);
    // coconut or oil palm
    const palm = (n, steps, sides) => build(s => { const top = [.9, 9, .2]; s.trunk(steps > 2 ? [[0, 0, 0], [.2, 3, 0], [.5, 6, .1], top] : [[0, 0, 0], top], .26, .16, sides, PALM); for (let i = 0; i < n; i++) { const up = i % 3; s.frond(top, i * 2.39996, 3.9 - up * .35, .62, .7 + up * 1.1, 3.1 - up * .5, steps, ['#48682f', '#587838', '#6d8442'][up]); } });
    kinds.push([palm(15, 4, 5), palm(8, 2, 3), palm(6, 1, 3)]);
    return kinds;
  }

  /* ---------- materials ---------- */
  const SWAY = 'uniform float time;vec3 sway(vec3 p,mat4 m){float a=m[3][0]*.13+m[3][2]*.17,k=p.y*p.y*.0011;p.x+=sin(time*1.1+a)*k;p.z+=cos(time*.8+a*1.7)*k;return p;}';
  function materials() {
    mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = f => {
      f.uniforms.time = U.time;
      f.vertexShader = f.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 leaf;varying vec3 lf,lp;' + SWAY).replace('#include <begin_vertex>', '#include <begin_vertex>\nlf=leaf;lp=position+vec3(instanceMatrix[3][0],0.,instanceMatrix[3][2])*.37;transformed=sway(transformed,instanceMatrix);');
      f.fragmentShader = f.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 lf,lp;
        float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
        float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0.,1.);return mix(mix(mix(h3(i),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+1.),f.x),f.y),f.z);}`)
        // both faces of a leaf are lit from above, as light comes through it
        .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float px=length(fwidth(lp)),close=1.-smoothstep(.12,.5,px);
          if(lf.x>1.5){ if(close>.1&&lf.z>.18&&fract(lf.y*17.)>.55+.3*(1.-close))discard; diffuseColor.rgb*=.75+.35*lf.y; }
          else if(lf.x>.5){
            float a=n3(lp*1.5),b=mix(.5,n3(lp*5.5),close);
            float edge=abs(dot(normalize(vNormal),normalize(vViewPosition)));
            if(close>.05&&edge<.5*close&&b*.65+a*.35>.32+edge)discard;      // ragged outline instead of a smooth ball
            diffuseColor.rgb*=mix(1.,(.45+.75*a)*(.55+.9*b),.35+.65*close);
          }`);
    };
    // the same trees pressed flat along the sun's direction; shares the stencil with building shadows
    shadeMat = new THREE.ShaderMaterial({ uniforms: { tx: U.throwx, tz: U.throwz, shade: U.shade, time: U.time }, vertexShader: 'uniform float tx,tz;' + SWAY + 'void main(){vec4 p=modelMatrix*instanceMatrix*vec4(sway(position,instanceMatrix),1.);p.x+=tx*p.y;p.z+=tz*p.y;p.y=0.;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: 'uniform float shade;void main(){gl_FragColor=vec4(.03,.03,.05,shade);}', blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
  }

  /* ---------- where it is green ---------- */
  function picture(img) {                          // the chance of a tree for every 22 m of ground, 0 to 255
    try {
      const c = document.createElement('canvas'), w = c.width = 2048, h = c.height = Math.round(2048 * img.height / img.width), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, v = new Uint8Array(w * h);
      for (let i = 0, j = 0; i < v.length; i++, j += 4) { const r = d[j], g = d[j + 1], b = d[j + 2], s = r + g + b; v[i] = 255 * smooth(.01, .125, (2 * g - r - b) / (s + 1)) * (1 - smooth(330, 430, s)); }
      green = { w, h, v };
    } catch (e) { console.warn('Could not read the ground picture for trees', e); }
    state = 'ready';
  }
  function chance(x, z) {
    if (!green) return 0; const [x0, z0, x1, z1] = ground, i = Math.floor((x - x0) / (x1 - x0) * green.w), j = Math.floor((z - z0) / (z1 - z0) * green.h);
    return i < 0 || j < 0 || i >= green.w || j >= green.h ? 0 : green.v[j * green.w + i] / 255;
  }

  /* ---------- where nothing may stand ---------- */
  // the steps below are generators that pause when their few milliseconds are used up, so the map never stutters
  let sources;
  const late = () => performance.now() > stop;
  function* sortLines() {                          // every road, route, rail and runway piece, filed by tile
    const all = new Map(), seen = new Set();
    for (const { X, Z, w } of sources.lines) {
      for (let i = 1; i < X.length; i++) {
        const a = X[i - 1], b = Z[i - 1], c = X[i], d = Z[i], id = `${Math.round(a)},${Math.round(b)},${Math.round(c)},${Math.round(d)},${w}`; if (seen.has(id)) continue; seen.add(id);
        for (let x = Math.floor((Math.min(a, c) - w) / T); x <= Math.floor((Math.max(a, c) + w) / T); x++) for (let z = Math.floor((Math.min(b, d) - w) / T); z <= Math.floor((Math.max(b, d) + w) / T); z++) { const k = x + ',' + z; let t = all.get(k); if (!t) all.set(k, t = []); t.push(a, b, c, d, w / 2); }
      }
      if (late()) yield;
    }
    if (!lines) lines = all;
  }
  function* blocked(tx, tz, rows) {                // one byte for every 3 m of the tile: 1 where nothing may stand
    while (!lines) yield* sortLines();
    const no = new Uint8Array(PX * PX), x0 = tx * T, z0 = tz * T, rowsOf = Array.from({ length: PX }, () => []);
    const mark = (i0, i1, j) => { if (j >= 0 && j < PX) for (let i = Math.max(0, i0); i <= Math.min(PX - 1, i1); i++) no[j * PX + i] = 1; };
    // where an edge crosses the middle of each row; points between pairs of crossings are inside
    const edge = (ax, az, bx, bz) => { if (az === bz) return; const lo = Math.max(0, Math.ceil(Math.min(az, bz) / M - .5)), hi = Math.min(PX - 1, Math.ceil(Math.max(az, bz) / M - .5) - 1); for (let j = lo; j <= hi; j++) rowsOf[j].push((ax + (bx - ax) * ((j + .5) * M - az) / (bz - az)) / M); };
    const fill = (from, to, room) => { for (let j = Math.max(0, from); j <= Math.min(PX - 1, to); j++) { const l = rowsOf[j]; if (!l.length) continue; l.sort((a, b) => a - b); for (let i = 1; i < l.length; i += 2) for (let r = -room; r <= room; r++) mark(Math.floor(l[i - 1]) - room, Math.floor(l[i]) + room, j + r); l.length = 0; } };
    const near = (ax, az, bx, bz, r) => {          // everything within r metres of a line
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1, i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / M)), i1 = Math.min(PX - 1, Math.floor((Math.max(ax, bx) + r) / M)), j1 = Math.min(PX - 1, Math.floor((Math.max(az, bz) + r) / M));
      for (let j = Math.max(0, Math.floor((Math.min(az, bz) - r) / M)); j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + .5) * M - ax, z = (j + .5) * M - az, t = Math.max(0, Math.min(1, (x * dx + z * dz) / L)), ex = x - dx * t, ez = z - dz * t; if (ex * ex + ez * ez <= r * r) no[j * PX + i] = 1; }
    };
    for (const { X, Z } of sources.water.flat()) { for (let i = 0, k = X.length - 1; i < X.length; k = i++) edge(X[k] - x0, Z[k] - z0, X[i] - x0, Z[i] - z0); }
    fill(0, PX - 1, 0); if (late()) yield;
    for (const r of rows) {                        // outlines are in half metres
      let x = 0, z = 0, lo = 1e9, hi = -1e9; const V = []; for (let i = 2; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; V.push(x / 2, z / 2); lo = Math.min(lo, z / 2); hi = Math.max(hi, z / 2); const a = Math.floor(x / 2 / M), b = Math.floor(z / 2 / M); mark(a - 1, a + 1, b); }
      for (let i = 0, k = V.length - 2; i < V.length; k = i, i += 2) edge(V[k], V[k + 1], V[i], V[i + 1]); fill(Math.floor(lo / M), Math.floor(hi / M), 1); if (late()) yield;
    }
    const l = lines.get(tx + ',' + tz) || []; for (let i = 0; i < l.length; i += 5) { near(l[i] - x0, l[i + 1] - z0, l[i + 2] - x0, l[i + 3] - z0, l[i + 4]); if (late()) yield; }
    for (const [x, z, r] of sources.clear) near(x - x0, z - z0, x - x0, z - z0, r);
    return no;
  }

  /* ---------- planting one tile ---------- */
  function* spots(tx, tz, rows, known) {
    const no = yield* blocked(tx, tz, rows), rnd = random(tx * 7919 + tz * 104729), out = [], free = (x, z) => x >= 0 && z >= 0 && x < T && z < T && !no[Math.floor(z / M) * PX + Math.floor(x / M)];
    for (let i = 0; i < known.length; i += 2) if (free(known[i], known[i + 1])) out.push([known[i], known[i + 1]]);
    const step = 11, n = Math.floor(T / step), more = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const a = rnd(), b = rnd(), luck = rnd(), x = (i + a) * step, z = (j + b) * step;
        if (luck < .03 + .5 * chance(tx * T + x, tz * T + z) && free(x, z)) more.push([x, z]);      // a few stand in yards too small to look green
      }
      if (late()) yield;
    }
    for (let i = more.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [more[i], more[k]] = [more[k], more[i]]; }
    return out.concat(more).slice(0, most);
  }
  function* plant(tx, tz, rows, known) {
    const all = yield* spots(tx, tz, rows, known), rnd = random(tx * 31 + tz * 1009 + 5), by = [[], [], []], at = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color(), group = new THREE.Group();
    for (const s of all) { const k = rnd(), coast = tz * T + s[1] > 6500 ? .42 : .2; by[k < coast ? 2 : k < coast + .2 ? 1 : 0].push(s); }
    group.parts = []; group.count = all.length; yield;
    for (let kind = 0; kind < 3; kind++) {
      const l = by[kind]; if (!l.length) continue; const m = new THREE.InstancedMesh(geos[kind][2], mat, l.length), s = new THREE.InstancedMesh(geos[kind][1], shadeMat, l.length);
      l.forEach(([x, z], i) => {
        const big = .62 + Math.pow(rnd(), 1.6) * .75, tall = big * (.88 + rnd() * .28); at.compose(pos.set(x, 0, z), turn.setFromAxisAngle(up, rnd() * 6.283), size.set(big, tall, big)); m.setMatrixAt(i, at);
        const v = .7 + rnd() * .45, dry = rnd(); m.setColorAt(i, tint.setRGB(v * (.92 + dry * .35), v, v * (.95 - dry * .2)));
      });
      s.instanceMatrix = m.instanceMatrix; m.renderOrder = 11; s.renderOrder = 9; m.kind = kind; m.computeBoundingSphere(); s.frustumCulled = false; group.add(m, s); group.parts.push([m, s]); if (late()) yield;
    }
    return group;
  }
  // carry on with a planting job for a few milliseconds; gives back the trees once it is finished
  function work(job, ms = 4) { stop = performance.now() + ms; const r = job.next(); return r.done ? r.value : null; }
  // level 0 is the full shape for close up, 1 and 2 are simpler ones for further away
  function show(group, level, shadow) { for (const [m, s] of group.parts) { m.geometry = geos[m.kind][level]; s.geometry = geos[m.kind][Math.max(1, level)]; s.visible = shadow; } }
  const clear = group => { for (const [m, s] of group.parts) { m.dispose(); s.dispose(); } };

  function init(o) { U = o.uniforms; ground = o.ground; sources = o.sources; if (o.lite) most = 1000; geos = shapes(); materials(); }
  return { init, picture, noPicture() { state = 'ready'; }, plant, work, show, clear, tint(c) { mat.color.copy(c); }, get ready() { return state === 'ready'; } };
})();
