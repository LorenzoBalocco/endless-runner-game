/**
 * player.js
 * ─────────────────────────────────────────────────────────────
 * Gestisce lo STATO del personaggio principale.
 *
 * COSA FA QUESTO FILE:
 *   Tiene traccia di tutto ciò che riguarda "cosa sta facendo" il personaggio:
 *   in quale corsia si trova, se sta saltando, quanto in alto è arrivato,
 *   se sta cambiando corsia e a che punto è dell'animazione.
 *
 * COSA NON FA:
 *   - NON disegna niente: il disegno è interamente nel renderer.js
 *   - NON legge l'input: quello lo fa game.js che poi chiama player.jump(),
 *     player.moveLeft() ecc.
 *   - NON controlla le collisioni: anche quello è in game.js
 *
 * Questa separazione di responsabilità si chiama "principio di singola
 * responsabilità" (Single Responsibility Principle): ogni classe fa una
 * cosa sola e la fa bene.
 *
 * CHI USA QUESTO FILE: game.js crea una new Player() e ogni frame
 * chiama player.update(dt). Il renderer usa le proprietà del player
 * (worldX, jumpY ecc.) per sapere dove disegnarlo.
 */

class Player {

  constructor() {
    // ── Corsie ──────────────────────────────────────────────
    // Il giocatore può stare in 3 corsie: 0=sinistra, 1=centro, 2=destra.
    // Usiamo gli indici 0/1/2 internamente, poi li convertiamo in coordinate
    // "mondo" [-1, 0, +1] tramite CONFIG.LANES[] per il rendering.

    // La corsia in cui si trova attualmente il personaggio.
    // Valore: 0 (sinistra), 1 (centro), 2 (destra).
    this.lane       = 1;       // inizia in corsia centrale

    // La corsia di DESTINAZIONE durante un cambio corsia.
    // Mentre il personaggio scivola da una corsia all'altra, this.lane
    // indica la corsia di partenza e this.targetLane quella di arrivo.
    // Quando non c'è cambio in corso, lane === targetLane.
    this.targetLane = 1;

    // Progresso dell'animazione cambio corsia, da 0.0 a 1.0.
    // Funziona come un "timer normalizzato":
    //   laneT = 0.0 → appena iniziato il cambio corsia
    //   laneT = 0.5 → a metà del cambio
    //   laneT = 1.0 → cambio completato, il personaggio è nella nuova corsia
    // Ogni frame, laneT aumenta di dt / LANE_SWITCH_DURATION.
    this.laneT      = 1.0;     // inizia a 1.0 = nessun cambio in corso

    // ── Salto ───────────────────────────────────────────────

    // Flag che indica se il personaggio è in aria.
    this.isJumping  = false;

    // Tempo trascorso dall'inizio del salto, in millisecondi.
    // Va da 0 (inizio salto) fino a CONFIG.JUMP_DURATION (fine salto).
    this.jumpTimer  = 0;

    // Offset verticale del personaggio in pixel.
    // 0 = il personaggio è a terra (posizione normale).
    // Valori positivi = il personaggio è in aria (si disegna più in alto).
    // Il massimo è CONFIG.JUMP_HEIGHT (raggiunto a metà del salto).
    //
    // NOTA: "positivo" qui significa "su": il renderer sottrae jumpY alla
    // coordinata Y dello schermo (dove Y cresce verso il basso).
    this.jumpY      = 0;

    // ── Animazione corsa ────────────────────────────────────
    // Accumuliamo il tempo totale di corsa (in ms) per far oscillare le gambe.
    // Il renderer usa Math.sin(runTimer * 0.013) per calcolare l'angolo delle gambe.
    // Non resettiamo mai questo valore (può crescere indefinitamente):
    // Math.sin() funziona con qualsiasi numero, anche grandissimo.
    this.runTimer   = 0;
  }

  // ── Getter utili ──────────────────────────────────────────

  /**
   * Ritorna la posizione X del personaggio in "coordinate mondo".
   *
   * Le "coordinate mondo" sono un sistema astratto dove:
   *   -1 = corsia sinistra
   *    0 = corsia centrale
   *   +1 = corsia destra
   *
   * Questi valori vengono poi moltiplicati per LANE_SPREAD e per il parametro t
   * per ottenere le coordinate schermo reali in pixel.
   *
   * PERCHE' UN GETTER E NON UNA PROPRIETA' NORMALE?
   * Durante un cambio corsia, worldX non è né il valore di partenza né quello
   * di arrivo, ma un valore interpolato tra i due. Usando un getter, ogni
   * volta che si accede a player.worldX si ottiene automaticamente il valore
   * corretto per quel momento dell'animazione.
   *
   * Esempio: sto passando dalla corsia 0 (centro, worldX=0) alla corsia 2 (destra, worldX=1)
   *   a metà animazione (laneT=0.5):
   *   worldX = 0 + (1 - 0) * 0.5 = 0.5   ← a metà tra centro e destra
   *
   * @returns {number} valore interpolato tra -1 e +1
   */
  get worldX() {
    // Posizione di partenza del cambio: la corsia corrente in coordinate mondo
    const from = CONFIG.LANES[this.lane];
    // Posizione di arrivo: la corsia di destinazione in coordinate mondo
    const to   = CONFIG.LANES[this.targetLane];
    // Interpolazione lineare (LERP): from + (to - from) * laneT
    // Con laneT=0 otteniamo "from", con laneT=1 otteniamo "to",
    // con valori intermedi otteniamo posizioni intermedie.
    return from + (to - from) * this.laneT;
  }

  // ── Azioni ────────────────────────────────────────────────

  /**
   * Fa saltare il personaggio.
   * Se il personaggio è già in aria, questa chiamata viene ignorata:
   * non si può saltare due volte in aria (no double jump).
   */
  jump() {
    if (!this.isJumping) {
      this.isJumping = true;
      this.jumpTimer = 0;  // reimposta il timer del salto da zero
    }
  }

  /**
   * Sposta il personaggio nella corsia a sinistra (se possibile).
   *
   * Il movimento è possibile solo se:
   * 1. laneT >= 0.85: il cambio corsia precedente è quasi completato.
   *    Questo previene il "chain" di cambi corsie troppo rapidi che
   *    potrebbero mandare il personaggio fuori dalla pista.
   * 2. targetLane > 0: non siamo già nella corsia più a sinistra.
   */
  moveLeft() {
    if (this.laneT >= 0.85 && this.targetLane > 0) {
      // La corsia "di partenza" diventa quella in cui ci troviamo ora.
      // Questo serve perché potremmo non aver finito il cambio precedente
      // (laneT può essere 0.85..0.99): partiamo dalla posizione attuale.
      this.lane       = this.targetLane;
      this.targetLane = this.targetLane - 1;
      this.laneT      = 0;  // ricomincia l'animazione dal principio
    }
  }

  /**
   * Sposta il personaggio nella corsia a destra (se possibile).
   * Logica simmetrica a moveLeft().
   */
  moveRight() {
    if (this.laneT >= 0.85 && this.targetLane < 2) {
      this.lane       = this.targetLane;
      this.targetLane = this.targetLane + 1;
      this.laneT      = 0;
    }
  }

  // ── Update (chiamato ogni frame) ──────────────────────────

  /**
   * Aggiorna lo stato del personaggio in base al tempo trascorso.
   * Viene chiamato da game.js ad ogni frame, passando il delta time.
   *
   * @param {number} dt - delta time in millisecondi dall'ultimo frame.
   *   Tipicamente ~16ms a 60fps, ma può variare. Usiamo dt invece di
   *   valori fissi per far sì che il gioco vada alla stessa velocità
   *   su computer veloci e lenti (vedi commenti dettagliati in game.js).
   */
  update(dt) {
    this._updateLaneSwitch(dt);
    this._updateJump(dt);
    this._updateRunAnimation(dt);
  }

  // ── Metodi privati ────────────────────────────────────────

  /**
   * Avanza l'animazione del cambio corsia.
   * Se laneT è già 1.0 (nessun cambio in corso), non fa niente.
   *
   * @param {number} dt - delta time in ms
   */
  _updateLaneSwitch(dt) {
    if (this.laneT < 1.0) {
      // Aumentiamo laneT in proporzione al tempo trascorso.
      // "dt / LANE_SWITCH_DURATION" è la frazione di animazione completata in questo frame.
      // Esempio: dt=16ms, LANE_SWITCH_DURATION=175ms → laneT aumenta di 16/175 ≈ 0.091 per frame.
      // In 175ms (≈10.9 frame a 60fps) laneT passa da 0 a 1.
      this.laneT += dt / CONFIG.LANE_SWITCH_DURATION;

      if (this.laneT >= 1.0) {
        // Animazione completata: blocca laneT esattamente a 1.0
        // (senza questa riga potrebbe andare a 1.05 o simili).
        this.laneT = 1.0;
        // "Consolida" la posizione: lane diventa la targetLane raggiunta.
        // Da questo momento worldX ritornerà esattamente il valore della nuova corsia.
        this.lane  = this.targetLane;
      }
    }
  }

  /**
   * Aggiorna il salto del personaggio.
   * Il salto segue una traiettoria PARABOLICA, non lineare.
   *
   * Analogia: immagina di lanciare una palla in aria.
   * La palla non va su a velocità costante e poi torna giù a velocità costante.
   * Sale veloce, rallenta in cima, poi riprende velocità scendendo.
   * Questo effetto è ottenuto con la formula della parabola: h(t) = 4 * H * t * (1-t)
   *
   * Con H = JUMP_HEIGHT = 135px:
   *   t=0.0 → h = 4*135*0*1    = 0px   (a terra, inizio salto)
   *   t=0.25 → h = 4*135*0.25*0.75 ≈ 101px
   *   t=0.5  → h = 4*135*0.5*0.5  = 135px  (massima altezza, a metà salto)
   *   t=0.75 → h = 4*135*0.75*0.25 ≈ 101px
   *   t=1.0  → h = 4*135*1*0    = 0px   (a terra, fine salto)
   *
   * @param {number} dt - delta time in ms
   */
  _updateJump(dt) {
    // Se non stiamo saltando, non c'è niente da fare
    if (!this.isJumping) return;

    // Accumula il tempo trascorso dall'inizio del salto
    this.jumpTimer += dt;

    // Calcola il "progresso" del salto come valore normalizzato tra 0 e 1.
    // progress=0 → appena partiti. progress=1 → salto finito.
    const progress = this.jumpTimer / CONFIG.JUMP_DURATION;

    if (progress >= 1.0) {
      // Il salto è completato: torniamo a terra
      this.isJumping = false;
      this.jumpTimer = 0;
      this.jumpY     = 0;  // il personaggio è di nuovo sul suolo
    } else {
      // Formula parabolica: 4 * H_max * progress * (1 - progress)
      // Dà 0 all'inizio e alla fine, e H_max esattamente a progress=0.5.
      this.jumpY = 4 * CONFIG.JUMP_HEIGHT * progress * (1 - progress);
    }
  }

  /**
   * Aggiorna il timer dell'animazione di corsa.
   * Questo valore viene usato dal renderer per far oscillare le gambe
   * come se il personaggio stesse davvero correndo.
   *
   * @param {number} dt - delta time in ms
   */
  _updateRunAnimation(dt) {
    // Accumuliamo semplicemente il tempo: il renderer userà
    // Math.sin(runTimer * 0.013) per creare un'oscillazione fluida.
    // Il coefficiente 0.013 in renderer.js controlla la velocità dell'oscillazione.
    this.runTimer += dt;
  }
}
