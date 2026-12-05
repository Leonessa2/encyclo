import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import fonctionnalitesEteintes from './engine/lib/astro_features.mjs';
import routesCompte from './engine/lib/astro_routes_compte.mjs';
import reserveAnalytics from './engine/lib/astro_reserve_analytics.mjs';
import temoinBuild from './engine/lib/astro_temoin_build.mjs';
// 📊 LOT 157 — depose le classement d'amplitude dans `.reserve/` AU BUILD, pour
// que `/analytics/market/` (rendue a la demande) n'ait pas a rappeler
// `dataset()` : 10 328 ms mesurees au lot 125.
import extremes from './engine/lib/astro_extremes.mjs';
import { satteri } from '@astrojs/markdown-satteri';
import figuresMarkdown from './engine/lib/figures_markdown.mjs';
import { siteUrl } from './moteur/lib/manifest.mjs';
import { epuration } from './moteur/lib/epure.mjs';

// Rendu HYBRIDE : chaque site choisit son mode via la variable RENDERING
//   static  (defaut) = tout est pre-genere, aucun serveur
//   server           = les MEMES pages pre-generees + les routes qui declarent
//                      `prerender = false` (comptes, donnees live)
// 🏷 LOT SEO 2 (29/11/2026) : une page de thème du blog n'est qu'une liste de
// titres (57 à 85 mots, mesuré le 28/11). Elle reste pour le lecteur, mais
// n'entre dans Google (et le plan du site) qu'à partir de 20 articles. Le
// moteur lit ce seuil (moteur/lib/blog.mjs, SEUIL_INDEX_TAG, 4 par défaut).
process.env.TAG_MIN_INDEX ||= '20';

const mode = process.env.RENDERING || 'static';

// ⭐ `output` RESTE 'static' DANS LES DEUX MODES, ET C'EST VOLONTAIRE.
// Avec `output: 'server'`, Astro rend TOUT a la demande sauf mention contraire :
// les 458 pages perdraient leur pre-generation, donc la vitesse ET l'avantage
// SEO qui est la raison d'etre de ce reseau. En gardant 'static' et en ajoutant
// seulement l'adaptateur, la charge de la preuve s'inverse : tout reste
// pre-genere, et une route ne devient dynamique QUE si elle le declare.
//
// ⚠️ A CONNAITRE : une route `prerender = false` FAIT ECHOUER le build en mode
// static (aucun adaptateur, erreur NoAdapterInstalled). Une telle route doit
// donc conditionner son propre `prerender` au mode — cf. src/pages/api/sante.js.
// ═══════════════════════════════════════════════════════════════════════════
// 🔴🔴 LE 403 « Cross-site POST form submissions are forbidden » (lot 91)
// ═══════════════════════════════════════════════════════════════════════════
// LE SYMPTOME : page blanche au clic sur « créer mon compte », en production
// seulement. Le formulaire est pourtant sur le même domaine que sa cible.
//
// LE MECANISME, lu dans `astro/dist/core/app/origin-check.js` :
//     const isSameOrigin = request.headers.get("origin") === url.origin;
// Le navigateur envoie `Origin: https://veveprice.com`. Mais nginx parle
// **http** à Node (`proxy_pass http://127.0.0.1:4321`), et l'adaptateur
// reconstruit `url` depuis le protocole de la CONNEXION — donc
// `http://veveprice.com`. Deux origines identiques au schéma près : 403.
//
// ⭐⭐ nginx transmettait déjà `X-Forwarded-Proto: https`. **Astro l'IGNORE**
//    tant qu'on ne lui a pas dit à quel proxy se fier
//    (`validateForwardedHeaders`, dans `core/app/node.js` : sans
//    `allowedDomains`, l'en-tête est jeté sans un mot).
//
// ⛔ CE N'EST PAS `checkOrigin: false`. Désactiver la protection CSRF pour
//    faire passer un formulaire, c'est retirer le garde-fou au lieu de le
//    renseigner. Ici on ne l'affaiblit pas : on lui donne l'origine de
//    référence qui lui manquait, et il continue de refuser tout le reste.
//
// ⚠️ DERIVE DU MANIFESTE, jamais écrite en dur : ce moteur sert plusieurs
//    sites, et un domaine codé ici ferait échouer tous les autres — en
//    silence, et seulement en production.
const origineDuSite = (() => {
  try { return new URL(siteUrl()); }
  catch { return new URL('https://veveprice.com'); }
})();

export default defineConfig({
  site: process.env.SITE_URL || 'https://veveprice.com',
  output: 'static',
  adapter: mode === 'server' ? node({ mode: 'standalone' }) : undefined,
  security: {
    allowedDomains: [{
      protocol: origineDuSite.protocol.replace(':', ''),
      hostname: origineDuSite.hostname,
    }],
  },
  // Retire les talons de redirection des fonctionnalites eteintes par le
  // manifeste (un wiki n'a pas de pages de prix). Sans quoi Astro emet
  // /movers/ et /collections/ en pages fantomes. Cf.
  // engine/lib/astro_features.mjs — no-op quand la fonctionnalite est active.
  // ⛔⛔ `routesCompte(mode)` — arbitrage du 31/07. Les 4 routes de compte
  // deviennent « a la demande » UNIQUEMENT en mode server. C'est ce qui fait
  // enfin tourner le middleware de session : Astro ne l'appelle que pour les
  // routes rendues a la demande, et elles etaient toutes pre-generees en
  // silence (`prerender` ecrit en EXPRESSION, jamais evaluee).
  // 🔴 LOT 128 — `temoinBuild(mode)` EN DERNIER, ET L'ORDRE EST LE DISPOSITIF.
  // Il enregistre ce que le build a deposé ; il doit donc passer APRES ceux qui
  // déposent. Astro appelle `astro:build:done` dans l'ordre des intégrations.
  // 1.4.0 : `epuration()` retire commentaires et blancs de tout ce qui est servi
  // (scripts, feuilles, scripts en ligne des pages), à la fin de la construction.
  integrations: [fonctionnalitesEteintes(), routesCompte(mode), reserveAnalytics(mode), temoinBuild(mode), epuration(), extremes()],
  // `![legende](figure:mon-id)` dans un article .md du depot -> figure de
  // donnees tracee AU BUILD, exactement comme pour un corps venu du Sheet.
  // Une seule syntaxe pour les deux pipelines.
  // ⚠️ Astro 7 rend le Markdown avec SATTERI, pas avec remark : passer un
  //    greffon remark ici fait echouer le build en reclamant une dependance de
  //    plus (`@astrojs/markdown-remark`). On utilise donc le systeme de
  //    greffons de Satteri, deja installe. Cf. engine/lib/figures_markdown.mjs
  markdown: { processor: satteri({ mdastPlugins: [figuresMarkdown] }) },
  // 27/11/2026 : les renvois /movers/ -> /market/ (pages de veveprice) sont
  // retirés : ils ne produisaient rien sur le wiki.
  redirects: {
    // 27/11/2026 : /offre/ (page « Pricing » de veveprice) retirée du wiki,
    // décision de Preda : renvoi vers l'accueil du wiki, dans la même langue.
    '/offre/':    { status: 301, destination: '/' },
    '/fr/offre/': { status: 301, destination: '/fr/' },
    '/es/offre/': { status: 301, destination: '/es/' },
    '/it/offre/': { status: 301, destination: '/it/' },
    '/de/offre/': { status: 301, destination: '/de/' },
    // 01/12/2026 : lot « anciennes-adresses ». 26 adresses d'un ancien
    // vevewiki vues en 404 dans Search Console (relevé du relecteur),
    // renvoyées vers la page actuelle la plus proche. Même méthode que
    // /offre/ (choix de Preda du 27/11). nginx décode l'adresse avant de
    // chercher le fichier : « %3A » = « : » et « %26 » = « & », une seule
    // entrée couvre les deux écritures.
    '/blog/introducing-veve-artworks':                   { status: 301, destination: '/blog/veve-artworks-and-silent-auctions/' },
    '/blog/veve-101:-show-your-collection':              { status: 301, destination: '/blog/' },
    '/blog/veve-101:-collectible-rarities-and-more':     { status: 301, destination: '/blog/veve-rarity-tiers-explained/' },
    '/blog/phygital-terms-&-conditions':                 { status: 301, destination: '/blog/' },
    '/blog/veve-101:-go-to-market':                      { status: 301, destination: '/blog/how-veve-drops-work-formats/' },
    '/blog/how-the-veve-nft-marketplace-works':          { status: 301, destination: '/blog/what-is-a-floor-price/' },
    '/blog/how-to-use-augmented-reality-feature':        { status: 301, destination: '/blog/augmented-reality-on-veve/' },
    '/blog/veve-101:-drops-&-gems':                      { status: 301, destination: '/blog/how-veve-drops-work-formats/' },
    '/blog/veve-101:-kyc-guide':                         { status: 301, destination: '/blog/' },
    '/blog/veve-101:-bring-your-collection-to-life':     { status: 301, destination: '/blog/augmented-reality-on-veve/' },
    '/blog/veveverse:-what-you-need-to-know':            { status: 301, destination: '/blog/' },
    '/blog/kyc:-what-you-need-to-know':                  { status: 301, destination: '/blog/' },
    '/blog/merge-accounts:-what-you-need-to-know':       { status: 301, destination: '/blog/' },
    '/blog/veve-waitlist-drops:-what-you-need-to-know':  { status: 301, destination: '/blog/spending-mcp-points-waitlist-entries/' },
    '/blog/-crypto-pay-in:-what-you-need-to-know':       { status: 301, destination: '/blog/' },
    '/blog/veve-metadata:-what-you-need-to-know':        { status: 301, destination: '/blog/' },
    '/blog/augmented-reality:-the-future-of-digital-collectibles-with-veve': { status: 301, destination: '/blog/augmented-reality-on-veve/' },
    '/blog/-introducing:-veve-digital-comics':           { status: 301, destination: '/blog/veve-digital-comics-explained/' },
    '/submit':    { status: 301, destination: '/' },
    '/sitemap':   { status: 301, destination: '/annuaire/' },
    '/privacy':   { status: 301, destination: '/legal/privacy/' },
    '/resources': { status: 301, destination: '/annuaire/' },
    '/about':     { status: 301, destination: '/' },
    '/i18n':      { status: 301, destination: '/' },
  },
  build: { format: 'directory' },
  compressHTML: true,
  devToolbar: { enabled: false },
  // ═════════════════════════════════════════════════════════════════════════
  // 🔬 LOT 136 — L'IDENTITE DU BUILD, FIGEE A LA COMPILATION (P35)
  // ═════════════════════════════════════════════════════════════════════════
  // ⭐⭐ POURQUOI ICI ET PAS DANS LA ROUTE. Le processus qui SERT n'a pas
  //   l'environnement du BUILD — c'est la lecon deja payee par `/api/sante`,
  //   qui repondait `"mode":"static"` sur un site tournant en mode server parce
  //   qu'elle lisait `process.env.RENDERING` a la requete. Une valeur de build
  //   se GRAVE dans le bundle, elle ne se lit pas plus tard.
  // ⭐ Et une horodatage calcule a la requete rendrait « maintenant » : la seule
  //   reponse qui ne renseigne sur rien.
  //
  // ⛔ `__COMMIT__` vaut `null` si le constructeur ne passe pas de SHA, et ce
  //   n'est PAS un defaut a masquer. INCONNU ≠ ZERO : `test:cache` sort
  //   INDECIDABLE sur ce point. Le jour ou Coolify (ou un `--build-arg`) fournit
  //   `SOURCE_COMMIT`, la valeur apparait sans qu'aucune ligne ne change ici.
  //   ⚠️ Les trois noms sont acceptes parce qu'on ne sait pas lequel le
  //   constructeur emploie — et le DEMANDER coute une conversation, alors que
  //   les trois accepter coute une ligne. On mesurera lequel a servi.
  vite: {
    define: {
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
      __COMMIT__: JSON.stringify(
        process.env.SOURCE_COMMIT || process.env.GIT_COMMIT || process.env.COMMIT_SHA || null,
      ),
    },
  },
});
