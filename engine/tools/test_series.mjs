// Dépôt : Leonessa2/encyclo — fichier : engine/tools/test_series.mjs   (01/12/2026)
//
// Banc des PAGES PAR SÉRIE, sur le site construit (dist/). Il vérifie :
//  1. chaque page de série atteint le seuil (≥ 10 numéros / ≥ 8 objets) ;
//  2. aucune page de série ne parle d'argent ni ne renvoie vers veveprice ;
//  3. les mêmes séries existent dans les 5 langues du site ;
//  4. DEUX PAGES NE SE RESSEMBLENT PAS (demande du relecteur, 01/12) : part de
//     texte commun entre chaque paire de pages (blocs de 5 mots, indice de
//     Jaccard), sur la page entière ET sur la seule prose (sans la liste des
//     numéros / objets). Échec si une paire atteint 90 % sur la page entière.
//  6. (01/12/2026, Bing) toutes les images du site ont un alt non vide.
//  7. (24/12/2026) chaque page de série reçoit autant de liens de ses voisines
//     qu'elle en donne (avant : toujours les 12 mêmes pages citées).
//  9. (24/12/2026) le menu de l'ordinateur montre toutes les rubriques.
//  8. (24/12/2026) une série que VeVe coupe en deux noms reste une seule page.
//  5. les adresses gelées de sites/vevewiki/series.json : une adresse gelée
//     absente est SIGNALÉE (avertissement), jamais un échec — une série peut
//     être renommée par VeVe, la construction ne doit pas tomber pour ça.
// Pas de série du tout (catalogue muet) : le banc le dit et reste vert.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculerSeries } from '../lib/series_wiki.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const ROOT = join(ICI, '..', '..');
const DIST = join(ROOT, 'dist');
const SITE = process.env.SITE || 'vevewiki';
const LANGUES = ['', 'fr', 'es', 'it', 'de'];
const SEUIL_PROCHE = 0.9;

let ok = 0, ko = 0;
const dit = (cond, msg, detail = '') => {
  if (cond) { ok += 1; console.log(`  ✅ ${msg}`); } else { ko += 1; console.log(`  ❌ ${msg}${detail ? ` — ${detail}` : ''}`); }
};

const dossier = (l) => join(DIST, ...(l ? [l] : []), 'series');
const slugsDe = (l) => (existsSync(dossier(l))
  ? readdirSync(dossier(l), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : []);

const article = (html) => {
  const m = html.match(/<article class="fiche serie"[\s\S]*?<\/article>/);
  return m ? m[0] : '';
};
const texte = (h) => h.replace(/<[^>]+>/g, ' ').replace(/[\u0000-\u001f⁠-⁯]/g, '')
  .replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const blocs = (t) => {
  const m = t.split(' ').filter(Boolean);
  const s = new Set();
  for (let i = 0; i + 5 <= m.length; i += 1) s.add(m.slice(i, i + 5).join(' '));
  return s;
};
const jaccard = (a, b) => {
  let c = 0;
  for (const x of a) if (b.has(x)) c += 1;
  return c / (a.size + b.size - c || 1);
};

const en = slugsDe('');
console.log(`\nPages par série dans dist/ : ${en.length}`);
if (!en.length) {
  console.log('  ·  aucune page de série (catalogue muet ce jour) : rien à juger.');
  process.exit(0);
}

console.log('\n1. Seuil, 2. aucun prix');
const pages = [];
for (const slug of en) {
  const html = readFileSync(join(dossier(''), slug, 'index.html'), 'utf8');
  const art = article(html);
  dit(!!art, `${slug} : la page porte son article`);
  if (!art) continue;
  const liste = (art.match(/<ul class="fiche-pieces serie-liste">([\s\S]*?)<\/ul>/) || ['', ''])[1];
  const n = (liste.match(/<li/g) || []).length;
  const comic = /Issue #/.test(liste) || /serie-liste[\s\S]*?Issue/.test(art);
  const seuil = comic ? 10 : 8;
  if (n < seuil) dit(false, `${slug} : ${n} élément(s), sous le seuil ${seuil}`);
  const t = texte(art);
  const argent = /\$\s?\d|\bomi\b|\bfloor\b|\bprice\b|\bath\b|\batl\b/i.test(t) || /veveprice/i.test(art);
  if (argent) dit(false, `${slug} : un prix ou un lien veveprice sur la page`);
  const prose = texte(art.replace(/<ul class="fiche-pieces serie-liste">[\s\S]*?<\/ul>/, ''));
  pages.push({ slug, tout: blocs(t), prose: blocs(prose) });
}
dit(true, `${pages.length} page(s) lue(s), seuil et absence de prix contrôlés`);

console.log('\n3. Les mêmes séries dans toutes les langues');
for (const l of LANGUES.slice(1)) {
  const autres = slugsDe(l);
  dit(autres.join(',') === en.join(','), `/${l}/series/ : ${autres.length} page(s), les mêmes qu'en anglais`);
}

console.log('\n4. Deux pages ne se ressemblent pas');
let maxTout = { v: 0 }, maxProse = { v: 0 }, somme = 0, paires = 0;
for (let i = 0; i < pages.length; i += 1) {
  for (let j = i + 1; j < pages.length; j += 1) {
    const a = jaccard(pages[i].tout, pages[j].tout);
    const b = jaccard(pages[i].prose, pages[j].prose);
    somme += a; paires += 1;
    if (a > maxTout.v) maxTout = { v: a, p: `${pages[i].slug} / ${pages[j].slug}` };
    if (b > maxProse.v) maxProse = { v: b, p: `${pages[i].slug} / ${pages[j].slug}` };
  }
}
const pc = (x) => `${(x * 100).toFixed(1)} %`;
console.log(`  ·  page entière : texte commun moyen ${pc(somme / (paires || 1))}, maximum ${pc(maxTout.v)} (${maxTout.p || '-'})`);
console.log(`  ·  prose seule (sans la liste) : maximum ${pc(maxProse.v)} (${maxProse.p || '-'})`);
dit(maxTout.v < SEUIL_PROCHE, `aucune paire de pages à ${pc(SEUIL_PROCHE)} de texte commun ou plus`, maxTout.p);

console.log('\n5. Adresses gelées');
const gelFichier = join(ROOT, 'sites', SITE, 'series.json');
const gel = existsSync(gelFichier) ? Object.values(JSON.parse(readFileSync(gelFichier, 'utf8')).series || {}) : [];
const absentes = gel.filter((s) => !en.includes(s));
const nonGelees = en.filter((s) => !gel.includes(s));
if (absentes.length) console.log(`::warning title=Séries gelées absentes::${absentes.length} adresse(s) gelée(s) sans page ce jour : ${absentes.slice(0, 8).join(', ')}`);
if (nonGelees.length) console.log(`::warning title=Séries à geler::${nonGelees.length} série(s) nouvelle(s) à geler dans series.json : ${nonGelees.slice(0, 8).join(', ')}`);
console.log(`  ·  ${gel.length} adresse(s) gelée(s), ${absentes.length} absente(s), ${nonGelees.length} pas encore gelée(s)`);

console.log('\n6. Toutes les images du site ont un texte alternatif (Bing, 01/12/2026)');
{
  const vides = [];
  const parcourir = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) parcourir(p);
      else if (e.name.endsWith('.html')) {
        for (const img of readFileSync(p, 'utf8').match(/<img\b[^>]*>/g) || []) {
          if (!/\balt="[^"]+"/.test(img)) vides.push(p.slice(DIST.length));
        }
      }
    }
  };
  parcourir(DIST);
  dit(vides.length === 0, 'aucune <img> sans alt ni avec alt vide', `${vides.length} : ${[...new Set(vides)].slice(0, 5).join(', ')}`);
}

console.log('\n7. Chaque page de série est citée par ses voisines (24/12/2026)');
for (const l of LANGUES) {
  const recus = new Map(en.map((x) => [x, 0])), cites = new Map();
  for (const slug of slugsDe(l)) {
    const art = article(readFileSync(join(dossier(l), slug, 'index.html'), 'utf8'));
    const vers = new Set([...art.matchAll(/href="(?:\/[a-z]{2})?\/series\/([^"/]+)\/"/g)].map((m) => m[1]).filter((x) => x !== slug));
    cites.set(slug, vers.size);
    for (const x of vers) recus.set(x, (recus.get(x) || 0) + 1);
  }
  // Autant de liens reçus que donnés : la boucle est juste. Avant, 59 pages sur 94 n'en recevaient aucun.
  const mal = [...cites].filter(([x, n]) => recus.get(x) !== n).map(([x, n]) => `${x} (${recus.get(x)} reçus, ${n} donnés)`);
  dit(mal.length === 0, `/${l ? `${l}/` : ''}series/ : chaque page reçoit autant de liens de ses voisines qu'elle en donne`, `${mal.length} : ${mal.slice(0, 3).join(', ')}`);
}

console.log('\n8. Une série coupée en deux noms par VeVe reste une seule page (24/12/2026)');
{
  const ligne = (series, n, an, d, name) => ({ kind: 'Comic', series, licensor: 'Marvel', name: name || `${series} #${n} (${an})`, edition_type: String(n), release_date: d });
  const cat = [
    ...[1, 2, 3, 4, 5, 6].map((n) => ligne('Essai', n, 2025, '01/03/2025')),
    ...[7, 8, 9, 10].map((n) => ligne('Essai Vol. 1', n, 2025, '01/04/2025')),
    ligne('Essai Vol. 1', 1, 1983, '01/05/2025'),           // autre année de titre : reste à part
    ...[1, 2, 3].map((n) => ligne('Essai Bis', n, 2025, '01/04/2025')),   // autre nom : reste à part
  ];
  const regles = { marvel: [{ titulaires: new Set(['Marvel']), nom: null }] };
  const s = calculerSeries(cat, regles, new Set(['marvel']), '2026-01-01', { essai: 'essai' });
  dit(s.length === 1 && s[0].slug === 'essai' && s[0].nom === 'Essai' && s[0].nNumeros === 10 && s[0].nObjets === 10,
    'les numéros du second nom rejoignent la série gelée, et elle seule', JSON.stringify(s.map((x) => [x.slug, x.nom, x.nNumeros, x.nObjets])));
  dit(calculerSeries(cat, regles, new Set(['marvel']), '2026-01-01', {}).length === 0, 'sans adresse gelée, rien n’est regroupé');
}

console.log('\n9. Le menu de l’ordinateur montre toutes les rubriques (24/12/2026)');
{
  // La barre du téléphone n'a que 4 places : le thème y cache des liens, et la barre
  // latérale doit TOUS les remontrer. « Séries » y est resté caché du 01/12 au 24/12.
  const css = readFileSync(join(ROOT, 'themes', 'encyclopedie', 'theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const vises = (etat) => new Set([...css.matchAll(new RegExp(`([^{}]*\\.nav__liens a\\[href\\$=[^{}]*)\\{display:${etat}\\}`, 'g'))]
    .flatMap((m) => [...m[1].matchAll(/href\$="([^"]+)"/g)].map((x) => x[1])));
  const caches = vises('none'), montres = vises('flex');
  const oublies = [...caches].filter((x) => !montres.has(x));
  dit(caches.size > 0 && oublies.length === 0, `${caches.size} liens cachés au téléphone, tous remontrés sur ordinateur`, `oubliés : ${oublies.join(', ')}`);
}

console.log(`\n${ko === 0 ? '✅ séries : tout est vert' : `❌ ${ko} contrôle(s) en échec`} (${ok + ko} contrôles)\n`);
process.exit(ko === 0 ? 0 : 1);
