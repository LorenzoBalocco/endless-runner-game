/**
 * game.js
 * ─────────────────────────────────────────────────────────────
 * Classe principale del gioco. Gestisce:
 *
 *  • Il game loop (requestAnimationFrame)
 *  • La macchina a stati:  'start' → 'playing' → 'dead' → 'start'
 *  • La lettura dell'input e il routing ai sistemi corretti
 *  • La collision detection (tra giocatore e ostacoli)
 *  • Il punteggio e l'aumento di difficoltà nel tempo
 *
 * NOTA: Game non disegna nulla direttamente — delega al Renderer.
 */

class Game {

  constructor() {
    // Prendi il canvas dall'HTML
    const canvas   = document.getElementById('gameCanvas');
    canvas.width   = CONFIG.WIDTH;
    canvas.height  = CONFIG.HEIGHT;

    // Inizializza i sistemi
    this.renderer  = new Renderer(canvas);
    this.input     = new InputHandler();
    this.player    = new Player();
    this.obstacles = new ObstacleManager();
    this.coins     = new CoinManager();

    // ── Stato del gioco ──────────────────────────────────────
    // 'start'   = schermata titolo, il gioco non è ancora iniziato
    // 'playing' = gioco in corso
    // 'dead'    = il giocatore ha perso, schermata game over
    this.state = 'start';

    this.score = 0;
    this.speed = CONFIG.INITIAL_SPEED;

    // ── Flash rosso alla morte ────────────────────────────────
    // Quando il giocatore muore, mostriamo un lampo rosso per 0.3s
    this._flashTimer    = 0;
    this._flashDuration = 320;  // ms

    // ── Flash "livello di velocità" aumentato ─────────────────
    // Quando si raggiunge un milestone di velocità, mostriamo un flash bianco
    // con testo che indica il nuovo livello (feedback di progressione).
    this._speedLevelFlashTimer    = 0;
    this._speedLevelFlashDuration = 900;  // ms
    this._currentSpeedLevel       = 0;    // indice milestone attivo

    // ── Dodge flash ──────────────────────────────────────────
    // Feedback verde sul personaggio quando schiva con successo un ostacolo.
    // dodgeCooldown tiene traccia di quanti ostacoli "pericolosi" erano
    // presenti nel frame precedente, per rilevare quando uno "esce" schivato.
    this._dodgeFlashTimer    = 0;
    this._dodgePrevDangerous = new Set();  // set di ostacoli pericolosi nel frame precedente

    // ── Screen shake (scossa alla morte) ─────────────────────
    this._shakeTimer = 0;

    // ── Gestione del tempo ───────────────────────────────────
    this._lastTimestamp = 0;

    // Best score persistito in localStorage
    this.bestScore = parseInt(localStorage.getItem('bestScore')) || 0;

    // Bottone HTML start/restart
    this._startBtn = document.getElementById('start-btn');
    this._startBtn.textContent = 'PLAY';
    this._startBtn.addEventListener('click', () => this._restart());

    // Avvia il loop
    requestAnimationFrame(this._loop.bind(this));
  }

  // ── GAME LOOP ─────────────────────────────────────────────

  /**
   * Il loop principale, chiamato ~60 volte al secondo dal browser.
   * @param {number} timestamp - tempo in ms fornito dal browser
   */
  _loop(timestamp) {
    // Calcola quanto tempo è passato dall'ultimo frame (delta time)
    const dt = this._lastTimestamp === 0
      ? 16                                          // primo frame: assumiamo 60fps
      : Math.min(timestamp - this._lastTimestamp, 50); // cap a 50ms per sicurezza

    this._lastTimestamp = timestamp;

    this._update(dt);
    this._draw();

    // Richiedi il prossimo frame
    requestAnimationFrame(this._loop.bind(this));
  }

  // ── UPDATE ────────────────────────────────────────────────

  _update(dt) {
    this._handleInput();

    if (this.state === 'playing') {
      this._updateGameplay(dt);
    }

    // Aggiorna il timer del flash rosso (morte)
    if (this._flashTimer > 0) {
      this._flashTimer = Math.max(0, this._flashTimer - dt);
    }

    // Aggiorna il timer del flash di velocità (milestone)
    if (this._speedLevelFlashTimer > 0) {
      this._speedLevelFlashTimer = Math.max(0, this._speedLevelFlashTimer - dt);
    }

    // Aggiorna il timer del dodge flash (verde sul personaggio)
    if (this._dodgeFlashTimer > 0) {
      this._dodgeFlashTimer = Math.max(0, this._dodgeFlashTimer - dt);
    }

    // Aggiorna il timer della screen shake (scossa alla morte)
    if (this._shakeTimer > 0) {
      this._shakeTimer = Math.max(0, this._shakeTimer - dt);
    }

    // Alla fine del frame, azzera i "justPressed"
    this.input.clearJustPressed();
  }

  _updateGameplay(dt) {
    // Aggiorna il personaggio (salto, cambio corsia, animazione gambe)
    this.player.update(dt);

    // Aggiorna gli ostacoli (movimento e spawn)
    this.obstacles.update(dt, this.speed);

    // Aggiorna le monete (movimento, spawn, effetti pickup)
    this.coins.update(dt, this.speed);

    // Aggiorna lo scroll dell'asfalto nel renderer
    this.renderer.updateScroll(this.speed, dt);

    // Aggiorna gli offset parallax dei tre layer di sfondo
    this.renderer.updateParallax(this.speed, dt);

    // ── Punteggio ──
    // Il punteggio aumenta proporzionalmente alla velocità:
    // più siamo veloci, più punti guadagniamo al secondo.
    this.score += this.speed * dt * 0.055;

    // ── Velocità crescente (sistema a milestone + interpolazione) ──
    // La velocità segue step predefiniti (SPEED_MILESTONES) per dare
    // al giocatore sensazioni di "scatto" chiare a ogni soglia,
    // interpolate dolcemente con la formula continua tra un milestone e l'altro.
    const milestones = CONFIG.SPEED_MILESTONES;
    let targetSpeed  = milestones[milestones.length - 1].speed;  // default: massima
    let newLevel     = milestones.length - 1;

    for (let i = 0; i < milestones.length - 1; i++) {
      const curr = milestones[i];
      const next = milestones[i + 1];
      if (this.score >= curr.score && this.score < next.score) {
        // Interpolazione lineare tra i due milestone
        const t = (this.score - curr.score) / (next.score - curr.score);
        targetSpeed = curr.speed + (next.speed - curr.speed) * t;
        newLevel = i;
        break;
      }
    }

    // Verifica se si è passati a un nuovo milestone → attiva il flash
    if (newLevel > this._currentSpeedLevel) {
      this._currentSpeedLevel    = newLevel;
      this._speedLevelFlashTimer = this._speedLevelFlashDuration;
    }

    this.speed = Math.min(CONFIG.MAX_SPEED, targetSpeed);

    // ── Intervallo di spawn crescente ──
    // Con più velocità gli ostacoli arrivano più spesso, ma non troppo.
    // Usa una curva più aggressiva (divisore 0.80 invece di 0.55).
    this.obstacles.spawnInterval = Math.max(
      CONFIG.MIN_SPAWN_INTERVAL,
      CONFIG.INITIAL_SPAWN_INTERVAL - this.score * 0.18
    );

    // ── Collision detection ostacoli ──
    this._checkCollisions();

    // ── Raccolta monete ──
    this._checkCoinCollections();

    // ── Dodge detection ──
    // Rileva quando un ostacolo pericoloso supera il giocatore senza colpirlo.
    this._checkDodge();
  }

  // ── INPUT ─────────────────────────────────────────────────

  _handleInput() {
    const input = this.input;

    // Nella schermata iniziale: SPAZIO / ↑ per iniziare la partita.
    // Nella schermata di game over il riavvio avviene SOLO tramite il pulsante
    // "Ricomincia" — l'input da tastiera/swipe non deve ripartire il gioco.
    if (this.state === 'start') {
      if (input.isJustPressed('Space') || input.isJustPressed('ArrowUp')) {
        this._restart();
      }
      return;
    }

    // Nello stato 'dead' non facciamo nulla: il riavvio è solo via pulsante.
    if (this.state === 'dead') {
      return;
    }

    // ── Controlli durante il gameplay ──

    // SALTO: freccia Su oppure barra spaziatrice
    if (input.isJustPressed('ArrowUp') || input.isJustPressed('Space')) {
      this.player.jump();
    }

    // CAMBIO CORSIA: frecce Sinistra e Destra
    if (input.isJustPressed('ArrowLeft')) {
      this.player.moveLeft();
    }
    if (input.isJustPressed('ArrowRight')) {
      this.player.moveRight();
    }
  }

  // ── COLLISION DETECTION ───────────────────────────────────

  /**
   * Controlla se il giocatore ha colpito un ostacolo.
   *
   * LOGICA:
   *   1. Un ostacolo "minaccia" il giocatore quando il suo t è nella
   *      zona di collisione [COLLISION_T_MIN, COLLISION_T_MAX].
   *
   *   2. In quella zona, verifichiamo se giocatore e ostacolo sono
   *      nella stessa corsia (distanza worldX < soglia).
   *
   *   3. Se sono in corsia, il giocatore si salva solo se ha saltato
   *      abbastanza in alto (i piedi sopra il tetto dell'auto).
   */
  _checkCollisions() {
    for (const obs of this.obstacles.active) {

      // Fuori dalla zona di pericolo → ignora
      if (obs.t < CONFIG.COLLISION_T_MIN || obs.t > CONFIG.COLLISION_T_MAX) {
        continue;
      }

      // Calcola la differenza di posizione in coordinate mondo
      const playerX = this.player.worldX;
      const obsX    = obs.worldX;
      const distX   = Math.abs(playerX - obsX);

      // Se sono in corsie diverse (distanza > 0.7) → nessuna collisione
      if (distX > 0.70) continue;

      // Il giocatore è nella stessa corsia dell'ostacolo.
      // Controlliamo se ha saltato abbastanza in alto.
      //
      // Per le macchine: OBS_BASE_HEIGHT × obs.t × JUMP_FORGIVENESS
      // Per i birilli:   CONE_BASE_HEIGHT × obs.t × CONE_JUMP_FORGIVENESS
      //
      // I birilli sono più bassi e richiedono un salto minore per essere
      // scavalcati, ma spawna in gruppi ravvicinati che rendono difficile
      // cambiare corsia.
      const baseH     = obs.type === 'cone' ? CONFIG.CONE_BASE_HEIGHT : CONFIG.OBS_BASE_HEIGHT;
      const forgive   = obs.type === 'cone' ? CONFIG.CONE_JUMP_FORGIVENESS : CONFIG.JUMP_FORGIVENESS;
      const clearHeight = baseH * obs.t * forgive;

      if (this.player.jumpY < clearHeight) {
        // COLLISIONE!
        this._die();
        return;  // Inutile controllare altri ostacoli
      }
    }
  }

  // ── RACCOLTA MONETE ───────────────────────────────────────

  /**
   * Controlla se il giocatore è vicino a una moneta e la raccoglie.
   *
   * La raccolta avviene quando:
   *  1. La moneta è nella zona t di raccolta [COIN_COLLECT_T_MIN, COIN_COLLECT_T_MAX]
   *  2. La distanza worldX tra giocatore e moneta è < COIN_COLLECT_DIST_X
   *
   * Non serve che il giocatore salti: le monete sono sempre raccoglibili,
   * sia a terra che in aria. Questo premia il giocatore che le insegue
   * in qualsiasi stato.
   *
   * Alla raccolta viene calcolata la posizione schermo della moneta per
   * posizionare l'effetto visivo "+1" nella posizione corretta.
   */
  _checkCoinCollections() {
    const playerX = this.player.worldX;

    for (const coin of this.coins.active) {
      // Fuori dalla zona di raccolta → ignora
      if (coin.t < CONFIG.COIN_COLLECT_T_MIN || coin.t > CONFIG.COIN_COLLECT_T_MAX) {
        continue;
      }

      const distX = Math.abs(playerX - coin.worldX);
      if (distX > CONFIG.COIN_COLLECT_DIST_X) continue;

      // Calcola la posizione schermo della moneta per l'effetto visivo
      const pos      = this.renderer.project(coin.worldX, coin.t);
      const floatBase = CONFIG.COIN_FLOAT_HEIGHT * coin.t;
      const screenX  = pos.x;
      const screenY  = pos.y - floatBase;

      // Raccoglie la moneta e attiva l'effetto pickup
      this.coins.collect(coin, screenX, screenY);
    }
  }

  // ── DODGE DETECTION ───────────────────────────────────────

  /**
   * Controlla se un ostacolo che era "pericoloso" (nella corsia del giocatore,
   * nella zona di collisione) ora ha superato il giocatore senza colpirlo.
   * Quando questo accade, attiviamo il dodge flash verde sul personaggio.
   *
   * Logica:
   *   - Ogni frame costruiamo il set "corrente" di ostacoli pericolosi
   *     (attivi, nella zona di t, nella stessa corsia del giocatore).
   *   - Se un ostacolo era nel set del frame precedente ma ora ha t > COLLISION_T_MAX,
   *     significa che è passato oltre → il giocatore l'ha schivato.
   */
  _checkDodge() {
    const currentDangerous = new Set();

    for (const obs of this.obstacles.active) {
      if (obs.t < CONFIG.COLLISION_T_MIN || obs.t > CONFIG.COLLISION_T_MAX) continue;
      const distX = Math.abs(obs.worldX - this.player.worldX);
      if (distX > 0.70) continue;
      currentDangerous.add(obs);
    }

    // Controlla gli ostacoli che erano nel set precedente ma ora t > COLLISION_T_MAX
    for (const obs of this._dodgePrevDangerous) {
      if (!currentDangerous.has(obs) && obs.t > CONFIG.COLLISION_T_MAX) {
        // L'ostacolo ha superato la zona di pericolo senza ucciderci: schivata riuscita!
        this._dodgeFlashTimer = CONFIG.DODGE_FLASH_DURATION;
      }
    }

    this._dodgePrevDangerous = currentDangerous;
  }

  // ── STATI ─────────────────────────────────────────────────

  _die() {
    this.state       = 'dead';
    this._flashTimer = this._flashDuration;
    this._shakeTimer = CONFIG.SHAKE_DURATION;  // avvia la screen shake

    // Aggiorna il best score se necessario
    if (Math.floor(this.score) > this.bestScore) {
      this.bestScore = Math.floor(this.score);
      localStorage.setItem('bestScore', this.bestScore);
    }

    this._startBtn.textContent = 'RICOMINCIA';
    this._startBtn.classList.remove('hidden');
  }

  _restart() {
    this._startBtn.classList.add('hidden');

    // Ricrea i sistemi di gioco per ripartire puliti
    this.player    = new Player();
    this.obstacles.reset();
    this.coins.reset();

    this.score  = 0;
    this.speed  = CONFIG.INITIAL_SPEED;
    this.state  = 'playing';
    this._flashTimer           = 0;
    this._speedLevelFlashTimer = 0;
    this._currentSpeedLevel    = 0;
    this._dodgeFlashTimer      = 0;
    this._dodgePrevDangerous   = new Set();
    this._shakeTimer           = 0;
  }

  // ── DRAW ──────────────────────────────────────────────────

  _draw() {
    const showFlash = this._flashTimer > 0;

    // Calcola il pericolo massimo attuale per il giocatore.
    // "dangerLevel" va da 0 (nessuna minaccia) a 1 (macchina a impatto imminente).
    // Viene usato dal renderer per mostrare l'indicatore di prossimità HUD.
    let dangerLevel = 0;
    if (this.state === 'playing') {
      for (const obs of this.obstacles.active) {
        if (obs.t >= CONFIG.DANGER_WARN_T && obs.t <= CONFIG.COLLISION_T_MAX) {
          // Solo gli ostacoli nella corsia del giocatore sono pericolosi
          const distX = Math.abs(obs.worldX - this.player.worldX);
          if (distX <= 0.70) {
            const level = Math.min(1, (obs.t - CONFIG.DANGER_WARN_T) / (1.0 - CONFIG.DANGER_WARN_T));
            dangerLevel = Math.max(dangerLevel, level);
          }
        }
      }
    }

    // Dati del flash di speed milestone
    const speedFlashProgress = this._speedLevelFlashTimer > 0
      ? this._speedLevelFlashTimer / this._speedLevelFlashDuration
      : 0;

    // Calcola il progresso del dodge flash (0..1, 0 = nessun flash)
    const dodgeFlash = this._dodgeFlashTimer > 0
      ? this._dodgeFlashTimer / CONFIG.DODGE_FLASH_DURATION
      : 0;

    // Calcola l'ampiezza della screen shake per questo frame
    const shakeProgress = this._shakeTimer > 0
      ? this._shakeTimer / CONFIG.SHAKE_DURATION
      : 0;

    this.renderer.render(
      this.player,
      this.obstacles,
      this.coins,
      this.score,
      this.speed,
      this.state,
      showFlash,
      dangerLevel,
      speedFlashProgress,
      this._currentSpeedLevel,
      this.bestScore,
      dodgeFlash,
      shakeProgress
    );
  }
}

// ─────────────────────────────────────────────────────────────
// Avvio
// ─────────────────────────────────────────────────────────────

// Aspettiamo che la pagina sia completamente caricata prima
// di inizializzare il gioco (il canvas deve esistere nel DOM).
window.addEventListener('load', () => {
  new Game();
});
