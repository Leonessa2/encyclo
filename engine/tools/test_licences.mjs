// Dépôt : Leonessa2/encyclo — fichier : engine/tools/test_licences.mjs
// (29/11/2026, lot SEO 4). Banc « licences » : le rattachement des licences du
// Sheet des marques aux objets du catalogue (engine/lib/licences_catalogue.mjs,
// règles dans sites/<site>/licences.json).
//   1. chaque licence publiée du Sheet a ses règles (sinon : 0 objet, en
//      silence, et sa fiche disparaît) ;
//   2. le calcul, sur un jeu d'essai fabriqué : drop à venir ignoré, règle
//      « titulaire ET nom » qui exige les deux, titulaire exact, dates
//      JJ/MM/AAAA lues comme le catalogue les écrit, séries comptées une fois.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireRegles, agregerCatalogue, dateIso } from '../lib/licences_catalogue.mjs';

const ROOT = process.cwd();
const SITE = process.env.SITE || '';
let ko = 0;
const ok = (c, msg, detail = '') => { console.log(`  ${c ? '✅' : '❌'} ${msg}${detail ? `   — ${detail}` : ''}`); if (!c) ko += 1; };

const regles = lireRegles();
ok(!!regles, `sites/${SITE}/licences.json lu`);
const marques = JSON.parse(readFileSync(join(ROOT, 'sites', SITE, 'editorial', 'brands.json'), 'utf8')).records || [];
const publiees = marques.filter((r) => !/^(faux|false|0|non)$/i.test(String(r.publie ?? '').trim())).map((r) => String(r.licence).trim());
const sans = publiees.filter((l) => !regles?.[l]?.length);
ok(sans.length === 0, `chaque licence publiée a ses règles (${publiees.length})`, sans.length ? `sans règle : ${sans.join(', ')}` : '');

ok(dateIso('05/12/2026 16:00:00') === '2026-12-05', 'date du catalogue (JJ/MM/AAAA) lue', dateIso('05/12/2026 16:00:00'));

const R = {
  a: [{ titulaires: new Set(['Studio A']) }],
  b: [{ titulaires: new Set(['Studio B']), nom: /pandora/i }],
};
const cat = [
  { licensor: 'Studio A', brand: 'X', series: 'S1', kind: 'Collectible', rarity: 'RARE', release_date: '01/02/2022 10:00:00' },
  { licensor: 'Studio A', brand: 'X', series: 'S1', kind: 'Comic', rarity: 'COMMON', release_date: '03/03/2023 10:00:00' },
  { licensor: 'Studio A', brand: 'X', series: 'S2', kind: 'Collectible', rarity: 'RARE', release_date: '01/01/2030 10:00:00' },
  { licensor: 'Studio A Bis', brand: 'X', series: 'S9', kind: 'Collectible', rarity: 'RARE', release_date: '01/02/2022 10:00:00' },
  { licensor: 'Studio B', brand: 'Pandora Collection', series: 'P1', kind: 'Collectible', rarity: 'RARE', release_date: '01/02/2024 10:00:00' },
  { licensor: 'Studio B', brand: 'Autre', series: 'Q1', kind: 'Collectible', rarity: 'RARE', release_date: '01/02/2024 10:00:00' },
  { licensor: 'Studio C', brand: 'Pandora', series: 'P2', kind: 'Collectible', rarity: 'RARE', release_date: '01/02/2024 10:00:00' },
];
const g = agregerCatalogue(cat, R, '2026-11-29');
ok(g.a?.n_items === 2, 'drop à venir ignoré, titulaire exact', `a : ${g.a?.n_items} objet(s), attendu 2`);
ok(g.a?.n_series === 1 && g.a?.series?.[0]?.n === 2, 'une série comptée une fois', `a : ${g.a?.n_series} série(s)`);
ok(g.a?.n_comics === 1 && g.a?.n_collectibles === 1 && g.a?.raretes?.RARE === 1 && !g.a?.raretes?.COMMON, 'comics à part, raretés des seuls collectibles');
ok(g.a?.first_drop === '2022-02-01' && g.a?.last_drop === '2023-03-03', 'premier et dernier drop', `${g.a?.first_drop} → ${g.a?.last_drop}`);
ok(g.b?.n_items === 1, 'règle « titulaire ET nom » : les deux exigés', `b : ${g.b?.n_items} objet(s), attendu 1`);

if (ko) { console.log(`❌ licences : ${ko} contrôle(s) en échec`); process.exit(1); }
console.log('✅ licences : tout est conforme');
