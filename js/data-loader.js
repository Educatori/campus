// data-loader.js
// ─────────────────────────────────────────────────────────────
// Carica i dati sensibili (studenti, permessi, assenze) da
// Firebase Realtime Database, con fallback ai dati locali.
// Salva automaticamente le modifiche giornaliere su Firebase.
//
// 📌 CONFIGURAZIONE STATICA (PAROLE_*, LAB_PRANZO, TURNI_DINNER,
//    LAB_DINNER, OVERRIDE_TURNI_DINNER_CLASSI, CALENDARIO_GRUPPI_DINNER)
//    Vive in js/core/config-static.js, caricato SEMPRE (online e offline).
//    NON va duplicata qui.
//
// ⚠️ OVERRIDE_TURNI_DINNER (cognomi → turno) NON è più qui:
//    arriva da offline/permessi_26_offline.js (offline) o da Firebase
//    (§3c-bis, online). Qui resta solo un fallback vuoto.
// ─────────────────────────────────────────────────────────────

import { db, ref, get, set, onValue } from './firebase-campus_hub-config.js';

// ─────────────────────────────────────────────────────────────
// 0a. FALLBACK MINIMI
//     Solo per i dati che possono mancare in ENTRAMBE le fonti
//     (offline e Firebase). La configurazione statica NON va qui.
// ─────────────────────────────────────────────────────────────
window.OVERRIDE_TURNI_DINNER = window.OVERRIDE_TURNI_DINNER || {};

// ─────────────────────────────────────────────────────────────
// 0b. BACKUP dei dati OFF
// ─────────────────────────────────────────────────────────────
const offlineStudenti = Array.isArray(window.tuttiStudenti) ? window.tuttiStudenti.slice() : [];

const offlinePP      = window.ORARI_PP || {};
const offlineAssenti = window.ASSENTI_PERMESSO || {};

console.log(`📦 Backup OFFLINE: ${offlineStudenti.length} studenti, ${Object.keys(offlinePP).length} PP`);


// ─────────────────────────────────────────────────────────────
// 1. INIZIALIZZAZIONE con OFF (se presente)
// ─────────────────────────────────────────────────────────────
window.tuttiStudenti      = offlineStudenti;
window.studenticonvittori = window.filtraConvittori(offlineStudenti);
// ORARI_PP e ASSENTI_PERMESSO: già su window dall'offline file.
// NON riassegnare: window.ORARI_PP === ORARI_PP bare (stessa reference).

// ─────────────────────────────────────────────────────────────
// 2. UTILITY
// ─────────────────────────────────────────────────────────────
function dataKeyFirebase(data) {
    const d = data || new Date();
    const g = String(d.getDate()).padStart(2, '0');
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const a = d.getFullYear();
    return `${g}-${m}-${a}`;
}

/**
 * Normalizza i permessi PP da Firebase.
 * Firebase trasforma {"1":{...},"2":{...}} in [null,{...},{...}].
 * Questo li riconverte in oggetto.
 */
function normalizzaPP(ppData) {
    const risultato = {};
    for (const [cognome, orari] of Object.entries(ppData || {})) {
        if (Array.isArray(orari)) {
            const obj = {};
            orari.forEach((v, i) => {
                if (i > 0 && v && typeof v === 'object') {
                    obj[String(i)] = v;
                }
            });
            risultato[cognome] = obj;
        } else if (orari && typeof orari === 'object') {
            risultato[cognome] = orari;
        }
    }
    return risultato;
}

/**
 * Normalizza gli assenti con permesso da Firebase.
 * Firebase trasforma {"1":[...],"2":[...]} in [null,[...],[...]].
 * Questo li riconverte in oggetto con chiavi stringa.
 */
function normalizzaAssenti(assData) {
    const risultato = {};
    for (const [giorno, lista] of Object.entries(assData || {})) {
        if (Array.isArray(lista)) {
            // lista già array di cognomi → ok, ma la chiave è il giorno
            risultato[giorno] = lista.filter(Boolean);
        } else if (typeof lista === 'string') {
            risultato[giorno] = [lista];
        } else if (lista && typeof lista === 'object') {
            // oggetto {0:"ROSSI",1:"BIANCHI"} → array
            risultato[giorno] = Object.values(lista).filter(Boolean);
        }
    }
    return risultato;
}

/**
 * Normalizza gli override turni dinner da Firebase.
 * Firebase trasforma {"1":1,"2":2,"3":2} in [null,1,2,2].
 * Questo li riconverte in oggetto con chiavi numeriche.
 */
function normalizzaOverride(ovData) {
    const risultato = {};
    for (const [cognome, giorni] of Object.entries(ovData || {})) {
        if (Array.isArray(giorni)) {
            const obj = {};
            giorni.forEach((v, i) => {
                if (i > 0 && v !== null && v !== undefined && v !== '') {
                    obj[String(i)] = Number(v);
                }
            });
            if (Object.keys(obj).length) risultato[cognome] = obj;
        } else if (giorni && typeof giorni === 'object') {
            // già oggetto → normalizza solo i valori a numero
            const obj = {};
            for (const [g, v] of Object.entries(giorni)) {
                if (v !== null && v !== undefined && v !== '') {
                    obj[String(g)] = Number(v);
                }
            }
            if (Object.keys(obj).length) risultato[cognome] = obj;
        }
    }
    return risultato;
}

// ─────────────────────────────────────────────────────────────
// 3. CARICAMENTO DA FIREBASE
// ─────────────────────────────────────────────────────────────
    async function caricaDatiFirebase() {
        try {
            console.log('🔥 Connessione a Firebase...');

            const chiaveOggi = dataKeyFirebase(new Date());

            // ── FETCH PARALLELO: 5 richieste in una volta ──
            const [studentiSnap, ppSnap, ovSnap, assSnap, giornoSnap] = await Promise.all([
                get(ref(db, 'studenti')),
                get(ref(db, 'permessi_pp')),
                get(ref(db, 'overrides_turni_dinner')),
                get(ref(db, 'assenti_permesso')),
                get(ref(db, `convitto/${chiaveOggi}`))
            ]);

            // ── 3a. Studenti ──
            if (studentiSnap.exists()) {
                const data = studentiSnap.val();
                const studentiArray = Object.values(data).map(s => ({
                    id:       s.id,
                    cognome:  (s.cognome  || "").trim(),
                    nome:     (s.nome     || "").trim(),
                    classe:   (s.classe   || "").trim(),
                    room:     (s.room     || "-").toString().trim(),
                    gruppo:   (s.gruppo   || "").trim(),
                    percorso: (s.percorso || "").trim()
                }));
                if (studentiArray.length > 0) {
                    window.tuttiStudenti = studentiArray;
                    console.log(`   📚 Studenti: ${studentiArray.length}`);
                }
            } else {
                console.warn('   ⚠️ Nodo "studenti" assente → uso OFF');
            }

            // ── 3b. Filtro convittori ──
            window.studenticonvittori = window.filtraConvittori(window.tuttiStudenti);
            console.log(`   🏠 Convittori: ${window.studenticonvittori.length}`);

            // ── 3c. Permessi PP ──
            if (ppSnap.exists()) {
                const ppData = ppSnap.val();
                if (ppData && Object.keys(ppData).length > 0) {
                    const normalizzati = normalizzaPP(ppData);
                    if (window.ORARI_PP && typeof window.ORARI_PP === 'object') {
                        Object.keys(window.ORARI_PP).forEach(k => delete window.ORARI_PP[k]);
                        Object.assign(window.ORARI_PP, normalizzati);
                    } else {
                        window.ORARI_PP = normalizzati;
                    }
                    console.log(`   🔑 Permessi PP: ${Object.keys(window.ORARI_PP).length} (normalizzati)`);
                }
            }

            // ── 3c-bis. Override turni dinner ──
            if (ovSnap.exists()) {
                const ovData = ovSnap.val();
                if (ovData && Object.keys(ovData).length > 0) {
                    const normalizzati = normalizzaOverride(ovData);
                    if (window.OVERRIDE_TURNI_DINNER && typeof window.OVERRIDE_TURNI_DINNER === 'object') {
                        Object.keys(window.OVERRIDE_TURNI_DINNER).forEach(k => delete window.OVERRIDE_TURNI_DINNER[k]);
                        Object.assign(window.OVERRIDE_TURNI_DINNER, normalizzati);
                    } else {
                        window.OVERRIDE_TURNI_DINNER = normalizzati;
                    }
                    console.log(`   🍽 Override turni: ${Object.keys(window.OVERRIDE_TURNI_DINNER).length} studenti (normalizzati)`);
                }
            } else {
                console.warn('   ⚠️ Nodo "overrides_turni_dinner" assente → override individuali disattivati');
            }

            // ── 3d. Assenti permesso ──
            if (assSnap.exists()) {
                const assData = assSnap.val();
                if (assData && Object.keys(assData).length > 0) {
                    const normalizzati = normalizzaAssenti(assData);
                    if (window.ASSENTI_PERMESSO && typeof window.ASSENTI_PERMESSO === 'object' && !Array.isArray(window.ASSENTI_PERMESSO)) {
                        Object.keys(window.ASSENTI_PERMESSO).forEach(k => delete window.ASSENTI_PERMESSO[k]);
                        Object.assign(window.ASSENTI_PERMESSO, normalizzati);
                    } else {
                        window.ASSENTI_PERMESSO = normalizzati;
                    }
                    console.log(`   🚫 Assenti permesso: ${Object.keys(window.ASSENTI_PERMESSO).length} giorni (normalizzati)`);
                }
            }

            // ── 3e. Dati giornalieri ──
            let datiLS = {};
            if (giornoSnap.exists()) {
                const nodo = giornoSnap.val();
                const datiGiorno = nodo.dati || {};
                console.log(`   💾 Dati giornalieri (${chiaveOggi}): ${Object.keys(datiGiorno).length} studenti`);

                 for (const [cognome, info] of Object.entries(datiGiorno)) {
                datiLS[cognome] = {
                    esce:     info.esce     ?? "",
                    entra:    info.entra    ?? "",
                    assente:  info.assente  ?? false,
                    dinnerno: String(info.dinnerno ?? "0"),
                    switch:   info.switch   ?? false,
                    late:     info.late     ?? false    // ← preserva late
                };
            }
                localStorage.setItem('datiConvitto', JSON.stringify(datiLS));
            }

            // ── 3e-bis. Snapshot giornaliero ──
            try {
                const snapshot = {
                    data:            chiaveOggi,
                    orariPP:         window.ORARI_PP || {},
                    assentiPermesso: window.ASSENTI_PERMESSO || {},
                    overrideTurni:   window.OVERRIDE_TURNI_DINNER || {},
                    studenti:        window.tuttiStudenti || [],
                    datiGiorno:      datiLS
                };
                localStorage.setItem('snapshotGiorno', JSON.stringify(snapshot));
                console.log(`💾 Snapshot salvato per ${chiaveOggi}`);
            } catch (e) {
                console.warn('⚠️ Impossibile salvare snapshot:', e);
            }

            // ── 3f. Ultimo reset ──
            const resetSnap = await get(ref(db, 'convitto/ultimoReset'));
            if (resetSnap.exists()) {
                localStorage.setItem('dataUltimoReset', resetSnap.val());
            }

            // ── Forza ridisegno ──
            if (typeof window.popolaListaPermessi === 'function') {
                window.popolaListaPermessi();
                console.log("🔄 Side Panel aggiornata con i permessi da Firebase");
            }

            setTimeout(() => {
                if (typeof window.ricaricaListaStudenti === 'function') {
                    window.ricaricaListaStudenti();
                    console.log("🔄 Lista studenti forzata al ridisegno con successo!");
                }
            }, 500);

            console.log('✅ Firebase: caricamento completato');
            return true;

        } catch (error) {
            console.error('❌ Errore caricamento Firebase:', error);
            return false;
        }
    }


// ─────────────────────────────────────────────────────────────
// 4. SALVATAGGIO SU FIREBASE
// ─────────────────────────────────────────────────────────────
async function salvaDatiFirebase(datiPrecalcolati) {
    try {
        const chiave = dataKeyFirebase(new Date());

        let dati = datiPrecalcolati;

        // Fallback: se nessuno passa i dati, leggo dal DOM (compatibilità)
        if (!dati) {
            dati = {};
            document.querySelectorAll('.student-row').forEach(r => {
                dati[r.dataset.cognome] = {
                    esce:     r.querySelector('.in-u')?.value ?? "",
                    entra:    r.querySelector('.in-i')?.value ?? "",
                    assente:  r.classList.contains('assente'),
                    dinnerno: r.dataset.dinnerno ?? "0",
                    switch:   window.cambiTurnoManuali?.[r.dataset.cognome] ?? false
                };
            });
        }

        // ── COMPATTAZIONE: salva solo le eccezioni rispetto al default ──
        // Default implicito: presente, cena, nessun orario, nessuno switch, nessun late.
        // Se lo studente è "default", NON compare nel nodo → risparmio ~90%.
        const datiCompatti = {};
        Object.entries(dati || {}).forEach(([cognome, info]) => {
            if (!info || typeof info !== 'object') return;
            const eccezione = {};
            const dn = String(info.dinnerno ?? "0");
            if (info.assente === true) eccezione.assente = true;
            if (dn === "1")            eccezione.dinnerno = "1";
            if (info.esce && String(info.esce).trim())   eccezione.esce = String(info.esce).trim();
            if (info.entra && String(info.entra).trim()) eccezione.entra = String(info.entra).trim();
            if (info.switch === true)  eccezione.switch = true;
            if (info.late === true)    eccezione.late = true;
            if (Object.keys(eccezione).length > 0) {
                datiCompatti[cognome] = eccezione;
            }
        });

        await set(ref(db, `convitto/${chiave}/dati`), datiCompatti);
        await set(ref(db, `convitto/${chiave}/lastUpdate`), Date.now());
        console.log(`☁️ Salvato: ${Object.keys(datiCompatti).length} eccezioni su ${Object.keys(dati).length} studenti (${chiave})`);
        return true;
    } catch (error) {
        console.error('❌ Errore salvataggio:', error);
        return false;
    }
}

// ─────────────────────────────────────────────────────────────
// 4b. SALVATAGGIO NOTE (realtime)
// ─────────────────────────────────────────────────────────────
async function salvaNoteFirebase(testo) {
    try {
        await set(ref(db, 'convitto/note'), testo ?? "");
    } catch (e) {
        console.error('❌ Errore salvataggio note:', e);
    }
}
window.salvaNoteFirebase = salvaNoteFirebase;

// ─────────────────────────────────────────────────────────────
// 5. WRAPPER salvataggio locale esiste in js/core/persistenza.js
// ─────────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────
// 6. ESPOSIZIONE GLOBALE
// ─────────────────────────────────────────────────────────────
window.caricaDatiFirebase = caricaDatiFirebase;
window.salvaDatiFirebase  = salvaDatiFirebase;
window.dataKeyFirebase    = dataKeyFirebase;
window.normalizzaPP       = normalizzaPP;
window.normalizzaAssenti  = normalizzaAssenti;
window.normalizzaOverride = normalizzaOverride;

console.log('🔧 data-loader.js pronto');

// ─────────────────────────────────────────────────────────────
// 7. NOTE CONDIVISE (realtime)
// ─────────────────────────────────────────────────────────────

let noteListenerAttivo = false;

/**
 * Attiva il listener realtime sulle note.
 * Va chiamata DOPO che l'utente è autorizzato e l'app è visibile.
 */
function attivaNoteCondivise() {
    if (noteListenerAttivo) return;
    noteListenerAttivo = true;

    const noteRef = ref(db, 'convitto/note');
    const ta = document.getElementById('dailyNotes');

    // 1) Ascolta i cambiamenti remoti
    onValue(noteRef, (snap) => {
        const testo = snap.exists() ? (snap.val() || "") : "";
        if (!ta) return;
        // Non sovrascrivere mentre l'utente sta digitando
        if (document.activeElement === ta) return;
        ta.value = testo;
    });

    // 2) Salva su Firebase con debounce
    if (ta) {
        let debounceTimer = null;

        ta.addEventListener('input', () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(async () => {
                try {
                    await set(noteRef, ta.value);
                    console.log('☁️ Note salvate su Firebase');
                } catch (e) {
                    console.error('❌ Errore salvataggio note:', e);
                }
            }, 600);
        });

        ta.addEventListener('blur', async () => {
            try { await set(noteRef, ta.value); } catch (e) {}
        });
    }

    console.log('📝 Note condivise attive (realtime)');
}

window.attivaNoteCondivise = attivaNoteCondivise;

// ─────────────────────────────────────────────────────────────
// 8.  ULTIMO RESET / ULTIMA MODIFICA — realtime condiviso
// ─────────────────────────────────────────────────────────────

let unsubUltimoReset = null;
let unsubUltimaMod  = null;

async function pubblicaUltimoReset(timestampStringa) {
    try {
        await set(ref(db, 'convitto/ultimoReset'), timestampStringa);
        localStorage.setItem('dataUltimoReset', timestampStringa);
        if (typeof window.aggiornaInfoReset === 'function') window.aggiornaInfoReset();
    } catch (e) {
        console.error('❌ Errore pubblicazione ultimo reset:', e);
    }
}
window.pubblicaUltimoReset = pubblicaUltimoReset;

function attivaUltimoAggiornamento() {
    if (unsubUltimoReset) { unsubUltimoReset(); unsubUltimoReset = null; }
    if (unsubUltimaMod)  { unsubUltimaMod();  unsubUltimaMod  = null; }

    unsubUltimoReset = onValue(ref(db, 'convitto/ultimoReset'), (snap) => {
        const val = snap.exists() ? snap.val() : 'MAI';
        localStorage.setItem('dataUltimoReset', val);
        if (typeof window.aggiornaInfoReset === 'function') window.aggiornaInfoReset();
    });

    const chiave = dataKeyFirebase(new Date());
    unsubUltimaMod = onValue(ref(db, `convitto/${chiave}/lastUpdate`), (snap) => {
        if (!snap.exists()) {
            localStorage.setItem('dataUltimaModifica', 'MAI');
        } else {
            const d = new Date(snap.val());
            localStorage.setItem('dataUltimaModifica',
                d.toLocaleString('it-IT', {
                    day: '2-digit', month: '2-digit', year: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                }));
        }
        if (typeof window.aggiornaInfoReset === 'function') window.aggiornaInfoReset();
    });

    console.log('🔔 Listener ultimo reset / ultima modifica attivi');
}
window.attivaUltimoAggiornamento = attivaUltimoAggiornamento;

// ─────────────────────────────────────────────────────────────
// 9. EXPORT (sempre per ultimo!)
// ─────────────────────────────────────────────────────────────
export {
    caricaDatiFirebase,
    salvaDatiFirebase,
    salvaNoteFirebase,
    dataKeyFirebase,
    normalizzaPP,
    normalizzaAssenti,     
    normalizzaOverride,   
    attivaNoteCondivise,
    attivaUltimoAggiornamento,
    pubblicaUltimoReset
};
