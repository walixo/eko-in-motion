// Roads. The lines and their class come from the map data. Widths, lanes, paint, kerbs and wear are invented.
const Roads = (() => {
  const HALF = [8, 7.5, 6.5, 5.5, 4.8];              // half the paved width in metres, for motorway down to tertiary
  const CELL = 80, PAD = 32;
  const key = (x, z) => x * 4096 + z;

  // round the corners: the map data keeps only a few points on each bend
  function bend(X, Z) {
    const n = X.length, A = [X[0]], B = [Z[0]];
    for (let i = 1; i < n - 1; i++) {
      const ax = X[i - 1] - X[i], az = Z[i - 1] - Z[i], bx = X[i + 1] - X[i], bz = Z[i + 1] - Z[i], a = Math.hypot(ax, az), b = Math.hypot(bx, bz);
      if (!a || !b) continue; const d = Math.min(28, a * .45, b * .45), straight = -(ax * bx + az * bz) / (a * b);
      if (straight > .9995 || d < 1) { A.push(X[i]); B.push(Z[i]); continue; }
      const px = X[i] + ax / a * d, pz = Z[i] + az / a * d, qx = X[i] + bx / b * d, qz = Z[i] + bz / b * d, steps = straight > .97 ? 2 : 4;
      for (let k = 0; k <= steps; k++) { const t = k / steps, u = 1 - t; A.push(u * u * px + 2 * u * t * X[i] + t * t * qx); B.push(u * u * pz + 2 * u * t * Z[i] + t * t * qz); }
    }
    A.push(X[n - 1]); B.push(Z[n - 1]); return [A, B];
  }

  // ---- bridges. The map data has no heights, so a deck climbs with its distance from the shore.
  // Everything reads the same height map, so roads, rails and vehicles always line up
  const TOP = 9, CLIMB = 130, NODE = 24, N = 16, heights = new Map();
  let wet = () => 0, shoreline = [], calmed = () => 1;
  function shore(water) {
    // ponds and islets do not count: a bridge should not dip for them
    const rings = water.filter(({ X, Z }) => { let a = 0; for (let i = 0, k = X.length - 1; i < X.length; k = i++) a += X[k] * Z[i] - X[i] * Z[k]; return Math.abs(a) > 5e5; });
    const bands = new Map(), put = (m, k, ...v) => { let l = m.get(k); if (!l) m.set(k, l = []); l.push(...v); }; shoreline = new Map(); heights.clear();
    for (const { X, Z } of rings) for (let i = 0, k = X.length - 1; i < X.length; k = i++) {
      if (Z[i] !== Z[k]) for (let b = Math.floor(Math.min(Z[i], Z[k]) / 100); b <= Math.floor(Math.max(Z[i], Z[k]) / 100); b++) put(bands, b, X[k], Z[k], X[i], Z[i]);
      const L = Math.hypot(X[i] - X[k], Z[i] - Z[k]), m = Math.ceil(L / CLIMB); let last = NaN;
      for (let j = 0; j <= m; j++) { const t = m ? j / m : 0, c = key(Math.floor((X[k] + (X[i] - X[k]) * t) / CLIMB), Math.floor((Z[k] + (Z[i] - Z[k]) * t) / CLIMB)); if (c !== last) put(shoreline, last = c, X[k], Z[k], X[i], Z[i]); }
    }
    wet = (x, z) => { const l = bands.get(Math.floor(z / 100)) || []; let inside = 0; for (let i = 0; i < l.length; i += 4) if (l[i + 1] > z !== l[i + 3] > z && x < l[i] + (l[i + 2] - l[i]) * (z - l[i + 1]) / (l[i + 3] - l[i + 1])) inside ^= 1; return inside; };
  }
  function climb(x, z) {
    if (!wet(x, z)) return 0; let D = CLIMB; const u = Math.floor(x / CLIMB), v = Math.floor(z / CLIMB);
    for (let i = u - 2; i <= u + 2; i++) for (let k = v - 2; k <= v + 2; k++) { const l = shoreline.get(key(i, k)); if (l) for (let j = 0; j < l.length; j += 4) { const dx = l[j + 2] - l[j], dz = l[j + 3] - l[j + 1], t = Math.max(0, Math.min(1, ((x - l[j]) * dx + (z - l[j + 1]) * dz) / (dx * dx + dz * dz || 1))); D = Math.min(D, Math.hypot(x - l[j] - dx * t, z - l[j + 1] - dz * t)); } }
    const t = D / CLIMB; return TOP * t * t * (3 - 2 * t) * calmed(x, z);
  }
  const SPAN = NODE * N;
  function chart(x, z) {      // work out the heights around a place where something crosses water
    for (const ex of [-45, 45]) for (const ez of [-45, 45]) { const u = Math.floor((x + ex) / SPAN), v = Math.floor((z + ez) / SPAN), k = key(u, v); if (heights.has(k)) continue; const g = new Float32Array((N + 1) * (N + 1)); for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) g[i * (N + 1) + j] = climb(u * SPAN + i * NODE, v * SPAN + j * NODE); heights.set(k, g); }
  }
  function height(x, z) {
    const u = Math.floor(x / SPAN), v = Math.floor(z / SPAN), g = heights.get(key(u, v)); if (!g) return 0;
    const a = (x - u * SPAN) / NODE, b = (z - v * SPAN) / NODE, i = Math.min(N - 1, Math.floor(a)), j = Math.min(N - 1, Math.floor(b)), p = a - i, q = b - j, k = i * (N + 1) + j;
    return (g[k] * (1 - q) + g[k + 1] * q) * (1 - p) + (g[k + N + 1] * (1 - q) + g[k + N + 2] * q) * p;
  }
  // a line with extra points where it crosses a bridge, and its height at each point
  function drape({ X, Z }, over = height) {
    const A = [], B = [], Y = []; for (let i = 0; i < X.length; i++) {
      if (i) { const L = Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]), m = Math.ceil(L / NODE); let up = 0; const P = []; for (let j = 1; j < m; j++) { const t = j / m, x = X[i - 1] + (X[i] - X[i - 1]) * t, z = Z[i - 1] + (Z[i] - Z[i - 1]) * t, y = over(x, z); up = Math.max(up, y); P.push([x, z, y]); } if (up) for (const [x, z, y] of P) { A.push(x); B.push(z); Y.push(y); } }
      A.push(X[i]); B.push(Z[i]); Y.push(over(X[i], Z[i]));
    } return { X: A, Z: B, Y };
  }

  // the concrete: side walls, deck edges and piers
  function concrete(lines, rails, lite) {
    const P = [], C = [], tri = (a, b, c, s) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(s * .98, s * .96, s * .91); }, quad = (a, b, c, d, s) => { tri(a, b, c, s); tri(a, c, d, s); };
    const pier = (x, z, tx, tz, across, top) => {
      const box = (a, b, y0, y1, s, ox) => { const at = (i, j, y) => [x + tx * i * a - tz * (ox + j * b), y, z + tz * i * a + tx * (ox + j * b)], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let e = 0; e < 4; e++) { const p = c[e], q = c[(e + 1) % 4]; quad(at(...p, y0), at(...q, y0), at(...q, y1), at(...p, y1), s * (e % 2 ? 1 : .86)); } };
      box(1, across * .86, top - 1.1, top, .74, 0); for (const o of across > 4.5 ? [-across * .5, across * .5] : [0]) box(.85, .85, -.5, top - 1.1, .7, o);
    };
    const run = (st, rail) => {
      let since = 20; for (let i = 1; i < st.length; i++) {
        const a = st[i - 1], b = st[i]; if (Math.max(a.h, b.h) < .05) { since = 20; continue; }
        const at = (q, o, y) => [q.x - q.tz * o, Math.max(-.3, q.h + y), q.z + q.tx * o], low = q => q.h < 2.4 ? -q.h - .3 : -1.5;      // near the shore the sides go down to the water
        for (const e of [-1, 1]) {
          const oa = e < 0 ? -a.l : a.r, ob = e < 0 ? -b.l : b.r, wa = oa + e * .45, wb = ob + e * .45, up = a.open || b.open ? .05 : .95;
          quad(at(a, wa, low(a)), at(b, wb, low(b)), at(b, wb, up), at(a, wa, up), .86); quad(at(a, oa, up), at(b, ob, up), at(b, wb, up), at(a, wa, up), 1); if (up > .5) quad(at(a, oa, 0), at(b, ob, 0), at(b, ob, up), at(a, oa, up), .9);
        }
        if (rail) quad(at(a, -a.l, 0), at(b, -b.l, 0), at(b, b.r, 0), at(a, a.r, 0), .8);
        const L = Math.hypot(b.x - a.x, b.z - a.z), gap = lite ? 64 : 34; for (let s = gap - since; s < L; s += gap) { const t = s / L; if (t < 0) continue; const h = a.h + (b.h - a.h) * t, l = a.l + (b.l - a.l) * t, r = a.r + (b.r - a.r) * t, o = (r - l) / 2; if (h > 2.6) pier(a.x + (b.x - a.x) * t - a.tz * o, a.z + (b.z - a.z) * t + a.tx * o, a.tx, a.tz, (l + r) / 2, h - 1.4); }
        since = (since + L) % gap;
      }
    };
    for (const l of lines) run(l.st.map(q => ({ x: q[0], z: q[1], tx: q.tx ?? q[2], tz: q.tz ?? q[3], l: q[5], r: q[6], open: q[9], h: q[11] })), false);
    for (const { X, Z, Y } of rails) run(X.map((x, i) => { const a = Math.max(0, i - 1), b = Math.min(X.length - 1, i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], L = Math.hypot(dx, dz) || 1; return { x, z: Z[i], tx: dx / L, tz: dz / L, l: 5.2, r: 5.2, open: 0, h: Y[i] }; }), true);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
  }

  function survey(roads, step) {
    const lines = roads.map(({ c, X, Z }) => { const [A, B] = bend(X, Z), S = [0]; for (let i = 1; i < A.length; i++) S.push(S[i - 1] + Math.hypot(A[i] - A[i - 1], B[i] - B[i - 1])); return { c, X: A, Z: B, S, len: S[S.length - 1], cuts: [] }; }).filter(l => l.len > 1);
    const grid = new Map(), around = (x, z) => grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
    lines.forEach((l, id) => {
      for (let i = 1; i < l.X.length; i++) {
        const ax = l.X[i - 1], az = l.Z[i - 1], bx = l.X[i], bz = l.Z[i], L = Math.hypot(bx - ax, bz - az); if (!L) continue;
        const s = { id, i, ax, az, dx: (bx - ax) / L, dz: (bz - az) / L, L, c: l.c };
        // file it along its length, so long diagonal pieces do not fill a whole square of cells
        let last; for (let t = 0; ; t = Math.min(L, t + CELL / 2)) {
          const x = ax + s.dx * t, z = az + s.dz * t;
          for (let u = Math.floor((x - PAD) / CELL); u <= Math.floor((x + PAD) / CELL); u++) for (let v = Math.floor((z - PAD) / CELL); v <= Math.floor((z + PAD) / CELL); v++) { const k = key(u, v); let g = grid.get(k); if (!g) grid.set(k, g = []); if (g[g.length - 1] !== s && g[g.length - 2] !== s && !g.includes(s, Math.max(0, g.length - 4))) g.push(s); }
          if (t >= L) break;
        }
      }
    });
    // junctions: where another road starts, ends or crosses. Paint and kerbs stop there
    lines.forEach((l, id) => {
      for (const e of [0, l.X.length - 1]) {
        const x = l.X[e], z = l.Z[e], f = e ? e - 1 : 1, dx = l.X[f] - x, dz = l.Z[f] - z, D = Math.hypot(dx, dz) || 1;
        for (const s of around(x, z)) {
          if (s.id === id) continue; const t = Math.max(0, Math.min(s.L, (x - s.ax) * s.dx + (z - s.az) * s.dz)), far = Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t); if (far > 10) continue;
          const sin = Math.abs(dx * s.dz - dz * s.dx) / D; if (sin < .45) continue;
          l.cuts.push([e ? l.len : 0, HALF[s.c] / sin + 2.5]); lines[s.id].cuts.push([lines[s.id].S[s.i - 1] + t, HALF[l.c] / sin + 2.5]);
        }
      }
      for (let i = 1; i < l.X.length; i++) {
        const ax = l.X[i - 1], az = l.Z[i - 1], bx = l.X[i] - ax, bz = l.Z[i] - az, L = Math.hypot(bx, bz), seen = new Set(); if (!L) continue;
        for (let t = 0; t <= L; t += CELL / 2) for (const s of around(ax + bx / L * t, az + bz / L * t)) {
          if (s.id <= id || seen.has(s)) continue; seen.add(s); const det = bx / L * s.dz - bz / L * s.dx; if (Math.abs(det) < .3) continue;
          const u = ((s.ax - ax) * s.dz - (s.az - az) * s.dx) / det, v = ((s.ax - ax) * bz / L - (s.az - az) * bx / L) / det; if (u < 0 || u > L || v < 0 || v > s.L) continue;
          l.cuts.push([l.S[i - 1] + u, HALF[s.c] / Math.abs(det) + 2.5]); lines[s.id].cuts.push([lines[s.id].S[s.i - 1] + v, HALF[l.c] / Math.abs(det) + 2.5]);
        }
      }
    });
    // stations along each road, with the room there is on either side
    for (const l of lines) {
      const at = new Set(l.S); for (let s = step; s < l.len; s += step) at.add(s);
      for (const [s, r] of l.cuts) for (const q of [s - r - .6, s - r, s + r, s + r + .6]) if (q > 0 && q < l.len) at.add(q);
      const all = [...at].sort((a, b) => a - b); l.st = []; let i = 1, before = -1;
      for (const s of all) {
        if (s - before < .25) continue; before = s; while (i < l.S.length - 1 && l.S[i] < s) i++;
        const L = l.S[i] - l.S[i - 1] || 1, t = (s - l.S[i - 1]) / L, dx = (l.X[i] - l.X[i - 1]) / L, dz = (l.Z[i] - l.Z[i - 1]) / L, x = l.X[i - 1] + (l.X[i] - l.X[i - 1]) * t, z = l.Z[i - 1] + (l.Z[i] - l.Z[i - 1]) * t;
        let left = HALF[l.c], right = left, ml = 0, mr = 0, clear = l.cuts.some(([c, r]) => Math.abs(s - c) <= r + .1) ? 1 : 0;
        for (const q of around(x, z)) {
          if (q.ax === l.X[i - 1] && q.az === l.Z[i - 1] || Math.abs(q.dx * dx + q.dz * dz) < .94) continue;
          const u = (x - q.ax) * q.dx + (z - q.az) * q.dz; if (u < -1 || u > q.L + 1) continue;
          const off = (q.ax + q.dx * u - x) * -dz + (q.az + q.dz * u - z) * dx, D = Math.abs(off); if (D < 1.5) continue;      // the same line, or a piece that carries on from it
          if (D < 6.6) { clear = 1; continue; }                                                                         // two sides coming together
          const room = D * HALF[l.c] / (HALF[l.c] + HALF[q.c]) - .7; if (off > 0) { if (room < right) { right = room; mr = 1; } } else if (room < left) { left = room; ml = 1; }
        }
        const over = wet(x, z); if (over) chart(x, z); l.st.push([x, z, dx, dz, s, left, right, ml, mr, clear, over]);
      }
      for (const q of l.st) q.push(height(q[0], q[1]));
      // turn each corner halfway between the pieces that meet there
      for (let k = l.st.length - 2; k > 0; k--) { const a = l.st[k - 1], b = l.st[k + 1], p = l.st[k], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L > .5) { p.tx = dx / L; p.tz = dz / L; } }
    }
    return lines;
  }

  function strip(lines, raised) {
    let n = 0; for (const l of lines) n += l.st.length; const P = new Float32Array(n * 6), S = new Float32Array(n * 6), I = new Float32Array(n * 8), K = new Uint8Array(n * 8), T = []; let v = 0;
    for (const l of lines) l.st.forEach((q, i) => {
      const [x, z, dx, dz, s, left, right, ml, mr, clear, over, up] = q, tx = q.tx ?? dx, tz = q.tz ?? dz, w = left + right;
      for (const e of [0, 1]) {
        P[v * 3] = x; P[v * 3 + 1] = up; P[v * 3 + 2] = z; const o = e ? 1 : -1; S[v * 3] = -tz * o; S[v * 3 + 1] = tx * o; S[v * 3 + 2] = e ? right : left;
        I[v * 4] = s; I[v * 4 + 1] = e; I[v * 4 + 2] = w; I[v * 4 + 3] = clear; K[v * 4] = l.c; K[v * 4 + 1] = ml; K[v * 4 + 2] = mr; K[v * 4 + 3] = over; v++;
      }
      if (i && (!raised || Math.max(up, l.st[i - 1][11]) > .05)) T.push(v - 4, v - 3, v - 2, v - 3, v - 1, v - 2);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('side', new THREE.BufferAttribute(S, 3)); g.setAttribute('info', new THREE.BufferAttribute(I, 4)); g.setAttribute('kind', new THREE.BufferAttribute(K, 4)); g.setIndex(T); return g;
  }

  // ac: metres from the left edge of the paving. It runs past both edges where the strip is drawn wider than it is
  const VERT = `attribute vec3 side;attribute vec4 info,kind;uniform float k,px,grow,deck,tx,tz;varying float run,ac,wide,clear,cls,wet,up;varying vec2 med,w;
    void main(){wet=kind.w;up=deck<0.?position.y:0.;vec3 o=vec3(position.x+up*tx,deck>0.?position.y:0.,position.z+up*tz);vec4 c=modelViewMatrix*vec4(o,1.);float h=max(side.z+grow,px*.5*-c.z*k),e=h-side.z;run=info.x;wide=info.z;ac=info.y>.5?wide+e:-e;clear=info.w;cls=kind.x;med=kind.yz;
    vec3 q=o+vec3(side.x,0.,side.y)*h;w=q.xz;vec4 p=modelViewMatrix*vec4(q,1.);vd=-p.z;gl_Position=projectionMatrix*p;}`;
  const TOOLS = `uniform vec3 color,land,water;uniform float night,day,shade;varying float run,ac,wide,clear,cls,wet,up;varying vec2 med,w;
    vec3 dust(){return mix(land,vec3(dot(land,vec3(.33))),.55)*1.05;}
    float h(vec2 p){p=mod(p,vec2(517.,431.));return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
    float line(float x,float half_,float m){return (1.-smoothstep(half_-m*.6,half_+m*.6+.005,abs(x)))*min(1.,half_*2.6/m+.15);}`;
  const PAVING = `void main(){
    if(up>.25){gl_FragColor=vec4(mist(water*(1.-shade*.9)),1.);\n#include <colorspace_fragment>\nreturn;}
    float m=max(fwidth(ac),.004),mr=fwidth(run),near=1.-smoothstep(1500.,7500.,vd),show=1.-smoothstep(.35,1.3,m),edge=min(ac,wide-ac);
    bool leftSide=ac<wide*.5;float kerbed=(leftSide?med.x:med.y);
    vec3 c=color*mix(1.,.47,near);float lanes=max(1.,floor(wide/3.25)),lw=wide/lanes,at=ac/lw,lane=floor(at);
    #ifndef LITE
    if(show>0.&&cls>2.5&&kerbed<.5&&wet<.5&&clear<.5&&edge<n(w*.9)*.7*show)discard;                       // broken edges on smaller roads
    float tone=.90+.20*n(w*.16)+(.16*(n(w*1.1)-.5)+.14*(n(w*6.)-.5))*show;
    float track=abs(fract(at)-.5);tone*=1.-.10*show*(1.-smoothstep(.05,.16,abs(track-.25)))*(1.-clear);              // darker where tyres run
    vec2 patch_=vec2(floor(run/6.5),lane);if(h(patch_+cls*7.)>.93)tone*=mix(1.,.80,show);c*=tone;                   // repairs
    #else
    c*=.90+.20*n(w*.16);
    #endif
    c=mix(c,dust(),.42*near*(1.-kerbed)*(1.-clear)*(1.-wet)*smoothstep(1.2,-.1,edge+(n(w*.55)-.5)*1.5));                    // sand blown in from the side
    float oneWay=max(max(med.x,med.y),step(cls,.5)),paint=0.;
    if(cls<2.5)paint=line(edge-.5,.075,m);
    float gap=abs(at-floor(at+.5))*lw,nearest=floor(at+.5),inside=step(.5,nearest)*step(nearest,lanes-.5),dash=smoothstep(.0,mr/9.+.01,fract(run/9.))*(1.-smoothstep(.36,.36+mr/9.+.01,fract(run/9.)));dash=mix(dash,.36,smoothstep(2.,6.,mr));
    if(oneWay>.5)paint=max(paint,line(gap,.07,m)*inside*dash);
    else paint=max(paint,line(ac-wide*.5,.075,m)*(cls<2.5?1.:dash)*(cls>3.5?.5:1.));
    // from high up the thin lines vanish, so main roads get a pale edge instead
    if(cls<2.5)c=mix(c,vec3(.80,.78,.72)*day,.55*smoothstep(.5,1.2,m)*(1.-smoothstep(4.5,9.,m))*(1.-smoothstep(m*.7,m*1.5,edge))*(1.-clear));
    float wear=1.;
    #ifndef LITE
    wear=.45+.55*smoothstep(.2,.55,n(w*1.7));
    #endif
    c=mix(c,vec3(.80,.79,.74)*day,paint*wear*show*(1.-clear)*.85);
    if(kerbed>.5&&clear<.5){float s=step(.5,fract(run/2.4));s=mix(s,.45,smoothstep(.4,1.2,mr));c=mix(c,mix(vec3(.03),vec3(.72),s)*day,show*(1.-smoothstep(.28,.28+m,edge)));}   // black and white kerb stones
    if(cls<2.5){float p=(fract(run/34.)-.5)*34.,g=mix(exp(-p*p/70.),.43,smoothstep(3.,12.,mr));c*=mix(1.,.26+.85*g,night);}                                                 // pools of street light
    gl_FragColor=vec4(mist(c),1.);\n#include <colorspace_fragment>\n}`;
  const VERGE = `void main(){if(up>.25)discard;
    float m=max(fwidth(ac),.004),out_=max(-ac,ac-wide),kerbed=ac<wide*.5?med.x:med.y,g=n(w*.5),a=(1.-smoothstep(.9,2.5,out_+(g-.5)*1.7))*.8;vec3 c=dust()*(.80+.34*g);
    if(kerbed>.5){c=color*(.72+.2*g);a=.9*step(out_,1.25);}
    else if(wet>.5){c=color*(.98+.1*g)*(1.-.3*line(out_-.3,.12,m));a=step(out_,1.1);}               // bridge parapet                                         // paved strip between the two sides
    #ifndef LITE
    else if(cls<3.5&&clear<.5){float d=line(out_-.75,.42,m),slot=line(out_-.75,.09,m);c=mix(c,color*(.95+.15*n(w*.9))*(1.-.35*step(.94,fract(run/1.5))*(1.-smoothstep(.3,1.,fwidth(run)))),d);c*=1.-.45*slot*d;a=max(a,d);}     // covered drain
    #endif
    gl_FragColor=vec4(mist(c),a*(1.-smoothstep(1800.,3200.,vd)));\n#include <colorspace_fragment>\n}`;

  // flat: makes a material for things painted on the ground; roads: [{ c, X, Z }]
  // rails: [{ X, Z }]; calm: 0 to 1, lowers bridges near one that is modelled by hand
  function build({ roads, water, rails, calm, flat, U, lite, day }) {
    shore(water); calmed = calm;
    const lines = survey(roads, lite ? 56 : 30), out = [], ground = { value: -1 }, defines = lite ? { LITE: 1 } : {};
    const layer = (g, color, px, order, grow, frag, deck = ground) => {
      const mat = flat({ color, land: U.land, water: U.water, shade: U.shade, tx: U.throwx, tz: U.throwz, deck, night: U.night, day, px: { value: px }, grow: { value: grow } }, VERT, TOOLS + frag); mat.defines = defines;
      const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = order; mesh.frustumCulled = false; out.push(mesh); return mesh;
    };
    let verge = null; if (!lite) { verge = layer(strip(lines), U.road, 0, 1.5, 2.6, VERGE); verge.material.blending = THREE.CustomBlending; verge.material.blendSrcAlpha = THREE.ZeroFactor; verge.material.blendDstAlpha = THREE.OneFactor; }
    const small = layer(strip(lines.filter(l => l.c > 3)), U.minor, .5, 2, 0, PAVING);
    layer(strip(lines.filter(l => l.c > 1 && l.c < 4)), U.minor, 1, 3, 0, PAVING); layer(strip(lines.filter(l => l.c < 2)), U.road, 1.6, 4, 0, PAVING);
    // raised decks. Nothing before them fills in depth, so flat layers stay under them and later ones go on top
    for (const { X, Z } of rails) for (let i = 1; i < X.length; i++) { const L = Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); for (let s = 0; s <= L; s += 40) { const x = X[i - 1] + (X[i] - X[i - 1]) * s / (L || 1), z = Z[i - 1] + (Z[i] - Z[i - 1]) * s / (L || 1); if (wet(x, z)) chart(x, z); } }
    for (const l of lines) for (const q of l.st) q[11] = height(q[0], q[1]);
    const high = lines.filter(l => l.st.some(q => q[11] > .05)), stone = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true });
    const body = new THREE.Mesh(concrete(high, rails.map(r => drape(r)), lite), stone); body.renderOrder = 4.5; body.frustumCulled = false; out.push(body);
    const decks = [body]; for (const [test, color, px] of [[c => c > 1, U.minor, 1], [c => c < 2, U.road, 1.6]]) { const m = layer(strip(high.filter(l => test(l.c)), true), color, px, 4.6, 0, PAVING, { value: 1 }); m.material.depthTest = m.material.depthWrite = true; decks.push(m); }
    return { meshes: out, small, verge, tint: c => stone.color.copy(c), raise: on => { ground.value = on ? -1 : 0; for (const m of decks) m.visible = on; } };
  }
  return { build, height, drape };
})();
