// node tests/sim.test.js   checks that every trip moves forward and trains match the timetable
const fs = require('fs'), path = require('path'), web = path.join(__dirname, '../web');
const Sim = eval(fs.readFileSync(path.join(web, 'sim.js'), 'utf8') + ';Sim');
const dir = fs.existsSync(path.join(web, 'local/ready.json')) && !process.argv.includes('--public') ? path.join(web, 'local') : web;
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f)));
const [flightStops, flights] = JSON.parse(fs.readFileSync(path.join(web, 'flights.json')));
const rows = read('services.json'), names = read('stops.json');
for (const f of flights) for (let i = 0; i < f.s.length; i += 4) f.s[i] += names.length;
const { svcs, stops } = Sim.init([...rows, ...flights], [...names, ...flightStops]);
let bad = 0; const fail = m => { bad++; console.log('FAIL', m); };
for (const s of svcs) {
  let last = -1; for (let i = 0; i <= 60; i++) { const a = Sim.along(s, s.dur * i / 60); if (!(a >= last - .5) || a > s.len + 1) { fail(s.name + ' moves backwards or off its route'); break; } last = a; }
  for (const p of s.prof) if (!stops[p.stop]) fail(s.name + ' has a missing stop');
}
const T = 20816 * 86400 + 30000; let a = 0, b = 0; for (const s of svcs) { a += Sim.count(s, T); Sim.active(s, T, () => b++); } if (a !== b) fail(`vehicle count ${a} but ${b} drawn`);
const blue = svcs.filter(s => s.name === 'Blue Line'), red = svcs.filter(s => s.name === 'Red Line');
if (blue.length !== 2 || red.length !== 2) fail('expected two directions on each rail line');
for (const s of blue) if (Sim.deps(s, 0).length !== 36 || Sim.deps(s, 6).length) fail('Blue Line should have 36 weekday trips each way and none on Sunday');
const planes = svcs.filter(s => s.mode === 'flight');
for (const s of planes) { if (Sim.height(s, 1500) !== 0) fail(s.name + ' leaves the ground too early'); if (Sim.height(s, s.len) < 3000) fail(s.name + ' does not climb'); let v = 0; for (let e = 1; e < s.dur; e++) v = Math.max(v, Sim.along(s, e) - Sim.along(s, e - 1)); if (v > 150) fail(s.name + ' flies too fast: ' + v); }
if (planes.reduce((n, s) => n + Sim.deps(s, 0).length, 0) !== 45 || planes.some(s => Sim.deps(s, 5).length)) fail('expected 45 weekday departures and none on Saturday');
console.log(`${svcs.length} services checked in ${path.relative(process.cwd(), dir)}, ${bad} problems`); process.exit(bad ? 1 : 0);
