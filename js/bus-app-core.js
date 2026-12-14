/**
 * js/bus-app-core.js
 * ─────────────────────────────────────────────────────────────
 * Logica condivisa dalle app bus (bus_pom, bus_tran).
 *
 * Uso:
 *   BusApp.init({
 *       label:       "Bus Pomeriggio",
 *       nodoStato:   "bus_pomeriggio",
 *       nodoReset:   "bus_meta/ultimoReset_pomeriggio",
 *       cicloStati:  ["", "X", "O"],
 *       varianteBus: "pomeriggio",
 *       pageLink:    "trasportini.html",
 *       hasLab:      false,
 *       turniFissi:  null,
 *       renderExtra: null
 *   });
 *
 * Espone: window.BusApp.{ init, render, salvaStato, ... }
 * ─────────────────────────────────────────────────────────────
 */
(function() {
    'use strict';

    var CFG = {
        label:       '',
        nodoStato:   '',
        nodoReset:   '',
        cicloStati:  ['', 'X', 'O'],
        varianteBus: 'standard',
        pageLink:    'index.html',
        hasLab:      false,
        turniFissi:  null,
        renderExtra: null,
        stampaLabel: ''
    };

    var stato = {};
    var unsubscribeStato = null;
    var unsubscribeReset = null;
    var _utenteCorrente  = null;
    var _classeAttiva    = null;

    // ─────────────────────────────────────────────────────────
    // UTILITY
    // ─────────────────────────────────────────────────────────
    function codiceGiorno() {
        return ['DO','LU','MA','ME','GI','VE','SA'][new Date().getDay()];
    }
    function giornoCorrente() {
        var d = new Date().getDay();
        return {
            num: d,
            sigla: ['Do','Lu','Ma','Me','Gi','Ve','Sa'][d],
            nome:  ['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'][d]
        };
    }
    function dataKeyOggi() {
        var d = new Date();
        return String(d.getDate()).padStart(2,'0') + '-' +
               String(d.getMonth()+1).padStart(2,'0') + '-' +
               d.getFullYear();
    }
    function chiaveFirebase(cognome) {
        return String(cognome || "").toUpperCase().trim()
            .replace(/[.#$\[\]\/]/g, "_");
    }
    function haAuto(cognome) {
        return window.haAuto ? window.haAuto(cognome) : false;
    }

    // ─────────────────────────────────────────────────────────
    // CACHE LOCALE
    // ─────────────────────────────────────────────────────────
    function cacheKey() {
        return 'bus_' + CFG.varianteBus + '_cache_' + dataKeyOggi();
    }
    function salvaCacheLocale() {
        try { localStorage.setItem(cacheKey(), JSON.stringify(stato)); } catch(e) {}
    }
    function caricaCacheLocale() {
        try {
            var raw = localStorage.getItem(cacheKey());
            if (raw) return JSON.parse(raw) || {};
        } catch(e) {}
        return {};
    }

    // ─────────────────────────────────────────────────────────
    // ESTRAZIONE STUDENTI
    // ─────────────────────────────────────────────────────────
    function getStudenti() {
        var tutti = Array.isArray(window.tuttiStudenti) ? window.tuttiStudenti : [];
        if (tutti.length === 0) return [];

        var filtrati = [];
        tutti.forEach(function(s) {
            if (!s || !s.cognome || String(s.cognome).trim() === "") return;
            if (typeof window.haDirittoAlBusVariante === "function") {
                try {
                    if (!window.haDirittoAlBusVariante(s, CFG.varianteBus)) return;
                } catch(e) {}
            }
            filtrati.push({
                classe:   String(s.classe || "SENZA CLASSE").toUpperCase().trim(),
                cognome:  String(s.cognome).trim(),
                nome:     (s.nome || "").trim(),
                room:     s.room || "-",
                percorso: s.percorso || "",
                gruppo:   s.gruppo || ""
            });
        });

        filtrati.sort(function(a, b) {
            var c = a.classe.localeCompare(b.classe, undefined, { numeric: true });
            if (c !== 0) return c;
            return a.cognome.localeCompare(b.cognome);
        });
        return filtrati;
    }

    // ─────────────────────────────────────────────────────────
    // CLASSI IN LAB (opzionale)
    // ─────────────────────────────────────────────────────────
    function getClassiLabOggi() {
        if (!CFG.hasLab) return [];
        var lab = (typeof window.LAB_PRANZO !== "undefined") ? window.LAB_PRANZO : {};
        var giorno = new Date().getDay();
        return lab[giorno] || lab[String(giorno)] || [];
    }

    // ─────────────────────────────────────────────────────────
    // RENDER
    // ─────────────────────────────────────────────────────────
    function render() {
        var attivaEl = document.querySelector(".class-block.visible");
        if (attivaEl) _classeAttiva = attivaEl.getAttribute("data-classe");

        var studenti  = getStudenti();
        var classiLab = getClassiLabOggi();
        var container = document.getElementById("listContainer");
        var selector  = document.getElementById("classSelector");

        container.innerHTML = "";
        selector.innerHTML = "";

        if (studenti.length === 0) {
            var errMsg = window._busLoadError
                ? '<span class="err">⚠️ Errore:</span> ' + window._busLoadError.message
                : (window.APP_MODE !== 'online'
                    ? '<span class="err">⚠️ Modalità offline:</span> apri la pagina da GitHub Pages o da server locale per caricare i dati da Firebase.'
                    : '<span class="err">⚠️ Nessuno studente con diritto ' + CFG.varianteBus + '.</span>');
            container.innerHTML = '<div class="loading">' + errMsg + '</div>';
            document.getElementById("subtitle").innerHTML = '⚠️ Nessun dato';
            return;
        }

        var classi = {};
        studenti.forEach(function(s) {
            if (!classi[s.classe]) classi[s.classe] = [];
            classi[s.classe].push(s);
        });

        var elencoClassi = Object.keys(classi).sort(function(a, b) {
            return a.localeCompare(b, undefined, { numeric: true });
        });

        var g = giornoCorrente();

        elencoClassi.forEach(function(nomeClasse) {
            var studentiClasse = classi[nomeClasse];
            var isLab = classiLab.indexOf(nomeClasse) !== -1;

            var block = document.createElement("div");
            block.className = "class-block";
            block.setAttribute("data-classe", nomeClasse);

            var titleBar = document.createElement("div");
            titleBar.className = "class-title-bar";
            titleBar.innerHTML =
                "<span>Classe " + nomeClasse + " — " + studentiClasse.length + " studenti • " + g.nome + "</span>" +
                (isLab ? '<span class="lab-tag">In laboratorio oggi</span>' : "");
            block.appendChild(titleBar);

            var table = document.createElement("table");
            table.className = "students-table";

            var thead = document.createElement("thead");
            var headRow = document.createElement("tr");
            ["Room","Cognome e Nome","Note", g.sigla].forEach(function(txt) {
                var th = document.createElement("th");
                th.textContent = txt;
                if (txt === "Room") th.style.width = "42px";
                if (txt === "Note") th.style.width = "90px";
                if (txt === g.sigla) { th.style.width = "56px"; th.title = g.nome; }
                headRow.appendChild(th);
            });
            thead.appendChild(headRow);
            table.appendChild(thead);

            var tbody = document.createElement("tbody");

            studentiClasse.forEach(function(s) {
                var tr = document.createElement("tr");
                if (isLab) tr.className = "lab-row";

                var isConvittore = window.isConvittoreRoom
                    ? window.isConvittoreRoom(s.room)
                    : false;
                var roomInfo = (s.room && s.room !== "-") ? s.room : "-";

                var tdRoom = document.createElement("td");
                tdRoom.className = "td-room";
                tdRoom.textContent = roomInfo;
                if (!isConvittore) tdRoom.style.borderLeft = "2px dashed #7f8c8d";
                tr.appendChild(tdRoom);

                var tdName = document.createElement("td");
                tdName.className = "td-name";
                tdName.innerHTML = "<b>" + window.escapeHtml(s.cognome) + "</b>" +
                    (s.nome ? " " + window.escapeHtml(s.nome) : "");
                tr.appendChild(tdName);

                var tdDetails = document.createElement("td");
                tdDetails.className = "td-details";
                var parts = [];
                if (s.percorso) parts.push(s.percorso);
                if (s.gruppo)   parts.push("• " + s.gruppo);
                var det = parts.join(" ");
                if (haAuto(s.cognome)) det += (det ? " " : "") + '<span class="auto-badge">🚗</span>';
                tdDetails.innerHTML = det || "—";
                tr.appendChild(tdDetails);

                var td = document.createElement("td");
                td.className = "td-day";
                var k = chiaveFirebase(s.cognome);
                var st = stato[k] || "";
                td.setAttribute("data-key", k);
                td.setAttribute("data-state", st);
                td.textContent = st;

                td.setAttribute('tabindex', '0');
                td.setAttribute('role', 'button');
                td.setAttribute('aria-label',
                    'Stato di ' + s.cognome + ': ' + (st || 'vuoto') +
                    '. Premi Spazio o Invio per cambiare.');

                var cambiaStato = function() {
                    var cur = stato[k] || "";
                    var idxStato = CFG.cicloStati.indexOf(cur);
                    if (idxStato === -1) idxStato = 0;
                    var next = CFG.cicloStati[(idxStato + 1) % CFG.cicloStati.length];
                    salvaStato(s.cognome, next);
                };
                td.addEventListener("click", cambiaStato);
                td.addEventListener("keydown", function(e) {
                    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                        e.preventDefault();
                        cambiaStato();
                    }
                });

                tr.appendChild(td);
                tbody.appendChild(tr);
            });

            var totalRow = document.createElement("tr");
            totalRow.className = "total-row";
            totalRow.innerHTML =
                '<td colspan="3" class="total-label">Presenti oggi — ' + nomeClasse + '</td>' +
                '<td class="total-value" data-total-value="' + nomeClasse + '">0</td>';
            tbody.appendChild(totalRow);

            table.appendChild(tbody);
            block.appendChild(table);
            container.appendChild(block);

            var btn = document.createElement("button");
            btn.textContent = nomeClasse;
            btn.setAttribute("data-classe", nomeClasse);
            if (isLab) btn.classList.add("has-lab");
            btn.addEventListener("click", function() {
                container.querySelectorAll(".class-block").forEach(function(b) { b.classList.remove("visible"); });
                selector.querySelectorAll("button").forEach(function(b) { b.classList.remove("active"); });
                var target = container.querySelector('.class-block[data-classe="' + nomeClasse + '"]');
                if (target) target.classList.add("visible");
                btn.classList.add("active");
                _classeAttiva = nomeClasse;
            });
            selector.appendChild(btn);
        });

        aggiornaTuttiTotali();
        aggiornaSottotitolo();

        // Hook per extra (scheda Totali in bus_tran)
        if (typeof CFG.renderExtra === 'function') {
            CFG.renderExtra({ container: container, selector: selector, elencoClassi: elencoClassi, classiLab: classiLab, getStudenti: getStudenti, stato: stato, chiaveFirebase: chiaveFirebase });
        }

        // Ripristina la classe attiva
        container.querySelectorAll(".class-block").forEach(function(b) { b.classList.remove("visible"); });
        selector.querySelectorAll("button").forEach(function(b) { b.classList.remove("active"); });

        var target = _classeAttiva
            ? container.querySelector('.class-block[data-classe="' + _classeAttiva + '"]')
            : null;
        if (!target) target = container.querySelector(".class-block");

        if (target) {
            target.classList.add("visible");
            var nomeTarget = target.getAttribute("data-classe");
            var btnTarget = selector.querySelector('button[data-classe="' + nomeTarget + '"]');
            if (btnTarget) btnTarget.classList.add("active");
        }
    }

    function aggiornaTuttiTotali() {
        document.querySelectorAll("[data-total-value]").forEach(function(cell) {
            var nomeClasse = cell.getAttribute("data-total-value");
            var studenti = getStudenti();
            var x = 0;
            studenti.forEach(function(s) {
                if (s.classe !== nomeClasse) return;
                var k = chiaveFirebase(s.cognome);
                if (stato[k] === "X") x++;
            });
            cell.textContent = x;
        });
    }

    function aggiornaSottotitolo() {
        var studenti = getStudenti();
        var totX = 0, totO = 0, totLab = 0;
        Object.keys(stato).forEach(function(k) {
            if (stato[k] === "X") totX++;
            else if (stato[k] === "O") totO++;
            else if (stato[k] === "LAB") totLab++;
        });
        var g = giornoCorrente();
        var dataIt = new Date().toLocaleDateString("it-IT");
        var html =
            CFG.label + ' • <b>' + g.nome + '</b> ' + dataIt +
            ' • Studenti: <b>' + studenti.length + '</b>' +
            ' • Presenti oggi: <b>' + totX + '</b>' +
            ' • Assenti oggi: <b>' + totO + '</b>';
        if (totLab > 0) html += ' • Lab: <b>' + totLab + '</b>';
        document.getElementById("subtitle").innerHTML = html;
    }

    // ─────────────────────────────────────────────────────────
    // SALVATAGGIO
    // ─────────────────────────────────────────────────────────
    function salvaStato(cognome, nuovoStato) {
        var chiave = chiaveFirebase(cognome);
        if (nuovoStato === "") delete stato[chiave];
        else stato[chiave] = nuovoStato;
        salvaCacheLocale();
        aggiornaCellaVisiva(chiave, nuovoStato);
        aggiornaTuttiTotali();
        aggiornaSottotitolo();

        if (!navigator.onLine || !window.db) {
            console.warn('⚠️ Offline: modifica non sincronizzata');
            return;
        }
        var payload = {
            stato: nuovoStato,
            utente: _utenteCorrente ? _utenteCorrente.email : 'anonimo',
            ts: Date.now()
        };
        window.set(
            window.ref(window.db, CFG.nodoStato + '/' + dataKeyOggi() + '/' + chiave),
            payload
        ).catch(function(e) {
            console.error('❌ Errore salvataggio Firebase:', e);
        });
    }

    function aggiornaCellaVisiva(chiave, nuovoStato) {
        var cella = document.querySelector('.td-day[data-key="' + CSS.escape(chiave) + '"]');
        if (!cella) return;
        cella.setAttribute("data-state", nuovoStato);
        cella.textContent = nuovoStato;
    }

    // ─────────────────────────────────────────────────────────
    // LISTENER
    // ─────────────────────────────────────────────────────────
    function attivaListenerStato() {
        if (unsubscribeStato) unsubscribeStato();
        unsubscribeStato = window.onValue(
            window.ref(window.db, CFG.nodoStato + '/' + dataKeyOggi()),
            function(snap) {
                var remoto = snap.val() || {};
                stato = {};
                Object.keys(remoto).forEach(function(cognome) {
                    var info = remoto[cognome];
                    if (info && info.stato) stato[cognome] = info.stato;
                });
                salvaCacheLocale();
                render();
            }
        );
    }

    // ─────────────────────────────────────────────────────────
    // AZIONI
    // ─────────────────────────────────────────────────────────
    function azzeraTutto() {
        if (!confirm("Azzerare tutte le " + CFG.cicloStati.filter(s => s).join(', ') + " di oggi?")) return;
        if (!window.db) { alert("Offline: impossibile azzerare."); return; }
        window.set(window.ref(window.db, CFG.nodoStato + '/' + dataKeyOggi()), null)
            .then(function() {
                return window.set(window.ref(window.db, CFG.nodoReset), new Date().toISOString());
            })
            .catch(function(e) {
                console.error('❌ Errore reset:', e);
                alert("Errore durante l'azzeramento.");
            });
    }

    function esportaStato() {
        var exportObj = {
            data: new Date().toISOString(),
            giorno: codiceGiorno(),
            utente: _utenteCorrente ? _utenteCorrente.email : 'anonimo',
            stato: stato
        };
        var json = JSON.stringify(exportObj, null, 2);
        var blob = new Blob([json], { type: "application/json" });
        var url  = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "bus_" + CFG.varianteBus + "_" + dataKeyOggi() + ".json";
        document.body.appendChild(a);
        a.click();
        setTimeout(function() {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 200);
    }

    function aggiornaBadgeConnessione() {
        var badge = document.getElementById('connection-status');
        if (!badge) return;
        if (!navigator.onLine) {
            badge.textContent = '🔴 OFFLINE — dati congelati';
            badge.classList.remove('connected');
            badge.classList.add('disconnected');
            return;
        }
        if (window.db) {
            badge.textContent = '🟢 Firebase';
            badge.classList.add('connected');
            badge.classList.remove('disconnected');
        } else {
            badge.textContent = '📴 Locale';
            badge.classList.remove('connected');
            badge.classList.add('disconnected');
        }
    }

    // ─────────────────────────────────────────────────────────
    // BOOTSTRAP
    // ─────────────────────────────────────────────────────────
    function avviaOffline() {
        console.log('📴 Bootstrap OFFLINE — ' + CFG.label);
        document.getElementById('loginScreen').style.display = 'none';
        document.getElementById('appContent').style.display  = 'block';
        var btnOut = document.getElementById('btnLogout');
        if (btnOut) btnOut.style.display = 'none';
        window.studenticonvittori = window.filtraConvittori
            ? window.filtraConvittori(window.tuttiStudenti || [])
            : [];
        stato = caricaCacheLocale();
        aggiornaBadgeConnessione();
        render();
    }

    async function avviaOnline() {
        console.log('🟢 Bootstrap ONLINE — ' + CFG.label);

        // ── FIX: base URL esplicita = document.baseURI
        //    (questo file è caricato come <script src="js/bus-app-core.js">;
        //     un `import('./js/...')` da qui risolverebbe in js/js/... → 404)
        var firebaseMod;
        try {
            firebaseMod = await import(
                new URL('./js/firebase-campus_hub-config.js', document.baseURI).href
            );
        } catch (err) {
            console.error('❌ Import firebase:', err);
            document.body.innerHTML = '<div style="padding:40px;font-family:monospace;color:#c00;">' +
                '<h2>❌ Errore di caricamento Firebase</h2>' +
                '<pre>' + err.message + '</pre></div>';
            return;
        }

        var { auth, db, ref, get, set, update, onValue,
              signOut } = firebaseMod;

        window.db = db; window.ref = ref; window.get = get;
        window.set = set; window.update = update; window.onValue = onValue;

        window.AuthCommon.init(firebaseMod);
        window.AuthCommon.bindLoginUI();

        var isUtenteAutorizzato = window.AuthCommon.isUtenteAutorizzato;
        var onAuthChanged       = window.AuthCommon.onAuthStateChanged;

        onAuthChanged(async function(user) {
            var loginScreen = document.getElementById('loginScreen');
            var appContent  = document.getElementById('appContent');

            if (!user) {
                loginScreen.style.display = 'flex';
                appContent.style.display  = 'none';
                _utenteCorrente = null;
                if (unsubscribeStato) { unsubscribeStato(); unsubscribeStato = null; }
                if (unsubscribeReset) { unsubscribeReset(); unsubscribeReset = null; }
                return;
            }

            var autorizzato = await isUtenteAutorizzato(user.uid);
            if (!autorizzato) {
                var errEl = document.getElementById('loginError');
                if (errEl) errEl.textContent = "Utente non autorizzato. Contatta l'amministratore.";
                await signOut(auth);
                return;
            }

            _utenteCorrente = user;
            loginScreen.style.display = 'none';
            appContent.style.display  = 'block';

            try {
                var dl = await import(
                    new URL('./js/data-loader.js', document.baseURI).href
                );
                if (typeof dl.caricaDatiFirebase === 'function') {
                    await dl.caricaDatiFirebase();
                }
            } catch (err) {
                console.error('❌ data-loader:', err);
                window._busLoadError = err;
            }

            attivaListenerStato();

            if (unsubscribeReset) unsubscribeReset();
            unsubscribeReset = onValue(
                ref(db, CFG.nodoReset),
                function(snap) {
                    var el = document.getElementById('lastResetDate');
                    if (!el) return;
                    if (snap.exists()) {
                        var d = new Date(snap.val());
                        el.textContent = '| Ultimo reset: ' +
                            d.toLocaleDateString('it-IT', { day:'2-digit', month:'2-digit', year:'numeric' }) +
                            ' ' + d.toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });
                    } else {
                        el.textContent = '| Ultimo reset: —';
                    }
                }
            );

            aggiornaBadgeConnessione();
        });

        aggiornaBadgeConnessione();
    }

    // ─────────────────────────────────────────────────────────
    // INIT
    // ─────────────────────────────────────────────────────────
    function init(config) {
        Object.assign(CFG, config);
        if (CFG.label) document.title = CFG.label + (CFG.hasLab ? ' – Appello Condiviso' : '');

        window.addEventListener('online',  aggiornaBadgeConnessione);
        window.addEventListener('offline', aggiornaBadgeConnessione);

        if (window.APP_MODE === 'offline') avviaOffline();
        else avviaOnline().catch(function(err) { console.error('❌ Bootstrap online:', err); });
    }

    window.BusApp = {
        init: init,
        render: render,
        salvaStato: salvaStato,
        azzeraTutto: azzeraTutto,
        esportaStato: esportaStato,
        aggiornaBadgeConnessione: aggiornaBadgeConnessione,
        getStato: function() { return stato; },
        setStato: function(s) { stato = s; },
        dataKeyOggi: dataKeyOggi,
        chiaveFirebase: chiaveFirebase,
        getStudenti: getStudenti,
        getClassiLabOggi: getClassiLabOggi
    };
})();
