// Turns the timetable files into moving vehicles.
// Time T is seconds since 1970 in Lagos local time (UTC+1, no daylight saving).
const Sim = (() => {
  const DAY = 86400;
  let svcs = [], stops = [];

  function init(services, stopRows) {
    stops = stopRows.map(([name, x, z, kind], i) => ({ i, name, x, z, kind, at: [] }));
    svcs = services.map((r, i) => {
      const n = r.p.length / 2, X = new Float32Array(n), Z = new Float32Array(n), C = new Float32Array(n);
      let x = 0, z = 0;
      for (let k = 0; k < n; k++) {
        x += r.p[2 * k]; z += r.p[2 * k + 1]; X[k] = x; Z[k] = z;
        if (k) C[k] = C[k - 1] + Math.hypot(x - X[k - 1], z - Z[k - 1]);
      }
      const prof = [], scale = C[n - 1] / r.s[r.s.length - 3];   // simplified line is slightly shorter
      for (let k = 0; k < r.s.length; k += 4) prof.push({ stop: r.s[k], d: r.s[k + 1] * scale, a: r.s[k + 2], b: r.s[k + 3] });
      prof.forEach((q, k) => stops[q.stop].at.push([i, k]));
      return { i, mode: r.m, kind: r.v, name: r.n, head: r.h, fare: r.f, X, Z, C, n, prof, dur: prof[prof.length - 1].a, len: C[n - 1], runs: r.r, deps: {}, knots: r.k, arr: r.a, est: r.e, listed: r.y };
    });
    return { svcs, stops };
  }

  // departures on one weekday (0 = Monday), seconds after midnight
  function deps(s, wd) {
    if (s.deps[wd]) return s.deps[wd];
    const o = [];
    for (const [mask, type, v] of s.runs) {
      if (mask[wd] !== '1') continue;
      if (type === 'd') o.push(...v);
      else for (let k = 0; k < v.length; k += 3) {
        const phase = s.mode === 'danfo' ? (s.i * 7919) % v[k + 2] : 0;   // spread routes so they don't all leave together
        for (let t = v[k] + phase; t < v[k + 1]; t += v[k + 2]) o.push(t);
      }
    }
    return s.deps[wd] = Float64Array.from(o).sort();
  }
  const wday = d => (d + 3) % 7;                       // day 0 was a Thursday
  function upper(a, t) { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; a[m] <= t ? l = m + 1 : h = m; } return l; }

  // calls f(departure time) for each vehicle of s on the road at T
  function active(s, T, f) {
    const d0 = Math.floor(T / DAY);
    for (let d = d0; d >= d0 - 1; d--) {
      const t = T - d * DAY, a = deps(s, wday(d));
      for (let k = upper(a, t) - 1; k >= 0 && a[k] > t - s.dur; k--) f(d * DAY + a[k]);
    }
  }
  function count(s, T) {
    const d0 = Math.floor(T / DAY); let n = 0;
    for (let d = d0; d >= d0 - 1; d--) { const t = T - d * DAY, a = deps(s, wday(d)); n += upper(a, t) - upper(a, t - s.dur); }
    return n;
  }
  // next departure from the first stop after T, within a week
  function next(s, T) {
    for (let d = Math.floor(T / DAY), e = d + 8; d < e; d++) {
      const a = deps(s, wday(d)), k = upper(a, T - d * DAY);
      if (k < a.length) return d * DAY + a[k];
    }
    return null;
  }

  // planes: rows of distance, seconds, height. Looks up column `to` at value v of column `from`
  function knot(k, from, to, v) {
    if (v <= k[from]) return k[to];
    for (let i = 3; i < k.length; i += 3) if (v < k[i + from]) return k[i - 3 + to] + (k[i + to] - k[i - 3 + to]) * (v - k[i - 3 + from]) / (k[i + from] - k[i - 3 + from] || 1);
    return k[k.length - 3 + to];
  }
  // time to show at stop k. Planes queue for the runway, so the airport shows the listed time instead
  function shown(s, dep, k) {
    const y = s.listed; if (y && k === (s.arr ? 1 : 0)) { const d = Math.floor(dep / DAY) * DAY; for (let i = 0; i < y.length; i += 2) if (y[i] === dep - d) return d + y[i + 1]; }
    return dep + s.prof[k].a;
  }
  const height = (s, d) => s.knots ? knot(s.knots, 0, 2, d) : 0;
  // metres along the line after el seconds
  function along(s, el) {
    if (s.knots) return knot(s.knots, 1, 0, el);
    const p = s.prof;
    if (el <= p[0].b) return 0;
    for (let k = 1; k < p.length; k++) {
      if (el < p[k].a) {
        const a = p[k - 1], u = (el - a.b) / (p[k].a - a.b || 1);
        if (u <= 0) return a.d;
        const e = .82 * u + .18 * u * u * (3 - 2 * u);   // gentle start and stop
        return a.d + (p[k].d - a.d) * e;
      }
      if (el <= p[k].b) return p[k].d;
    }
    return s.len;
  }
  // point and heading at d metres; runs straight on past either end
  function at(s, d, o) {
    let l = 0, h = s.n - 1;
    while (h - l > 1) { const m = (l + h) >> 1; s.C[m] <= d ? l = m : h = m; }
    const L = s.C[h] - s.C[l] || 1, dx = (s.X[h] - s.X[l]) / L, dz = (s.Z[h] - s.Z[l]) / L, e = d - s.C[l];
    o.x = s.X[l] + dx * e; o.z = s.Z[l] + dz * e; o.dx = dx; o.dz = dz;
    return o;
  }
  return { init, deps, active, count, next, along, height, shown, at, wday, DAY };
})();
