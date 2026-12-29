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
const total = (wd, f) => planes.filter(f).reduce((n, s) => n + Sim.deps(s, wd).length, 0), slots = {};
for (const s of planes) {
  const low = s.arr ? s.len : 0, high = s.arr ? 0 : s.len, name = s.name;
  if (Sim.height(s, low) !== 0 || Sim.height(s, Math.abs(low - 1500)) !== 0) fail(name + ' is not on the runway');
  if (Sim.height(s, high) < 2500) fail(name + ' stays too low');
  let v = 0; for (let e = 1; e < s.dur; e++) v = Math.max(v, Sim.along(s, e) - Sim.along(s, e - 1)); if (v > 150) fail(name + ' flies too fast: ' + v);
  for (const t of Sim.deps(s, 0)) {
    const wait = t + (s.arr ? s.dur - 45 : 0) - Sim.shown(s, 86400 * 4 + t, s.arr ? 1 : 0) + 86400 * 4;
    if (!(wait >= 0 && wait <= 1200)) fail(`${name} uses the runway ${wait} s after its listed time`);
    (slots[stops[s.prof[s.arr ? 1 : 0].stop].name] ||= []).push(t + (s.arr ? s.dur - 45 : 0));
  }
}
for (const k in slots) slots[k].sort((a, b) => a - b).forEach((t, i, l) => { if (i && t - l[i - 1] < 119) fail('two planes on the runway at ' + k); });
const home = s => stops[s.prof[s.arr ? 1 : 0].stop].name.includes('domestic');
if (total(0, s => home(s) && !s.arr) !== 45 || total(0, s => home(s) && s.arr) !== 45 || total(5, home)) fail('expected 45 domestic flights each way on weekdays and none on Saturday');
if (planes.some(s => !!s.est !== (home(s) && !!s.arr))) fail('only domestic arrivals should be marked as estimated');
console.log('Monday planes:', total(0, s => !s.arr), 'out,', total(0, s => s.arr), 'in');
console.log(`${svcs.length} services checked in ${path.relative(process.cwd(), dir)}, ${bad} problems`); process.exit(bad ? 1 : 0);
