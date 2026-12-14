/**
 * js/dati/cognomi-auto.js
 * ─────────────────────────────────────────────────────────────
 * Lista unica dei cognomi con auto 🚗.
 *
 * Consumata da:
 *   • campus_hub-script.js   (ricaricaListaStudenti, badge 🚗)
 *   • js/stampe/bus.js       (Bus mattina, Bus pomeriggio, Bus generico)
 *   • js/stampe/ritardi.js   (Ritardi mattino)
*   • bus_pom.html           (Bus pomeriggio — appello settimanale)
 *   • bus_tran.html            (Appello Lunch)
 *
 * Aggiungi qui un cognome → appare in tutte le stampe.
 * NON duplicare questa lista altrove.
 * ─────────────────────────────────────────────────────────────
 */
window.COGNOMI_AUTO = [
  // ── CONVITTORI ──
  "CHESSA", "CHIADÒ CAPONET", "COMIOTTO", "CONTA",
  "DANNA", "DI TRIA", "GIOVANNELLI T", "MENALDINO",
  "NICOLASI", "RASO", "TAPPELLA", 
  // ── SEMICONVITTORI ──
  "CHEVRERE C",        // Cloe
  "COSTABLOZ G",     // Giulia
  "FORESTIERO",
  "FREGNANI",
  "GEMELLO",
  "LODATO",
  "NIZELLI",
  "ANGIARI",
  "BADERY"
];
// ─────────────────────────────────────────────────────────────
// LOOKUP O(1) — Set per "ha l'auto"
// ─────────────────────────────────────────────────────────────
window._COGNOMI_AUTO_SET = new Set(
    (window.COGNOMI_AUTO || [])
        .filter(c => c && c.trim())
        .map(c => c.toUpperCase().trim())
);

/**
 * Lookup O(1) per "ha l'auto".
 * Sostituisce indexOf/includes in: bus_pom, bus_tran, bus.js,
 * bus-helpers.js, transfer.js, ritardi.js.
 */
window.haAuto = function(cognome) {
    return window._COGNOMI_AUTO_SET.has(
        String(cognome || "").toUpperCase().trim()
    );
};