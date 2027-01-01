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

  // is a point over water? Shore pieces are filed in bands 100 m deep, so each test looks at only a few
  function shore(water) {
    const bands = new Map(); for (const { X, Z } of water) for (let i = 0, k = X.length - 1; i < X.length; k = i++) { if (Z[i] === Z[k]) continue; for (let b = Math.floor(Math.min(Z[i], Z[k]) / 100); b <= Math.floor(Math.max(Z[i], Z[k]) / 100); b++) { let l = bands.get(b); if (!l) bands.set(b, l = []); l.push(X[k], Z[k], X[i], Z[i]); } }
    return (x, z) => { const l = bands.get(Math.floor(z / 100)) || []; let inside = 0; for (let i = 0; i < l.length; i += 4) if (l[i + 1] > z !== l[i + 3] > z && x < l[i] + (l[i + 2] - l[i]) * (z - l[i + 1]) / (l[i + 3] - l[i + 1])) inside ^= 1; return inside; };
  }

  function survey(roads, step, wet) {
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
        l.st.push([x, z, dx, dz, s, left, right, ml, mr, clear, wet(x, z)]);
      }
      // turn each corner halfway between the pieces that meet there
      for (let k = l.st.length - 2; k > 0; k--) { const a = l.st[k - 1], b = l.st[k + 1], p = l.st[k], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L > .5) { p.tx = dx / L; p.tz = dz / L; } }
    }
    return lines;
  }

  function strip(lines) {
    let n = 0; for (const l of lines) n += l.st.length; const P = new Float32Array(n * 6), S = new Float32Array(n * 6), I = new Float32Array(n * 8), K = new Uint8Array(n * 8), T = []; let v = 0;
    for (const l of lines) l.st.forEach((q, i) => {
      const [x, z, dx, dz, s, left, right, ml, mr, clear, over] = q, tx = q.tx ?? dx, tz = q.tz ?? dz, w = left + right;
      for (const e of [0, 1]) {
        P[v * 3] = x; P[v * 3 + 2] = z; const o = e ? 1 : -1; S[v * 3] = -tz * o; S[v * 3 + 1] = tx * o; S[v * 3 + 2] = e ? right : left;
        I[v * 4] = s; I[v * 4 + 1] = e; I[v * 4 + 2] = w; I[v * 4 + 3] = clear; K[v * 4] = l.c; K[v * 4 + 1] = ml; K[v * 4 + 2] = mr; K[v * 4 + 3] = over; v++;
      }
      if (i) T.push(v - 4, v - 3, v - 2, v - 3, v - 1, v - 2);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('side', new THREE.BufferAttribute(S, 3)); g.setAttribute('info', new THREE.BufferAttribute(I, 4)); g.setAttribute('kind', new THREE.BufferAttribute(K, 4)); g.setIndex(T); return g;
  }

  // ac: metres from the left edge of the paving. It runs past both edges where the strip is drawn wider than it is
  const VERT = `attribute vec3 side;attribute vec4 info,kind;uniform float k,px,grow;varying float run,ac,wide,clear,cls,wet;varying vec2 med,w;
    void main(){wet=kind.w;vec4 c=modelViewMatrix*vec4(position,1.);float h=max(side.z+grow,px*.5*-c.z*k),e=h-side.z;run=info.x;wide=info.z;ac=info.y>.5?wide+e:-e;clear=info.w;cls=kind.x;med=kind.yz;
    vec3 q=position+vec3(side.x,0.,side.y)*h;w=q.xz;vec4 p=modelViewMatrix*vec4(q,1.);vd=-p.z;gl_Position=projectionMatrix*p;}`;
  const TOOLS = `uniform vec3 color,land;uniform float night,day;varying float run,ac,wide,clear,cls,wet;varying vec2 med,w;
    vec3 dust(){return mix(land,vec3(dot(land,vec3(.33))),.55)*1.05;}
    float h(vec2 p){p=mod(p,vec2(517.,431.));return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
    float line(float x,float half_,float m){return (1.-smoothstep(half_-m*.6,half_+m*.6+.005,abs(x)))*min(1.,half_*2.6/m+.15);}`;
  const PAVING = `void main(){
    float m=max(fwidth(ac),.004),mr=fwidth(run),near=1.-smoothstep(1500.,7500.,vd),show=1.-smoothstep(.35,1.3,m),edge=min(ac,wide-ac);
    bool leftSide=ac<wide*.5;float kerbed=(leftSide?med.x:med.y);
    vec3 c=color*mix(1.,.56,near);float lanes=max(1.,floor(wide/3.25)),lw=wide/lanes,at=ac/lw,lane=floor(at);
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
    float wear=1.;
    #ifndef LITE
    wear=.45+.55*smoothstep(.2,.55,n(w*1.7));
    #endif
    c=mix(c,vec3(.80,.79,.74)*day,paint*wear*show*(1.-clear)*.85);
    if(kerbed>.5&&clear<.5){float s=step(.5,fract(run/2.4));s=mix(s,.45,smoothstep(.4,1.2,mr));c=mix(c,mix(vec3(.03),vec3(.72),s)*day,show*(1.-smoothstep(.28,.28+m,edge)));}   // black and white kerb stones
    if(cls<2.5){float p=(fract(run/34.)-.5)*34.,g=mix(exp(-p*p/70.),.43,smoothstep(3.,12.,mr));c*=mix(1.,.34+.85*g,night);}                                                 // pools of street light
    gl_FragColor=vec4(mist(c),1.);\n#include <colorspace_fragment>\n}`;
  const VERGE = `void main(){
    float m=max(fwidth(ac),.004),out_=max(-ac,ac-wide),kerbed=ac<wide*.5?med.x:med.y,g=n(w*.5),a=(1.-smoothstep(.9,2.5,out_+(g-.5)*1.7))*.8;vec3 c=dust()*(.80+.34*g);
    if(kerbed>.5){c=color*(.72+.2*g);a=.9*step(out_,1.25);}
    else if(wet>.5){c=color*(.98+.1*g)*(1.-.3*line(out_-.3,.12,m));a=step(out_,1.1);}               // bridge parapet                                         // paved strip between the two sides
    #ifndef LITE
    else if(cls<3.5&&clear<.5){float d=line(out_-.75,.42,m),slot=line(out_-.75,.09,m);c=mix(c,color*(.95+.15*n(w*.9))*(1.-.35*step(.94,fract(run/1.5))*(1.-smoothstep(.3,1.,fwidth(run)))),d);c*=1.-.45*slot*d;a=max(a,d);}     // covered drain
    #endif
    gl_FragColor=vec4(mist(c),a*(1.-smoothstep(1800.,3200.,vd)));\n#include <colorspace_fragment>\n}`;

  // flat: makes a material for things painted on the ground; roads: [{ c, X, Z }]
  function build({ roads, water, flat, U, lite, day }) {
    const lines = survey(roads, lite ? 70 : 36, shore(water)), out = [], defines = lite ? { LITE: 1 } : {};
    const layer = (g, color, px, order, grow, frag) => {
      const mat = flat({ color, land: U.land, night: U.night, day, px: { value: px }, grow: { value: grow } }, VERT, TOOLS + frag); mat.defines = defines;
      const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = order; mesh.frustumCulled = false; out.push(mesh); return mesh;
    };
    let verge = null; if (!lite) { verge = layer(strip(lines), U.road, 0, 1.5, 2.6, VERGE); verge.material.blending = THREE.CustomBlending; verge.material.blendSrcAlpha = THREE.ZeroFactor; verge.material.blendDstAlpha = THREE.OneFactor; }
    const small = layer(strip(lines.filter(l => l.c > 3)), U.minor, .5, 2, 0, PAVING);
    layer(strip(lines.filter(l => l.c > 1 && l.c < 4)), U.minor, 1, 3, 0, PAVING); layer(strip(lines.filter(l => l.c < 2)), U.road, 1.6, 4, 0, PAVING);
    return { meshes: out, small, verge };
  }
  return { build };
})();
