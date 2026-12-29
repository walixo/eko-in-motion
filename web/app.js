{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const lagosNow = () => Date.now() / 1000 + 3600;
const KIND = { danfo: ['Danfo', 'Danfo', 'Korope minibus', 'Korope minibus', 'LT bus', 'Large bus', 'Molue'], ferry: ['Ferry', 'LagFerry'], train: ['Blue Line', 'Red Line'], flight: ['Air Peace', 'Arik Air', 'Ibom Air', 'Max Air', 'United Nigeria', 'ValueJet', 'British Airways', 'Virgin Atlantic', 'Emirates', 'Qatar Airways', 'Air France', 'KLM', 'Lufthansa', 'Delta', 'United', 'Turkish Airlines', 'Ethiopian', 'Kenya Airways', 'RwandAir', 'South African', 'EgyptAir', 'Royal Air Maroc'] };
const LAYERS = [
  { id: 'danfo', name: 'Danfos', color: '#ffc20a', has: s => s.mode === 'danfo' && s.kind < 2 },
  { id: 'mini', name: 'Minibuses', color: '#ffffff', has: s => s.mode === 'danfo' && s.kind > 1 },
  { id: 'ferry', name: 'Ferries', color: '#5fe0d6', has: s => s.mode === 'ferry' },
  { id: 'train', name: 'Trains', color: '#5b8cff', has: s => s.mode === 'train' },
  { id: 'flight', name: 'Planes', color: '#ff8f6b', has: s => s.mode === 'flight' }];
const tint = s => s.mode === 'flight' ? '#a03c1e' : s.mode === 'train' ? (s.kind ? '#c8202f' : '#1f5fd6') : s.mode === 'ferry' ? '#0b6d78' : '#8a5a00';
// x east, z south, metres from 3.38 E 6.50 N
const PLACES = [['Ikeja', -3141, -11237, 1], ['Lagos Island', 1073, 5021, 1], ['Ikorodu', 13729, -13172, 1], ['Lekki', 10600, 6300, 1], ['Badagry', -55000, 9200, 1],
  ['Victoria Island', 5087, 7737], ['Ikoyi', 5315, 5270], ['Yaba', -499, -754], ['Surulere', -2531, -89], ['Apapa', -1965, 5871], ['Oshodi', -3380, -6306], ['Ajah', 20173, 3376], ['Festac', -10625, 3508],
  ['Ojo', -20988, 3944], ['Mushin', -3222, -3050], ['Agege', -6599, -13591], ['Egbeda', -10069, -10085], ['Ikotun', -12358, -5783], ['Ketu', 1299, -10261], ['Gbagada', 400, -6421], ['Makoko', 1364, 459], ['Magodo', -245, -13057], ['Alimosho', -11256, -14377],
  ['Lagos Lagoon', 13500, -2500, 2], ['Gulf of Guinea', 3000, 17500, 2], ['Third Mainland Bridge', 2700, -1500, 3]];
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);   // full timetables, if you built them on this computer

let T = lagosNow(), rate = 10, playing = !calm, svcs = [], stops = [];
const show = { danfo: true, mini: true, ferry: true, train: true, flight: true };
const has = {};            // kinds of transport in the loaded timetables
let sel = null;            // {type:'v',s,dep} or {type:'stop',stop}
let mode = 'free';         // free, follow, cab
const cam = { x: 3500, z: 6500, d: 2700, az: -.55, pol: 1.17 };
let fly = null;
const panel = $('panel');

/* ---------- load ---------- */
let localP; const hasLocal = () => localP ||= fetch('local/ready.json').then(r => r.ok, () => false);
async function load(names) {
  let got = 0;
  return Promise.all(names.map(async n => {
    let r = LOCAL && (n === 'services' || n === 'stops') && await hasLocal() ? await fetch('local/' + n + '.json') : await fetch(n + '.json'); if (!r.ok) throw Error(n + ' did not load');
    const rd = r.body.getReader(), parts = [];
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('lp').textContent = (got / 1e6).toFixed(1) + ' MB of routes, roads and water'; }
    return JSON.parse(await new Blob(parts).text());
  }));
}

/* ---------- scene ---------- */
let gl, scene, camera, H = 1, W = 1;
const FOV = 40, KP = () => 2 * Math.tan(FOV * Math.PI / 360) / H;   // world units per pixel at distance 1
const PAL = {                      // land, water, road, minor road, building, sky, sun, ambient
  day: ['#a08068', '#1f7480', '#b4aea4', '#a39a8d', '#ffffff', '#bfe3e2', '#fff1d6', '#ffffff'],
  dusk: ['#84594c', '#2b5a74', '#f0b078', '#b07a5e', '#f0b79c', '#f0a06b', '#ff9a55', '#e8b7c2'],
  night: ['#2a2224', '#0b2f38', '#c08a46', '#6b4a34', '#6d6a78', '#0d171c', '#8fa9ff', '#7d88b5']
};
const GROUND = [-19356, -21562, 25992, 14927];   // edges of the satellite picture in metres
const U = { photo: { value: new THREE.Color('#fff') }, night: { value: 0 }, throwx: { value: 0 }, throwz: { value: 0 }, shade: { value: .3 }, land: { value: new THREE.Color() }, water: { value: new THREE.Color() }, road: { value: new THREE.Color() }, minor: { value: new THREE.Color() }, sky: { value: new THREE.Color() }, k: { value: 1 }, fog: { value: 1e-5 }, time: { value: 0 } };
const FOGV = 'varying float vd;', FOGF = 'uniform vec3 sky;uniform float fog;varying float vd;vec3 mist(vec3 c){float f=1.-exp(-vd*vd*fog*fog);return mix(c,sky,f);}';
const DAYLAND = new THREE.Color(PAL.day[0]);
let sun, hemi, vehMat, inst = {}, routeMesh, stopPts, railPts;

function flat(uniforms, vs, fs) {
  return new THREE.ShaderMaterial({ uniforms: { sky: U.sky, fog: U.fog, k: U.k, time: U.time, ...uniforms }, vertexShader: FOGV + vs, fragmentShader: FOGF + fs, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
}
// lines with a real width in metres that never get thinner than px pixels
function ribbon(lines, color, px, order) {
  const pos = [], nor = [], idx = [], run = [];
  for (const { X, Z, w } of lines) {
    const n = X.length, base = pos.length / 3;
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (i) m += Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); run.push(m, m);
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = X[b] - X[a], dz = Z[b] - Z[a]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      pos.push(X[i], 0, Z[i], X[i], 0, Z[i]); nor.push(-dz, dx, w / 2, dz, -dx, w / 2);
      if (i) { const q = base + 2 * i; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('side', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('run', new THREE.Float32BufferAttribute(run, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, flat({ color, px: { value: px }, dash: { value: 0 } },
    'attribute vec3 side;attribute float run;uniform float k,px;varying float at;void main(){at=run;vec4 c=modelViewMatrix*vec4(position,1.);float w=max(side.z,px*.5*-c.z*k);vec4 p=modelViewMatrix*vec4(position+vec3(side.x,0.,side.y)*w,1.);vd=-p.z;gl_Position=projectionMatrix*p;}',
    'uniform vec3 color;uniform float dash;varying float at;void main(){if(dash>0.&&mod(at,dash)>dash*.4)discard;gl_FragColor=vec4(mist(color),1.);\n#include <colorspace_fragment>\n}'));
  m.renderOrder = order; m.frustumCulled = false; return m;
}
const undelta = (a, from = 0) => { const X = [], Z = []; let x = 0, z = 0; for (let i = from; i < a.length; i += 2) { x += a[i]; z += a[i + 1]; X.push(x); Z.push(z); } return { X, Z }; };

function box(list) {      // [x0,x1,y0,y1,z0,z1,colour] boxes joined into one shape
  const P = [], N = [], C = [], c = new THREE.Color();
  for (const [x0, x1, y0, y1, z0, z1, col] of list) {
    const b = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed(); c.set(col);
    P.push(...b.attributes.position.array); N.push(...b.attributes.normal.array);
    for (let i = 0; i < b.attributes.position.count; i++) C.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
const G = '#1b2226', Wt = '#ffffff', K = '#0b0a08';
const wheels = (x, w) => [[-x - .35, -x + .35, 0, .7, -w - .02, w + .02, K], [x - .35, x + .35, 0, .7, -w - .02, w + .02, K]];
const SHAPES = {          // nose points to +x
  van: [5, box([[-2.5, 2.3, .4, 1.3, -.9, .9, Wt], [-2.5, 1.9, 1.3, 2, -.84, .84, G], [-2.5, 1.7, 2, 2.2, -.88, .88, Wt], [-2.51, 2.31, .72, .84, -.92, .92, K], [-2.51, 2.31, .98, 1.1, -.92, .92, K], ...wheels(1.6, .9)])],
  mini: [3.6, box([[-1.8, 1.7, .35, 1.1, -.75, .75, Wt], [-1.8, 1.4, 1.1, 1.75, -.7, .7, G], [-1.8, 1.2, 1.75, 1.9, -.74, .74, Wt], [-1.81, 1.71, .7, .84, -.77, .77, K], ...wheels(1.1, .75)])],
  bus: [9, box([[-4.5, 4.5, .5, 1.6, -1.2, 1.2, Wt], [-4.48, 4.45, 1.6, 2.6, -1.14, 1.14, G], [-4.5, 4.4, 2.6, 2.95, -1.2, 1.2, Wt], [-4.51, 4.51, .9, 1.1, -1.22, 1.22, K], ...wheels(2.8, 1.2)])],
  boat: [16, box([[-8, 6, 0, 1.5, -2.2, 2.2, Wt], [6, 8, .5, 1.5, -1.2, 1.2, Wt], [-6, 4, 1.5, 3, -1.8, 1.8, G], [-6.4, 4.4, 3, 3.3, -2, 2, '#ff7a2f']])],
  car: [22, box([[-10.8, 10.8, .8, 2, -1.45, 1.45, '#e9edf0'], [-10.7, 10.7, 2, 3.1, -1.42, 1.42, G], [-10.8, 10.8, 3.1, 3.8, -1.45, 1.45, Wt], [-10.82, 10.82, 1.3, 1.9, -1.48, 1.48, Wt]])]
};
// airliner about 38 m long, nose to +x
SHAPES.plane = [38, (() => {
  const list = [], add = (g, c) => list.push([g.index ? g.toNonIndexed() : g, new THREE.Color(c)]), tube = (r1, r2, l, x, y, c) => add(new THREE.CylinderGeometry(r1, r2, l, 12).rotateZ(-Math.PI / 2).translate(x, y, 0), c);
  tube(1.95, 1.95, 25, 1, 3.6, '#ffffff'); tube(.5, 1.95, 4.5, 15.7, 3.4, '#ffffff'); tube(1.95, .5, 8, -15.4, 4, '#ffffff');
  const fin = (p, c) => { const q = []; for (const [a, b, d] of [[0, 1, 2], [0, 2, 3]]) for (const i of [a, b, d]) q.push(...p[i]); for (const [a, b, d] of [[0, 2, 1], [0, 3, 2]]) for (const i of [a, b, d]) q.push(p[i][0], p[i][1] - .25, p[i][2] + .2); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals(); add(g, c); };
  for (const s of [1, -1]) { fin([[5, 3, 1.5 * s], [-3, 3, 1.5 * s], [-7, 4.6, 17 * s], [-5, 4.6, 17 * s]], '#c9d0d4'); fin([[-14, 5, .5 * s], [-18, 5, .5 * s], [-20, 5.4, 6.5 * s], [-18.4, 5.4, 6.5 * s]], '#c9d0d4'); add(new THREE.CylinderGeometry(1, .9, 4, 10).rotateZ(-Math.PI / 2).translate(3.2, 1.9, 5.2 * s), '#6a7378'); add(new THREE.BoxGeometry(21, .5, .1).translate(1, 4.2, 1.93 * s), '#26323a'); }
  fin([[-12, 5, 0], [-18, 5, 0], [-20.5, 11.5, 0], [-18, 11.5, 0]], '#ff7a4d');
  let n = 0; for (const [g] of list) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let k = 0;
  for (const [g, c] of list) { P.set(g.attributes.position.array, k * 3); N.set(g.attributes.normal.array, k * 3); for (let i = 0; i < g.attributes.position.count; i++, k++) C.set([c.r, c.g, c.b], k * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
})()];
const PAINT = ['#ffc20a', '#e8e2d2', '#ffc20a', '#d9e3e6', '#f6f1e4', '#e0472f', '#ffb000'].map(c => new THREE.Color(c));
const WHITE = new THREE.Color('#fff'), FERRY = new THREE.Color('#e9fffb'), RAIL = ['#3f7dff', '#ff4b4b'].map(c => new THREE.Color(c));
const shapeOf = s => s.mode === 'flight' ? 'plane' : s.mode === 'train' ? 'car' : s.mode === 'ferry' ? 'boat' : s.kind < 2 ? 'van' : s.kind < 4 ? 'mini' : 'bus';
const MINPX = { van: 5, mini: 4, bus: 6, boat: 9, car: 7, plane: 16 };

function build([, , water, roads, buildings, , , airport]) {
  gl = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(FOV, 1, 10, 2e5);
  scene.add(sun = new THREE.DirectionalLight('#fff', 2), hemi = new THREE.HemisphereLight('#fff', '#a5563c', 1.6));
  const plain = 'void main(){vec4 p=modelViewMatrix*vec4(position,1.);vd=-p.z;w=position.xz;gl_Position=projectionMatrix*p;}';
  const land = new THREE.Mesh(new THREE.PlaneGeometry(9e5, 9e5, 40, 40).rotateX(-Math.PI / 2), flat({ color: U.land }, 'varying vec2 w;' + plain, 'uniform vec3 color;void main(){gl_FragColor=vec4(mist(color),1.);\n#include <colorspace_fragment>\n}'));
  land.renderOrder = 0; land.frustumCulled = false; scene.add(land);

  const [gx0, gz0, gx1, gz1] = GROUND, gg = new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0, 24, 24).rotateX(-Math.PI / 2).translate((gx0 + gx1) / 2, 0, (gz0 + gz1) / 2);
  const photo = new THREE.Mesh(gg, flat({ map: { value: null }, tintc: U.photo, land: U.land }, 'varying vec2 w;varying vec2 q;' + plain.replace('w=position.xz;', 'w=position.xz;q=uv;'),
    'uniform sampler2D map;uniform vec3 tintc,land;varying vec2 q;void main(){vec3 c=texture2D(map,q).rgb;float e=smoothstep(0.,.05,min(min(q.x,1.-q.x),min(q.y,1.-q.y)));gl_FragColor=vec4(mist(mix(land,c*tintc,e)),1.);\n#include <colorspace_fragment>\n}'));
  photo.renderOrder = .5; photo.frustumCulled = false; photo.visible = false; scene.add(photo);
  fetch('ground.webp').then(r => { if (!r.ok) throw Error(r.status); return r.blob(); }).then(b => new THREE.TextureLoader().load(URL.createObjectURL(b), t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy()); photo.material.uniforms.map.value = t; photo.visible = true; })).catch(e => console.warn('Ground picture did not load', e));

  const wm = flat({ color: U.water }, 'varying vec2 w;' + plain,
    'uniform vec3 color;uniform float time;varying vec2 w;void main(){float a=sin(w.x*.021+time*.5+sin(w.y*.013)*2.)*sin(w.y*.034-time*.4);float f=smoothstep(9000.,500.,vd);gl_FragColor=vec4(mist(color*(1.+.13*f*smoothstep(.55,1.,a))),1.);\n#include <colorspace_fragment>\n}');
  for (const rings of water) {
    const path = r => { const { X, Z } = undelta(r); return X.map((x, i) => new THREE.Vector2(x, Z[i])); };
    const sh = new THREE.Shape(path(rings[0])); sh.holes = rings.slice(1).map(r => new THREE.Path(path(r)));
    const g = new THREE.ShapeGeometry(sh), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), 0, p.getY(i));
    const m = new THREE.Mesh(g, wm); m.renderOrder = 1; m.frustumCulled = false; scene.add(m);
  }
  const WD = [24, 20, 15, 11, 8], big = [], mid = [], small = [];
  for (const r of roads) (r[0] < 2 ? big : r[0] < 4 ? mid : small).push({ ...undelta(r, 1), w: WD[r[0]] });
  scene.add(small.mesh = ribbon(small, U.minor, .5, 2), ribbon(mid, U.minor, 1, 3), ribbon(big, U.road, 1.6, 4)); smallRoads = small.mesh;
  const strips = k => airport.filter(r => r[0] === k).map(r => ({ ...undelta(r, 1), w: k ? 22 : 55 }));
  scene.add(ribbon(strips(1), U.minor, .5, 3), ribbon(strips(0), U.road, 2, 4)); { const m = ribbon(strips(0).map(l => ({ ...l, w: 1.2 })), { value: new THREE.Color('#fff') }, 0, 5); m.material.uniforms.dash.value = 60; scene.add(m); }
  const seen = {};
  for (const s of svcs) if (s.mode === 'train' && !seen[s.name]) { seen[s.name] = 1; const l = [{ X: s.X, Z: s.Z, w: 14 }], c = { value: RAIL[s.kind] }; const two = [ribbon(l, { value: new THREE.Color('#fff') }, 5, 5), ribbon([{ ...l[0], w: 8 }], c, 3, 6)]; railMeshes.push(...two); scene.add(...two); }

  scene.fog = new THREE.FogExp2('#fff', 1e-5);
  City.init(buildings); Landmarks.build(scene, City.shadow);

  // vehicles
  vehMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  let need = {}; for (const s of svcs) { let m = 0; for (let h = 0; h < 48; h++) for (const d of [4, 9]) m = Math.max(m, Sim.count(s, d * 86400 + h * 1800)); const k = shapeOf(s); need[k] = (need[k] || 0) + (m + 1) * (k === 'car' ? 8 : 1); }
  for (const k in SHAPES) { const m = inst[k] = new THREE.InstancedMesh(SHAPES[k][1], vehMat, Math.max(8, need[k] || 0)); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.renderOrder = 12; m.count = 0; scene.add(m); }

  // stops
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#17130c'; x.beginPath(); x.arc(32, 32, 31, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(32, 32, 20, 0, 7); x.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const pts = (l, size, far) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap(s => [s.x, .5, s.z]), 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size: size * gl.getPixelRatio(), sizeAttenuation: false, transparent: true, alphaTest: .4, depthTest: false, fog: false })); m.material.onBeforeCompile = f => { f.vertexShader = f.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nif(-mvPosition.z>' + far + ')gl_Position=vec4(9.,9.,9.,1.);'); }; m.material.customProgramCacheKey = () => far; m.renderOrder = 8; m.frustumCulled = false; scene.add(m); return m; };
  stopPts = pts(stops.filter(s => s.kind < 2), 10, '4500.'); railPts = pts(stops.filter(s => s.kind === 2 || s.kind === 3), 14, '70000.');
}
let smallRoads, cabMeshes = [], railMeshes = [];

/* ---------- the city: big buildings always, every building near the camera ---------- */
const City = (() => {
  const T = 1500, tiles = new Map(); let mat, shadow, treeMat, treeGeo, queue = [], busy = 0;
  const col = new THREE.Color();
  function mesh(rows, ox, oz) {
    // each row: height, roof colour (4 bits a channel), then an outline in half metres
    let nv = 0; const out = [];
    for (const r of rows) {
      const n = (r.length - 2) / 2, v = []; let x = 0, z = 0;
      for (let i = 0; i < n; i++) { x += r[2 + 2 * i]; z += r[3 + 2 * i]; v.push(new THREE.Vector2(x / 2, z / 2)); }
      const f = n === 4 ? [[0, 1, 2], [0, 2, 3]] : THREE.ShapeUtils.triangulateShape(v, []); out.push([r, v, f]); nv += n * 6 + f.length * 3;
    }
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), C = new Uint8Array(nv * 4); let k = 0, cr, cg, cb, nx, ny, nz;
    const put = (x, y, z) => { P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; N[k * 4] = nx; N[k * 4 + 1] = ny; N[k * 4 + 2] = nz; C[k * 4] = cr; C[k * 4 + 1] = cg; C[k * 4 + 2] = cb; C[k * 4 + 3] = 255; k++; };
    out.forEach(([r, v, f], bi) => {
      const h = r[0], c = r[1], n = v.length, sg = THREE.ShapeUtils.area(v) > 0 ? 1 : -1, j = (bi * 37 % 17) / 17;
      const set = (a, b, d) => { col.setRGB(a, b, d, THREE.SRGBColorSpace); cr = Math.min(255, col.r * 255); cg = Math.min(255, col.g * 255); cb = Math.min(255, col.b * 255); };
      const lift = u => Math.min(1, u / 15 * 1.12 + .06); set(lift(c >> 8), lift(c >> 4 & 15), lift(c & 15)); nx = nz = 0; ny = 127;
      for (const [a, b, d] of f) { const q = sg > 0 ? [a, d, b] : [a, b, d]; const A = v[q[0]], B = v[q[1]], D = v[q[2]], up = (B.y - A.y) * (D.x - A.x) - (B.x - A.x) * (D.y - A.y) > 0; for (const e of up ? [A, B, D] : [A, D, B]) put(e.x, h, e.y); }
      set(.80 + .14 * j, .74 + .14 * j, .64 + .16 * (bi * 13 % 11) / 11); ny = 0;
      for (let i = 0; i < n; i++) {
        const a = v[i], b = v[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y) || 1; nx = Math.round(sg * (b.y - a.y) / L * 127); nz = Math.round(-sg * (b.x - a.x) / L * 127);
        if (sg > 0) { put(a.x, 0, a.y); put(b.x, h, b.y); put(b.x, 0, b.y); put(a.x, 0, a.y); put(a.x, h, a.y); put(b.x, h, b.y); }
        else { put(a.x, 0, a.y); put(b.x, 0, b.y); put(b.x, h, b.y); put(a.x, 0, a.y); put(b.x, h, b.y); put(a.x, h, a.y); }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true));
    const o = new THREE.Group(), m = new THREE.Mesh(g, mat), s = new THREE.Mesh(g, shadow); m.renderOrder = 10; s.renderOrder = 9; o.add(m, s); o.position.set(ox, 0, oz); o.shadow = s; o.geo = g; scene.add(o); return o;
  }
  function init(big) {
    mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = f => {           // windows are decoration: drawn on walls, some lit after dark
      f.uniforms.night = U.night;
      f.vertexShader = f.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp,wn;').replace('#include <fog_vertex>', '#include <fog_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;wn=normal;');
      f.fragmentShader = f.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wp,wn;uniform float night;float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 glow=vec3(0.);
          if(abs(wn.y)<.5){
            float a=dot(wp.xz,vec2(-wn.z,wn.x))/3.4,b=(wp.y-.4)/3.1;vec2 c=vec2(floor(a),floor(b)),q=vec2(fract(a),fract(b));
            float far=smoothstep(.25,.8,max(fwidth(a),fwidth(b)));
            float win=step(.24,q.x)*step(q.x,.76)*step(.3,q.y)*step(q.y,.8)*step(0.,b);
            float amount=mix(win,.26,far),lit=mix(step(.66,hs(c+floor(wn.xz*9.))),.34,far);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.17,.2),amount*.72);
            diffuseColor.rgb*=.72+.28*smoothstep(0.,5.,wp.y);
            glow=vec3(1.,.62,.24)*amount*lit*night;
          }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;');
    };
    // shadows: the same walls pressed flat along the sun's direction, each pixel darkened once
    shadow = new THREE.ShaderMaterial({ uniforms: { tx: U.throwx, tz: U.throwz, shade: U.shade }, vertexShader: 'uniform float tx,tz;void main(){vec4 p=modelMatrix*vec4(position,1.);p.x+=tx*p.y;p.z+=tz*p.y;p.y=0.;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: 'uniform float shade;void main(){gl_FragColor=vec4(.03,.03,.05,shade);}', blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
    treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const P = [], C = [], part = (g, c, y) => { g = g.translate(0, y, 0); g = g.index ? g.toNonIndexed() : g; P.push(...g.attributes.position.array); col.set(c); for (let i = 0; i < g.attributes.position.count; i++) C.push(col.r, col.g, col.b); };
    part(new THREE.CylinderGeometry(.25, .35, 3, 4, 1, true), '#5a4433', 1.5); part(new THREE.IcosahedronGeometry(2.8, 0), '#3f7a3a', 5);
    treeGeo = new THREE.BufferGeometry(); treeGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); treeGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); treeGeo.computeVertexNormals();
    queue = big.slice().sort((a, b) => Math.hypot(a[0] * T - cam.x, a[1] * T - cam.z) - Math.hypot(b[0] * T - cam.x, b[1] * T - cam.z));
  }
  function raise(o) { o.scale.y = calm ? 1 : .01; o.born = performance.now(); }
  const blocks = new Map();      // files of 4 by 4 tiles; the last few stay in memory
  function block(a, b) {
    const k = a + '_' + b; let p = blocks.get(k); if (p) blocks.delete(k);
    else { p = fetch(`city_${k}.json`).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(l => new Map(l.map(([x, z, rows]) => [x + ',' + z, rows]))); p.catch(() => blocks.delete(k)); }
    blocks.set(k, p); while (blocks.size > 5) blocks.delete(blocks.keys().next().value); return p;
  }
  async function fetchTile(t) {
    busy++; t.state = 'loading';
try { t.rows = (await block(t.x >> 2, t.z >> 2)).get(t.x + ',' + t.z); t.state = t.rows ? 'ready' : 'empty'; }
    catch { t.state = 'failed'; t.retry = performance.now() + 15000; } busy--;
  }
  function drop(t) { if (t.obj) { scene.remove(t.obj); t.obj.geo.dispose(); t.trees?.dispose(); t.obj = t.trees = null; } t.state = 'none'; t.rows = null; }
  // one piece of work a frame keeps the map smooth
  function step(now) {
    const c = camera.position, near = (W <= 760 ? .6 : 1) * (mode === 'cab' ? 1900 : cam.d < 7500 ? Math.min(3400, 1700 + cam.d * .35) : 0), fx = mode === 'cab' ? c.x : cam.x, fz = mode === 'cab' ? c.z : cam.z;
    for (const t0 = performance.now(); queue.length && performance.now() - t0 < 7;) { const [x, z, rows] = queue.shift(), t = { x, z, state: 'none' }; tiles.set(x + ',' + z, t); t.big = mesh(rows, x * T, z * T); raise(t.big); }
    let best = null, bd = 1e9;
    for (const [x, z] of TILES) {
      const k = x + ',' + z; let t = tiles.get(k); const d = Math.hypot(Math.max(0, Math.abs((x + .5) * T - fx) - T / 2), Math.max(0, Math.abs((z + .5) * T - fz) - T / 2));
      if (!t) { if (queue.length) continue; tiles.set(k, t = { x, z, state: 'none' }); }
      const want = near && d < near;
      if (want && d < bd && (t.state === 'none' || t.state === 'ready' || (t.state === 'failed' && now > t.retry))) { best = t; bd = d; }
      if (!want && t.state === 'shown' && d > near + 1200) drop(t); if (!want && t.state === 'ready') drop(t);
      for (const o of [t.big, t.obj]) if (o) { if (o.scale.y < 1) o.scale.y = Math.min(1, .01 + (now - o.born) / 500); o.shadow.visible = U.shade.value > .02 && cam.d < 9000 && d < 5000; }
    }
    if (!best) return;
    if (best.state !== 'ready') { if (busy < 4) fetchTile(best); return; }
    const rows = best.rows.slice(0, -1), tr = best.rows[best.rows.length - 1], n = (tr.length - 1) / 2; best.rows = null; best.state = 'shown'; best.obj = mesh(rows, best.x * T, best.z * T); raise(best.obj);
    if (n) {
      const m = best.trees = new THREE.InstancedMesh(treeGeo, treeMat, n), M = new THREE.Matrix4(); m.renderOrder = 11;
      for (let i = 0; i < n; i++) { const s = .8 + (i * 31 % 13) / 14; M.makeRotationY(i).scale(v3.set(s, s * (.9 + (i % 5) * .1), s)).setPosition(tr[1 + 2 * i], 0, tr[2 + 2 * i]); m.setMatrixAt(i, M); col.setHSL(.27 + (i % 7) * .012, .1, .72 + (i % 9) * .06); m.setColorAt(i, col); }
      best.obj.add(m);
    }
  }
  return { init, step, get mat() { return mat; }, get shadow() { return shadow; }, stat: () => ({ waiting: queue.length, near: [...tiles.values()].filter(t => t.state === 'shown').length, tris: gl.info.render.triangles }) };
})();
let TILES = [];

function light() {
  const h = (T % 86400) / 3600, up = 6.9, dn = 18.7;       // Lagos sunrise and sunset, roughly the same all year
  const f = h < 12 ? h - up : dn - h;                      // hours into daylight
  const [a, b, u] = f < -.8 ? ['night', 'night', 0] : f < 0 ? ['night', 'dusk', 1 + f / .8] : f < 1.2 ? ['dusk', 'day', f / 1.2] : ['day', 'day', 0];
  const c = PAL[a].map((v, i) => new THREE.Color(v).lerp(new THREE.Color(PAL[b][i]), u));
  U.land.value.copy(c[0]); U.water.value.copy(c[1]); U.road.value.copy(c[2]); U.minor.value.copy(c[3]); City.mat.color.copy(c[4]); Landmarks.tint(c[4]); U.sky.value.copy(c[5]);
  scene.background = U.sky.value; scene.fog.color.copy(c[5]); sun.color.copy(c[6]); hemi.color.copy(c[7]); hemi.groundColor.copy(c[0]);
  const day = Math.max(0, Math.min(1, (f + .8) / 2)); sun.intensity = .5 + 1.7 * day; hemi.intensity = 1.1 + .9 * day;
  vehMat.emissive.set('#fff').multiplyScalar(.0); vehMat.color.setScalar(1.25 + (1 - day) * 2.2);
  U.night.value = 1 - day; U.photo.value.copy(new THREE.Color(PAL[a][0])).lerp(new THREE.Color(PAL[b][0]), u); { const n = DAYLAND, p = U.photo.value; p.setRGB(p.r / n.r, p.g / n.g, p.b / n.b); }
  const a2 = (h - 6.9) / 11.8 * Math.PI; sun.position.set(Math.cos(a2) * 1, Math.max(.35, Math.sin(a2)), .45); U.throwx.value = -sun.position.x / sun.position.y; U.throwz.value = -sun.position.z / sun.position.y; U.shade.value = .42 * Math.max(0, day - .25);
}

/* ---------- vehicles each frame ---------- */
let list = [], counts = {};
const o = {}, o2 = {};
function vehicles() {
  const n = { van: 0, mini: 0, bus: 0, boat: 0, car: 0, plane: 0 }, k = KP(), cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  list.length = 0; counts = { danfo: 0, mini: 0, ferry: 0, train: 0, flight: 0 };
  const put = (shape, x, z, dx, dz, s, col, y = 0, sp = 0) => {
    const m = inst[shape], i = n[shape]; if (i >= m.instanceMatrix.count) return; n[shape]++;
    const a = m.instanceMatrix.array, j = i * 16, q = m.instanceColor.array;
    const cp = Math.sqrt(1 - sp * sp);   // sp: how steeply the nose points up
    a[j] = dx * s * cp; a[j + 1] = sp * s; a[j + 2] = dz * s * cp; a[j + 3] = 0; a[j + 4] = -dx * sp * s; a[j + 5] = cp * s; a[j + 6] = -dz * sp * s; a[j + 7] = 0; a[j + 8] = -dz * s; a[j + 9] = 0; a[j + 10] = dx * s; a[j + 11] = 0; a[j + 12] = x; a[j + 13] = y; a[j + 14] = z; a[j + 15] = 1;
    q[i * 3] = col.r; q[i * 3 + 1] = col.g; q[i * 3 + 2] = col.b;
  };
  for (const s of svcs) {
    const lay = s.lay, on = show[lay], shape = s.shape, L = SHAPES[shape][0];
    if (!on) { counts[lay] += Sim.count(s, T); continue; }
    Sim.active(s, T, dep => {
      counts[lay]++;
      const d = Sim.along(s, T - dep); Sim.at(s, d, o);
      const mine = sel && sel.type === 'v' && sel.s === s && sel.dep === dep;
      const y = Sim.height(s, d), dc = Math.hypot(o.x - cx, cy - y, o.z - cz), sc = Math.max(1, MINPX[shape] * (mine ? 2 : 1) * dc * k / L);
      list.push(s, dep, o.x, o.z, y);
      if (mine) { sel.d = d; sel.x = o.x; sel.y = y; sel.z = o.z; sel.dx = o.dx; sel.dz = o.dz; if (mode === 'cab') return; }
      if (shape === 'plane') put('plane', o.x, o.z, o.dx, o.dz, sc, WHITE, y, s.arr ? (Sim.height(s, d) > 0 ? .04 : 0) : Math.min(.2, (Sim.height(s, d + 150) - Sim.height(s, d - 50)) / 200));
      else if (shape === 'car') {
        const cars = s.kind ? 8 : 4, step = L * sc;
        for (let c = 0; c < cars; c++) { Sim.at(s, d + (cars / 2 - .5 - c) * step, o2); put('car', o2.x, o2.z, o2.dx, o2.dz, sc, RAIL[s.kind]); }
      } else {
        const off = shape === 'boat' ? 6 : 3.6 * Math.min(sc, 4);    // keep right
        put(shape, o.x - o.dz * off, o.z + o.dx * off, o.dx, o.dz, sc, shape === 'boat' ? FERRY : PAINT[s.kind], shape === 'boat' ? 0 : Landmarks.height(o.x, o.z));
      }
    });
  }
  for (const key in inst) { const m = inst[key]; m.count = n[key]; m.instanceMatrix.updateRange.count = n[key] * 16; m.instanceColor.updateRange.count = n[key] * 3; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = n[key] > 0; }
}

/* ---------- camera ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function place() {
  if (mode !== 'free' && sel && sel.type === 'v') { cam.x = sel.x; cam.z = sel.z; }
  const lift = mode !== 'free' && sel?.type === 'v' ? sel.y || 0 : 0; cam.y = (cam.y || 0) + (lift - (cam.y || 0)) * (Math.abs(lift - (cam.y || 0)) < 150 || mode === 'cab' ? 1 : .08);
  if (mode === 'cab' && sel) {
    const s = sel.s, h = s.mode === 'danfo' ? 2.4 : s.mode === 'flight' ? 4.5 + sel.y : 4.2, L = SHAPES[s.shape][0] * (s.mode === 'train' ? (s.kind ? 4 : 2) : .5);
    Sim.at(s, sel.d + L, o2); const off = s.mode === 'danfo' ? 3.6 : 0; const px = o2.x - o2.dz * off, pz = o2.z + o2.dx * off;
    Sim.at(s, sel.d + L + 45, o); const tx = o.x - o.dz * off - px, tz = o.z + o.dx * off - pz, want = Math.atan2(tx, tz);
    if (cam.cab == null) cam.cab = want; let e = want - cam.cab; e = Math.atan2(Math.sin(e), Math.cos(e)); cam.cab += e * .08;
    const y = h + (s.mode === 'danfo' ? Landmarks.height(px, pz) : 0);
    camera.position.set(px, y, pz); camera.near = .5; camera.far = 40000; camera.updateProjectionMatrix();
    camera.lookAt(px + Math.sin(cam.cab) * 100, y - (s.mode === 'flight' ? 12 : 5), pz + Math.cos(cam.cab) * 100); U.fog.value = scene.fog.density = 1.6e-4 / (1 + (sel.y || 0) / 120);
  } else {
    cam.cab = null; cam.d = clamp(cam.d, 60, 110000); cam.pol = clamp(cam.pol, .02, 1.48); cam.x = clamp(cam.x, -90000, 90000); cam.z = clamp(cam.z, -45000, 45000);
    const r = Math.sin(cam.pol) * cam.d;
    camera.position.set(cam.x + r * Math.sin(cam.az), Math.cos(cam.pol) * cam.d + 2 + cam.y, cam.z + r * Math.cos(cam.az));
    camera.near = Math.max(1, cam.d / 60); camera.far = cam.d * 12 + 60000; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0);
    camera.lookAt(cam.x, cam.y, cam.z); U.fog.value = scene.fog.density = .32 / (cam.d + 6000 + cam.y * 4);
  }
  const b = panel.getBoundingClientRect(), phone = W <= 760, tx = phone ? 0 : -(b.right + 8) / 2, ty = phone ? H / 2 - (b.top + 190) / 2 : 45;
  view.x += (tx - view.x) * .12; view.y += (ty - view.y) * .12;
  camera.setViewOffset(W, H, view.x, view.y, W, H); camera.updateMatrixWorld(); U.k.value = KP();
}
const view = { x: 0, y: 0 };
function go(to, ms = 1100) {
  if (calm) ms = 0; const from = { ...cam }; let da = (to.az ?? cam.az) - cam.az; da = Math.atan2(Math.sin(da), Math.cos(da));
  fly = { t0: performance.now(), ms, f: u => { const e = u < .5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2; for (const k of ['x', 'z', 'pol']) if (to[k] != null) cam[k] = from[k] + (to[k] - from[k]) * e; if (to.d) cam.d = from.d * (to.d / from.d) ** e; cam.az = from.az + da * e; } };
}
const v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
function ground(px, py) { v3.set(px / W * 2 - 1, 1 - py / H * 2, .5).unproject(camera).sub(camera.position); if (v3.y > -.02) return null; const t = -camera.position.y / v3.y; return { x: camera.position.x + v3.x * t, z: camera.position.z + v3.z * t }; }
function screen(x, z, y = 0) { v4.set(x, y, z).project(camera); return v4.z > 1 ? null : { x: (v4.x + 1) / 2 * W, y: (1 - v4.y) / 2 * H }; }

const ptr = new Map(); let moved = 0, cv = $('gl');
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch { } ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 1) moved = 0; fly = null; hits.hidden = true; });
cv.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; moved += Math.abs(dx) + Math.abs(dy);
  if (ptr.size === 1) {
    if (mode !== 'free' || e.buttons === 2 || e.shiftKey || e.ctrlKey) { cam.az -= dx * .006; cam.pol -= dy * .005; }
    else { const a = ground(p.x, p.y), b = ground(e.clientX, e.clientY); if (a && b) { const lim = cam.d * .4; cam.x += clamp(a.x - b.x, -lim, lim); cam.z += clamp(a.z - b.z, -lim, lim); } }
  } else if (ptr.size === 2) {
    const q = [...ptr.entries()].find(([i]) => i !== e.pointerId)[1], a0 = Math.atan2(p.y - q.y, p.x - q.x), a1 = Math.atan2(e.clientY - q.y, e.clientX - q.x);
    cam.d *= Math.hypot(p.x - q.x, p.y - q.y) / (Math.hypot(e.clientX - q.x, e.clientY - q.y) || 1); cam.az += Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); cam.pol -= dy * .002;
  }
  p.x = e.clientX; p.y = e.clientY; if (ptr.size < 3) place();
});
const lift = e => { const was = ptr.delete(e.pointerId); if (was && e.type === 'pointerup' && !ptr.size && moved < 8 && e.button === 0) pick(e.clientX, e.clientY); };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
cv.addEventListener('wheel', e => { e.preventDefault(); fly = null; const g = mode === 'free' && ground(e.clientX, e.clientY), f = Math.exp(clamp(e.deltaY, -120, 120) * .0016), d = cam.d; cam.d = clamp(d * f, 60, 110000); if (g) { const u = 1 - cam.d / d; cam.x += (g.x - cam.x) * u; cam.z += (g.z - cam.z) * u; } }, { passive: false });
cv.addEventListener('keydown', e => {
  const s = cam.d * .06, m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (m) { if (mode === 'free') { const c = Math.cos(cam.az), n = Math.sin(cam.az); cam.x += (m[0] * c + m[1] * n) * s; cam.z += (-m[0] * n + m[1] * c) * s; } else cam.az += m[0] * .1; e.preventDefault(); }
  if (e.key === '+' || e.key === '=') cam.d *= .85; if (e.key === '-') cam.d /= .85; if (e.key === 'Escape') close();
});

/* ---------- picking and selection ---------- */
function pick(px, py) {
  if (mode === 'cab') return;
  let best = 24, hit = null;
  for (let i = 0; i < list.length; i += 5) { const p = screen(list[i + 2], list[i + 3], list[i + 4]); if (!p) continue; const d = Math.hypot(p.x - px, p.y - py) - (list[i].mode === 'danfo' ? 0 : 8); if (d < best) { best = d; hit = { type: 'v', s: list[i], dep: list[i + 1] }; } }
  for (const s of stops) if (s.kind === 4 ? false : s.kind > 1 ? cam.d < 45000 : cam.d < 2400) { const p = screen(s.x, s.z); if (!p) continue; const d = Math.hypot(p.x - px, p.y - py) + 2; if (d < best) { best = d; hit = { type: 'stop', stop: s }; } }
  if (!hit) return; hit.type === 'v' ? ride(hit.s, hit.dep) : openStop(hit.stop);
}
const shift = (s, by) => { const X = [], Z = []; for (let i = 0; i < s.n; i++) { const a = Math.max(0, i - 1), b = Math.min(s.n - 1, i + 1), dx = s.X[b] - s.X[a], dz = s.Z[b] - s.Z[a], L = Math.hypot(dx, dz) || 1; X.push(s.X[i] - dz / L * by); Z.push(s.Z[i] + dx / L * by); } return { X, Z }; };
function line(s) {
  for (const m of [routeMesh, ...cabMeshes]) if (m) { scene.remove(m); m.geometry.dispose(); }
  routeMesh = null; cabMeshes = []; if (!s) return;
  if (s.mode === 'flight') {      // a climbing line instead of a road
    const P = [], q = {}; for (let d = 0; d <= s.len; d += 250) { Sim.at(s, d, q); P.push(q.x, Sim.height(s, d) + 4, q.z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); routeMesh = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#ffffff', fog: false })); routeMesh.renderOrder = 11; routeMesh.frustumCulled = false; scene.add(routeMesh); return;
  }
  const strip = (by, w, color, dash, px = 0, order = 7) => { const m = ribbon([{ ...shift(s, by), w }], { value: new THREE.Color(color) }, px, order); m.material.uniforms.dash.value = dash; scene.add(m); return m; };
  routeMesh = strip(0, 1.6, '#fff', 0, 3);
  if (s.mode === 'danfo') cabMeshes = [strip(0, .35, '#fff', 9)];
  if (s.mode === 'train') cabMeshes = [strip(0, 5, '#6e5a4c', 0), strip(0, 2.6, '#c9bba6', .9, 0, 8), strip(-.72, .12, '#eef3f5', 0, 0, 9), strip(.72, .12, '#eef3f5', 0, 0, 9)];   // ballast, sleepers, rails
}
function ride(s, dep) {
  show[s.lay] = true; sel = { type: 'v', s, dep }; Sim.at(s, sel.d = Sim.along(s, T - dep), o); Object.assign(sel, o); mode = 'follow'; line(s);
  const d = s.mode === 'flight' ? 260 : s.mode === 'train' ? 700 : s.mode === 'ferry' ? 420 : 170;
  go({ d: Math.min(cam.d, d), pol: Math.max(cam.pol, 1.05), az: Math.atan2(-o.dx, -o.dz) + .5 }, 1500); drawPanel();
}
function openStop(s) { mode = 'free'; sel = { type: 'stop', stop: s }; line(null); go({ x: s.x, z: s.z, d: Math.min(cam.d, 1500) }); drawPanel(); }
function openMark(i) { const m = Landmarks.LIST[i]; mode = 'free'; sel = { type: 'mark', i }; line(null); go({ x: m.x, z: m.z, d: m.d * (W <= 760 ? 1.8 : 1), pol: 1.2, az: m.az }, 2200); drawPanel(); }
function close() { sel = null; mode = 'free'; line(null); if (cam.d < 300) go({ d: 900 }); drawPanel(); }
// ride any vehicle that matches; if none is running, move the clock to the next one
function rideAny(ok, what) {
  const run = []; let soon = null;
  for (const s of svcs) if (ok(s)) { Sim.active(s, T, dep => { const u = (T - dep) / s.dur; if (u < .7) run.push([s, dep]); }); const n = Sim.next(s, T); if (n != null && (!soon || n < soon[1])) soon = [s, n]; }
  if (run.length) return ride(...run[Math.floor(Math.random() * run.length)]);
  if (!soon) return say('No departures found for ' + what + '.');
  T = soon[1] + 5; syncDay(); say('None running at that time. Clock moved to the next departure, ' + stamp(T) + '.'); ride(...soon);
}

/* ---------- panel ---------- */
const hm = t => { t = Math.floor(((t % 86400) + 86400) % 86400 / 60); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
const DN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const stamp = t => DN[Sim.wday(Math.floor(t / 86400))] + ' ' + hm(t);
const nice = n => n.toLocaleString('en');
let toastT; function say(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 5000); }
function drawPanel() {
  if (!sel) {
    panel.innerHTML = `<div><h2>Pick something to ride</h2><div class="start">${has.danfo ? '<button data-go="danfo">Ride a danfo</button>' : ''}<button data-go="blue">Ride the Blue Line</button>${has.ferry ? '<button data-go="ferry">Take a ferry</button>' : '<button data-go="red">Ride the Red Line</button>'}${has.flight ? '<button data-go="flight">Catch a flight</button>' : ''}<button data-go="marks">Tour the landmarks</button></div><p class="note">Or tap any vehicle or stop on the map.</p></div>`;
  } else if (sel.type === 'mark') {
    const L = Landmarks.LIST, m = L[sel.i], n = L.length;
    panel.innerHTML = `<div><button class="x" data-x aria-label="Close">×</button><span class="tag" style="background:#a8452c">Landmark ${sel.i + 1} of ${n}</span><h2>${esc(m.name)}</h2><p>${esc(m.text)}</p><div class="acts"><button data-mark="${(sel.i + n - 1) % n}">Previous</button><button data-mark="${(sel.i + 1) % n}">Next</button></div></div>`;
  } else if (sel.type === 'v') {
    const s = sel.s, f = s.fare;
    panel.innerHTML = `<div><button class="x" data-x aria-label="Close">×</button><span class="tag" style="background:${tint(s)}">${KIND[s.mode][s.kind]}</span><h2>${s.arr ? 'From' : 'To'} ${esc(s.head)}</h2>${s.mode === 'train' ? '' : `<p>${esc(s.name)}</p>`}${s.est ? '<p><b>Estimated flight.</b> No published time was found for it.</p>' : ''}
      <div class="facts"><span><b id="fs"></b>Est. speed</span>${s.mode === 'flight' ? '<span><b id="fa"></b>Est. height</span>' : `<span><b>${(s.len / 1000).toFixed(1)} km</b>Route</span>`}${f ? `<span><b>₦${nice(f)}</b>Fare in 2022</span>` : ''}</div>
      <div class="acts"><button data-m="follow">Follow</button><button data-m="cab">${s.mode === 'ferry' ? 'From the bow' : s.mode === 'flight' ? 'Cockpit view' : "Driver's view"}</button><button data-m="free">Look around</button></div></div>
      <ol>${s.prof.map((p, i) => `<li data-i="${i}"><time>${hm(Sim.shown(s, sel.dep, i))}</time><i></i>${stops[p.stop].kind === 4 ? `<span>${s.arr ? 'Enters' : 'Leaves'} the map</span>` : `<button data-stop="${p.stop}">${esc(stops[p.stop].name)}</button>`}</li>`).join('')}</ol>`;
  } else {
    const st = sel.stop, seen = new Set(), rows = [];
    for (const m of stops) if (m === st || (m.name === st.name && Math.hypot(m.x - st.x, m.z - st.z) < 500)) for (const [i, k] of m.at) {
      const s = svcs[i]; if ((k === s.prof.length - 1 && !s.arr) || seen.has(i)) continue; seen.add(i);
      const n = Sim.next(s, T - s.prof[k].b); if (n != null) rows.push([Sim.shown(s, n, k), s, n]);
    }
    rows.sort((a, b) => a[0] - b[0]); sel.until = rows[0] ? Math.max(rows[0][0], T + 20) : Infinity; sel.from = T; const day = Math.floor(T / 86400);
    panel.innerHTML = `<div><button class="x" data-x aria-label="Close">×</button><h2>${esc(st.name)}</h2><p>${rows.length ? st.kind === 3 ? 'Next flights in and out' : `Next from here, ${rows.length} route${rows.length > 1 ? 's' : ''}` : 'Vehicles only arrive here.'}</p></div>` +
      rows.slice(0, 50).map(([t, s, dep]) => `<button class="row" data-svc="${s.i}" data-dep="${dep}"><time>${Math.floor(t / 86400) === day ? hm(t) : stamp(t)}</time><span>${s.mode === 'flight' ? (s.arr ? 'From ' : 'To ') : ''}${esc(s.head)}</span><small>${KIND[s.mode][s.kind]}${s.est ? ', estimated' : ''}</small></button>`).join('') +
      (rows.length ? `<div><p class="note">Estimated times. Tap one to ride it.</p></div>` : '');
  }
  if (sel?.type === 'v') live(true); panel.scrollTop = 0;
}
let nextLi = -1;
function live(force) {
  if (!sel || sel.type !== 'v') return; const { s, dep } = sel, el = T - dep;
  if (el > s.dur || el < 0) { const done = s; say(el < 0 ? 'That trip has not left yet at this time.' : (s.arr ? 'Landed from ' : s.mode === 'flight' ? 'This flight has left the map for ' : 'Trip finished at ') + s.head + '.'); close(); return done; }
  const b = $('fs'); if (b) b.textContent = Math.round((Sim.along(s, el + 5) - Sim.along(s, el - 5)) / 10 * 3.6) + ' km/h'; const fa = $('fa'); if (fa) fa.textContent = nice(Math.round(Sim.height(s, Sim.along(s, el)) / 10) * 10) + ' m';
  const n = s.prof.findIndex(p => p.b >= el); if (n === nextLi && !force) return; nextLi = n;
  panel.querySelectorAll('li').forEach((l, i) => { l.className = i < n ? 'past' : i === n ? 'next' : ''; });
  panel.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode));
}
panel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if ('x' in d) close();
  else if (d.go === 'danfo') rideAny(s => s.mode === 'danfo' && s.kind === 0 && s.len > 6000 && [0, s.n - 1].every(i => s.X[i] > -8000 && s.X[i] < 9000 && s.Z[i] > -12000 && s.Z[i] < 9000), 'danfos');
  else if (d.go === 'blue') rideAny(s => s.mode === 'train' && !s.kind, 'the Blue Line');
  else if (d.go === 'ferry') rideAny(s => s.mode === 'ferry' && s.len > 5000 && s.X[0] > -3000, 'ferries');
  else if (d.go === 'red') rideAny(s => s.mode === 'train' && s.kind, 'the Red Line');
  else if (d.go === 'flight') rideAny(s => s.mode === 'flight', 'planes');
  else if (d.go === 'marks') openMark(0);
  else if (d.mark) openMark(+d.mark);
  else if (d.m) { mode = d.m; if (mode !== 'cab' && cam.d < 200) cam.d = 400; live(true); }
  else if (d.stop) openStop(stops[+d.stop]);
  else if (d.svc) { const s = svcs[+d.svc], dep = +d.dep; if (dep > T) { T = dep + 1; syncDay(); say(`Clock moved to ${s.arr ? 'its approach' : 'its departure'}, ${stamp(T)}.`); } ride(s, dep); }
});

/* ---------- search ---------- */
const hits = $('hits'), q = $('q'), norm = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim();
let index = [];
function find() {
  const w = norm(q.value).split(' ').filter(Boolean); if (!w.length) { hits.hidden = true; return; }
  const r = []; for (const e of index) if (w.every(x => e.k.includes(x))) { r.push([(e.k.startsWith(w[0]) ? 0 : 5) + e.o + e.k.length / 100, e]); }
  r.sort((a, b) => a[0] - b[0]);
  hits.innerHTML = r.slice(0, 30).map(([, e]) => `<button data-n="${index.indexOf(e)}"><span>${esc(e.t)}</span><small>${e.c}</small></button>`).join('') || '<p>Nothing matches. Try an area such as Yaba or CMS.</p>'; hits.hidden = false;
}
q.addEventListener('input', find); q.addEventListener('focus', find);
q.addEventListener('keydown', e => { if (e.key === 'Enter') hits.querySelector('button')?.click(); if (e.key === 'Escape') hits.hidden = true; });
hits.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; hits.hidden = true; index[+b.dataset.n].f(); });

/* ---------- layers, clock, buttons ---------- */
$('layers').innerHTML = LAYERS.map(l => `<button id="l-${l.id}" data-l="${l.id}" aria-pressed="true"><b>0</b><i style="background:${l.color}"></i>${l.name}</button>`).join('');
$('layers').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const l = b.dataset.l; show[l] = !show[l]; if (!show[l] && sel?.type === 'v' && sel.s.lay === l) close(); });
const speed = $('speed'), day = $('day'), tod = $('tod'); let holding = false;
speed.onchange = () => { rate = +speed.value; }; const setPlay = p => { playing = p; $('play').textContent = p ? 'Pause' : 'Play'; };
$('play').onclick = () => setPlay(!playing);
const kindOf = t => { const w = Sim.wday(Math.floor(t / 86400)); return w === 5 ? 'sat' : w === 6 ? 'sun' : 'wk'; };
let histKey; function syncDay() { const k = kindOf(T); day.value = k; if (k !== histKey) { histKey = k; hist(); } }
day.onchange = () => { while (kindOf(T) !== day.value) T += 86400; syncDay(); if (sel?.type === 'stop') drawPanel(); };
$('now').onclick = () => { T = lagosNow(); speed.value = '1'; rate = 1; setPlay(true); syncDay(); say('Current Lagos time, normal speed. Positions are still estimates.'); if (sel?.type === 'stop') drawPanel(); };
tod.oninput = () => { T = Math.floor(T / 86400) * 86400 + +tod.value; }; tod.onchange = () => { if (sel?.type === 'stop') drawPanel(); };
function hist() {   // vehicles on the road through the day
  const d = Math.floor(T / 86400) * 86400, n = 96, v = []; for (let i = 0; i < n; i++) { let c = 0; for (const s of svcs) c += Sim.count(s, d + (i + .5) * 900); v.push(c); }
  const m = Math.max(1, ...v); $('hist').setAttribute('viewBox', `0 0 ${n} 100`); $('hist').innerHTML = v.map((c, i) => `<rect x="${i + .1}" width=".8" y="${100 - c / m * 100}" height="${c / m * 100}" fill="#ffc20a"/>`).join('');
}
$('zin').onclick = () => go({ d: cam.d * .5 }, 350); $('zout').onclick = () => go({ d: cam.d * 2 }, 350);
$('tilt').onclick = () => go({ pol: cam.pol > 1.1 ? .05 : cam.pol > .5 ? 1.25 : .82 }, 600); $('north').onclick = () => go({ az: 0 }, 600);
$('info').onclick = () => $('about').showModal(); $('shut').onclick = () => $('about').close();

/* ---------- labels ---------- */
const pool = [], box$ = $('labels'); let labs = [];
function chooseLabels() {
  labs = PLACES.filter(p => p[3] === 1 ? cam.d > 1500 : p[3] === 3 ? cam.d < 22000 && cam.d > 1500 : p[3] === 2 ? cam.d > 9000 : cam.d < 48000 && cam.d > 1500).map(p => ({ t: p[0], x: p[1], z: p[2], c: p[3] === 1 ? 'city' : p[3] >= 2 ? 'sea' : '', p: p[3] === 1 ? 0 : 2 }));
  if (cam.d < 7000 && mode !== 'cab') for (const m of Landmarks.LIST) labs.push({ t: m.name, x: m.x, y: m.y, z: m.z, c: 'rail', p: 1 });
  if (cam.d < 20000) for (const s of stops) if (s.kind === 2 || s.kind === 3) labs.push({ t: s.name, x: s.x, z: s.z, c: 'rail', p: 1 });
  if (cam.d < 2400 && mode !== 'cab') { const near = stops.filter(s => s.kind < 2 && Math.hypot(s.x - cam.x, s.z - cam.z) < cam.d * .8).sort((a, b) => b.at.length - a.at.length).slice(0, 16); for (const s of near) labs.push({ t: s.name, x: s.x, z: s.z, c: '', p: 3 }); }
  if (mode === 'cab') labs = sel.s.prof.map(p => stops[p.stop]).filter(s => Math.hypot(s.x - sel.x, s.z - sel.z) < 2500).map(s => ({ t: s.name, x: s.x, z: s.z, c: 'rail', p: 1 }));
  labs.sort((a, b) => a.p - b.p);
}
function drawLabels() {
  const used = []; let n = 0;
  for (const l of labs) {
    const p = screen(l.x, l.z, l.y || 0); if (!p || p.x < -60 || p.y < 0 || p.x > W + 60 || p.y > H) continue;
    const w = l.t.length * (l.c === 'city' ? 9 : 7.4) + 10, r = [p.x - w / 2, p.y - 28, p.x + w / 2, p.y - 6];
    if (used.some(u => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1])) continue; used.push(r);
    const e = pool[n] || (pool[n] = box$.appendChild(document.createElement('div'))); if (e.textContent !== l.t) e.textContent = l.t; if (e.className !== l.c) e.className = l.c;
    e.style.display = ''; e.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y - 28).toFixed(1)}px) translateX(-50%)`; n++;
  }
  for (; n < pool.length; n++) pool[n].style.display = 'none';
}

/* ---------- loop ---------- */
let last = performance.now(), slow = 0;
function size() { W = innerWidth; H = innerHeight; gl.setSize(W, H, false); camera.aspect = W / H; }
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now; if (playing) T += dt * rate; U.time.value += calm ? 0 : dt;
  if (fly) { const u = fly.ms ? Math.min(1, (now - fly.t0) / fly.ms) : 1; fly.f(u); if (u >= 1) fly = null; }
  if (now - slow > 200) {
    slow = now; if (sel?.type === 'stop' && (T > sel.until + 20 * rate / 10 || T < sel.from - 60)) { const y = panel.scrollTop; drawPanel(); panel.scrollTop = y; } light(); chooseLabels(); live(); syncDay(); $('hm').textContent = hm(T);
    const d = new Date(Math.floor(T / 86400) * 864e5); $('dn').textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
    if (document.activeElement !== tod || playing) tod.value = T % 86400;
    for (const l of LAYERS) { const b = $('l-' + l.id); b.firstChild.textContent = nice(counts[l.id] || 0); b.setAttribute('aria-pressed', show[l.id]); }
    smallRoads.visible = cam.d < 30000 || mode === 'cab'; stopPts.visible = cam.d < 2400 && mode !== 'cab'; railPts.visible = cam.d < 45000 && mode !== 'cab';
  }
  const inCab = mode === 'cab'; if (routeMesh) routeMesh.visible = !inCab; for (const m of cabMeshes) m.visible = inCab; for (const m of railMeshes) m.visible = !inCab;
  vehicles(); place(); City.step(now); gl.render(scene, camera); drawLabels(); requestAnimationFrame(frame);
}
async function start(saved) {
  try {
    if (saved?.cam) { Object.assign(cam, saved.cam); T = saved.T; }
    const data = await load(['services', 'stops', 'water', 'roads', 'buildings', 'city', 'flights', 'airport']);
    { const [fs, fr] = data[6], n = data[1].length; data[1].push(...fs); for (const r of fr) { for (let i = 0; i < r.s.length; i += 4) r.s[i] += n; data[0].push(r); } }
    ({ svcs, stops } = Sim.init(data[0], data[1]));
    TILES = data[5]; for (const s of svcs) has[s.mode] = true;
    for (const e of document.querySelectorAll('[data-need]')) e.hidden = !has[e.dataset.need]; for (const e of document.querySelectorAll('[data-without]')) e.hidden = !!has[e.dataset.without];
    for (const l of LAYERS) $('l-' + l.id).hidden = !svcs.some(l.has);
    for (const s of svcs) { s.lay = LAYERS.find(l => l.has(s)).id; s.shape = shapeOf(s); }
    const names = new Map(); for (const s of svcs) { const k = s.mode + s.name; names.has(k) ? names.get(k).push(s) : names.set(k, [s]); }
    index = [...PLACES.filter(p => p[3] !== 2).map(p => ({ t: p[0], c: 'Area', o: 0, f: () => { close(); go({ x: p[1], z: p[2], d: 5500 }); } })), ...Landmarks.LIST.map((m, i) => ({ t: m.name, c: 'Landmark', o: 0, f: () => openMark(i) })),
      ...[...names.values()].map(l => ({ t: l[0].name, c: KIND[l[0].mode][l[0].kind].replace(/^(Blue|Red) Line$/, 'Train'), o: l[0].mode === 'train' ? 0 : 3, f: () => rideAny(s => l.includes(s), l[0].name) })),
      ...stops.filter(s => s.at.length && s.kind < 4).map(s => ({ t: s.name, c: ['Stop', 'Jetty', 'Station', 'Airport'][s.kind], o: 1, f: () => openStop(s) }))];
    for (const e of index) e.k = norm(e.t);
    build(data); size(); addEventListener('resize', size); setPlay(playing); drawPanel(); place(); $('load').remove(); requestAnimationFrame(frame);
    self.claude?.hot?.snapshot?.(() => ({ cam: { ...cam }, T }));
  } catch (e) { console.error(e); $('lp').textContent = /WebGL/i.test(e.message) ? 'This map needs WebGL, which this browser has turned off.' : 'The map did not load. Reload the page to try again.'; }
}
self.claude?.hot?.ready ? self.claude.hot.ready(start) : start(self.claude?.hot?.data);
self.eko = { cam, set: t => { T = t; }, get: () => ({ T, mode, sel, counts, city: City.stat(), n: list.length / 5, ms: (() => { const a = performance.now(); for (let i = 0; i < 20; i++) vehicles(); return (performance.now() - a) / 20; })() }), rideAny, close, ride, openMark, svcs: () => svcs };   // for testing in the console
}
