// Cálculos de posição: Terra, Lua, Sol, planetas, estrelas e satélite. Tempo sempre em ms (UTC).
const Astro = (() => {
  const RAD = Math.PI / 180, R = 6378.137, MU = 398600.4418, J2 = 1.08262668e-3;
  const { sin, cos, sqrt, atan2, asin } = Math;
  const s = x => sin(x * RAD), c = x => cos(x * RAD), mod = x => ((x % 360) + 360) % 360;
  const dias = t => (t - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const sideral = (t, lon) => 280.46061837 + 360.98564736629 * dias(t) + lon;

  // Vetor equatorial (qualquer unidade) -> altura e azimute; km=true desconta a posição do observador.
  function olhar(v, t, o, km) {
    const th = sideral(t, o.lon), x = [...v];
    if (km) {
      const C = R / sqrt(1 - .00669438 * s(o.lat) ** 2);
      x[0] -= C * c(o.lat) * c(th); x[1] -= C * c(o.lat) * s(th); x[2] -= C * .99330562 * s(o.lat);
    }
    const r = Math.hypot(...x);
    const up = (x[0] * c(o.lat) * c(th) + x[1] * c(o.lat) * s(th) + x[2] * s(o.lat)) / r;
    const E = -x[0] * s(th) + x[1] * c(th);
    const N = -x[0] * s(o.lat) * c(th) - x[1] * s(o.lat) * s(th) + x[2] * c(o.lat);
    return { alt: asin(up) / RAD, az: mod(atan2(E, N) / RAD), dist: r };
  }
  const ecl = (lam, bet, eps) => [c(bet) * c(lam), c(eps) * c(bet) * s(lam) - s(eps) * s(bet), s(eps) * c(bet) * s(lam) + c(eps) * s(bet)];

  function sol(t) {
    const D = dias(t), g = 357.529 + .98560028 * D;
    return ecl(280.459 + .98564736 * D + 1.915 * s(g) + .02 * s(2 * g), 0, 23.436);
  }
  function lua(t) {
    const T = dias(t) / 36525;
    const l = 218.32 + 481267.881 * T + 6.29 * s(135 + 477198.87 * T) - 1.27 * s(259.3 - 413335.36 * T) + .66 * s(235.7 + 890534.22 * T) + .21 * s(269.9 + 954397.74 * T) - .19 * s(357.5 + 35999.05 * T) - .11 * s(186.5 + 966404.03 * T);
    const b = 5.13 * s(93.3 + 483202.02 * T) + .28 * s(228.2 + 960400.89 * T) - .28 * s(318.3 + 6003.15 * T) - .17 * s(217.6 - 407332.21 * T);
    const p = .9508 + .0518 * c(135 + 477198.87 * T) + .0095 * c(259.3 - 413335.36 * T) + .0078 * c(235.7 + 890534.22 * T) + .0028 * c(269.9 + 954397.74 * T);
    return ecl(l, b, 23.436).map(q => q * R / s(p));
  }

  // Elementos aproximados do JPL (J2000): a, e, I, L, periélio, nodo e as taxas por século.
  const PL = {
    mercurio: [.38709927, .20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 3.7e-7, 1.906e-5, -.00594749, 149472.67411175, .16047689, -.12534081],
    venus: [.72333566, .00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 3.9e-6, -4.107e-5, -.0007889, 58517.81538729, .00268329, -.27769418],
    terra: [1.00000261, .01671123, -1.531e-5, 100.46457166, 102.93768193, 0, 5.62e-6, -4.392e-5, -.01294668, 35999.37244981, .32327364, 0],
    marte: [1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 1.847e-5, 7.882e-5, -.00813131, 19140.30268499, .44441088, -.29257343],
    jupiter: [5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -1.1607e-4, -1.3253e-4, -.00183714, 3034.74612775, .21252668, .20469106],
    saturno: [9.53667594, .05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -.0012506, -5.0991e-4, .00193609, 1222.49362201, -.41897216, -.28867794]
  };
  function helio(nome, t) {
    const T = dias(t) / 36525, p = PL[nome], [a, e, I, L, w, O] = [0, 1, 2, 3, 4, 5].map(k => p[k] + p[k + 6] * T);
    const M = mod(L - w) * RAD; let E = M;
    for (let k = 0; k < 8; k++) E = M + e * sin(E);
    const x = a * (cos(E) - e), y = a * sqrt(1 - e * e) * sin(E), W = w - O;
    return [
      (c(W) * c(O) - s(W) * s(O) * c(I)) * x + (-s(W) * c(O) - c(W) * s(O) * c(I)) * y,
      (c(W) * s(O) + s(W) * c(O) * c(I)) * x + (-s(W) * s(O) + c(W) * c(O) * c(I)) * y,
      s(W) * s(I) * x + c(W) * s(I) * y];
  }
  // Precessão simples de J2000 para a data.
  function fixo(raGraus, dec, t) {
    const a = dias(t) / 365.25 / 3600;
    const ra = raGraus + 15 * a * (3.075 + 1.336 * s(raGraus) * Math.tan(dec * RAD)), de = dec + a * 20.04 * c(raGraus);
    return [c(de) * c(ra), c(de) * s(ra), s(de)];
  }
  function planeta(nome, t) {
    const p = helio(nome, t), q = helio('terra', t), g = p.map((v, k) => v - q[k]), e = 23.43928;
    const v = [g[0], c(e) * g[1] - s(e) * g[2], s(e) * g[1] + c(e) * g[2]];
    return fixo(mod(atan2(v[1], v[0]) / RAD), atan2(v[2], Math.hypot(v[0], v[1])) / RAD, t);
  }

  // Órbita kepleriana com a deriva do achatamento da Terra (J2), a partir de um TLE.
  function orbita(l1, l2) {
    const f = (l, a, b) => parseFloat(l.slice(a, b));
    const ep = Date.UTC(2000 + f(l1, 18, 20), 0, 1) + (f(l1, 20, 32) - 1) * 864e5, nd = f(l1, 33, 43);
    const i = f(l2, 8, 16) * RAD, O0 = f(l2, 17, 25) * RAD, e = parseFloat('0.' + l2.slice(26, 33).trim()), w0 = f(l2, 34, 42) * RAD, M0 = f(l2, 43, 51) * RAD, n0 = f(l2, 52, 63);
    const n = n0 * 2 * Math.PI / 86400, a = Math.cbrt(MU / n / n), k = 1.5 * J2 * (R / (a * (1 - e * e))) ** 2 * n;
    const Od = -k * cos(i), wd = k * (2 - 2.5 * sin(i) ** 2);
    const f0 = t => {
      const q = (t - ep) / 1000, D = q / 86400, M = M0 + 2 * Math.PI * (n0 * D + nd * D * D); let E = M;
      for (let j = 0; j < 5; j++) E = M + e * sin(E);
      const u = w0 + wd * q + 2 * atan2(sqrt(1 + e) * sin(E / 2), sqrt(1 - e) * cos(E / 2)), r = a * (1 - e * cos(E)), O = O0 + Od * q;
      return [r * (cos(O) * cos(u) - sin(O) * sin(u) * cos(i)), r * (sin(O) * cos(u) + cos(O) * sin(u) * cos(i)), r * sin(u) * sin(i)];
    };
    f0.epoca = ep; return f0;
  }
  function iluminado(v, t) {
    const S = sol(t), q = v[0] * S[0] + v[1] * S[1] + v[2] * S[2];
    return q > 0 || sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - q * q) > R;
  }
  // Passagens visíveis: satélite iluminado, mais de 10° de altura e Sol abaixo de -4°.
  function passagens(sat, o, de, horas) {
    const out = []; let cur = [];
    for (let t = de; t < de + horas * 36e5; t += 5000) {
      const v = sat(t), p = olhar(v, t, o, true);
      if (p.alt > 0) cur.push({ t, ...p, luz: iluminado(v, t) });
      else if (cur.length) {
        const vis = cur.filter(q => q.luz && q.alt > 10 && olhar(sol(q.t), q.t, o).alt < -4);
        if (vis.length > 6) out.push({ arco: cur, ini: vis[0], fim: vis.at(-1), max: vis.reduce((x, y) => y.alt > x.alt ? y : x) });
        cur = [];
      }
    }
    return out;
  }
  return { olhar, sol, lua, planeta, fixo, orbita, iluminado, passagens, mod, RAD };
})();
if (typeof module !== 'undefined') module.exports = Astro;
