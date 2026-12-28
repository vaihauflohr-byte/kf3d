'use strict';
/* KF 3D : l'appli du téléphone. Elle lit la liste des porte-clés dans le tableur de suivi et y note « En cours »,
   « Imprimé », « Livré » ou « Payé ». Il n'y a aucune commande ni aucun code dans ces fichiers : la liste ne s'ouvre qu'avec le code
   d'accès, vérifié par le script du tableur. */
{
const SCRIPT = 'https://script.google.com/macros/s/AKfycbwP2vGADZLBg-fCR-Qo7XAsqA8jHiOI81QFbfnb8Pb5hEoriRAWIKVIOy5AI4BRmy_8/exec';
const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const nu = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const plus = (n, un, pl) => n + ' ' + (n > 1 ? pl : un);
const heure = d => d.getHours() + ' h ' + String(d.getMinutes()).padStart(2, '0');
const moment = t => { const d = new Date(t); return isNaN(d) ? '' : (d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('fr-FR', { weekday: 'long' }) + ' ') + 'à ' + heure(d); };
const garde = {                                                            // la mémoire du téléphone (vide ou refusée : l'appli marche quand même)
  lire: (k, sinon) => { try { const v = localStorage.getItem('kf3d.' + k); return v == null ? sinon : JSON.parse(v); } catch (e) { return sinon; } },
  mettre: (k, v) => { try { v == null ? localStorage.removeItem('kf3d.' + k) : localStorage.setItem('kf3d.' + k, JSON.stringify(v)); } catch (e) { /* mémoire pleine ou privée */ } }
};
const IPHONE = 'standalone' in navigator, INSTALLEE = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/* ---------- Le code d'accès : dans l'adresse (carré scanné) ou tapé, puis gardé dans le téléphone ---------- */
const lireCode = t => { const m = decodeURIComponent(String(t || '')).toUpperCase().replace(/[^A-Z0-9]/g, ''); return m.length === 12 ? m.match(/.{4}/g).join('-') : ''; };
let code = ''; try { code = lireCode(location.hash.slice(1)); } catch (e) { /* adresse abîmée */ }
if (code) garde.mettre('code', code); else code = garde.lire('code', '');
const montrerDansAdresse = () => history.replaceState(null, '', location.pathname + (code ? '#' + code : ''));  // sur iPhone, l'icône garde l'adresse, donc le code

/* ---------- L'état ---------- */
let lignes = code ? garde.lire('liste', { lignes: [] }).lignes : [], fiches = code ? garde.lire('liste', {}).fiches || null : null, lu = code ? garde.lire('liste', {}).lu || 0 : 0;
let attente = code ? garde.lire('attente', {}) : {};                       // cases pas encore dans le tableur : { CMD: { etat, avant, coche } }
let remises = code ? garde.lire('remises', {}) : {};                       // « Livré » et « Payé » pas encore dans le tableur : { commande: { cmds, livre, paye, coche } }
let tard = code ? garde.lire('tard', {}) : {}, tardDit = code ? garde.lire('tarddit', {}) : {};   // « Plus tard » : { commande: depuis quand } ; tardDit = ce que le script n'a pas encore ('' = décoché)
let partage = false;                                                       // le script du tableur (version 5) partage « Plus tard » entre les téléphones ; avant lui, la case reste dans ce téléphone
let volRemises = false, vue = garde.lire('vue', 'imprimer');
let vol = null, ecrit = 0, essais = 0, minuteur = 0, lecture = false, aRelire = false, hors = '', annonce = null, dessinee = '', ouverte = '';
const photos = {}, cartes = {}, tout = {}, minis = {};
const ligne = c => lignes.find(l => l.c === c);
const tab = l => l && l.k !== 'refaire' ? l.k : '';                         // ce que dit le tableur
const etat = c => attente[c] ? attente[c].etat : tab(ligne(c));
const enAttente = () => Object.keys(attente).length + Object.keys(remises).length + (partage ? Object.keys(tardDit).length : 0);
const garderListe = () => garde.mettre('liste', { lignes, fiches, lu });

async function demander(corps) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 45e3);
  try {
    const r = await fetch(SCRIPT, { method: 'POST', body: JSON.stringify({ action: 'appli', cle: code, ...corps }), signal: stop.signal, credentials: 'omit' });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    if (!j.ok) throw Object.assign(new Error(j.erreur || 'erreur'), { refuse: j.erreur === 'code refusé', dit: j.erreur || '' });
    return j;
  } finally { clearTimeout(t); }
}

/* ---------- Lire la liste ---------- */
async function relire(clic) {
  if (!code || lecture || (document.hidden && !clic)) return;
  lecture = true; peindreMaj();
  const debut = Date.now(), avecCode = code;
  try {
    const r = await demander({ demande: 'liste' });
    if (code !== avecCode) return;
    hors = '';
    if (debut >= ecrit && !vol && !volRemises) { lignes = r.lignes; fiches = r.fiches || null; lu = debut; prendreTard(r); garderListe(); faireLeTri(); composer(); chargerPhotos(); }
    else if (vol || volRemises) aRelire = true; else setTimeout(relire, 1200);           // une case est partie pendant la lecture : cette liste est déjà vieille
  } catch (e) { rate(e); }
  finally { lecture = false; peindreMaj(); }
}
function prendreTard(r) {
  partage = !!r.tard; if (!partage) return;
  tard = { ...r.tard }; for (const g in tardDit) if (tardDit[g]) tard[g] = tard[g] || tardDit[g]; else delete tard[g];
}
function rate(e) {
  if (e && e.refuse) return demanderCode('Ce code n’est pas le bon.');
  hors = navigator.onLine === false ? 'Pas de connexion.' : 'Le tableur ne répond pas.';
}
function faireLeTri() {                                                    // cases inutiles : porte-clés remis, ou déjà dans cet état
  for (const c of Object.keys(attente)) { const l = ligne(c); if (!l || tab(l) === attente[c].etat || Date.now() - Date.parse(attente[c].coche) > 3 * 864e5) delete attente[c]; }
  garde.mettre('attente', attente);
  for (const g of Object.keys(remises)) if (fiches && !fiches.some(f => f.g === g) || Date.now() - Date.parse(remises[g].coche) > 3 * 864e5) delete remises[g];
  garde.mettre('remises', remises);
  for (const o of [tard, tardDit]) for (const g of Object.keys(o)) if (fiches && !fiches.some(f => f.g === g)) delete o[g];
  garderTard();
}
const garderTard = () => { garde.mettre('tard', tard); garde.mettre('tarddit', tardDit); };

/* ---------- Noter dans le tableur ---------- */
function mettre(c, e) {
  const l = ligne(c); if (!l) return;
  const avant = vol && vol[c] ? vol[c].etat : tab(l);
  if (e === avant && !(vol && vol[c])) delete attente[c]; else attente[c] = { etat: e, avant, coche: new Date().toISOString() };
  garde.mettre('attente', attente); if (navigator.vibrate) navigator.vibrate(12);
  programmer(2200);
}
const programmer = dans => { clearTimeout(minuteur); minuteur = setTimeout(envoyer, dans); };
async function envoyer() {
  if (vol || volRemises || !code || !enAttente()) return;
  if (Object.keys(attente).length) await envoyerCases();
  if (code && !hors && Object.keys(remises).length) await envoyerRemises();
  if (code && !hors && partage && Object.keys(tardDit).length) await envoyerTard();
  if (code && !hors && enAttente()) programmer(600);
  if (aRelire) { aRelire = false; setTimeout(relire, 1200); }
}
async function envoyerCases() {
  vol = Object.fromEntries(Object.entries(attente).slice(0, 60)); peindre();
  const dit = [];
  try {
    const r = await demander({ demande: 'statuts', statuts: Object.entries(vol).map(([cmd, d]) => ({ cmd, etat: d.etat, avant: d.avant })) });
    const fini = (cmd, e) => {
      const l = ligne(cmd); if (l && e != null) l.k = e;
      if (attente[cmd] === vol[cmd]) delete attente[cmd]; else if (attente[cmd]) attente[cmd].avant = tab(l);
    };
    for (const f of r.faits) fini(f.cmd, f.etat);
    for (const f of r.refus) { fini(f.cmd, f.actuel); dit.push(nomDe(f.cmd) + (f.actuel != null ? ' : quelqu’un l’avait déjà changé, je garde ce que dit le tableur.' : ' : ' + f.raison + '.')); }
    const n = r.faits.filter(f => vol[f.cmd]);
    if (n.length === 1) dit.unshift(nomDe(n[0].cmd) + ' : noté « ' + MOTS[n[0].etat] + ' » dans le tableur.'); else if (n.length) dit.unshift(n.length + ' porte-clés notés dans le tableur.');
    ecrit = Date.now(); essais = 0; hors = ''; garderListe();
  } catch (e) { rate(e); if (code) programmer(Math.min(6e4, 4e3 * 2 ** essais++)); }
  vol = null; garde.mettre('attente', attente); composer();
  if (dit.length) annoncer(dit.join(' '), null, dit.join('').length > 70 ? 12000 : 5000);
}
const MOTS = { imprime: 'Imprimé', encours: 'En cours', '': 'En attente' };
// Le nom court d'un porte-clés : « Kenli's + verso (voir photos) x3 cuir » devient « Kenli's + verso » ; sans prénom, le sujet de l'image.
const court = l => (l.t || (l.m.split(' — ')[1] || l.m)).replace(/\s*[(\[].*$/, '').replace(/,\s*(série|modèle)\b.*$/i, '').replace(/\s+x\s?\d+\b.*$/i, '').replace(/[\s,:;.+-]+$/, '').trim();
const nomDe = c => { const l = ligne(c); return l && (court(l) || decrire(l)) || c; };

/* ---------- Les photos : gardées dans le téléphone, une fois pour toutes ---------- */
const boite = () => 'caches' in window ? caches.open('photos') : Promise.reject(new Error('sans cache'));
let charge = false;
async function chargerPhotos() {
  if (charge || !code) return; charge = true;
  try {
    const b = await boite().catch(() => null), cle = l => '/photo/' + l.c + '-' + l.v, veut = lignes.filter(l => l.v && /^[\w-]+$/.test(l.v) && (photos[l.c] || {}).v !== l.v);
    veut.sort((x, y) => (etat(x.c) === 'imprime') - (etat(y.c) === 'imprime'));
    const manque = [];
    for (const l of veut) { const r = b && await b.match(cle(l)); if (r) poserPhoto(l, await r.blob()); else manque.push(l); }
    for (let i = 0; i < manque.length; i += 6) {
      const lot = manque.slice(i, i + 6), r = await demander({ demande: 'photos', cmds: lot.map(l => l.c) });
      for (const l of lot) {
        const p = r.photos[l.c]; if (!p || !p.webp) continue;
        const o = Uint8Array.from(atob(p.webp), x => x.charCodeAt(0)), blob = new Blob([o], { type: 'image/webp' });
        if (b) await b.put('/photo/' + l.c + '-' + p.v, new Response(blob, { headers: { 'Content-Type': 'image/webp' } })).catch(() => {});
        poserPhoto({ c: l.c, v: p.v }, blob);
      }
    }
    if (b) { const vives = new Set(lignes.filter(l => l.v).map(cle)); for (const q of await b.keys()) if (!vives.has(new URL(q.url).pathname)) b.delete(q); }
  } catch (e) { /* les dessins restent, on réessaie à la prochaine lecture */ }
  charge = false;
}
function poserPhoto(l, blob) {
  const u = URL.createObjectURL(blob), im = new Image();
  im.onload = () => { if (photos[l.c]) URL.revokeObjectURL(photos[l.c].u); photos[l.c] = { v: l.v, u, haut: im.naturalHeight / im.naturalWidth > .62 }; const k = cartes[l.c]; if (k) { k.photo.replaceChildren(imageDe(ligne(l.c) || l)); k.k.classList.toggle('haut', photos[l.c].haut); } if (minis[l.c]) minis[l.c].replaceChildren(imageDe(ligne(l.c) || l)); };
  im.onerror = () => URL.revokeObjectURL(u); im.src = u;
}
function imageDe(l) {
  const p = photos[l.c]; if (!p) return dessiner(l);
  const im = new Image(); im.alt = ''; im.src = p.u; return im;
}

/* ---------- Les mots et les dessins, comme dans l'appli du PC ---------- */
const ACCORD = { blanc: 'blanches', bleu: 'bleues', gris: 'grises', rouge: 'rouges', noir: 'noires', vert: 'vertes', rose: 'roses', jaune: 'jaunes', mauve: 'mauves' };
function decrire(l) {
  const mesure = /^sur mesure/i.test(l.m), dit = [];
  if (!mesure && l.f) dit.push('fond ' + l.f.toLowerCase());
  if (!mesure && l.r) dit.push('lettres ' + (ACCORD[nu(l.r)] || l.r.toLowerCase()));
  let d = (l.m.split(' — ')[1] || l.m).trim();
  if (l.t && nu(d).startsWith(nu(l.t))) d = d.slice(l.t.length).replace(/^[\s,:]+/, '');
  if (!/^(standard|pr[ée]nom simple)?$/i.test(d)) dit.push(d.length > 70 ? d.slice(0, 70).replace(/\s+\S*$/, '') + '…' : d);
  const v = dit.join(', '); return v && v[0].toUpperCase() + v.slice(1);
}
const prenom = x => x && x === x.toUpperCase() ? x[0] + x.slice(1).toLowerCase() : x || '';
const COULEURS = { blanc: '#fff', rose: '#f77aba', 'rose clair': '#ffc2dc', rouge: '#dd2028', noir: '#18191c', bleu: '#1470eb', 'bleu clair': '#7cc4f5', 'bleu ciel': '#6fc3ee', 'bleu fonce': '#123a8c', 'bleu electrique': '#1f4dff', vert: '#0c8c34', 'vert jade': '#1fa883', jaune: '#ffd426', orange: '#ff8a1f', mauve: '#9a6fd0', lilas: '#c3a2e8', magenta: '#e0218a', gris: '#969ca3', argent: '#b9bec4', bronze: '#a9713a' };
const couleur = (x, sinon) => COULEURS[nu(x).replace(/\(.*\)/, '').trim()] || sinon;
const svg = (n, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in a) e.setAttribute(k, a[k]); return e; };
function dessiner(l) {                                                     // pas de photo : le prénom, avec l'écriture et les couleurs de la commande
  const police = ['Pacifico', 'Bangers', 'Lilita One'].find(p => nu(p) === nu(l.p)) || 'Lilita One', nom = l.t ? court(l) : '';
  const fond = couleur(l.f, '#fff'), lettres = couleur(l.r, fond === '#fff' ? '#07363d' : '#fff');
  const v = svg('svg', { viewBox: '0 0 600 260', 'aria-hidden': 'true' });
  if (!nom || nom.length > 34) {                                           // une image sans photo ici : un porte-clés tout simple, jamais la description en lettres
    const c = fond === '#fff' ? '#ffc93c' : fond; v.setAttribute('viewBox', '0 0 200 150');
    v.append(svg('circle', { cx: 46, cy: 75, r: 17, fill: 'none', stroke: c, 'stroke-width': 11 }), svg('rect', { x: 66, y: 32, width: 100, height: 86, rx: 24, fill: c }),
      svg('path', { d: 'M84 101l21-30 15 19 10-12 18 23z', fill: '#06282e', opacity: .55 }), svg('circle', { cx: 136, cy: 58, r: 8, fill: '#06282e', opacity: .55 }));
    return v;
  }
  const L = []; for (const m of nom.split(/\s+/)) if (L.length && nom.length > 12 && (L[L.length - 1] + ' ' + m).length <= 11) L[L.length - 1] += ' ' + m; else if (L.length && nom.length <= 12) L[L.length - 1] += ' ' + m; else L.push(m);
  const t = plus => { const g = svg('g', plus); L.forEach((m, i) => { const e = svg('text', { x: 300, y: 160 + i * 96, 'text-anchor': 'middle', 'font-family': `"${police}","Arial Black",sans-serif`, 'font-size': 100 }); e.textContent = m; g.append(e); }); return g; };
  const base = t({ fill: fond, stroke: fond, 'stroke-width': 34 }), anneau = svg('circle', { r: 17, fill: 'none', stroke: fond, 'stroke-width': 13 });
  const pose = () => {
    if (!v.isConnected) return;
    const b = base.getBBox(); if (!b.width) return;
    anneau.setAttribute('cx', b.x - 26); anneau.setAttribute('cy', b.y + b.height / 2);
    v.setAttribute('viewBox', [b.x - 60, b.y - 10, b.width + 90, b.height + 20].join(' '));
  };
  v.append(anneau, base, t({ fill: lettres, stroke: 'none' })); v.pose = pose;
  requestAnimationFrame(pose);
  if (document.fonts && document.fonts.load) document.fonts.load(`100px "${police}"`, nom).then(pose, () => {});
  return v;
}

/* ---------- La liste ---------- */
let commandes = [], finies = [];
function composer() {
  const G = new Map();
  for (const l of lignes) {
    if (l.l || /^suppl/i.test(l.m)) continue;                              // déjà remis ; un supplément suit sa commande tout seul
    if (!G.has(l.g)) G.set(l.g, { id: l.g, client: prenom(l.cl), quand: l.w, arts: [] });
    // Rien de versé (client connu dispensé d'acompte, ou commande inscrite à la demande d'Olivier) : elle est dans le tableur, donc elle s'imprime.
    // Avant le 28/12 elle restait cachée (« Pas dans la liste, rien n'est versé ») : Bélinda et Herenui Clark n'apparaissaient pas.
    G.get(l.g).arts.push(l); if (l.s === 'non') G.get(l.g).rien = true;
  }
  commandes = []; finies = [];
  for (const g of G.values()) {
    const f = g.rien && (fiches || []).find(x => x.g === g.id), a = f && argent(f);   // les mêmes mots que sur la fiche de retrait ; « Payé » coché : la mention part
    g.versement = !g.rien ? '' : !a ? 'Rien versé' : a.alerte && f.s === 'non' ? a.mot : '';
    const fini = g.arts.every(l => tab(l) === 'imprime' && !attente[l.c]);  // elle quitte la liste quand tout est noté dans le tableur
    (fini ? finies : commandes).push(g);
  }
  finies.reverse();
  const image = JSON.stringify([commandes, finies].map(L => L.map(g => [g.id, g.client, g.quand, g.versement, g.arts.map(l => [l.c, l.t, l.m, l.f, l.r, l.p, l.q, !!photos[l.c]])])));
  if (image !== dessinee) { dessinee = image; construire(); }
  tournee(); peindre();
}
const COCHE = 'M5 12.5l4.6 4.6L19 7.4';
function boites(l, dans) {
  const out = {}, nom = nomDe(l.c);
  for (const [v, mot] of [['encours', 'En cours'], ['imprime', 'Imprimé']]) {
    const b = el('button', 'case'), i = el('i'), s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); s.append(svg('path', { d: COCHE }));
    b.type = 'button'; b.setAttribute('role', 'checkbox'); b.setAttribute('aria-label', mot + ', ' + nom); b.dataset.case = v + '-' + l.c;
    i.append(s); b.append(i, mot); b.onclick = () => cocher([l.c], etat(l.c) === v ? '' : v); dans.append(b); out[v] = b;
  }
  return out;
}
// Une case cochée part au bout de deux secondes : le temps de l'annuler si le doigt a glissé.
function cocher(cmds, e) {
  const avant = cmds.map(c => [c, etat(c)]); for (const c of cmds) mettre(c, e); peindre();
  annoncer((cmds.length > 1 ? cmds.length + ' porte-clés' : nomDe(cmds[0])) + ' : ' + MOTS[e].toLowerCase() + '.', ['Annuler', () => { for (const [c, x] of avant) mettre(c, x); annonce = null; peindre(); }], 5000);
}
function construire() {
  for (const o of [cartes, tout]) for (const k in o) delete o[k];
  const poser = (L, ou) => {
    ou.replaceChildren();
    for (const g of L) {
      const n = g.arts.length, s = el('section', 'cmd' + (n < 2 ? ' seul' : n > 3 ? ' longue' : '')); s.style.setProperty('--n', Math.min(n, 5));
      const tete = el('div', 'tete'), t = el('div'); t.append(el('h2', '', g.client)); if (g.quand) t.append(el('p', '', g.quand)); if (g.versement) t.append(el('p', 'rien', g.versement)); tete.append(t);
      if (n > 1) {
        const gestes = el('div', 'gestes'); tout[g.id] = {};
        for (const [e, mot] of [['encours', 'Tout en cours'], ['imprime', 'Tout imprimé']]) {
          const b = el('button', '', mot); b.type = 'button';
          b.onclick = () => { const tous = g.arts.every(l => etat(l.c) === e), C = g.arts.map(l => l.c).filter(c => tous || (etat(c) !== e && !(e === 'encours' && etat(c) === 'imprime'))); if (C.length) cocher(C, tous ? '' : e); };
          gestes.append(b); tout[g.id][e] = { b, g };
        }
        tete.append(gestes);
      }
      const grille = el('div', 'grille');
      for (const l of g.arts) {
        const p = photos[l.c], k = el('article', 'carte' + ((p ? p.haut : /^sur mesure/i.test(l.m)) ? ' haut' : '')), ph = el('button', 'photo'); k.id = l.c;
        ph.type = 'button'; ph.setAttribute('aria-label', 'Voir ' + nomDe(l.c) + ' en grand'); ph.append(imageDe(l)); ph.onclick = () => agrandir(l.c);
        const bas = el('div', 'bas'), e = el('span', 'etat'), cases = el('div', 'cases'), d = l.t ? decrire(l) : '';
        bas.append(el('strong', '', nomDe(l.c) + (l.q > 1 ? ' × ' + l.q : ''))); if (d) bas.append(el('span', 'detail', d));
        const b = boites(l, cases); bas.append(e, cases); k.append(ph, bas); grille.append(k); cartes[l.c] = { k, e, photo: ph, b };
      }
      s.append(tete, grille); ou.append(s);
    }
  };
  poser(commandes, $('#liste')); poser(finies, $('#listefinis'));
  if (!commandes.length) $('#liste').append(el('p', 'vide', lu ? 'Rien à imprimer pour l’instant. Les prochaines commandes arriveront ici.' : 'Chargement des commandes…'));
  $('#finis').hidden = !finies.length; $('#finismot').textContent = 'Imprimé, pas encore remis (' + finies.reduce((n, g) => n + g.arts.length, 0) + ')';
}
const poserCases = (b, v) => { for (const k in b) b[k].setAttribute('aria-checked', v === k); };
function peindre() {
  if (!code) return;
  const arts = commandes.flatMap(g => g.arts), n = arts.filter(l => etat(l.c) === 'imprime').length, m = arts.filter(l => etat(l.c) === 'encours').length, T = arts.length || 1;
  $('#comptes').hidden = !lu || (vue !== 'imprimer' && !!fiches);
  $('#ong-imprimer b').textContent = arts.length - n || ''; peindreRemises();
  $('#compte').textContent = !arts.length ? 'Tout est à jour' : n === arts.length ? 'Tout est imprimé' : n + ' sur ' + arts.length + (m ? ', ' + m + ' en cours' : '');
  $('#jauge').style.width = (arts.length ? n / T * 100 : 100) + '%'; $('#jauge2').style.width = m / T * 100 + '%';
  for (const c in cartes) {
    const k = cartes[c], v = etat(c), l = ligne(c); if (!l) continue;
    if (v) k.k.dataset.e = v; else delete k.k.dataset.e;
    poserCases(k.b, v);
    k.e.textContent = attente[c] ? 'Pas encore dans le tableur' : v ? 'Noté dans le tableur' : l.k === 'refaire' ? 'À refaire' : c;
  }
  for (const id in tout) for (const e in tout[id]) { const { b, g } = tout[id][e]; b.textContent = g.arts.every(l => etat(l.c) === e) ? 'Tout décocher' : e === 'encours' ? 'Tout en cours' : 'Tout imprimé'; }
  if (ouverte && $('#grand').open) poserCases(grandes, etat(ouverte));
  const reste = enAttente();
  let mot = '', agir = null;
  if (annonce) { mot = annonce.mot; agir = annonce.agir; }
  else if (vol || volRemises) mot = 'Je note dans le tableur…';
  else if (reste && hors) mot = hors + ' ' + plus(reste, 'case gardée, elle partira', 'cases gardées, elles partiront') + ' dès que ça revient.';
  $('#mot').textContent = mot; $('#barre').hidden = !mot;
  $('#agir').hidden = !agir; if (agir) { $('#agir').textContent = agir[0]; $('#agir').onclick = agir[1]; }
  peindreMaj();
}
let fermer = 0;
function annoncer(mot, agir, duree) { annonce = { mot, agir }; clearTimeout(fermer); fermer = setTimeout(() => { annonce = null; peindre(); }, duree); peindre(); }
function peindreMaj() {
  $('#maj').hidden = !code; $('#actu').disabled = lecture;
  $('#majmot').textContent = lecture && !lu ? 'Lecture du tableur…' : hors ? hors + (lu ? ' Liste ' + moment(lu).replace(/^à/, 'de') + '.' : '') : lu ? 'À jour ' + moment(lu) + '.' : '';
}
$('#actu').onclick = () => { essais = 0; if (enAttente()) programmer(0); relire(true); };

/* ---------- La livraison : une fiche par commande, dans l'ordre de la route ---------- */
const ROUTE = ['papara', 'paea', 'punaauia', 'faaa', 'papeete', 'pirae', 'arue', 'mahina', 'papenoo', 'tiarei', 'mahaena', 'hitiaa', 'faaone', 'taravao', 'afaahiti', 'pueu', 'tautira', 'vairao', 'toahotu', 'teahupoo', 'papeari', 'mataiea'];
const rang = u => { const x = nu(u).replace(/[^a-z]/g, ''), i = ROUTE.findIndex(r => x.startsWith(r)); return !u ? 99 : i < 0 ? 60 : i; };
const francs = n => String(n).replace(/\B(?=(\d{3})+$)/g, '\u202f') + ' F';
const desCmds = f => lignes.filter(l => l.g === f.g);
const livre = f => { const r = remises[f.g]; return r && 'livre' in r ? r.livre : desCmds(f).every(l => l.l); };
const regle = f => { const r = remises[f.g]; return r && 'paye' in r ? r.paye : f.s === 'paye'; };
const doit = f => f.du || (f.p ? f.avant : 0) || 0;
const complet = n => n.split(' ').map(m => m.length > 1 && m === m.toUpperCase() ? m[0] + m.slice(1).toLowerCase() : m).join(' ');
function numeros(t) {                                                      // « 87 12 34 56 », ou plusieurs numéros
  return (String(t || '').match(/\+?\d[\d .-]{5,}\d/g) || []).map(x => {
    const d = x.replace(/\D/g, ''), n = d.length === 11 && d.startsWith('689') ? d.slice(3) : d;
    return n.length === 8 ? { mot: n.match(/../g).join(' '), appel: '+689' + n } : { mot: x.trim(), appel: d };
  });
}
function argent(f) {
  if (f.s === 'paye' && !f.p) return { mot: 'Tout payé', du: 0 };
  if (regle(f)) return { mot: 'Tout payé', du: 0 };
  if (f.flou) return { mot: 'Acompte versé, reste à vérifier', du: 0, alerte: true };
  return { mot: (f.s === 'non' ? 'Rien versé : ' : 'Reste ') + francs(doit(f)), du: doit(f), alerte: true };
}
/* ---------- L'ordre de la route, depuis Mataiea ---------- */
// Le script du tableur demande à Google Maps où est chaque lieu (pos). Sinon, quelques lieux connus de Tahiti (latitude, longitude).
const REPERES = [[/chez nous deux/, -17.5356, -149.5585], [/quai des ferr|gare maritime/, -17.5346, -149.5691], [/cheval d'or|taunoa/, -17.5281, -149.5619], [/magasin sabine/, -17.5424, -149.3467], [/tiamao/, -17.7505, -149.5511], [/poste de punaauia/, -17.6228, -149.6128], [/restaurant linda/, -17.6195, -149.6138], [/jurion|concept grill/, -17.6045, -149.6127],
  [/poly(?:nesie)?(?: la)? ?1(?:ere|re)|pamatai/, -17.5515, -149.5839], [/archives/, -17.5532, -149.578], [/hhst|tipaerui/, -17.5566, -149.5702], [/\bdaf\b|affaires foncieres/, -17.5415, -149.5659],
  [/tip ?top|titioro/, -17.5427, -149.5536], [/hippodrome/, -17.5372, -149.538], [/carrefour arue|arue carrefour/, -17.5282, -149.5376], [/\bedt\b/, -17.5248, -149.5253]];
// Le sens de la marche dans chaque commune (vers le nord, vers l'est), en partant de Mataiea par la côte ouest.
const SENS = { papara: [.3, -1], paea: [1, -.2], punaauia: [1, 0], faaa: [.8, .6], papeete: [.3, 1], pirae: [.3, 1], arue: [.3, 1], mahina: [.2, 1], papenoo: [0, 1], tiarei: [-.3, 1], mahaena: [-.7, 1], hitiaa: [-1, .3], faaone: [-1, 0] };
function avance(u, v, pos) {                                                    // plus c'est grand, plus c'est loin ; un lieu inconnu passe en dernier dans sa commune
  const c = nu(u).replace(/[^a-z]/g, ''), k = Object.keys(SENS).find(x => c.startsWith(x)), t = nu(v + ' ' + u).replace(/[’`´]/g, "'"), r = pos || ((v && REPERES.find(([re]) => re.test(t))) || []).slice(1);
  return k && r.length === 2 ? SENS[k][0] * r[0] + SENS[k][1] * r[1] : 1e3;
}
const ONGLETS = { imprimer: 'Porte-clés à imprimer', livraison: 'Livraison', retrait: 'Retrait à Mataiea' };
const MOT = { livraison: 'livré', retrait: 'récupéré' };
// La commune où livrer ; vide = le client vient chercher sa commande. « Mataiea » avec un lieu est une livraison.
function ou(f) {
  const w = (desCmds(f)[0] || {}).w || '';
  return f.u || (!f.v || /^retrait/i.test(w) || /r[ée]cup/i.test(f.v) ? '' : /^livraison à /i.test(w) ? w.slice(12) : 'Commune à préciser');
}
const genre = f => ou(f) ? 'livraison' : 'retrait';
const pret = f => desCmds(f).every(l => /^suppl/i.test(l.m) || etat(l.c) === 'imprime');
const plusTard = f => f.g in tard && genre(f) === 'livraison';
const fichesDessinees = {}; let tourneeDessinee = '';
function tournee() {
  if ($('#onglets').hidden === !!fiches) montrer(vue);
  const reste = (fiches || []).filter(f => !desCmds(f).every(l => l.l) || (remises[f.g] && remises[f.g].livre === false)), faites = (fiches || []).filter(f => !reste.includes(f));
  const image = JSON.stringify([reste, faites].map(L => L.map(f => [f, tard[f.g], desCmds(f).map(l => [l.c, l.t, l.m, etat(l.c), l.q])])));
  if (image === tourneeDessinee) return; tourneeDessinee = image;
  for (const o of [fichesDessinees, minis]) for (const k in o) delete o[k];
  const trier = { livraison: (a, b) => rang(ou(a)) - rang(ou(b)) || avance(ou(a), a.v, a.pos) - avance(ou(b), b.v, b.pos) || ou(a).localeCompare(ou(b)), retrait: (a, b) => pret(b) - pret(a) || complet(a.n).localeCompare(complet(b.n)) };
  const titre = { livraison: f => ou(f).replace(/\s*\(.*\)$/, ''), retrait: f => pret(f) ? 'Prêt à retirer' : 'Pas encore imprimé' };
  for (const v in MOT) {
    const T = $('#vue-' + v + ' .tournee'), D = $('#vue-' + v + ' .livres'), A = reste.filter(f => genre(f) === v && !plusTard(f)).sort(trier[v]), B = faites.filter(f => genre(f) === v), L = el('div', 'fiches');
    T.replaceChildren(); let quel = null, grille = null;
    for (const f of A) {
      const c = titre[v](f); if (c !== quel) { quel = c; T.append(el('h2', 'commune', c)); grille = el('div', 'fiches'); T.append(grille); }
      grille.append(fiche(f));
    }
    const C = v === 'livraison' ? reste.filter(plusTard).sort(trier[v]) : [];
    if (!A.length) T.append(el('p', 'vide', !lu ? 'Chargement…' : C.length ? 'Rien d’autre à livrer aujourd’hui.' : v === 'livraison' ? 'Rien à livrer pour l’instant.' : 'Aucun retrait pour l’instant.'));
    if (v === 'livraison') {                                               // sorties de la tournée du jour ; si le client écrit depuis, son nom se voit sans déplier
      const P = $('#plustard'), M = el('div', 'fiches'), dit = C.filter(f => (f.msg || []).some(m => Date.parse(m[0]) > Date.parse(tard[f.g]))).map(f => complet(f.n).split(' ')[0]);
      for (const f of C) M.append(fiche(f)); P.querySelector('div').replaceChildren(M);
      P.hidden = !C.length; P.querySelector('summary').textContent = 'Plus tard (' + C.length + ')' + (dit.length ? ' : ' + dit.join(', ') + (dit.length > 1 ? ' ont écrit' : ' a écrit') : '');
    }
    for (const f of B) L.append(fiche(f)); D.querySelector('div').replaceChildren(L);
    D.hidden = !B.length; D.querySelector('summary').textContent = MOT[v][0].toUpperCase() + MOT[v].slice(1) + ' aujourd’hui (' + B.length + ')';
  }
}
/* ---------- Le lien Google Maps du lieu ---------- */
// Le lieu, comme Google Maps le comprend : « En face de Carrefour Arue (avant 15 h) » donne « Carrefour Arue ». Un lien ou des coordonnées écrits dans la case passent avant.
const PRES = "(?:juste )?(?:en face|face|a cote|a l'arriere|derriere|devant|pres|a proximite|proche|au dessus|en dessous|a l'entree|au niveau|avant|apres|entre|vers)(?: (?:de l'|de la|de|du|des|d'|a l'|a la|au|aux|a|le|la|les|l'))?";
const VAGUE = /^(?:\S+ )?(?:residence|maison|domicile|immeuble|batiment|parking|arret(?: de bus)?|bord de route|ecole|college|magasin|travail)$/;
const ICI = [[/poly(?:nesie)?(?: la)? ?1(?:ere|re)/, 'Polynésie la 1ère'], [/^(?:rond ?point )?(?:unif|upf)$/, "Université de la Polynésie française"], [/^daf$/, 'Direction des affaires foncières'], [/^(?:quai des ferr|gare maritime)/, 'Gare maritime de Papeete']];
function carte(u, v) {
  if (/^Commune/.test(u)) u = '';
  const lien = v.match(/https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6}|maps\.apple\.com)[^\s;]*/i); if (lien) return lien[0];
  const maps = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q), xy = v.match(/-\s?1[5-9][.,]\d{3,}\s*[,; ]\s*-\s?1[45]\d[.,]\d{3,}/); if (xy) return maps(xy[0].match(/1\d+[.,]\d+/g).map(n => '-' + n.replace(',', '.')).join(','));
  const plat = nu(v.replace(/[’`´]/g, "'")); if (plat.length !== v.length) return maps(v + ', ' + u);     // lettres inattendues : tel quel
  let a = 0, b = v.length;                                                 // on garde v[a…b], en cherchant dans le texte sans accents
  const coupe = re => { const m = plat.slice(a, b).match(re); if (m && m.index > 1) b = a + m.index; };
  const saute = re => { const m = plat.slice(a, b).match(re); if (m && m.index === 0 && m[0].length < b - a - 2) a += m[0].length; };
  coupe(/\s+[—–-]\s+|\s*[;/|·]\s*|\s*\(/);
  const entree = () => { saute(new RegExp('^' + PRES + '\\s*')); saute(/^(?:chez|au|aux|a la|a l'|dans|ou|la|le|les)\s+|^[al]'/); };
  entree();
  coupe(/[\s,]+(?:de|a partir de|jusqu'a|avant|apres|vers|entre)\s+\d{1,2}\s?(?:h|:)/); coupe(/[\s,]+(?:en semaine|uniquement|livraison|appeler|rdv|bp\s?\d|tel\b|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b)/);
  const p = plat.slice(a, b).match(new RegExp('[\\s,]+' + PRES + '\\b')); let en = '';
  if (p && VAGUE.test(plat.slice(a, a + p.index)) && b - a - p.index - p[0].length > 2) { en = v.slice(a, a + p.index).replace(/\S*(?:r[ée]sidence|maison|domicile|immeuble|b[âa]timent|parking|arr[êe]t|bus|bord|route|[ée]cole|coll[èe]ge|magasin|travail)\S*/gi, '').trim(); a += p.index; saute(/^[\s,]+/); entree(); } else if (p && p.index > 1) b = a + p.index; coupe(/[\s,]+cote (?:mer|montagne|route|terre)/); coupe(/[\s,]+(?:\d+ ?(?:er|e|eme|ieme) etage|portail|maison)/);
  let t = v.slice(a, b).replace(/[\s,.:]+$/, ''); for (const [re, mot] of ICI) if (re.test(nu(t))) t = mot;
  const ville = u.replace(/\s*\(.*$/, ''), quartier = (u.match(/\(([^)]+)\)/) || [])[1];
  if (t.length < 3 || /^(?:a livrer|livraison|appeler|si |pk ?\d|bp ?\d|\d+ \S+$)/.test(nu(t))) return '';                       // un PK : les bornes de la route valent mieux qu'un faux point
  return maps([t, en && en.split(' ').length < 2 && /^[A-ZÀ-Ý]/.test(en) && en, quartier && !nu(t).includes(nu(quartier)) && quartier, !nu(t).includes(nu(ville)) && ville, rang(u) < 60 ? 'Tahiti' : 'Polynésie française'].filter(Boolean).join(', '));
}
const EPINGLE = 'M12 21.5s7-6.6 7-12a7 7 0 0 0-14 0c0 5.4 7 12 7 12zM12 12a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2z';
const TEL = 'M5 3.5h3.6l1.7 4.4-2.2 1.6a12 12 0 0 0 6.4 6.4l1.6-2.2 4.4 1.7V19a1.8 1.8 0 0 1-1.9 1.8C10.7 20.3 3.7 13.3 3.2 5.4A1.8 1.8 0 0 1 5 3.5z';
/* ---------- Ce que le client a écrit dans Messenger ---------- */
const LIENS = /(https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6}|maps\.apple\.com)\S*)|(https?:\/\/\S+)|((?:\+?689[ .-]?)?(?:8[79]|4\d)(?:[ .-]?\d{2}){3}(?!\d))/gi;
const quandDit = t => { const d = new Date(t), j = new Date(); j.setHours(0, 0, 0, 0); return (d >= j ? '' : d >= j - 864e5 ? 'hier, ' : d.toLocaleDateString('fr-FR', { weekday: 'long' }) + ', ') + heure(d); };
const depliees = new Set();
function messagesDe(M, id) {                                               // les deux derniers se voient, le reste se déplie
  const k = el('div', 'dits'), long = M.length > 2 || M.some(m => m[1].length > 115 || m[1].split('\n').length > 3); k.append(el('span', '', 'Dans Messenger'));
  M.forEach(([t, x], i) => {
    const p = el('p', i < M.length - 2 ? 'avant' : ''); p.append(el('b', '', quandDit(t)), ' '); let ici = 0;
    for (const m of x.matchAll(LIENS)) {
      if (m[3] && /\d/.test(x[m.index - 1] || '')) continue;
      p.append(x.slice(ici, m.index)); ici = m.index + m[0].length; if (m[2]) { p.append('[lien]'); continue; }
      const a = el('a', '', m[1] ? 'sa position' : m[0]); if (m[1]) { a.href = m[1]; a.target = '_blank'; a.rel = 'noopener'; } else a.href = 'tel:' + numeros(m[0])[0].appel; p.append(a);
    }
    p.append(x.slice(ici)); k.append(p);
  });
  if (!long) return k;
  const b = el('button'), voir = () => { k.classList.toggle('tout', depliees.has(id)); b.textContent = depliees.has(id) ? 'Réduire' : 'Tout lire'; b.setAttribute('aria-expanded', depliees.has(id)); };
  b.type = 'button'; b.onclick = () => { depliees.has(id) ? depliees.delete(id) : depliees.add(id); voir(); }; voir(); k.append(b); return k;
}
function fiche(f) {
  const L = desCmds(f).filter(l => !/^suppl/i.test(l.m)), k = el('article', 'fiche'), faits = L.filter(l => etat(l.c) === 'imprime').length, u = ou(f);
  k.append(el('h3', '', complet(f.n)));
  const lieu = el('p', 'lieu'); if (u) lieu.append(el('b', '', u)); const v = f.v.replace(/\s*https?:\/\/\S+/g, '').replace(/^\s*[;:,]\s*/, '').trim(); if (v) lieu.append((u ? ' : ' : '') + v); if (u && !f.v) lieu.append(' : lieu à demander'); if (u || v) k.append(lieu);
  if (faits < L.length) k.append(el('p', '', faits ? faits + ' sur ' + L.length + ' imprimés' : L.length > 1 ? 'Pas encore imprimés' : 'Pas encore imprimé'));
  if (f.msg && f.msg.length) k.append(messagesDe(f.msg, f.g));
  const G = el('div', 'gros'), gros = (d, mot, href) => { const a = el('a', 'tel'), s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); s.append(svg('path', { d })); a.href = href; a.append(s, mot); G.append(a); return a; };
  const plan = u && f.v ? carte(u, f.v) : '';
  if (plan) { const a = gros(EPINGLE, 'Google Maps', plan); a.classList.add('plan'); a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', 'Voir le lieu de ' + complet(f.n) + ' sur Google Maps'); }
  for (const n of numeros(f.t)) gros(TEL, n.mot, 'tel:' + n.appel);
  if (G.childNodes.length) k.append(G);
  const sous = el('p', 'argent'); k.append(sous);
  const M = el('div', 'minis');
  for (const l of L) { const m = el('div', 'mini' + (etat(l.c) === 'imprime' ? '' : ' pas')), b = el('button'); b.type = 'button'; b.setAttribute('aria-label', 'Voir ' + nomDe(l.c) + ' en grand'); b.append(imageDe(l)); b.onclick = () => agrandir(l.c); minis[l.c] = b; m.append(b, el('span', '', nomDe(l.c).slice(0, 34) + (l.q > 1 ? ' × ' + l.q : ''))); M.append(m); }
  k.append(M);
  const cases = el('div', 'cases'), b = {}, qui = complet(f.n).split(' ')[0];
  const boite = (v, mot, f2) => { const x = el('button', 'case'), i = el('i'), s = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); s.append(svg('path', { d: COCHE })); x.type = 'button'; x.setAttribute('role', 'checkbox'); x.setAttribute('aria-label', mot + ', ' + complet(f.n)); x.dataset.remise = v + '-' + f.g; i.append(s); x.append(i, mot); x.onclick = f2; cases.append(x); b[v] = x; };
  boite('livre', u ? 'Livré' : 'Récupéré', () => remettre(f, 'livre', !livre(f), qui));
  if (f.s !== 'paye' || f.p) boite('paye', 'Payé', () => remettre(f, 'paye', !regle(f), qui));
  if (u && !desCmds(f).every(l => l.l)) boite('tard', 'Plus tard', () => repousser(f, !(f.g in tard), qui));
  k.append(cases); fichesDessinees[f.g] = { k, b, f, sous }; return k;
}
// « Plus tard » : la commande sort de la tournée du jour et se range en bas de l'onglet. Rien ne change dans le tableur.
function repousser(f, oui, qui) {
  const avant = tard[f.g] || '', noter = q => { if (q) tard[f.g] = q; else delete tard[f.g]; tardDit[f.g] = q; garderTard(); tournee(); peindre(); if (partage) programmer(1500); };
  if (navigator.vibrate) navigator.vibrate(12);
  noter(oui ? new Date().toISOString() : '');
  annoncer(qui + (oui ? ' : plus tard, en bas de la page.' : ' : de retour dans la tournée.'), ['Annuler', () => { annonce = null; noter(avant); }], 5000);
}
async function envoyerTard() {
  const lot = { ...tardDit }, fini = () => { for (const g in lot) if (tardDit[g] === lot[g]) delete tardDit[g]; garderTard(); };
  try { await demander({ demande: 'tard', tard: lot }); fini(); ecrit = Date.now(); essais = 0; hors = ''; }
  catch (e) { if (e && e.dit && !e.refuse) return fini(); rate(e); if (code) programmer(Math.min(6e4, 4e3 * 2 ** essais++)); }
  peindre();
}
function remettre(f, quoi, valeur, qui) {
  const avant = remises[f.g] ? { ...remises[f.g] } : null, base = quoi === 'livre' ? desCmds(f).every(l => l.l) : f.s === 'paye';
  const r = { ...(avant || {}), cmds: desCmds(f).map(l => l.c), [quoi]: valeur, coche: new Date().toISOString() };
  if (valeur === base && !volRemises) delete r[quoi];
  if ('livre' in r || 'paye' in r) remises[f.g] = r; else delete remises[f.g];
  garde.mettre('remises', remises); if (navigator.vibrate) navigator.vibrate(12); programmer(2200); peindre();
  const a = argent(f), m = MOT[genre(f)], mot = quoi === 'livre' ? (valeur ? qui + ' : ' + m + '.' + (a.alerte ? ' ' + a.mot + '.' : '') : qui + ' : pas ' + m + '.') : valeur ? qui + ' : payé.' : qui + ' : pas payé.';
  annoncer(mot, ['Annuler', () => { if (volRemises) remises[f.g] = { ...r, [quoi]: !valeur, coche: new Date().toISOString() }; else if (avant) remises[f.g] = avant; else if (remises[f.g]) delete remises[f.g]; else remises[f.g] = { cmds: r.cmds, [quoi]: !valeur, coche: new Date().toISOString() }; garde.mettre('remises', remises); annonce = null; programmer(600); peindre(); }], 5000);
}
async function envoyerRemises() {
  volRemises = true; peindre(); const dit = [];
  for (const g of Object.keys(remises)) {
    const r = remises[g], f = (fiches || []).find(x => x.g === g); if (!f) { delete remises[g]; continue; }
    try {
      await demander({ demande: 'livraison', cmds: r.cmds, ...('livre' in r ? { livre: r.livre } : {}), ...('paye' in r ? { paye: r.paye } : {}) });
      if ('livre' in r) for (const l of desCmds(f)) l.l = r.livre ? 1 : 0;
      if ('paye' in r && r.paye && f.s !== 'paye') { f.avant = f.du; f.statutAvant = f.s; f.du = 0; f.s = 'paye'; f.p = true; }
      else if ('paye' in r && !r.paye && f.p) { f.du = f.avant || 0; f.s = f.statutAvant || 'acompte'; f.p = false; if (!f.du) aRelire = true; }
      if (remises[g] === r) delete remises[g];
      ecrit = Date.now(); essais = 0; hors = ''; garderListe();
      dit.push(complet(f.n).split(' ')[0] + ' : ' + [...('livre' in r ? [(r.livre ? '' : 'pas ') + MOT[genre(f)]] : []), ...('paye' in r ? [r.paye ? 'payé' : 'pas payé'] : [])].join(' et ') + ', c’est noté.');
    } catch (e) {
      if (e && e.dit && !e.refuse) { if (remises[g] === r) delete remises[g]; dit.push(complet(f.n) + ' : ' + e.dit + '. Dis-le à Claude.'); continue; }   // le tableur refuse : inutile d'insister
      rate(e); if (code) programmer(Math.min(6e4, 4e3 * 2 ** essais++)); break;
    }
  }
  volRemises = false; garde.mettre('remises', remises); composer();
  if (dit.length) annoncer(dit.join(' '), null, dit.join('').length > 70 ? 12000 : 5000);
}
function peindreRemises() {
  for (const v in MOT) {
    const L = (fiches || []).filter(f => !livre(f) && genre(f) === v && !plusTard(f)), du = L.reduce((n, f) => n + argent(f).du, 0), p = L.filter(pret).length, r = v === 'retrait';
    $('#ong-' + v + ' b').textContent = L.length || '';
    $('#vue-' + v + ' .resume').textContent = !lu || !L.length ? '' : plus(L.length, r ? 'commande à retirer' : 'commande à livrer', r ? 'commandes à retirer' : 'commandes à livrer') + (r && p < L.length ? ', dont ' + plus(p, 'prête', 'prêtes') : '') + '.' + (du ? ' ' + francs(du) + ' à encaisser.' : '');
  }
  for (const g in fichesDessinees) {
    const { k, b, f, sous } = fichesDessinees[g], a = argent(f);
    if (livre(f)) k.dataset.l = 1; else delete k.dataset.l;
    b.livre.setAttribute('aria-checked', livre(f)); if (b.paye) b.paye.setAttribute('aria-checked', regle(f)); if (b.tard) b.tard.setAttribute('aria-checked', f.g in tard);
    sous.textContent = a.mot; sous.classList.toggle('du', !!a.alerte);
  }
}
function montrer(v) {
  vue = v in ONGLETS ? v : 'imprimer'; garde.mettre('vue', vue); $('#onglets').hidden = !fiches; const vu = fiches ? vue : 'imprimer';
  for (const x in ONGLETS) { $('#vue-' + x).hidden = x !== vu; $('#ong-' + x).setAttribute('aria-selected', x === vu); }
  $('#titre').textContent = ONGLETS[vu];
  for (const c in minis) { const d = minis[c].firstChild; if (d && d.pose) requestAnimationFrame(d.pose); }
  for (const c in cartes) { const d = cartes[c].photo.firstChild; if (d && d.pose) requestAnimationFrame(d.pose); }
}
for (const x in ONGLETS) $('#ong-' + x).onclick = () => { montrer(x); peindre(); scrollTo(0, 0); };

/* ---------- Une photo en grand ---------- */
let grandes = {};
function agrandir(c) {
  const l = ligne(c); if (!l) return; ouverte = c;
  const im = imageDe(l); $('#grandphoto').replaceChildren(im); $('#grandnom').textContent = nomDe(c) + (l.q > 1 ? ' × ' + l.q : '');
  $('#granddetail').textContent = [prenom(l.cl), l.w, l.t ? decrire(l) : '', c].filter(Boolean).join(' · ');
  $('#grandcases').replaceChildren(); grandes = boites(l, $('#grandcases')); poserCases(grandes, etat(c));
  $('#grand').showModal(); if (im.pose) requestAnimationFrame(im.pose);
}
$('#fermer').onclick = () => $('#grand').close();
$('#grand').onclick = e => { if (e.target === $('#grand')) $('#grand').close(); };
$('#grand').onclose = () => { const k = cartes[ouverte]; ouverte = ''; $('#grandphoto').replaceChildren(); if (k) k.photo.focus({ preventScroll: true }); };

/* ---------- Entrer, sortir ---------- */
function demanderCode(mot) {
  code = ''; garde.mettre('code', null); garde.mettre('liste', null); lignes = []; fiches = null; lu = 0; hors = ''; annonce = null; dessinee = '';
  montrerDansAdresse(); if ($('#grand').open) $('#grand').close();
  for (const s of ['#comptes', '#maj', '#finis', '#impayes', '#rappel', '#pied', '#barre', '#onglets', '#vue-livraison', '#vue-retrait']) $(s).hidden = true;
  for (const s of ['#liste', '#listefinis']) $(s).replaceChildren(); for (const e of document.querySelectorAll('.tournee,.livres>div,.plustard>div,.resume')) e.replaceChildren(); tourneeDessinee = ''; $('#titre').textContent = ONGLETS.imprimer; $('#entree').hidden = false; $('#codemot').textContent = mot || '';
}
$('#entree').onsubmit = e => {
  e.preventDefault(); const c = lireCode($('#code').value);
  if (!c) { $('#codemot').textContent = 'Le code a 12 lettres et chiffres.'; return; }
  code = c; garde.mettre('code', code); attente = garde.lire('attente', {}); remises = garde.lire('remises', {}); tard = garde.lire('tard', {}); tardDit = garde.lire('tarddit', {}); $('#code').value = ''; $('#code').blur(); entrer();
};
$('#oublier').onclick = () => {
  if (enAttente() && !$('#oublier').dataset.sur) { $('#oublier').dataset.sur = 1; $('#oublier').textContent = 'Des cases ne sont pas parties. Oublier quand même ?'; return; }
  attente = {}; remises = {}; tard = {}; tardDit = {}; for (const k of ['attente', 'remises', 'tard', 'tarddit']) garde.mettre(k, null); if ('caches' in window) caches.delete('photos').catch(() => {});
  delete $('#oublier').dataset.sur; $('#oublier').textContent = 'Oublier ce téléphone'; demanderCode('');
};
let invite = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; aider(); });
addEventListener('appinstalled', () => { invite = null; aider(); });
$('#installer').onclick = async () => { const i = invite; invite = null; if (i) { i.prompt(); await i.userChoice.catch(() => {}); } aider(); };
function aider() {
  $('#installer').hidden = !invite || INSTALLEE;
  $('#ajout').hidden = INSTALLEE || !(invite || IPHONE);
  $('#ajout').textContent = invite ? 'Pour l’avoir comme une appli, avec son icône :' : 'Pour l’avoir comme une appli : touche Partager, puis « Sur l’écran d’accueil ».';
}
function entrer() {
  $('#entree').hidden = true; $('#pied').hidden = $('#rappel').hidden = false; montrerDansAdresse(); aider();
  montrer(vue); composer(); chargerPhotos(); relire(true); if (enAttente()) programmer(400);
}

addEventListener('hashchange', () => { const c = lireCode(location.hash.slice(1)); if (c && c !== code) { code = c; garde.mettre('code', c); garde.mettre('liste', null); lignes = []; fiches = null; lu = 0; dessinee = ''; entrer(); } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (enAttente()) programmer(0); return; }                              // il range le téléphone : les cases partent tout de suite
  if (Date.now() - lu > 12e3) relire(); if (enAttente()) programmer(300);
});
addEventListener('online', () => { essais = 0; hors = ''; relire(true); if (enAttente()) programmer(300); });
addEventListener('offline', () => { hors = 'Pas de connexion.'; peindre(); });
setInterval(() => { if (!document.hidden) { relire(); if (enAttente() && !vol && !volRemises) programmer(0); } }, 45e3);

if (!IPHONE) { const m = el('link'); m.rel = 'manifest'; m.href = 'manifest.webmanifest'; document.head.append(m); }   // sur iPhone, l'icône doit garder l'adresse avec le code
// Une nouvelle version du site se met en place toute seule, dès que rien n'est en train de partir.
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, deja = !!sw.controller; let neuve = false;
  const recharger = () => { if (vol || volRemises || $('#grand').open || !$('#entree').hidden) setTimeout(recharger, 3e3); else location.reload(); };
  sw.addEventListener('controllerchange', () => { if (deja && !neuve) { neuve = true; recharger(); } });
  sw.register('sw.js').then(r => { const voir = () => { if (!document.hidden) r.update().catch(() => {}); }; document.addEventListener('visibilitychange', voir); setInterval(voir, 6e5); }).catch(() => {});
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if (code) entrer(); else demanderCode('');
}
