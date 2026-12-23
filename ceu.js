const $ = id => document.getElementById(id), { RAD, mod } = Astro;
const D2 = (a, b) => ((a - b + 540) % 360) - 180;
const hora = (t, seg) => new Date(t).toLocaleTimeString('pt-BR', { timeZone: 'America/Fortaleza', hour: '2-digit', minute: '2-digit', ...(seg && { second: '2-digit' }) });
const dia = t => new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit' });
const RUMOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
const rumo = az => RUMOS[Math.round(mod(az) / 45) % 8];

let local = LOCAIS.canion, sat = null, passes = [], alvo = 'starlink', ensaio = null, lidoEm = 0;
let sensor = null, desvio = null, manual = false, arrasto = { az: 250, alt: 35 }, olho = null;
let longe = 0, saiu = false, rastro = [], video = null; // rastro: para onde o celular apontou no último segundo
let dedo = false, voo = null, troca = null; // dedo: o mapa segue o toque; voo: viagem até um alvo; troca: passagem suave entre os modos
const livre = () => dedo || !sensor;
const agora = () => ensaio ? ensaio.t0 + (performance.now() - ensaio.p0) * ensaio.vel : Date.now();

const CORPOS = {
  lua: { nome: 'Lua', pos: t => Astro.olhar(Astro.lua(t), t, local, true), dica: 'Quase cheia' },
  saturno: { nome: 'Saturno', pos: t => Astro.olhar(Astro.planeta('saturno', t), t, local), dica: 'Anéis só no telescópio' },
  jupiter: { nome: 'Júpiter', pos: t => Astro.olhar(Astro.planeta('jupiter', t), t, local), dica: 'Luas visíveis no telescópio' },
  marte: { nome: 'Marte', pos: t => Astro.olhar(Astro.planeta('marte', t), t, local), dica: 'Ponto alaranjado' },
  venus: { nome: 'Vênus', pos: t => Astro.olhar(Astro.planeta('venus', t), t, local), dica: 'Muito brilhante, antes de amanhecer' },
  sirius: { nome: 'Sirius', pos: t => Astro.olhar(Astro.fixo(6.752 * 15, -16.716, t), t, local), dica: 'A estrela mais brilhante da noite' },
  orion: { nome: 'Nebulosa de Órion', pos: t => Astro.olhar(Astro.fixo(5.588 * 15, -5.391, t), t, local), dica: 'Melhor no telescópio' },
  pleiades: { nome: 'Plêiades', pos: t => Astro.olhar(Astro.fixo(3.79 * 15, 24.117, t), t, local), dica: 'Grupinho de estrelas' }
};

function recalcular() {
  if (!sat) return;
  passes = Astro.passagens(sat, local, Math.max(Date.now() - 20 * 6e4, sat.epoca), 48);
  textos();
}
const passeAtual = t => passes.find(p => p.fim.t > t - 10 * 6e4);

function posAlvo(t) {
  if (alvo !== 'starlink') return CORPOS[alvo].pos(t);
  const p = passeAtual(t); if (!p) return null;
  if (t < p.ini.t) return p.ini;
  if (t > p.fim.t) return p.fim;
  return Astro.olhar(sat(t), t, local, true);
}

/* ---------- Sensores ---------- */
function base(e) {
  const [a, b, g] = [e.alpha, e.beta, e.gamma].map(x => (x || 0) * RAD), { sin: s, cos: c } = Math;
  const cA = c(a), sA = s(a), cB = c(b), sB = s(b), cG = c(g), sG = s(g);
  let X = [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG];
  let Y = [-cB * sA, cA * cB, sB];
  const Z = [cG * sA * sB + cA * sG, sA * sG - cA * cG * sB, cB * cG];
  return { X, Y, Z };
}
function giro(v, off) { const s = Math.sin(off * RAD), c = Math.cos(off * RAD); return [v[0] * c + v[1] * s, v[1] * c - v[0] * s, v[2]]; }
function aoMover(e) {
  if (e.alpha == null) return;
  const b = base(e);
  // A bússola só é confiável com o celular deitado; de pé, vale o giroscópio.
  const h = e.webkitCompassHeading;
  if (h != null && h >= 0 && (e.webkitCompassAccuracy ?? 0) >= 0 && b.Z[2] > .72) {
    const alvoOff = h + DECLINACAO - Math.atan2(b.Y[0], b.Y[1]) / RAD;
    // O iPhone pode zerar o giroscópio quando o app sai da tela: se o alinhamento ficou muito longe da bússola, ele não vale mais.
    if (manual && Math.abs(D2(mod(alvoOff), desvio)) > 35) { if (++longe > 45) { manual = false; desvio = null; } } else longe = 0;
    if (!manual) desvio = desvio == null ? mod(alvoOff) : mod(desvio + D2(mod(alvoOff), desvio) * .08);
  }
  const mix = (p, q) => q.map((v, k) => p[k] + (v - p[k]) * .35);
  const primeiro = !sensor;
  sensor = sensor ? { X: mix(sensor.X, b.X), Y: mix(sensor.Y, b.Y), Z: mix(sensor.Z, b.Z) } : b;
  if (primeiro) montarModo();
  const n = performance.now(); rastro.push([n, b.Z.map(v => -v)]); while (n - rastro[0][0] > 900) rastro.shift();
}
// Vetores da câmera no mundo (leste, norte, cima): direita, cima da tela e frente.
function cameraDoModo() {
  if (livre()) {
    if (voo) {
      const k = Math.min(1, (performance.now() - voo.p0) / 700), e = k * k * (3 - 2 * k);
      arrasto = { az: mod(voo.de.az + D2(voo.ate.az, voo.de.az) * e), alt: voo.de.alt + (voo.ate.alt - voo.de.alt) * e }; if (k === 1) voo = null;
    }
    const { az, alt } = arrasto, s = x => Math.sin(x * RAD), c = x => Math.cos(x * RAD);
    return { d: [c(az), -s(az), 0], u: [-s(alt) * s(az), -s(alt) * c(az), c(alt)], f: [c(alt) * s(az), c(alt) * c(az), s(alt)] };
  }
  const o = desvio || 0, X = giro(sensor.X, o), Y = giro(sensor.Y, o), Z = giro(sensor.Z, o);
  const ang = (screen.orientation?.angle ?? window.orientation ?? 0) * RAD, ca = Math.cos(ang), sa = Math.sin(ang);
  return ortogonal(Z.map(v => -v), Y.map((v, k) => v * ca - X[k] * sa));
}
// Refaz os três eixos perpendiculares entre si, para a média dos sensores não entortar o mapa.
function ortogonal(f, u) {
  const n = v => { const h = Math.hypot(...v) || 1; return v.map(q => q / h); };
  f = n(f); const p = dot(u, f); u = n(u.map((q, k) => q - f[k] * p));
  return { f, u, d: [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]] };
}
function camera() {
  const c = cameraDoModo(); if (!troca) return c;
  const k = (performance.now() - troca.p0) / 450; if (k >= 1 || dot(c.f, troca.de.f) < -.8) { troca = null; return c; }
  const e = k * k * (3 - 2 * k), m = (a, b) => a.map((v, i) => v + (b[i] - v) * e); return ortogonal(m(troca.de.f, c.f), m(troca.de.u, c.u));
}
function usarDedo(v) {
  if (olho && v !== dedo) {
    if (v) arrasto = { az: mod(Math.atan2(olho.f[0], olho.f[1]) / RAD), alt: Math.max(-60, Math.min(89, Math.asin(Math.max(-1, Math.min(1, olho.f[2]))) / RAD)) };
    troca = { de: olho, p0: performance.now() };
  }
  dedo = v; voo = null; montarModo();
}
function montarModo() { grupo('modo', [['sensor', 'Sensor'], ['dedo', 'Dedo']], livre() ? 'dedo' : 'sensor', k => usarDedo(k === 'dedo')); }
function voarAte(t) { const a = livre() && posAlvo(t); if (a) voo = { de: { ...arrasto }, ate: { az: a.az, alt: Math.min(89, a.alt) }, p0: performance.now() }; }
const dir = (az, alt) => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* ---------- Desenho ---------- */
const tela = $('ceu'), cx = tela.getContext('2d'), fundo = document.createElement('canvas'), fx = fundo.getContext('2d');
const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches, FQ = .25; // o fundo é desenhado em 1/4 do tamanho e ampliado
const FONTE = '-apple-system,system-ui,"Segoe UI",sans-serif';
let W, H, F, F0, zoom = 1;
function medir() {
  const r = Math.min(devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight;
  tela.width = W * r; tela.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0);
  fundo.width = Math.ceil(W * FQ); fundo.height = Math.ceil(H * FQ); fx.setTransform(FQ, 0, 0, FQ, 0, 0);
  F0 = Math.max(W, H) / 2 / Math.tan(33 * RAD); F = F0 * zoom;
}
addEventListener('resize', medir); medir();
function projV(v) {
  const z = dot(v, olho.f);
  return z < .15 ? null : [W / 2 + F * dot(v, olho.d) / z, H / 2 - F * dot(v, olho.u) / z];
}
const proj = p => projV(dir(p.az, p.alt));
const naTela = (q, m = 20) => q && q[0] > -m && q[0] < W + m && q[1] > -m && q[1] < H + m;
function tracar(vs) { let ant = false; for (const v of vs) { const q = projV(v); if (q) ant ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]); ant = !!q; } }
function curva(pts, cor, larg, tracos) {
  cx.beginPath(); tracar(pts.map(p => dir(p.az, p.alt)));
  cx.strokeStyle = cor; cx.lineWidth = larg; cx.setLineDash(tracos || []); cx.stroke(); cx.setLineDash([]);
}
function rotulo(q, txt, cor, tam = 13, dy = 0) {
  cx.font = `${tam}px ${FONTE}`; cx.textBaseline = 'middle'; cx.lineJoin = 'round';
  const cabe = q[0] + 14 + cx.measureText(txt).width < W, x = q[0] + (cabe ? 10 : -10); cx.textAlign = cabe ? 'left' : 'right';
  cx.strokeStyle = 'rgba(5,8,18,.55)'; cx.lineWidth = 3; cx.strokeText(txt, x, q[1] + dy);
  cx.fillStyle = cor; cx.fillText(txt, x, q[1] + dy);
}
function ponto(q, r, cor) { cx.beginPath(); cx.arc(q[0], q[1], r, 0, 7); cx.fillStyle = cor; cx.fill(); }
const faixa = (n, f) => Array.from({ length: n + 1 }, (_, k) => f(k));
const lim = (x, a, b) => Math.max(a, Math.min(b, x)), mist = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const rgb = (c, a = 1) => `rgba(${c.map(Math.round)},${a})`;

// Manchas de luz prontas, uma por cor, para não criar degradês a cada quadro.
function mancha(cor, nucleo) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (nucleo) { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.1, rgb(cor, .95)); g.addColorStop(.25, rgb(cor, .3)); g.addColorStop(.55, rgb(cor, .07)); }
  else { g.addColorStop(0, rgb(cor, .5)); g.addColorStop(.5, rgb(cor, .19)); }
  g.addColorStop(1, rgb(cor, 0)); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c;
}
const luz = (ctx, m, q, r, a = 1) => { ctx.globalAlpha = a; ctx.drawImage(m, q[0] - r, q[1] - r, 2 * r, 2 * r); ctx.globalAlpha = 1; };
const CORES = [[168, 194, 255], [206, 220, 255], [248, 247, 255], [255, 241, 208], [255, 214, 160], [255, 178, 122]];
const BRILHOS = CORES.map(c => mancha(c, true)), OURO = mancha([255, 205, 110], true), NEVOA = mancha([150, 165, 215]), HALO = mancha([255, 244, 214]);
const classe = bv => bv < -.05 ? 0 : bv < .2 ? 1 : bv < .5 ? 2 : bv < .9 ? 3 : bv < 1.35 ? 4 : 5;

/* Tudo que é fixo no céu vira vetor no mundo e é refeito a cada 3 s, porque o céu gira devagar. */
let ceu = { t: -1e15 };
function vetor(ra, dec, t) { const p = Astro.olhar(Astro.fixo(ra, dec, t), t, local); return dir(p.az, p.alt); }
function girarCeu(t) {
  if (Math.abs(t - ceu.t) < 3000 && ceu.l === local) return;
  const ponta = l => { const r = []; for (let k = 0; k < l.length; k += 2) r.push(vetor(l[k], l[k + 1], t)); return r; };
  ceu = {
    t, l: local, e: CATALOGO.map(s => vetor(s[0], s[1], t)), l2: TRACOS.map(ponta), c: CONSTELACOES.map(c => vetor(c[1], c[2], t)),
    n: NUVENS.map(c => vetor(c[0], c[1], t)), f: FUNDO.map(s => vetor(s[1] * 15, s[2], t)), polo: vetor(0, 89.9, t),
    sol: Astro.olhar(Astro.sol(t), t, local), lua: CORPOS.lua.pos(t)
  };
}

/* Cores do céu conforme a altura do Sol: [Sol, zênite, meio, baixo, horizonte] do lado do pôr do sol e do lado oposto. */
const CEUS = [
  [-18, [5, 7, 17], [9, 13, 30], [15, 22, 46], [24, 33, 62], [15, 22, 46], [24, 33, 62]],
  [-12, [7, 12, 30], [13, 22, 52], [34, 38, 78], [84, 58, 88], [22, 32, 66], [38, 48, 84]],
  [-6, [15, 27, 60], [38, 52, 102], [128, 78, 104], [218, 122, 78], [48, 58, 104], [84, 82, 122]],
  [0, [34, 66, 118], [82, 112, 156], [214, 144, 104], [246, 176, 98], [116, 126, 164], [166, 152, 172]],
  [10, [32, 92, 164], [66, 130, 192], [118, 170, 212], [164, 200, 224], [118, 170, 212], [164, 200, 224]]];
function coresDoCeu(h) {
  let k = 0; while (k < CEUS.length - 2 && h > CEUS[k + 1][0]) k++;
  const a = CEUS[k], b = CEUS[k + 1], m = lim((h - a[0]) / (b[0] - a[0]), 0, 1); return a.slice(1).map((c, i) => mist(c, b[i + 1], m));
}
function pintarFundo() {
  const so = ceu.sol, [zen, meio, bq, hq, bf, hf] = coresDoCeu(so.alt), altF = Math.asin(lim(olho.f[2], -1, 1)) / RAD;
  const vs = dir(so.az, 0), hz = Math.hypot(olho.f[0], olho.f[1]) || 1, lado = (1 + (olho.f[0] * vs[0] + olho.f[1] * vs[1]) / hz) / 2 * Math.min(1, hz * 2);
  const baixo = mist(bf, bq, lado), hor = mist(hf, hq, lado);
  const cor = a => a <= 0 ? hor : a < 10 ? mist(hor, baixo, a / 10) : a < 35 ? mist(baixo, meio, (a - 10) / 25) : mist(meio, zen, lim((a - 35) / 45, 0, 1));
  let ux = olho.d[2], uy = -olho.u[2]; const m = Math.hypot(ux, uy); if (m < .01) { ux = 0; uy = -1; } else { ux /= m; uy /= m; }
  const L = Math.hypot(W, H) / 2, g = fx.createLinearGradient(W / 2 - ux * L, H / 2 - uy * L, W / 2 + ux * L, H / 2 + uy * L);
  for (let k = 0; k <= 24; k++) {
    const a = altF + Math.atan((k / 12 - 1) * L / F) / RAD; g.addColorStop(k / 24, rgb(cor(a > 90 ? 180 - a : a)));
  }
  fx.fillStyle = g; fx.fillRect(0, 0, W, H);
  // Clarão em volta do Sol, mesmo um pouco abaixo do horizonte.
  const qs = proj({ az: so.az, alt: Math.max(so.alt, -3) }), fs = lim((so.alt + 14) / 12, 0, 1);
  if (qs && fs) { fx.globalCompositeOperation = 'lighter'; luz(fx, HALO, qs, F * .75, fs * .55); }
  const noite = lim((-so.alt - 9) / 8, 0, 1); // a Via Láctea só aparece com o céu escuro
  if (noite) {
    fx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < NUVENS.length; k++) {
      const q = projV(ceu.n[k]), r = F * .125; if (naTela(q, r)) luz(fx, NEVOA, q, r, noite * (.035 + .055 * NUVENS[k][2]));
    }
  }
  const ql = proj(ceu.lua); if (ql && ceu.lua.alt > -2) { fx.globalCompositeOperation = 'lighter'; luz(fx, HALO, ql, F0 * .3, .3); }
  fx.globalCompositeOperation = 'source-over';
  cx.imageSmoothingEnabled = true; cx.drawImage(fundo, 0, 0, W, H);
}

function pintarEstrelas(agoraMs) {
  const h = ceu.sol.alt, corte = lim(5 + (-15 - h) * .24, 1.2, 5), forca = lim(1 - (h + 6) / 14, .45, 1), zs = Math.sqrt(zoom);
  cx.beginPath(); for (const l of ceu.l2) tracar(l);
  cx.strokeStyle = `rgba(150,170,225,${h > 0 ? .16 : .26})`; cx.lineWidth = 1; cx.stroke();
  for (let k = 0; k < CATALOGO.length; k++) {
    const s = CATALOGO[k], v = ceu.e[k]; if (s[2] > corte) break; // o catálogo vem do mais brilhante ao mais fraco
    if (v[2] < -.02) continue; const q = projV(v); if (!naTela(q)) continue;
    // Perto do horizonte o ar é mais espesso: a estrela cintila mais.
    const amp = s[2] < 3.5 && !calmo ? .1 + .22 * (1 - lim(v[2] * 2, 0, 1)) : 0, b = forca * (1 - amp * (.5 + .5 * Math.sin(agoraMs / 1000 * (2.2 + k % 7 * .5) + k * 1.7)));
    if (s[2] < 2.6) luz(cx, BRILHOS[classe(s[3])], q, (13 - s[2] * 3) * zs, b);
    else { cx.globalAlpha = b * lim(1.25 - (s[2] - 2.6) * .28, .5, 1); ponto(q, lim(1.7 - (s[2] - 2.6) * .36, .75, 1.7) * zs, rgb(CORES[classe(s[3])])); cx.globalAlpha = 1; }
    if (NOMES[k]) rotulo(q, NOMES[k], '#c3cbe2');
  }
  cx.font = `italic 12px ${FONTE}`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = 'rgba(170,186,232,.62)';
  ceu.c.forEach((v, k) => { if (v[2] < .05) return; const q = projV(v); if (naTela(q)) cx.fillText(CONSTELACOES[k][0], q[0], q[1]); });
  ceu.f.forEach((v, k) => { if (v[2] < 0) return; const q = projV(v); if (!naTela(q)) return; luz(cx, NEVOA, q, 13 * zs, .8); rotulo(q, FUNDO[k][0], '#aeb9d8', 12); });
}

/* Discos ampliados, na orientação certa em relação ao norte do céu. */
function giroNorte(p, q) {
  const v = dir(p.az, p.alt), n = projV(v.map((x, k) => x + ceu.polo[k] * .02)); return n ? Math.atan2(n[0] - q[0], q[1] - n[1]) : 0;
}
const MARES = [[-.32, -.42, .3], [.22, -.38, .2], [.38, -.12, .22], [.68, -.3, .11], [-.58, -.05, .26], [-.2, .32, .2], [-.46, .4, .13], [.55, .12, .15]];
function pintarLua(p, q, t) {
  const R = 17 * Math.sqrt(zoom), S = dir(ceu.sol.az, ceu.sol.alt), v = dir(p.az, p.alt), cosE = lim(dot(v, S), -1, 1);
  const l = projV(v.map((x, k) => x + (S[k] - v[k] * cosE) * .02)), paraSol = l ? Math.atan2(l[1] - q[1], l[0] - q[0]) : 0;
  cx.save(); cx.translate(q[0], q[1]); cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.fillStyle = '#2a2f42'; cx.fill(); cx.clip();
  // Metade iluminada mais (ou menos) a elipse do terminador; cosE = -1 é Lua cheia.
  cx.save(); cx.rotate(paraSol); cx.beginPath(); cx.arc(0, 0, R + 1, -Math.PI / 2, Math.PI / 2);
  cx.ellipse(0, 0, Math.abs(cosE) * (R + 1), R + 1, 0, Math.PI / 2, -Math.PI / 2, cosE > 0); cx.fillStyle = '#f6f1df'; cx.fill(); cx.restore();
  cx.rotate(giroNorte(p, q)); cx.fillStyle = 'rgba(120,122,140,.36)';
  cx.beginPath(); for (const [x, y, r] of MARES) { cx.moveTo((x + r) * R, y * R); cx.arc(x * R, y * R, r * R, 0, 2 * Math.PI); } cx.fill();
  cx.restore();
}
function pintarPlaneta(k, p, q) {
  const z = Math.sqrt(zoom);
  if (k === 'venus') luz(cx, BRILHOS[2], q, 24 * z); if (k === 'marte') luz(cx, BRILHOS[5], q, 17 * z);
  if (k !== 'saturno' && k !== 'jupiter') return;
  const R = (k === 'jupiter' ? 7.5 : 6) * z; luz(cx, BRILHOS[3], q, R * 3, .5);
  cx.save(); cx.translate(q[0], q[1]); cx.rotate(giroNorte(p, q));
  if (k === 'saturno') { cx.strokeStyle = '#d9c08a'; cx.lineWidth = 1.8 * z; cx.beginPath(); cx.ellipse(0, 0, R * 2.1, R * .42, 0, Math.PI, 2 * Math.PI); cx.stroke(); }
  cx.beginPath(); cx.arc(0, 0, R, 0, 7); cx.fillStyle = k === 'jupiter' ? '#f3dfbd' : '#f0d9a0'; cx.fill();
  if (k === 'jupiter') { cx.save(); cx.clip(); cx.fillStyle = 'rgba(158,98,62,.62)'; for (const y of [-.42, .24]) cx.fillRect(-R, y * R, 2 * R, .24 * R); cx.restore(); }
  else { cx.beginPath(); cx.ellipse(0, 0, R * 2.1, R * .42, 0, 0, Math.PI); cx.stroke(); }
  cx.restore();
}

/* Paredões decorativos: não são o relevo de verdade, por isso ficam sempre abaixo de 3°. */
const degrau = (az, s) => { const x = az * RAD, v = Math.sin(3 * x + s) + .7 * Math.sin(7 * x + 2 * s) + .45 * Math.sin(17 * x + s * 5); return Math.round(lim((v + 2.1) / 4.2, 0, 1) * 4) / 4; };
const PASSO = 1.5, SERRAS = [[1.1, 1.8, 1.3], [0, 1.5, 4.1]].map(([b, a, s]) => faixa(360 / PASSO, k => { const az = k * PASSO; return [b + a * degrau(az, s) + .12 * Math.sin(az * 1.9), -14, -32, -52, -72, -89].map(h => dir(az, h)); }));
function pintarChao() {
  const so = lim((ceu.sol.alt + 14) / 22, 0, 1), cores = [mist([19, 24, 42], [142, 92, 66], so), mist([7, 9, 18], [82, 50, 38], so)];
  SERRAS.forEach((serra, n) => {
    const P = serra.map(c => c.map(projV)); cx.beginPath();
    for (let k = 0; k < P.length - 1; k++) for (let j = 0; j < 5; j++) {
      const a = P[k][j], b = P[k + 1][j], c = P[k + 1][j + 1], d = P[k][j + 1]; if (!a || !b || !c || !d) continue;
      if (Math.max(a[0], b[0], c[0], d[0]) < 0 || Math.min(a[0], b[0], c[0], d[0]) > W || Math.max(a[1], b[1], c[1], d[1]) < 0 || Math.min(a[1], b[1], c[1], d[1]) > H) continue;
      cx.moveTo(...a); cx.lineTo(...b); cx.lineTo(...c); cx.lineTo(...d); cx.closePath();
    }
    cx.fillStyle = rgb(cores[n]); cx.fill();
  });
}

function pintarStarlinks(p, t) {
  curva(p.arco, 'rgba(255,214,140,.5)', 1.5, [3, 7]);
  const vis = p.arco.filter(x => x.t >= p.ini.t && x.t <= p.fim.t);
  curva(vis, 'rgba(255,198,92,.2)', 9); curva(vis, '#ffc65c', 2);
  for (const x of p.arco) if (x.t % 6e4 === 0 && x.alt > 5) { const q = proj(x); if (naTela(q)) { ponto(q, 4, '#ffc65c'); rotulo(q, hora(x.t), '#ffd98f', 14); } }
  const qi = proj(p.ini); if (qi) rotulo(qi, 'aparece aqui', '#ffd98f', 15, 20);
  if (t < p.arco[0].t || t > p.arco.at(-1).t) return;
  const em = dt => Astro.olhar(sat(t + dt), t + dt, local, true), cauda = faixa(12, k => proj(em(-30000 - k * 1800)));
  cx.lineCap = 'round';
  for (let k = 0; k < 12; k++) if (cauda[k] && cauda[k + 1]) { cx.beginPath(); cx.moveTo(...cauda[k]); cx.lineTo(...cauda[k + 1]); cx.strokeStyle = `rgba(255,246,220,${.55 * (1 - k / 12)})`; cx.lineWidth = 5 * (1 - k / 14); cx.stroke(); }
  cx.lineCap = 'butt';
  for (let k = -12; k < 12; k++) { const q = proj(em(k * 2500)); if (naTela(q)) luz(cx, OURO, q, 11 * Math.sqrt(zoom)); }
}

function desenhar(ms) {
  const t = agora(); girarCeu(t); olho = camera();
  if (ensaio && t > ensaio.fim) pararEnsaio();
  if (video) { pintarCamera(t); return requestAnimationFrame(desenhar); }
  const mira = 26 * Math.max(1, Math.sqrt(zoom)); // cresce com o zoom para não cobrir a Lua e os planetas
  pintarFundo();
  for (const a of [30, 60]) curva(faixa(72, k => ({ az: k * 5, alt: a })), 'rgba(190,205,245,.13)', 1);
  pintarEstrelas(ms || 0);
  const qs = proj(ceu.sol);
  if (qs && ceu.sol.alt > -2) { luz(cx, HALO, qs, 60); ponto(qs, 15, '#fff3c4'); rotulo(qs, 'Sol: não olhe direto', '#fff0bd', 14, 26); }
  for (const k of ['venus', 'marte', 'saturno', 'jupiter', 'lua']) {
    const p = CORPOS[k].pos(t); if (p.alt < -3) continue; const q = proj(p); if (!naTela(q, 40)) continue;
    if (k === 'lua') pintarLua(p, q, t); else pintarPlaneta(k, p, q);
    const x = q[0] + ({ lua: 17, saturno: 12.6, jupiter: 7.5 }[k] || 6) * Math.sqrt(zoom) - 4, naMira = Math.hypot(q[0] - W / 2, q[1] - H / 2) < mira;
    rotulo([naMira ? Math.max(x, W / 2 + mira - 4) : x, q[1]], CORPOS[k].nome, '#fffaf0', 15);
  }
  pintarChao();
  const p = passeAtual(t); if (p && alvo === 'starlink') pintarStarlinks(p, t);
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'].forEach((n, k) => { const q = proj({ az: k * 45, alt: -4 }); if (naTela(q)) { cx.font = `600 ${k % 2 ? 15 : 22}px ${FONTE}`; cx.fillStyle = '#eef1fa'; cx.fillText(n, ...q); } });

  // Mira e seta, com contorno escuro para aparecerem em qualquer céu.
  const a = posAlvo(t), c = [W / 2, H / 2]; let sep = 180;
  if (a) sep = Math.acos(lim(dot(dir(a.az, a.alt), olho.f), -1, 1)) / RAD;
  const perto = a && sep < 5 / Math.max(1, zoom * .7);
  for (const [cor, l] of [['rgba(5,8,18,.55)', perto ? 6 : 4], [perto ? '#ffc65c' : '#eef1fa', perto ? 3 : 1.5]]) { cx.strokeStyle = cor; cx.lineWidth = l; cx.beginPath(); cx.arc(...c, mira, 0, 7); cx.stroke(); }
  if (a && !perto) {
    const v = dir(a.az, a.alt); let x = dot(v, olho.d), y = -dot(v, olho.u); const m = Math.hypot(x, y) || 1; x /= m; y /= m;
    cx.save(); cx.translate(c[0] + x * (mira + 32), c[1] + y * (mira + 32)); cx.rotate(Math.atan2(y, x));
    cx.beginPath(); cx.moveTo(24, 0); cx.lineTo(-6, -14); cx.lineTo(0, 0); cx.lineTo(-6, 14); cx.closePath();
    cx.strokeStyle = 'rgba(5,8,18,.6)'; cx.lineWidth = 4; cx.stroke(); cx.fillStyle = '#ffc65c'; cx.fill(); cx.restore();
  }
  painel(t, a, perto);
  requestAnimationFrame(desenhar);
}

/* ---------- Alinhar pela câmera ---------- */
const alturaDe = f => Math.asin(lim(f[2] / Math.hypot(...f), -1, 1)) / RAD;
function pintarCamera(t) {
  cx.clearRect(0, 0, W, H); const c = [W / 2, H / 2], p = CORPOS[ref].pos(t), dv = p.alt - alturaDe(olho.f), certa = Math.abs(dv) < 4;
  for (const [cor, l] of [['rgba(0,0,0,.6)', 6], [certa ? '#ffc65c' : '#fff', 3]]) {
    cx.strokeStyle = cor; cx.lineWidth = l; cx.beginPath(); cx.arc(...c, 34, 0, 7);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { cx.moveTo(c[0] + x * 34, c[1] + y * 34); cx.lineTo(c[0] + x * 50, c[1] + y * 50); } cx.stroke();
  }
  muda('relogio', hora(t, true)); muda('alvo-nome', CORPOS[ref].nome); muda('contagem', `Ponha ${ARTIGO[ref]} dentro do círculo`);
  muda('guia', certa ? 'Altura certa. Gire para os lados.' : `${dv > 0 ? 'Suba' : 'Desça'} ${Math.round(Math.abs(dv))}°`); // a altura não depende da bússola
}
const ARTIGO = { lua: 'a Lua', saturno: 'Saturno', jupiter: 'Júpiter', sirius: 'Sirius' };
let pedido = 0;
async function ligarCamera() {
  const n = ++pedido; textoAlinhar('Abrindo a câmera…');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } });
    if (n !== pedido || $('alinhar').hidden) return s.getTracks().forEach(x => x.stop());
    video = s; const v = $('camera'); v.srcObject = s; v.hidden = false; await v.play().catch(() => { }); textoAlinhar();
  } catch { if (n === pedido) textoAlinhar(); }
}
function desligarCamera() { pedido++; video?.getTracks().forEach(x => x.stop()); video = null; const v = $('camera'); v.srcObject = null; v.hidden = true; }
function textoAlinhar(s) {
  muda('alinhar-txt', s || (video ? `Aponte até ver ${ARTIGO[ref]} de verdade dentro do círculo, segure firme e toque em Está na mira.` : `Sem a câmera: aponte o topo das costas do celular para ${ARTIGO[ref]} de verdade, até ficar no rumo do círculo, e toque em Está na mira.`));
}
function erroAlinhar(s) { muda('alinhar-erro', s || ''); $('alinhar-erro').hidden = !s; }
function fecharAlinhar() { desligarCamera(); erroAlinhar(); $('alinhar').hidden = true; }

/* ---------- Textos ---------- */
const muda = (id, s) => { const e = $(id); if (e.textContent !== s) e.textContent = s; };
function falta(ms) {
  const s = Math.round(Math.abs(ms) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}` : m ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}
function painel(t, a, perto) {
  if ($('topo').hidden) return;
  muda('relogio', (ensaio ? 'Ensaio ' : '') + hora(t, true));
  let nome, cont;
  if (alvo === 'starlink') {
    nome = 'Starlinks do voo 16'; const p = passeAtual(t);
    cont = !p ? 'Sem passagem visível nas próximas horas' : t < p.ini.t ? `Aparecem em ${falta(p.ini.t - t)} (${dia(p.ini.t)}, ${hora(p.ini.t)})` : t < p.fim.t ? `Passando agora, até ${hora(p.fim.t)}` : 'Horário previsto já passou; podem atrasar, continue olhando';
  } else { nome = CORPOS[alvo].nome; cont = a.alt < 0 ? 'Abaixo do horizonte agora' : `${CORPOS[alvo].dica} · ${Math.round(a.alt)}° de altura, ${rumo(a.az)}`; }
  muda('alvo-nome', nome); muda('contagem', cont);

  let g = '';
  if (a) {
    const az = Math.atan2(olho.f[0], olho.f[1]) / RAD, alt = Math.asin(Math.max(-1, Math.min(1, olho.f[2]))) / RAD;
    if (livre()) g = perto ? 'Está no centro' : 'Arraste no rumo da seta';
    else if (perto) g = 'Está na mira';
    else {
      const dh = D2(mod(a.az), mod(az)), dv = a.alt - alt, partes = [];
      // Perto do zênite, "vire" perde o sentido; aí a seta basta.
      if (alt < 75 && Math.abs(dh) > 4) partes.push(`Vire ${Math.round(Math.abs(dh))}° à ${dh > 0 ? 'direita' : 'esquerda'}`);
      if (Math.abs(dv) > 3) partes.push(`${dv > 0 ? 'suba' : 'desça'} ${Math.round(Math.abs(dv))}°`);
      g = partes.join(', ') || 'Siga a seta'; g = g[0].toUpperCase() + g.slice(1);
    }
  }
  muda('guia', g);
  muda('aviso', !sensor ? 'Sem sensor de movimento. Arraste o céu com o dedo.' : dedo ? 'Modo livre: a seta não segue o celular.' : manual && saiu ? 'Você saiu do app. Se o mapa entortou, toque em Alinhar.' : desvio == null ? 'Deite o celular com a tela para cima por 3 segundos para ler a bússola.' : manual ? '' : 'A bússola pode errar uns 10°. Alinhe com a Lua.');
}

function grupo(el, itens, ativo, aoTocar) {
  $(el).replaceChildren(...itens.map(([k, n]) => {
    const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', k === ativo); b.onclick = () => aoTocar(k); return b;
  }));
}
function montarAlvos() { grupo('alvos', [['starlink', 'Starlinks'], ...Object.entries(CORPOS).map(([k, v]) => [k, v.nome])], alvo, k => { alvo = k; montarAlvos(); voarAte(agora()); }); }
let ref = 'lua';
function montarRef() { grupo('ref', [['lua', 'Lua'], ['saturno', 'Saturno'], ['jupiter', 'Júpiter'], ['sirius', 'Sirius']], ref, k => { ref = k; alvo = k; montarRef(); montarAlvos(); erroAlinhar(); textoAlinhar(); }); }
function montarLocais() {
  grupo('locais', [...Object.entries(LOCAIS).map(([k, v]) => [k, v.nome]), ['gps', 'Onde estou']], Object.keys(LOCAIS).find(k => LOCAIS[k] === local) || 'gps', k => {
    if (k !== 'gps') { local = LOCAIS[k]; montarLocais(); return recalcular(); }
    navigator.geolocation?.getCurrentPosition(p => { local = { nome: 'Onde estou', lat: p.coords.latitude, lon: p.coords.longitude }; montarLocais(); recalcular(); },
      () => muda('orbita-info', 'Não consegui ler o GPS. Escolha um dos lugares acima.'), { timeout: 15000 });
  });
}
function cruzamentos(k) {
  // Da próxima (ou atual) noite: quando o corpo passa de 10° de altura com o céu escuro.
  const ini = Date.now(); let a = null, b = null, mx = null;
  for (let t = ini; t < ini + 24 * 36e5; t += 5 * 6e4) {
    const ok = CORPOS[k].pos(t).alt > 10 && Astro.olhar(Astro.sol(t), t, local).alt < -5;
    if (ok) { a ??= t; b = t; const h = CORPOS[k].pos(t).alt; if (!mx || h > mx.h) mx = { t, h }; } else if (a) break;
  }
  return a && { a, b, mx };
}
function textos() {
  const p = passes.find(x => x.fim.t > Date.now()), d = $('destaque'); d.replaceChildren();
  const add = (pai, tag, s) => { const e = document.createElement(tag); e.textContent = s; pai.append(e); return e; };
  if (p) {
    add(d, 'span', `Starlinks do voo 16, ${dia(p.ini.t)}`); add(d, 'b', hora(p.ini.t));
    add(d, 'p', `Surgem a ${rumo(p.ini.az)}, chegam a ${Math.round(p.max.alt)}° de altura a ${rumo(p.max.az)} às ${hora(p.max.t)} e somem a ${rumo(p.fim.az)} às ${hora(p.fim.t)}.`);
    add(d, 'p', 'Comece a olhar 10 minutos antes e espere mais 10 depois.');
  } else add(d, 'p', 'Sem passagem visível dos Starlinks nas próximas 48 horas.');
  const tb = $('tabela'); tb.replaceChildren();
  const item = (n, s) => { const e = add(tb, 'div', ''); add(e, 'b', n); add(e, 'span', s); };
  passes.filter(x => x.fim.t > Date.now()).forEach(x => item(`Starlinks, ${dia(x.ini.t)} às ${hora(x.ini.t)}`, `Até ${hora(x.fim.t)}. Máximo de ${Math.round(x.max.alt)}° a ${rumo(x.max.az)}.`));
  for (const k in CORPOS) { const c = cruzamentos(k); item(CORPOS[k].nome, c ? `Das ${hora(c.a)} às ${hora(c.b)}. Mais alto às ${hora(c.mx.t)} (${Math.round(c.mx.h)}°). ${CORPOS[k].dica}.` : 'Não aparece no escuro nas próximas 24 horas.'); }
  muda('orbita-info', `Órbita consultada em ${dia(lidoEm)} às ${hora(lidoEm)}. Os Starlinks estão subindo de órbita, então podem atrasar alguns minutos. Com internet, o app busca a versão mais nova ao abrir.`);
}

/* ---------- Botões ---------- */
function pararEnsaio() { ensaio = null; $('b-ensaio').textContent = 'Ensaiar'; $('b-ensaio').setAttribute('aria-pressed', false); }
$('b-ensaio').onclick = () => {
  if (ensaio) return pararEnsaio();
  const p = passes.find(x => x.fim.t > Date.now()); if (!p) return;
  alvo = 'starlink'; montarAlvos();
  ensaio = { t0: p.ini.t - 20000, p0: performance.now(), vel: 4, fim: p.fim.t + 5000 };
  voarAte(ensaio.t0);
  $('b-ensaio').textContent = 'Parar'; $('b-ensaio').setAttribute('aria-pressed', true);
};
$('b-vermelho').onclick = e => { const v = document.body.classList.toggle('vermelho'); e.currentTarget.setAttribute('aria-pressed', v); };
$('b-lista').onclick = () => { textos(); montarLocais(); $('lista').hidden = false; };
$('b-alinhar').onclick = () => { if (ensaio) pararEnsaio(); if (dedo) usarDedo(false); if (CORPOS.lua.pos(Date.now()).alt < 0 && ref === 'lua' && CORPOS.saturno.pos(Date.now()).alt > 0) ref = 'saturno'; alvo = ref; montarAlvos(); montarRef(); erroAlinhar(); $('alinhar').hidden = false; ligarCamera(); };
document.querySelectorAll('[data-fechar]').forEach(b => b.onclick = () => b.dataset.fechar === 'alinhar' ? fecharAlinhar() : $(b.dataset.fechar).hidden = true);
let toque = 0; $('b-mira').onpointerdown = () => { toque = performance.now(); };
$('b-mira').onclick = () => {
  if (!sensor) return erroAlinhar('O sensor de movimento não está respondendo. Feche o app e abra de novo.');
  // Usa a direção de antes do toque, porque apertar o botão mexe o celular.
  const n = performance.now(), T = n - toque < 900 ? toque : n, antes = rastro.filter(r => r[0] < T - 60 && r[0] > T - 360).map(r => r[1]);
  const f = antes.length ? [0, 1, 2].map(k => antes.reduce((s, v) => s + v[k], 0) / antes.length) : sensor.Z.map(v => -v);
  const p = CORPOS[ref].pos(Date.now()), alt = alturaDe(f);
  if (Math.abs(alt - p.alt) > 12) return erroAlinhar(`Não bateu: ${ARTIGO[ref]} está a ${Math.round(p.alt)}° de altura e o celular aponta para ${Math.round(alt)}°.`);
  desvio = mod(p.az - Math.atan2(f[0], f[1]) / RAD); manual = true; saiu = false; longe = 0; fecharAlinhar();
};
$('b-auto').onclick = () => { manual = false; desvio = null; fecharAlinhar(); };
/* Um dedo arrasta (só no modo Dedo), dois dão zoom, toque duplo volta ao tamanho normal. */
const dedos = new Map(); let ultimo = { t: 0, x: 0, y: 0 }, andou = 0;
const mudarZoom = z => { zoom = Math.max(.8, Math.min(6, z)); F = F0 * zoom; };
const vao = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
tela.onpointerdown = e => { if (!dedos.size) andou = 0; else andou = 99; dedos.set(e.pointerId, [e.clientX, e.clientY]); voo = null; };
function soltar(e) {
  if (!dedos.delete(e.pointerId) || e.type !== 'pointerup' || dedos.size || andou > 8) return;
  const n = performance.now(); if (n - ultimo.t < 320 && Math.hypot(e.clientX - ultimo.x, e.clientY - ultimo.y) < 30) { mudarZoom(1); ultimo.t = 0; } else ultimo = { t: n, x: e.clientX, y: e.clientY };
}
addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
addEventListener('pointermove', e => {
  const p = dedos.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1], antes = dedos.size === 2 ? vao() : 0;
  dedos.set(e.pointerId, [e.clientX, e.clientY]); andou += Math.hypot(dx, dy);
  if (dedos.size === 2) { if (antes > 10) mudarZoom(zoom * vao() / antes); return; }
  if (dedos.size > 2 || !livre()) return;
  // O céu acompanha o dedo; perto do zênite, um passo lateral vale mais graus.
  arrasto = { az: mod(arrasto.az - dx / F / RAD / Math.max(.25, Math.cos(arrasto.alt * RAD))), alt: Math.max(-60, Math.min(89, arrasto.alt + dy / F / RAD)) };
});
for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, e => e.preventDefault());
async function acordado() { try { await navigator.wakeLock?.request('screen'); } catch { } }
document.addEventListener('visibilitychange', () => { if (document.hidden) { saiu = true; rastro = []; if (video) fecharAlinhar(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('entrada').hidden) acordado(); });
let recusou = false;
$('b-comecar').onclick = async () => {
  let ok = true;
  try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) ok = await DeviceOrientationEvent.requestPermission() === 'granted'; } catch { ok = false; }
  if (!ok && !recusou) { recusou = true; muda('offline', 'Sem a permissão, a seta não acompanha o celular. Para o iPhone perguntar de novo, feche o app e abra outra vez.'); $('b-comecar').textContent = 'Entrar sem a seta'; return; }
  addEventListener('deviceorientation', aoMover);
  $('entrada').hidden = true; $('topo').hidden = $('base').hidden = false; acordado();
};

/* ---------- Início ---------- */
async function carregar() {
  const q = await (await fetch('orbita.json')).json(); sat = Astro.orbita(q.l1, q.l2); lidoEm = Date.parse(q.lidoEm); recalcular();
}
montarAlvos(); montarModo(); carregar().catch(() => muda('destaque', 'Não consegui carregar a órbita. Abra uma vez com internet.')); requestAnimationFrame(desenhar);
const instalado = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('instalar').hidden = instalado;
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!$('entrada').hidden) location.reload(); }, { once: true });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
  .then(() => muda('offline', instalado ? 'Guardado no celular. Funciona sem internet.' : 'Página guardada.')).catch(() => muda('offline', 'Não consegui guardar para usar sem internet. Recarregue a página.'));
