// js/core/config-static.js
// Configurazione statica: caricata SEMPRE (online e offline).
// NIENTE dati personali: solo tabelle classe→turno/lab e calendario.
//
// ⚠️ FORMATI DATA NEL PROGETTO:
//   - config-static.js:  "DD/MM/YYYY"  → CALENDARIO_GRUPPI_DINNER["10/09/2026"]
//   - storico.html:      "DD-MM-YYYY"  → dataKeyFirebase()
//   - bus_pom/bus_tran:  "DD-MM-YYYY"  → dataKeyOggi()
//   - campus_hub:        locale IT      → toLocaleDateString("it-IT")
//   - Firebase:          "DD-MM-YYYY"   → nodo convitto/{data}
//   - HTML input date:   "YYYY-MM-DD"   → value di <input type="date">
// NON mischiare i formati! Se aggiungi una data, scegli quello giusto.

window.PAROLE_ASSENZA = ["ass","assente","sosp","sospeso","sospesa","gita","trasferta","malattia"];
window.PAROLE_NO_RIENTRO = ["n","no","non","nor","no r","no rientro","x"];

window.LAB_PRANZO = {
    "1": ["3A", "5A", "5B"],
    "2": ["3B", "4A"],
    "3": ["1A", "4B"],
    "4": ["1B", "4C"]
};

window.TURNI_DINNER = {
    "1": ["1A", "1B", "1P", "2A", "2B", "2P", "3P"],
    "2": ["3A", "3B", "4A", "4B", "4C", "5A", "5B"]
};

window.LAB_DINNER = {
    "1": ["2P"],
    "2": ["2A"],
    "3": ["2B"],
    "4": ["5A", "5B"]
};

window.OVERRIDE_TURNI_DINNER_CLASSI = {
    
    "1B": { 3: 2 }
};

window.CALENDARIO_GRUPPI_DINNER = {
    "10/09/2026": "gr1", "17/09/2026": "gr2", "24/09/2026": "gr1", "01/10/2026": "gr2",
    "08/10/2026": "gr1", "15/10/2026": "gr2", "22/10/2026": "gr1", "29/10/2026": "gr2",
    "05/11/2026": "gr1", "12/11/2026": "gr2", "19/11/2026": "gr1", "26/11/2026": "gr2",
    "03/12/2026": "gr1", "10/12/2026": "gr2", "17/12/2026": "gr1", "07/01/2027": "gr2",
    "14/01/2027": "gr1", "21/01/2027": "gr2", "28/01/2027": "gr1", "04/02/2027": "gr2",
    "18/02/2027": "gr2", "25/02/2027": "gr1", "04/03/2027": "gr2", "11/03/2027": "gr1",
    "18/03/2027": "gr2", "01/04/2027": "gr2", "08/04/2027": "gr1", "15/04/2027": "gr2",
    "22/04/2027": "gr1", "29/04/2027": "gr2", "06/05/2027": "gr1", "13/05/2027": "gr2",
    "20/05/2027": "gr1", "27/05/2027": "gr2", "03/06/2027": "gr1"
};

// OVERRIDE_TURNI_DINNER: vuoto qui — arriva da Firebase
window.OVERRIDE_TURNI_DINNER = window.OVERRIDE_TURNI_DINNER || {};

// ─────────────────────────────────────────────────────────────
// Garanzia che le variabili esistano anche in ONLINE
// (in OFFLINE vengono popolate da offline/permessi_26_offline.js)
// Se Firebase non ha i nodi `assenti_permesso` / `permessi_pp`,
// restano {} invece di `undefined` → i consumer non crashano.
// ─────────────────────────────────────────────────────────────
window.ORARI_PP         = window.ORARI_PP         || {};
window.ASSENTI_PERMESSO = window.ASSENTI_PERMESSO || {};
// ─────────────────────────────────────────────────────────────
// Helper condivisi (disponibili in entrambe le modalità)
// ─────────────────────────────────────────────────────────────

/**
 * Filtra un array di studenti restituendo solo i convittori (room 101–221).
 * Usato da: data-loader.js (§1, §3b), avviaOffline() in campus_hub.html.
 */
window.filtraConvittori = function(studenti) {
    return (studenti || [])
        .filter(s => {
            if (!s || typeof s !== 'object') return false;
            const n = parseInt(s.room, 10);
            return !isNaN(n) && n >= 101 && n <= 221;
        })
        .map(s => {
            // Normalizza room a stringa (per .localeCompare e altri usi)
            if (typeof s.room !== 'string') s.room = String(s.room ?? '');
            return s;
        });
};

// ─────────────────────────────────────────────────────────────
// UTILITY CONDIVISE (aggiunte Fase 3)
// ─────────────────────────────────────────────────────────────

/**
 * Verifica se una room è "convittore" (101-221).
 * Sostituisce la logica duplicata in: data-loader, bus_pom, bus_tran,
 * bus.js, transfer.js, campus_hub.html.
 */
window.isConvittoreRoom = function(room) {
    var n = parseInt(room, 10);
    return !isNaN(n) && n >= 101 && n <= 221;
};

/**
 * Camere speciali (educatori, foresteria M/F).
 * Sostituisce i valori hardcoded in: convitto.js, uscite-rooming.js.
 */
window.CAMERE_SPECIALI = {
    educatori:   "112",
    foresteriaM: "124",
    foresteriaF: "212"
};

/**
 * Classi con evidenziazione speciale nelle stampe.
 */
window.CLASSI_EVIDENZIATE = {
    "bus_quinte": ["5A", "5B"],  // bordo grigio per gruppi G1/G2
    "bus_4c":     ["4C"],         // bordo tratteggiato
    "ritardi_4c": ["4C"]          // bold in ritardi
};

/**
 * Escape HTML per evitare XSS in innerHTML.
 * Uso: element.innerHTML = `<b>${escapeHtml(s.cognome)}</b>`
 */
window.escapeHtml = function(s) {
    if (s === null || s === undefined) return '';
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};
