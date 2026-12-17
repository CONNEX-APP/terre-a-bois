/* La Terre à bois — Chez les Marchand
   Carte hors ligne des lots du cadastre, boussole « trouver la ligne », essences, points et lignes.
   Basée sur l'app du Domaine du Doré Noir (CONNEX-APP). */
'use strict';
const APP_VERSION = '1.1.1';

/* Serveur de données facultatif (Google Apps Script, voir google-apps-script/Code.gs).
   Avec le serveur : Kevin, son chum et son frère voient et modifient les mêmes données.
   Laisser vide : les données restent sur l'appareil et se partagent avec MENU → Exporter
   (puis en remplaçant data/terre.json sur GitHub). */
const API = 'https://script.google.com/macros/s/AKfycbya1q5nsYXKAmFRrCWpt1RXBf1TNPCtVQ0luqcDp2DP1gnjKH8TM0CA2l-A3nXDAQ6nGw/exec';

const TILEJSON = 'https://tiles.openfreemap.org/planet';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const FONT = 'Noto Sans Regular';
const SAT_TILES = 'https://servicesmatriciels.mern.gouv.qc.ca/erdas-iws/ogc/wmts/Imagerie_Continue/Imagerie_GQ/default/GoogleMapsCompatibleExt2:epsg:3857/{z}/{y}/{x}.jpg';
const CADASTRE_URL = 'https://geo.environnement.gouv.qc.ca/donnees/rest/services/Reference/Cadastre_allege/MapServer/0/query';
const TILE_CACHE = 'tuiles-v1', SAT_CACHE = 'satellite-v1', DATA_CACHE = 'donnees-v1';

/* ---------- Listes ---------- */
const ESSENCES = {
  erabliere: { nom: 'Érablière', c: '#E8833A' },
  feuillus: { nom: 'Feuillus mélangés', c: '#C9A23A' },
  bouleaux: { nom: 'Bouleaux', c: '#EDE6C9' },
  trembles: { nom: 'Trembles / peupliers', c: '#D8D35A' },
  sapiniere: { nom: 'Sapinière', c: '#2E8B57' },
  epinettes: { nom: 'Épinettes (pessière)', c: '#1F6F6A' },
  pins: { nom: 'Pins', c: '#7BB661' },
  cedres: { nom: 'Cèdres (cédrière)', c: '#8FD18A' },
  mixte: { nom: 'Mixte (résineux + feuillus)', c: '#A3863E' },
  plantation: { nom: 'Plantation', c: '#6FB0E0' },
  coupe: { nom: 'Coupe / régénération', c: '#B8937A' },
  humide: { nom: 'Milieu humide / aulnaie', c: '#5A8FA8' },
  autre: { nom: 'Autre', c: '#9A9A9A' },
};
const POINTS = {
  cache: { nom: 'Cache à chevreuil', i: '🪜' },
  saline: { nom: 'Saline', i: '🧂' },
  camera: { nom: 'Caméra', i: '📷' },
  repere: { nom: "Repère d'arpentage trouvé", i: '⊕' },
  ruban: { nom: 'Ruban posé', i: '🎗️' },
  arbre: { nom: 'Arbre marqué', i: '🌲' },
  danger: { nom: 'Danger', i: '⚠️' },
  stationnement: { nom: 'Stationnement', i: '🅿️' },
  abri: { nom: 'Abri / camp', i: '🛖' },
  eau: { nom: 'Source / ponceau', i: '💧' },
  autre: { nom: 'Autre', i: '•' },
};
const LIGNES = {
  ruisseau: { nom: 'Ruisseau', c: '#4FA3D9', w: 3 },
  chemin: { nom: 'Chemin', c: '#E2CD98', w: 5 },
  sentier: { nom: 'Sentier', c: '#FF7A2E', w: 3, d: [2, 1.5] },
  ruban: { nom: 'Ligne marquée au ruban', c: '#FF4FA3', w: 3, d: [1, 1] },
  cloture: { nom: 'Clôture', c: '#D0D0D0', w: 2, d: [3, 1] },
  autre: { nom: 'Autre', c: '#B0B0B0', w: 2 },
};

/* ---------- Outils ---------- */
const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d = null) => { try { const v = localStorage.getItem('tab.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem('tab.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};
const uid = (p) => p + '-' + Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(t, ms = 2600) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, ms); }

/* ---------- Géométrie (mètres locaux) ---------- */
const R = 6371000, rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
let LAT0 = 46.40;
const KX = () => 111320 * Math.cos(rad(LAT0)), KY = 110946;
const toXY = (p) => [p[0] * KX(), p[1] * KY];
const toLL = (xy) => [xy[0] / KX(), xy[1] / KY];
function dist(a, b) {
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const DIRS_L = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const dirCourt = (b) => DIRS[Math.round(b / 45) % 8];
const dirLong = (b) => DIRS_L[Math.round(b / 45) % 8];
const fmtCap = (b) => String(Math.round(b) % 360).padStart(3, '0') + '° ' + dirCourt(b);
function fmtM(m) { if (m >= 1000) return (m / 1000).toFixed(2).replace('.', ',') + ' km'; return (m < 10 ? m.toFixed(1).replace('.', ',') : Math.round(m)) + ' m'; }
function fmtHa(m2) { const ha = m2 / 10000; return ha.toFixed(ha < 10 ? 2 : 1).replace('.', ',') + ' ha (' + (m2 / 4046.86).toFixed(1).replace('.', ',') + ' acres)'; }
function areaM2(ring) {
  let s = 0; const p = ring.map(toXY);
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return Math.abs(s / 2);
}
function lenM(c) { let s = 0; for (let i = 1; i < c.length; i++) s += dist(c[i - 1], c[i]); return s; }
function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > p[1]) !== (yj > p[1])) && (p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function inPoly(p, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  return polys.some((poly) => pointInRing(p, poly[0]) && !poly.slice(1).some((h) => pointInRing(p, h)));
}
const ferme = (c) => (c.length && (c[0][0] !== c[c.length - 1][0] || c[0][1] !== c[c.length - 1][1]) ? c.concat([c[0]]) : c);
// projection d'un point sur un segment (en mètres locaux)
function projSeg(P, A, B) {
  const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
  let t = L2 ? ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
  const F = [A[0] + t * dx, A[1] + t * dy];
  const cross = (dx * (P[1] - A[1]) - dy * (P[0] - A[0])) / (Math.sqrt(L2) || 1); // >0 : à gauche de A→B
  return { t, F, d: Math.hypot(P[0] - F[0], P[1] - F[1]), cross };
}

/* ---------- État ---------- */
let zone = null;          // contour approximatif de la terre (data/zone.json)
let cadastre = null;      // FeatureCollection des lots (coordonnées officielles)
let terre = null;         // données de la terre (lots choisis, points, lignes, zones)
let rings = [];           // contours des lots ciblés (décalés), avec coins
let map, meMarker = null, markers = [];
let pos = null, acc = null, heading = null, gpsSpeedCourse = null;
let fixes = [];           // pour la moyenne quand on reste immobile
let owner = false, satOn = true, lotsOn = true, essOn = true, follow = false;
let suivi = null;         // { ri, dir } : ligne suivie
let outil = null;         // dessin en cours
let pickLots = false;     // mode choix des lots

const VIDE = () => ({ version: 1, maj: null, metaMaj: '', lots: [], voisins: [], decalage: [0, 0], points: [], lignes: [], zones: [], supprimes: {} });
const nowIso = () => new Date().toISOString();
const APPAREIL = (() => { let d = null; try { d = localStorage.getItem('tab.appareil'); if (!d) { d = 'a-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('tab.appareil', d); } } catch (e) { d = 'a-inconnu'; } return d; })();
const visible = (p) => p.vis !== 'moi' || p.auteur === APPAREIL;
function supprimer(coll, id) { terre[coll] = terre[coll].filter((x) => x.id !== id); terre.supprimes[id] = nowIso(); }
function toucherMeta() { terre.metaMaj = nowIso(); }

/* ---------- Données de la terre (partagées) ---------- */
function saveTerre(push = true) {
  terre.maj = nowIso();
  store.set('terre', terre); store.set('dirty', true);
  buildRings(); renderData(); refreshStatus();
  if (push) synchro();
}
async function loadTerre() {
  const local = store.get('terre');
  let pub = null;
  try { pub = await (await fetch('data/terre.json', { cache: 'no-cache' })).json(); } catch (e) {}
  if (local && (!pub || (local.maj || '') >= (pub.maj || '') || API)) terre = local;
  else { terre = pub || VIDE(); }
  terre = Object.assign(VIDE(), terre);
  // première ouverture avec le serveur : partir des lots publiés sur GitHub
  if (API && pub && !terre.lots.length && pub.lots && pub.lots.length) { terre.lots = pub.lots; terre.voisins = pub.voisins || []; terre.metaMaj = pub.metaMaj || ''; }
  store.set('terre', terre);
}
/* Synchro : on envoie toute la terre de l'appareil, le serveur fusionne (le plus récent gagne, point par point)
   et renvoie la version commune. Fonctionne hors ligne : ça repart au retour du réseau. */
let syncEnCours = false, derniereSync = 0;
async function synchro(silencieux = true) {
  if (!API || !navigator.onLine || syncEnCours) { refreshStatus(); return; }
  syncEnCours = true;
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'sync', nip: owner ? store.get('nipClair') : '', data: terre }) });
    const j = await r.json();
    if (j.ok && j.data) {
      const avant = JSON.stringify([terre.lots, terre.voisins, terre.points, terre.lignes, terre.zones]);
      terre = Object.assign(VIDE(), j.data);
      store.set('terre', terre); store.set('dirty', false); derniereSync = Date.now();
      if (JSON.stringify([terre.lots, terre.voisins, terre.points, terre.lignes, terre.zones]) !== avant) { buildRings(); renderData(); if (!silencieux) toast('Données mises à jour'); }
    } else if (!silencieux) toast('Serveur : ' + (j.error || 'refusé'));
  } catch (e) { /* on réessaiera au retour du réseau */ }
  syncEnCours = false; refreshStatus();
}

/* ---------- Cadastre ---------- */
function zoneBbox(bufM = 250, zoneSeule = false) {
  const c = !zoneSeule && rings.length && terre.lots.length ? rings.flatMap((r) => r.ll) : zone.geometry.coordinates[0];
  const lons = c.map((p) => p[0]), lats = c.map((p) => p[1]);
  const dLat = bufM / 111132, dLon = bufM / (111320 * Math.cos(rad(LAT0)));
  return [Math.min(...lons) - dLon, Math.min(...lats) - dLat, Math.max(...lons) + dLon, Math.max(...lats) + dLat];
}
function cadastreQueryUrl() {
  const b = zoneBbox(250, true);
  const q = new URLSearchParams({ geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
    outFields: 'NO_LOT', returnGeometry: 'true', outSR: '4326', f: 'geojson' });
  return CADASTRE_URL + '?' + q.toString();
}
async function loadCadastre(force = false) {
  if (!force) {
    cadastre = store.get('cadastre');
    if (!cadastre) { try { const j = await (await fetch('data/cadastre.geojson')).json(); if (j.features && j.features.length) cadastre = normaliser(j); } catch (e) {} }
    if (cadastre) return true;
  }
  if (!navigator.onLine) return false;
  try {
    const res = await fetch(cadastreQueryUrl(), { mode: 'cors' });
    const j = await res.json();
    if (!j.features) throw new Error(j.error ? j.error.message : 'réponse vide');
    normaliser(j);
    j.recu = new Date().toISOString();
    cadastre = j; store.set('cadastre', j);
    return true;
  } catch (e) { console.warn('[TAB] cadastre', e); return false; }
}
function normaliser(j) { j.features = (j.features || []).filter((f) => f.geometry); j.features.forEach((f) => { const p = f.properties || {}; f.properties = { lot: String(p.lot != null ? p.lot : (p.NO_LOT || '')).replace(/\s/g, '') }; }); return j; }
function calculDecalage() {
  const reps = terre.points.filter((p) => p.type === 'repere' && p.coin && p.recaler);
  if (!reps.length) return [0, 0];
  return [reps.reduce((s, p) => s + p.coord[0] - p.coin[0], 0) / reps.length, reps.reduce((s, p) => s + p.coord[1] - p.coin[1], 0) / reps.length];
}
const shift = (p) => [p[0] + terre.decalage[0], p[1] + terre.decalage[1]];
function lotFeatures(shifted = true) {
  if (!cadastre) return [];
  const nos = terre.lots.length && !pickLots;
  return cadastre.features.filter((f) => !nos || terre.lots.includes(f.properties.lot) || terre.voisins.includes(f.properties.lot)).map((f) => {
    const g = JSON.parse(JSON.stringify(f.geometry));
    if (shifted) { const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; polys.forEach((poly) => poly.forEach((r) => r.forEach((p, i) => { r[i] = shift(p); }))); }
    return { type: 'Feature', properties: { lot: f.properties.lot, choisi: terre.lots.includes(f.properties.lot), voisin: terre.voisins.includes(f.properties.lot) }, geometry: g };
  });
}
// coins : sommets où la ligne tourne de plus de 12°
function coins(ring) {
  const out = [], n = ring.length - 1; // dernier = premier
  for (let i = 0; i < n; i++) {
    const a = toXY(ring[(i - 1 + n) % n]), b = toXY(ring[i]), c = toXY(ring[(i + 1) % n]);
    const b1 = Math.atan2(b[0] - a[0], b[1] - a[1]), b2 = Math.atan2(c[0] - b[0], c[1] - b[1]);
    let d = Math.abs(deg(b2 - b1)) % 360; if (d > 180) d = 360 - d;
    if (d > 12) out.push(i);
  }
  return out;
}
function buildRings() {
  rings = []; terre.decalage = calculDecalage();
  const feats = lotFeatures(true);
  const cibles = terre.lots.length ? feats.filter((f) => f.properties.choisi) : feats;
  cibles.forEach((f) => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    polys.forEach((poly) => {
      const r = poly[0].filter((p, i, a) => i === 0 || dist(p, a[i - 1]) > 0.3);
      if (r.length < 4) return;
      const xy = r.map(toXY), cum = [0];
      for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
      rings.push({ lot: f.properties.lot, ll: r, xy, cum, coins: coins(r), geom: f.geometry });
    });
  });
}

/* ---------- Carte ---------- */
function fc(features) { return { type: 'FeatureCollection', features }; }
function dataLots() { return fc(lotFeatures(true)); }
function dataCoins() {
  const f = [];
  rings.forEach((r) => r.coins.forEach((i) => f.push({ type: 'Feature', properties: { lot: r.lot }, geometry: { type: 'Point', coordinates: r.ll[i] } })));
  return fc(f);
}
// étiquettes à part : si la police ne charge pas (hors ligne), les lignes restent visibles
function centre(ring) { const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]); let c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  if (!pointInRing(c, ring)) c = ring[Math.floor(ring.length / 2)]; return c; }
function dataEtiq() {
  const f = [];
  lotFeatures(true).forEach((x) => { const polys = x.geometry.type === 'Polygon' ? [x.geometry.coordinates] : x.geometry.coordinates;
    const big = polys.reduce((a, b) => (areaM2(b[0]) > areaM2(a[0]) ? b : a));
    f.push({ type: 'Feature', properties: { k: 'lot', t: x.properties.voisin ? x.properties.lot + '\nvoisin' : x.properties.lot, choisi: x.properties.choisi, voisin: x.properties.voisin }, geometry: { type: 'Point', coordinates: centre(big[0]) } }); });
  terre.zones.forEach((z) => { const e = ESSENCES[z.essence] || ESSENCES.autre;
    f.push({ type: 'Feature', properties: { k: 'ess', t: z.nom || e.nom, c: e.c }, geometry: { type: 'Point', coordinates: centre(ferme(z.coords)) } }); });
  return fc(f);
}
function dataEss() {
  return fc(terre.zones.map((z) => ({ type: 'Feature', properties: { id: z.id, c: (ESSENCES[z.essence] || ESSENCES.autre).c, nom: z.nom || (ESSENCES[z.essence] || ESSENCES.autre).nom },
    geometry: { type: 'Polygon', coordinates: [ferme(z.coords)] } })));
}
function dataLignes() {
  return fc(terre.lignes.map((l) => { const t = LIGNES[l.type] || LIGNES.autre;
    return { type: 'Feature', properties: { id: l.id, type: l.type, c: t.c, w: t.w }, geometry: { type: 'LineString', coordinates: l.coords } }; }));
}
function buildStyle() {
  const tpl = store.get('tileTemplate');
  const sources = {
    sat: { type: 'raster', tiles: [SAT_TILES], tileSize: 256, maxzoom: 19, attribution: 'Imagerie © Gouvernement du Québec' },
    zone: { type: 'geojson', data: zone },
    lots: { type: 'geojson', data: dataLots() },
    coins: { type: 'geojson', data: dataCoins() },
    ess: { type: 'geojson', data: dataEss() },
    etiq: { type: 'geojson', data: dataEtiq() },
    lignes: { type: 'geojson', data: dataLignes() },
    cible: { type: 'geojson', data: fc([]) },
    dessin: { type: 'geojson', data: fc([]) },
  };
  const layers = [{ id: 'fond', type: 'background', paint: { 'background-color': '#1B2015' } }];
  if (tpl) {
    sources.omt = { type: 'vector', tiles: [tpl], minzoom: 0, maxzoom: 14,
      attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>' };
    layers.push(
      { id: 'foret', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest']]], paint: { 'fill-color': '#1F2A1A' } },
      { id: 'eau', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#1E3640' } },
      { id: 'cours-eau', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': '#4F86A0', 'line-width': 1.4 } },
      { id: 'routes', type: 'line', source: 'omt', 'source-layer': 'transportation', paint: { 'line-color': '#8A8F7A', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 17, 4] } },
    );
  }
  layers.push({ id: 'satellite', type: 'raster', source: 'sat', layout: { visibility: satOn ? 'visible' : 'none' } });
  if (tpl) layers.push({ id: 'noms-routes', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
    layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': [FONT], 'text-size': 11 },
    paint: { 'text-color': '#ECE6D6', 'text-halo-color': '#14170F', 'text-halo-width': 1.4 } });
  const vis = (on) => ({ visibility: on ? 'visible' : 'none' });
  layers.push(
    { id: 'ess-fill', type: 'fill', source: 'ess', layout: vis(essOn), paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.32 } },
    { id: 'ess-ligne', type: 'line', source: 'ess', layout: vis(essOn), paint: { 'line-color': ['get', 'c'], 'line-width': 1.6 } },
    { id: 'zone-ligne', type: 'line', source: 'zone', layout: vis(!terre.lots.length), paint: { 'line-color': '#F7DBA7', 'line-width': 1.2, 'line-opacity': 0.5, 'line-dasharray': [4, 3] } },
    { id: 'lots-fill', type: 'fill', source: 'lots', layout: vis(lotsOn), paint: { 'fill-color': '#FFE14D', 'fill-opacity': ['case', ['==', ['get', 'choisi'], true], 0.10, 0.0] } },
    { id: 'lots-halo', type: 'line', source: 'lots', filter: ['!=', ['get', 'voisin'], true], layout: vis(lotsOn), paint: { 'line-color': '#000', 'line-opacity': 0.6, 'line-width': ['case', ['==', ['get', 'choisi'], true], 6, 3] } },
    { id: 'voisins-fill', type: 'fill', source: 'lots', filter: ['==', ['get', 'voisin'], true], layout: vis(lotsOn), paint: { 'fill-color': '#FF9A4D', 'fill-opacity': 0.08 } },
    { id: 'voisins-halo', type: 'line', source: 'lots', filter: ['==', ['get', 'voisin'], true], layout: vis(lotsOn), paint: { 'line-color': '#000', 'line-opacity': 0.6, 'line-width': 4 } },
    { id: 'voisins-ligne', type: 'line', source: 'lots', filter: ['==', ['get', 'voisin'], true], layout: vis(lotsOn), paint: { 'line-color': '#FF9A4D', 'line-width': 2, 'line-dasharray': [3, 2] } },
    { id: 'lots-ligne', type: 'line', source: 'lots', filter: ['!=', ['get', 'voisin'], true], layout: vis(lotsOn), paint: { 'line-color': ['case', ['==', ['get', 'choisi'], true], '#FFE14D', '#F2F2F2'], 'line-width': ['case', ['==', ['get', 'choisi'], true], 3, 1.2], 'line-opacity': ['case', ['==', ['get', 'choisi'], true], 1, 0.75] } },
    { id: 'lignes-halo', type: 'line', source: 'lignes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-opacity': 0.5, 'line-width': ['+', ['get', 'w'], 2] } },
    ...Object.entries(LIGNES).map(([k, t]) => ({ id: 'ligne-' + k, type: 'line', source: 'lignes', filter: ['==', ['get', 'type'], k],
      layout: { 'line-cap': t.d ? 'butt' : 'round', 'line-join': 'round' }, paint: Object.assign({ 'line-color': t.c, 'line-width': t.w }, t.d ? { 'line-dasharray': t.d } : {}) })),
    { id: 'cible', type: 'line', source: 'cible', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#FF7A2E', 'line-width': 7, 'line-opacity': 0.9 } },
    { id: 'cible-pied', type: 'line', source: 'cible', filter: ['==', ['get', 'k'], 'pied'], paint: { 'line-color': '#FFFFFF', 'line-width': 2, 'line-dasharray': [1, 1] } },
    { id: 'coins', type: 'circle', source: 'coins', layout: vis(lotsOn), minzoom: 13.5, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3, 18, 7], 'circle-color': '#FF7A2E', 'circle-stroke-color': '#000', 'circle-stroke-width': 1.5 } },
    { id: 'lots-num', type: 'symbol', source: 'etiq', filter: ['==', ['get', 'k'], 'lot'], layout: Object.assign(vis(lotsOn), { 'text-field': ['get', 't'], 'text-font': [FONT], 'text-size': ['case', ['==', ['get', 'choisi'], true], 14, 11], 'text-allow-overlap': false }),
      paint: { 'text-color': ['case', ['==', ['get', 'choisi'], true], '#FFE14D', ['==', ['get', 'voisin'], true], '#FF9A4D', '#FFFFFF'], 'text-halo-color': '#000', 'text-halo-width': 1.6 } },
    { id: 'ess-nom', type: 'symbol', source: 'etiq', filter: ['==', ['get', 'k'], 'ess'], minzoom: 15, layout: Object.assign(vis(essOn), { 'text-field': ['get', 't'], 'text-font': [FONT], 'text-size': 11 }),
      paint: { 'text-color': ['get', 'c'], 'text-halo-color': '#000', 'text-halo-width': 1.4 } },
    { id: 'dessin-fill', type: 'fill', source: 'dessin', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#FF7A2E', 'fill-opacity': 0.2 } },
    { id: 'dessin-ligne', type: 'line', source: 'dessin', paint: { 'line-color': '#FF7A2E', 'line-width': 3, 'line-dasharray': [2, 1] } },
    { id: 'dessin-pts', type: 'circle', source: 'dessin', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#FF7A2E', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } },
  );
  if (tpl) layers.push({ id: 'lieux', type: 'symbol', source: 'omt', 'source-layer': 'place', layout: { 'text-field': ['get', 'name'], 'text-font': [FONT], 'text-size': 12 },
    paint: { 'text-color': '#ECE6D6', 'text-halo-color': '#14170F', 'text-halo-width': 1.4 } });
  return { version: 8, glyphs: GLYPHS, sources, layers };
}
function reloadStyle() { if (map) { map.setStyle(buildStyle()); } }
function renderData() {
  if (!map || !map.getSource('lots')) return;
  setLayerVis(['zone-ligne'], !terre.lots.length || pickLots);
  map.getSource('lots').setData(dataLots());
  map.getSource('coins').setData(dataCoins());
  map.getSource('ess').setData(dataEss());
  map.getSource('lignes').setData(dataLignes());
  map.getSource('etiq').setData(dataEtiq());
  renderMarkers();
}
function renderMarkers() {
  markers.forEach((m) => m.remove()); markers = [];
  terre.points.forEach((p) => {
    if (!visible(p)) return;
    const t = POINTS[p.type] || POINTS.autre;
    const el = document.createElement('div'); el.className = 'pin' + (p.vis === 'moi' ? ' moi' : ''); el.textContent = t.i;
    el.addEventListener('click', (e) => { e.stopPropagation(); fichePoint(p); });
    markers.push(new maplibregl.Marker({ element: el }).setLngLat(p.coord).addTo(map));
  });
}
function setLayerVis(ids, on) { ids.forEach((l) => { if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none'); }); }
function fitZone() {
  const src = terre.lots.length && rings.length ? rings.flatMap((r) => r.ll) : zone.geometry.coordinates[0];
  const lons = src.map((p) => p[0]), lats = src.map((p) => p[1]);
  map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 40, duration: 600 });
}
function initMap() {
  map = new maplibregl.Map({ container: 'map', style: buildStyle(), bounds: zoneBbox(50), fitBoundsOptions: { padding: 30 },
    attributionControl: { compact: true }, maxZoom: 20, dragRotate: false, pitchWithRotate: false });
  map.touchZoomRotate.disableRotation();
  map.on('click', onMapClick);
  map.on('dragstart', () => { if (follow) { follow = false; $('b-loc').classList.remove('on'); } });
  map.on('styledata', () => { if (map.isStyleLoaded()) renderMarkers(); });
  map.once('load', renderMarkers);
}
function onMapClick(e) {
  const ll = [e.lngLat.lng, e.lngLat.lat];
  if (outil) { ajoutSommet(ll); return; }
  if (pickLots) { const f = map.queryRenderedFeatures(e.point, { layers: ['lots-fill', 'lots-ligne'] })[0]; if (f) toggleLot(f.properties.lot); return; }
  const lg = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: Object.keys(LIGNES).map((k) => 'ligne-' + k) })[0];
  if (lg) { const l = terre.lignes.find((x) => x.id === lg.properties.id); if (l) return ficheLigne(l); }
  const ez = map.queryRenderedFeatures(e.point, { layers: ['ess-fill'] })[0];
  const lot = map.queryRenderedFeatures(e.point, { layers: ['lots-fill'] })[0] || lotAt(ll);
  if (ez) { const z = terre.zones.find((x) => x.id === ez.properties.id); if (z) return ficheZone(z, lot); }
  if (lot) return ficheLot(lot.properties ? lot.properties.lot : lot.lot, ll);
  fermerFiche();
}
function lotAt(ll) {
  const f = lotFeatures(true).find((x) => inPoly(ll, x.geometry));
  return f ? { lot: f.properties.lot } : null;
}

/* ---------- GPS, moyenne et boussole ---------- */
function startGps() {
  if (!('geolocation' in navigator)) { toast('GPS non disponible sur cet appareil.'); return; }
  if (startGps.on) return; startGps.on = true;
  navigator.geolocation.watchPosition(onPos, (err) => {
    startGps.on = false;
    toast(err.code === 1 ? 'Localisation refusée : active-la dans Réglages → Confidentialité → Service de localisation.' : 'GPS indisponible pour le moment.', 4500);
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
function onPos(p) {
  const raw = [p.coords.longitude, p.coords.latitude], a = p.coords.accuracy || 30;
  if (typeof p.coords.heading === 'number' && !isNaN(p.coords.heading) && (p.coords.speed || 0) > 0.6) gpsSpeedCourse = p.coords.heading;
  // Moyenne : tant qu'on reste dans un rayon de ~5 m, on fait la moyenne pondérée des positions
  if (fixes.length) {
    const m = moyenne(fixes);
    if (dist(m.p, raw) > Math.max(6, a * 0.8)) fixes = [];
  }
  fixes.push({ p: raw, a, t: Date.now() }); if (fixes.length > 60) fixes.shift();
  const m = moyenne(fixes);
  pos = fixes.length >= 4 ? m.p : raw;
  acc = fixes.length >= 4 ? m.a : a;
  if (!meMarker) { const el = document.createElement('div'); el.className = 'me'; meMarker = new maplibregl.Marker({ element: el }).setLngLat(raw).addTo(map); }
  else meMarker.setLngLat(raw);
  const box = $('gps-box'); box.hidden = false;
  box.innerHTML = 'GPS ±' + Math.round(a) + ' m' + (fixes.length >= 4 ? '<br><span style="color:#9BC26B">moyenne ' + fixes.length + ' pos. ±' + acc.toFixed(1).replace('.', ',') + ' m</span>' : '');
  if (follow) map.easeTo({ center: raw, duration: 500 });
  if (!$('ligne').hidden) majLigne();
}
function moyenne(list) {
  let sw = 0, x = 0, y = 0;
  list.forEach((f) => { const w = 1 / (f.a * f.a); sw += w; x += f.p[0] * w; y += f.p[1] * w; });
  const best = Math.min(...list.map((f) => f.a));
  // précision estimée : meilleure précision divisée par √n (plafonnée)
  return { p: [x / sw, y / sw], a: Math.max(best / Math.sqrt(list.length), 1.5) };
}
async function enableCompass() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') { toast('Boussole refusée.'); return; }
    }
    if (enableCompass.on) return; enableCompass.on = true;
    window.addEventListener('deviceorientation', (e) => {
      let h = null;
      if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;
      else if (e.absolute && typeof e.alpha === 'number') h = 360 - e.alpha;
      if (h === null) return;
      const o = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      heading = (h + o + 360) % 360;
      if (!$('ligne').hidden) majFleche();
    });
    $('ln-compass').classList.add('on'); toast('Boussole activée : tiens le téléphone à plat.');
  } catch (e) { toast('Boussole indisponible.'); }
}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    if (!on && wakeLock) { wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}

/* ---------- Trouver la ligne ---------- */
let cibleBearing = null, derniereD = null;
function plusProche(P) {
  let best = null;
  rings.forEach((r, ri) => {
    for (let i = 0; i < r.xy.length - 1; i++) {
      const pr = projSeg(P, r.xy[i], r.xy[i + 1]);
      if (!best || pr.d < best.d) best = Object.assign(pr, { ri, i });
    }
  });
  return best;
}
function prochSurRing(P, ri) {
  const r = rings[ri]; let best = null;
  for (let i = 0; i < r.xy.length - 1; i++) { const pr = projSeg(P, r.xy[i], r.xy[i + 1]); if (!best || pr.d < best.d) best = Object.assign(pr, { ri, i }); }
  return best;
}
function ouvrirLigne() {
  if (!cadastre) { toast('Les lignes de lots ne sont pas encore chargées : MENU → Télécharger.'); return; }
  fermerFiche(); fermerSheet();
  $('ligne').hidden = false; startGps(); keepAwake(true);
  if (!enableCompass.on && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') enableCompass();
  majLigne();
}
function fermerLigne() { $('ligne').hidden = true; suivi = null; $('ln-follow').textContent = 'SUIVRE LA LIGNE'; $('ln-follow').classList.remove('on'); $('ln-suivi').hidden = true; setCible([]); keepAwake(false); }
function setCible(f) { if (map && map.getSource('cible')) map.getSource('cible').setData(fc(f)); }
function ancreLot(P) { // dans quel lot suis-je ?
  const feats = lotFeatures(true);
  const ici = feats.find((f) => inPoly(toLL(P), f.geometry));
  return ici ? ici.properties : null;
}
function majLigne() {
  $('ln-acc').textContent = acc ? '±' + acc.toFixed(acc < 10 ? 1 : 0).replace('.', ',') + ' m' : '—';
  if (!pos) { $('ln-dir').textContent = 'Recherche du GPS…'; return; }
  if (!rings.length) { $('ln-dir').textContent = 'Aucune ligne de lot chargée.'; return; }
  const P = toXY(pos);
  const best = suivi ? prochSurRing(P, suivi.ri) : plusProche(P);
  const r = rings[best.ri];
  const A = r.xy[best.i], B = r.xy[best.i + 1];
  const Fll = toLL(best.F);
  cibleBearing = bearing(pos, Fll);
  // côté
  const ici = ancreLot(P), side = $('ln-side');
  if (terre.lots.length) {
    const dedans = ici && ici.choisi;
    side.textContent = dedans ? 'DANS VOTRE TERRE · lot ' + ici.lot : (ici && ici.voisin ? 'TERRE VOISINE · lot ' + ici.lot : 'HORS DE VOTRE TERRE' + (ici ? ' · lot ' + ici.lot : ''));
    side.className = 'side ' + (dedans ? 'in' : 'out');
  } else { side.textContent = ici ? 'Lot ' + ici.lot : 'Hors des lots chargés'; side.className = 'side'; }
  $('ln-dist').textContent = fmtM(best.d); derniereD = best.d;
  // sens de la ligne : celui le plus proche de la direction où je regarde/marche
  let segB = bearing(toLL(A), toLL(B));
  let dir = suivi ? suivi.dir : 1;
  if (!suivi) { const h = heading != null ? heading : gpsSpeedCourse; if (h != null && Math.abs(((segB - h + 540) % 360) - 180) > 90) dir = -1; }
  if (dir < 0) segB = (segB + 180) % 360;
  $('ln-cap').textContent = fmtCap(segB);
  // prochain coin dans ce sens
  const s = r.cum[best.i] + best.t * (r.cum[best.i + 1] - r.cum[best.i]), tot = r.cum[r.cum.length - 1];
  let dCoin = null;
  if (r.coins.length) {
    const ds = r.coins.map((ci) => { let d = (r.cum[ci] - s) * dir; if (d < 0.5) d += tot; return d; });
    dCoin = Math.min(...ds);
  }
  $('ln-coin').textContent = dCoin == null ? '—' : fmtM(dCoin);
  if (suivi) {
    // dérive : >0 = je suis à gauche de la ligne (en regardant dans le sens suivi)
    const off = best.cross * dir;
    const cote = off > 0 ? 'gauche' : 'droite', retour = off > 0 ? 'droite' : 'gauche';
    $('ln-derive').innerHTML = best.d < Math.max(2, (acc || 5) * 0.5) ? '<b style="color:#9BC26B">SUR LA LIGNE</b> · cap ' + fmtCap(segB)
      : 'Tu dérives de <b>' + fmtM(best.d) + '</b> à ' + cote + ' → reviens vers la <b>' + retour + '</b>';
    const pct = Math.max(-50, Math.min(50, -off * 2.5)); // 20 m = bord
    const bar = $('ln-bar'); bar.style.left = (pct < 0 ? 50 + pct : 50) + '%'; bar.style.width = Math.abs(pct) + '%';
    $('ln-dir').textContent = 'Lot ' + r.lot + ' · cap à suivre ' + fmtCap(segB);
  } else {
    $('ln-dir').textContent = best.d < 3 ? 'Tu es sur la ligne du lot ' + r.lot : 'Ligne du lot ' + r.lot + ' vers le ' + dirLong(cibleBearing);
  }
  setCible([{ type: 'Feature', properties: { k: 'seg' }, geometry: { type: 'LineString', coordinates: [toLL(A), toLL(B)] } },
    { type: 'Feature', properties: { k: 'pied' }, geometry: { type: 'LineString', coordinates: [pos, Fll] } }]);
  suivi && (suivi.segB = segB);
  majFleche();
}
function majFleche() {
  // en mode suivi, près de la ligne : la flèche montre le sens de la ligne; sinon elle pointe vers la ligne
  const target = suivi && suivi.segB != null && derniereD != null && derniereD < Math.max(4, (acc || 5) * 0.6) ? suivi.segB : cibleBearing;
  if (target == null) return;
  const rot = heading == null ? target : target - heading;
  $('ln-arrow').style.transform = 'rotate(' + rot + 'deg)';
  $('ln-n').style.transform = 'translateX(-50%) rotate(' + (heading == null ? 0 : -heading) + 'deg)';
}
function toggleSuivi() {
  if (suivi) { suivi = null; $('ln-follow').textContent = 'SUIVRE LA LIGNE'; $('ln-follow').classList.remove('on'); $('ln-suivi').hidden = true; majLigne(); return; }
  if (!pos || !rings.length) { toast('Attends d\'avoir le GPS.'); return; }
  const P = toXY(pos), best = plusProche(P), r = rings[best.ri];
  let segB = bearing(toLL(r.xy[best.i]), toLL(r.xy[best.i + 1])), dir = 1;
  const h = heading != null ? heading : gpsSpeedCourse;
  if (h != null && Math.abs(((segB - h + 540) % 360) - 180) > 90) dir = -1;
  suivi = { ri: best.ri, dir };
  $('ln-follow').textContent = 'INVERSER LE SENS'; $('ln-follow').classList.add('on'); $('ln-suivi').hidden = false;
  $('ln-follow').onclick = () => { if (suivi) { suivi.dir *= -1; majLigne(); toast('Sens inversé'); } };
  $('ln-close').textContent = 'ARRÊTER';
  majLigne();
}

/* ---------- Fiches ---------- */
function fermerFiche() { $('fiche').hidden = true; }
function fiche(html, actions) {
  const el = $('fiche'); el.innerHTML = html + '<div class="row" id="fiche-act"></div>'; el.hidden = false;
  const row = el.querySelector('#fiche-act');
  (actions || []).concat([['FERMER', fermerFiche, 'ghost']]).forEach(([t, fn, cls]) => {
    const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.textContent = t; b.onclick = fn; row.appendChild(b);
  });
}
function distIci(ll) { return pos ? ' · à ' + fmtM(dist(pos, ll)) + ' (' + dirLong(bearing(pos, ll)) + ')' : ''; }
function ficheLot(lot, ll) {
  const f = lotFeatures(true).filter((x) => x.properties.lot === lot);
  const a = f.reduce((s, x) => s + (x.geometry.type === 'Polygon' ? [x.geometry.coordinates] : x.geometry.coordinates).reduce((t, p) => t + areaM2(p[0]), 0), 0);
  const choisi = terre.lots.includes(lot), voisin = terre.voisins.includes(lot);
  const act = [];
  if (owner) act.push([choisi ? 'RETIRER DE NOTRE TERRE' : 'AJOUTER À NOTRE TERRE', () => { toggleLot(lot); ficheLot(lot, ll); }, choisi ? 'ghost' : '']);
  if (owner && !choisi) act.push([voisin ? 'RETIRER DES VOISINS' : 'MARQUER VOISIN', () => { const i = terre.voisins.indexOf(lot); if (i >= 0) terre.voisins.splice(i, 1); else terre.voisins.push(lot); toucherMeta(); saveTerre(); ficheLot(lot, ll); }, 'ghost']);
  fiche('<h3>Lot ' + esc(lot) + '</h3><p class="muted">' + (choisi ? 'Fait partie de la terre' : voisin ? 'Terre voisine' : 'Lot voisin') + ' · ' + fmtHa(a) + '</p>' +
    '<p class="small muted">Superficie calculée sur le plan du cadastre (illustratif). Seul un arpenteur-géomètre fixe la limite.</p>', act);
}
function fichePoint(p) {
  const t = POINTS[p.type] || POINTS.autre;
  const act = [['TROUVER', () => { naviguerVers(p.coord, p.nom || t.nom); }]];
  act.push(['MODIFIER', () => formPoint(p)]);
  fiche('<h3>' + t.i + ' ' + esc(p.nom || t.nom) + '</h3><p class="muted small">' + esc(t.nom) + (p.vis === 'moi' ? ' · visible pour moi seulement' : '') + distIci(p.coord) + '</p>' +
    (p.note ? '<p>' + esc(p.note) + '</p>' : '') + (p.type === 'repere' && p.coin ? '<p class="small muted">Associé au coin du cadastre à ' + fmtM(dist(p.coin, p.coord)) + (p.recaler ? ' · sert au recalage' : '') + '</p>' : ''), act);
}
function ficheZone(z, lot) {
  const e = ESSENCES[z.essence] || ESSENCES.autre;
  const act = [];
  act.push(['MODIFIER', () => formZone(z)]);
  if (lot) act.push(['LOT ' + (lot.properties ? lot.properties.lot : lot.lot), () => ficheLot(lot.properties ? lot.properties.lot : lot.lot)]);
  fiche('<h3><span class="sw" style="display:inline-block;background:' + e.c + '"></span> ' + esc(z.nom || e.nom) + '</h3><p class="muted small">' + esc(e.nom) + ' · ' + fmtHa(areaM2(ferme(z.coords))) + '</p>' + (z.note ? '<p>' + esc(z.note) + '</p>' : ''), act);
}
function ficheLigne(l) {
  const t = LIGNES[l.type] || LIGNES.autre;
  const act = [['MODIFIER', () => formLigne(l)]];
  fiche('<h3>' + esc(l.nom || t.nom) + '</h3><p class="muted small">' + esc(t.nom) + ' · ' + fmtM(lenM(l.coords)) + '</p>' + (l.note ? '<p>' + esc(l.note) + '</p>' : ''), act);
}
let navCible = null;
function naviguerVers(ll, nom) {
  navCible = { ll, nom }; startGps();
  const maj = () => { if (!navCible || $('fiche').hidden) { navCible = null; return; }
    const el = $('nav-dist'); if (el && pos) el.textContent = fmtM(dist(pos, navCible.ll)) + ' · cap ' + fmtCap(bearing(pos, navCible.ll)); };
  fiche('<h3>Vers : ' + esc(nom) + '</h3><p id="nav-dist" class="big" style="font-size:30px">—</p><p class="muted small">Cap magnétique ≈ cap affiché + 15° (déclinaison ouest dans le secteur).</p>', []);
  maj(); clearInterval(naviguerVers.t); naviguerVers.t = setInterval(maj, 1000);
  map.easeTo({ center: ll, zoom: Math.max(map.getZoom(), 16) });
}

/* ---------- Feuilles (menus) ---------- */
function sheet(html) { $('sheet').innerHTML = html; $('sheet').hidden = false; $('sheet-bg').hidden = false; $('sheet').scrollTop = 0; }
function fermerSheet() { $('sheet').hidden = true; $('sheet-bg').hidden = true; }
function bind(id, fn) { const el = $(id); if (el) el.onclick = fn; }

function menuAjout() {
  sheet('<h2>AJOUTER</h2><div class="grid2">' +
    '<button class="choix" id="a-point"><i>📍</i>Point</button>' +
    '<button class="choix" id="a-repere"><i>⊕</i>Repère d\'arpentage</button>' +
    '<button class="choix" id="a-zone"><i>▰</i>Zone d\'essence</button>' +
    '<button class="choix" id="a-ligne"><i>〰</i>Ligne (ruisseau, chemin…)</button>' +
    '<button class="choix" id="a-trace"><i>👣</i>Ligne en marchant</button>' +
    (owner ? '<button class="choix" id="a-lots"><i>▦</i>Choisir nos lots</button>' : '') +
    '</div><div class="note">Touche la carte pour placer les sommets, ou utilise « ICI (GPS) » pour ajouter ta position (moyenne si tu restes immobile).</div>');
  bind('a-point', () => debutOutil('point'));
  bind('a-repere', () => debutOutil('repere'));
  bind('a-zone', () => debutOutil('zone'));
  bind('a-ligne', () => debutOutil('ligne'));
  bind('a-trace', () => debutOutil('trace'));
  bind('a-lots', debutChoixLots);
}
function menuListe() {
  const lots = terre.voisins.map((l) => '<div class="item" data-lot="' + esc(l) + '"><span class="sw" style="background:#FF9A4D"></span><div class="t"><b>Lot ' + esc(l) + '</b><span>Terre voisine</span></div></div>').join('') + terre.lots.map((l) => '<div class="item" data-lot="' + esc(l) + '"><span class="sw" style="background:#FFE14D"></span><div class="t"><b>Lot ' + esc(l) + '</b></div></div>').join('');
  const zones = terre.zones.map((z) => { const e = ESSENCES[z.essence] || ESSENCES.autre;
    return '<div class="item" data-z="' + z.id + '"><span class="sw" style="background:' + e.c + '"></span><div class="t"><b>' + esc(z.nom || e.nom) + '</b><span>' + esc(e.nom) + ' · ' + fmtHa(areaM2(ferme(z.coords))) + '</span></div></div>'; }).join('');
  const pts = terre.points.filter(visible).map((p) => { const t = POINTS[p.type] || POINTS.autre;
    return '<div class="item" data-p="' + p.id + '"><span>' + t.i + '</span><div class="t"><b>' + esc(p.nom || t.nom) + '</b><span>' + esc(t.nom) + (pos ? ' · ' + fmtM(dist(pos, p.coord)) : '') + '</span></div></div>'; }).join('');
  const lg = terre.lignes.map((l) => { const t = LIGNES[l.type] || LIGNES.autre;
    return '<div class="item" data-l="' + l.id + '"><span class="sw" style="background:' + t.c + '"></span><div class="t"><b>' + esc(l.nom || t.nom) + '</b><span>' + esc(t.nom) + ' · ' + fmtM(lenM(l.coords)) + '</span></div></div>'; }).join('');
  // superficie par essence
  const parEss = {}; terre.zones.forEach((z) => { parEss[z.essence] = (parEss[z.essence] || 0) + areaM2(ferme(z.coords)); });
  const totLots = rings.length && terre.lots.length ? rings.reduce((s, r) => s + areaM2(r.ll), 0) : 0;
  sheet('<h2>LA TERRE</h2>' + (totLots ? '<p class="muted">Superficie des lots choisis : <b style="color:#FFE14D">' + fmtHa(totLots) + '</b></p>' : '') +
    '<h4>LOTS</h4>' + (lots || '<p class="muted small">Aucun lot choisi' + (owner ? ' — AJOUTER → Choisir nos lots.' : '.') + '</p>') +
    '<h4>ESSENCES</h4>' + (Object.keys(parEss).length ? '<p class="small">' + Object.entries(parEss).map(([k, a]) => '<span class="sw" style="display:inline-block;vertical-align:middle;background:' + (ESSENCES[k] || ESSENCES.autre).c + '"></span> ' + esc((ESSENCES[k] || ESSENCES.autre).nom) + ' : ' + fmtHa(a)).join('<br>') + '</p>' : '') + (zones || '<p class="muted small">Aucune zone.</p>') +
    '<h4>POINTS</h4>' + (pts || '<p class="muted small">Aucun point.</p>') +
    '<h4>LIGNES</h4>' + (lg || '<p class="muted small">Aucune ligne.</p>'));
  $('sheet').querySelectorAll('.item').forEach((it) => {
    it.onclick = () => {
      fermerSheet();
      const d = it.dataset;
      if (d.lot) { const r = rings.find((x) => x.lot === d.lot); if (r) zoomSur(r.ll); ficheLot(d.lot); }
      if (d.z) { const z = terre.zones.find((x) => x.id === d.z); zoomSur(z.coords); ficheZone(z); }
      if (d.p) { const p = terre.points.find((x) => x.id === d.p); map.easeTo({ center: p.coord, zoom: 17 }); fichePoint(p); }
      if (d.l) { const l = terre.lignes.find((x) => x.id === d.l); zoomSur(l.coords); ficheLigne(l); }
    };
  });
}
function zoomSur(c) { const lons = c.map((p) => p[0]), lats = c.map((p) => p[1]); map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 60, maxZoom: 18, duration: 500 }); }

function menu() {
  const hl = store.get('horsLigne');
  const nbRep = terre.points.filter((p) => p.type === 'repere' && p.coin && p.recaler).length;
  const dec = dist([0, LAT0], [terre.decalage[0], LAT0 + terre.decalage[1]]);
  const syncTxt = API ? (store.get('dirty') ? 'Modifications à envoyer (au retour du réseau)' : 'À jour' + (derniereSync ? ' · ' + new Date(derniereSync).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' }) : '')) : '';
  sheet('<h2>MENU</h2>' + (API ? '<h4>PARTAGE</h4><p class="small">' + syncTxt + '</p><button class="btn ghost" id="m-sync">SYNCHRONISER MAINTENANT</button>' : '') +
    '<h4>HORS LIGNE</h4><p class="small">' + (hl ? 'Carte prête hors ligne · ' + esc(hl) : 'Pas encore téléchargée. Fais-le avec le Wi-Fi avant d\'aller en forêt.') + '</p>' +
    '<button class="btn" id="m-dl">TÉLÉCHARGER LA TERRE HORS LIGNE</button><div class="prog"><div id="m-bar"></div></div><p id="m-txt" class="small muted"></p>' +
    '<h4>CADASTRE</h4><p class="small">' + (cadastre ? (cadastre.features.length + ' lots chargés' + (cadastre.recu ? ' le ' + new Date(cadastre.recu).toLocaleDateString('fr-CA') : '')) : 'Non chargé') +
    (nbRep ? '<br>Recalé sur ' + nbRep + ' repère(s) : décalage de ' + fmtM(dec) : '') + '</p>' +
    (owner ? '<div class="row"><button class="btn ghost" id="m-cad">RECHARGER LE CADASTRE</button>' + (nbRep || dec > 0.05 ? '<button class="btn ghost" id="m-recal0">ANNULER LE RECALAGE</button>' : '') + '</div>' : '') +
    '<div class="note">Le plan du cadastre <b>illustre</b> les limites, il ne les détermine pas. Seul un bornage par un arpenteur-géomètre les fixe. Le GPS d\'un téléphone en forêt est précis à quelques mètres (parfois plus). Pour mieux coller au terrain : ajoute les repères d\'arpentage trouvés (AJOUTER → Repère d\'arpentage) — l\'app recale les lignes dessus.</div>' +
    (owner ? '<h4>PROPRIÉTAIRE</h4><div class="row"><button class="btn ghost" id="m-exp">EXPORTER LES DONNÉES</button><button class="btn ghost" id="m-imp">IMPORTER</button></div>' +
      '<div class="row"><button class="btn ghost" id="m-expcad">EXPORTER LE CADASTRE</button><button class="btn ghost" id="m-nip">CHANGER LE NIP</button></div>' +
      '<div class="row"><button class="btn danger" id="m-out">QUITTER LE MODE PROPRIO</button></div>' +
      (API ? '<p class="small muted">Tout le monde peut ajouter des points, zones et lignes. Choisir les lots et les voisins demande le NIP.</p>' : '<p class="small muted">Sans serveur : les modifications restent sur cet appareil. Pour les partager, exporte <b>terre.json</b> et remplace <b>data/terre.json</b> dans GitHub.</p>')
      : '<p class="small muted">Tu peux ajouter des points, zones et lignes (onglet AJOUTER) : ils se partagent avec les autres dès qu\'il y a du réseau.</p>') +
    '<p class="small muted" style="margin-top:16px">Version ' + APP_VERSION + ' · Imagerie © Gouvernement du Québec · Cadastre © Gouvernement du Québec · Fond © OpenFreeMap / OpenStreetMap</p>');
  bind('m-dl', telecharger);
  bind('m-sync', async () => { await synchro(false); menu(); });
  bind('m-cad', async () => { toast('Chargement du cadastre…'); if (await loadCadastre(true)) { buildRings(); renderData(); toast(cadastre.features.length + ' lots chargés'); menu(); } else toast('Échec : le service du gouvernement ne répond pas. Réessaie plus tard.', 4000); });
  bind('m-recal0', () => { if (confirm('Remettre les lignes à leur position du cadastre ?')) { terre.points.forEach((p) => { if (p.recaler) { p.recaler = false; p.maj = nowIso(); } }); saveTerre(); menu(); } });
  bind('m-exp', () => telechargerFichier('terre.json', JSON.stringify(terre, null, 1)));
  bind('m-expcad', () => { if (cadastre) telechargerFichier('cadastre.geojson', JSON.stringify(cadastre)); });
  bind('m-imp', importer);
  bind('m-nip', async () => { const n = prompt('Nouveau NIP (4 chiffres ou plus) :'); if (n && n.length >= 4) { store.set('nipHash', await hash(n)); store.set('nipClair', n); toast('NIP changé'); } });
  bind('m-out', () => { owner = false; store.set('owner', false); refreshStatus(); renderMarkers(); fermerSheet(); toast('Mode lecture'); });
}
function telechargerFichier(nom, txt) {
  const blob = new Blob([txt], { type: 'application/json' });
  const f = typeof File === 'function' ? new File([blob], nom, { type: 'application/json' }) : null;
  if (f && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: nom }).catch(() => {}); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; document.body.appendChild(a); a.click(); a.remove();
}
function importer() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,.geojson,.gpx,.kml,application/json';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return; const txt = await f.text();
    try {
      if (/\.gpx$|\.kml$/i.test(f.name)) return importerTrace(txt, f.name);
      const j = JSON.parse(txt);
      if (j.type === 'FeatureCollection' && j.features && j.features[0] && j.features[0].properties && ('NO_LOT' in j.features[0].properties || 'lot' in j.features[0].properties)) {
        normaliser(j);
        cadastre = j; store.set('cadastre', j); buildRings(); renderData(); toast('Cadastre importé : ' + j.features.length + ' lots'); return;
      }
      if (j.points && j.zones) { if (confirm('Remplacer les données de la terre par ce fichier ?')) { terre = Object.assign(VIDE(), j); toucherMeta(); saveTerre(); toast('Données importées'); } return; }
      toast('Fichier non reconnu.');
    } catch (e) { toast('Fichier illisible.'); }
  };
  inp.click();
}
function importerTrace(txt, nom) {
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  let c = [...doc.querySelectorAll('trkpt, rtept')].map((n) => [+n.getAttribute('lon'), +n.getAttribute('lat')]);
  if (!c.length) { const co = doc.querySelector('LineString coordinates, coordinates'); if (co) c = co.textContent.trim().split(/\s+/).map((s) => s.split(',').map(Number).slice(0, 2)); }
  if (c.length < 2) { toast('Aucune trace trouvée.'); return; }
  const l = { id: uid('l'), type: 'sentier', nom: nom.replace(/\.\w+$/, ''), note: '', coords: c, maj: nowIso(), auteur: APPAREIL };
  terre.lignes.push(l); saveTerre(); fermerSheet(); zoomSur(c); formLigne(l);
}

/* ---------- Téléchargement hors ligne ---------- */
function lon2x(lon, z) { return Math.floor((lon + 180) / 360 * 2 ** z); }
function lat2y(lat, z) { return Math.floor((1 - Math.asinh(Math.tan(rad(lat))) / Math.PI) / 2 * 2 ** z); }
function tuiles(b, z0, z1) {
  const out = [];
  for (let z = z0; z <= z1; z++) for (let x = lon2x(b[0], z); x <= lon2x(b[2], z); x++) for (let y = lat2y(b[3], z); y <= lat2y(b[1], z); y++) out.push([z, x, y]);
  return out;
}
const tileUrl = (tpl, [z, x, y]) => tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
async function fetchToCache(urls, cacheName, onProg) {
  const cache = await caches.open(cacheName);
  let i = 0, done = 0, fail = 0, bytes = 0;
  const w = async () => {
    while (i < urls.length) {
      const u = urls[i++];
      try { if (!(await cache.match(u))) { const r = await fetch(u, { mode: 'cors' }); if (r.ok || r.status === 204) { bytes += (await r.clone().blob()).size; await cache.put(u, r); } else fail++; } } catch (e) { fail++; }
      done++; onProg && onProg(done);
    }
  };
  await Promise.all(Array.from({ length: 6 }, w));
  return { fail, bytes };
}
async function telecharger() {
  if (!navigator.onLine) { toast('Pas de réseau : connecte-toi au Wi-Fi.'); return; }
  const btn = $('m-dl'), bar = $('m-bar'), txt = $('m-txt'); btn.disabled = true;
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    txt.textContent = 'Cadastre…';
    if (!cadastre) await loadCadastre(true);
    const tj = await (await fetch(TILEJSON, { cache: 'no-store' })).json(); const tpl = tj.tiles[0];
    const old = store.get('tileTemplate'); if (old && old !== tpl) await caches.delete(TILE_CACHE);
    const b1 = zoneBbox(400), b2 = zoneBbox(3000), b3 = zoneBbox(15000);
    const vect = tuiles(b3, 8, 10).concat(tuiles(b2, 11, 12), tuiles(b1, 13, 14)).map((t) => tileUrl(tpl, t));
    ['0-255', '256-511', '8192-8447'].forEach((r) => vect.push(GLYPHS.replace('{fontstack}', encodeURIComponent(FONT)).replace('{range}', r)));
    const sat = tuiles(zoneBbox(1500), 12, 14).concat(tuiles(b1, 15, 18)).map((t) => tileUrl(SAT_TILES, t));
    const n = vect.length + sat.length; let off = 0;
    const prog = (d) => { bar.style.width = Math.round((off + d) / n * 100) + '%'; txt.textContent = (off + d) + ' / ' + n + ' tuiles'; };
    const a = await fetchToCache(vect, TILE_CACHE, prog); off = vect.length;
    const s = await fetchToCache(sat, SAT_CACHE, prog);
    store.set('tileTemplate', tpl);
    const fail = a.fail + s.fail, mo = ((a.bytes + s.bytes) / 1048576).toFixed(1).replace('.', ',');
    if (fail > n * 0.05) { txt.textContent = fail + ' tuiles manquantes — réessaie'; }
    else {
      store.set('horsLigne', new Date().toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric' }));
      txt.textContent = 'Prête hors ligne · ' + mo + ' Mo';
    }
    reloadStyle(); refreshStatus();
  } catch (e) { console.warn(e); txt.textContent = 'Échec — réessaie avec un meilleur réseau.'; }
  finally { btn.disabled = false; }
}

/* ---------- Mode propriétaire ---------- */
async function hash(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('terre-a-bois|' + s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
async function demanderNip() {
  const h = store.get('nipHash');
  if (!h) {
    const n = prompt('Mode propriétaire — choisis un NIP (4 chiffres ou plus) pour cet appareil :');
    if (!n || n.length < 4) return;
    store.set('nipHash', await hash(n)); store.set('nipClair', n);
  } else {
    const n = prompt('NIP du propriétaire :'); if (!n) return;
    if ((await hash(n)) !== h) { toast('NIP incorrect'); return; }
    store.set('nipClair', n);
  }
  owner = true; store.set('owner', true); refreshStatus(); renderMarkers(); toast('Mode propriétaire activé');
  if (!terre.lots.length && cadastre) debutChoixLots();
}
function longPress(el, fn, ms = 700) {
  let t; const go = () => { t = setTimeout(fn, ms); }, stop = () => clearTimeout(t);
  el.addEventListener('touchstart', go, { passive: true }); el.addEventListener('touchend', stop); el.addEventListener('touchmove', stop);
  el.addEventListener('mousedown', go); el.addEventListener('mouseup', stop); el.addEventListener('mouseleave', stop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* ---------- Choix des lots ---------- */
function debutChoixLots() {
  fermerSheet(); fermerFiche();
  if (!cadastre) { toast('Charge d\'abord le cadastre : MENU → Télécharger.'); return; }
  pickLots = true; lotsOn = true; renderData(); setLayerVis(['lots-fill', 'lots-halo', 'lots-ligne', 'lots-num', 'coins'], true);
  map.setPaintProperty('lots-fill', 'fill-opacity', ['case', ['==', ['get', 'choisi'], true], 0.3, 0.05]);
  outilUI('Touche les lots qui font partie de la terre (jaune = choisi).', { undo: false, walk: false });
  $('o-ok').onclick = finChoixLots; $('o-cancel').onclick = finChoixLots;
  fitZone();
}
function toggleLot(lot) {
  const i = terre.lots.indexOf(lot);
  toucherMeta();
  if (i >= 0) terre.lots.splice(i, 1); else { terre.lots.push(lot); terre.voisins = terre.voisins.filter((v) => v !== lot); }
  saveTerre(!pickLots);
  if (pickLots) $('outil-txt').textContent = terre.lots.length + ' lot(s) choisi(s) : ' + terre.lots.join(', ');
}
function finChoixLots() {
  pickLots = false; $('outil').hidden = true;
  map.setPaintProperty('lots-fill', 'fill-opacity', ['case', ['==', ['get', 'choisi'], true], 0.10, 0.0]);
  saveTerre(); toast(terre.lots.length + ' lot(s) dans la terre'); if (terre.lots.length) fitZone();
}

/* ---------- Dessin (points, zones, lignes, repères) ---------- */
const NOMS_OUTIL = { point: 'Touche la carte (ou ICI) pour placer le point.', repere: 'Place-toi sur le repère, reste immobile 20 s, puis touche ICI (GPS).',
  zone: 'Touche la carte pour les coins de la zone (3 minimum).', ligne: 'Touche la carte pour tracer la ligne.', trace: 'Marche : ta position s\'ajoute toute seule. TERMINER à la fin.' };
function outilUI(txt, o = {}) {
  fermerSheet(); fermerFiche();
  $('outil').hidden = false; $('outil-txt').textContent = txt;
  $('o-undo').hidden = o.undo === false; $('o-walk').hidden = o.walk === false;
}
function debutOutil(kind) {
  outil = { kind, coords: [] };
  outilUI(NOMS_OUTIL[kind], { undo: kind !== 'point' && kind !== 'repere' });
  if (kind === 'repere' || kind === 'trace') { startGps(); keepAwake(true); }
  $('o-undo').onclick = () => { outil.coords.pop(); majDessin(); };
  $('o-walk').onclick = () => { if (!pos) { toast('Pas encore de GPS…'); startGps(); return; } ajoutSommet(pos.slice()); };
  $('o-ok').onclick = finOutil;
  $('o-cancel').onclick = annulerOutil;
  if (kind === 'trace') {
    outil.timer = setInterval(() => { if (pos && (!outil.coords.length || dist(outil.coords[outil.coords.length - 1], pos) > 4)) { outil.coords.push(pos.slice()); majDessin(); } }, 2000);
  }
  majDessin();
}
function ajoutSommet(ll) {
  if (!outil) return;
  if (outil.kind === 'point' || outil.kind === 'repere') { outil.coords = [ll]; majDessin(); finOutil(); return; }
  outil.coords.push(ll); majDessin();
}
function majDessin() {
  if (!map.getSource('dessin')) return;
  const c = outil ? outil.coords : [], f = c.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
  if (c.length >= 2) f.push(outil.kind === 'zone' && c.length >= 3 ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ferme(c)] } }
    : { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
  map.getSource('dessin').setData(fc(f));
  if (outil && outil.kind === 'zone' && c.length >= 3) $('outil-txt').textContent = c.length + ' coins · ' + fmtHa(areaM2(ferme(c)));
  else if (outil && (outil.kind === 'ligne' || outil.kind === 'trace') && c.length >= 2) $('outil-txt').textContent = c.length + ' points · ' + fmtM(lenM(c));
}
function annulerOutil() { if (outil && outil.timer) clearInterval(outil.timer); outil = null; $('outil').hidden = true; majDessin(); keepAwake(false); }
function finOutil() {
  const o = outil; if (!o) return;
  if (o.timer) clearInterval(o.timer);
  const c = o.coords;
  if ((o.kind === 'zone' && c.length < 3) || ((o.kind === 'ligne' || o.kind === 'trace') && c.length < 2) || !c.length) { toast('Pas assez de points.'); return; }
  outil = null; $('outil').hidden = true; majDessin(); keepAwake(false);
  if (o.kind === 'point') formPoint({ id: null, type: 'cache', coord: c[0], vis: 'tous' });
  if (o.kind === 'repere') formPoint({ id: null, type: 'repere', coord: c[0], vis: 'tous', recaler: true, note: acc ? 'Position moyenne ±' + acc.toFixed(1) + ' m' : '' });
  if (o.kind === 'zone') formZone({ id: null, essence: 'erabliere', coords: c });
  if (o.kind === 'ligne' || o.kind === 'trace') formLigne({ id: null, type: o.kind === 'trace' ? 'ruban' : 'ruisseau', coords: c });
}
function opts(obj, cur) { return Object.entries(obj).map(([k, v]) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc((v.i ? v.i + ' ' : '') + v.nom) + '</option>').join(''); }
// coin du cadastre le plus proche (coordonnées non décalées) pour un repère
function coinProche(ll) {
  let best = null;
  lotFeatures(false).forEach((f) => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    polys.forEach((poly) => { const r = poly[0]; coins(r).forEach((i) => { const d = dist(shift(r[i]), ll); if (!best || d < best.d) best = { d, p: r[i], lot: f.properties.lot }; }); });
  });
  return best;
}
function formPoint(p) {
  const neuf = !p.id;
  let cp = p.type === 'repere' && cadastre ? coinProche(p.coord) : null;
  sheet('<h2>' + (neuf ? 'NOUVEAU POINT' : 'MODIFIER LE POINT') + '</h2>' +
    '<label class="f">TYPE</label><select id="f-type">' + opts(POINTS, p.type) + '</select>' +
    '<label class="f">NOM</label><input id="f-nom" value="' + esc(p.nom || '') + '" placeholder="ex. Cache du gros érable">' +
    '<label class="f">NOTE</label><textarea id="f-note">' + esc(p.note || '') + '</textarea>' +
    '<label class="f">VISIBLE POUR</label><select id="f-vis"><option value="tous"' + (p.vis !== 'moi' ? ' selected' : '') + '>Tout le monde</option><option value="moi"' + (p.vis === 'moi' ? ' selected' : '') + '>Moi seulement</option></select>' +
    '<div id="f-rep"></div>' +
    '<div class="row"><button class="btn" id="f-ok">ENREGISTRER</button>' + (neuf ? '' : '<button class="btn danger" id="f-del">SUPPRIMER</button>') + '<button class="btn ghost" id="f-x">ANNULER</button></div>');
  const repUI = () => {
    const el = $('f-rep');
    if ($('f-type').value !== 'repere') { el.innerHTML = ''; return; }
    el.innerHTML = cp && cp.d < 40
      ? '<div class="note">Coin du cadastre le plus proche : lot ' + esc(cp.lot) + ', à ' + fmtM(cp.d) + '.<br><label><input type="checkbox" id="f-recal" style="width:auto"' + (p.recaler !== false ? ' checked' : '') + '> Recaler les lignes du cadastre sur ce repère</label></div>'
      : '<div class="note">Aucun coin du cadastre à moins de 40 m : le repère sera noté, sans recalage.</div>';
  };
  $('f-type').onchange = () => { if ($('f-type').value === 'repere' && !cp && cadastre) cp = coinProche(p.coord); repUI(); };
  repUI();
  bind('f-x', fermerSheet);
  bind('f-del', () => { if (confirm('Supprimer ce point ?')) { supprimer('points', p.id); majRecalage(); saveTerre(); fermerSheet(); fermerFiche(); } });
  bind('f-ok', () => {
    const o = neuf ? { id: uid('p'), coord: p.coord } : terre.points.find((x) => x.id === p.id);
    o.type = $('f-type').value; o.nom = $('f-nom').value.trim(); o.note = $('f-note').value.trim(); o.vis = $('f-vis').value; o.maj = nowIso(); o.auteur = o.auteur || APPAREIL;
    if (o.type === 'repere' && cp && cp.d < 40) { o.coin = cp.p; o.recaler = !!($('f-recal') && $('f-recal').checked); } else { delete o.coin; o.recaler = false; }
    if (neuf) terre.points.push(o);
    majRecalage(); saveTerre(); fermerSheet(); fichePoint(o);
  });
}
// décalage = moyenne (repère trouvé − coin du cadastre) des repères cochés
function majRecalage() {
  const reps = terre.points.filter((p) => p.type === 'repere' && p.coin && p.recaler);
  if (!reps.length) return;
  const dx = reps.reduce((s, p) => s + p.coord[0] - p.coin[0], 0) / reps.length, dy = reps.reduce((s, p) => s + p.coord[1] - p.coin[1], 0) / reps.length;
  toast('Lignes recalées sur ' + reps.length + ' repère(s) : ' + fmtM(dist([0, LAT0], [dx, LAT0 + dy])), 3500);
}
function formZone(z) {
  const neuf = !z.id;
  sheet('<h2>' + (neuf ? 'NOUVELLE ZONE' : 'MODIFIER LA ZONE') + '</h2><p class="muted small">' + fmtHa(areaM2(ferme(z.coords))) + '</p>' +
    '<label class="f">ESSENCE / PEUPLEMENT</label><select id="f-ess">' + opts(ESSENCES, z.essence) + '</select>' +
    '<label class="f">NOM</label><input id="f-nom" value="' + esc(z.nom || '') + '" placeholder="ex. Érablière du haut">' +
    '<label class="f">NOTE</label><textarea id="f-note" placeholder="âge, densité, travaux prévus…">' + esc(z.note || '') + '</textarea>' +
    '<div class="row"><button class="btn" id="f-ok">ENREGISTRER</button>' + (neuf ? '' : '<button class="btn danger" id="f-del">SUPPRIMER</button>') + '<button class="btn ghost" id="f-x">ANNULER</button></div>');
  bind('f-x', fermerSheet);
  bind('f-del', () => { if (confirm('Supprimer cette zone ?')) { supprimer('zones', z.id); saveTerre(); fermerSheet(); fermerFiche(); } });
  bind('f-ok', () => {
    const o = neuf ? { id: uid('z'), coords: z.coords } : terre.zones.find((x) => x.id === z.id);
    o.essence = $('f-ess').value; o.nom = $('f-nom').value.trim(); o.note = $('f-note').value.trim(); o.maj = nowIso(); o.auteur = o.auteur || APPAREIL;
    if (neuf) terre.zones.push(o); saveTerre(); fermerSheet(); ficheZone(o);
  });
}
function formLigne(l) {
  const neuf = !l.id || !terre.lignes.find((x) => x.id === l.id);
  sheet('<h2>' + (neuf ? 'NOUVELLE LIGNE' : 'MODIFIER LA LIGNE') + '</h2><p class="muted small">' + fmtM(lenM(l.coords)) + '</p>' +
    '<label class="f">TYPE</label><select id="f-type">' + opts(LIGNES, l.type) + '</select>' +
    '<label class="f">NOM</label><input id="f-nom" value="' + esc(l.nom || '') + '">' +
    '<label class="f">NOTE</label><textarea id="f-note">' + esc(l.note || '') + '</textarea>' +
    '<div class="row"><button class="btn" id="f-ok">ENREGISTRER</button>' + (neuf ? '' : '<button class="btn danger" id="f-del">SUPPRIMER</button>') + '<button class="btn ghost" id="f-x">ANNULER</button></div>');
  bind('f-x', fermerSheet);
  bind('f-del', () => { if (confirm('Supprimer cette ligne ?')) { supprimer('lignes', l.id); saveTerre(); fermerSheet(); fermerFiche(); } });
  bind('f-ok', () => {
    let o = terre.lignes.find((x) => x.id === l.id);
    if (!o) { o = { id: l.id || uid('l'), coords: l.coords }; terre.lignes.push(o); }
    o.type = $('f-type').value; o.nom = $('f-nom').value.trim(); o.note = $('f-note').value.trim(); o.maj = nowIso(); o.auteur = o.auteur || APPAREIL;
    saveTerre(); fermerSheet(); ficheLigne(o);
  });
}

/* ---------- Statut, mises à jour ---------- */
function refreshStatus() {
  const n = $('st-net');
  if (!navigator.onLine) { n.textContent = store.get('horsLigne') ? 'HORS LIGNE ✓' : 'HORS LIGNE'; n.className = 'pill ' + (store.get('horsLigne') ? 'ok' : 'off'); }
  else { n.textContent = store.get('dirty') && API ? 'À ENVOYER' : (API ? 'SYNCHRO ✓' : 'EN LIGNE'); n.className = 'pill ok'; }
  $('st-owner').hidden = !owner;
}
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const apply = (w) => { if (w) w.postMessage('skipWaiting'); };
    if (reg.waiting && navigator.serviceWorker.controller) apply(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) apply(w); }); });
    if (navigator.onLine) reg.update().catch(() => {});
    // iPhone : l'app installée ne se relance pas vraiment → vérifier aussi au retour au premier plan
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {}); });
  });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !outil) { reloaded = true; location.reload(); } });
}
function caleHauteur() { document.documentElement.style.setProperty('--app-h', window.innerHeight + 'px'); if (window.scrollY) window.scrollTo(0, 0); }
['resize', 'orientationchange', 'pageshow'].forEach((ev) => window.addEventListener(ev, () => setTimeout(caleHauteur, 60)));
document.addEventListener('focusout', () => setTimeout(caleHauteur, 120));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { setTimeout(caleHauteur, 60); if (!$('ligne').hidden || (outil && outil.kind === 'trace')) { wakeLock = null; keepAwake(true); } }
});
caleHauteur();

/* ---------- Démarrage ---------- */
async function boot() {
  zone = await (await fetch('data/zone.json')).json();
  const c = zone.geometry.coordinates[0]; LAT0 = c.reduce((s, p) => s + p[1], 0) / c.length;
  await loadTerre();
  owner = !!store.get('owner') && !!store.get('nipHash');
  await loadCadastre();
  buildRings();
  initMap();
  map.on('load', () => { if (terre.lots.length) fitZone(); });
  refreshStatus();

  longPress($('logo'), demanderNip);
  $('b-sat').onclick = () => { satOn = !satOn; $('b-sat').classList.toggle('on', satOn); setLayerVis(['satellite'], satOn); };
  $('b-lots').onclick = () => { lotsOn = !lotsOn; $('b-lots').classList.toggle('on', lotsOn); setLayerVis(['lots-fill', 'lots-halo', 'lots-ligne', 'lots-num', 'coins', 'voisins-fill', 'voisins-halo', 'voisins-ligne'], lotsOn); };
  $('b-ess').onclick = () => { essOn = !essOn; $('b-ess').classList.toggle('on', essOn); setLayerVis(['ess-fill', 'ess-ligne', 'ess-nom'], essOn); };
  $('b-zone').onclick = fitZone;
  $('b-loc').onclick = () => {
    follow = !follow; $('b-loc').classList.toggle('on', follow); startGps();
    if (follow && pos) map.easeTo({ center: pos, zoom: Math.max(map.getZoom(), 16.5) }); else if (follow) toast('Recherche du GPS…');
  };
  $('ln-compass').onclick = enableCompass;
  $('ln-follow').onclick = toggleSuivi;
  $('ln-close').onclick = () => { if (suivi) { $('ln-close').textContent = 'FERMER'; $('ln-follow').onclick = toggleSuivi; toggleSuivi(); } else fermerLigne(); };
  $('sheet-bg').onclick = fermerSheet;
  document.querySelectorAll('.tab').forEach((t) => {
    t.onclick = () => ({ ligne: ouvrirLigne, ajout: menuAjout, liste: menuListe, menu })[t.dataset.act]();
  });
  window.addEventListener('online', async () => { refreshStatus(); if (!cadastre && await loadCadastre(true)) { buildRings(); renderData(); } synchro(); });
  // synchro au retour dans l'app et chaque minute quand elle est ouverte
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') synchro(); });
  setInterval(() => { if (document.visibilityState === 'visible' && !outil) synchro(); }, 60000);
  synchro();
  window.addEventListener('offline', refreshStatus);
  registerSW();

  if (!cadastre) toast(navigator.onLine ? 'Impossible de charger le cadastre pour l\'instant.' : 'Hors ligne : ouvre l\'app une fois avec du réseau pour charger les lots.', 4500);
  else if (!store.get('horsLigne')) setTimeout(() => toast('Astuce : MENU → Télécharger la terre hors ligne avant d\'aller en forêt.', 4500), 1500);
}
boot().catch((e) => { console.error('[TAB] démarrage', e); document.body.insertAdjacentHTML('afterbegin', '<p style="padding:40px 20px;position:relative;z-index:99">Erreur au démarrage. Reconnecte-toi au réseau et rouvre l\'app.</p>'); });
