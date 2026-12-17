/**
 * La Terre à bois — serveur de données partagé
 * Kevin, son chum et son frère voient et ajoutent les mêmes points, zones et lignes.
 * Chaque téléphone envoie sa copie; le serveur fusionne élément par élément (le plus récent gagne)
 * et renvoie la version commune. Choisir les lots / voisins demande le NIP du propriétaire
 * (le premier NIP reçu devient le NIP).
 *
 * Déploiement : Déployer → Nouveau déploiement → Application Web
 *   Exécuter en tant que : Moi · Qui a accès : Tout le monde
 */
const NOM_FICHIER = 'terre-a-bois-donnees.json';

function vide_() { return { version: 1, maj: '', metaMaj: '', lots: [], voisins: [], decalage: [0, 0], points: [], lignes: [], zones: [], supprimes: {} }; }
function fichier_() {
  const it = DriveApp.getFilesByName(NOM_FICHIER);
  return it.hasNext() ? it.next() : DriveApp.createFile(NOM_FICHIER, JSON.stringify(vide_()), 'application/json');
}
function lire_() { const d = JSON.parse(fichier_().getBlob().getDataAsString() || '{}'); return Object.assign(vide_(), d); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function fusion_(srv, cli) {
  // suppressions : on garde la plus récente
  const sup = Object.assign({}, srv.supprimes || {});
  Object.keys(cli.supprimes || {}).forEach(function (id) { if (!sup[id] || cli.supprimes[id] > sup[id]) sup[id] = cli.supprimes[id]; });
  ['points', 'lignes', 'zones'].forEach(function (k) {
    const m = {};
    (srv[k] || []).forEach(function (x) { if (x && x.id) m[x.id] = x; });
    (cli[k] || []).forEach(function (x) { if (x && x.id && (!m[x.id] || (x.maj || '') > (m[x.id].maj || ''))) m[x.id] = x; });
    srv[k] = Object.keys(m).map(function (id) { return m[id]; }).filter(function (x) { return !(sup[x.id] && sup[x.id] >= (x.maj || '')); });
  });
  srv.supprimes = sup;
  return srv;
}

function doGet() { return json_({ ok: true, data: lire_() }); }

function doPost(e) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const b = JSON.parse(e.postData.contents);
    if (b.action !== 'sync' || !b.data) return json_({ ok: false, error: 'requête invalide' });
    const cli = b.data, props = PropertiesService.getScriptProperties();
    let srv = lire_();
    srv = fusion_(srv, cli);
    // lots et voisins : seulement avec le NIP (ou si le serveur n'en a pas encore)
    if ((cli.metaMaj || '') > (srv.metaMaj || '') || (!srv.lots.length && (cli.lots || []).length)) {
      const nip = props.getProperty('NIP');
      if (b.nip && !nip) props.setProperty('NIP', String(b.nip));
      const nipOk = b.nip && String(b.nip) === props.getProperty('NIP');
      if (nipOk || !srv.lots.length) { srv.lots = cli.lots || []; srv.voisins = cli.voisins || []; srv.metaMaj = cli.metaMaj; }
    }
    srv.maj = new Date().toISOString();
    fichier_().setContent(JSON.stringify(srv));
    return json_({ ok: true, data: srv });
  } finally { lock.releaseLock(); }
}
