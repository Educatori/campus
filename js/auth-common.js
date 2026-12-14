/**
 * js/auth-common.js
 * ─────────────────────────────────────────────────────────────
 * Login/logout condiviso da campus_hub, bus_pom, bus_tran.
 *
 * Uso:
 *   window.AuthCommon.init(firebaseMod);
 *   window.AuthCommon.bindLoginUI();
 *   window.AuthCommon.onAuthStateChanged(async (user, helpers) => { ... });
 *   window.AuthCommon.effettuaLogout();
 *
 * Espone:
 *   • init(firebaseMod)              → inizializza con le API Firebase
 *   • bindLoginUI()                  → collega i bottoni del login
 *   • effettuaLogin()                → esegue il login
 *   • effettuaLogout()               → esegue il logout (con conferma)
 *   • isUtenteAutorizzato(uid)       → verifica authorizedUsers/$uid
 *   • onAuthStateChanged(cb)         → wrapper di onAuthStateChanged
 *   • isReady()                      → true se init() è stato chiamato
 * ─────────────────────────────────────────────────────────────
 */
(function() {
    'use strict';

    var _auth    = null;
    var _signIn  = null;
    var _signOut = null;
    var _onAuth  = null;
    var _get     = null;
    var _ref     = null;
    var _db      = null;
    var _ready   = false;

    var MESSAGGI = {
        'auth/invalid-email':           'Email non valida',
        'auth/user-not-found':          'Utente non trovato',
        'auth/wrong-password':          'Password errata',
        'auth/invalid-credential':      'Credenziali errate',
        'auth/too-many-requests':       'Troppi tentativi. Riprova più tardi.',
        'auth/network-request-failed':  'Errore di rete'
    };

    function init(firebaseMod) {
        _auth    = firebaseMod.auth;
        _signIn  = firebaseMod.signInWithEmailAndPassword;
        _signOut = firebaseMod.signOut;
        _onAuth  = firebaseMod.onAuthStateChanged;
        _get     = firebaseMod.get;
        _ref     = firebaseMod.ref;
        _db      = firebaseMod.db;
        _ready   = true;
        console.log('🔐 AuthCommon pronto');
    }

    function isReady() { return _ready; }

    async function effettuaLogin() {
        if (!_ready) { console.error('AuthCommon non inizializzato'); return; }

        var emailEl    = document.getElementById('loginEmail');
        var passwordEl = document.getElementById('loginPassword');
        var errEl      = document.getElementById('loginError');
        var btnEl      = document.getElementById('loginBtn');

        var email = emailEl ? emailEl.value.trim() : '';
        var pwd   = passwordEl ? passwordEl.value : '';

        if (errEl) errEl.textContent = '';
        if (!email || !pwd) {
            if (errEl) errEl.textContent = 'Inserisci email e password';
            return;
        }
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Verifica…'; }

        try {
            await _signIn(_auth, email, pwd);
        } catch (e) {
            if (errEl) errEl.textContent = MESSAGGI[e.code] || 'Errore di accesso';
            if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'ACCEDI'; }
        }
    }

    async function effettuaLogout() {
        if (!_ready) { console.error('AuthCommon non inizializzato'); return; }
        if (!confirm('Vuoi uscire?')) return;
        try {
            await _signOut(_auth);
        } catch (e) {
            console.error('❌ Errore logout:', e);
        }
    }

    async function isUtenteAutorizzato(uid) {
        if (!_ready) return false;
        try {
            var snap = await _get(_ref(_db, 'authorizedUsers/' + uid));
            return snap.exists() && snap.val() === true;
        } catch (e) {
            console.error('Errore verifica autorizzazione:', e);
            return false;
        }
    }

    function bindLoginUI() {
        var btn = document.getElementById('loginBtn');
        if (btn) btn.addEventListener('click', function() { effettuaLogin(); });

        var pwd = document.getElementById('loginPassword');
        if (pwd) pwd.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') effettuaLogin();
        });

        var email = document.getElementById('loginEmail');
        if (email) email.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                var p = document.getElementById('loginPassword');
                if (p) p.focus();
            }
        });

        var logout = document.getElementById('btnLogout');
        if (logout) logout.onclick = function() { effettuaLogout(); };
    }

    function onAuthStateChanged(cb) {
        if (!_ready) { console.error('AuthCommon non inizializzato'); return; }
        return _onAuth(_auth, cb);
    }

    window.AuthCommon = {
        init: init,
        isReady: isReady,
        effettuaLogin: effettuaLogin,
        effettuaLogout: effettuaLogout,
        isUtenteAutorizzato: isUtenteAutorizzato,
        bindLoginUI: bindLoginUI,
        onAuthStateChanged: onAuthStateChanged
    };
})();