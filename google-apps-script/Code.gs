/**
 * La Terre à bois — serveur de données partagé (facultatif)
 * Permet à Kevin, son chum et son frère de voir et modifier les mêmes données.
 *
 * Installation :
 * 1. script.google.com → Nouveau projet → coller ce fichier.
 * 2. Exécuter une fois « definirNip » après avoir mis votre NIP dans la ligne ci-dessous (puis l'effacer).
 * 3. Déployer → Nouveau déploiement → Application Web → Exécuter en tant que : moi ; Accès : Tout le monde.
 * 4. Copier l'URL /exec dans app.js (const API = '...').
 */
const NIP_A_DEFINIR = ''; // ex. '1234' — à effacer après avoir exécuté definirNip()
const NOM_FICHIER = 'terre-a-bois-donnees.json';

function definirNip() {
  if (!NIP_A_DEFINIR) throw new Error('Mets ton NIP dans NIP_A_DEFINIR');
  PropertiesService.getScriptProperties().setProperty('NIP', NIP_A_DEFINIR);
  Logger.log('NIP enregistré. Efface-le du code maintenant.');
}
function fichier_() {
  const it = DriveApp.getFilesByName(NOM_FICHIER);
  return it.hasNext() ? it.next() : DriveApp.createFile(NOM_FICHIER, JSON.stringify({ version: 1, maj: null, lots: [], decalage: [0, 0], points: [], lignes: [], zones: [] }), 'application/json');
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet(e) { return json_({ ok: true, data: JSON.parse(fichier_().getBlob().getDataAsString()) }); }
function doPost(e) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const b = JSON.parse(e.postData.contents);
    if (String(b.nip) !== PropertiesService.getScriptProperties().getProperty('NIP')) return json_({ ok: false, error: 'NIP incorrect' });
    if (b.action !== 'save' || !b.data || !Array.isArray(b.data.points)) return json_({ ok: false, error: 'requête invalide' });
    fichier_().setContent(JSON.stringify(b.data));
    return json_({ ok: true });
  } finally { lock.releaseLock(); }
}
