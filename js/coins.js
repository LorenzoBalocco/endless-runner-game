/**
 * coins.js
 * ─────────────────────────────────────────────────────────────
 * Contiene tre classi:
 *
 *  • Coin         — singola moneta raccoglibile sulla pista
 *  • CoinPickup   — effetto visivo temporaneo alla raccolta (il "+1" che sale)
 *  • CoinManager  — gestisce pool di monete, spawn, aggiornamento
 *                   e gli effetti pickup
 *
 * PATTERN "OBJECT POOL" (identico a obstacles.js):
 * ─────────────────────────────────────────────────
 * Pre-allochiamo un numero fisso di Coin e CoinPickup e li ricicliamo
 * tramite il flag active/reset, senza mai creare nuovi oggetti durante
 * il gameplay. Questo mantiene il framerate stabile.
 *
 * SISTEMA INDIPENDENTE DAGLI OSTACOLI:
 * Le monete spawano su un timer completamente separato da quello degli ostacoli.
 * Questo significa che ostacoli e monete non si "parlano": la difficoltà degli
 * ostacoli non influenza la frequenza delle monete e viceversa.
 *
 * PATTERN DI SPAWN:
 * Le monete non appaiono sempre singole: si organizzano in gruppi con forme:
 *  • "singola"  — 1 moneta sola in una corsia casuale
 *  • "linea"    — 3 monete in fila nella stessa corsia (bisogna starci nella corsia)
 *  • "arco"     — 3 monete su corsie 0→1→2 o 2→1→0 (bisogna attraversarle)
 */

// ─────────────────────────────────────────────────────────────
// Classe Coin — una singola moneta raccoglibile
// ─────────────────────────────────────────────────────────────

class Coin {

  constructor() {
    // Inizializziamo subito allo stato inattivo
    this.reset();
  }

  /**
   * Porta la moneta allo stato "inattiva" (nella pool, non visibile).
   * Viene chiamato sia nel costruttore che quando la moneta viene raccolta
   * o supera il giocatore senza essere raccolta.
   */
  reset() {
    this.active    = false;  // false = non viene aggiornata né disegnata
    this.lane      = 1;      // corsia di default (verrà sovrascritta da spawn())
    this.t         = 0;      // profondità: 0=orizzonte, 1=giocatore
    this.collected = false;  // flag di sicurezza: evita raccolta doppia

    // phaseOffset: ogni moneta ha un suo "angolo di partenza" per la fluttuazione.
    // Spiegazione sotto nella sezione spawn().
    this.phaseOffset = 0;
  }

  /**
   * Attiva la moneta sull'orizzonte nella corsia indicata.
   *
   * IL PARAMETRO phaseOffset — cos'è e perché serve?
   * ─────────────────────────────────────────────────
   * Le monete "fluttuano" su e giù usando una funzione seno: Math.sin(tempo).
   * Se tutte le monete di un gruppo usassero lo stesso angolo di partenza,
   * fluttuerebbero in perfetto sincrono — sembrano "incollate" insieme, innaturale.
   *
   * Con un phaseOffset diverso per ogni moneta, ognuna parte da un punto
   * diverso del ciclo sinusoidale, creando un effetto "a onda" molto più naturale.
   *
   * Analogia: immagina tre danzatori che fanno la stessa mossa ma sfasati di
   * mezzo tempo l'uno dall'altro — è molto più bello che tutti insieme.
   *
   * Il renderer calcola la posizione Y con:
   *   Math.sin(tempo * frequenza * 2π + phaseOffset) * ampiezza
   *
   * @param {number} lane        - corsia [0=sinistra, 1=centro, 2=destra]
   * @param {number} phaseOffset - angolo di sfasamento in radianti [0..2π].
   *   0 = la moneta parte dal punto più basso del ciclo.
   *   π = la moneta parte dal punto più alto.
   *   Usiamo valori come (i/3)*2π per distribuire uniformemente 3 monete.
   */
  spawn(lane, phaseOffset = 0) {
    this.active      = true;
    this.lane        = lane;
    // Appare vicino all'orizzonte (t piccolo = lontano)
    this.t           = CONFIG.SPAWN_T ?? 0.08;
    this.collected   = false;
    this.phaseOffset = phaseOffset;
  }

  /**
   * Avvicina la moneta al giocatore ogni frame.
   * Identico al metodo update() di Obstacle.
   *
   * @param {number} dt    - delta time in ms
   * @param {number} speed - velocità corrente del gioco
   */
  update(dt, speed) {
    if (!this.active) return;

    // Stessa formula degli ostacoli: t aumenta di "speed" unità al secondo
    this.t += speed * (dt / 1000);

    // Se è andata oltre il giocatore senza essere raccolta → torna nella pool
    if (this.t > 1.15) {
      this.reset();
    }
  }

  /**
   * Posizione X della moneta in coordinate mondo [-1, 0, +1].
   * Identico alla proprietà worldX di Obstacle.
   *
   * @returns {number}
   */
  get worldX() {
    return CONFIG.LANES[this.lane];
  }
}

// ─────────────────────────────────────────────────────────────
// Classe CoinPickup — l'effetto visivo "+1" alla raccolta
// ─────────────────────────────────────────────────────────────

/**
 * Quando il giocatore raccoglie una moneta, non vogliamo che sparisca
 * silenziosamente. Attiviamo un CoinPickup: il "+1" dorato che sale verso
 * l'alto e svanisce in 380ms.
 *
 * Anche questi seguono il pattern Object Pool: pre-allochiamo 6 CoinPickup
 * e li ricicliamo. È raro avere più di 2-3 effetti attivi contemporaneamente.
 */
class CoinPickup {

  constructor() {
    this.reset();
  }

  /**
   * Porta l'effetto allo stato inattivo (non visibile).
   */
  reset() {
    this.active   = false;
    this.x        = 0;     // coordinata schermo X dove appare l'effetto
    this.y        = 0;     // coordinata schermo Y dove appare l'effetto
    this.timer    = 0;     // ms trascorsi dall'attivazione (va da 0 a duration)
    this.duration = CONFIG.COIN_PICKUP_DURATION;  // durata totale in ms (380ms)
  }

  /**
   * Attiva l'effetto visivo nella posizione schermo indicata.
   * La posizione dovrebbe corrispondere a dove si trovava la moneta raccolta.
   *
   * @param {number} x - coordinata X sullo schermo (in pixel)
   * @param {number} y - coordinata Y sullo schermo (in pixel)
   */
  spawn(x, y) {
    this.active = true;
    this.x      = x;
    this.y      = y;
    this.timer  = 0;  // ricomincia il timer da zero
  }

  /**
   * Avanza il timer dell'effetto. Quando il timer raggiunge la durata,
   * l'effetto si "disattiva" da solo (torna nella pool).
   *
   * @param {number} dt - delta time in ms
   */
  update(dt) {
    if (!this.active) return;
    this.timer += dt;
    if (this.timer >= this.duration) {
      this.reset();  // effetto finito, torna nella pool
    }
  }

  /**
   * Restituisce il progresso dell'effetto da 0.0 (appena spawnato) a 1.0 (finito).
   * Usato dal renderer per calcolare:
   *   - quanto è salito il "+1" (riseY = y - progress * 48)
   *   - quanto è trasparente (alpha decresce da progress=0.4 in poi)
   *
   * @returns {number} valore da 0.0 a 1.0
   */
  get progress() {
    // Math.min(1, ...) assicura che non superi mai 1.0
    return Math.min(1, this.timer / this.duration);
  }
}

// ─────────────────────────────────────────────────────────────
// Classe CoinManager — orchestratore del sistema monete
// ─────────────────────────────────────────────────────────────

class CoinManager {

  constructor() {
    // ── Pool di monete ──
    // Pre-allochiamo 24 monete. Normalmente ne vediamo 3-6 a schermo.
    this._pool = [];
    for (let i = 0; i < CONFIG.COIN_POOL_SIZE; i++) {
      this._pool.push(new Coin());
    }

    // ── Pool di effetti pickup ──
    // Pre-allochiamo 6 effetti "+1". Raramente ne servono più di 3 insieme.
    this._pickupPool = [];
    for (let i = 0; i < CONFIG.COIN_PICKUP_POOL; i++) {
      this._pickupPool.push(new CoinPickup());
    }

    // Timer che scatta quando è ora di spawnare un nuovo gruppo di monete
    this._spawnTimer    = 0;
    this.spawnInterval  = CONFIG.COIN_SPAWN_INTERVAL;  // 1800ms

    // Coda di monete da spawnare in sequenza (con ritardi diversi).
    // Ogni elemento ha: { lane, phaseOffset, delay }
    this._queue      = [];
    this._queueTimer = 0;  // timer accumulato dalla pianificazione del gruppo

    // Contatore totale di monete raccolta in questa sessione di gioco
    this.count = 0;
  }

  // ── Getters ───────────────────────────────────────────────

  /**
   * Monete attualmente attive e visibili a schermo.
   * @returns {Coin[]}
   */
  get active() {
    return this._pool.filter(c => c.active);
  }

  /**
   * Effetti pickup "+1" attualmente attivi.
   * @returns {CoinPickup[]}
   */
  get activePickups() {
    return this._pickupPool.filter(p => p.active);
  }

  // ── Update ────────────────────────────────────────────────

  /**
   * Aggiorna tutto il sistema monete: timer di spawn, coda di spawn,
   * posizione di tutte le monete attive e degli effetti pickup.
   * Chiamato da game.js ogni frame.
   *
   * @param {number} dt    - delta time in ms
   * @param {number} speed - velocità corrente del gioco
   */
  update(dt, speed) {
    // ── Timer di spawn gruppo ──
    this._spawnTimer += dt;
    if (this._spawnTimer >= this.spawnInterval) {
      this._spawnTimer = 0;
      // Sceglie un pattern casuale e popola la coda _queue
      this._scheduleGroup();
    }

    // ── Processa la coda staggered ──
    // Identico alla logica della coda birilli in obstacles.js:
    // processiamo tutti gli elementi il cui ritardo è scaduto.
    if (this._queue.length > 0) {
      this._queueTimer += dt;
      while (this._queue.length > 0 && this._queueTimer >= this._queue[0].delay) {
        const entry = this._queue.shift();  // rimuove il primo elemento dalla coda
        this._spawnCoin(entry.lane, entry.phaseOffset);
      }
      if (this._queue.length === 0) {
        this._queueTimer = 0;  // resetta il timer quando la coda è vuota
      }
    }

    // ── Aggiornamento posizione monete attive ──
    for (const coin of this._pool) {
      coin.update(dt, speed);
    }

    // ── Aggiornamento effetti pickup ──
    for (const pickup of this._pickupPool) {
      pickup.update(dt);
    }
  }

  /**
   * Raccoglie una moneta: la disattiva, incrementa il contatore e
   * attiva l'effetto visivo "+1" nella posizione schermo indicata.
   *
   * Chiamato da game.js._checkCoinCollections() quando il giocatore
   * è abbastanza vicino a una moneta.
   *
   * @param {Coin}   coin    - la moneta da raccogliere (verrà resettata)
   * @param {number} screenX - coordinata X schermo dove mostrare il "+1"
   * @param {number} screenY - coordinata Y schermo dove mostrare il "+1"
   */
  collect(coin, screenX, screenY) {
    // Disattiva la moneta e rimandala nella pool
    coin.reset();
    this.count++;  // incrementa il totale delle monete raccolte

    // Trova un pickup inattivo nella pool per l'effetto visivo
    const pickup = this._pickupPool.find(p => !p.active);
    if (pickup) {
      pickup.spawn(screenX, screenY);  // attiva il "+1" nella posizione della moneta
    }
    // Se tutti i pickup sono attivi (6 effetti contemporaneamente, improbabile),
    // semplicemente non mostriamo il +1. Il count viene comunque incrementato.
  }

  /**
   * Riporta il manager allo stato iniziale per una nuova partita.
   * Disattiva tutte le monete, tutti gli effetti e azzera il contatore.
   */
  reset() {
    for (const coin of this._pool)       coin.reset();
    for (const p    of this._pickupPool) p.reset();
    this._spawnTimer = 0;
    this._queue      = [];
    this._queueTimer = 0;
    this.count       = 0;  // resetta il numero di monete raccolte
  }

  // ── Metodi privati ────────────────────────────────────────

  /**
   * Trova la prima moneta inattiva nella pool.
   * @returns {Coin|null}
   */
  _getInactiveCoin() {
    return this._pool.find(c => !c.active) ?? null;
  }

  /**
   * Sceglie casualmente un pattern di spawn e popola la coda _queue.
   *
   * PROBABILITA' DEI PATTERN:
   *  • 30% → "single":  1 moneta, corsia casuale
   *  • 45% → "line":    3 monete in fila, stessa corsia
   *  • 25% → "arc":     3 monete su tre corsie in ordine (0→1→2 o 2→1→0)
   *
   * Per i pattern con 3 monete, ogni moneta ha:
   *   - phaseOffset diverso: (i/3) * 2π  →  0, 2.09, 4.19 radianti
   *     Questo sfasa la fluttuazione sinusoidale (vedi commento in spawn())
   *   - delay progressivo: i * 160ms (o 180ms per l'arco)
   *     Le monete appaiono una dopo l'altra, non tutte insieme
   *
   * Per l'"arco": le monete attraversano le tre corsie in sequenza.
   * Il giocatore deve spostarsi di corsia per raccoglierle tutte.
   * Esempio arco normale:   moneta0 in corsia 0, moneta1 in corsia 1, moneta2 in corsia 2
   * Esempio arco invertito: moneta0 in corsia 2, moneta1 in corsia 1, moneta2 in corsia 0
   */
  _scheduleGroup() {
    // Genera un numero tra 0.0 e 1.0 per decidere il pattern
    const roll = Math.random();

    if (roll < 0.30) {
      // ── Pattern "singola" ──
      const lane = Math.floor(Math.random() * 3);
      this._queue.push({ lane, phaseOffset: 0, delay: 0 });

    } else if (roll < 0.75) {
      // ── Pattern "linea" (0.30 < roll < 0.75 → 45% di probabilità) ──
      const lane = Math.floor(Math.random() * 3);
      for (let i = 0; i < 3; i++) {
        this._queue.push({
          lane,
          // Sfaso la fase per ogni moneta: la moneta 0 parte a 0rad, la 1 a 2.09rad, la 2 a 4.19rad
          // Così le tre monete fluttuano in modo indipendente e naturale
          phaseOffset: (i / 3) * Math.PI * 2,
          // Le monete appaiono a 0ms, 160ms, 320ms dal momento dello spawn del gruppo
          delay: i * 160,
        });
      }

    } else {
      // ── Pattern "arco" (roll >= 0.75 → 25% di probabilità) ──
      // Decidiamo casualmente se l'arco va da sinistra a destra o da destra a sinistra
      const reverse = Math.random() < 0.5;
      const lanes   = reverse ? [2, 1, 0] : [0, 1, 2];
      for (let i = 0; i < 3; i++) {
        this._queue.push({
          lane: lanes[i],
          phaseOffset: (i / 3) * Math.PI * 2,
          delay: i * 180,  // un po' più distanziate dell'arco (180ms invece di 160ms)
        });
      }
    }

    // Se il primo elemento della coda ha delay=0 (deve essere spawnato subito),
    // azzeriamo il timer per assicurarci che venga processato al prossimo update()
    if (this._queue.length > 0 && this._queue[0].delay === 0) {
      this._queueTimer = 0;
    }
  }

  /**
   * Spawna fisicamente una singola moneta nella corsia indicata.
   * Chiamato dalla logica della coda quando il delay di una moneta è scaduto.
   *
   * @param {number} lane        - corsia [0, 1, 2]
   * @param {number} phaseOffset - angolo di partenza per la fluttuazione [0..2π]
   */
  _spawnCoin(lane, phaseOffset = 0) {
    const coin = this._getInactiveCoin();
    if (!coin) return;  // pool esaurita (molto improbabile con 24 monete)
    coin.spawn(lane, phaseOffset);
  }
}
