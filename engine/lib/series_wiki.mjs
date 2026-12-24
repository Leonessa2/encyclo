// Dépôt : Leonessa2/encyclo — fichier : engine/lib/series_wiki.mjs   (01/12/2026)
//
// LES PAGES PAR SÉRIE (décision de Preda du 01/12/2026, plan accepté par le
// relecteur le même jour).
//
// ⭐ Une SÉRIE = la colonne `series` du catalogue du Scrapeur (CONTRAT.md),
//    regroupée par nom exact (sans casse ni espaces de bord). PAS `series_uuid`,
//    qui est un drop chez VeVe : Preda a écarté les pages par drop.
// ⭐ Seules les séries d'une licence qui a sa page de marque sur le wiki, et qui
//    ont de la matière : comics ≥ 10 numéros, collectibles ≥ 8 objets. En
//    dessous : pas de page du tout (rien de maigre n'est construit).
// ⛔ AUCUN PRIX : les colonnes floor, ath, atl, store_price… ne sont jamais
//    lues ici. Pas de description VeVe non plus (contenu en double, anglais
//    seulement) : le texte vient des phrases-modèles de engine/i18n.
// ⭐ Les adresses sont GELÉES dans sites/vevewiki/series.json (clé → nom
//    d'adresse) : si VeVe renomme une série, son adresse ne bouge pas. Une
//    série nouvelle qui passe le seuil prend le nom calculé, et le journal le
//    dit (à geler au lot suivant).
// ⭐ Une donnée absente ne fait jamais échouer la construction : catalogue
//    illisible = aucune page de série, le reste du site se construit.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { lireRegles, dateIso } from './licences_catalogue.mjs';
import { slugifier } from './editorial_entries.mjs';

const ROOT = process.env.PROJECT_ROOT || process.cwd();
const SITE = process.env.SITE || '';

export const SEUIL_NUMEROS = 10;   // comics : numéros distincts
export const SEUIL_OBJETS = 8;     // collectibles : objets

const norm = (v) => String(v ?? '').trim();
export const cleSerie = (nom) => norm(nom).toLowerCase().replace(/\s+/g, ' ');

/** Le fichier des adresses gelées : `{ "series": { "<clé>": "<nom-adresse>" } }`. */
export function lireGel() {
  const p = join(ROOT, 'sites', SITE, 'series.json');
  if (!existsSync(p)) return {};
  try { return JSON.parse(readFileSync(p, 'utf8')).series || {}; } catch { return {}; }
}

const correspond = (row, r) =>
  (!r.titulaires || r.titulaires.has(norm(row.licensor)))
  && (!r.nom || r.nom.test(`${row.brand ?? ''} | ${row.series ?? ''}`));

// ⭐ UNE SÉRIE COUPÉE EN PLUSIEURS NOMS (24/12/2026). VeVe range parfois les
//    numéros d'un même comic sous deux noms : « Uncanny X-Men Vol. 6 » porte les
//    numéros 1 à 20 de 2024, « Uncanny X-Men » les 21 à 23… Un numéro dont la
//    série n'a PAS d'adresse gelée rejoint la série gelée qui a le même nom sans
//    « Vol. n » ET la même année de titre (celle qui en porte le plus). Une série
//    gelée ne perd jamais un numéro. Sans cela : des comptes faux, et des pages
//    qui disparaissent quand VeVe change un nom (« Magik », 404 le 24/12).
const nomSansVolume = (cle) => cle.replace(/\s+vol\. ?\d+$/, '');
const anneeTitre = (row) => (String(row.name ?? '').match(/#[^()]*\((\d{4})\)/) || [])[1] || '';
const estComic = (row) => String(row.kind ?? '').toLowerCase() === 'comic';

export function rattachements(cat, gel) {
  const par = new Map();
  for (const row of cat) {
    const cle = cleSerie(row.series);
    const an = anneeTitre(row);
    if (!estComic(row) || !gel[cle] || !an) continue;
    const k = `${nomSansVolume(cle)}|${an}`;
    const o = par.get(k) || {};
    o[cle] = (o[cle] || 0) + 1;
    par.set(k, o);
  }
  return (row) => {
    const cle = cleSerie(row.series);
    if (!cle || !estComic(row) || gel[cle]) return cle;
    const o = par.get(`${nomSansVolume(cle)}|${anneeTitre(row)}`);
    return o ? Object.entries(o).sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))[0][0] : cle;
  };
}

/** Petite empreinte stable (FNV-1a) : sert à varier l'ordre des phrases. */
export function empreinte(s) {
  let h = 0x811c9dc5;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

const compter = (o, k) => { if (k) o[k] = (o[k] || 0) + 1; };
const mediane = (xs) => {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)] : null;
};

/**
 * Calcule les séries publiables.
 * @param cat        lignes du catalogue
 * @param regles     règles de licence (lireRegles())
 * @param marques    Set des licences qui ont une page de marque
 * @param aujourdHui « AAAA-MM-JJ »
 * @param gel        { clé: nom-adresse }
 */
export function calculerSeries(cat, regles, marques, aujourdHui, gel = {}) {
  if (!regles || !Array.isArray(cat) || !cat.length) return [];
  const ordreLic = Object.keys(regles);
  const acc = new Map();
  const serieDe = rattachements(cat, gel);
  for (const row of cat) {
    const d = dateIso(row.release_date);
    if (!d || d > aujourdHui) continue;
    const nom = norm(row.series);
    if (!nom) continue;
    const cle = serieDe(row);
    const s = acc.get(cle) || {
      cle, secours: nom, noms: {}, lignes: [], licences: {}, titulaires: {}, types: {},
    };
    if (cle === cleSerie(nom)) compter(s.noms, nom); // un numéro rattaché ne renomme pas la série
    compter(s.titulaires, norm(row.licensor));
    compter(s.types, String(row.kind ?? '').toLowerCase() === 'comic' ? 'comic' : 'collectible');
    for (const lic of ordreLic) if (regles[lic].some((r) => correspond(row, r))) compter(s.licences, lic);
    s.lignes.push({ ...row, _d: d });
    acc.set(cle, s);
  }

  const majo = (o, ordre) => Object.entries(o)
    .sort((a, b) => (b[1] - a[1]) || ((ordre ? ordre.indexOf(a[0]) - ordre.indexOf(b[0]) : a[0].localeCompare(b[0]))))[0]?.[0] || '';

  const out = [];
  for (const s of acc.values()) {
    const licence = majo(s.licences, ordreLic);
    if (!licence || !marques.has(licence)) continue;
    const type = majo(s.types);
    const lignes = s.lignes.filter((r) => (String(r.kind ?? '').toLowerCase() === 'comic' ? 'comic' : 'collectible') === type);
    const raretes = {}, editions = {}, methodes = {}, annees = {};
    const drops = new Set();
    let blind = 0, tirageTotal = 0, tirageConnu = 0;
    for (const r of lignes) {
      compter(raretes, norm(r.rarity));
      if (type === 'collectible') compter(editions, norm(r.edition_type));
      compter(methodes, norm(r.drop_method));
      compter(annees, r._d.slice(0, 4));
      if (norm(r.series_uuid)) drops.add(norm(r.series_uuid));
      if (/^(true|vrai|1)$/i.test(norm(r.is_blindbox))) blind += 1;
      const t = Number(r.tirage);
      if (Number.isFinite(t) && t > 0) { tirageTotal += t; tirageConnu += 1; }
    }
    const dates = lignes.map((r) => r._d).sort();
    const base = {
      cle: s.cle, nom: majo(s.noms) || s.secours, licence, titulaire: majo(s.titulaires), type,
      d0: dates[0], d1: dates[dates.length - 1], nObjets: lignes.length, nDrops: drops.size,
      raretes, editions, methodes, annees, blind,
      tirageTotal: tirageConnu === lignes.length ? tirageTotal : null,
    };

    if (type === 'comic') {
      const parNum = new Map();
      for (const r of lignes) {
        const num = norm(r.edition_type);
        if (!num) continue;
        const n = parNum.get(num) || { num, date: r._d, couvertures: 0, raretes: [], image: '', tirages: [] };
        n.couvertures += 1;
        if (r._d < n.date) n.date = r._d;
        n.raretes.push(norm(r.rarity));
        const t = Number(r.tirage); if (Number.isFinite(t) && t > 0) n.tirages.push(t);
        if (norm(r.image) && (!n.image || norm(r.rarity) === 'COMMON')) n.image = norm(r.image);
        parNum.set(num, n);
      }
      const numeros = [...parNum.values()].sort((a, b) =>
        (Number(a.num) - Number(b.num)) || a.num.localeCompare(b.num));
      if (numeros.length < SEUIL_NUMEROS) continue;
      const debut = Number(lignes.find((r) => Number(r.start_year) > 0)?.start_year) || null;
      out.push({
        ...base, numeros, nNumeros: numeros.length, anneeOriginale: debut,
        couvMin: Math.min(...numeros.map((n) => n.couvertures)),
        couvMax: Math.max(...numeros.map((n) => n.couvertures)),
        tirageMedian: mediane(numeros.map((n) => mediane(n.tirages))),
      });
    } else {
      if (lignes.length < SEUIL_OBJETS) continue;
      const objets = lignes.map((r) => ({
        nom: norm(r.name_display) || norm(r.name), rarete: norm(r.rarity), edition: norm(r.edition_type),
        tirage: Number(r.tirage) > 0 ? Number(r.tirage) : null, date: r._d, image: norm(r.image),
      })).sort((a, b) => a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom));
      out.push({ ...base, objets, tirageMedian: mediane(objets.map((o) => o.tirage)) });
    }
  }

  // Les adresses : le gel d'abord, puis le nom calculé, sans jamais deux fois
  // la même adresse.
  const prises = new Set(Object.values(gel));
  for (const s of out.sort((a, b) => a.nom.localeCompare(b.nom))) {
    if (gel[s.cle]) { s.slug = gel[s.cle]; s.gelee = true; continue; }
    let slug = slugifier(s.nom) || `serie-${empreinte(s.cle).toString(36)}`;
    let i = 2;
    while (prises.has(slug)) slug = `${slugifier(s.nom)}-${i++}`;
    prises.add(slug);
    s.slug = slug; s.gelee = false;
  }
  return out;
}

let _cache = null;
let _collecte = null;

/** Date de collecte du catalogue (« AAAA-MM-JJ »), pour la ligne de source. */
export const collecteSeries = () => _collecte;

/** Les séries publiables du jour (calcul unique par construction). */
export async function seriesWiki() {
  if (_cache) return _cache;
  _cache = [];
  try {
    const regles = lireRegles();
    if (!regles) return _cache;
    const { getCatalogue, vuLe } = await import('../data/warehouse.mjs');
    const { fichesDe } = await import('./editorial_entries.mjs');
    const { locales } = await import('../../moteur/lib/i18n.mjs');
    const marques = new Set((await fichesDe('brands', locales().def)).map((f) => f.slug));
    const jour = new Date().toISOString().slice(0, 10);
    _cache = calculerSeries(await getCatalogue(), regles, marques, jour, lireGel());
    const vu = vuLe('catalogue');
    _collecte = vu ? new Date(vu * 1000).toISOString().slice(0, 10) : jour;
    const nouvelles = _cache.filter((s) => !s.gelee);
    console.log(`[series] ${_cache.length} série(s) publiée(s)${nouvelles.length ? `, dont ${nouvelles.length} pas encore gelée(s) dans series.json : ${nouvelles.slice(0, 5).map((s) => s.slug).join(', ')}${nouvelles.length > 5 ? '…' : ''}` : ''}.`);
  } catch (e) {
    console.warn(`[series] catalogue illisible (${e.message}) : aucune page de série ce jour.`);
    _cache = [];
  }
  return _cache;
}

export const cheminSerie = (slug) => `/series/${slug}/`;
export const CHEMIN_INDEX_SERIES = '/series/';

/** Le modèle de « 14 numéros · 2021 – 2025 » ; une seule année si début et fin tombent la même. */
export const cleResume = (v) => {
  const memeAn = v.d0.slice(0, 4) === v.d1.slice(0, 4);
  return v.type === 'comic' ? (memeAn ? 'serie.index.comicAn' : 'serie.index.comic')
    : (memeAn ? 'serie.index.coll' : 'serie.index.collPeriode');
};

/** Les séries d'une licence, plus récentes d'abord. */
export async function seriesDeLicence(licence) {
  return (await seriesWiki()).filter((s) => s.licence === licence)
    .sort((a, b) => b.d1.localeCompare(a.d1) || a.nom.localeCompare(b.nom));
}

export function _resetSeries() { _cache = null; }
