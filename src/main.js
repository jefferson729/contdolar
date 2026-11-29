import './app.css';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { Share } from '@capacitor/share';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { App } from '@capacitor/app';

const NATIVE = Capacitor.isNativePlatform();
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = () => iso(new Date());
const fD = (s, o) => pd(s).toLocaleDateString('es-EC', o || { weekday: 'short', day: 'numeric', month: 'short' });
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const strip = s => s.normalize('NFC').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = n => { const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e4 ? Math.round(a / 1e3) + 'k' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'k' : Math.round(a)); };
const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const sum = L => L.reduce((s, x) => s + x.m, 0);
const pct = (a, b) => b ? Math.round((a - b) / Math.abs(b) * 100) : null;

/* ---------- Datos (todo en el teléfono) ---------- */
const DEF = {
  k: 'c', id: 'cfg', negocio: '', meta: 0, rec: true, recH: '20:30', setup: false,
  catsG: [{ n: 'Empleados', f: 'n' }, { n: 'Combustible', f: 'n' }, { n: 'Viáticos', f: 'n' }, { n: 'Comida', f: 'c' }, { n: 'Medicina', f: 'c' }, { n: 'Niños', f: 'c' }, { n: 'Otros', f: 'n' }],
  catsV: ['Ventas'], unid: {}, precios: {},
};
let items = new Map();
try { JSON.parse(localStorage.getItem('cd_items') || '[]').forEach(x => items.set(x.id, x)); } catch (e) {}
const cfg = () => ({ ...DEF, ...(items.get('cfg') || {}) });
const movs = () => [...items.values()].filter(x => x.k === 'm');
const keep = () => { try { localStorage.setItem('cd_items', JSON.stringify([...items.values()])); } catch (e) { toast('No se pudo guardar'); } };
function put(x) { items.set(x.id, x); keep(); render(); }
function del(id) { items.delete(id); keep(); render(); }
const setCfg = o => { put({ ...cfg(), ...o }); if ('rec' in o || 'recH' in o) schedule(); };
const famOf = cat => (cfg().catsG.find(c => c.n === cat) || {}).f === 'c';
function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => e.hidden = true, 2600); }

/* ---------- Entender lo que se escribe o dicta ---------- */
const KW = {
  empleados: /sueldo|jornal|emplead|trabajador|obrero|peon|ayudante|chofer|operador|quincena|pago a |planilla|albanil|maestro/,
  combustible: /diesel|gasolina|combustible|galon|tanque|tanqueo|extra|super|ecopais/,
  viaticos: /viatico|pasaje|hotel|hospedaje|peaje|taxi|bus|viaje|parqueo|alojamiento/,
  comida: /almuerzo|comida|desayuno|merienda|cena|cola|cafe|snack|mercado|supermercado|viveres|pan |frutas|carne|pollo/,
  medicina: /medicina|farmacia|doctor|medico|consulta|pastilla|remedio|hospital|clinica|examen|dentista|vitamina/,
  ninos: /nino|hijo|hija|escuela|colegio|pension|utiles|panal|leche|guarderia|uniforme|juguete|bebe/,
};
const KV = /\b(vendi|vendimos|venta|ventas|vende|vendio|cobre|cobramos|ingreso|ingresos|me pagaron|pagaron|entro|entraron|deposito|depositaron|recibi)\b/;
const KG = /\b(gaste|gastamos|gasto|gastos|pague|pagamos|compre|compramos|salio|salieron)\b/;
const KF = /\b(fiado|fie|fiada|me debe|me deben|queda debiendo|a credito|credito|por cobrar)\b/;
function catG(n) {
  const c = cfg();
  for (const k of c.catsG) if (k.n !== 'Otros' && n.includes(strip(k.n))) return k.n;
  for (const k of c.catsG) { const r = KW[strip(k.n)]; if (r && r.test(n)) return k.n; }
  return c.catsG.find(k => k.n === 'Otros') ? 'Otros' : c.catsG[c.catsG.length - 1].n;
}
const lineas = () => cfg().catsV;
const precios = l => ((cfg().precios || {})[l] || []).filter(x => x && x.n);
const esVol = l => /m3|m³|metro/i.test(unidad(l));
const r2 = n => Math.round(n * 100) / 100;
const unidad = l => (cfg().unid || {})[l] || '';
const linOf = x => x.t === 'v' ? x.cat : (x.lin && lineas().includes(x.lin) ? x.lin : 'General');
const UNRX = /(\d+(?:[.,]\d+)?)\s*(m3|m³|metros? cubicos?|bloques?|unidades?|unid|volquetas?|viajes?|sacos?|quintales?|qq|galones?|gal|gl|litros?|libras?|lb|kilos?|kg|dias?|jornales?|horas?|varillas?|planchas?|tubos?|cajas?|fundas?|rollos?|pares?)\b/;
const UNMAP = { m3: 'm³', 'm³': 'm³', bloque: 'unid', unidad: 'unid', unid: 'unid', volqueta: 'volquetas', viaje: 'viajes', saco: 'sacos', quintal: 'qq', qq: 'qq', galon: 'gal', gal: 'gal', gl: 'gal', litro: 'litros', libra: 'lb', lb: 'lb', kilo: 'kg', kg: 'kg', dia: 'días', jornal: 'jornales', hora: 'horas', varilla: 'varillas', plancha: 'planchas', tubo: 'tubos', caja: 'cajas', funda: 'fundas', rollo: 'rollos', par: 'pares' };
const normUn = u => { u = strip(u); if (/cubic/.test(u)) return 'm³'; const k = u.replace(/(es|s)$/, ''); return UNMAP[u] || UNMAP[k] || UNMAP[u.replace(/s$/, '')] || u; };
const numS = v => parseFloat(String(v).replace(',', '.')) || 0;
/* ---------- Aprende de cada usuario ---------- */
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'para', 'por', 'un', 'una', 'pago', 'compra', 'gasto', 'venta']);
const keyOf = d => (strip(d).split(/[^a-z0-9ñ]+/).find(w => w.length >= 3 && !STOP.has(w) && !/^\d/.test(w)) || '');
const learnFor = (n, t) => { const L = cfg().learn || {}; let best = null; for (const [k, v] of Object.entries(L)) if (v.t === t && new RegExp('\\b' + k + '\\b').test(n) && (!best || v.c > best.c)) best = v; return best; };
function learnFrom(x) {
  const k = keyOf(x.desc || ''); if (!k) return;
  const c = cfg(), L = { ...(c.learn || {}) }, p = L[k] || {};
  L[k] = { t: x.t, cat: x.cat, lin: x.lin || p.lin || '', un: x.un || p.un || '', pu: x.pu || p.pu || 0, desc: x.desc, last: x.m, c: (p.c || 0) + 1, at: Date.now() };
  const E = Object.entries(L); if (E.length > 300) E.sort((a, b) => a[1].at - b[1].at).slice(0, E.length - 300).forEach(([kk]) => delete L[kk]);
  items.set('cfg', { ...c, learn: L });
}
const frecuentes = t => Object.values(cfg().learn || {}).filter(v => v.t === t && v.c >= 1).sort((a, b) => b.c - a.c || b.at - a.at).slice(0, 8);
const catV = n => { const c = cfg(); return c.catsV.find(k => n.includes(strip(k))) || c.catsV.find(k => precios(k).some(x => { const w = strip(x.n).replace(/f\s*'?\s*c\s*/, '').trim(); return w.length > 2 && !/^\d+$/.test(w) && n.includes(w); })) || (learnFor(n, 'v') || {}).cat || c.catsV[0]; };
function parseMovs(raw, defT, d) {
  let t = defT, out = [];
  const text = raw.normalize('NFC').replace(/(\d)[.,](\d{3})(?!\d)/g, '$1$2');
  let day = d;
  if (/\bayer\b/.test(strip(text))) day = iso(addD(pd(d), -1));
  const parts = text.split(/\n|;|,(?!\d)|\s+y\s+(?=(?:\$\s?)?\d|gast|pagu|compr|vend|cobr|fi)|\s+tambi[eé]n\s+|\s+luego\s+/i).map(s => s.trim()).filter(Boolean);
  for (const s of parts) {
    let n = strip(s), qty = 0, un = '', pu = 0, amt = 0, res = '';
    if (KV.test(n)) t = 'v'; else if (KG.test(n)) t = 'g';
    const rm = n.match(/\bf\s*'?\s*c\s*(\d{3})\b/); if (rm) { res = "f'c " + rm[1]; n = n.replace(rm[0], ' '); }
    const um = n.match(UNRX); if (um) { qty = numS(um[1]); un = normUn(um[2]); n = n.replace(um[0], ' '); }
    const pm = qty ? n.match(/\b(?:a|c\/u|cada uno|el|la)\s+\$?\s*(\d+(?:[.,]\d{1,2})?)(?!\s*(?:m3|m³|sacos?|galon))/) : null;
    if (pm) { pu = numS(pm[1]); amt = qty * pu; n = n.replace(pm[0], ' '); }
    else { const m = n.match(/(\d+(?:[.,]\d{1,2})?)/); if (m) { amt = numS(m[1]); n = n.replace(m[0], ' '); if (qty) pu = amt / qty; } }
    const lk = learnFor(n, t);
    if (!amt && qty && t === 'v' && res) { const pl = precios(catV(n)).find(x => strip(x.n).replace(/\s/g, '') === strip(res).replace(/\s/g, '')); if (pl) { pu = +pl.p; amt = qty * pu; } }
    if (t === 'v' && !res) { const cv = catV(n), it = precios(cv).find(x => { const w = strip(x.n).replace(/f\s*'?\s*c\s*/, '').trim(); return w.length > 2 && !/^\d+$/.test(w) && n.includes(w); }); if (it) { res = it.n; if (!amt && qty) { pu = +it.p; amt = qty * pu; } } }
    if (!amt && qty && lk && lk.pu) { pu = lk.pu; amt = qty * pu; }
    if (qty && !un && lk && lk.un) un = lk.un;
    amt = r2(amt); if (!(amt > 0)) continue;
    const fiado = t === 'v' && KF.test(n);
    let desc = n.replace(/\b(gaste|gastamos|gasto|pague|pagamos|compre|compramos|vendi|vendimos|venta|cobre|cobramos|recibi|me pagaron|dolares|dolar|usd|centavos|ctvs|ayer|hoy|fiado|fie|a credito|me debe|en total|total)\b|\$/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(en|de|por|un|una|el|la|los|las|al|a)\s+/, '').trim();
    let cli = '';
    if (fiado) { const cm = desc.match(/^(?:(?:a|al|para)\s+)?((?:don|dona|sr|sra|senor|senora|ing|lic)\.?\s+)?([a-z]+(?:\s+[a-z]+)?)$/); if (cm) { cli = (cm[1] || '') + cm[2]; cli = cli.replace(/\b\w/g, c => c.toUpperCase()); desc = ''; } }
    let lin = t === 'g' ? (lineas().find(l => l !== 'Ventas' && n.includes(strip(l))) || '') : undefined;
    if (lin) desc = desc.replace(new RegExp('\\b(para|de|del)?\\s*' + strip(lin) + '\\b'), ' ');
    if (t === 'g' && !lin) lin = lk && lk.lin ? lk.lin : 'General';
    if (t === 'v') { const cv = catV(n); if (cv !== 'Ventas') desc = desc.replace(new RegExp('\\b(de|del)?\\s*' + strip(cv) + '\\b'), ' '); }
    desc = desc.replace(/\s+/g, ' ').trim().replace(/\s+(en|de|por|a|para|del|el|la)$/, '').replace(/^(en|de|por|a|para|del|el|la)(\s+|$)/, '').trim();
    if (lk && lk.desc && desc && strip(desc).split(' ')[0] === keyOf(lk.desc)) desc = lk.desc;
    if (t === 'v' && !cli && desc) { const ws = desc.split(' ').filter(w => w.length >= 4 && !STOP.has(w)); const kn = clientes().find(c => ws.some(w => kc(c.n).split(' ').includes(w))); if (kn) { cli = kn.n; desc = ''; } else { const am = desc.match(/^(?:a|al|para)\s+((?:don|dona|sr|sra|ing|arq|lic)\.?\s+)?([a-z]+(?:\s+[a-z]+)?)$/); if (am) { cli = ((am[1] || '') + am[2]).replace(/\b\w/g, c => c.toUpperCase()); desc = ''; } } }
    out.push({ t, m: amt, qty: r2(qty), un, pu: r2(pu), res, lin, cat: t === 'v' ? catV(n) : (lk && lk.cat && cfg().catsG.some(k => k.n === lk.cat) ? lk.cat : catG(n)), desc: cap(desc) || (t === 'v' ? (fiado ? 'Venta fiada' : 'Venta') : 'Gasto'), d: day, fiado, cli });
  }
  return out;
}

/* ---------- Cálculos ---------- */
const inDay = d => movs().filter(x => x.d === d);
const inMonth = ym => movs().filter(x => x.d.startsWith(ym));
const inYear = y => movs().filter(x => x.d.startsWith(y));
function totals(L) {
  const v = sum(L.filter(x => x.t === 'v')), G = L.filter(x => x.t === 'g');
  const gn = sum(G.filter(x => !famOf(x.cat))), gc = sum(G.filter(x => famOf(x.cat)));
  return { v, g: gn + gc, gn, gc, util: v - gn, queda: v - gn - gc };
}
const pendientes = () => movs().filter(x => x.t === 'v' && x.fiado && !x.cob);
function racha() { let n = 0, d = new Date(); if (!inDay(iso(d)).length) d = addD(d, -1); while (inDay(iso(d)).length) { n++; d = addD(d, -1); } return n; }

/* ---------- Estado de pantalla ---------- */
let mMode = 'mes', rFrom = today().slice(0, 8) + '01', rTo = today();
let selLin = 'General', tLin = null;
let view = 'hoy', tipo = 'v', selCat = null, rp = 'mes', rDate = today(), mMonth = today().slice(0, 7), mFil = 'todo', mQ = '';

/* ---------- Voz ---------- */
const MIC = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const PEN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
let webRec = null;
async function micGo(b) {
  const tgt = b.dataset.mic;
  if (NATIVE) {
    try {
      const av = await SpeechRecognition.available(); if (!av.available) { toast('El dictado no está disponible en este teléfono'); return; }
      let pm = await SpeechRecognition.checkPermissions(); if (pm.speechRecognition !== 'granted') pm = await SpeechRecognition.requestPermissions();
      if (pm.speechRecognition !== 'granted') { toast('Activa el permiso del micrófono'); return; }
      b.classList.add('live');
      const r = await SpeechRecognition.start({ language: 'es-EC', maxResults: 1, prompt: 'Di tus ventas y gastos…', partialResults: false, popup: true });
      b.classList.remove('live'); const t = r && r.matches && r.matches[0]; if (t) appendTo(tgt, t);
    } catch (e) { b.classList.remove('live'); toast('No te escuché bien, intenta otra vez'); }
    return;
  }
  const W = window.SpeechRecognition || window.webkitSpeechRecognition; if (!W) { toast('Usa el micrófono del teclado'); return; }
  if (webRec) { webRec.stop(); return; }
  webRec = new W(); webRec.lang = 'es-EC'; b.classList.add('live');
  webRec.onresult = e => appendTo(tgt, e.results[0][0].transcript); webRec.onend = () => { webRec = null; b.classList.remove('live'); }; webRec.start();
}
function appendTo(tgt, text) { const el = document.getElementById(tgt); if (!el) return; el.value = (el.value ? el.value + ', ' : '') + text; el.dispatchEvent(new Event('input', { bubbles: true })); }


let selRes = -1;
function ventaExtra() {
  const u = unidad(selCat), pl = precios(selCat), vol = esVol(selCat);
  return `<div class="row"><input id="cli" list="clil" placeholder="Cliente" autocomplete="off"><input id="ubi" list="ubil" placeholder="Ubicación / obra" autocomplete="off"></div>
  <datalist id="clil">${clientes().slice(0, 80).map(c => `<option value="${esc(c.n)}">`).join('')}</datalist><datalist id="ubil">${[...new Set(movs().filter(x => x.ubi).map(x => x.ubi))].slice(-80).map(u => `<option value="${esc(u)}">`).join('')}</datalist>
  ${vol ? `<div class="hint" style="margin:10px 2px 4px">Medidas en metros (largo × ancho × espesor o alto)</div><div class="row" style="flex-wrap:nowrap"><input id="mL" inputmode="decimal" placeholder="Largo"><input id="mA" inputmode="decimal" placeholder="Ancho"><input id="mE" inputmode="decimal" placeholder="Espesor"></div><div class="hint" id="mR" style="margin:4px 2px 0"></div>` : ''}
  ${pl.length ? `<div class="hint" style="margin:10px 2px 0">${vol ? 'Resistencia / tipo' : 'Tipo'} y precio por ${esc(u || 'unidad')}</div><div class="chips" style="margin-top:6px">${pl.map((x, i) => `<button class="chip${i === selRes ? ' on' : ''}" data-res="${i}">${esc(x.n)} · ${money(+x.p || 0)}</button>`).join('')}</div>` : ''}
  <div class="row" style="margin:8px 0"><label style="flex:1 1 120px;font-size:13px;color:var(--mut)">Cantidad ${esc(u)}<input id="qty" inputmode="decimal" placeholder="0"></label><label style="flex:1 1 120px;font-size:13px;color:var(--mut)">Precio por ${esc(u || 'unidad')}<input id="pu" inputmode="decimal" placeholder="0.00"></label></div>
  <div class="hint" id="vT" style="margin:0 2px 6px"></div>`;
}

function gastoExtra() {
  const F = frecuentes('g');
  return `${F.length ? `<div style="font-size:14px;color:var(--mut)">Tus gastos frecuentes</div><div class="chips" style="margin-top:6px">${F.map((f, i) => `<button class="chip" data-frq="${i}">${esc(f.desc)}${f.pu && f.un ? ` · ${money(f.pu)}/${esc(f.un.replace(/s$/, ''))}` : f.last ? ` · ${money(f.last)}` : ''}</button>`).join('')}</div>` : ''}
  <div class="row" style="margin:0 0 8px;flex-wrap:nowrap"><label style="flex:1;font-size:13px;color:var(--mut)">Cantidad<input id="gq" inputmode="decimal" placeholder="Opcional"></label><label style="flex:1;font-size:13px;color:var(--mut)">Unidad<input id="gu" list="unl" placeholder="sacos, gal…"></label><label style="flex:1;font-size:13px;color:var(--mut)">Precio c/u<input id="gp" inputmode="decimal" placeholder="$"></label></div>
  <datalist id="unl">${['sacos', 'gal', 'm³', 'unid', 'qq', 'días', 'horas', 'viajes', 'volquetas', 'kg', 'lb', 'litros', 'varillas'].map(u => `<option value="${u}">`).join('')}</datalist><div class="hint" id="gT" style="margin:-4px 2px 8px"></div>`;
}
function calcG() { const q = numS(($('#gq') || {}).value), pu = numS(($('#gp') || {}).value); if (q && pu) { $('#amt').value = r2(q * pu).toFixed(2); $('#gT').innerHTML = `${r2(q)} ${esc(($('#gu') || {}).value || '')} × ${money(pu)} = <b style="color:var(--g)">${money(q * pu)}</b>`; } else if ($('#gT')) $('#gT').textContent = ''; }
function calcVenta(from) {
  const num = id => parseFloat(String(($('#' + id) || {}).value || '').replace(',', '.')) || 0;
  if ($('#mL') && (from === 'm')) { const L = num('mL'), A = num('mA'), E = num('mE'), ar = L * A; if (L && A) { $('#mR').textContent = `Área: ${r2(ar)} m²` + (E ? ` · Volumen: ${r2(ar * E)} m³` : ''); if (E) $('#qty').value = r2(ar * E); } else $('#mR').textContent = ''; }
  const q = num('qty'), pu = num('pu');
  if (q && pu) { $('#amt').value = r2(q * pu).toFixed(2); $('#vT').innerHTML = `${r2(q)} ${esc(unidad(selCat))} × ${money(pu)} = <b style="color:var(--v)">${money(q * pu)}</b>`; } else if ($('#vT')) $('#vT').textContent = '';
}

/* ---------- Vistas ---------- */
const movRow = x => `<div class="mv"><i class="${x.t}"></i><div class="d">${esc(x.desc)}${x.nota ? `<small style="color:var(--ink);opacity:.8">${esc(x.nota)}</small>` : ''}<small>${esc(x.cat)}${x.t === 'v' && x.qty ? ' · ' + x.qty + ' ' + esc(unidad(x.cat)) + (x.res ? ' ' + esc(x.res) : '') + (x.pu ? ' × ' + money(x.pu) : '') : x.res ? ' · ' + esc(x.res) : ''}${x.t === 'v' && x.cli && !x.fiado ? ' · ' + esc(x.cli) : ''}${x.ubi ? ' · ' + esc(x.ubi) : ''}${x.t === 'g' && x.qty ? ' · ' + x.qty + ' ' + esc(x.un || '') + (x.pu ? ' × ' + money(x.pu) : '') : ''}${x.t === 'g' && x.lin && x.lin !== 'General' ? ' · para ' + esc(x.lin) : ''}${x.t === 'g' && famOf(x.cat) ? ' · familia' : ''}${x.fiado ? (x.cob ? ' · fiado, cobrado' : ' · fiado' + (x.cli ? ' a ' + esc(x.cli) : '') + ', por cobrar') : ''}</small></div><span class="a ${x.t}">${x.t === 'v' ? '+' : '−'}${money(x.m)}</span><button class="ic" data-ed="${x.id}" aria-label="Editar">${PEN}</button></div>`;
function vHoy() {
  const c = cfg(), t = today(), T = totals(inDay(t)), M = totals(inMonth(t.slice(0, 7))), pend = pendientes(), r = racha();
  const cats = tipo === 'v' ? c.catsV : c.catsG.map(k => k.n); if (!cats.includes(selCat)) selCat = cats[0];
  const meta = +c.meta || 0, mp = meta ? Math.min(100, M.v / meta * 100) : 0;
  return `<div class="hero"><div class="kpis">
    <div class="kpi"><span>Ventas hoy</span><b>${money(T.v)}</b></div>
    <div class="kpi"><span>Gastos hoy</span><b>${money(T.g)}</b></div>
    <div class="kpi${T.queda < 0 ? ' neg' : ''}"><span>Te queda hoy</span><b>${money(T.queda)}</b></div></div>
    <p style="margin:10px 2px 0;font-size:14px;color:#cfe6dc">Este mes: ventas <b style="color:#fff">${money(M.v)}</b> · gastos <b style="color:#fff">${money(M.g)}</b> · te queda <b style="color:${M.queda < 0 ? '#ffb3a7' : '#fff'}">${money(M.queda)}</b></p>
    ${meta ? `<div style="margin-top:8px"><div style="display:flex;justify-content:space-between;font-size:13px;color:#cfe6dc"><span>Meta de ventas del mes</span><span>${Math.round(mp)}% de ${money(meta)}</span></div><div style="height:8px;border-radius:4px;background:rgb(255 255 255/.15);margin-top:4px"><div style="height:100%;width:${mp}%;border-radius:4px;background:#e6f5c8"></div></div></div>` : ''}
    ${pend.length ? `<p style="margin:8px 2px 0;font-size:14px;color:#ffd7cf">Te deben <b>${money(sum(pend))}</b> en ${pend.length} fiado${pend.length > 1 ? 's' : ''}. <button class="chip" data-go="fiados" style="min-height:32px;padding:4px 10px;background:transparent;color:#fff;border-color:rgb(255 255 255/.4)">Ver</button></p>` : ''}
  </div>
  ${permBanner}
  <div class="card"><div class="seg"><button class="${tipo === 'v' ? 'on v' : ''}" data-tipo="v">+ Venta</button><button class="${tipo === 'g' ? 'on g' : ''}" data-tipo="g">− Gasto</button></div>
    <input id="amt" class="amt" inputmode="decimal" placeholder="$0.00" autocomplete="off" style="margin-top:10px">
    <div class="chips">${cats.map(k => `<button class="chip${k === selCat ? ' on' : ''}" data-cat="${esc(k)}">${esc(k)}</button>`).join('')}</div>
    ${tipo === 'v' ? `<div id="vx">${ventaExtra()}</div>` : gastoExtra() + ((lineas().length > 1 || lineas()[0] !== 'Ventas') ? `<div style="font-size:14px;color:var(--mut)">¿Para qué producto fue este gasto?</div><div class="chips" style="margin-top:6px">${['General', ...lineas()].map(l => `<button class="chip${l === selLin ? ' on' : ''}" data-lin="${esc(l)}">${esc(l)}</button>`).join('')}</div>` : '')}
    <div class="row"><input id="desc" placeholder="${tipo === 'v' ? 'Título (ej.: 3 m³ hormigón losa)' : 'Título del gasto (ej.: Diésel mixer)'}" autocomplete="off"><input id="fecha" type="date" value="${t}" max="${t}" style="flex:0 1 165px"></div>
    <textarea id="nota" placeholder="Descripción (opcional): para qué fue, a quién, número de factura…" style="margin-top:8px;min-height:64px"></textarea>
    ${tipo === 'v' ? `<div class="row" style="margin-top:8px"><label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" id="fiado" style="width:22px;min-height:22px;height:22px"> Es fiado (me deben)</label></div>` : ''}
    <button class="btn w ${tipo}" id="save" style="margin-top:10px">Guardar ${tipo === 'v' ? 'venta' : 'gasto'}</button></div>
  <div class="card"><b>Dicta o escribe todo junto</b><div class="row" style="margin-top:8px"><input id="qk" placeholder="vendí 150, gasté 20 en diésel y 6 de almuerzo" autocomplete="off"><button class="mic" data-mic="qk" aria-label="Dictar">${MIC}</button></div><div class="hint" id="qkP">Entiendo ventas, gastos, «ayer» y «fiado».</div><button class="btn w alt" id="qkB" style="margin-top:8px">Registrar todo</button></div>
  <h2>Movimientos de hoy${r > 1 ? `<small>Llevas ${r} días seguidos registrando</small>` : ''}</h2>
  ${inDay(t).length ? inDay(t).sort((a, b) => b.ts - a.ts).map(movRow).join('') : '<p class="empty">Todavía no registras nada hoy. Empieza con la primera venta o gasto.</p>'}`;
}
function vMov() {
  const [y, m] = mMonth.split('-').map(Number), q = strip(mQ);
  let L = mFil === 'fiados' ? movs().filter(x => x.t === 'v' && x.fiado) : mMode === 'rango' ? movs().filter(x => x.d >= rFrom && x.d <= rTo) : inMonth(mMonth);
  if (mFil === 'v' || mFil === 'g') L = L.filter(x => x.t === mFil);
  if (q) L = L.filter(x => strip(x.desc + ' ' + (x.nota || '') + ' ' + x.cat + ' ' + (x.cli || '')).includes(q));
  const head = `<div class="seg" style="margin-top:4px">${[['todo', 'Todo'], ['v', 'Ventas'], ['g', 'Gastos'], ['fiados', 'Me deben']].map(([k, l]) => `<button class="${mFil === k ? 'on' : ''}" data-fil="${k}">${l}</button>`).join('')}</div>
  ${mFil !== 'fiados' ? `<div class="chips" style="margin:10px 0 0"><button class="chip${mMode === 'mes' ? ' on' : ''}" data-mmode="mes">Por mes</button><button class="chip${mMode === 'rango' ? ' on' : ''}" data-mmode="rango">Por fechas</button></div>` : ''}
  ${mFil !== 'fiados' && mMode === 'rango' ? `<div class="row" style="margin:10px 0"><label style="flex:1 1 140px;font-size:13px;color:var(--mut)">Desde<input type="date" id="rF" value="${rFrom}"></label><label style="flex:1 1 140px;font-size:13px;color:var(--mut)">Hasta<input type="date" id="rT" value="${rTo}"></label></div>` : mFil !== 'fiados' ? `<div class="nav"><button class="ic" data-mm="-1" aria-label="Mes anterior">‹</button><b>${cap(new Date(y, m - 1, 1).toLocaleDateString('es-EC', { month: 'long', year: 'numeric' }))}</b><button class="ic" data-mm="1" aria-label="Mes siguiente">›</button></div>` : '<p class="hint" style="margin:12px 2px">Ventas a crédito. Toca «Cobrado» cuando te paguen.</p>'}
  <input id="mq" placeholder="Buscar (cliente, detalle, categoría)" value="${esc(mQ)}" autocomplete="off">`;
  if (mFil === 'fiados') {
    const P = L.filter(x => !x.cob), C = L.filter(x => x.cob).slice(-20);
    return head + `<h2>Por cobrar <small>${money(sum(P))}</small></h2>` + (P.length ? P.sort((a, b) => a.d.localeCompare(b.d)).map(x => `<div class="mv"><i class="v"></i><div class="d">${esc(x.cli || 'Sin nombre')}<small>${esc(fD(x.d))} · ${esc(x.desc)}</small></div><span class="a v">${money(x.m)}</span><button class="chip" data-cob="${x.id}">Cobrado</button></div>`).join('') : '<p class="empty">Nadie te debe. ¡Bien!</p>') + (C.length ? '<h2>Ya cobrados</h2>' + C.map(movRow).join('') : '');
  }
  const days = [...new Set(L.map(x => x.d))].sort(), acc = {}; let run = 0;
  days.forEach(d => { const T = totals(L.filter(x => x.d === d)); run += T.v - T.g; acc[d] = run; });
  const TT = totals(L);
  const resumenR = mMode === 'rango' || mFil === 'todo' ? `<div class="tot" style="margin-top:12px"><div><span>Ingresos</span><b class="pos">${money(TT.v)}</b></div><div><span>Egresos</span><b class="neg">${money(TT.g)}</b></div><div style="grid-column:1/-1"><span>Saldo del período</span><b class="${TT.v - TT.g < 0 ? 'neg' : 'pos'}">${money(TT.v - TT.g)}</b><small style="color:var(--mut)"> ${days.length} día${days.length === 1 ? '' : 's'} con movimientos</small></div></div>${mMode === 'rango' && L.length ? '<button class="btn alt w" id="csvR" style="margin-top:10px">Exportar estas fechas a Excel</button>' : ''}` : '';
  return head + resumenR + (days.length ? days.slice().reverse().map(d => { const D = L.filter(x => x.d === d), T = totals(D); return `<div class="dh"><span>${cap(fD(d, { weekday: 'long', day: 'numeric', month: mMode === 'rango' ? 'short' : undefined }))}</span><span><span class="pos">+${money(T.v)}</span> · <span class="neg">−${money(T.g)}</span></span></div><div class="hint" style="margin:0 0 2px;text-align:right">Saldo del día ${money(T.v - T.g)} · acumulado ${money(acc[d])}</div>` + D.sort((a, b) => b.ts - a.ts).map(movRow).join(''); }).join('') : '<p class="empty">No hay movimientos en estas fechas.</p>');
}
function period() {
  const d = pd(rDate);
  if (rp === 'dia') return { L: inDay(rDate), P: inDay(iso(addD(d, -1))), title: cap(fD(rDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), prevName: 'ayer' };
  if (rp === 'mes') { const ym = rDate.slice(0, 7), pm = iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)).slice(0, 7); return { L: inMonth(ym), P: inMonth(pm), title: cap(d.toLocaleDateString('es-EC', { month: 'long', year: 'numeric' })), prevName: 'el mes anterior' }; }
  const y = rDate.slice(0, 4); return { L: inYear(y), P: inYear(String(+y - 1)), title: 'Año ' + y, prevName: 'el año anterior' };
}
function chart() {
  const d = pd(rDate); let cols = [];
  if (rp === 'mes') { const n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), ym = rDate.slice(0, 7); for (let i = 1; i <= n; i++) { const L = inDay(ym + '-' + p(i)); cols.push({ l: (i === 1 || i % 5 === 0) ? String(i) : '', v: sum(L.filter(x => x.t === 'v')), g: sum(L.filter(x => x.t === 'g')) }); } }
  else if (rp === 'ano') { const y = rDate.slice(0, 4); for (let i = 0; i < 12; i++) { const L = inMonth(y + '-' + p(i + 1)); cols.push({ l: MESES[i][0], v: sum(L.filter(x => x.t === 'v')), g: sum(L.filter(x => x.t === 'g')) }); } }
  else { for (let i = 6; i >= 0; i--) { const s = iso(addD(d, -i)), L = inDay(s); cols.push({ l: fD(s, { weekday: 'narrow' }), v: sum(L.filter(x => x.t === 'v')), g: sum(L.filter(x => x.t === 'g')) }); } }
  const mx = Math.max(1, ...cols.flatMap(c => [c.v, c.g]));
  return `<div class="card"><b>${rp === 'mes' ? 'Ventas y gastos por día' : rp === 'ano' ? 'Ventas y gastos por mes' : 'Últimos 7 días'}</b><span class="hint" style="float:right;margin:0">máx. ${money(mx)}</span>
  <div class="chart" style="margin-top:10px">${cols.map(c => `<div class="col" title="Ventas ${money(c.v)} · Gastos ${money(c.g)}"><i style="height:${c.v / mx * 100}%"></i><i class="g" style="height:${c.g / mx * 100}%"></i></div>`).join('')}</div>
  <div class="xl">${cols.map(c => `<span>${c.l}</span>`).join('')}</div><div class="leg"><span><i></i>Ventas</span><span><i class="g"></i>Gastos</span></div></div>`;
}
function bars(L, t) {
  const by = {}; L.forEach(x => by[x.cat] = (by[x.cat] || 0) + x.m); const tot = sum(L);
  const E = Object.entries(by).sort((a, b) => b[1] - a[1]), mx = E.length ? E[0][1] : 1;
  return E.length ? E.map(([c, v]) => `<div class="bar"><span>${esc(c)}${t === 'g' && famOf(c) ? ' <small>familia</small>' : ''}</span><span class="t"><i class="${t}" style="width:${Math.max(2, v / mx * 100)}%"></i></span><span>${money(v)} <small>${Math.round(v / tot * 100)}%</small></span></div>`).join('') : '<p class="empty">Sin registros.</p>';
}

function porLinea(L) {
  const rows = lineas().map(l => { const V = L.filter(x => x.t === 'v' && x.cat === l), I = L.filter(x => x.t === 'g' && !famOf(x.cat) && x.lin === l); const v = sum(V), inv = sum(I), q = V.reduce((s, x) => s + (+x.qty || 0), 0); return { l, v, inv, u: v - inv, q }; });
  const gen = sum(L.filter(x => x.t === 'g' && !famOf(x.cat) && linOf(x) === 'General'));
  return { rows, gen };
}
function vLineas(L) {
  const { rows, gen } = porLinea(L); if (lineas().length === 1 && lineas()[0] === 'Ventas' && !rows[0].inv) return '';
  const tu = rows.reduce((s, r) => s + r.u, 0) - gen;
  const card = r => `<div class="card" style="margin:8px 0;padding:12px"><div class="row" style="justify-content:space-between"><b style="font-size:17px">${esc(r.l)}</b><b class="n ${r.u < 0 ? 'neg' : 'pos'}" style="font-size:20px">${money(r.u)}</b></div>
    <div class="bar" style="grid-template-columns:minmax(0,1fr) auto"><span>Vendido${r.q ? ` (${Math.round(r.q * 100) / 100} ${esc(unidad(r.l))})` : ''}</span><span class="pos">${money(r.v)}</span></div>
    <div class="bar" style="grid-template-columns:minmax(0,1fr) auto"><span>Invertido</span><span class="neg">${money(r.inv)}</span></div>
    ${(() => { const by = {}; L.filter(x => x.t === 'v' && x.cat === r.l && x.res).forEach(x => { const o = by[x.res] || (by[x.res] = { q: 0, v: 0 }); o.q += +x.qty || 0; o.v += x.m; }); const E = Object.entries(by); return E.length ? '<div style="margin:6px 0 2px;padding:6px 0 0;border-top:1px dashed var(--line)">' + E.sort((a, b) => b[1].v - a[1].v).map(([k, o]) => `<div class="bar" style="grid-template-columns:minmax(0,1fr) auto;margin:3px 0;font-size:13px"><span>${esc(k)}${o.q ? ' · ' + r2(o.q) + ' ' + esc(unidad(r.l)) : ''}</span><span>${money(o.v)}</span></div>`).join('') + '</div>' : ''; })()}
    <div class="hint" style="margin:2px 0 0">Margen ${r.v ? Math.round(r.u / r.v * 100) : 0}%${r.q ? ` · precio prom. ${money(r.v / r.q)} · costo ${money(r.inv / r.q)} · utilidad ${money(r.u / r.q)} por ${esc(unidad(r.l) || 'unidad')}` : ''}</div></div>`;
  let out = `<h2>Utilidad por producto</h2>` + rows.map(card).join('') + `<div class="tot" style="margin-top:8px"><div><span>Gastos generales del negocio</span><b class="neg">${money(gen)}</b></div><div><span>Utilidad total</span><b class="${tu < 0 ? 'neg' : 'pos'}">${money(tu)}</b></div></div>`;
  if (rp === 'mes') {
    if (!lineas().includes(tLin)) tLin = lineas()[0];
    const ym = rDate.slice(0, 7), n = new Date(+ym.slice(0, 4), +ym.slice(5) , 0).getDate(); let tr = '', tv = 0, ti = 0, tq = 0;
    for (let i = 1; i <= n; i++) { const d = ym + '-' + p(i), D = L.filter(x => x.d === d), V = D.filter(x => x.t === 'v' && x.cat === tLin), I = D.filter(x => x.t === 'g' && !famOf(x.cat) && x.lin === tLin); const v = sum(V), inv = sum(I), q = V.reduce((s, x) => s + (+x.qty || 0), 0); if (!v && !inv) continue; tv += v; ti += inv; tq += q; tr += `<tr><td>${pd(d).getDate()} ${fD(d, { weekday: 'short' })}</td><td>${q ? Math.round(q * 100) / 100 : ''}</td><td>${money(v)}</td><td>${money(inv)}</td><td class="${v - inv < 0 ? 'neg' : 'pos'}">${money(v - inv)}</td></tr>`; }
    out += `<h2>Tabla día por día</h2><div class="chips">${lineas().map(l => `<button class="chip${l === tLin ? ' on' : ''}" data-tlin="${esc(l)}">${esc(l)}</button>`).join('')}</div>
    <div class="scroll"><table class="tb"><thead><tr><th>Día</th><th>Cant.</th><th>Vendido</th><th>Invertido</th><th>Utilidad</th></tr></thead><tbody>${tr || '<tr><td colspan="5" style="color:var(--mut)">Sin movimientos de este producto en el mes.</td></tr>'}</tbody>${tr ? `<tfoot><tr><td>Total</td><td>${tq ? Math.round(tq * 100) / 100 : ''}</td><td>${money(tv)}</td><td>${money(ti)}</td><td>${money(tv - ti)}</td></tr></tfoot>` : ''}</table></div>
    ${tr ? '<button class="btn alt w" id="csvLin" style="margin-top:8px">Exportar tabla a Excel</button>' : ''}`;
  }
  return out;
}
function vRep() {
  const { L, P, title, prevName } = period(), T = totals(L), Q = totals(P), dv = pct(T.v, Q.v), dg = pct(T.g, Q.g);
  const cmp = (x, good) => x === null ? '' : `<small style="color:${(x >= 0) === good ? 'var(--v)' : 'var(--g)'}"> ${x >= 0 ? '▲' : '▼'} ${Math.abs(x)}% vs ${prevName}</small>`;
  return `<div class="seg">${[['dia', 'Día'], ['mes', 'Mes'], ['ano', 'Año']].map(([k, l]) => `<button class="${rp === k ? 'on' : ''}" data-rp="${k}">${l}</button>`).join('')}</div>
  <div class="nav"><button class="ic" data-rn="-1" aria-label="Anterior">‹</button><b>${esc(title)}</b><button class="ic" data-rn="1" aria-label="Siguiente">›</button></div>
  <div class="tot"><div><span>Ventas</span><b class="pos">${money(T.v)}</b>${cmp(dv, true)}</div><div><span>Gastos</span><b class="neg">${money(T.g)}</b>${cmp(dg, false)}</div>
  <div><span>Ganancia del negocio</span><b class="${T.util < 0 ? 'neg' : ''}">${money(T.util)}</b><small style="color:var(--mut)"> ${T.v ? Math.round(T.util / T.v * 100) + '% de las ventas' : ''}</small></div>
  <div><span>Te queda (después de familia)</span><b class="${T.queda < 0 ? 'neg' : 'pos'}">${money(T.queda)}</b><small style="color:var(--mut)"> familia: ${money(T.gc)}</small></div></div>
  ${vLineas(L)}
  ${chart()}
  <h2>¿En qué se fue el dinero?</h2>${bars(L.filter(x => x.t === 'g'), 'g')}
  ${T.gn || T.gc ? `<p class="hint">Negocio: <b>${money(T.gn)}</b> · Familia: <b>${money(T.gc)}</b></p>` : ''}
  <h2>¿De dónde vino?</h2>${bars(L.filter(x => x.t === 'v'), 'v')}
  <div class="row" style="margin:18px 0"><button class="btn v" id="shr">Enviar resumen (WhatsApp)</button><button class="btn alt" id="csv">Exportar a Excel</button></div>`;
}
function resumen() {
  const { L, title } = period(), T = totals(L), c = cfg(), by = {};
  L.filter(x => x.t === 'g').forEach(x => by[x.cat] = (by[x.cat] || 0) + x.m);
  return `${c.negocio || 'Mi negocio'} — ${title}\nVentas: ${money(T.v)}\nGastos: ${money(T.g)}\n` + Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  • ${k}: ${money(v)}`).join('\n') + `\nGanancia del negocio: ${money(T.util)}\nTe queda: ${money(T.queda)}\n\nHecho con ContDólar`;
}
function vAj() {
  const c = cfg();
  return `<h2>Ajustes</h2><div class="set">
  <label><span>Nombre del negocio</span><input data-cf="negocio" value="${esc(c.negocio)}" placeholder="Mi negocio"></label>
  <label><span>Meta de ventas del mes ($)</span><input data-cf="meta" type="number" inputmode="decimal" min="0" value="${esc(c.meta || '')}" placeholder="Opcional"></label>
  <label><span>Recordatorio nocturno para registrar el día</span><select data-cf="rec"><option value="1"${c.rec ? ' selected' : ''}>Activado</option><option value="0"${c.rec ? '' : ' selected'}>Apagado</option></select></label>
  <label><span>Hora del recordatorio</span><input data-cf="recH" type="time" value="${esc(c.recH)}"></label></div>
  <h2>Categorías de gastos</h2><p class="hint" style="margin-top:0">Toca una categoría para marcarla como <b>negocio</b> o <b>familia</b>.</p>
  <div>${c.catsG.map((k, i) => `<span class="tag"><button class="chip" data-fam="${i}" style="min-height:30px;padding:2px 10px;border:0;background:none">${esc(k.n)} · <b>${k.f === 'c' ? 'familia' : 'negocio'}</b></button><button class="x" data-delg="${i}" aria-label="Quitar ${esc(k.n)}">×</button></span>`).join('')}</div>
  <div class="row" style="margin-top:8px"><input id="ncg" placeholder="Nueva categoría de gasto"><button class="btn alt" id="addg">Añadir</button></div>
  <h2>Productos o líneas de venta</h2><p class="hint" style="margin-top:0">Cada producto lleva su propia utilidad: lo vendido menos lo invertido en él. Pon la unidad para ver precio y costo por unidad.</p>
  ${c.catsV.map((k, i) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><b style="flex:1">${esc(k)}</b><input data-unit="${esc(k)}" value="${esc(unidad(k))}" placeholder="Unidad (m³, unid…)" style="flex:0 1 150px">${c.catsV.length > 1 ? `<button class="ic" data-delv="${i}" aria-label="Quitar ${esc(k)}">×</button>` : ''}</div><div style="padding:4px 0 10px 12px;border-left:3px solid var(--line);margin:4px 0 6px">${(c.precios && c.precios[k] || []).map((x, j) => `<div class="row" style="margin:4px 0;flex-wrap:nowrap"><input data-pl="${esc(k)}" data-pn="${j}" data-pk="n" value="${esc(x.n)}" placeholder="Tipo (ej.: f'c 210)"><input data-pl="${esc(k)}" data-pn="${j}" data-pk="p" inputmode="decimal" value="${x.p ?? ''}" placeholder="$ precio" style="flex:0 0 100px"><button class="ic" data-delp="${esc(k)}" data-j="${j}" aria-label="Quitar precio">×</button></div>`).join('')}<button class="chip" data-addp="${esc(k)}">+ Agregar precio${esVol(k) ? ' (resistencia)' : ''}</button></div>`).join('')}
  <div class="row" style="margin-top:8px"><input id="ncv" placeholder="Ej.: Hormigón, Bloques, Materiales pétreos"><button class="btn alt" id="addv">Añadir</button></div>
  <h2>Respaldo</h2><p class="hint" style="margin-top:0">Tus datos viven solo en este teléfono. Haz un respaldo seguido y guárdalo en Drive o WhatsApp.</p>
  <div class="row"><button class="btn alt" id="bk">Crear respaldo</button><label class="btn alt" style="display:inline-grid;place-items:center">Restaurar<input type="file" id="rs" accept=".json,application/json,text/plain" hidden></label><button class="btn alt" id="all">Exportar todo a Excel</button></div>
  <h2>Zona delicada</h2><button class="btn alt" id="wipe" style="color:var(--g)">Borrar todos los datos</button>
  <p class="hint" style="margin:18px 0">ContDólar funciona sin internet y sin cuenta. Nadie más ve tus números.</p>`;
}
let permBanner = '';
function render() {
  const a = $('#app'), f = document.activeElement && document.activeElement.id, el = f && document.getElementById(f), val = el && el.value;
  a.innerHTML = view === 'hoy' ? vHoy() : view === 'mov' ? vMov() : view === 'rep' ? vRep() : view === 'per' ? vPer() : vAj();
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  $('#neg').textContent = cfg().negocio || 'Tu contabilidad diaria';
  if (['amt', 'desc', 'nota', 'qk', 'mq', 'cli', 'cq', 'qty', 'ncv', 'ubi', 'pu', 'mL', 'mA', 'mE', 'gq', 'gu', 'gp'].includes(f) || (el && el.dataset && (el.dataset.unit || el.dataset.pl))) { const n = document.getElementById(f); if (n) { n.value = val; n.focus(); } }
}


/* ---------- Personal: empleados, asistencia y rol de pagos ---------- */
const emps = () => [...items.values()].filter(x => x.k === 'e').sort((a, b) => a.n.localeCompare(b.n));
const activos = () => emps().filter(e => e.activo !== false);
const FREQ = { sem: 'Semanal', quin: 'Quincenal', mes: 'Mensual' };
const DSEM = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
function rango(freq, ds) {
  const d = pd(ds), y = d.getFullYear(), m = d.getMonth();
  if (freq === 'sem') { const a = addD(d, -((d.getDay() + 6) % 7)); return [iso(a), iso(addD(a, 6))]; }
  if (freq === 'quin') return d.getDate() <= 15 ? [iso(new Date(y, m, 1)), iso(new Date(y, m, 15))] : [iso(new Date(y, m, 16)), iso(new Date(y, m + 1, 0))];
  return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
}
const diasEntre = (a, b) => { const o = []; for (let d = pd(a); iso(d) <= b; d = addD(d, 1)) o.push(iso(d)); return o; };
const asisDe = (d, id) => ((items.get('as-' + d) || {}).r || {})[id];
function setAsis(d, id, patch) {
  const doc = items.get('as-' + d) || { k: 'a', id: 'as-' + d, d, r: {} };
  const r = { ...doc.r, [id]: { w: 0, hx: 0, al: 0, vi: 0, ...(doc.r[id] || {}), ...patch } };
  put({ ...doc, r });
}
function rol(e, a, b) {
  let dias = 0, hx = 0, al = 0, vi = 0; const marks = [];
  for (const d of diasEntre(a, b)) { const r = asisDe(d, e.id); marks.push({ d, w: r && r.w }); if (!r) continue; if (r.w) dias++; hx += +r.hx || 0; if (r.al) al++; vi += +r.vi || 0; }
  const sue = dias * (+e.dia || 0), hxv = hx * (+e.hx || 0), alv = al * (+e.alm || 0);
  return { dias, hx, al, vi, sue, hxv, alv, total: sue + hxv + alv + vi, marks };
}
const pagoDe = (e, a, b) => [...items.values()].find(x => x.k === 'p' && x.emp === e.id && x.desde === a && x.hasta === b);
const fR = (a, b) => `${pd(a).getDate()} ${fD(a, { month: 'short' })} – ${pd(b).getDate()} ${fD(b, { month: 'short', year: 'numeric' })}`;
let pSub = 'cli', pDay = today(), pRef = today(), pFreq = 'sem';
const STEP = (id, v) => `<span style="display:inline-flex;align-items:center;gap:4px"><button class="ic" data-hx="${id}" data-dv="-1" aria-label="Menos horas extra">−</button><b style="min-width:2ch;text-align:center">${v}</b><button class="ic" data-hx="${id}" data-dv="1" aria-label="Más horas extra">+</button></span>`;
function vPer() {
  const head = `<div class="seg" style="font-size:14px">${[['cli', 'Clientes'], ['asis', 'Asistencia'], ['rol', 'Rol pagos'], ['emp', 'Empleados']].map(([k, l]) => `<button class="${pSub === k ? 'on' : ''}" data-psub="${k}" style="padding:0 2px">${l}</button>`).join('')}</div>`;
  if (pSub === 'cli') return head + vClientes();
  const E = activos();
  if (pSub === 'emp' || !emps().length) {
    return head + `<h2>Empleados <small>${E.length} activo${E.length === 1 ? '' : 's'}</small></h2>` + (emps().length ? emps().map(e => `<div class="mv" style="grid-template-columns:minmax(0,1fr) auto"><div class="d">${esc(e.n)}${e.activo === false ? ' <small style="display:inline">(inactivo)</small>' : ''}<small>${(() => { const ym = today().slice(0, 7), R = rol(e, ym + '-01', today()), P = [...items.values()].filter(x => x.k === 'p' && x.emp === e.id && x.d.startsWith(today().slice(0, 4))); return `Este mes: <b>${R.dias} día${R.dias === 1 ? '' : 's'}</b>, ${R.hx} h extra · pagado en el año ${money(sum(P.map(x => ({ m: x.total }))))}<br>`; })()}${e.tel ? esc(e.tel) + ' · ' : ''}${esc(e.cargo || 'Sin cargo')} · ${FREQ[e.freq || 'sem']} · día ${money(+e.dia || 0)} · h. extra ${money(+e.hx || 0)} · almuerzo ${money(+e.alm || 0)}</small></div><button class="ic" data-eed="${e.id}" aria-label="Editar ${esc(e.n)}">${PEN}</button></div>`).join('') : '<p class="empty">Agrega a tus trabajadores con su valor por día, hora extra y almuerzo. Luego marcas la asistencia cada día y la app arma el rol de pagos.</p>') + `<button class="btn w" id="addEmp" style="margin-top:12px">+ Agregar empleado</button>`;
  }
  if (pSub === 'asis') {
    const wd = pd(pDay).getDay(), fin = wd === 0 || wd === 6;
    return head + `<div class="nav"><button class="ic" data-pday="-1" aria-label="Día anterior">‹</button><b>${cap(fD(pDay, { weekday: 'long', day: 'numeric', month: 'short' }))}</b><button class="ic" data-pday="1" aria-label="Día siguiente">›</button></div>
    ${fin ? '<p class="hint" style="margin:-4px 2px 8px">Fin de semana: marca solo a quien vino a trabajar.</p>' : ''}
    <div class="row" style="margin-bottom:6px"><button class="btn alt" id="allPres" style="flex:1">Todos trabajaron</button><button class="btn alt" id="allAlm" style="flex:1">Almuerzo a todos</button></div>
    ${E.map(e => { const r = asisDe(pDay, e.id) || {}; return `<div class="card" style="margin:8px 0;padding:12px"><div class="row" style="justify-content:space-between"><div><b>${esc(e.n)}</b><div class="hint" style="margin:0">${esc(e.cargo || '')}</div></div><button class="chip${r.w ? ' on' : ''}" data-aw="${e.id}" style="min-width:110px">${r.w ? '✓ Trabajó' : 'No trabajó'}</button></div>
      <div class="row" style="margin-top:10px;justify-content:space-between"><span style="font-size:14px">Horas extra</span>${STEP(e.id, +r.hx || 0)}</div>
      <div class="row" style="margin-top:8px;justify-content:space-between"><button class="chip${r.al ? ' on' : ''}" data-aal="${e.id}">${r.al ? '✓ ' : ''}Almuerzo ${money(+e.alm || 0)}</button><label style="display:flex;align-items:center;gap:6px;font-size:14px">Viático $<input data-avi="${e.id}" inputmode="decimal" value="${r.vi || ''}" placeholder="0" style="width:90px;min-height:40px;padding:6px 8px"></label></div></div>`; }).join('')}`;
  }
  const L = E.filter(e => (e.freq || 'sem') === pFreq), [a, b] = rango(pFreq, pRef);
  let tot = 0;
  const cards = L.map(e => { const R = rol(e, a, b), pg = pagoDe(e, a, b); tot += R.total; return `<div class="card" style="padding:12px">
    <div class="row" style="justify-content:space-between"><b style="font-size:17px">${esc(e.n)}</b><b class="n" style="font-size:20px">${money(R.total)}</b></div>
    <div style="display:flex;gap:3px;margin:8px 0;flex-wrap:wrap">${R.marks.map(m => `<span title="${m.d}" style="width:${pFreq === 'mes' ? 18 : 30}px;text-align:center;font-size:11px;color:var(--mut)">${pFreq === 'sem' ? DSEM[pd(m.d).getDay()] : pd(m.d).getDate()}<i style="display:block;height:${pFreq === 'mes' ? 14 : 20}px;border-radius:4px;margin-top:2px;background:${m.w ? 'var(--vbar)' : 'var(--line)'}"></i></span>`).join('')}</div>
    <div class="bar" style="grid-template-columns:minmax(0,1fr) auto"><span>Días trabajados: ${R.dias} × ${money(+e.dia || 0)}</span><span>${money(R.sue)}</span></div>
    <div class="bar" style="grid-template-columns:minmax(0,1fr) auto"><span>Horas extra: ${R.hx} × ${money(+e.hx || 0)}</span><span>${money(R.hxv)}</span></div>
    <div class="bar" style="grid-template-columns:minmax(0,1fr) auto"><span>Almuerzos: ${R.al} × ${money(+e.alm || 0)}</span><span>${money(R.alv)}</span></div>
    <div class="bar" style="grid-template-columns:minmax(0,1fr) auto"><span>Viáticos</span><span>${money(R.vi)}</span></div>
    <div class="row" style="margin-top:8px">${pg ? `<span class="hint" style="margin:0;flex:1">✓ Pagado el ${esc(fD(pg.d))} (${money(pg.total)})</span><button class="btn alt" data-undo="${pg.id}">Deshacer</button>` : `<button class="btn v" data-pay="${e.id}" style="flex:1"${R.total ? '' : ' disabled'}>Registrar pago</button>`}<button class="btn alt" data-rolw="${e.id}">WhatsApp</button></div></div>`; }).join('');
  return head + `<div class="seg" style="margin-top:10px">${Object.entries(FREQ).map(([k, l]) => `<button class="${pFreq === k ? 'on' : ''}" data-pfreq="${k}">${l}</button>`).join('')}</div>
  <div class="nav"><button class="ic" data-pn="-1" aria-label="Período anterior">‹</button><b style="font-size:16px">${fR(a, b)}</b><button class="ic" data-pn="1" aria-label="Período siguiente">›</button></div>
  ${L.length ? `<div class="tot"><div style="grid-column:1/-1"><span>Total a pagar en este período (${L.length} empleado${L.length === 1 ? '' : 's'})</span><b>${money(tot)}</b></div></div>` + cards + '<button class="btn alt w" id="csvRol" style="margin:6px 0 14px">Exportar rol a Excel</button>' : `<p class="empty">No hay empleados con pago ${FREQ[pFreq].toLowerCase()}. Cambia la forma de pago en la pestaña Empleados.</p>`}`;
}
function openEmp(id) {
  const e = items.get(id) || { k: 'e', id: 'e' + nid(), n: '', cargo: '', freq: 'sem', dia: '', hx: '', alm: '', activo: true }, nuevo = !items.get(id);
  sheet(`<h3>${nuevo ? 'Nuevo empleado' : 'Editar empleado'}</h3><div class="set">
  <label><span>Nombre</span><input id="pN" value="${esc(e.n)}" placeholder="Ej.: Juan Pérez"></label>
  <label><span>Cargo</span><input id="pC" value="${esc(e.cargo || '')}" placeholder="Albañil, chofer…"></label>
  <label><span>Cédula</span><input id="pCe" value="${esc(e.ced || '')}"></label>
  <label><span>Teléfono</span><input id="pT" inputmode="tel" value="${esc(e.tel || '')}"></label>
  <label><span>Fecha de ingreso</span><input id="pI" type="date" value="${esc(e.ing || '')}"></label>
  <label><span>Pago</span><select id="pF">${Object.entries(FREQ).map(([k, l]) => `<option value="${k}"${(e.freq || 'sem') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
  <label><span>Valor por día ($)</span><input id="pD" inputmode="decimal" value="${e.dia}" placeholder="Ej.: 25"></label>
  <label><span>Valor hora extra ($)</span><input id="pH" inputmode="decimal" value="${e.hx}" placeholder="Ej.: 4"></label>
  <label><span>Almuerzo por día ($)</span><input id="pA" inputmode="decimal" value="${e.alm}" placeholder="Ej.: 3"></label>
  ${nuevo ? '' : `<label><span>Estado</span><select id="pS"><option value="1">Activo</option><option value="0"${e.activo === false ? ' selected' : ''}>Ya no trabaja</option></select></label>`}</div>
  ${nuevo ? '' : (() => { const P = [...items.values()].filter(x => x.k === 'p' && x.emp === e.id).sort((a, b) => b.desde.localeCompare(a.desde)); return P.length ? '<h2 style="font-size:18px">Pagos realizados</h2>' + P.slice(0, 24).map(x => `<div class="bar" style="grid-template-columns:minmax(0,1fr) auto;font-size:14px"><span>${esc(fR(x.desde, x.hasta))}</span><span>${money(x.total)}</span></div>`).join('') : ''; })()}
  <div class="row" style="margin-top:16px"><button class="btn" id="pG">Guardar</button><button class="btn alt" id="pX">Cancelar</button>${nuevo ? '' : '<button class="btn alt" id="pB" style="color:var(--g);margin-left:auto">Borrar</button>'}</div>`);
  const num = v => Math.max(0, parseFloat(String(v).replace(',', '.')) || 0);
  $('#pG').onclick = () => { const n = $('#pN').value.trim(); if (!n) { toast('Escribe el nombre'); return; } put({ ...e, n, cargo: $('#pC').value.trim(), ced: $('#pCe').value.trim(), tel: $('#pT').value.trim(), ing: $('#pI').value, freq: $('#pF').value, dia: num($('#pD').value), hx: num($('#pH').value), alm: num($('#pA').value), activo: $('#pS') ? $('#pS').value === '1' : true }); close(); toast(nuevo ? 'Empleado agregado' : 'Guardado'); };
  $('#pX').onclick = close;
  if ($('#pB')) $('#pB').onclick = () => { sheet(`<h3>¿Borrar a ${esc(e.n)}?</h3><p>Se borra de la lista. Si solo dejó de trabajar, mejor márcalo como «Ya no trabaja» para conservar su historial.</p><div class="row"><button class="btn g" id="y">Borrar</button><button class="btn alt" id="n">Cancelar</button></div>`); $('#y').onclick = () => { del(e.id); close(); }; $('#n').onclick = () => openEmp(id); };
}
function pagar(id) {
  const e = items.get(id); if (!e) return; const [a, b] = rango(e.freq || 'sem', pRef), R = rol(e, a, b), c = cfg();
  if (!c.catsG.some(k => k.n === 'Alimentación personal') && R.alv) items.set('cfg', { ...c, catsG: [...c.catsG, { n: 'Alimentación personal', f: 'n' }] });
  const nota = `${fR(a, b)}: ${R.dias} días, ${R.hx} h extra, ${R.al} almuerzos`, refs = [], ts = Date.now();
  const add = (m, cat, desc) => { if (!m) return; const mid = 'm' + nid() + refs.length; refs.push(mid); items.set(mid, { k: 'm', id: mid, ts: ts + refs.length, t: 'g', m: Math.round(m * 100) / 100, cat, desc, nota, d: today() }); };
  add(R.sue + R.hxv, 'Empleados', 'Pago ' + e.n);
  add(R.alv, 'Alimentación personal', 'Almuerzos ' + e.n);
  add(R.vi, 'Viáticos', 'Viáticos ' + e.n);
  const pid = 'p' + nid(); items.set(pid, { k: 'p', id: pid, emp: e.id, desde: a, hasta: b, total: R.total, d: today(), refs });
  keep(); render(); toast('Pago de ' + money(R.total) + ' registrado en gastos');
}
const rolTxt = (e, a, b) => { const R = rol(e, a, b); return `${cfg().negocio || ''}\nRol de pagos — ${e.n}\nPeríodo: ${fR(a, b)}\n\nDías trabajados: ${R.dias} × ${money(+e.dia || 0)} = ${money(R.sue)}\nHoras extra: ${R.hx} × ${money(+e.hx || 0)} = ${money(R.hxv)}\nAlmuerzos: ${R.al} × ${money(+e.alm || 0)} = ${money(R.alv)}\nViáticos: ${money(R.vi)}\n\nTOTAL A PAGAR: ${money(R.total)}`.trim(); };


/* ---------- Clientes y obras ---------- */
const kc = n => strip(n || '').replace(/\s+/g, ' ').trim();
function clientes() {
  const M = new Map();
  [...items.values()].filter(x => x.k === 'cl').forEach(c => M.set(kc(c.n), { ...c, V: [] }));
  movs().filter(x => x.t === 'v' && x.cli).forEach(x => { const k = kc(x.cli); if (!M.has(k)) M.set(k, { k: 'cl', id: '', n: x.cli, V: [] }); M.get(k).V.push(x); });
  return [...M.values()].map(c => ({ ...c, tot: sum(c.V), deb: sum(c.V.filter(x => x.fiado && !x.cob)), last: c.V.map(x => x.d).sort().pop() || '' })).sort((a, b) => (b.last || '').localeCompare(a.last || '') || a.n.localeCompare(b.n));
}
function obrasDe(c) { const O = {}; c.V.forEach(x => { const u = x.ubi || 'Sin ubicación'; const o = O[u] || (O[u] = { u, V: [], q: {} }); o.V.push(x); if (x.qty) o.q[unidad(x.cat) || 'unid'] = (o.q[unidad(x.cat) || 'unid'] || 0) + +x.qty; }); return Object.values(O).sort((a, b) => b.V.map(x => x.d).sort().pop().localeCompare(a.V.map(x => x.d).sort().pop())); }
let cQ = '';
function vClientes() {
  const q = strip(cQ), C = clientes().filter(c => !q || strip(c.n + ' ' + (c.tel || '') + ' ' + c.V.map(x => x.ubi || '').join(' ')).includes(q));
  return `<input id="cq" placeholder="Buscar cliente u obra" value="${esc(cQ)}" style="margin-top:12px" autocomplete="off">
  <h2>Clientes <small>${C.length}</small></h2>
  ${C.length ? C.map(c => `<div class="mv" style="grid-template-columns:minmax(0,1fr) auto auto"><div class="d">${esc(c.n)}<small>${c.V.length} compra${c.V.length === 1 ? '' : 's'} · ${obrasDe(c).filter(o => o.u !== 'Sin ubicación').length} obra(s)${c.last ? ' · última ' + esc(fD(c.last)) : ''}${c.deb ? ` · <b style="color:var(--g)">debe ${money(c.deb)}</b>` : ''}</small></div><span class="a v">${money(c.tot)}</span><button class="ic" data-cli="${esc(c.n)}" aria-label="Ver ${esc(c.n)}">›</button></div>`).join('') : '<p class="empty">Los clientes aparecen solos cuando registras una venta con su nombre. También puedes agregarlos a mano.</p>'}
  <button class="btn w" id="addCli" style="margin-top:12px">+ Nuevo cliente</button>`;
}
function openCli(name) {
  const c = clientes().find(x => kc(x.n) === kc(name)) || { k: 'cl', id: '', n: name || '', V: [], tot: 0, deb: 0 }, O = obrasDe(c);
  const tel = String(c.tel || '').replace(/\D/g, ''), wa = tel ? 'https://wa.me/' + (tel.startsWith('0') ? '593' + tel.slice(1) : tel) : '';
  sheet(`<h3>${c.n ? esc(c.n) : 'Nuevo cliente'}</h3>${c.V.length ? `<p>Total comprado <b style="color:var(--v)">${money(c.tot)}</b>${c.deb ? ` · debe <b style="color:var(--g)">${money(c.deb)}</b>` : ''}</p>` : ''}
  <div class="set"><label><span>Nombre</span><input id="cN" value="${esc(c.n)}"></label><label><span>Teléfono</span><input id="cT" inputmode="tel" value="${esc(c.tel || '')}" placeholder="09…"></label><label><span>Cédula / RUC</span><input id="cR" value="${esc(c.ruc || '')}"></label><label><span>Dirección</span><input id="cD" value="${esc(c.dir || '')}"></label></div>
  <textarea id="cNo" placeholder="Notas (cómo paga, referencias…)" style="margin-top:8px;min-height:60px">${esc(c.notas || '')}</textarea>
  <div class="row" style="margin:12px 0"><button class="btn" id="cG">Guardar</button>${wa ? `<a class="btn alt" style="text-decoration:none;display:inline-grid;place-items:center" href="${wa}">WhatsApp</a>` : ''}<button class="btn alt" id="cX">Cerrar</button></div>
  ${O.length ? '<h2 style="margin-top:8px">Obras</h2>' + O.map(o => `<div class="card" style="margin:8px 0;padding:10px 12px"><b>${esc(o.u)}</b><div class="hint" style="margin:2px 0 6px">${Object.entries(o.q).map(([u, v]) => r2(v) + ' ' + esc(u)).join(' · ')}${Object.keys(o.q).length ? ' · ' : ''}${money(sum(o.V))}</div>${o.V.sort((a, b) => b.d.localeCompare(a.d)).map(x => `<div class="bar" style="grid-template-columns:minmax(0,1fr) auto;font-size:13px;margin:3px 0"><span>${esc(fD(x.d))} · ${esc(x.cat)}${x.qty ? ' ' + x.qty + ' ' + esc(unidad(x.cat)) : ''}${x.res ? ' ' + esc(x.res) : ''}${x.fiado && !x.cob ? ' · <b style="color:var(--g)">debe</b>' : ''}</span><span>${money(x.m)}</span></div>`).join('')}</div>`).join('') : ''}`);
  $('#cG').onclick = () => { const n = $('#cN').value.trim(); if (!n) { toast('Escribe el nombre'); return; }
    if (c.n && kc(c.n) !== kc(n)) c.V.forEach(x => items.set(x.id, { ...x, cli: n }));
    const id = c.id || 'cl' + nid(); items.set(id, { k: 'cl', id, n, tel: $('#cT').value.trim(), ruc: $('#cR').value.trim(), dir: $('#cD').value.trim(), notas: $('#cNo').value.trim() }); keep(); close(); render(); toast('Cliente guardado'); };
  $('#cX').onclick = close;
}

/* ---------- Hojas ---------- */
function sheet(h) { $('#sh').innerHTML = h; $('#ov').hidden = false; }
function close() { $('#ov').hidden = true; $('#sh').innerHTML = ''; }
$('#ov').addEventListener('click', e => { if (e.target.id === 'ov') close(); });
function openEdit(id) {
  const x = items.get(id); if (!x) return; const c = cfg(), cats = x.t === 'v' ? c.catsV : c.catsG.map(k => k.n);
  sheet(`<h3>Editar ${x.t === 'v' ? 'venta' : 'gasto'}</h3><div class="set">
  <label><span>Monto</span><input id="eM" inputmode="decimal" value="${x.m}"></label>
  <label><span>Categoría</span><select id="eC">${[...new Set([...cats, x.cat])].map(k => `<option${k === x.cat ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
  ${x.t === 'v' ? `<label><span>Cantidad ${esc(unidad(x.cat))}</span><input id="eQ" inputmode="decimal" value="${x.qty || ''}" placeholder="Opcional"></label><label><span>Resistencia / tipo</span><input id="eRs" value="${esc(x.res || '')}" placeholder="Opcional"></label><label><span>Precio por ${esc(unidad(x.cat) || 'unidad')}</span><input id="ePu" inputmode="decimal" value="${x.pu || ''}" placeholder="Opcional"></label><label><span>Ubicación / obra</span><input id="eU" value="${esc(x.ubi || '')}"></label>${x.med && x.med.some(Boolean) ? `<div class="hint" style="padding:6px 0">Medidas: ${x.med.map(v => v || '–').join(' × ')} m${x.med[0] && x.med[1] ? ' · área ' + r2(x.med[0] * x.med[1]) + ' m²' : ''}</div>` : ''}` : `<label><span>Cantidad</span><input id="eGq" inputmode="decimal" value="${x.qty || ''}" placeholder="Opcional"></label><label><span>Unidad</span><input id="eGu" value="${esc(x.un || '')}" placeholder="sacos, gal…"></label><label><span>Precio c/u</span><input id="eGp" inputmode="decimal" value="${x.pu || ''}" placeholder="Opcional"></label><label><span>Para el producto</span><select id="eL">${['General', ...lineas()].map(l => `<option${l === linOf(x) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`}
  <label><span>Título</span><input id="eD" value="${esc(x.desc)}"></label>
  <div style="padding:9px 0;border-bottom:1px solid var(--line)"><span>Descripción (opcional)</span><textarea id="eN" style="margin-top:6px;min-height:70px">${esc(x.nota || '')}</textarea></div>
  <label><span>Fecha</span><input id="eF" type="date" value="${x.d}"></label>
  ${x.t === 'v' ? `<label><span>Fiado</span><select id="eFi"><option value="0">No</option><option value="1"${x.fiado ? ' selected' : ''}>Sí</option></select></label><label><span>Cliente</span><input id="eCl" value="${esc(x.cli || '')}"></label>` : ''}</div>
  <div class="row" style="margin-top:16px"><button class="btn" id="eS">Guardar</button>${x.t === 'v' ? '<button class="btn alt" id="eR">Comprobante</button>' : ''}<button class="btn alt" id="eX">Cancelar</button><button class="btn alt" id="eDel" style="color:var(--g);margin-left:auto">Borrar</button></div>`);
  $('#eS').onclick = () => { const m = parseFloat(String($('#eM').value).replace(',', '.')); if (!(m > 0)) { toast('Monto no válido'); return; } const o = { ...x, m, cat: $('#eC').value, desc: $('#eD').value.trim() || x.desc, nota: $('#eN').value.trim(), d: $('#eF').value || x.d }; if (x.t === 'v') { o.qty = Math.max(0, parseFloat(String($('#eQ').value).replace(',', '.')) || 0); o.res = $('#eRs').value.trim(); o.pu = Math.max(0, parseFloat(String($('#ePu').value).replace(',', '.')) || 0); o.ubi = $('#eU').value.trim(); } else { o.lin = $('#eL').value; o.qty = Math.max(0, numS($('#eGq').value)); o.un = $('#eGu').value.trim(); o.pu = Math.max(0, numS($('#eGp').value)); } learnFrom(o); if (x.t === 'v') { o.fiado = $('#eFi').value === '1'; o.cli = $('#eCl').value.trim(); if (!o.fiado) delete o.cob; } put(o); close(); };
  $('#eX').onclick = close;
  $('#eDel').onclick = () => { sheet(`<h3>¿Borrar este movimiento?</h3><p>${esc(x.desc)} · ${money(x.m)}. No se puede deshacer.</p><div class="row"><button class="btn g" id="y">Sí, borrar</button><button class="btn alt" id="n">No</button></div>`); $('#y').onclick = () => { del(x.id); close(); toast('Borrado'); }; $('#n').onclick = () => openEdit(id); };
  if ($('#eR')) $('#eR').onclick = () => share(`${cfg().negocio || 'Comprobante'}\nComprobante de venta\nFecha: ${fD(x.d, { day: 'numeric', month: 'long', year: 'numeric' })}\n${x.cli ? 'Cliente: ' + x.cli + '\n' : ''}${x.ubi ? 'Obra: ' + x.ubi + '\n' : ''}Producto: ${x.cat}${x.res ? ' ' + x.res : ''}\n${x.qty ? 'Cantidad: ' + x.qty + ' ' + unidad(x.cat) + (x.pu ? ' × ' + money(x.pu) : '') + '\n' : ''}Detalle: ${x.desc}${x.nota ? '\n' + x.nota : ''}\nValor: ${money(x.m)}\n${x.fiado && !x.cob ? 'Estado: pendiente de pago' : 'Estado: pagado'}\n\nGracias por su compra.`);
}
async function openSetup() {
  sheet(`<h3>Bienvenido a ContDólar</h3><p>Tu caja diaria: ventas, gastos y cuánto te queda, sin internet.</p>
  <label for="sN" style="font-weight:600;display:block;margin-bottom:6px">¿Cómo se llama tu negocio?</label><input id="sN" placeholder="Ej.: Ferretería Don Luis">
  <p style="margin-top:12px">Cada noche te recordaré registrar el día. Para eso, permite las notificaciones.</p>
  <button class="btn w" id="sG">Empezar</button>`);
  $('#sG').onclick = async () => { setCfg({ negocio: $('#sN').value.trim(), setup: true }); close(); if (NATIVE) { try { await LocalNotifications.requestPermissions(); } catch (e) {} } schedule(); refreshPerm(); };
}

/* ---------- Recordatorio nocturno ---------- */
async function schedule() {
  if (!NATIVE) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: 1 }] });
    const c = cfg(); if (!c.rec) return;
    const [h, m] = c.recH.split(':').map(Number);
    await LocalNotifications.schedule({ notifications: [{ id: 1, title: 'Cierre de caja', body: '¿Ya registraste las ventas y gastos de hoy? Toma 1 minuto.', channelId: 'caja', smallIcon: 'ic_stat_cd', iconColor: '#E6F5C8', schedule: { on: { hour: h, minute: m }, allowWhileIdle: true } }] });
  } catch (e) { console.warn(e); }
}
async function refreshPerm() {
  if (!NATIVE) return;
  try { const r = await LocalNotifications.checkPermissions(); permBanner = r.display !== 'granted' && cfg().rec ? '<button class="warn" id="perm">Las notificaciones están apagadas: no podré recordarte el cierre de caja. Toca para activarlas.</button>' : ''; render(); } catch (e) {}
}

/* ---------- Compartir y exportar ---------- */
async function share(text) { try { await Share.share({ title: 'ContDólar', text, dialogTitle: 'Enviar con…' }); } catch (e) { try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch (x) {} } }
async function shareFile(name, data) {
  if (!NATIVE) { const u = URL.createObjectURL(new Blob([data])); const a = document.createElement('a'); a.href = u; a.download = name; a.click(); return; }
  try { const r = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 }); await Share.share({ title: name, files: [r.uri], dialogTitle: 'Guardar o enviar' }); } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('No se pudo exportar'); }
}
function csv(L, name) {
  const rows = [['Fecha', 'Tipo', 'Categoría', 'Producto', 'Cantidad', 'Resistencia/tipo', 'Precio unit.', 'Medidas (m)', 'Área m²', 'Ubicación', 'Negocio/Familia', 'Título', 'Descripción', 'Cliente', 'Fiado', 'Monto']].concat(L.sort((a, b) => a.d.localeCompare(b.d)).map(x => [x.d, x.t === 'v' ? 'Venta' : 'Gasto', x.cat, linOf(x), x.qty ? x.qty + ' ' + (x.t === 'v' ? unidad(x.cat) : (x.un || '')) : '', x.res || '', x.pu ? String(x.pu).replace('.', ',') : '', x.med && x.med.some(Boolean) ? x.med.join(' x ') : '', x.med && x.med[0] && x.med[1] ? String(r2(x.med[0] * x.med[1])).replace('.', ',') : '', x.ubi || '', x.t === 'g' ? (famOf(x.cat) ? 'Familia' : 'Negocio') : '', x.desc, x.nota || '', x.cli || '', x.fiado ? (x.cob ? 'Cobrado' : 'Pendiente') : '', (x.t === 'v' ? 1 : -1) * x.m]));
  shareFile(name, '﻿' + rows.map(r => r.map(v => typeof v === 'number' ? v.toFixed(2).replace('.', ',') : '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n'));
}

/* ---------- Eventos ---------- */
function saveOne() {
  if (tipo === 'v') calcVenta('p'); else calcG();
  const m = parseFloat(String($('#amt').value).replace(',', '.'));
  if (!(m > 0)) { toast('Escribe el monto'); $('#amt').focus(); return; }
  const fi = tipo === 'v' && $('#fiado') && $('#fiado').checked;
  put({ k: 'm', id: 'm' + nid(), ts: Date.now(), t: tipo, m, cat: selCat, desc: $('#desc').value.trim() || selCat, nota: ($('#nota').value || '').trim(), d: $('#fecha').value || today(), fiado: fi, cli: tipo === 'v' ? (($('#cli') || {}).value || '').trim() : '', ubi: tipo === 'v' ? (($('#ubi') || {}).value || '').trim() : '', res: tipo === 'v' && selRes >= 0 && precios(selCat)[selRes] ? precios(selCat)[selRes].n : '', pu: tipo === 'v' ? parseFloat(String(($('#pu') || {}).value || '').replace(',', '.')) || 0 : 0, med: tipo === 'v' && $('#mL') ? [$('#mL').value, $('#mA').value, $('#mE').value].map(v => parseFloat(String(v).replace(',', '.')) || 0) : null, qty: tipo === 'v' ? Math.max(0, numS(($('#qty') || {}).value)) : Math.max(0, numS(($('#gq') || {}).value)), un: tipo === 'g' ? (($('#gu') || {}).value || '').trim() : '', ...(tipo === 'g' ? { pu: numS(($('#gp') || {}).value) } : {}), lin: tipo === 'g' ? selLin : undefined });
  learnFrom([...items.values()].filter(x => x.k === 'm').sort((a, b) => b.ts - a.ts)[0]); keep();
  selRes = -1; toast((tipo === 'v' ? 'Venta' : 'Gasto') + ' de ' + money(m) + ' guardado');
}
function saveQuick() {
  const v = $('#qk').value.trim(); if (!v) return;
  const L = parseMovs(v, tipo, today()); if (!L.length) { toast('No encontré montos'); return; }
  L.forEach((o, i) => { const id = 'm' + nid() + i; const x = { k: 'm', id, ts: Date.now() + i, ...o }; items.set(id, x); learnFrom(x); });
  keep(); $('#qk').value = ''; render(); toast(L.length + ' movimiento' + (L.length > 1 ? 's' : '') + ' registrado' + (L.length > 1 ? 's' : ''));
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const c = cfg();
  if (b.dataset.v) { view = b.dataset.v; render(); scrollTo(0, 0); }
  else if (b.dataset.tipo) { tipo = b.dataset.tipo; selCat = null; render(); }
  else if (b.dataset.cat) { selCat = b.dataset.cat; document.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x === b)); selRes = -1; const vx = $('#vx'); if (vx) vx.innerHTML = ventaExtra(); }
  else if (b.dataset.res !== undefined && b.dataset.res !== null && b.dataset.res !== '') { selRes = +b.dataset.res; const pl = precios(selCat)[selRes]; document.querySelectorAll('[data-res]').forEach(x => x.classList.toggle('on', x === b)); if (pl && $('#pu')) { $('#pu').value = pl.p; calcVenta('p'); } }
  else if (b.dataset.frq !== undefined) { const f = frecuentes('g')[+b.dataset.frq]; if (f) { if (c.catsG.some(k => k.n === f.cat)) selCat = f.cat; selLin = f.lin && (f.lin === 'General' || lineas().includes(f.lin)) ? f.lin : 'General'; render(); $('#desc').value = f.desc; if (f.un) $('#gu').value = f.un; if (f.pu) { $('#gp').value = f.pu; $('#gq').focus(); } else { $('#amt').value = f.last || ''; $('#amt').focus(); } toast('Pon la cantidad o el monto y guarda'); } }
  else if (b.dataset.lin) { selLin = b.dataset.lin; document.querySelectorAll('[data-lin]').forEach(x => x.classList.toggle('on', x === b)); }
  else if (b.dataset.tlin) { tLin = b.dataset.tlin; render(); }
  else if (b.dataset.ed) openEdit(b.dataset.ed);
  else if (b.dataset.mic) micGo(b);
  else if (b.dataset.go === 'fiados') { view = 'mov'; mFil = 'fiados'; render(); }
  else if (b.dataset.fil) { mFil = b.dataset.fil; render(); }
  else if (b.dataset.mmode) { mMode = b.dataset.mmode; render(); }
  else if (b.dataset.psub) { pSub = b.dataset.psub; render(); }
  else if (b.dataset.pday) { pDay = iso(addD(pd(pDay), +b.dataset.pday)); render(); }
  else if (b.dataset.aw) { const r = asisDe(pDay, b.dataset.aw) || {}; setAsis(pDay, b.dataset.aw, { w: r.w ? 0 : 1 }); }
  else if (b.dataset.aal) { const r = asisDe(pDay, b.dataset.aal) || {}; setAsis(pDay, b.dataset.aal, { al: r.al ? 0 : 1 }); }
  else if (b.dataset.hx) { const r = asisDe(pDay, b.dataset.hx) || {}; setAsis(pDay, b.dataset.hx, { hx: Math.max(0, (+r.hx || 0) + +b.dataset.dv), w: 1 }); }
  else if (b.dataset.pfreq) { pFreq = b.dataset.pfreq; render(); }
  else if (b.dataset.pn) { const [a0, b0] = rango(pFreq, pRef); pRef = +b.dataset.pn < 0 ? iso(addD(pd(a0), -1)) : iso(addD(pd(b0), 1)); render(); }
  else if (b.dataset.pay) pagar(b.dataset.pay);
  else if (b.dataset.undo) { const pg = items.get(b.dataset.undo); if (pg) { (pg.refs || []).forEach(r => items.delete(r)); items.delete(pg.id); keep(); render(); toast('Pago deshecho'); } }
  else if (b.dataset.rolw) { const e = items.get(b.dataset.rolw); if (e) { const [a0, b0] = rango(e.freq || 'sem', pRef); share(rolTxt(e, a0, b0)); } }
  else if (b.dataset.eed) openEmp(b.dataset.eed);
  else if (b.dataset.cli) openCli(b.dataset.cli);
  else if (b.id === 'addCli') openCli('');
  else if (b.id === 'addEmp') openEmp(null);
  else if (b.id === 'allPres' || b.id === 'allAlm') { const doc = items.get('as-' + pDay) || { k: 'a', id: 'as-' + pDay, d: pDay, r: {} }, r = { ...doc.r }; activos().forEach(e => { r[e.id] = { w: 0, hx: 0, al: 0, vi: 0, ...(r[e.id] || {}), ...(b.id === 'allPres' ? { w: 1 } : { al: 1, w: 1 }) }; }); put({ ...doc, r }); }
  else if (b.id === 'csvRol') { const [a0, b0] = rango(pFreq, pRef), rows = [['Empleado', 'Cargo', 'Desde', 'Hasta', 'Días', 'Valor día', 'Sueldo', 'Horas extra', 'Valor HE', 'Total HE', 'Almuerzos', 'Total almuerzos', 'Viáticos', 'TOTAL', 'Pagado']]; activos().filter(e => (e.freq || 'sem') === pFreq).forEach(e => { const R = rol(e, a0, b0); rows.push([e.n, e.cargo || '', a0, b0, R.dias, +e.dia || 0, R.sue, R.hx, +e.hx || 0, R.hxv, R.al, R.alv, R.vi, R.total, pagoDe(e, a0, b0) ? 'Sí' : 'No']); }); shareFile(`Rol_${a0}_a_${b0}.csv`, '﻿' + rows.map(r => r.map(v => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n')); }
  else if (b.id === 'csvR') csv(movs().filter(x => x.d >= rFrom && x.d <= rTo), `ContDolar_${rFrom}_a_${rTo}.csv`);
  else if (b.dataset.mm) { const [y, m] = mMonth.split('-').map(Number); mMonth = iso(new Date(y, m - 1 + +b.dataset.mm, 1)).slice(0, 7); render(); }
  else if (b.dataset.cob) { const x = items.get(b.dataset.cob); if (x) { put({ ...x, cob: today() }); toast('Marcado como cobrado'); } }
  else if (b.dataset.rp) { rp = b.dataset.rp; render(); }
  else if (b.dataset.rn) { const d = pd(rDate), k = +b.dataset.rn; rDate = iso(rp === 'dia' ? addD(d, k) : rp === 'mes' ? new Date(d.getFullYear(), d.getMonth() + k, 1) : new Date(d.getFullYear() + k, 0, 1)); render(); }
  else if (b.dataset.fam) { const L = c.catsG.map(x => ({ ...x })), i = +b.dataset.fam; L[i].f = L[i].f === 'c' ? 'n' : 'c'; setCfg({ catsG: L }); }
  else if (b.dataset.delg) { if (c.catsG.length < 2) return; setCfg({ catsG: c.catsG.filter((_, i) => i !== +b.dataset.delg) }); }
  else if (b.dataset.delv) setCfg({ catsV: c.catsV.filter((_, i) => i !== +b.dataset.delv) });
  else if (b.id === 'save') saveOne();
  else if (b.id === 'qkB') saveQuick();
  else if (b.id === 'addg') { const n = $('#ncg').value.trim(); if (n && !c.catsG.some(x => strip(x.n) === strip(n))) setCfg({ catsG: [...c.catsG, { n: cap(n), f: 'n' }] }); }
  else if (b.dataset.addp) { const k = b.dataset.addp, P = { ...(c.precios || {}) }; P[k] = [...(P[k] || []), { n: '', p: '' }]; setCfg({ precios: P }); }
  else if (b.dataset.delp) { const k = b.dataset.delp, P = { ...(c.precios || {}) }; P[k] = (P[k] || []).filter((_, j) => j !== +b.dataset.j); setCfg({ precios: P }); }
  else if (b.id === 'addv') { const n = $('#ncv').value.trim(); if (n && !c.catsV.some(x => strip(x) === strip(n))) setCfg({ catsV: [...c.catsV.filter(x => !(x === 'Ventas' && !movs().some(m => m.cat === 'Ventas'))), cap(n)] }); }
  else if (b.id === 'csvLin') { const ym = rDate.slice(0, 7), L = inMonth(ym), rows = [['Fecha', 'Producto', 'Cantidad', 'Unidad', 'Vendido', 'Invertido', 'Utilidad']]; [...new Set(L.map(x => x.d))].sort().forEach(d => { const D = L.filter(x => x.d === d), V = D.filter(x => x.t === 'v' && x.cat === tLin), I = D.filter(x => x.t === 'g' && !famOf(x.cat) && x.lin === tLin), v = sum(V), inv = sum(I); if (v || inv) rows.push([d, tLin, V.reduce((s, x) => s + (+x.qty || 0), 0), unidad(tLin), v, inv, v - inv]); }); shareFile(`Utilidad_${strip(tLin).replace(/[^a-z0-9]+/g, '_')}_${ym}.csv`, '\ufeff' + rows.map(r => r.map(v => typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n')); }
  else if (b.id === 'shr') share(resumen());
  else if (b.id === 'csv') { const { L, title } = period(); csv(L, 'ContDolar_' + strip(title).replace(/[^a-z0-9]+/g, '_') + '.csv'); }
  else if (b.id === 'all') csv(movs(), 'ContDolar_todo_' + today() + '.csv');
  else if (b.id === 'bk') shareFile('respaldo_contdolar_' + today() + '.json', JSON.stringify({ app: 'contdolar', v: 1, items: [...items.values()] }));
  else if (b.id === 'perm') { (async () => { try { await LocalNotifications.requestPermissions(); } catch (x) {} refreshPerm(); schedule(); })(); }
  else if (b.id === 'wipe') { sheet(`<h3>¿Borrar todo?</h3><p>Se eliminarán todas tus ventas y gastos de este teléfono. Haz un respaldo antes si lo necesitas. No se puede deshacer.</p><div class="row"><button class="btn g" id="y">Sí, borrar todo</button><button class="btn alt" id="n">Cancelar</button></div>`); $('#y').onclick = () => { const k = items.get('cfg'); items = new Map(k ? [['cfg', k]] : []); keep(); close(); render(); toast('Datos borrados'); }; $('#n').onclick = close; }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.avi) { const id = t.dataset.avi, v = Math.max(0, parseFloat(t.value.replace(',', '.')) || 0); clearTimeout(t._t); t._t = setTimeout(() => { const doc = items.get('as-' + pDay) || { k: 'a', id: 'as-' + pDay, d: pDay, r: {} }; items.set(doc.id, { ...doc, r: { ...doc.r, [id]: { w: 0, hx: 0, al: 0, ...(doc.r[id] || {}), vi: v } } }); keep(); }, 400); return; }
  if (t.id === 'qk') { const L = parseMovs(t.value, tipo, today()); $('#qkP').innerHTML = L.length ? L.map(o => `<b style="color:${o.t === 'v' ? 'var(--v)' : 'var(--g)'}">${o.t === 'v' ? '+' : '−'}${money(o.m)}</b> ${esc(o.desc)} <span style="color:var(--mut)">(${esc(o.cat)}${o.qty ? ', ' + o.qty + ' ' + esc(o.t === 'v' ? (o.un || unidad(o.cat)) : o.un) + (o.pu ? ' × ' + money(o.pu) : '') : ''}${o.res ? ', ' + esc(o.res) : ''}${o.lin && o.lin !== 'General' ? ', para ' + esc(o.lin) : ''}${o.fiado ? ', fiado' + (o.cli ? ' a ' + esc(o.cli) : '') : o.cli ? ', cliente ' + esc(o.cli) : ''}${o.d !== today() ? ', ayer' : ''})</span>`).join(' · ') : 'Entiendo ventas, gastos, «ayer» y «fiado».'; }
  else if (t.id === 'mq') { mQ = t.value; clearTimeout(t._t); t._t = setTimeout(render, 250); }
  else if (t.id === 'cq') { cQ = t.value; clearTimeout(t._t); t._t = setTimeout(render, 250); }
  else if (['mL', 'mA', 'mE'].includes(t.id)) calcVenta('m');
  else if (t.id === 'qty' || t.id === 'pu') calcVenta('p');
  else if (t.id === 'gq' || t.id === 'gp' || t.id === 'gu') calcG();
  else if (t.dataset.pn !== undefined && t.dataset.pl) { const [l, i] = [t.dataset.pl, +t.dataset.pn], k = t.dataset.pk; clearTimeout(t._t); t._t = setTimeout(() => { const P = { ...(cfg().precios || {}) }, L = (P[l] || []).map(x => ({ ...x })); if (!L[i]) return; L[i][k] = k === 'p' ? Math.max(0, parseFloat(t.value.replace(',', '.')) || 0) : t.value.trim(); P[l] = L; setCfg({ precios: P }); }, 700); }
  else if (t.dataset.unit) { const k = t.dataset.unit, v = t.value.trim(); clearTimeout(t._t); t._t = setTimeout(() => setCfg({ unid: { ...(cfg().unid || {}), [k]: v } }), 600); }
  else if (t.dataset.cf) { const k = t.dataset.cf; let v = t.value; if (k === 'meta') v = Math.max(0, parseFloat(v) || 0); if (k === 'rec') v = v === '1'; clearTimeout(t._t); t._t = setTimeout(() => { if (cfg()[k] !== v) setCfg({ [k]: v }); }, 600); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'rF' || t.id === 'rT') { if (t.value) { if (t.id === 'rF') rFrom = t.value; else rTo = t.value; if (rFrom > rTo) [rFrom, rTo] = [rTo, rFrom]; render(); } }
  if (t.id === 'fiado') { const c = $('#cli'); if (c) c.hidden = !t.checked; }
  if (t.id === 'rs' && t.files[0]) { const fr = new FileReader(); fr.onload = () => { try { const j = JSON.parse(fr.result); if (j.app !== 'contdolar' || !Array.isArray(j.items)) throw 0; j.items.forEach(x => { if (x && typeof x.id === 'string') items.set(x.id, x); }); keep(); render(); schedule(); toast('Respaldo restaurado: ' + j.items.length + ' registros'); } catch (x) { toast('Ese archivo no es un respaldo de ContDólar'); } }; fr.readAsText(t.files[0]); }
});
document.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.id === 'qk') saveQuick(); else if (['amt', 'desc', 'cli'].includes(e.target.id)) saveOne(); });

/* ---------- Arranque ---------- */
render();
(async () => {
  if (!NATIVE) { if (!cfg().setup) openSetup(); return; }
  try {
    await LocalNotifications.createChannel({ id: 'caja', name: 'Cierre de caja', description: 'Recordatorio nocturno para registrar el día', importance: 4, visibility: 1, vibration: true });
    LocalNotifications.addListener('localNotificationActionPerformed', () => { view = 'hoy'; render(); });
    App.addListener('backButton', () => { if (!$('#ov').hidden) { close(); return; } if (view !== 'hoy') { view = 'hoy'; render(); return; } App.minimizeApp(); });
    App.addListener('resume', () => { render(); refreshPerm(); });
  } catch (e) {}
  if (!cfg().setup) openSetup(); else { schedule(); refreshPerm(); }
})();
