{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const lagosNow = () => Date.now() / 1000 + 3600;
// phones and other small screens get a lighter city; add ?detail=full or ?detail=light to the address to choose
const LITE = (q => q ? q === 'light' : Math.min(innerWidth, innerHeight) <= 500 || innerWidth <= 760)(new URLSearchParams(location.search).get('detail'));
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
let localP; const hasLocal = () => localP ||= get('local/ready.json').then(r => r.ok, () => false);
// small local servers drop requests when many arrive at once, so ask again before giving up
async function get(url, tries = 3) { try { return await fetch(url); } catch (e) { if (tries < 2) throw e; await new Promise(r => setTimeout(r, 400)); return get(url, tries - 1); } }
async function load(names) {
  let got = 0;
  return Promise.all(names.map(async n => {
    let r = LOCAL && (n === 'services' || n === 'stops') && await hasLocal() ? await get('local/' + n + '.json') : await get(n + '.json'); if (!r.ok) throw Error(n + ' did not load');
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
const U = { photo: { value: new THREE.Color('#fff') }, night: { value: 0 }, day: { value: 1 }, throwx: { value: 0 }, throwz: { value: 0 }, shade: { value: .3 }, land: { value: new THREE.Color() }, water: { value: new THREE.Color() }, road: { value: new THREE.Color() }, minor: { value: new THREE.Color() }, track: { value: new THREE.Color() }, sky: { value: new THREE.Color() }, k: { value: 1 }, fog: { value: 1e-5 }, time: { value: 0 } };
const FOGV = 'varying float vd;', FOGF = 'uniform vec3 sky;uniform float fog;varying float vd;vec3 mist(vec3 c){float f=1.-exp(-vd*vd*fog*fog);return mix(c,sky,f);}';
const DAYLAND = new THREE.Color(PAL.day[0]);
let sun, hemi, vehMat, inst = {}, routeMesh, stopPts, railPts;

function flat(uniforms, vs, fs) {
  return new THREE.ShaderMaterial({ uniforms: { sky: U.sky, fog: U.fog, k: U.k, time: U.time, ...uniforms }, vertexShader: FOGV + vs, fragmentShader: FOGF + fs, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
}
// lines with a real width in metres that never get thinner than px pixels
function ribbon(lines, color, px, order) {
  const pos = [], nor = [], idx = [], run = [];
  for (const { X, Z, Y, w } of lines) {
    const n = X.length, base = pos.length / 3;
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (i) m += Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); run.push(m, m);
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = X[b] - X[a], dz = Z[b] - Z[a]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const y = Y ? Y[i] : 0; pos.push(X[i], y, Z[i], X[i], y, Z[i]); nor.push(-dz, dx, w / 2, dz, -dx, w / 2);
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
const level = (x, z) => Math.max(Landmarks.height(x, z), Roads.height(x, z));      // how high the road or track is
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
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, LITE ? 1.6 : 2));
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(FOV, 1, 10, 2e5);
  scene.add(sun = new THREE.DirectionalLight('#fff', 2), hemi = new THREE.HemisphereLight('#fff', '#a5563c', 1.6));
  const plain = 'void main(){vec4 p=modelViewMatrix*vec4(position,1.);vd=-p.z;w=position.xz;gl_Position=projectionMatrix*p;}';
  const land = new THREE.Mesh(new THREE.PlaneGeometry(9e5, 9e5, 40, 40).rotateX(-Math.PI / 2), flat({ color: U.land }, 'varying vec2 w;' + plain, 'uniform vec3 color;void main(){gl_FragColor=vec4(mist(color),1.);\n#include <colorspace_fragment>\n}'));
  land.renderOrder = 0; land.frustumCulled = false; scene.add(land);

  const [gx0, gz0, gx1, gz1] = GROUND, gg = new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0, 24, 24).rotateX(-Math.PI / 2).translate((gx0 + gx1) / 2, 0, (gz0 + gz1) / 2);
  const photo = new THREE.Mesh(gg, flat({ map: { value: null }, tintc: U.photo, land: U.land }, 'varying vec2 w;varying vec2 q;' + plain.replace('w=position.xz;', 'w=position.xz;q=uv;'),
    'uniform sampler2D map;uniform vec3 tintc,land;varying vec2 q,w;float h(vec2 p){p=mod(p,vec2(517.,431.));return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}void main(){vec3 c=texture2D(map,q).rgb;float s=1.-smoothstep(150.,1500.,vd);if(s>0.)c*=1.+s*(.22*(n(w*.21)-.5)+.3*(n(w*.9)-.5)+.22*(n(w*3.7)-.5)*(1.-smoothstep(60.,300.,vd)));float e=smoothstep(0.,.05,min(min(q.x,1.-q.x),min(q.y,1.-q.y)));gl_FragColor=vec4(mist(mix(land,c*tintc,e)),1.);\n#include <colorspace_fragment>\n}'));
  photo.renderOrder = .5; photo.frustumCulled = false; photo.visible = false; scene.add(photo);
  get('ground.webp').then(r => { if (!r.ok) throw Error(r.status); return r.blob(); }).then(b => new THREE.TextureLoader().load(URL.createObjectURL(b), t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy()); photo.material.uniforms.map.value = t; photo.visible = true; Trees.picture(t.image); })).catch(e => { Trees.noPicture(); console.warn('Ground picture did not load', e); });

  const wm = flat({ color: U.water }, 'varying vec2 w;' + plain,
    'uniform vec3 color;uniform float time;varying vec2 w;void main(){float a=sin(w.x*.021+time*.5+sin(w.y*.013)*2.)*sin(w.y*.034-time*.4);float f=smoothstep(9000.,500.,vd);gl_FragColor=vec4(mist(color*(1.+.13*f*smoothstep(.55,1.,a))),1.);\n#include <colorspace_fragment>\n}');
  for (const rings of water) {
    const path = r => { const { X, Z } = undelta(r); return X.map((x, i) => new THREE.Vector2(x, Z[i])); };
    const sh = new THREE.Shape(path(rings[0])); sh.holes = rings.slice(1).map(r => new THREE.Path(path(r)));
    const g = new THREE.ShapeGeometry(sh), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), 0, p.getY(i));
    const m = new THREE.Mesh(g, wm); m.renderOrder = 1; m.frustumCulled = false; scene.add(m);
  }
  const WD = [24, 20, 15, 11, 8], net = Roads.build({ roads: roads.map(r => ({ c: r[0], ...undelta(r, 1) })), water: water.flat().map(r => undelta(r)), rails: svcs.filter((s, i) => s.mode === 'train' && svcs.findIndex(q => q.name === s.name) === i), calm: Landmarks.away, flat, U, lite: LITE, day: U.day }); scene.add(...net.meshes); smallRoads = net.small; verges = net.verge; bridges = net;
  const strips = k => airport.filter(r => r[0] === k).map(r => ({ ...undelta(r, 1), w: k ? 22 : 55 }));
  scene.add(ribbon(strips(1), U.minor, .5, 3), ribbon(strips(0), U.road, 2, 4)); { const m = ribbon(strips(0).map(l => ({ ...l, w: 1.2 })), { value: new THREE.Color('#fff') }, 0, 5); m.material.uniforms.dash.value = 60; scene.add(m); }
  const seen = {};
  for (const s of svcs) if (s.mode === 'train' && !seen[s.name]) { seen[s.name] = 1; const l = [{ ...Roads.drape(s), w: 14 }], c = { value: RAIL[s.kind] }; const two = [ribbon(l, { value: new THREE.Color('#fff') }, 5, 5), ribbon([{ ...l[0], w: 8 }], c, 3, 6)]; railMeshes.push(...two); scene.add(...two); }

  scene.fog = new THREE.FogExp2('#fff', 1e-5);
  City.init(buildings); Landmarks.build(scene, City.shadow);
  Trees.init({ lite: LITE, uniforms: U, ground: GROUND, sources: { water: water.map(rings => rings.map(r => undelta(r))), clear: Landmarks.CLEAR, lines: [...roads.map(r => ({ ...undelta(r, 1), w: WD[r[0]] + 7 })), ...svcs.filter(s => s.mode === 'danfo' || s.mode === 'train').map(s => ({ X: s.X, Z: s.Z, w: s.mode === 'train' ? 26 : 15 })), ...airport.map(r => ({ ...undelta(r, 1), w: r[0] ? 120 : 420 }))] } });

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
let smallRoads, verges, bridges, cabMeshes = [], railMeshes = [];

/* ---------- what the buildings wear ---------- */
// wi: metres along the wall (x50), wall length (x50), height to the roof (x100), kind of face x256 + a number for this building
const FACADE_TOOLS = `varying vec3 wp,wn;varying vec4 wi;uniform float night;uniform vec3 sky;
float hs(vec2 p){p=mod(p,vec2(517.,431.));return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1.,0.)),f.x),mix(hs(i+vec2(0.,1.)),hs(i+1.),f.x),f.y);}
float bd(float x,float lo,float hi,float w){return smoothstep(lo-w,lo+w,x)*(1.-smoothstep(hi-w,hi+w,x));}
float rc(vec2 q,vec4 r,vec2 w){return bd(q.x,r.x,r.y,w.x)*bd(q.y,r.z,r.w,w.y);}`;
const FACADE = `vec3 glow=vec3(0.);float cd=floor(wi.w+.5),kind=floor(cd/256.),sd=(cd-kind*256.)/251.,u=wi.x/50.;
if(kind<7.5){
  float L=max(wi.y/50.,.1),top=wi.z/100.,y=wp.y,bay=kind<.5?3.3:kind<1.5?3.9:kind<2.5?3.2:kind<3.5?1.7:6.5,storey=kind<1.5?3.1:kind<3.5?3.6:7.5;
  float nb=max(1.,floor(L/bay+.35)),nf=max(1.,floor(top/storey+.35)),face=floor(wn.x*4.+wn.z*9.);
  vec2 g=vec2(u/L*nb,y/top*nf),c=floor(g),q=fract(g),w=vec2(fwidth(u)*nb/L,fwidth(y)*nf/top)*.6+.002;
  float far=smoothstep(.16,.55,max(w.x,w.y)),on=step(1.5,L)*step(y,top),r=hs(c+vec2(sd*97.,face)),r2=hs(c.yx+vec2(face+3.,sd*61.));
  vec3 base=diffuseColor.rgb;
  #ifdef LITE
  base*=.95;
  #else
  base*=.80+.3*ns(vec2(u*1.3+sd*50.,y*.13))+.1*(ns(vec2(u,y)*2.7)-.5);                         // rain streaks and dust
  #endif
  vec4 R=kind<.5?vec4(.26,.74,.34,.76):kind<1.5?vec4(.24,.76,.32,.76):kind<2.5?vec4(.05,.95,.34,.84):kind<3.5?vec4(.035,.965,.04,.96):vec4(.18,.82,.74,.88);
  float win=rc(q,R,w)*on,pane=rc(q,R+vec4(.035,-.035,.03,-.03),w)*on*(kind<2.5?1.-bd(q.x,.49,.51,w.x):1.);
  vec3 glass=mix(vec3(.035,.05,.06),vec3(.34,.29,.22),step(.72,r2)*.55*step(kind,2.5)),frame=diffuse*(r<.5&&kind<1.5?vec3(.62):vec3(.13,.1,.08)),d=base;
  if(kind>2.5&&kind<3.5){glass=sd<.35?vec3(.03,.10,.16):sd<.65?vec3(.03,.10,.09):vec3(.10,.07,.045);glass*=.75+.5*r;frame=diffuse*.42;}
  float slab=kind<2.5?bd(q.y,-1.,.045,w.y)*step(.5,c.y):0.;d=mix(d,base*1.16,slab);d*=1.-.28*bd(q.y,-.1,0.,w.y+.02);
  #ifndef LITE
  if(kind<2.5){d=mix(d,base*1.2,rc(q,vec4(R.x-.05,R.y+.05,R.w,R.w+.05),w)*on);d*=1.-.25*rc(q,vec4(R.x,R.y,R.z-.16,R.z),w+.03)*on;}
  #endif
  if(kind>.5&&kind<1.5&&mod(c.x+floor(sd*9.),2.)<1.){                                            // balcony cut into the wall
    float hole=rc(q,vec4(.05,.95,.05,.9),w)*on,rail=rc(q,vec4(.05,.95,.05,.36),w)*on,bars=sd<.5?1.:mix(.45,bd(fract(q.x*16.),.0,.3,w.x*12.),1.-far);
    d=mix(d,base*(.30+.18*q.y),hole);pane=rc(q,vec4(.3,.72,.05,.78),w)*on*(1.-rail);win=pane;d=mix(d,base*1.08,rail*bars);
  }
  float shop=step(.62,hs(vec2(sd*313.,face)))*step(c.y,.5)*step(5.5,top)*step(kind,2.5),door=step(c.y,.5)*(1.-shop)*step(abs(c.x-floor(hs(vec2(face,sd*77.))*nb)),.5)*step(kind,1.5);
  if(shop>.5){                                                                                  // roller shutters under painted signs
    float s=rc(q,vec4(.07,.93,-.1,.68),w)*on,t=bd(q.y,.74,.95,w.y)*bd(q.x,.03,.97,w.x)*on;vec3 k=r<.2?vec3(.09,.14,.21):r<.36?vec3(.08,.14,.10):r<.84?vec3(.25,.24,.22):vec3(.22,.08,.06);
    d=mix(d,diffuse*k*(.85+.25*sin(y*36.)*(1.-smoothstep(.02,.09,fwidth(y)))),s);d=mix(d,diffuse*(r2<.2?vec3(.50,.36,.08):r2<.38?vec3(.34,.08,.06):r2<.8?vec3(.50,.47,.41):vec3(.08,.14,.27)),t);win=pane=0.;glow+=vec3(1.,.72,.38)*t*night*.45*step(.45,r);
  }
  if(door>.5){float s=rc(q,vec4(.33,.67,-.1,.7),w)*on;d=mix(d,diffuse*vec3(.12,.06,.035),s);win=pane=0.;}
  d=mix(d,frame,clamp(win-pane,0.,1.));
  #ifndef LITE
  if(kind<.5)pane*=1.-.55*bd(fract(q.x*18.),0.,.2,w.x*14.)*(1.-smoothstep(.008,.03,w.x));        // burglar bars
  if(kind<1.5)d=mix(d,diffuse*.55,rc(q,vec4(.78,.95,.14,.27),w)*on*step(.7,r)*step(.5,c.y));      // air conditioners
  #endif
  float flatPane=(R.y-R.x)*(R.w-R.z)*.85*on;d=mix(d,base*.93,far);pane=mix(pane,flatPane,far);
  d=mix(d,diffuse*glass,pane*.96);
  vec3 V=normalize(cameraPosition-wp),O=reflect(-V,wn);float f=pow(1.-max(dot(wn,V),0.),3.);
  glow+=mix(diffuse*.10,sky,smoothstep(-.15,.25,O.y))*(kind>2.5?.20+.6*f:.07+.5*f)*pane*(1.-night*.8);
  glow+=vec3(1.,.62,.26)*pane*mix(step(.62,r),.10+.24*hs(floor(vec2(u/9.,y/7.))+sd*31.),far)*night*(.55+.5*r2);
  d*=.60+.40*smoothstep(0.,3.6,y);if(kind<.5)d*=1.-.38*smoothstep(.8,0.,top-y);                   // dirt at the foot, shade under the eaves
  diffuseColor.rgb=d;
}else if(kind<8.5){                                                                             // corrugated sheets, rusting
  float near=1.-smoothstep(.05,.16,fwidth(u)),sheet=hs(vec2(floor(u/.95),sd*91.)),rust=0.;
  #ifndef LITE
  rust=smoothstep(.45,.85,ns(wp.xz*vec2(.6,.5)+sd*40.)*.5+ns(wp.xz*2.1)*.5+(sd-.5)*.35);
  #endif

  diffuseColor.rgb*=(.86+.2*sheet*(1.-smoothstep(.2,.7,fwidth(u)))+.06)*(1.+.17*sin(u*25.1)*near);
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*vec3(.20,.085,.04),rust*.42);
}else if(kind<9.5){                                                                             // flat concrete with damp patches
  float m=ns(wp.xz*.22+sd*30.)*.6+ns(wp.xz*1.1)*.4;diffuseColor.rgb*=.68+.5*m;
}`;

/* ---------- the city: big buildings always, every building near the camera ---------- */
const City = (() => {
  const T = 1500, tiles = new Map(); let mat, shadow, queue = [], busy = 0;
  const col = new THREE.Color();
  // wall paint, sheet roofs and flat roofs common in Lagos; the picture only gives a blurred roof colour, so it tints these
  const rgb = l => l.map(h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; });
  const PAINTS = rgb(['#d9cdb4', '#e6dfcf', '#cdb48c', '#d5b59c', '#bcc5bd', '#c9c4bb', '#a7a197', '#d3c08c', '#e9e5db', '#b4c3cb', '#c29f80', '#cbd0b8', '#99948b', '#dccbb0']);
  const SHEETS = rgb(['#84553d', '#8f4636', '#a3a39e', '#8b9092', '#587589', '#557059', '#6c584b', '#ad9c85', '#7b4a38', '#96928a']), SLABS = rgb(['#a8a298', '#918c83', '#b9b3a7', '#7f7b74', '#c4bfb4']);
  const HOUSE = 0, FLATS = 1, OFFICE = 2, GLASS = 3, SHED = 4, SHEET = 8, SLAB = 9, PLAIN = 10;       // what the shader draws on a face
  let P = new Float32Array(3e5), N = new Int8Array(4e5), C = new Uint8Array(4e5), I = new Uint16Array(4e5), k = 0, cr, cg, cb, nx, ny, nz, wl, wh, wk;
  const grow = (a, n) => { const b = new a.constructor(n); b.set(a); return b; };
  function put(x, y, z, u) {
    if (k * 4 + 4 > N.length) { const n = N.length * 2; P = grow(P, n * .75); N = grow(N, n); C = grow(C, n); I = grow(I, n); }
    P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z; const j = k * 4; N[j] = nx; N[j + 1] = ny; N[j + 2] = nz; C[j] = cr; C[j + 1] = cg; C[j + 2] = cb; C[j + 3] = 255; I[j] = Math.min(65535, u * 50); I[j + 1] = wl; I[j + 2] = wh; I[j + 3] = wk; k++;
  }
  const paint = (c, m = 1) => { cr = Math.min(255, c[0] * m * 255); cg = Math.min(255, c[1] * m * 255); cb = Math.min(255, c[2] * m * 255); };
  // upright face from a to b, seen from the side (nx, nz) points to
  function wall(ax, az, bx, bz, y0, y1, out) {
    const L = Math.hypot(bx - ax, bz - az) || 1; nx = Math.round(out * (bz - az) / L * 127); nz = Math.round(-out * (bx - ax) / L * 127); ny = 0; wl = Math.min(65535, L * 50);
    if (out > 0) { put(ax, y0, az, 0); put(bx, y1, bz, L); put(bx, y0, bz, L); put(ax, y0, az, 0); put(ax, y1, az, 0); put(bx, y1, bz, L); }
    else { put(ax, y0, az, 0); put(bx, y0, bz, L); put(bx, y1, bz, L); put(ax, y0, az, 0); put(bx, y1, bz, L); put(ax, y1, az, 0); }
  }
  // sloping or level face that looks up; each corner is [x, y, z, metres along the eave]
  function roof(A, B, D) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const L = Math.hypot(x, y, z) || 1, up = y < 0 ? -1 : 1;
    nx = Math.round(up * x / L * 127); ny = Math.round(up * y / L * 127); nz = Math.round(up * z / L * 127); for (const q of up > 0 ? [A, B, D] : [A, D, B]) put(q[0], q[1], q[2], q[3] || 0);
  }
  function crate(x, z, ax, az, w, d, y0, y1) {      // small box on a roof, turned to face along (ax, az)
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + ax * a * w / 2 - az * b * d / 2, z + az * a * w / 2 + ax * b * d / 2]);
    for (let i = 0; i < 4; i++) wall(...c[i], ...c[(i + 1) % 4], y0, y1, 1); const t = c.map(q => [q[0], y1, q[1]]); roof(t[0], t[1], t[2]); roof(t[0], t[2], t[3]);
  }
  function tank(x, z, r, y0, y1) { const c = Array.from({ length: 7 }, (_, i) => [x + Math.cos(i * Math.PI / 3) * r, z + Math.sin(i * Math.PI / 3) * r]); for (let i = 0; i < 6; i++) { wall(...c[i], ...c[i + 1], y0, y1, 1); roof([x, y1 + r * .25, z], [c[i][0], y1, c[i][1]], [c[i + 1][0], y1, c[i + 1][1]]); } }

  function mesh(rows, ox, oz) {
    // each row: height, roof colour (4 bits a channel), then an outline in half metres
    k = 0; const mixed = [0, 0, 0], plain = LITE ? 14 : 5;      // small screens: only taller blocks get a wall round the roof
    rows.forEach((r, bi) => {
      const n = (r.length - 2) / 2, v = [], h = r[0], c = r[1]; let x = 0, z = 0;
      for (let i = 0; i < n; i++) { x += r[2 + 2 * i]; z += r[3 + 2 * i]; v.push(new THREE.Vector2(x / 2, z / 2)); }
      const area = THREE.ShapeUtils.area(v), sg = area > 0 ? 1 : -1, A = Math.abs(area), id = Math.abs(Math.imul(r[2] + 31, 7349) ^ Math.imul(r[3] + 17, 91193) ^ Math.imul(ox + oz * 3, 13)), seed = id % 251, j = (id >> 8) % 97 / 97, j2 = (id >> 4) % 89 / 89;
      col.setRGB((c >> 8) / 15, (c >> 4 & 15) / 15, (c & 15) / 15, THREE.SRGBColorSpace); const shot = [col.r, col.g, col.b], grey = (col.r + col.g + col.b) / 3;
      const tinted = (p, m) => { for (let i = 0; i < 3; i++) mixed[i] = p[i] * (1 - m) + (shot[i] * .6 + grey * .4) * m; return mixed; };
      const style = h >= 45 ? (j < .5 ? GLASS : OFFICE) : h >= 18 ? (j < .2 ? GLASS : j < .6 ? OFFICE : FLATS) : h >= 9 ? (A > 1500 && j < .5 ? SHED : j < .55 ? FLATS : OFFICE) : A > 900 ? SHED : h > 6 && j < .3 ? FLATS : HOUSE;
      // four-sided low buildings get a pitched sheet roof, everything else a slab with a low wall round it
      let pitch = 0, e; if (n === 4 && h <= 11 && A > 16) {
        e = v.map((p, i) => p.distanceTo(v[(i + 1) % 4])); const s = e[0] + e[2] >= e[1] + e[3] ? 0 : 1, wide = (e[s + 1] + e[(s + 3) % 4]) / 2, bent = Math.min(e[0], e[2]) / Math.max(e[0], e[2]) < .6 || Math.min(e[1], e[3]) / Math.max(e[1], e[3]) < .6;
        if (!bent && wide < 46 && !(h > 6 && j2 < .3)) pitch = { s, wide, long: (e[s] + e[s + 2]) / 2, rise: Math.min(3.4, wide * (A > 900 ? .1 : .2 + j * .09)) };
      }
      const top = pitch ? Math.max(2.3, h - pitch.rise * .5) : h, rim = pitch || h < plain ? 0 : h > 30 ? 1.3 : .8;
      wh = top * 100; wk = style * 256 + seed; paint(PAINTS[style === GLASS ? 8 : style === SHED ? 3 + id % 6 : id % PAINTS.length], .84 + .16 * j2);
      for (let i = 0; i < n; i++) { const a = v[i], b = v[(i + 1) % n]; wall(a.x, a.y, b.x, b.y, 0, top + rim, sg); }
      if (pitch) {
        wk = SHEET * 256 + seed; wl = pitch.long * 50; paint(tinted(SHEETS[id % SHEETS.length], .4), .95);
        const mx = (v[0].x + v[1].x + v[2].x + v[3].x) / 4, mz = (v[0].y + v[1].y + v[2].y + v[3].y) / 4, out = v.map(p => { const L = Math.hypot(p.x - mx, p.y - mz) || 1, g = 1 + Math.min(.65, L * .09) / L; return [mx + (p.x - mx) * g, top - .12, mz + (p.y - mz) * g]; }), q = i => out[(pitch.s + i) % 4];
        const m0 = [(q(3)[0] + q(0)[0]) / 2, (q(3)[2] + q(0)[2]) / 2], m1 = [(q(1)[0] + q(2)[0]) / 2, (q(1)[2] + q(2)[2]) / 2], t = Math.min(.47, (j2 > .62 ? .03 : .5) * pitch.wide / pitch.long), y = top + pitch.rise, lo = pitch.long, at = (p, u) => [...p, u];
        const R0 = [m0[0] + (m1[0] - m0[0]) * t, y, m0[1] + (m1[1] - m0[1]) * t], R1 = [m1[0] + (m0[0] - m1[0]) * t, y, m1[1] + (m0[1] - m1[1]) * t];
        roof(at(q(0), 0), at(q(1), lo), at(R1, lo * (1 - t))); roof(at(q(0), 0), at(R1, lo * (1 - t)), at(R0, lo * t)); roof(at(q(2), lo), at(q(3), 0), at(R0, lo * t)); roof(at(q(2), lo), at(R0, lo * t), at(R1, lo * (1 - t)));
        roof(at(q(1), 0), at(q(2), pitch.wide), at(R1, pitch.wide / 2)); roof(at(q(3), 0), at(q(0), pitch.wide), at(R0, pitch.wide / 2));
      } else {
        const sheet = h < 6 || style === SHED, f = n === 4 ? [[0, 1, 2], [0, 2, 3]] : THREE.ShapeUtils.triangulateShape(v, []); let most = 0, spot;
        wk = (sheet ? SHEET : SLAB) * 256 + seed; paint(tinted(sheet ? SHEETS[id % SHEETS.length] : SLABS[id % SLABS.length], .4), .95);
        for (const [a, b, d] of f) { const A0 = v[a], B0 = v[b], D0 = v[d], s = Math.abs((B0.x - A0.x) * (D0.y - A0.y) - (B0.y - A0.y) * (D0.x - A0.x)) / 2; if (s > most) { most = s; spot = [A0, B0, D0]; } roof([A0.x, h, A0.y, A0.x + 1500], [B0.x, h, B0.y, B0.x + 1500], [D0.x, h, D0.y, D0.x + 1500]); }
        if (rim) { wk = PLAIN * 256 + seed; paint(SLABS[id % SLABS.length], .8); for (let i = 0; i < n; i++) { const a = v[i], b = v[(i + 1) % n]; wall(a.x, a.y, b.x, b.y, h, h + rim, -sg); } }
        if (!LITE && !sheet && most > 45) {       // stair head, and the plastic water tank most Lagos blocks keep on the roof
          const w = Math.min(h > 30 ? 8 : 3.4, Math.sqrt(most) * .42), cx = (spot[0].x + spot[1].x + spot[2].x) / 3, cz = (spot[0].y + spot[1].y + spot[2].y) / 3, L = v[0].distanceTo(v[1]) || 1, ax = (v[1].x - v[0].x) / L, az = (v[1].y - v[0].y) / L, hi = h + (h > 30 ? 4 : 2.5);
          wk = PLAIN * 256 + seed; paint(PAINTS[id % PAINTS.length], .78); crate(cx, cz, ax, az, w, w * .8, h, hi);
          if (h < 45) { paint(j < .6 ? [.018, .02, .022] : j < .8 ? [.03, .09, .22] : [.35, .34, .3]); tank(cx, cz, Math.min(1.15, w * .36), hi, hi + 1.7); }
        }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.slice(0, k * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(0, k * 4), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(C.slice(0, k * 4), 4, true)); g.setAttribute('wall', new THREE.BufferAttribute(I.slice(0, k * 4), 4));
    const o = new THREE.Group(), m = new THREE.Mesh(g, mat), s = new THREE.Mesh(g, shadow); m.renderOrder = 10; s.renderOrder = 9; o.add(m, s); o.position.set(ox, 0, oz); o.shadow = s; o.geo = g; scene.add(o); return o;
  }
  function init(big) {
    mat = new THREE.MeshLambertMaterial({ vertexColors: true }); if (LITE) mat.defines = { LITE: 1 };
    mat.onBeforeCompile = f => {           // doors, windows, balconies, shops and rust are decoration: drawn on the faces, some lit after dark
      f.uniforms.night = U.night; f.uniforms.sky = U.sky;
      f.vertexShader = f.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 wall;varying vec3 wp,wn;varying vec4 wi;').replace('#include <fog_vertex>', '#include <fog_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;wn=normal;wi=wall;');
      f.fragmentShader = f.fragmentShader.replace('#include <common>', '#include <common>\n' + FACADE_TOOLS).replace('#include <color_fragment>', '#include <color_fragment>\n' + FACADE).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;');
    };
    // shadows: the same walls pressed flat along the sun's direction, each pixel darkened once
    shadow = new THREE.ShaderMaterial({ uniforms: { tx: U.throwx, tz: U.throwz, shade: U.shade }, vertexShader: 'uniform float tx,tz;void main(){vec4 p=modelMatrix*vec4(position,1.);p.x+=tx*p.y;p.z+=tz*p.y;p.y=0.;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: 'uniform float shade;void main(){gl_FragColor=vec4(.03,.03,.05,shade);}', blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
    queue = big.slice().sort((a, b) => Math.hypot(a[0] * T - cam.x, a[1] * T - cam.z) - Math.hypot(b[0] * T - cam.x, b[1] * T - cam.z));
  }
  function raise(o) { o.scale.y = calm ? 1 : .01; o.born = performance.now(); }
  const blocks = new Map();      // files of 4 by 4 tiles; the last few stay in memory
  function block(a, b) {
    const k = a + '_' + b; let p = blocks.get(k); if (p) blocks.delete(k);
    else { p = get(`city_${k}.json`).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(l => new Map(l.map(([x, z, rows]) => [x + ',' + z, rows]))); p.catch(() => blocks.delete(k)); }
    blocks.set(k, p); while (blocks.size > 5) blocks.delete(blocks.keys().next().value); return p;
  }
  async function fetchTile(t) {
    busy++; t.state = 'loading';
try { t.rows = (await block(t.x >> 2, t.z >> 2)).get(t.x + ',' + t.z); t.state = t.rows ? 'ready' : 'empty'; }
    catch { t.state = 'failed'; t.retry = performance.now() + 15000; } busy--;
  }
  function drop(t) { if (t.obj) { scene.remove(t.obj); t.obj.geo.dispose(); if (t.trees) Trees.clear(t.trees); t.obj = t.trees = t.plant = null; } t.state = 'none'; t.rows = null; }
  // one piece of work a frame keeps the map smooth
  function step(now) {
    const c = camera.position, near = (LITE ? .55 : 1) * (mode === 'cab' ? 1900 : cam.d < 7500 ? Math.min(3400, 1700 + cam.d * .35) : 0), fx = mode === 'cab' ? c.x : cam.x, fz = mode === 'cab' ? c.z : cam.z;
    for (const t0 = performance.now(); queue.length && performance.now() - t0 < 7;) { const [x, z, rows] = queue.shift(), t = { x, z, state: 'none', bigRows: rows }; tiles.set(x + ',' + z, t); t.big = mesh(rows, x * T, z * T); raise(t.big); }
    let best = null, bd = 1e9, bare = null, pd = 1e9;
    for (const [x, z] of TILES) {
      const k = x + ',' + z; let t = tiles.get(k); const d = Math.hypot(Math.max(0, Math.abs((x + .5) * T - fx) - T / 2), Math.max(0, Math.abs((z + .5) * T - fz) - T / 2));
      if (!t) { if (queue.length) continue; tiles.set(k, t = { x, z, state: 'none' }); }
      const want = near && d < near;
      if (want && d < bd && (t.state === 'none' || t.state === 'ready' || (t.state === 'failed' && now > t.retry))) { best = t; bd = d; }
      if (!want && t.state === 'shown' && d > near + 1200) drop(t); if (!want && t.state === 'ready') drop(t);
      for (const o of [t.big, t.obj]) if (o) { if (o.scale.y < 1) o.scale.y = Math.min(1, .01 + (now - o.born) / 500); o.shadow.visible = U.shade.value > .02 && cam.d < (LITE ? 2500 : 9000) && d < (LITE ? 700 : 5000); }
      if (t.trees) Trees.show(t.trees, LITE ? (d < 60 && cam.d < 900 ? 1 : 2) : d < 260 && (mode === 'cab' || cam.d < 1100) ? 0 : d < 700 && cam.d < 2500 ? 1 : 2, U.shade.value > .02 && d < (LITE ? 200 : 1600)); else if (t.plant && d < pd) { bare = t; pd = d; }
    }
    if (bare && Trees.ready && best?.state !== 'ready') {       // buildings first, then their trees
      const p = bare.plant, done = Trees.work(p.job ||= Trees.plant(bare.x, bare.z, p.rows, p.known)); if (done) { bare.trees = done; bare.plant = null; bare.obj.add(done); }
    }
    if (!best) return;
    if (best.state !== 'ready') { if (busy < 4) fetchTile(best); return; }
    const rows = best.rows.slice(0, -1); best.plant = { rows: rows.concat(best.bigRows || []), known: best.rows[best.rows.length - 1].slice(1) }; best.rows = null; best.state = 'shown'; best.obj = mesh(rows, best.x * T, best.z * T); raise(best.obj);
  }
  return { init, step, get mat() { return mat; }, get shadow() { return shadow; }, stat: () => ({ waiting: queue.length, near: [...tiles.values()].filter(t => t.state === 'shown').length, trees: [...tiles.values()].reduce((n, t) => n + (t.trees?.count || 0), 0), tris: gl.info.render.triangles }) };
})();
let TILES = [];

function light() {
  const h = (T % 86400) / 3600, up = 6.9, dn = 18.7;       // Lagos sunrise and sunset, roughly the same all year
  const f = h < 12 ? h - up : dn - h;                      // hours into daylight
  const [a, b, u] = f < -.8 ? ['night', 'night', 0] : f < 0 ? ['night', 'dusk', 1 + f / .8] : f < 1.2 ? ['dusk', 'day', f / 1.2] : ['day', 'day', 0];
  const c = PAL[a].map((v, i) => new THREE.Color(v).lerp(new THREE.Color(PAL[b][i]), u));
  U.land.value.copy(c[0]); U.water.value.copy(c[1]); U.road.value.copy(c[2]); U.minor.value.copy(c[3]); U.track.value.copy(c[3]).multiplyScalar(.58); City.mat.color.copy(c[4]); Landmarks.tint(c[4]); bridges.tint(c[4]); Trees.tint(c[4]); U.sky.value.copy(c[5]);
  scene.background = U.sky.value; scene.fog.color.copy(c[5]); sun.color.copy(c[6]); hemi.color.copy(c[7]); hemi.groundColor.copy(c[0]);
  const day = Math.max(0, Math.min(1, (f + .8) / 2)); sun.intensity = .5 + 1.7 * day; hemi.intensity = 1.1 + .9 * day;
  vehMat.emissive.set('#fff').multiplyScalar(.0); vehMat.color.setScalar(1.25 + (1 - day) * 2.2);
  U.night.value = 1 - day; U.day.value = .28 + .72 * day; U.photo.value.copy(new THREE.Color(PAL[a][0])).lerp(new THREE.Color(PAL[b][0]), u); { const n = DAYLAND, p = U.photo.value; p.setRGB(p.r / n.r, p.g / n.g, p.b / n.b); }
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
      const road = s.mode === 'danfo' || shape === 'car', y = road ? level(o.x, o.z) : Sim.height(s, d), dc = Math.hypot(o.x - cx, cy - y, o.z - cz), sc = Math.max(1, MINPX[shape] * (mine ? 2 : 1) * dc * k / L);
      list.push(s, dep, o.x, o.z, y);
      if (mine) { sel.d = d; sel.x = o.x; sel.y = y; sel.z = o.z; sel.dx = o.dx; sel.dz = o.dz; if (mode === 'cab') return; }
      if (shape === 'plane') put('plane', o.x, o.z, o.dx, o.dz, sc, WHITE, y, s.arr ? (Sim.height(s, d) > 0 ? .04 : 0) : Math.min(.2, (Sim.height(s, d + 150) - Sim.height(s, d - 50)) / 200));
      else if (shape === 'car') {
        const cars = s.kind ? 8 : 4, step = L * sc;
        for (let c = 0; c < cars; c++) { Sim.at(s, d + (cars / 2 - .5 - c) * step, o2); const u = level(o2.x, o2.z); put('car', o2.x, o2.z, o2.dx, o2.dz, sc, RAIL[s.kind], u, u && (level(o2.x + o2.dx * 10, o2.z + o2.dz * 10) - level(o2.x - o2.dx * 10, o2.z - o2.dz * 10)) / 20); }
      } else {
        const off = shape === 'boat' ? 6 : 3.6 * Math.min(sc, 4);    // keep right
        put(shape, o.x - o.dz * off, o.z + o.dx * off, o.dx, o.dz, sc, shape === 'boat' ? FERRY : PAINT[s.kind], shape === 'boat' ? 0 : y, y && road ? (level(o.x + o.dx * 5, o.z + o.dz * 5) - level(o.x - o.dx * 5, o.z - o.dz * 5)) / 10 : 0);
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
    const y = h + (s.mode === 'danfo' || s.mode === 'train' ? level(px, pz) : 0);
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
  const strip = (by, w, color, dash, px = 0, order = 7) => { const m = ribbon([{ ...Roads.drape(shift(s, by), level), w }], { value: new THREE.Color(color) }, px, order); m.material.uniforms.dash.value = dash; scene.add(m); return m; };
  routeMesh = strip(0, 1.6, '#fff', 0, 3);
  if (s.mode === 'danfo') { const m = strip(0, 8, '#fff', 0, 0, 1.4); m.material.uniforms.color = U.track; cabMeshes = [m]; }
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
    smallRoads.visible = cam.d < 30000 || mode === 'cab'; bridges.raise(cam.d < 14000 || mode === 'cab'); if (verges) verges.visible = cam.d < 3200 || mode === 'cab'; stopPts.visible = cam.d < 2400 && mode !== 'cab'; railPts.visible = cam.d < 45000 && mode !== 'cab';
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
