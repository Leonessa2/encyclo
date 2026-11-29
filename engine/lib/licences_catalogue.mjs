// Dépôt : Leonessa2/encyclo — fichier : engine/lib/licences_catalogue.mjs
// (29/11/2026, lot SEO 4 : fiches de marque enrichies depuis les données)
//
// Rattache chaque licence du Sheet des marques aux objets du CATALOGUE du
// Scrapeur (la donnée du jour), avec les règles écrites dans
// sites/vevewiki/licences.json. Rend, par licence, les compteurs de la fiche
// ET le détail affiché dessous (séries, raretés, années).
//
// ⭐ Une seule source pour toute la page : « En bref », la figure, le rang et
//    le détail viennent tous d'ici. Avant, « En bref » lisait un fichier figé
//    (engine/data/licence_agregats.json, copié de veve-sites le 26/11) ; il
//    reste le secours si le catalogue ou les règles manquent.
// ⭐ Seuls les objets DÉJÀ SORTIS comptent (release_date <= jour de
//    construction) : le catalogue annonce aussi les drops à venir.
// ⛔ Aucun prix ici : la fiche du wiki n'en affiche pas (banc `fuite`).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.env.PROJECT_ROOT || process.cwd();
const SITE = process.env.SITE || '';

// « 05/12/2026 16:00:00 » (règle du catalogue : JJ/MM/AAAA) -> « 2026-12-05 ».
export function dateIso(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

export function lireRegles() {
  const p = join(ROOT, 'sites', SITE, 'licences.json');
  if (!existsSync(p)) return null;
  const j = JSON.parse(readFileSync(p, 'utf8'));
  const out = {};
  for (const [lic, regles] of Object.entries(j.regles || {})) {
    out[lic] = regles.map((r) => ({
      titulaires: r.titulaires ? new Set(r.titulaires) : null,
      nom: r.nom ? new RegExp(r.nom, 'i') : null,
    }));
  }
  return out;
}

const correspond = (row, r) =>
  (!r.titulaires || r.titulaires.has(String(row.licensor ?? '').trim()))
  && (!r.nom || r.nom.test(`${row.brand ?? ''} | ${row.series ?? ''}`));

/** Calcule les agrégats par licence. `aujourdHui` = « AAAA-MM-JJ ».
 *  Rend `{}` si les règles ou le catalogue manquent (l'appelant garde alors
 *  le fichier figé). */
export function agregerCatalogue(cat, regles, aujourdHui) {
  if (!regles || !Array.isArray(cat) || !cat.length) return {};
  const acc = {};
  for (const row of cat) {
    const d = dateIso(row.release_date);
    if (!d || d > aujourdHui) continue;
    for (const [lic, rs] of Object.entries(regles)) {
      if (!rs.some((r) => correspond(row, r))) continue;
      const a = (acc[lic] ||= {
        n_items: 0, first_drop: '', last_drop: '', n_comics: 0, n_collectibles: 0,
        raretes: {}, annees: {}, _series: new Map(),
      });
      a.n_items += 1;
      const comic = String(row.kind ?? '').toLowerCase() === 'comic';
      if (comic) a.n_comics += 1; else a.n_collectibles += 1;
      if (!comic && row.rarity) a.raretes[row.rarity] = (a.raretes[row.rarity] || 0) + 1;
      const an = d.slice(0, 4);
      a.annees[an] = (a.annees[an] || 0) + 1;
      if (!a.first_drop || d < a.first_drop) a.first_drop = d;
      if (!a.last_drop || d > a.last_drop) a.last_drop = d;
      const nom = String(row.series ?? '').trim() || String(row.brand ?? '').trim();
      if (nom) {
        const s = a._series.get(nom) || { nom, date: d, n: 0, comic };
        s.n += 1;
        if (d < s.date) s.date = d;
        a._series.set(nom, s);
      }
    }
  }
  const out = {};
  for (const [lic, a] of Object.entries(acc)) {
    const series = [...a._series.values()].sort((x, y) => (y.date.localeCompare(x.date)) || x.nom.localeCompare(y.nom));
    out[lic] = {
      n_series: series.length, n_items: a.n_items,
      first_mint: '', first_drop: a.first_drop, first_drop_source: 'catalogue',
      last_drop: a.last_drop, n_comics: a.n_comics, n_collectibles: a.n_collectibles,
      raretes: a.raretes, annees: a.annees, series,
    };
  }
  return out;
}
