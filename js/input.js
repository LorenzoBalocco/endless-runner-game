/**
 * input.js
 * ─────────────────────────────────────────────────────────────
 * Gestisce l'input da tastiera in modo centralizzato.
 *
 * PERCHE' ESISTE QUESTO FILE SEPARATO?
 * ─────────────────────────────────────
 * Potremmo ascoltare la tastiera direttamente in game.js, ma sarebbe
 * un problema: ogni volta che una logica di gioco cambia (es. aggiungere
 * uno stato "pausa") dovremmo modificare anche la gestione input.
 * Tenere l'input separato segue il principio "ogni classe fa una cosa sola".
 * InputHandler si occupa SOLO di "quale tasto è premuto adesso?".
 *
 * CHI USA QUESTO FILE: game.js crea un'istanza di InputHandler e
 * la consulta ogni frame per sapere cosa sta premendo il giocatore.
 *
 * IL PROBLEMA DEL "TASTO TENUTO PREMUTO"
 * ─────────────────────────────────────
 * Il sistema operativo genera eventi "keydown" ripetuti quando si tiene
 * premuto un tasto (come quando tieni premuta una lettera nel blocco note
 * e vedi "aaaaaaaaa"). Per il salto NON vogliamo questo comportamento:
 * premere e tenere ↑ non deve far saltare il personaggio in loop.
 *
 * La soluzione è il flag "justPressed":
 *   - isPressed()      → true FINCHE' il tasto è tenuto premuto
 *   - isJustPressed()  → true SOLO nel PRIMO frame in cui viene premuto
 *
 * Dopo ogni frame di gioco, game.js chiama clearJustPressed() che
 * resetta il flag "justPressed" di tutti i tasti.
 */

class InputHandler {

  constructor() {
    // _keys è come un "registro presenze" per i tasti.
    // La struttura è: { 'ArrowUp': { pressed: true, justPressed: false }, ... }
    // La chiave è il "code" del tasto (es. 'Space', 'ArrowLeft', 'KeyA').
    // Usiamo un oggetto normale (non un Map) per semplicità.
    this._keys = {};

    // Registriamo gli ascoltatori di eventi al momento della creazione
    this._setupListeners();
  }

  // ── Setup ─────────────────────────────────────────────────

  /**
   * Registra gli event listener sul documento per catturare gli input.
   * Viene chiamato una sola volta nel costruttore.
   *
   * Nota: usiamo "document" (l'intera pagina) e non il canvas, perché
   * il giocatore non deve cliccare sul canvas per far funzionare i tasti.
   */
  _setupListeners() {

    // EVENTO "keydown": scatta quando il giocatore PREME un tasto.
    // Il sistema operativo invia questo evento ripetutamente se il tasto
    // rimane premuto (key repeat), ma noi gestiamo questo caso nel codice.
    document.addEventListener('keydown', (e) => {

      // Impedisce lo scroll della pagina quando si premono frecce o spazio.
      // Senza questa riga, premere ↑ farebbe anche scorrere la pagina del browser.
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }

      // Controlliamo se il tasto era GIA' premuto nel frame precedente.
      // Se _keys[e.code] non esiste o pressed è false → è una nuova pressione.
      // Se pressed è già true → è un keydown ripetuto del SO (tasto tenuto).
      if (!this._keys[e.code] || !this._keys[e.code].pressed) {
        // Prima pressione: segniamo sia "pressed" che "justPressed".
        // "justPressed" durerà solo fino alla chiamata di clearJustPressed().
        this._keys[e.code] = { pressed: true, justPressed: true };
      } else {
        // Tasto già premuto (keydown ripetuto del SO): aggiorniamo solo "pressed".
        // NON rimentiamo "justPressed" a true: vogliamo che avvenga una sola volta.
        this._keys[e.code].pressed = true;
      }
    });

    // EVENTO "keyup": scatta quando il giocatore RILASCIA un tasto.
    // Resettiamo entrambi i flag: il tasto non è più premuto.
    document.addEventListener('keyup', (e) => {
      this._keys[e.code] = { pressed: false, justPressed: false };
    });

    // ── Swipe gesture detection ──────────────────────────────
    //
    // Su dispositivi touch non c'è tastiera fisica. Sostituiamo i vecchi
    // pulsanti on-screen con gesture di swipe rilevate sul canvas intero.
    //
    // Logica:
    //   touchstart  → memorizza la posizione iniziale del dito
    //   touchend    → calcola deltaX e deltaY, determina la direzione
    //                 e scrive direttamente in _keys come se fosse
    //                 un tasto fisico (justPressed = true per un frame).
    //
    // Soglia minima (SWIPE_THRESHOLD): 30px.
    //   Sotto questa distanza il tocco viene considerato un tap, non uno
    //   swipe. Evita falsi positivi da micro-movimenti involontari del dito.
    //
    // Disambiguazione direzionale: usiamo la componente dominante.
    //   Se |deltaX| > |deltaY| → movimento orizzontale (sinistra/destra).
    //   Se |deltaY| > |deltaX| → movimento verticale (su/giu).
    //   Questo garantisce che uno swipe diagonale non attivi due azioni.
    //
    // Perché scriviamo su _keys invece di emettere KeyboardEvent?
    //   Emettere un evento DOM sintetico su document richiede che l'evento
    //   ritorni attraverso tutta la pipeline degli event listener, può
    //   essere intercettato da altri listener, e non funziona in alcuni
    //   browser su dispositivi mobili con restrizioni di sicurezza.
    //   Scrivere direttamente su _keys è più semplice, più veloce, e
    //   si integra perfettamente con isJustPressed() / clearJustPressed()
    //   che game.js chiama già ogni frame.

    const SWIPE_THRESHOLD = 30; // pixel minimi per riconoscere uno swipe

    // Coordinate del punto di inizio tocco (aggiornate ad ogni touchstart).
    let touchStartX = 0;
    let touchStartY = 0;

    // touchstart: registra il punto di partenza.
    // { passive: false } ci permette di chiamare preventDefault() se necessario
    // (es. bloccare lo scroll della pagina durante il gioco).
    document.addEventListener('touchstart', (e) => {
      // changedTouches[0] è il primo dito che ha toccato lo schermo.
      touchStartX = e.changedTouches[0].clientX;
      touchStartY = e.changedTouches[0].clientY;
    }, { passive: true });

    // touchend: calcola la direzione dello swipe e aggiorna _keys.
    document.addEventListener('touchend', (e) => {
      const deltaX = e.changedTouches[0].clientX - touchStartX;
      const deltaY = e.changedTouches[0].clientY - touchStartY;
      const absX   = Math.abs(deltaX);
      const absY   = Math.abs(deltaY);

      // Ignora tocchi troppo brevi: non sono swipe intenzionali.
      if (absX < SWIPE_THRESHOLD && absY < SWIPE_THRESHOLD) return;

      // Determina la direzione dominante e sintetizza la pressione del tasto.
      // Usiamo lo stesso formato { pressed, justPressed } dei tasti fisici.
      // "pressed" va subito a false perché uno swipe non è un tasto "tenuto":
      // l'azione deve essere eseguita una sola volta (justPressed = true)
      // e poi clearJustPressed() la azzererà al termine del frame corrente.
      if (absX > absY) {
        // Swipe orizzontale
        const code = deltaX > 0 ? 'ArrowRight' : 'ArrowLeft';
        this._keys[code] = { pressed: false, justPressed: true };
      } else {
        // Swipe verticale — solo swipe verso l'alto attiva il salto.
        // Swipe verso il basso non ha un'azione associata nel gioco.
        if (deltaY < 0) {
          this._keys['Space'] = { pressed: false, justPressed: true };
        }
      }
    }, { passive: true });
  }

  // ── API pubblica ──────────────────────────────────────────

  /**
   * Ritorna true se il tasto è premuto in questo frame (anche se tenuto).
   *
   * Usato per azioni continue, come tenere premuto un tasto per
   * fare qualcosa di continuo. Nel nostro gioco non lo usiamo molto
   * perché tutte le azioni (salto, cambio corsia) sono "una tantum".
   *
   * @param {string} code - il codice del tasto (es. 'ArrowUp', 'Space', 'KeyA')
   * @returns {boolean}
   */
  isPressed(code) {
    // L'operatore "?." è il "optional chaining": se _keys[code] non esiste
    // (tasto mai premuto), restituisce undefined invece di causare un errore.
    // "=== true" converte undefined in false.
    return this._keys[code]?.pressed === true;
  }

  /**
   * Ritorna true SOLO nel primo frame in cui il tasto viene premuto.
   * Nei frame successivi (anche se il tasto è ancora tenuto) ritorna false.
   *
   * Usato per azioni "una tantum" come il salto e il cambio corsia.
   * Esempio: premere ↑ fa saltare una volta sola, non in loop.
   *
   * IMPORTANTE: dopo aver usato questo metodo, chiama clearJustPressed()
   * a fine frame per resettare i flag, altrimenti il valore rimarrebbe
   * true per sempre.
   *
   * @param {string} code - il codice del tasto
   * @returns {boolean}
   */
  isJustPressed(code) {
    return this._keys[code]?.justPressed === true;
  }

  /**
   * Azzera il flag "justPressed" di tutti i tasti registrati.
   *
   * Deve essere chiamato alla FINE di ogni ciclo di update (in game.js).
   * Funziona come "passare il cancellino sulla lavagna" dei tasti appena premuti:
   * dopo questo metodo, tutti i tasti tornano a "justPressed: false".
   * Se il tasto è ancora fisicamente premuto, "pressed" rimane true,
   * ma "justPressed" diventa false — così il prossimo frame non risulterà
   * come una nuova pressione.
   */
  clearJustPressed() {
    // Iteriamo su tutte le chiavi dell'oggetto _keys (es. 'ArrowUp', 'Space'...)
    for (const code in this._keys) {
      if (this._keys[code]) {
        this._keys[code].justPressed = false;
      }
    }
  }
}
