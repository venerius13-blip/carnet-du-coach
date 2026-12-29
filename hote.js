// Relie le Carnet du coach à votre base Firebase : connexion, lecture en direct, écriture, travail hors ligne.
(() => {
  const F = window.FB, K = window.CDC_CONFIG || {};
  const ecran = document.createElement('div');
  ecran.id = 'connexion';
  document.body.append(ecran);
  const montre = html => { ecran.innerHTML = `<div class="cx"><h1><img src="${document.getElementById('blason').src}" alt="F.C. Franconville">Carnet du coach</h1>${html}</div>`; ecran.hidden = false; };

  let donne; const pret = new Promise(r => donne = r);
  const telecharge = (nom, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const MIME = { jpg: 'image/jpeg', json: 'application/json', csv: 'text/csv' };
  const fichiers = {
    // Sur téléphone : ouvre le menu de partage (WhatsApp, etc.). Sur ordinateur : télécharge.
    async save({ filename, data }) {
      const blob = new Blob([data], { type: MIME[filename.split('.').pop()] || 'application/octet-stream' });
      const f = new File([blob], filename, { type: blob.type });
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
        try { await navigator.share({ files: [f] }); return { status: 'saved' }; }
        catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; }
      }
      telecharge(filename, blob); return { status: 'saved' };
    }
  };
  window.claude = { use: n => n === 'db' ? pret : Promise.resolve(n === 'downloads' ? fichiers : null) };
  window.CDC = { deco() {} };

  if (!K.apiKey || !K.projectId) { montre('<p>L’application n’est pas encore reliée à votre base. Ouvrez la page « installer.html » et suivez les étapes, puis remplacez le fichier config.js.</p>'); return; }

  const app = F.initializeApp(K);
  const auth = F.initializeAuth(app, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] });
  const db = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });

  // ---- écritures : gardées sur le téléphone si le réseau manque, envoyées à son retour
  const code = e => ({ code: { 'permission-denied': 'invalid_argument', 'not-found': 'invalid_argument', 'resource-exhausted': 'quota_exceeded' }[e?.code] || 'unavailable' });
  const etat = document.createElement('div'); etat.id = 'reseau'; etat.hidden = true; etat.setAttribute('role', 'status'); document.body.prepend(etat);
  let attente = 0, debut = 0;
  const voyant = () => { const long = attente && (!navigator.onLine || Date.now() - debut > 3000); etat.hidden = !long; etat.textContent = 'En attente du réseau : gardé sur ce téléphone, envoi automatique'; };
  setInterval(voyant, 1000); addEventListener('online', voyant); addEventListener('offline', voyant);
  const ecrit = p => {
    if (!attente++) debut = Date.now();
    let rendu = false;
    const fin = p.then(() => { attente--; voyant(); }, e => { attente--; voyant(); if (rendu) { etat.textContent = 'Une modification a été refusée par la base.'; etat.hidden = false; } throw code(e); });
    fin.catch(() => {});
    return Promise.race([fin, new Promise(r => setTimeout(() => { rendu = true; r(); }, 2500))]);
  };
  const plat = (o, avant = []) => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? plat(v, [...avant, k]) : v === undefined ? [] : [new F.FieldPath(...avant, k), v]);
  const ref = p => F.doc(db, ...p.split('/'));
  const base = {
    collection: c => ({
      onSnapshot: (suite, erreur) => F.onSnapshot(F.collection(db, c), { includeMetadataChanges: true },
        s => suite({ docs: s.docs.map(d => ({ id: d.id, data: () => d.data() })), metadata: { fromCache: s.metadata.fromCache } }),
        e => { if (e.code === 'permission-denied') refuse(); erreur?.(code(e)); })
    }),
    doc: p => ({
      // merge : deux téléphones qui créent la même fiche ne s'effacent jamais
      set: d => ecrit(F.setDoc(ref(p), d, { merge: true })),
      update: d => { const a = plat(d); return a.length ? ecrit(F.updateDoc(ref(p), ...a)) : Promise.resolve(); },
      delete: () => ecrit(F.deleteDoc(ref(p))),
      async get() {
        const lent = new Promise((_, non) => setTimeout(non, 2500));
        const d = await Promise.race([F.getDoc(ref(p)), lent]).catch(() => F.getDocFromCache(ref(p))).catch(() => null);
        return { exists: !!d?.exists(), data: () => d?.data() };
      }
    })
  };

  // ---- connexion
  const MSG = { 'auth/invalid-credential': 'E-mail ou mot de passe incorrect.', 'auth/wrong-password': 'E-mail ou mot de passe incorrect.', 'auth/user-not-found': 'E-mail ou mot de passe incorrect.', 'auth/invalid-email': 'Cette adresse e-mail n’est pas valide.', 'auth/too-many-requests': 'Trop d’essais. Patientez quelques minutes.', 'auth/network-request-failed': 'Pas de connexion internet.', 'auth/user-disabled': 'Ce compte a été désactivé.' };
  const formulaire = () => {
    montre(`<form id="cxf"><label>E-mail<input id="cxe" type="email" autocomplete="username" required></label><label>Mot de passe<input id="cxm" type="password" autocomplete="current-password" required></label><p id="cxr" role="alert"></p><button id="cxb">Se connecter</button><button type="button" id="cxo">Mot de passe oublié</button></form>`);
    const $ = i => document.getElementById(i), dit = t => $('cxr').textContent = t;
    $('cxf').onsubmit = async e => {
      e.preventDefault(); dit(''); $('cxb').disabled = true;
      try { await F.signInWithEmailAndPassword(auth, $('cxe').value.trim(), $('cxm').value); }
      catch (x) { dit(MSG[x.code] || 'Connexion impossible. Réessayez.'); const b = $('cxb'); if (b) b.disabled = false; }
    };
    $('cxo').onclick = async () => {
      const m = $('cxe').value.trim(); if (!m) return dit('Écrivez d’abord votre e-mail.');
      try { await F.sendPasswordResetEmail(auth, m); } catch (x) { if (MSG[x.code] && x.code !== 'auth/user-not-found') return dit(MSG[x.code]); }
      dit('Si ce compte existe, un e-mail vient de partir. Regardez aussi les indésirables.');
    };
  };
  const refuse = () => { montre('<p>Ce compte n’a pas accès à cette base. Vérifiez que son e-mail est bien dans les règles Firestore, écrit en minuscules.</p><button id="cxd">Changer de compte</button>'); document.getElementById('cxd').onclick = () => window.CDC.deco(true); };
  window.CDC.deco = async force => {
    if (!force && attente) { etat.textContent = 'Des saisies attendent le réseau. Reconnectez-vous à internet avant de vous déconnecter.'; etat.hidden = false; return; }
    // Rien ne reste sur le téléphone après la déconnexion
    try { await F.signOut(auth); await F.terminate(db); await F.clearIndexedDbPersistence(db); } catch {}
    location.reload();
  };
  let ouvert = false;
  F.onAuthStateChanged(auth, u => {
    if (u) { ecran.hidden = true; ecran.innerHTML = ''; if (!ouvert) { ouvert = true; attente++; debut = Date.now(); F.waitForPendingWrites(db).catch(() => {}).then(() => { attente--; voyant(); }); donne(base); } }
    else if (ouvert) location.reload(); else formulaire();
  });
  montre('<p>Ouverture…</p>');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
