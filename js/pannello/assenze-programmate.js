/**
 * js/pannello/assenze-programmate.js
 * ─────────────────────────────────────────────────────────────
 * Gestione assenze programmate (side panel) con CASCATA
 * classe → studente:
 *   • popolaSelectClassi()                    → <select> classi (univoche)
 *   • popolaSelectStudenti()                  → cache filtrata per classe
 *   • suggerisciStudenti() / selezionaStudente() → autocomplete
 *   • aggiungiAssenza()                       → singolo o intera classe
 *   • renderListaAssenze() / rimuoviAssenza()
 *   • pulisciAssenzeScadute()
 *   • salvaAssenzeProgrammate() / caricaAssenzeProgrammate()
 *   • window.setAssenzeProgrammateFromRemote()
 *
 * Dipendenze runtime:
 *   - studenticonvittori                 → data-loader.js
 *   - ricaricaListaStudenti()            → campus_hub-script.js
 *   - window.APP_MODE,
 *     window.salvaAssenzeProgrammateFirebase
 *
 * ⚠️ Caricare DOPO core/persistenza.js e PRIMA di campus_hub-script.js.
 * ─────────────────────────────────────────────────────────────
 */

// ─────────────────────────────────────────────────────────────
// STATO GLOBALE
// ─────────────────────────────────────────────────────────────
let assenzeProgrammate = {};

// Cache interna per l'autocomplete (già filtrata per classe)
let _studentiOrdinati = [];

// Helper di normalizzazione: trim + upper + collapse spazi
function _normClasse(v) {
    return (v || "").toString().trim().toUpperCase().replace(/\s+/g, "");
}

// ─────────────────────────────────────────────────────────────
// SALVA / CARICA
// ─────────────────────────────────────────────────────────────
function salvaAssenzeProgrammate() {
    localStorage.setItem("assenzeProgrammate", JSON.stringify(assenzeProgrammate));

    if (window.APP_MODE === 'online' &&
        typeof window.salvaAssenzeProgrammateFirebase === 'function') {
        window.salvaAssenzeProgrammateFirebase(assenzeProgrammate)
            .catch((err) => console.error('❌ Sync assenze programmate fallita:', err));
    }
}

function caricaAssenzeProgrammate() {
    const saved = localStorage.getItem("assenzeProgrammate");
    assenzeProgrammate = saved ? JSON.parse(saved) : {};
}

window.setAssenzeProgrammateFromRemote = function (val) {
    assenzeProgrammate = val || {};
    localStorage.setItem("assenzeProgrammate", JSON.stringify(assenzeProgrammate));

    if (typeof renderListaAssenze === "function") renderListaAssenze();
    if (typeof ricaricaListaStudenti === "function") ricaricaListaStudenti();

    console.log(`☁️ Assenze programmate sincronizzate (${Object.keys(assenzeProgrammate).length} studenti)`);
};

// ─────────────────────────────────────────────────────────────
// HELPER DATA (immune ai fusi orari)
// ─────────────────────────────────────────────────────────────
function ymdLocale(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const g = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${g}`;
}

function isAssenteProgrammato(cognome, data) {
    const lista = assenzeProgrammate[cognome.toUpperCase()];
    if (!lista) return false;

    const oggiYmd = ymdLocale(data);
    return lista.some((periodo) => oggiYmd >= periodo.dal && oggiYmd <= periodo.al);
}

// ─────────────────────────────────────────────────────────────
// UI: TOGGLE SOTTO-SCHEDA "AGGIUNGI"
// ─────────────────────────────────────────────────────────────
function toggleBoxAggiungi() {
    const box = document.getElementById("boxAggiungiAssenza");
    const btn = document.getElementById("btnApriAggiungi");
    if (!box || !btn) return;

    const isOpen = box.style.display !== "none";
    box.style.display = isOpen ? "none" : "block";
    btn.classList.toggle("aperto", !isOpen);
    btn.textContent = isOpen ? "Aggiungi" : "✖ Chiudi";

    if (!isOpen) {
        const input = document.getElementById("cercaStudente");
        if (input) setTimeout(() => input.focus(), 50);
    }
}

// ─────────────────────────────────────────────────────────────
// SELECT CLASSI
// ─────────────────────────────────────────────────────────────
function popolaSelectClassi() {
    const sel = document.getElementById("selectClasse");
    if (!sel || typeof studenticonvittori === "undefined") return;

    // Classi univoche, ordinate in modo naturale (2A < 10A)
    const classi = [...new Set(
        studenticonvittori
            .map(s => (s.classe || "").toString().trim())
            .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, "it", { numeric: true }));

    const precedente = sel.value;

    sel.innerHTML =
        '<option value="">— Tutte / nessuna —</option>' +
        classi.map(c => `<option value="${c}">${c}</option>`).join("");

    // Ripristina la selezione se ancora valida
    if (classi.includes(precedente)) sel.value = precedente;
}

// ─────────────────────────────────────────────────────────────
// AUTOCOMPLETAMENTO STUDENTI (filtrato per classe)
// ─────────────────────────────────────────────────────────────
function popolaSelectStudenti() {
    if (typeof studenticonvittori === "undefined") return;

    const selClasse  = document.getElementById("selectClasse");
    const classeNorm = _normClasse(selClasse ? selClasse.value : "");

    _studentiOrdinati = studenticonvittori
        .filter(s => !classeNorm || _normClasse(s.classe) === classeNorm)
        .sort((a, b) => {
            const ca = (a.cognome || "").localeCompare(b.cognome || "", "it");
            if (ca !== 0) return ca;
            return (a.nome || "").localeCompare(b.nome || "", "it");
        });
}

function suggerisciStudenti(query) {
    const listDiv     = document.getElementById("listaSuggerimentiStudenti");
    const hiddenInput = document.getElementById("selectStudente");
    if (!listDiv) return;

    // Se l'utente scrive, invalida la selezione precedente
    if (hiddenInput) hiddenInput.value = "";

    const q = (query || "").trim().toLowerCase();
    if (!q) {
        listDiv.style.display = "none";
        return;
    }

    const match = _studentiOrdinati.filter(s => {
        const cognome = (s.cognome || "").toLowerCase();
        const nome    = (s.nome    || "").toLowerCase();
        const classe  = (s.classe  || "").toLowerCase();
        return cognome.includes(q) || nome.includes(q) || classe.includes(q);
    });

    if (match.length === 0) {
        listDiv.innerHTML = `<div style="padding:8px; font-size:0.8rem; color:var(--text-muted);">Nessun risultato</div>`;
        listDiv.style.display = "block";
        return;
    }

    listDiv.innerHTML = match.slice(0, 50).map(s => {
        const cgn = s.cognome || '';
        const cgnJs = cgn.replace(/'/g, "\\'").replace(/"/g, '&quot;');
        return `
        <div onclick="selezionaStudente('${cgnJs}')"
             style="padding:8px 12px; cursor:pointer; font-size:0.82rem; border-bottom:1px solid var(--border);"
             onmouseover="this.style.background='var(--bg-3)'"
             onmouseout="this.style.background='transparent'">
            <b>${window.escapeHtml(cgn)}</b> ${window.escapeHtml(s.nome || '')}
            <span style="color:var(--text-muted); font-size:0.75rem;">(${window.escapeHtml(s.classe || '')})</span>
        </div>`;
    }).join("");

    listDiv.style.display = "block";
}

function selezionaStudente(cognome) {
    const input       = document.getElementById("cercaStudente");
    const hiddenInput = document.getElementById("selectStudente");
    const listDiv     = document.getElementById("listaSuggerimentiStudenti");

    const studente = studenticonvittori.find(
        s => (s.cognome || "").toUpperCase() === (cognome || "").toUpperCase()
    );
    if (!studente) return;

    if (input)       input.value = `${studente.cognome} ${studente.nome || ''}`.trim();
    if (hiddenInput) hiddenInput.value = (studente.cognome || "").toUpperCase();

    // Cascata bidirezionale: allinea la classe alla classe dello studente
    const selClasse = document.getElementById("selectClasse");
    if (selClasse && studente.classe) {
        if (_normClasse(selClasse.value) !== _normClasse(studente.classe)) {
            selClasse.value = studente.classe;
            popolaSelectStudenti(); // riallinea la cache
        }
    }

    if (listDiv) listDiv.style.display = "none";
}

// Chiude la lista suggerimenti al click esterno
document.addEventListener('click', function (e) {
    const listDiv = document.getElementById("listaSuggerimentiStudenti");
    const input   = document.getElementById("cercaStudente");
    if (listDiv && input && !input.contains(e.target) && !listDiv.contains(e.target)) {
        listDiv.style.display = "none";
    }
});

// ─────────────────────────────────────────────────────────────
// CASCATA: cambio classe → reset studente + ripopola cache
// ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    const selClasse = document.getElementById('selectClasse');
    if (!selClasse) return;

    selClasse.addEventListener('change', () => {
        const input  = document.getElementById('cercaStudente');
        const hidden = document.getElementById('selectStudente');
        const lista  = document.getElementById('listaSuggerimentiStudenti');

        if (input)  input.value = '';
        if (hidden) hidden.value = '';
        if (lista)  lista.style.display = 'none';

        popolaSelectStudenti();
    });
});

// ─────────────────────────────────────────────────────────────
// AGGIUNGI / RIMUOVI
// ─────────────────────────────────────────────────────────────
function aggiungiAssenza() {
    const cognomeSel = (document.getElementById("selectStudente").value || "").trim();
    const classeSel  = (document.getElementById("selectClasse").value  || "").trim();
    const dal        = document.getElementById("dataDal").value;
    const al         = document.getElementById("dataAl").value;

    if (!dal || !al) return alert("Seleziona entrambe le date");
    if (dal > al)    return alert("La data 'dal' non può essere successiva alla data 'al'");

    const classeNorm = _normClasse(classeSel);
    let studentiDaAggiornare = [];

    if (classeNorm) {
        // Classe selezionata → applica a TUTTA la classe.
        // (eventuale studente selezionato viene ignorato: la classe è più ampia e prevedibile)
        studentiDaAggiornare = studenticonvittori
            .filter(s => _normClasse(s.classe) === classeNorm)
            .map(s => (s.cognome || "").toUpperCase())
            .filter(Boolean);

        if (studentiDaAggiornare.length === 0) {
            console.warn("Classi disponibili:",
                [...new Set(studenticonvittori.map(s => s.classe))]);
            return alert(`Nessuno studente trovato per la classe "${classeSel}".`);
        }
    } else if (cognomeSel) {
        studentiDaAggiornare = [cognomeSel.toUpperCase()];
    } else {
        return alert("Seleziona una classe o uno studente");
    }

    // ── Evita duplicati esatti (stesso cognome + stesso periodo) ──
    let aggiunti = 0;
    let duplicati = 0;

    studentiDaAggiornare.forEach((cognome) => {
        if (!assenzeProgrammate[cognome]) {
            assenzeProgrammate[cognome] = [];
        }

        const esisteGia = assenzeProgrammate[cognome].some(
            (p) => p.dal === dal && p.al === al
        );

        if (esisteGia) {
            duplicati++;
            return;
        }

        assenzeProgrammate[cognome].push({ dal, al });
        aggiunti++;
    });

    if (aggiunti === 0) {
        return alert(
            `Nessuna nuova assenza aggiunta: ${duplicati} period${duplicati === 1 ? 'o' : 'i'} ` +
            `già present${duplicati === 1 ? 'e' : 'i'}.`
        );
    }

    salvaAssenzeProgrammate();
    renderListaAssenze();
    if (typeof ricaricaListaStudenti === "function") ricaricaListaStudenti();

    // ── CHIUSURA SOTTO-SCHEDA + RESET ──
    const box        = document.getElementById("boxAggiungiAssenza");
    const btn        = document.getElementById("btnApriAggiungi");
    const inputCerca = document.getElementById("cercaStudente");
    const selStud    = document.getElementById("selectStudente");
    const selClasse  = document.getElementById("selectClasse");

    if (inputCerca) inputCerca.value = "";
    if (selStud)    selStud.value = "";
    if (selClasse)  selClasse.value = "";

    if (box) box.style.display = "none";
    if (btn) {
        btn.textContent = "Aggiungi";
        btn.classList.remove("aperto");
    }

    // Ricarica la cache studente (ora "tutti", classe resettata)
    popolaSelectStudenti();

    console.log(
        `✅ Assenze aggiunte: ${aggiunti} student${aggiunti === 1 ? 'o' : 'i'}` +
        (duplicati
            ? ` (${duplicati} duplicat${duplicati === 1 ? 'o' : 'i'} ignorat${duplicati === 1 ? 'o' : 'i'})`
            : "")
    );
}

function renderListaAssenze() {
    const container = document.getElementById("listaAssenze");
    if (!container) return;

    const oggiYmd = ymdLocale(new Date());

    // Mostra solo periodi ancora attivi o futuri (al >= oggi),
    // conservando l'indice originale per rimuoviAssenza()
    const entries = Object.entries(assenzeProgrammate)
        .map(([cognome, periodi]) => {
            const validi = (periodi || [])
                .map((p, idx) => ({ dal: p.dal, al: p.al, __idx: idx }))
                .filter((p) => p.al >= oggiYmd);
            return [cognome, validi];
        })
        .filter(([, validi]) => validi.length > 0);

    if (entries.length === 0) {
        container.innerHTML = `
            <p style="font-size:0.82em;color:#666;font-style:italic;
                      text-align:center;padding:8px 0;">
                Nessuna assenza programmata attiva.
            </p>`;
        return;
    }

    container.innerHTML = entries.map(([cognome, validi]) => {
        const cognomeJs = cognome.replace(/'/g, "\\'");
        return `
            <div style="margin-bottom:10px;">
                <b>${cognome}</b>
                ${validi.map((p) => `
                    <div style="font-size:0.8em;">
                        ${p.dal} → ${p.al}
                        <button onclick="rimuoviAssenza('${cognomeJs}', ${p.__idx})">❌</button>
                    </div>`).join("")}
            </div>`;
    }).join("");
}

function pulisciAssenzeScadute() {
    const oggiYmd = ymdLocale(new Date());

    let periodiRimossi = 0;
    Object.values(assenzeProgrammate).forEach((periodi) => {
        (periodi || []).forEach((p) => {
            if (p.al < oggiYmd) periodiRimossi++;
        });
    });

    if (periodiRimossi === 0) {
        alert("✅ Nessun periodo scaduto da rimuovere.");
        return;
    }

    const ok = confirm(
        `Cancellazione definitiva di ${periodiRimossi} assenz${periodiRimossi === 1 ? 'a' : 'e'} ` +
        `archiviat${periodiRimossi === 1 ? 'a' : 'e'}.\n\n` +
        `L'operazione è sincronizzata su Firebase e non è reversibile.\n\n` +
        `Procedere?`
    );
    if (!ok) return;

    let cognomiSvuotati = 0;
    Object.keys(assenzeProgrammate).forEach((cognome) => {
        const filtrati = (assenzeProgrammate[cognome] || []).filter((p) => p.al >= oggiYmd);
        if (filtrati.length === 0) {
            delete assenzeProgrammate[cognome];
            cognomiSvuotati++;
        } else {
            assenzeProgrammate[cognome] = filtrati;
        }
    });

    salvaAssenzeProgrammate();
    renderListaAssenze();
    if (typeof ricaricaListaStudenti === "function") ricaricaListaStudenti();

    console.log(
        `🧹 Pulizia assenze: ${periodiRimossi} periodi rimossi, ` +
        `${cognomiSvuotati} cognomi eliminati.`
    );
}

function rimuoviAssenza(cognome, index) {
    if (!assenzeProgrammate[cognome]) return;
    assenzeProgrammate[cognome].splice(index, 1);
    if (assenzeProgrammate[cognome].length === 0) {
        delete assenzeProgrammate[cognome];
    }
    salvaAssenzeProgrammate();
    renderListaAssenze();
    if (typeof ricaricaListaStudenti === "function") ricaricaListaStudenti();
}
