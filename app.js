const $ = id => document.getElementById(id), { RAD, mod } = Astro;
const D2 = (a, b) => ((a - b + 540) % 360) - 180;
const hora = (t, seg) => new Date(t).toLocaleTimeString('pt-BR', { timeZone: 'America/Fortaleza', hour: '2-digit', minute: '2-digit', ...(seg && { second: '2-digit' }) });
const dia = t => new Date(t).toLocaleDateString('pt-BR', { timeZone: 'America/Fortaleza', day: '2-digit', month: '2-digit' });
const RUMOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
const rumo = az => RUMOS[Math.round(mod(az) / 45) % 8];

let local = LOCAIS.canion, sat = null, passes = [], alvo = 'starlink', ensaio = null, lidoEm = 0;
let sensor = null, desvio = null, manual = false, arrasto = { az: 250, alt: 35 }, olho = null;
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
  if (!manual && h != null && h >= 0 && (e.webkitCompassAccuracy ?? 0) >= 0 && b.Z[2] > .72) {
    const alvoOff = h + DECLINACAO - Math.atan2(b.Y[0], b.Y[1]) / RAD;
    desvio = desvio == null ? mod(alvoOff) : mod(desvio + D2(mod(alvoOff), desvio) * .08);
  }
  const mix = (p, q) => q.map((v, k) => p[k] + (v - p[k]) * .35);
  sensor = sensor ? { X: mix(sensor.X, b.X), Y: mix(sensor.Y, b.Y), Z: mix(sensor.Z, b.Z) } : b;
}
// Vetores da câmera no mundo (leste, norte, cima): direita, cima da tela e frente.
function camera() {
  if (!sensor) {
    const { az, alt } = arrasto, s = x => Math.sin(x * RAD), c = x => Math.cos(x * RAD);
    return { d: [c(az), -s(az), 0], u: [-s(alt) * s(az), -s(alt) * c(az), c(alt)], f: [c(alt) * s(az), c(alt) * c(az), s(alt)] };
  }
  const o = desvio || 0, X = giro(sensor.X, o), Y = giro(sensor.Y, o), Z = giro(sensor.Z, o);
  const n = v => { const h = Math.hypot(...v); return v.map(q => q / h); };
  const ang = (screen.orientation?.angle ?? window.orientation ?? 0) * RAD, ca = Math.cos(ang), sa = Math.sin(ang);
  return { d: n(X.map((v, k) => v * ca + Y[k] * sa)), u: n(Y.map((v, k) => v * ca - X[k] * sa)), f: n(Z.map(v => -v)) };
}
const dir = (az, alt) => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* ---------- Desenho ---------- */
const tela = $('ceu'), cx = tela.getContext('2d'); let W, H, F;
function medir() {
  const r = Math.min(devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight;
  tela.width = W * r; tela.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0);
  F = Math.max(W, H) / 2 / Math.tan(33 * RAD);
}
addEventListener('resize', medir); medir();
function proj(p) {
  const v = dir(p.az, p.alt), z = dot(v, olho.f);
  return z < .15 ? null : [W / 2 + F * dot(v, olho.d) / z, H / 2 - F * dot(v, olho.u) / z];
}
function curva(pts, cor, larg, tracos) {
  cx.beginPath(); let ant = false;
  for (const p of pts) { const q = proj(p); if (q) ant ? cx.lineTo(...q) : cx.moveTo(...q); ant = !!q; }
  cx.strokeStyle = cor; cx.lineWidth = larg; cx.setLineDash(tracos || []); cx.stroke(); cx.setLineDash([]);
}
function rotulo(q, txt, cor, tam = 13, dy = 0) {
  cx.font = `${tam}px -apple-system,system-ui,sans-serif`; cx.fillStyle = cor; cx.textAlign = 'left'; cx.textBaseline = 'middle';
  cx.fillText(txt, q[0] + 10, q[1] + dy);
}
function ponto(q, r, cor) { cx.beginPath(); cx.arc(q[0], q[1], r, 0, 7); cx.fillStyle = cor; cx.fill(); }
const faixa = (n, f) => Array.from({ length: n + 1 }, (_, k) => f(k));
let cacheE = { t: 0 };

function desenhar() {
  const t = agora(); olho = camera();
  if (ensaio && t > ensaio.fim) pararEnsaio();
  cx.fillStyle = '#0b0d14'; cx.fillRect(0, 0, W, H);

  for (const a of [30, 60]) curva(faixa(72, k => ({ az: k * 5, alt: a })), '#252b3c', 1);
  for (let a = 0; a < 360; a += 45) curva(faixa(16, k => ({ az: a, alt: k * 5 })), '#1d2231', 1);
  curva(faixa(120, k => ({ az: k * 3, alt: 0 })), '#7a8197', 2);

  if (Math.abs(t - cacheE.t) > 3000 || cacheE.l !== local) {
    cacheE = { t, l: local, e: ESTRELAS.map(s => ({ s, ...Astro.olhar(Astro.fixo(s[1] * 15, s[2], t), t, local) })), f: FUNDO.map(s => ({ s, ...Astro.olhar(Astro.fixo(s[1] * 15, s[2], t), t, local) })) };
    cacheE.m = Object.fromEntries(cacheE.e.map(e => [e.s[0], e]));
  }
  for (const l of LINHAS) curva(l.map(n => cacheE.m[n]), '#3d4763', 1);
  for (const e of cacheE.e) {
    if (e.alt < -3) continue; const q = proj(e); if (!q) continue;
    ponto(q, Math.max(1.2, 3.4 - e.s[3] * .8), '#e9ecf5'); if (e.s[4]) rotulo(q, e.s[0], '#9aa1b5');
  }
  for (const e of cacheE.f) { if (e.alt < 0) continue; const q = proj(e); if (q) { cx.beginPath(); cx.arc(...q, 6, 0, 7); cx.strokeStyle = '#8b93aa'; cx.lineWidth = 1; cx.stroke(); rotulo(q, e.s[0], '#9aa1b5'); } }

  const so = Astro.olhar(Astro.sol(t), t, local), qs = proj(so);
  if (qs && so.alt > -8) { ponto(qs, 14, '#ffe9a8'); rotulo(qs, 'Sol: não olhe direto', '#ffe9a8', 14, 24); }
  for (const k of ['lua', 'saturno', 'jupiter', 'marte', 'venus']) {
    const p = CORPOS[k].pos(t); if (p.alt < -3) continue; const q = proj(p); if (!q) continue;
    ponto(q, k === 'lua' ? 13 : 5, k === 'lua' ? '#f4f0e0' : k === 'marte' ? '#ff9a6b' : '#ffe2a6'); rotulo(q, CORPOS[k].nome, '#f1ede2', 15, k === 'lua' ? 22 : 0);
  }

  const p = passeAtual(t);
  if (p && alvo === 'starlink') {
    curva(p.arco, '#8a6a2c', 2, [4, 6]);
    curva(p.arco.filter(x => x.t >= p.ini.t && x.t <= p.fim.t), '#ffc65c', 3);
    for (const x of p.arco) if (x.t % 6e4 === 0 && x.alt > 5) { const q = proj(x); if (q) { ponto(q, 4, '#ffc65c'); rotulo(q, hora(x.t), '#ffc65c', 14); } }
    const qi = proj(p.ini); if (qi) rotulo(qi, 'aparece aqui', '#ffc65c', 15, 20);
    if (t > p.arco[0].t && t < p.arco.at(-1).t) for (let k = -12; k < 12; k++) {
      const tt = t + k * 2500, q = proj(Astro.olhar(sat(tt), tt, local, true)); if (q) ponto(q, 2.6, '#fff');
    }
  }
  // O chão cobre o que está abaixo do horizonte só com os rumos, para dar referência.
  cx.textAlign = 'center';
  ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'].forEach((n, k) => { const q = proj({ az: k * 45, alt: -3 }); if (q) { cx.font = `600 ${k % 2 ? 15 : 22}px -apple-system,system-ui,sans-serif`; cx.fillStyle = '#c4c9d8'; cx.fillText(n, ...q); } });

  // Mira e seta
  const a = posAlvo(t), c = [W / 2, H / 2]; let sep = 180;
  if (a) sep = Math.acos(Math.max(-1, Math.min(1, dot(dir(a.az, a.alt), olho.f)))) / RAD;
  const perto = a && sep < 5;
  cx.strokeStyle = perto ? '#ffc65c' : '#c4c9d8'; cx.lineWidth = perto ? 3 : 1.5; cx.beginPath(); cx.arc(...c, 26, 0, 7); cx.stroke();
  if (a && !perto) {
    const v = dir(a.az, a.alt); let x = dot(v, olho.d), y = -dot(v, olho.u); const m = Math.hypot(x, y) || 1; x /= m; y /= m;
    const r = 58; cx.save(); cx.translate(c[0] + x * r, c[1] + y * r); cx.rotate(Math.atan2(y, x));
    cx.beginPath(); cx.moveTo(24, 0); cx.lineTo(-6, -14); cx.lineTo(0, 0); cx.lineTo(-6, 14); cx.closePath(); cx.fillStyle = '#ffc65c'; cx.fill(); cx.restore();
  }
  painel(t, a, perto);
  requestAnimationFrame(desenhar);
}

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
    if (perto) g = 'Está na mira';
    else {
      const dh = D2(mod(a.az), mod(az)), dv = a.alt - alt, partes = [];
      // Perto do zênite, "vire" perde o sentido; aí a seta basta.
      if (alt < 75 && Math.abs(dh) > 4) partes.push(`Vire ${Math.round(Math.abs(dh))}° à ${dh > 0 ? 'direita' : 'esquerda'}`);
      if (Math.abs(dv) > 3) partes.push(`${dv > 0 ? 'suba' : 'desça'} ${Math.round(Math.abs(dv))}°`);
      g = partes.join(', ') || 'Siga a seta'; g = g[0].toUpperCase() + g.slice(1);
    }
  }
  muda('guia', g);
  muda('aviso', !sensor ? 'Sem sensor de movimento: arraste o céu com o dedo.' : desvio == null ? 'Deite o celular com a tela para cima por 3 segundos para ler a bússola.' : manual ? '' : 'A bússola pode errar 10° ou mais. Alinhe com a Lua assim que ela aparecer.');
}

function grupo(el, itens, ativo, aoTocar) {
  $(el).replaceChildren(...itens.map(([k, n]) => {
    const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', k === ativo); b.onclick = () => aoTocar(k); return b;
  }));
}
function montarAlvos() { grupo('alvos', [['starlink', 'Starlinks'], ...Object.entries(CORPOS).map(([k, v]) => [k, v.nome])], alvo, k => { alvo = k; montarAlvos(); }); }
let ref = 'lua';
function montarRef() { grupo('ref', [['lua', 'Lua'], ['saturno', 'Saturno'], ['jupiter', 'Júpiter'], ['sirius', 'Sirius']], ref, k => { ref = k; alvo = k; montarRef(); montarAlvos(); }); }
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
  $('b-ensaio').textContent = 'Parar'; $('b-ensaio').setAttribute('aria-pressed', true);
};
$('b-vermelho').onclick = e => { const v = document.body.classList.toggle('vermelho'); e.currentTarget.setAttribute('aria-pressed', v); };
$('b-lista').onclick = () => { textos(); montarLocais(); $('lista').hidden = false; };
$('b-alinhar').onclick = () => { if (ensaio) pararEnsaio(); if (CORPOS.lua.pos(Date.now()).alt < 0 && ref === 'lua' && CORPOS.saturno.pos(Date.now()).alt > 0) ref = 'saturno'; alvo = ref; montarAlvos(); montarRef(); $('alinhar').hidden = false; };
document.querySelectorAll('[data-fechar]').forEach(b => b.onclick = () => $(b.dataset.fechar).hidden = true);
$('b-mira').onclick = () => {
  if (sensor) { const p = CORPOS[ref].pos(Date.now()), f = sensor.Z.map(v => -v); desvio = mod(p.az - Math.atan2(f[0], f[1]) / RAD); manual = true; }
  $('alinhar').hidden = true; alvo = 'starlink'; montarAlvos();
};
$('b-auto').onclick = () => { manual = false; desvio = null; $('alinhar').hidden = true; };
let toque = null;
tela.onpointerdown = e => { toque = [e.clientX, e.clientY]; };
addEventListener('pointerup', () => toque = null);
addEventListener('pointermove', e => {
  if (!toque || sensor) return;
  arrasto.az = mod(arrasto.az - (e.clientX - toque[0]) * .15); arrasto.alt = Math.max(-20, Math.min(89, arrasto.alt + (e.clientY - toque[1]) * .15)); toque = [e.clientX, e.clientY];
});
async function acordado() { try { await navigator.wakeLock?.request('screen'); } catch { } }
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
montarAlvos(); carregar().catch(() => muda('destaque', 'Não consegui carregar a órbita. Abra uma vez com internet.')); requestAnimationFrame(desenhar);
const instalado = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('instalar').hidden = instalado;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
  .then(() => muda('offline', instalado ? 'Guardado no celular. Funciona sem internet.' : 'Página guardada.')).catch(() => muda('offline', 'Não consegui guardar para usar sem internet. Recarregue a página.'));
