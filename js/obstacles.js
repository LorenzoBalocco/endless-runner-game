/**
 * obstacles.js
 * ─────────────────────────────────────────────────────────────
 * Contiene due classi:
 *
 *  • Obstacle        — singolo ostacolo (macchina o birillo) sulla pista
 *  • ObstacleManager — gestisce il pool di ostacoli, lo spawn
 *                      e l'aggiornamento di tutti gli ostacoli
 *
 * PATTERN "OBJECT POOL" — spiegazione semplice:
 * ─────────────────────────────────────────────
 * Ogni volta che un ostacolo arriva e passa, potremmo crearne uno nuovo
 * con "new Obstacle()" e poi buttarlo via (garbage collection).
 * Questo però è lento: creare e distruggere oggetti continuamente
 * mette pressione sul "garbage collector" (il sistema che pulisce la memoria),
 * causando micro-pause nel gioco (frame drop).
 *
 * La soluzione è il pattern "Object Pool" (piscina di oggetti):
 * - All'avvio, creiamo un numero fisso di Obstacle (es. 12)
 * - Quando serve un nuovo ostacolo, ne prendiamo uno "inattivo" dalla pool
 *   e lo "attiviamo" (active = true)
 * - Quando l'ostacolo ha superato il giocatore, lo "disattiviamo" (active = false)
 *   e lo rimettiamo nella pool, pronto per essere riutilizzato
 *
 * Analogia: invece di comprare piatti nuovi ogni volta che si mangia e buttare
 * quelli usati, li laviamo e riusiamo. Nessuno spreco, nessun costo extra.
 *
 * Tipi di ostacolo:
 *  • 'car'  — macchina colorata, alta, richiede un salto deciso per essere scavalcata
 *  • 'cone' — birillo arancione, più basso, più facile da saltare ma spawna
 *             in gruppi di 2-3 ravvicinati sulla stessa corsia, creando più confusione
 */

// ─────────────────────────────────────────────────────────────
// Classe Obstacle — un singolo ostacolo
// ─────────────────────────────────────────────────────────────

class Obstacle {

  constructor() {
    // Inizializziamo subito allo stato "inattivo"
    this.reset();
  }

  /**
   * Porta l'ostacolo allo stato "inattivo" (nella pool, non visibile).
   * Viene chiamato sia nel costruttore che quando l'ostacolo supera il giocatore.
   *
   * Dopo reset(), l'ostacolo è "parcheggiato" nella pool e pronto per essere
   * riassegnato con spawn() alla prossima occasione.
   */
  reset() {
    this.active    = false;    // false = nella pool, non viene aggiornato né disegnato
    this.lane      = 1;        // corsia di default (verrà sovrascritta da spawn())
    this.t         = 0;        // profondità: 0=orizzonte, 1=giocatore
    this.type      = 'car';    // 'car' | 'cone'
    this.color     = '#00b4d8';
    this.roofColor = '#00c8f0';
  }

  /**
   * "Attiva" l'ostacolo, posizionandolo sull'orizzonte pronto ad avanzare.
   * Questo è il momento in cui un ostacolo "nasce" visivamente nel gioco.
   *
   * @param {number} lane  - corsia in cui appare [0=sinistra, 1=centro, 2=destra]
   * @param {string} color - colore esadecimale della carrozzeria (es. '#ef476f')
   * @param {string} type  - 'car' per macchina o 'cone' per birillo (default: 'car')
   */
  spawn(lane, color, type = 'car') {
    this.active    = true;
    this.lane      = lane;
    // CONFIG.SPAWN_T ?? 0.08: se SPAWN_T non è definito in CONFIG, usiamo 0.08.
    // t=0.08 significa che l'ostacolo appare quasi all'orizzonte (t=0), appena visibile.
    this.t         = CONFIG.SPAWN_T ?? 0.08;
    this.type      = type;
    this.color     = color;
    // Il tetto della macchina è una versione più chiara della carrozzeria.
    // La funzione lightenHex() (definita sotto) calcola il colore schiarito.
    this.roofColor = lightenHex(color, 40);
  }

  /**
   * Avvicina l'ostacolo al giocatore di una quantità proporzionale alla velocità
   * e al tempo trascorso dall'ultimo frame.
   *
   * Il parametro "t" aumenta ogni frame: quando raggiunge 1.0 l'ostacolo è
   * a livello del giocatore, quando supera 1.15 lo consideriamo "passato" e lo
   * disattiviamo (torna nella pool).
   *
   * @param {number} dt    - delta time in ms (tempo trascorso dall'ultimo frame)
   * @param {number} speed - velocità corrente del gioco in unità-t al secondo
   *
   * Esempio: speed=1.0, dt=16ms
   *   t += 1.0 * (16/1000) = 0.016 per frame
   *   In 1 secondo (≈60 frame): t aumenta di circa 0.016*60 = 0.96
   *   → un ostacolo percorre quasi tutta la pista in un secondo a speed=1.0
   */
  update(dt, speed) {
    if (!this.active) return;  // gli ostacoli inattivi non si muovono

    // Avanziamo di "speed * dt/1000" unità-t.
    // Dividiamo dt per 1000 per convertire da millisecondi a secondi,
    // così speed ha un'unità intuitiva (unità-t AL SECONDO).
    this.t += speed * (dt / 1000);

    // Se è passato abbondantemente oltre il giocatore (t > 1.15), lo "uccidiamo".
    // 1.15 invece di 1.0 per dargli un po' di margine: non vogliamo che
    // un ostacolo scompaia visivamente mentre è ancora a schermo.
    if (this.t > 1.15) {
      this.reset();  // torna nella pool, pronto per essere riusato
    }
  }

  /**
   * Posizione X dell'ostacolo in "coordinate mondo" [-1, 0, +1].
   * È semplicemente il valore fisso della sua corsia.
   * A differenza del player, gli ostacoli non cambiano corsia: la loro
   * worldX è sempre quella della corsia in cui sono stati spawnati.
   *
   * @returns {number} -1 (sinistra) | 0 (centro) | +1 (destra)
   */
  get worldX() {
    return CONFIG.LANES[this.lane];
  }
}

// ─────────────────────────────────────────────────────────────
// Classe ObstacleManager — gestisce tutta la "popolazione" di ostacoli
// ─────────────────────────────────────────────────────────────

class ObstacleManager {

  constructor() {
    // Pre-allochiamo tutti gli ostacoli nella pool fin dall'inizio.
    // Tutti iniziano inattivi. Ne avremo al massimo CONFIG.OBSTACLE_POOL_SIZE = 12.
    this._pool = [];
    for (let i = 0; i < CONFIG.OBSTACLE_POOL_SIZE; i++) {
      this._pool.push(new Obstacle());
    }

    // Timer che tiene conto di quanto tempo è passato dall'ultimo spawn.
    // Quando raggiunge spawnInterval, spawniamo un nuovo ostacolo.
    this._spawnTimer    = 0;

    // Intervallo corrente tra spawn (ms). Inizia alto e si riduce col punteggio.
    this.spawnInterval  = CONFIG.INITIAL_SPAWN_INTERVAL;

    // Ricordiamo l'ultima corsia usata per evitare sequenze impossibili
    // (es. tre macchine di fila nella stessa corsia senza via di scampo).
    // -1 = nessuna corsia precedente (inizio partita).
    this._lastLane      = -1;

    // ── Spawn staggered per le macchine ──
    // Talvolta vogliamo spawnare una seconda ondata di macchine con un leggero
    // ritardo, per creare situazioni più complesse (salto + cambio corsia).
    this._pendingStagger = false;  // c'è una seconda ondata in attesa?
    this._staggerTimer   = 0;      // conto alla rovescia per la seconda ondata (ms)

    // ── Coda di birilli ──
    // I birilli di un gruppo non appaiono tutti insieme: vengono accodati
    // con un ritardo progressivo (CONFIG.CONE_GROUP_STAGGER_MS tra uno e l'altro).
    // Ogni elemento della coda ha: { lane, delay } dove "delay" è il tempo
    // in ms dal momento in cui il gruppo è stato pianificato.
    this._coneQueue      = [];  // array di birilli in attesa di essere spawnati
    this._coneTimer      = 0;  // timer accumulato per la coda birilli (ms)
  }

  // ── Getters ───────────────────────────────────────────────

  /**
   * Ritorna un array con solo gli ostacoli attualmente attivi e visibili.
   * Usato da game.js per la collision detection e dal renderer per il disegno.
   *
   * @returns {Obstacle[]}
   */
  get active() {
    return this._pool.filter(o => o.active);
  }

  // ── Update ────────────────────────────────────────────────

  /**
   * Aggiorna tutti gli ostacoli e gestisce lo spawn di nuovi.
   * Viene chiamato da game.js ogni frame durante il gameplay.
   *
   * @param {number} dt    - delta time in ms
   * @param {number} speed - velocità corrente del gioco
   */
  update(dt, speed) {
    // ── Gestione timer di spawn principale ──
    this._spawnTimer += dt;

    if (this._spawnTimer >= this.spawnInterval) {
      this._spawnTimer = 0;  // resetta il timer per il prossimo ciclo

      // Decidi casualmente se spawnare birilli o macchine.
      // Math.random() restituisce un numero tra 0.0 e 1.0.
      // Se è minore di CONE_SPAWN_CHANCE (0.32), spawnano birilli.
      if (Math.random() < CONFIG.CONE_SPAWN_CHANCE) {

        // ── Ondata di birilli ──
        // Pianifica un gruppo di 2-3 birilli in rapida sequenza.
        // La funzione li mette nella coda _coneQueue con ritardi progressivi.
        this._scheduleConeGroup();

      } else {

        // ── Ondata di macchine ──
        // Prima macchina: in una corsia casuale (evitando quella precedente).
        this._spawnRandom('car');

        // Seconda macchina simultanea (50% di probabilità):
        // due macchine a schermo nella stessa ondata → bisogna scegliere il varco.
        if (Math.random() < 0.50) {
          this._spawnRandom('car');
        }

        // "Stagger" (22% di probabilità): una seconda ondata con 280ms di ritardo.
        // Crea sequenze impegnative: prima macchina, poi subito un'altra dietro.
        if (Math.random() < 0.22) {
          this._pendingStagger = true;
          this._staggerTimer   = 280;  // aspettiamo 280ms prima della seconda ondata
        }
      }
    }

    // ── Gestione seconda ondata staggered (macchine) ──
    if (this._pendingStagger) {
      this._staggerTimer -= dt;  // conto alla rovescia
      if (this._staggerTimer <= 0) {
        this._pendingStagger = false;
        // Spawna 1 macchina, e con il 40% di probabilità anche una seconda
        this._spawnRandom('car');
        if (Math.random() < 0.40) this._spawnRandom('car');
      }
    }

    // ── Gestione coda di birilli (spawn staggered) ──
    // Ogni elemento nella coda ha un "delay" che indica dopo quanti ms
    // dal momento della pianificazione deve essere spawnato.
    // Processiamo in ordine tutti quelli il cui delay è scaduto.
    if (this._coneQueue.length > 0) {
      this._coneTimer += dt;

      // while invece di if: potremmo dover spawnare più birilli nello stesso frame
      // (es. se il frame era lento e il timer ha superato più delay in una volta).
      while (this._coneQueue.length > 0 && this._coneTimer >= this._coneQueue[0].delay) {
        // shift() rimuove e ritorna il primo elemento dell'array (FIFO: First In, First Out)
        const entry = this._coneQueue.shift();
        this._spawnCone(entry.lane);
      }

      // Quando la coda è vuota, azzeriamo il timer per il prossimo gruppo
      if (this._coneQueue.length === 0) {
        this._coneTimer = 0;
      }
    }

    // ── Aggiornamento posizione di tutti gli ostacoli ──
    // Aggiorniamo TUTTI gli ostacoli nella pool (inclusi quelli inattivi,
    // ma Obstacle.update() gestisce il caso active=false con un return immediato).
    for (const obs of this._pool) {
      obs.update(dt, speed);
    }
  }

  /**
   * Riporta il manager allo stato iniziale.
   * Chiamato da game.js quando il giocatore preme "Ricomincia".
   * Disattiva tutti gli ostacoli e azzera tutti i timer.
   */
  reset() {
    for (const obs of this._pool) {
      obs.reset();  // tutti gli ostacoli tornano nella pool inattivi
    }
    this._spawnTimer     = 0;
    this.spawnInterval   = CONFIG.INITIAL_SPAWN_INTERVAL;
    this._lastLane       = -1;
    this._pendingStagger = false;
    this._staggerTimer   = 0;
    this._coneQueue      = [];
    this._coneTimer      = 0;
  }

  // ── Metodi privati ────────────────────────────────────────

  /**
   * Trova il primo ostacolo inattivo nella pool e lo restituisce.
   * Se tutti e 12 sono attivi (molto improbabile), restituisce null.
   *
   * @returns {Obstacle|null}
   */
  _getInactive() {
    // find() scorre l'array e ritorna il primo elemento che soddisfa la condizione.
    // "?? null" è l'operatore "nullish coalescing": se find() ritorna undefined
    // (nessun elemento trovato), usiamo null come fallback.
    return this._pool.find(o => !o.active) ?? null;
  }

  /**
   * Spawna una macchina in una corsia random, evitando di ripetere consecutivamente
   * la stessa corsia (per non creare situazioni impossibili da evitare).
   *
   * ALGORITMO DI SCELTA CORSIA:
   * Genera una corsia casuale, ma se è uguale all'ultima usata, ripete il tentativo.
   * La condizione "Math.random() > 0.25" dà un 25% di possibilità di accettare anche
   * la stessa corsia: questo previene loop infiniti e aggiunge un po' di varietà.
   *
   * @param {string} type - tipo ostacolo (attualmente sempre 'car')
   */
  _spawnRandom(type = 'car') {
    const obs = this._getInactive();
    if (!obs) return;  // pool esaurita: non spawnare (succede raramente)

    let lane;
    do {
      // Math.floor(Math.random() * 3) genera un intero in {0, 1, 2}
      lane = Math.floor(Math.random() * 3);
      // Ripeti se la corsia è uguale all'ultima E abbiamo ancora margine per cambiare
    } while (lane === this._lastLane && Math.random() > 0.25);

    this._lastLane = lane;  // memorizza per il prossimo spawn

    // Scegli un colore casuale dalla palette in CONFIG.COLORS.OBSTACLES
    const colors = CONFIG.COLORS.OBSTACLES;
    const color  = colors[Math.floor(Math.random() * colors.length)];

    obs.spawn(lane, color, type);
  }

  /**
   * Pianifica un gruppo di 2-3 birilli ravvicinati mettendoli in coda.
   *
   * PATTERN POSSIBILI (scelti casualmente):
   *
   * "Fila singola" (50% prob.):
   *   Tutti i birilli nella stessa corsia, uno dietro l'altro.
   *   Il giocatore deve saltarli tutti in sequenza OPPURE cambiare corsia in anticipo.
   *   Esempio con 3 birilli in corsia centro: |   🔸🔸🔸   |
   *
   * "Muro laterale" (50% prob.):
   *   I birilli si distribuiscono su corsie adiacenti.
   *   Il primo in corsia X, il secondo in corsia X+1, creando un "muro" da evitare.
   *   Esempio: |🔸|🔸|   |  → blocca sinistra e centro, destra è libera.
   *
   * I birilli non appaiono tutti insieme: vengono spawnati con CONE_GROUP_STAGGER_MS
   * di ritardo tra uno e l'altro, così arrivano in rapida sequenza (sembrano un gruppo
   * compatto ma tecnicamente sono spawni separati).
   */
  _scheduleConeGroup() {
    // Numero di birilli nel gruppo: 2 o 3 (random tra MIN e MAX)
    const count = CONFIG.CONE_GROUP_MIN +
      Math.floor(Math.random() * (CONFIG.CONE_GROUP_MAX - CONFIG.CONE_GROUP_MIN + 1));

    // 50% probabilità di pattern "muro" (birilli su corsie adiacenti)
    const useWide = Math.random() < 0.50;

    // Corsia di partenza: evita di ripetere l'ultima usata (stesso algoritmo di _spawnRandom)
    let baseLane;
    do {
      baseLane = Math.floor(Math.random() * 3);
    } while (baseLane === this._lastLane && Math.random() > 0.30);
    this._lastLane = baseLane;

    // Se la coda era vuota, azzeriamo il timer per evitare partenze immediate errate
    if (this._coneQueue.length === 0) {
      this._coneTimer = 0;
    }

    // Aggiungiamo i birilli alla coda con delay progressivi
    for (let i = 0; i < count; i++) {
      let lane = baseLane;

      if (useWide && count > 1) {
        // Pattern "muro": il secondo birillo va nella corsia adiacente (a destra se possibile)
        if (i === 1 && baseLane < 2) {
          lane = baseLane + 1;
        } else if (i === 2 && baseLane > 0) {
          // Il terzo (se c'è) va a sinistra rispetto alla corsia base
          lane = baseLane - 1;
        }
      }
      // In modalità "fila": lane rimane sempre baseLane per tutti i birilli

      // Delay progressivo: birillo 0 → 0ms (subito), birillo 1 → 120ms, birillo 2 → 240ms
      const delay = i * CONFIG.CONE_GROUP_STAGGER_MS;
      this._coneQueue.push({ lane, delay });
    }
  }

  /**
   * Spawna fisicamente un singolo birillo nella corsia indicata.
   * Usa sempre il colore arancione del traffico (non la palette delle macchine).
   *
   * @param {number} lane - corsia [0, 1, 2]
   */
  _spawnCone(lane) {
    const obs = this._getInactive();
    if (!obs) return;
    // '#ff6b00' è l'arancione dei veri birilli stradali
    obs.spawn(lane, '#ff6b00', 'cone');
  }
}

// ─────────────────────────────────────────────────────────────
// Utility: schiarire un colore esadecimale
// ─────────────────────────────────────────────────────────────

/**
 * Prende un colore in formato esadecimale (es. '#ef476f') e lo schiarisce
 * aggiungendo "amount" a ciascuno dei canali RGB.
 *
 * Usato per calcolare il colore del tetto delle macchine: una versione più
 * chiara della carrozzeria, per dare un effetto tridimensionale.
 *
 * COME FUNZIONA:
 * Un colore hex '#ef476f' è formato da 3 byte:
 *   ef = rosso   = 239 in decimale
 *   47 = verde   = 71  in decimale
 *   6f = blu     = 111 in decimale
 *
 * parseInt(hex, 16) converte l'intera stringa in un numero intero.
 * Poi usiamo lo "shift bit" (>>) per estrarre i singoli canali:
 *   n >> 16        → rosso
 *   (n >> 8) & 0xff → verde (0xff = 255 = maschera per prendere solo 8 bit)
 *   n & 0xff       → blu
 *
 * Math.min(255, ...) assicura che il valore non superi 255 (massimo per un canale).
 *
 * @param {string} hex    - colore in formato '#rrggbb'
 * @param {number} amount - quanto schiarire (0-255, tipicamente 20-50)
 * @returns {string} colore in formato 'rgb(r,g,b)'
 */
function lightenHex(hex, amount) {
  // Rimuove il '#' e interpreta il resto come numero esadecimale a 24 bit
  const n = parseInt(hex.replace('#', ''), 16);

  // Estrae i singoli canali RGB e aggiunge "amount" a ciascuno
  const r = Math.min(255, (n >> 16)         + amount);  // canale rosso
  const g = Math.min(255, ((n >> 8) & 0xff) + amount);  // canale verde
  const b = Math.min(255, (n & 0xff)        + amount);  // canale blu

  return `rgb(${r},${g},${b})`;
}
