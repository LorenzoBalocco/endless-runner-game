/**
 * renderer.js
 * ─────────────────────────────────────────────────────────────
 * Tutta la logica di DISEGNO del gioco. Questo è il file più lungo (~1500 righe).
 *
 * Il Renderer NON conosce le regole del gioco (collisioni, punteggio...).
 * Sa solo come trasformare lo stato del gioco in pixel sullo schermo.
 * Ogni frame riceve i dati (posizione player, lista ostacoli...) e disegna tutto.
 *
 * ────────────────────────────────────────────────────────────
 * COME FUNZIONA IL CANVAS HTML5
 * ────────────────────────────────────────────────────────────
 * Il canvas è come una tela da pittore digitale. L'oggetto "ctx" (context 2D)
 * è il "pennello": ha metodi per disegnare forme, testi, gradienti ecc.
 * Il canvas ha un sistema di coordinate con (0,0) in alto a sinistra:
 *   X cresce verso DESTRA
 *   Y cresce verso il BASSO
 * Questo è importante: "più in alto" sullo schermo = Y più piccola.
 *
 * ────────────────────────────────────────────────────────────
 * IL PAINTER'S ALGORITHM (algoritmo del pittore)
 * ────────────────────────────────────────────────────────────
 * Quando dipingiamo, disegniamo prima lo sfondo e poi gli elementi in primo piano.
 * Il canvas funziona esattamente così: ogni fillRect/arc/fill sovrascrive
 * quello che c'era prima. Quindi l'ORDINE di disegno è fondamentale:
 *
 *   1. Cielo (sfondo, dietro tutto)
 *   2. Edifici statici
 *   3. Elementi parallax lontani (edifici, alberi)
 *   4. Pista (asfalto)
 *   5. Erba vicina ai bordi
 *   6. Ostacoli (dal più lontano al più vicino)
 *   7. Monete
 *   8. Giocatore (in primo piano rispetto agli ostacoli)
 *   9. Effetti pickup
 *   10. HUD (interfaccia, sempre sopra tutto)
 *   11. Schermate overlay (start/game over)
 *   12. Flash rosso (sopra tutto)
 *
 * ────────────────────────────────────────────────────────────
 * PROIEZIONE PROSPETTICA — come funziona il 3D finto
 * ────────────────────────────────────────────────────────────
 * Il gioco è 2D ma sembra 3D grazie a una semplice proiezione prospettica.
 * Usiamo il parametro "t" per simulare la profondità:
 *
 *   t = 0  →  l'oggetto è all'orizzonte (lontanissimo, piccolissimo)
 *   t = 1  →  l'oggetto è ai piedi del giocatore (vicinissimo, grandissimo)
 *
 * Le formule di conversione "coordinate mondo" → "coordinate schermo":
 *   screenX = VP_X + worldX × LANE_SPREAD × t
 *   screenY = VP_Y + (GROUND_Y − VP_Y) × t
 *
 * Dove:
 *   VP_X = 240   → punto di fuga X (centro schermo)
 *   VP_Y = 195   → punto di fuga Y (orizzonte)
 *   GROUND_Y = 630 → Y del suolo
 *   LANE_SPREAD = 105 → larghezza delle corsie
 *
 * ESEMPIO CONCRETO — un ostacolo in corsia centrale (worldX=0) a metà pista (t=0.5):
 *   screenX = 240 + 0 × 105 × 0.5 = 240  (esattamente al centro)
 *   screenY = 195 + (630-195) × 0.5 = 195 + 217.5 = 412.5
 *
 * ESEMPIO — un ostacolo in corsia destra (worldX=+1) vicino al giocatore (t=0.9):
 *   screenX = 240 + 1 × 105 × 0.9 = 240 + 94.5 = 334.5 (verso destra)
 *   screenY = 195 + (630-195) × 0.9 = 195 + 391.5 = 586.5 (quasi in fondo)
 *   Dimensioni: OBS_BASE_WIDTH × 0.9 = 72 × 0.9 = 64.8px (quasi piena grandezza)
 *
 * ────────────────────────────────────────────────────────────
 * PARALLAX 3D
 * ────────────────────────────────────────────────────────────
 * Gli elementi di sfondo (edifici lontani, alberi, erba) usano la STESSA
 * proiezione prospettica degli ostacoli, ma a velocità ridotte:
 *   Layer 1 (edifici): 0.30× la velocità del gioco → sembrano lontanissimi
 *   Layer 2 (alberi):  0.55× → a media distanza
 *   Layer 3 (erba):    1.00× → stessa velocità, sembrano a bordo strada
 *
 * Nella vita reale, gli oggetti lontani sembrano muoversi più lentamente
 * di quelli vicini (es. montagne vs pali del telefono da un'auto).
 * Questo effetto si chiama "parallasse" ed è ricreato artificialmente.
 */

class Renderer {

  /**
   * Crea il renderer e inizializza tutti i dati visivi statici.
   * Edifici, stelle e pool parallax vengono generati UNA VOLTA SOLA
   * nel costruttore: è più efficiente che ricalcolarli ogni frame.
   *
   * @param {HTMLCanvasElement} canvas - il canvas su cui disegnare
   */
  constructor(canvas) {
    this.canvas = canvas;
    // ctx è il "context 2D": l'oggetto con cui si disegna sul canvas.
    // Tutti i metodi di disegno (fillRect, arc, drawImage...) si chiamano su ctx.
    this.ctx    = canvas.getContext('2d');
    this.W      = canvas.width;    // larghezza canvas in pixel = CONFIG.WIDTH
    this.H      = canvas.height;   // altezza canvas in pixel = CONFIG.HEIGHT

    // Copiamo i parametri di prospettiva da CONFIG per comodità.
    // Evita di scrivere CONFIG.VP_X ogni volta nel codice.
    this.vpX    = CONFIG.VP_X;       // punto di fuga X (240)
    this.vpY    = CONFIG.VP_Y;       // punto di fuga Y (195)
    this.groundY = CONFIG.GROUND_Y;  // Y del suolo (630)
    this.spread  = CONFIG.LANE_SPREAD; // larghezza corsie (105)

    // Offset di scorrimento dell'asfalto: va da 0 a 1 in modo ciclico.
    // Usato per animare le linee orizzontali sull'asfalto che creano
    // l'illusione di avanzare sulla strada.
    this.scrollOffset = 0;

    // ── Dati statici (generati una volta sola) ──
    // Gli edifici dello skyline non cambiano mai durante una sessione.
    this._buildings = this._generateBuildings();
    // Le stelle sono fisse nel cielo.
    this._stars     = this._generateStars();

    // ── Pool di elementi parallax depth-based ──
    // Edifici lontani, alberi e erba ai lati della strada.
    // Pre-allocati, aggiornati ogni frame solo nel loro parametro "t".
    this._parallaxElements = this._initParallaxElements();

    // Timestamp corrente aggiornato a ogni render().
    // Viene usato per effetti animati tempo-dipendenti (glow pulsante, fluttuazione monete).
    this._now = 0;
  }

  // ── PROIEZIONE ────────────────────────────────────────────

  /**
   * Converte coordinate "mondo" (sistema astratto) in coordinate schermo (pixel).
   *
   * Questa funzione è il cuore del sistema 3D finto del gioco.
   * Viene chiamata decine di volte per ogni frame per posizionare
   * ogni elemento visivo sullo schermo.
   *
   * FORMULA:
   *   screenX = VP_X + worldX * LANE_SPREAD * t
   *   screenY = VP_Y + (GROUND_Y - VP_Y) * t
   *
   * ESEMPIO: project(0, 0.5) — punto al centro, a metà pista
   *   x = 240 + 0 * 105 * 0.5 = 240         (centro schermo)
   *   y = 195 + (630 - 195) * 0.5 = 412.5   (a metà tra orizzonte e suolo)
   *
   * ESEMPIO: project(-1, 1.0) — corsia sinistra, a livello del giocatore
   *   x = 240 + (-1) * 105 * 1.0 = 135      (verso sinistra)
   *   y = 195 + (630 - 195) * 1.0 = 630     (a livello del suolo)
   *
   * @param {number} worldX - posizione laterale (-1=sinistra, 0=centro, +1=destra)
   * @param {number} t      - profondità [0..1] (0=orizzonte, 1=giocatore)
   * @returns {{ x: number, y: number }} coordinate schermo in pixel
   */
  project(worldX, t) {
    return {
      x: this.vpX + worldX * this.spread * t,
      y: this.vpY + (this.groundY - this.vpY) * t,
    };
  }

  // ── UTILITY COLORI ────────────────────────────────────────

  /**
   * Interpola linearmente tra due colori esadecimali.
   * Usato per il depth color cue: mescola il colore dell'ostacolo verso
   * il colore di profondità scuro man mano che si allontana (t piccolo).
   *
   * @param {string} hexA   - colore di partenza '#rrggbb'
   * @param {string} hexB   - colore di destinazione '#rrggbb'
   * @param {number} factor - 0.0 = solo hexA, 1.0 = solo hexB
   * @returns {string} colore interpolato in formato 'rgb(r,g,b)'
   */
  _blendHexToHex(colorA, colorB, factor) {
    if (factor <= 0) return colorA;
    if (factor >= 1) return colorB;

    // Parsa un colore in formato '#rrggbb' oppure 'rgb(r,g,b)'
    const parseColor = (c) => {
      if (c.startsWith('#')) {
        const n = parseInt(c.replace('#', ''), 16);
        return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
      }
      // Formato 'rgb(r, g, b)'
      const m = c.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/);
      if (m) return [parseInt(m[1]), parseInt(m[2]), parseInt(m[3])];
      return [128, 128, 128];  // fallback: grigio
    };

    const [rA, gA, bA] = parseColor(colorA);
    const [rB, gB, bB] = parseColor(colorB);

    const r = Math.round(rA + (rB - rA) * factor);
    const g = Math.round(gA + (gB - gA) * factor);
    const b = Math.round(bA + (bB - bA) * factor);

    return `rgb(${r},${g},${b})`;
  }

  // ── ENTRY POINT ───────────────────────────────────────────

  /**
   * Aggiorna l'offset di scorrimento dell'asfalto.
   * Chiamato ogni frame da game.js durante il gameplay.
   *
   * Il valore scrollOffset va da 0 a 1 in modo ciclico (il % 1 serve a questo).
   * Quando raggiunge 1, riparte da 0 senza interruzioni visibili.
   * Più alta è la velocità, più scorre velocemente (illusione di movimento).
   *
   * @param {number} speed - velocità corrente del gioco
   * @param {number} dt    - delta time in ms
   */
  updateScroll(speed, dt) {
    // Il coefficiente 0.00038 è calibrato empiricamente per dare
    // una velocità di scorrimento visivamente piacevole.
    this.scrollOffset = (this.scrollOffset + speed * dt * 0.00038) % 1;
  }

  /**
   * Avanza il parametro t di ciascun elemento parallax (edifici, alberi, erba).
   *
   * Ogni elemento parallax ha un parametro t che avanza come gli ostacoli,
   * ma con velocità ridotta (moltiplicatore SPEED_MULT del suo layer).
   * Quando t supera 1.15 (l'elemento "ci ha superati"), torna vicino a 0
   * con un piccolo valore random per evitare che tutti gli elementi dello
   * stesso layer ripartano contemporaneamente (verrebbero tutti insieme, visibilmente).
   *
   * Chiamato ogni frame da game.js durante il gameplay.
   *
   * @param {number} speed - velocità corrente del gioco
   * @param {number} dt    - delta time in ms
   */
  updateParallax(speed, dt) {
    for (const el of this._parallaxElements) {
      // t avanza più o meno velocemente a seconda del layer (el.speedMult)
      el.t += speed * (dt / 1000) * el.speedMult;

      // Quando l'elemento ha superato il giocatore → riportalo all'orizzonte
      if (el.t > 1.15) {
        // Piccolo valore random (0..0.05) per sfasare gli elementi tra loro.
        // Senza questo, tutti gli elementi del layer ripartirebbero insieme
        // e si vedrebbero "a ondate" invece che in modo continuo.
        el.t = Math.random() * 0.05;
      }
    }
  }

  /**
   * Disegna tutto il frame. È il metodo principale del renderer.
   * Viene chiamato da game.js._draw() ogni frame (circa 60 volte al secondo).
   *
   * L'ordine di chiamata dei metodi interni segue il "Painter's Algorithm":
   * prima lo sfondo, poi gli elementi intermedi, poi il primo piano, poi l'HUD.
   *
   * @param {Player}          player              - stato del personaggio
   * @param {ObstacleManager} obstacleManager     - manager degli ostacoli
   * @param {CoinManager}     coinManager         - manager delle monete
   * @param {number}          score               - punteggio attuale
   * @param {number}          speed               - velocità attuale
   * @param {string}          gameState           - 'start' | 'playing' | 'dead'
   * @param {boolean}         flashRed            - true se mostrare il flash rosso di morte
   * @param {number}          dangerLevel         - 0..1, quanto è imminente il pericolo
   * @param {number}          speedFlashProgress  - 0..1, progresso flash milestone velocità
   * @param {number}          speedLevel          - indice milestone velocità corrente
   * @param {number}          bestScore           - record storico
   */
  render(player, obstacleManager, coinManager, score, speed, gameState, flashRed = false,
         dangerLevel = 0, speedFlashProgress = 0, speedLevel = 0, bestScore = 0,
         dodgeFlash = 0, shakeProgress = 0) {

    // Aggiorniamo il timestamp per effetti animati (pulsazioni, fluttuazioni).
    // performance.now() restituisce i millisecondi dall'avvio della pagina,
    // con precisione sub-millimesimale. È più preciso di Date.now().
    this._now = performance.now();

    // Salva i parametri correnti per i metodi di disegno del personaggio.
    this._dodgeFlash = dodgeFlash;
    this._currentSpeed = speed;

    // Salviamo il conteggio monete per usarlo in _drawGameOver
    // (questa funzione non riceve direttamente coinManager.count)
    this._coinCount = coinManager.count;

    // ── SCREEN SHAKE ─────────────────────────────────────────
    // Quando shakeProgress > 0 (dopo la morte del giocatore), traslatiamo
    // il ctx di un piccolo offset casuale che decresce nel tempo.
    // ctx.save() / ctx.restore() isolano la trasformazione.
    const ctx = this.ctx;
    ctx.save();
    if (shakeProgress > 0) {
      // L'ampiezza decresce esponenzialmente: forte all'inizio, si attenua
      const amplitude = CONFIG.SHAKE_MAX_AMPLITUDE * shakeProgress * shakeProgress;
      const shakeX = (Math.random() * 2 - 1) * amplitude;
      const shakeY = (Math.random() * 2 - 1) * amplitude;
      ctx.translate(shakeX, shakeY);
    }

    // ── ORDINE DI DISEGNO (Painter's Algorithm: dal fondo al primo piano) ──

    // 1. Cielo + edifici statici + stelle (sfondo più lontano)
    this._drawBackground();

    // 2. Elementi parallax L1 (edifici lontani) e L2 (alberi medi)
    //    Disegnati PRIMA della pista: la pista li copre alla base
    this._drawParallaxDepth();

    // 3. Pista (asfalto con linee di scorrimento)
    this._drawTrack();

    // 4. Elementi parallax L3 (erba/cespugli vicini)
    //    Disegnati DOPO la pista: l'erba appare sopra l'asfalto ai bordi
    this._drawParallaxGrassDepth();

    // 5. Zona di pericolo sul suolo (cerchio pulsante sotto gli ostacoli nemici)
    if (gameState === 'playing') {
      this._drawGroundDangerZone(obstacleManager, player);
    }

    // 6. Ostacoli (ordinati per t crescente: i più lontani prima)
    //    Così le macchine lontane vengono coperte da quelle vicine (3D corretto)
    const sorted = obstacleManager.active.slice().sort((a, b) => a.t - b.t);
    for (const obs of sorted) {
      this._drawObstacle(obs);
    }

    // 7. Monete (stesso ordinamento per t)
    const sortedCoins = coinManager.active.slice().sort((a, b) => a.t - b.t);
    for (const coin of sortedCoins) {
      this._drawCoin(coin);
    }

    // 8. Giocatore (in primo piano rispetto agli ostacoli e alle monete)
    this._drawPlayer(player);

    // 9. Effetti pickup "+1" (sopra il giocatore, in primo piano assoluto)
    for (const pickup of coinManager.activePickups) {
      this._drawCoinPickup(pickup);
    }

    // 10. Speed lines (scie di velocità radiali dal punto di fuga)
    if (gameState === 'playing') {
      this._drawSpeedLines(speed);
    }

    // 11. HUD (interfaccia: punteggio, monete, velocità, avviso pericolo)
    this._drawHUD(score, speed, coinManager.count, dangerLevel, speedFlashProgress, speedLevel);

    // 12. Schermate overlay (solo quando il gioco non è in corso)
    if (gameState === 'start') {
      this._drawStartScreen(bestScore);
    } else if (gameState === 'dead') {
      this._drawGameOver(score, bestScore);
    }

    // 13. Flash rosso alla morte (sopra TUTTO, incluse le schermate)
    if (flashRed) {
      this.ctx.fillStyle = 'rgba(220, 30, 50, 0.42)';
      this.ctx.fillRect(0, 0, this.W, this.H);
    }

    // 14. Flash bianco ai milestone di velocità (feedback di progressione)
    if (speedFlashProgress > 0) {
      // L'alpha segue una curva che parte da 0, cresce al massimo a metà e poi ridiscende.
      // speedFlashProgress * (1 - speedFlashProgress) dà una parabola: max a progress=0.5
      // Moltiplicato per 4 porta il massimo a 1.0, poi per 0.30 per attenuarlo.
      const alpha = speedFlashProgress * (1 - speedFlashProgress) * 4 * 0.30;
      // Gradiente orizzontale: bianco ai lati, trasparente al centro.
      // Così lo "schermo lampeggia" ai bordi senza coprire la visuale centrale.
      const grad  = this.ctx.createLinearGradient(0, 0, this.W, 0);
      grad.addColorStop(0,   `rgba(255,255,255,${alpha})`);
      grad.addColorStop(0.3, 'rgba(255,255,255,0)');
      grad.addColorStop(0.7, 'rgba(255,255,255,0)');
      grad.addColorStop(1,   `rgba(255,255,255,${alpha})`);
      this.ctx.fillStyle = grad;
      this.ctx.fillRect(0, 0, this.W, this.H);
    }

    // Ripristina il ctx dopo la screen shake (annulla il translate)
    ctx.restore();
  }

  // ── SFONDO ────────────────────────────────────────────────

  /**
   * Disegna il cielo (gradiente), gli edifici statici dello skyline e le stelle.
   * Questo è il "fondo" del canvas: viene disegnato per primo e viene
   * coperto da tutto ciò che viene disegnato dopo.
   */
  _drawBackground() {
    const ctx = this.ctx;

    // Cielo: gradiente verticale dall'alto (blu quasi nero) all'orizzonte (viola scuro).
    // createLinearGradient(x0,y0, x1,y1) definisce la direzione del gradiente.
    // Qui va dall'alto (0,0) all'orizzonte (0, vpY).
    const skyGrad = ctx.createLinearGradient(0, 0, 0, this.vpY);
    skyGrad.addColorStop(0, CONFIG.COLORS.SKY_TOP);     // colore in cima
    skyGrad.addColorStop(1, CONFIG.COLORS.SKY_BOTTOM);  // colore all'orizzonte
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.W, this.vpY);  // riempi solo la parte "cielo" del canvas

    // Zona sotto l'orizzonte: sfondo dell'asfalto (verrà quasi tutto coperto dalla pista)
    ctx.fillStyle = CONFIG.COLORS.TRACK_FAR;
    ctx.fillRect(0, this.vpY, this.W, this.H - this.vpY);

    // Disegna le stelle nel cielo (piccoli puntini bianchi)
    this._drawStars();
    // Disegna gli edifici dello skyline (silhouette statiche)
    this._drawBuildings();
  }

  /**
   * Disegna i puntini-stella nel cielo.
   * Le stelle sono dati generati una volta sola nel costruttore (_generateStars)
   * e non si muovono mai: sono fisse come vere stelle distantissime.
   */
  _drawStars() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (const s of this._stars) {
      ctx.beginPath();
      // arc(x, y, raggio, angolo_inizio, angolo_fine): disegna un cerchio
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * Disegna gli edifici statici dello skyline in secondo piano.
   * Questi edifici sono a posizione fissa e non si muovono (non hanno il parametro t).
   * Sono generati una volta sola da _generateBuildings() nel costruttore.
   *
   * Ogni edificio ha: posizione, dimensione, colore, finestre (pre-calcolate)
   * e opzionalmente un'insegna neon colorata.
   */
  _drawBuildings() {
    const ctx = this.ctx;

    for (const b of this._buildings) {
      // Facciata principale dell'edificio
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, this.vpY - b.h, b.w, b.h);

      // Bordo superiore: un sottile rettangolo più chiaro per dare l'idea del tetto
      ctx.fillStyle = b.edgeColor;
      ctx.fillRect(b.x, this.vpY - b.h, b.w, 3);

      // Finestre: piccoli rettangoli gialli (illuminati) o scuri (spenti)
      // I dati delle finestre sono pre-calcolati in _generateBuildings() per
      // evitare Math.random() durante il rendering (sarebbe diverso ogni frame!)
      for (const win of b.windows) {
        ctx.fillStyle = win.lit
          ? `rgba(255, 240, 160, ${win.brightness})`  // finestra accesa: giallo caldo
          : 'rgba(20, 20, 50, 0.8)';                  // finestra spenta: blu scuro
        ctx.fillRect(
          b.x + win.col * win.stepX + 3,
          (this.vpY - b.h) + win.row * win.stepY + 6,
          win.w,
          win.h
        );
      }

      // Insegna neon opzionale: una striscia colorata a bassa opacità + glow
      if (b.neon) {
        // Insegna principale
        ctx.globalAlpha = 0.75;  // 75% opacità
        ctx.fillStyle   = b.neon.color;
        ctx.fillRect(
          b.x + b.neon.rx,
          this.vpY - b.h + b.neon.ry,
          b.neon.w,
          b.neon.h
        );

        // Effetto "glow" (bagliore): stessa forma ma più grande e quasi trasparente.
        // Sovrapponendo rettangoli sempre più grandi e sempre più trasparenti dello
        // stesso colore, si crea l'illusione di luce che si diffonde.
        ctx.globalAlpha = 0.20;
        ctx.fillRect(
          b.x + b.neon.rx - 3,
          this.vpY - b.h + b.neon.ry - 3,
          b.neon.w + 6,
          b.neon.h + 6
        );
        // IMPORTANTE: ripristinare globalAlpha a 1 dopo averlo cambiato,
        // altrimenti tutti i disegni successivi sarebbero parzialmente trasparenti!
        ctx.globalAlpha = 1;
      }
    }
  }

  // ── PARALLAX DEPTH-BASED ──────────────────────────────────

  /**
   * Disegna gli elementi parallax Layer 1 (edifici lontani) e Layer 2 (alberi medi).
   * Questi elementi appaiono oltre il bordo della strada, ai lati.
   * Vengono disegnati PRIMA della pista così la pista li copre alla base
   * (non si "sovrappongono" sull'asfalto in modo strano).
   *
   * L'ordinamento per t (crescente) garantisce che gli elementi più lontani
   * (t piccolo) vengano disegnati prima degli elementi più vicini (t grande),
   * così i più vicini "coprono" correttamente i più lontani.
   */
  _drawParallaxDepth() {
    const elements = this._parallaxElements
      .filter(el => el.layer === 1 || el.layer === 2)
      .sort((a, b) => a.t - b.t);  // ordine: dal più lontano al più vicino

    for (const el of elements) {
      if (el.t < 0.02) continue;  // troppo piccolo per essere visibile: saltiamo

      // Calcoliamo la posizione schermo usando la proiezione prospettica
      const pos = this.project(el.worldX, el.t);

      // Se l'elemento finisce sopra l'orizzonte (non dovrebbe succedere,
      // ma è un controllo di sicurezza) lo saltiamo
      if (pos.y < this.vpY) continue;

      if (el.layer === 1) {
        this._drawParallaxBuilding(el, pos);
      } else {
        this._drawParallaxTree(el, pos);
      }
    }
  }

  /**
   * Disegna gli elementi Layer 3 (erba/cespugli vicini ai bordi della strada).
   * Chiamato DOPO _drawTrack() così l'erba appare sopra l'asfalto, non sotto.
   * Questo dà l'effetto visivo corretto di erba che cresce ai bordi della carreggiata.
   */
  _drawParallaxGrassDepth() {
    const elements = this._parallaxElements
      .filter(el => el.layer === 3)
      .sort((a, b) => a.t - b.t);

    for (const el of elements) {
      if (el.t < 0.05) continue;

      const pos = this.project(el.worldX, el.t);

      if (pos.y < this.vpY) continue;

      this._drawParallaxGrassTuft(el, pos);
    }
  }

  /**
   * Disegna un singolo edificio del parallax in prospettiva.
   * È una silhouette scura con finestre pre-calcolate.
   * Le dimensioni vengono scalate con t: più t è grande, più l'edificio è grande
   * (simula la prospettiva: gli edifici vicini sembrano più grandi).
   *
   * @param {object} el  - dati dell'elemento parallax (generati in _initParallaxElements)
   * @param {{x,y}} pos  - coordinate schermo del punto al suolo (da project())
   */
  _drawParallaxBuilding(el, pos) {
    const ctx = this.ctx;

    // Le dimensioni si scalano con t: a t=1 sono piene, a t=0.5 sono la metà
    const w = el.baseW * el.t;
    const h = el.baseH * el.t;

    if (w < 3) return;  // troppo piccolo per essere visibile: non disegniamo

    const bx = pos.x - w / 2;  // bordo sinistro dell'edificio
    const by = pos.y - h;      // bordo superiore (l'edificio "sale" verso il cielo)

    // Corpo dell'edificio (rettangolo pieno scuro)
    ctx.fillStyle = el.color;
    ctx.fillRect(bx, by, w, h);

    // Bordo superiore leggermente più chiaro (simula il bordo del tetto)
    ctx.fillStyle = el.roofColor;
    // Math.max(1, ...) garantisce che il bordo sia almeno 1px, anche per edifici piccoli
    ctx.fillRect(bx, by, w, Math.max(1, 2 * el.t));

    // Finestre: piccoli rettangoli luminosi (pre-calcolati, non ricalcolati ogni frame)
    // Vengono scalate con t per mantenere la prospettiva corretta
    for (const win of el.windows) {
      if (!win.lit) continue;  // salta le finestre spente (trasparenza non necessaria)
      const wx = bx + win.rx * el.t;
      const wy = by + win.ry * el.t;
      const ww = win.w * el.t;
      const wh = win.h * el.t;
      if (ww < 1 || wh < 1) continue;  // finestra troppo piccola: non visibile
      // La luminosità si attenua a distanza (t piccolo) con "Math.min(1, el.t * 2)"
      ctx.fillStyle = `rgba(255, 240, 160, ${win.brightness * Math.min(1, el.t * 2)})`;
      ctx.fillRect(wx, wy, ww, wh);
    }
  }

  /**
   * Disegna un singolo albero del parallax in prospettiva.
   * Struttura: tronco rettangolare marrone + chioma arrotondata verde scuro.
   * Anche qui tutto si scala con t.
   *
   * ctx.roundRect() è un metodo moderno del Canvas API che disegna rettangoli
   * con angoli arrotondati. I parametri degli angoli sono:
   *   roundRect(x, y, w, h, [r_top_left, r_top_right, r_bottom_right, r_bottom_left])
   * Se si passa un solo valore, lo usa per tutti e 4 gli angoli.
   *
   * @param {object} el  - dati dell'elemento parallax
   * @param {{x,y}} pos  - coordinate schermo del punto al suolo
   */
  _drawParallaxTree(el, pos) {
    const ctx = this.ctx;

    // Scale tutte le dimensioni con t (prospettiva)
    const crownW  = el.baseCrownW  * el.t;  // larghezza chioma
    const crownH  = el.baseCrownH  * el.t;  // altezza chioma
    const trunkW  = el.baseTrunkW  * el.t;  // larghezza tronco
    const trunkH  = el.baseTrunkH  * el.t;  // altezza tronco

    if (crownW < 2) return;  // albero troppo lontano: non visibile

    const cx = pos.x;       // centro orizzontale dell'albero
    const groundY = pos.y;  // Y del suolo dove "cresce" l'albero

    // Tronco: stretto rettangolo marrone scuro che scende nel terreno
    ctx.fillStyle = el.trunkColor;
    ctx.fillRect(
      cx - trunkW / 2,
      groundY - trunkH,
      trunkW,
      trunkH + 4 * el.t  // il tronco scende leggermente sotto il suolo
                          // per una connessione visiva più naturale con il terreno
    );

    // Chioma principale: rettangolo arrotondato verde scuro
    const crownY = groundY - trunkH - crownH * 0.72;
    ctx.fillStyle = el.crownColor;
    ctx.beginPath();
    // roundRect: angoli superiori arrotondati (crownW*0.50), angoli inferiori quasi dritti (4*t)
    // Questo dà la forma classica di una chioma d'albero: larga e arrotondata in cima,
    // più diritta alla base dove incontra il tronco
    ctx.roundRect(
      cx - crownW / 2,
      crownY,
      crownW,
      crownH * 0.72,
      [crownW * 0.50, crownW * 0.50, 4 * el.t, 4 * el.t]
    );
    ctx.fill();

    // Parte superiore della chioma: più stretta e più arrotondata per la forma a "punta"
    const topW = crownW * 0.65;
    ctx.beginPath();
    ctx.roundRect(
      cx - topW / 2,
      crownY - crownH * 0.38,
      topW,
      crownH * 0.45,
      topW * 0.50  // completamente arrotondato (cerchio quasi perfetto)
    );
    ctx.fill();
  }

  /**
   * Disegna un ciuffo d'erba/cespuglio parallax vicino al bordo della strada.
   * Forma: tre "punte" triangolari che emergono dal suolo, scalate con t.
   *
   * @param {object} el  - dati dell'elemento parallax
   * @param {{x,y}} pos  - coordinate schermo del punto al suolo
   */
  _drawParallaxGrassTuft(el, pos) {
    const ctx = this.ctx;

    const w = el.baseW * el.t;  // larghezza del ciuffo
    const h = el.baseH * el.t;  // altezza del ciuffo

    if (w < 1.5) return;  // troppo piccolo: invisibile

    const cx = pos.x;
    const gy = pos.y;  // Y del suolo

    // Striscia di base: connette il ciuffo al terreno in modo più naturale
    ctx.fillStyle = el.baseColor;
    ctx.fillRect(cx - w / 2, gy, w, Math.max(1, 4 * el.t));

    // Tre punte d'erba triangolari: una a sinistra, una centrale (più alta), una a destra
    ctx.fillStyle = el.color;
    ctx.beginPath();

    const lx = cx - w / 2;  // bordo sinistro del ciuffo

    // Punta sinistra (altezza 75% rispetto al massimo)
    ctx.moveTo(lx,              gy);
    ctx.lineTo(lx + w * 0.22,  gy - h * 0.75);  // cima della punta sinistra
    ctx.lineTo(lx + w * 0.40,  gy);              // torna al suolo

    // Punta centrale (la più alta: 100%)
    ctx.moveTo(lx + w * 0.30,  gy);
    ctx.lineTo(lx + w * 0.50,  gy - h);          // cima della punta centrale
    ctx.lineTo(lx + w * 0.70,  gy);              // torna al suolo

    // Punta destra (altezza 80%)
    ctx.moveTo(lx + w * 0.60,  gy);
    ctx.lineTo(lx + w * 0.78,  gy - h * 0.80);  // cima della punta destra
    ctx.lineTo(lx + w,         gy);              // torna al suolo

    ctx.fill();
  }

  // ── CARREGGIATA ───────────────────────────────────────────

  /**
   * Disegna la pista: asfalto, bordi e linee.
   * Chiama metodi più specifici in ordine logico.
   */
  _drawTrack() {
    // 1. Superficie dell'asfalto (triangolo prospettico)
    this._drawTrackSurface();
    // 2. Strisce gialle laterali (bordi della carreggiata)
    this._drawPerspectiveLine(-2.1, 'rgba(230, 190, 40, 0.55)', 2.5);
    this._drawPerspectiveLine( 2.1, 'rgba(230, 190, 40, 0.55)', 2.5);
    // 3. Linee tratteggiate SCROLLANTI tra le corsie — rinforzano il senso 3D di moto
    this._drawScrollingDashedLane(-1.0, 'rgba(200,200,220,0.45)');
    this._drawScrollingDashedLane( 1.0, 'rgba(200,200,220,0.45)');
    // 4. Linee orizzontali scorrenti (creano l'illusione di movimento in avanti)
    this._drawScrollingLines();
  }

  /**
   * Disegna la superficie dell'asfalto come un triangolo prospettico.
   * Il vertice è al punto di fuga, la base è in fondo allo schermo.
   * Un gradiente verticale scurisce l'asfalto in lontananza.
   */
  _drawTrackSurface() {
    const ctx   = this.ctx;
    // Proiettiamo i bordi della pista a livello del giocatore (t=1)
    const left  = this.project(-2.1, 1);
    const right = this.project( 2.1, 1);

    // Disegniamo un triangolo: vertice al punto di fuga, base in fondo
    ctx.beginPath();
    ctx.moveTo(this.vpX,  this.vpY);  // vertice: punto di fuga (in alto al centro)
    ctx.lineTo(left.x,   this.H);    // angolo in basso a sinistra
    ctx.lineTo(right.x,  this.H);    // angolo in basso a destra
    ctx.closePath();                  // chiude il percorso (torna al vertice)

    // Gradiente verticale: più scuro in lontananza, più chiaro vicino al giocatore
    const grad = ctx.createLinearGradient(0, this.vpY, 0, this.H);
    grad.addColorStop(0, CONFIG.COLORS.TRACK_FAR);   // scuro all'orizzonte
    grad.addColorStop(1, CONFIG.COLORS.TRACK_NEAR);  // più chiaro vicino al giocatore
    ctx.fillStyle = grad;
    ctx.fill();
  }

  /**
   * Disegna una linea continua che parte dal punto di fuga e arriva in fondo al canvas.
   * Usata per i bordi laterali della carreggiata.
   *
   * @param {number} worldX    - posizione laterale della linea (es. -2.1 = bordo sinistro)
   * @param {string} color     - colore della linea
   * @param {number} lineWidth - spessore della linea in pixel
   */
  _drawPerspectiveLine(worldX, color, lineWidth = 1) {
    const ctx    = this.ctx;
    // Il punto in fondo alla linea (a t=1, livello giocatore, che corrisponde al fondo canvas)
    const bottom = this.project(worldX, 1);

    ctx.beginPath();
    ctx.moveTo(this.vpX,    this.vpY);  // inizia al punto di fuga (in alto)
    ctx.lineTo(bottom.x,    this.H);    // arriva in fondo al canvas
    ctx.strokeStyle = color;
    ctx.lineWidth   = lineWidth;
    ctx.stroke();
  }

  /**
   * Disegna una linea tratteggiata in prospettiva tra le corsie.
   * I trattini vicini al giocatore sono più spessi e grandi di quelli lontani:
   * questo rispetta la prospettiva e dà un senso di profondità realistico.
   * (Nella realtà, le linee sull'asfalto sembrano più grandi quando ti sono vicine.)
   *
   * @param {number} worldX - posizione laterale del separatore di corsia (es. -1.0)
   * @param {string} color  - colore della linea tratteggiata
   */
  _drawDashedPerspectiveLine(worldX, color) {
    const ctx   = this.ctx;
    const STEPS = 12;  // quanti "segmenti" compongono la linea tratteggiata

    // Alternando segmenti visibili e spazi vuoti (i += 2) creiamo il tratteggio
    for (let i = 0; i < STEPS; i += 2) {
      // t0 e t1 sono i valori di profondità all'inizio e alla fine del trattino
      const t0 = 0.05 + (i       / STEPS) * 0.95;
      const t1 = 0.05 + ((i + 1) / STEPS) * 0.95;

      // Proiettiamo entrambi i punti sullo schermo
      const p0 = this.project(worldX, t0);
      const p1 = this.project(worldX, t1);

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = color;
      ctx.lineWidth   = t1 * 2.5;  // più spesso vicino al giocatore (t1 grande)
      ctx.stroke();
    }
  }

  /**
   * Disegna linee orizzontali trasversali che scorrono dall'orizzonte verso il basso.
   * Creano l'illusione visiva di avanzare sulla strada.
   *
   * scrollOffset (aggiornato da updateScroll()) fa "scivolare" queste linee verso
   * il basso. Quando una linea esce dal basso, un'altra entra dall'orizzonte:
   * effetto di loop continuo e infinito.
   */
  /**
   * Disegna linee tratteggiate SCROLLANTI lungo la divisione tra corsie.
   * A differenza di _drawDashedPerspectiveLine (che ha trattini fissi),
   * queste si spostano verso il giocatore usando scrollOffset, creando
   * un forte cue di moto prospettico che aiuta la lettura della profondità.
   *
   * Ogni trattino ha spessore e opacità che crescono con t (prospettiva).
   *
   * @param {number} worldX - posizione laterale del separatore (-1.0 o +1.0)
   * @param {string} color  - colore base della linea (rgba)
   */
  _drawScrollingDashedLane(worldX, color) {
    const ctx    = this.ctx;
    // Usiamo 16 segmenti per una buona risoluzione della linea tratteggiata
    const STEPS  = 16;
    // Il tratteggio alterna: STEPS/2 trattini visibili, STEPS/2 vuoti.
    // scrollOffset fa scorrere il pattern verso di noi.

    for (let i = 0; i < STEPS; i++) {
      // fraction indica dove si trova questo segmento nel ciclo [0,1)
      // Lo scrollOffset sposta tutti i segmenti verso il giocatore ogni frame
      const fraction = ((i / STEPS) + this.scrollOffset * 2) % 1;

      // Solo i segmenti "pari" sono visibili (alternanza tratteggio)
      if (Math.floor(fraction * STEPS) % 2 !== 0) continue;

      // Converti fraction in t: t=0.05 (orizzonte) a t=0.98 (giocatore)
      const t0 = 0.05 + fraction * 0.93;
      const t1 = 0.05 + Math.min(0.99, (fraction + 1 / STEPS) * 0.93);

      if (t1 <= t0) continue;

      const p0 = this.project(worldX, t0);
      const p1 = this.project(worldX, t1);

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = color;
      // Spessore e opacità crescono con t: visibile vicino, sottile lontano
      ctx.lineWidth   = t1 * 3.0;
      ctx.globalAlpha = t1 * 0.90;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  _drawScrollingLines() {
    const ctx   = this.ctx;
    const COUNT = CONFIG.TRACK_LINE_COUNT;

    for (let i = 0; i < COUNT; i++) {
      // La posizione di ogni linea dipende dall'indice i e da scrollOffset.
      // "% 1" mantiene fraction nell'intervallo [0,1) (modulo 1, come un orologio)
      const fraction = ((i / COUNT) + this.scrollOffset) % 1;
      // Convertiamo in un valore di profondità t: da 0.06 (orizzonte) a 0.97 (giocatore)
      const t = 0.06 + fraction * 0.91;

      // La linea si estende tra i bordi interni della pista (worldX ±1.8)
      const left  = this.project(-1.8, t);
      const right = this.project( 1.8, t);

      ctx.beginPath();
      ctx.moveTo(left.x,  left.y);
      ctx.lineTo(right.x, right.y);

      // L'opacità cresce con t: le linee lontane sono quasi invisibili,
      // quelle vicine sono più chiare (effetto prospettico realistico)
      ctx.strokeStyle = `rgba(255, 255, 255, ${t * 0.13})`;
      // Lo spessore cresce con t (stesso motivo: prospettiva)
      ctx.lineWidth   = t * 2.2;
      ctx.stroke();
    }
  }

  // ── SPEED LINES (scie di velocità radiali) ────────────────

  /**
   * Disegna linee radiali dal punto di fuga verso l'esterno per comunicare
   * la sensazione di alta velocità. L'intensità scala con la velocità corrente.
   *
   * Ogni linea ha un angolo casuale ma stabile (basato su un seed interno)
   * e una lunghezza che dipende dalla velocità normalizzata.
   *
   * @param {number} speed - velocità corrente del gioco
   */
  _drawSpeedLines(speed) {
    // Calcola l'intensità normalizzata: 0 sotto la soglia, 1 alla velocità massima
    const minS = CONFIG.SPEED_LINE_MIN_SPEED;
    const maxS = CONFIG.SPEED_LINE_MAX_SPEED;
    const intensity = Math.max(0, Math.min(1, (speed - minS) / (maxS - minS)));

    if (intensity <= 0) return;

    const ctx    = this.ctx;
    const vpX    = this.vpX;
    const vpY    = this.vpY;
    const count  = CONFIG.SPEED_LINE_COUNT;
    const maxLen = CONFIG.SPEED_LINE_MAX_LENGTH;

    // Ogni linea: angolo distribuito uniformemente + piccolo offset temporale
    // Il seed time crea movimento: le linee "scorrono" verso l'esterno nel tempo.
    const timeOffset = (this._now * 0.0004 * speed) % 1;

    ctx.save();
    for (let i = 0; i < count; i++) {
      // Angolo base fisso, poi offset temporale per creare il movimento
      const angle   = ((i / count) + timeOffset) % 1 * Math.PI * 2;
      // Lunghezza varia leggermente per ogni linea (effetto più naturale)
      const lenFrac = 0.4 + 0.6 * ((Math.sin(i * 2.3 + this._now * 0.0003) * 0.5 + 0.5));
      const len     = maxLen * intensity * lenFrac;

      if (len < 8) continue;

      // La linea parte dall'orizzonte (punto di fuga) e va verso l'esterno
      const startDist = 20 + lenFrac * 20;  // piccolo offset dall'origine
      const x1 = vpX + Math.cos(angle) * startDist;
      const y1 = vpY + Math.sin(angle) * startDist;
      const x2 = vpX + Math.cos(angle) * (startDist + len);
      const y2 = vpY + Math.sin(angle) * (startDist + len);

      // Alpha: più opaco vicino all'origine, trasparente verso la punta
      const lineAlpha = intensity * 0.28 * lenFrac;

      // Gradiente lungo la linea: opaco all'origine, trasparente alla punta
      const grad = ctx.createLinearGradient(x1, y1, x2, y2);
      grad.addColorStop(0, `rgba(200, 220, 255, ${lineAlpha})`);
      grad.addColorStop(1, 'rgba(200, 220, 255, 0)');

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(0.5, 1.5 * intensity * lenFrac);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ── INDICATORE ZONA DI PERICOLO A TERRA ──────────────────

  /**
   * Disegna un'ellisse pulsante sotto gli ostacoli in avvicinamento nella stessa corsia.
   * Questo segnala visivamente al giocatore che deve prepararsi a saltare o cambiare corsia.
   *
   * L'ellisse inizia piccola e trasparente quando l'ostacolo è ancora lontano (t=0.50)
   * e diventa più intensa e pulsante man mano che si avvicina.
   *
   * @param {ObstacleManager} obstacleManager
   * @param {Player} player
   */
  _drawGroundDangerZone(obstacleManager, player) {
    const ctx = this.ctx;

    for (const obs of obstacleManager.active) {
      // Considera solo gli ostacoli nella zona di allerta
      if (obs.t < CONFIG.DANGER_RING_START_T || obs.t > 1.10) continue;

      // Considera solo gli ostacoli nella stessa corsia del giocatore (o quasi)
      const distX = Math.abs(obs.worldX - player.worldX);
      if (distX > 0.70) continue;

      // intensity va da 0 (inizio allerta) a 1 (impatto imminente)
      const intensity = Math.min(1, (obs.t - CONFIG.DANGER_RING_START_T) / (1.0 - CONFIG.DANGER_RING_START_T));

      // L'ellisse "pulsa": Math.sin() crea un'oscillazione sinusoidale.
      // pulseHz è la frequenza di pulsazione: più l'ostacolo è vicino, più pulsa veloce.
      const pulseHz   = 2 + intensity * 3;
      // pulse va da 0.65 a 1.0: il fattore moltiplicatore dell'alpha
      const pulse     = 0.65 + 0.35 * Math.sin(this._now * 0.001 * pulseHz * Math.PI * 2);

      const pos = this.project(obs.worldX, obs.t);

      // Il colore va dall'arancione (pericolo lieve) al rosso intenso (impatto imminente)
      const r = Math.floor(255);
      const g = Math.floor(80 - intensity * 70);  // verde diminuisce con intensity
      const alpha = intensity * pulse * 0.22;

      // Dimensioni dell'ellisse diverse per macchine e birilli
      const zoneW = obs.type === 'cone'
        ? CONFIG.CONE_BASE_WIDTH  * obs.t * 1.20
        : CONFIG.OBS_BASE_WIDTH   * obs.t * 0.80;
      const zoneH = obs.type === 'cone' ? 10 * obs.t : 18 * obs.t;

      // Ellisse riempita (glow sottile)
      ctx.fillStyle = `rgba(${r},${g},20,${alpha})`;
      ctx.beginPath();
      // ellipse(cx, cy, radiusX, radiusY, rotation, startAngle, endAngle)
      ctx.ellipse(pos.x, pos.y + 6, zoneW, zoneH, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bordo dell'ellisse (più visibile dell'interno)
      ctx.strokeStyle = `rgba(${r},${g},20,${intensity * pulse * 0.50})`;
      ctx.lineWidth   = 1.5;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 6, zoneW, zoneH, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // ── OSTACOLI ─────────────────────────────────────────────

  /**
   * Dispatcher: decide se disegnare una macchina o un birillo in base al tipo.
   *
   * @param {Obstacle} obs
   */
  _drawObstacle(obs) {
    if (obs.type === 'cone') {
      this._drawCone(obs);
    } else {
      this._drawCar(obs);
    }
  }

  // ── MACCHINE ──────────────────────────────────────────────

  /**
   * Disegna una macchina in prospettiva.
   * La macchina è composta da diversi elementi sovrapposti:
   *   1. Ombra ellittica sul suolo
   *   2. Anello di pericolo pulsante (se l'ostacolo è nella zona allerta)
   *   3. Linea verticale di riferimento (aiuta la lettura spaziale)
   *   4. Tettuccio
   *   5. Carrozzeria
   *   6. Parabrezza e finestrini
   *   7. Fari con glow
   *   8. Ruote
   *
   * Tutte le dimensioni sono calcolate come frazioni di w e h (largezza e altezza),
   * che a loro volta si scalano con obs.t. Così la macchina è proporzionata
   * a qualsiasi distanza.
   *
   * @param {Obstacle} obs
   */
  _drawCar(obs) {
    const ctx = this.ctx;
    // Calcoliamo la posizione schermo del punto al suolo sotto la macchina
    const pos = this.project(obs.worldX, obs.t);

    // Dimensioni scalate con t (prospettiva)
    const w = CONFIG.OBS_BASE_WIDTH  * obs.t;
    const h = CONFIG.OBS_BASE_HEIGHT * obs.t;

    if (w < 5) return;  // macchina troppo lontana: non visibile

    // ── DEPTH FOG: opacità basata sulla distanza ──
    // Gli oggetti lontani (t piccolo) sono semi-trasparenti → effetto nebbia.
    // FOG_MIN (0.30) + (1 - 0.30) * t → a t=1 è completamente opaco.
    const fogAlpha = CONFIG.FOG_MIN + (1 - CONFIG.FOG_MIN) * obs.t;

    ctx.save();
    ctx.globalAlpha = fogAlpha;

    // ── DEPTH COLOR: colore desaturato in lontananza ──
    // Il colore della carrozzeria viene interpolato verso il grigio di profondità.
    // blendFactor = 1 - t → a t=0 massima desaturazione, a t=1 nessuna.
    const blendFactor = (1 - obs.t) * CONFIG.DEPTH_BLEND_STRENGTH;
    const carColor    = this._blendHexToHex(obs.color, CONFIG.DEPTH_BLEND_COLOR, blendFactor);
    const carRoof     = this._blendHexToHex(obs.roofColor, CONFIG.DEPTH_BLEND_COLOR, blendFactor);

    // x,y = angolo superiore sinistro della carrozzeria
    const x = pos.x - w / 2;
    const y = pos.y - h;

    // Tettuccio: più stretto e più alto della carrozzeria
    const roofH   = h * 0.55;
    const roofW   = w * 0.66;
    const roofX   = x + w * 0.17;
    const roofY   = y - roofH;
    const wheelR  = h * 0.27;  // raggio delle ruote

    // Raggio di arrotondamento degli angoli (roundRect): cresce con t
    const r = Math.max(2, 3 * obs.t);

    // ── 1. Ombra sul suolo ──
    // L'ombra si scala con t: piccola e quasi invisibile in lontananza.
    const shadowAlpha = 0.50 * obs.t;
    ctx.fillStyle = `rgba(0,0,0,${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 4, w * 0.62, wheelR * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();

    // ── 2. Anello di pericolo pulsante ──
    // Appare quando la macchina è nella zona di allerta (DANGER_RING_START_T).
    // dangerFactor va da 0 (appena iniziata la zona) a 1 (impatto imminente).
    const dangerFactor = Math.max(0, Math.min(1,
      (obs.t - CONFIG.DANGER_RING_START_T) / (1.0 - CONFIG.DANGER_RING_START_T)
    ));
    if (dangerFactor > 0) {
      // Pulsazione: l'anello lampeggia più velocemente man mano che ci si avvicina
      const pulseHz  = 2 + dangerFactor * 4;
      const pulse    = 0.60 + 0.40 * Math.sin((this._now ?? 0) * 0.001 * pulseHz * Math.PI * 2);
      const ringAlpha = dangerFactor * pulse * 0.75;

      // Anello rosso-arancione principale
      ctx.strokeStyle = `rgba(255, 60, 20, ${ringAlpha})`;
      ctx.lineWidth = Math.max(1.5, 4 * dangerFactor * obs.t);
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 4, w * 0.62, wheelR * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Secondo anello esterno (appare solo quando il pericolo è molto alto)
      if (dangerFactor > 0.45) {
        ctx.strokeStyle = `rgba(255, 120, 0, ${(dangerFactor - 0.45) * pulse * 0.45})`;
        ctx.lineWidth   = 1;
        ctx.beginPath();
        ctx.ellipse(pos.x, pos.y + 4, w * 0.80, wheelR * 0.95, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // ── 3. Linea verticale di riferimento ──
    // Una sottile linea che connette il fondo della macchina al suo centro visivo.
    // Aiuta l'occhio a capire in quale corsia si trova la macchina.
    ctx.strokeStyle = `rgba(0,0,0,${0.18 * obs.t})`;
    ctx.lineWidth = 1.5 * obs.t;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);  // punto al suolo
    ctx.lineTo(pos.x, y);      // tetto della carrozzeria
    ctx.stroke();

    // ── 4. Tettuccio ──
    ctx.fillStyle = carRoof;  // versione schiarita + depth-blended
    ctx.beginPath();
    // roundRect con angoli superiori arrotondati, inferiori quasi dritti
    ctx.roundRect(roofX, roofY, roofW, roofH + h * 0.08, [r, r, 0, 0]);
    ctx.fill();

    // ── 5. Carrozzeria ──
    ctx.fillStyle = carColor;  // depth-blended: desaturato in lontananza
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();

    // ── 6. Parabrezza ──
    ctx.fillStyle = 'rgba(175, 225, 255, 0.65)';  // azzurro trasparente (vetro)
    ctx.beginPath();
    ctx.roundRect(
      x + w * 0.12,
      y - roofH + roofH * 0.15,
      w * 0.76,
      roofH * 0.78,
      Math.max(1, 2 * obs.t)
    );
    ctx.fill();

    // Finestrini laterali (più piccoli e più scuri del parabrezza)
    ctx.fillStyle = 'rgba(140, 205, 255, 0.45)';
    ctx.fillRect(x + w * 0.03,  y + h * 0.06, w * 0.14, h * 0.42);
    ctx.fillRect(x + w * 0.83,  y + h * 0.06, w * 0.14, h * 0.42);

    // ── 7. Fari anteriori + glow ──
    // I fari sono rettangoli giallo pallido
    ctx.fillStyle = '#fffde8';
    ctx.beginPath();
    ctx.roundRect(x + w * 0.06,  y + h * 0.55, w * 0.16, h * 0.28, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + w * 0.78,  y + h * 0.55, w * 0.16, h * 0.28, 2);
    ctx.fill();

    // Glow dei fari: un cerchio semitrasparente giallo intorno a ogni faro.
    // Disegnare un cerchio grande e quasi trasparente crea l'effetto di luce diffusa.
    const glowA = Math.min(0.45, obs.t * 0.40);  // glow più intenso quando vicino
    ctx.fillStyle = `rgba(255, 248, 200, ${glowA})`;
    ctx.beginPath();
    ctx.arc(x + w * 0.14, y + h * 0.69, w * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w * 0.86, y + h * 0.69, w * 0.11, 0, Math.PI * 2);
    ctx.fill();

    // ── 8. Ruote ──
    // Cerchi neri pieni (la gomma)
    ctx.fillStyle = '#111122';
    ctx.beginPath();
    ctx.arc(x + w * 0.22, pos.y, wheelR, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w * 0.78, pos.y, wheelR, 0, Math.PI * 2);
    ctx.fill();

    // Cerchi grigio-blu (il cerchione): disegnati come stroke (solo contorno)
    // sopra le ruote nere. lineWidth spessa → diventa un cerchio con un "buco" visivo
    ctx.strokeStyle = '#444455';
    ctx.lineWidth   = wheelR * 0.44;
    ctx.beginPath();
    ctx.arc(x + w * 0.22, pos.y, wheelR * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w * 0.78, pos.y, wheelR * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    // Ripristina globalAlpha (depth fog) e trasformazioni
    ctx.restore();
  }

  // ── BIRILLI (TRAFFIC CONES) ───────────────────────────────

  /**
   * Disegna un birillo da cantiere in prospettiva.
   * Il birillo è composto da:
   *   1. Ombra ellittica
   *   2. Anello di pericolo pulsante
   *   3. Base piatta scura
   *   4. Corpo conico (trapezio arancione)
   *   5. Strisce bianche riflettenti
   *   6. Punta arrotondata con highlight
   *
   * Il corpo è un TRAPEZIO (non un triangolo): largo in basso e stretto in cima,
   * disegnato come un percorso a 4 punti con ctx.lineTo().
   *
   * @param {Obstacle} obs
   */
  _drawCone(obs) {
    const ctx = this.ctx;
    const pos = this.project(obs.worldX, obs.t);

    const w = CONFIG.CONE_BASE_WIDTH  * obs.t;  // larghezza (scalata con t)
    const h = CONFIG.CONE_BASE_HEIGHT * obs.t;  // altezza (scalata con t)

    if (w < 3) return;

    const cx = pos.x;
    const groundY = pos.y;

    // ── DEPTH FOG + COLOR BLEND ──
    const fogAlpha    = CONFIG.FOG_MIN + (1 - CONFIG.FOG_MIN) * obs.t;
    const blendFactor = (1 - obs.t) * CONFIG.DEPTH_BLEND_STRENGTH;
    const coneColor   = this._blendHexToHex(obs.color, CONFIG.DEPTH_BLEND_COLOR, blendFactor);

    ctx.save();
    ctx.globalAlpha = fogAlpha;

    // ── 1. Ombra ── (scalata con t per renderla invisibile in lontananza)
    const shadowAlpha = 0.40 * obs.t;
    ctx.fillStyle = `rgba(0,0,0,${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 3, w * 0.70, w * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // ── 2. Anello di pericolo ── (stessa logica della macchina)
    const dangerFactor = Math.max(0, Math.min(1,
      (obs.t - CONFIG.DANGER_RING_START_T) / (1.0 - CONFIG.DANGER_RING_START_T)
    ));
    if (dangerFactor > 0) {
      const pulseHz   = 2 + dangerFactor * 4;
      const pulse     = 0.60 + 0.40 * Math.sin((this._now ?? 0) * 0.001 * pulseHz * Math.PI * 2);
      const ringAlpha = dangerFactor * pulse * 0.70;

      ctx.strokeStyle = `rgba(255, 100, 0, ${ringAlpha})`;
      ctx.lineWidth   = Math.max(1.2, 3 * dangerFactor * obs.t);
      ctx.beginPath();
      ctx.ellipse(cx, groundY + 3, w * 0.75, w * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ── 3. Base piatta ── (rettangolo scuro arrotondato, la base del cono)
    const baseW = w * 1.30;
    const baseH = h * 0.14;
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.roundRect(cx - baseW / 2, groundY - baseH, baseW, baseH, Math.max(1, 2 * obs.t));
    ctx.fill();

    // ── 4. Corpo conico (trapezio) ──
    // Un trapezio ha 4 vertici: 2 in alto (stretti) e 2 in basso (larghi)
    const bodyTopY    = groundY - h;            // Y della punta (in alto)
    const bodyTopHalfW = w * 0.15;             // metà larghezza in cima
    const bodyBotHalfW = w * 0.50;             // metà larghezza alla base

    ctx.fillStyle = coneColor;  // depth-blended
    ctx.beginPath();
    ctx.moveTo(cx - bodyTopHalfW, bodyTopY);    // angolo superiore sinistro
    ctx.lineTo(cx + bodyTopHalfW, bodyTopY);    // angolo superiore destro
    ctx.lineTo(cx + bodyBotHalfW, groundY - baseH);  // angolo inferiore destro
    ctx.lineTo(cx - bodyBotHalfW, groundY - baseH);  // angolo inferiore sinistro
    ctx.closePath();
    ctx.fill();

    // ── 5. Strisce bianche riflettenti ──
    // Due strisce orizzontali sul corpo del cono (come i veri birilli da cantiere).
    // Ognuna è un piccolo trapezio che segue la forma conica.
    const bodyH    = h - baseH;
    const stripeH  = Math.max(1.5, h * 0.11);

    for (const fraction of [0.30, 0.58]) {  // due strisce, a 30% e 58% dell'altezza
      const stripeY = bodyTopY + bodyH * fraction;
      // progress: quanto siamo "bassi" sul cono (0=punta, 1=base)
      const progress = (stripeY - bodyTopY) / bodyH;
      // La larghezza della striscia segue la forma conica: più larga in basso
      const halfW    = bodyTopHalfW + (bodyBotHalfW - bodyTopHalfW) * progress;

      // Gradiente orizzontale: bianco al centro, trasparente ai bordi.
      // Simula la riflessione della luce su una superficie curva.
      const stripeGrad = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
      stripeGrad.addColorStop(0,    'rgba(255,255,255,0.15)');  // bordo sinistro: quasi trasparente
      stripeGrad.addColorStop(0.15, 'rgba(255,255,255,0.85)');  // quasi bianco
      stripeGrad.addColorStop(0.85, 'rgba(255,255,255,0.85)');  // quasi bianco
      stripeGrad.addColorStop(1,    'rgba(255,255,255,0.15)');  // bordo destro: quasi trasparente

      ctx.fillStyle = stripeGrad;

      ctx.beginPath();
      ctx.moveTo(cx - halfW, stripeY);
      ctx.lineTo(cx + halfW, stripeY);
      ctx.lineTo(cx + halfW, stripeY + stripeH);
      ctx.lineTo(cx - halfW, stripeY + stripeH);
      ctx.closePath();
      ctx.fill();
    }

    // ── 6. Punta arrotondata ──
    const tipR = Math.max(1.5, w * 0.18);
    // Colore: versione schiarita dell'arancione del cono (quasi bianco in cima)
    ctx.fillStyle = lightenHex(obs.color, 55);
    ctx.beginPath();
    ctx.arc(cx, bodyTopY, tipR, 0, Math.PI * 2);
    ctx.fill();

    // Piccolo highlight bianco spostato in alto a sinistra: simula un riflesso di luce
    ctx.fillStyle = `rgba(255,255,255,${0.40 * obs.t})`;
    ctx.beginPath();
    ctx.arc(cx - tipR * 0.25, bodyTopY - tipR * 0.20, tipR * 0.45, 0, Math.PI * 2);
    ctx.fill();

    // Ripristina globalAlpha (depth fog)
    ctx.restore();
  }

  // ── MONETE ────────────────────────────────────────────────

  /**
   * Disegna una singola moneta in prospettiva.
   *
   * Le monete hanno due animazioni simultanee:
   *
   * 1. FLUTTUAZIONE verticale (su/giù):
   *    Usa Math.sin() per creare un'oscillazione sinusoidale.
   *    Il parametro coin.phaseOffset sfasa la fluttuazione di ogni moneta
   *    così le monete in un gruppo non si muovono tutte in sincrono.
   *    floatY = sin(tempo * frequenza * 2π + phaseOffset) * ampiezza
   *
   * 2. ROTAZIONE (come una monetina che ruota):
   *    Non è una vera rotazione 3D: simuliamo l'effetto "schiacciando" la moneta
   *    orizzontalmente con ctx.scale(scaleX, 1) dove scaleX = cos(tempo * velocità).
   *    cos() va da -1 a +1: quando è 0 la moneta è "di taglio" (invisibile),
   *    quando è 1 o -1 è "di faccia" (vista completa).
   *    Il valore assoluto |scaleX| garantisce che la scala sia sempre positiva.
   *
   * @param {Coin} coin
   */
  _drawCoin(coin) {
    const ctx = this.ctx;

    if (coin.t < 0.07) return;  // troppo lontana: non visibile

    const pos = this.project(coin.worldX, coin.t);

    // Raggio scalato con t (prospettiva)
    const r = CONFIG.COIN_BASE_RADIUS * coin.t;
    if (r < 2) return;

    // Depth fog: le monete lontane sono semi-trasparenti
    const fogAlpha = CONFIG.FOG_MIN + (1 - CONFIG.FOG_MIN) * coin.t;
    ctx.save();
    ctx.globalAlpha = fogAlpha;

    // ── Calcolo posizione con fluttuazione ──
    const floatAmp  = CONFIG.COIN_FLOAT_AMP    * coin.t;   // ampiezza fluttuazione (scalata)
    const floatBase = CONFIG.COIN_FLOAT_HEIGHT * coin.t;   // altezza base sopra il suolo
    // La posizione Y oscilla sinusoidalmente nel tempo
    const floatY    = Math.sin(
      this._now * 0.001 * CONFIG.COIN_FLOAT_HZ * Math.PI * 2 + coin.phaseOffset
    ) * floatAmp;

    const cx = pos.x;
    // cy è la Y finale della moneta: parte dal suolo (pos.y), sale di floatBase,
    // poi oscilla di floatY intorno a quella quota
    const cy = pos.y - floatBase + floatY;

    // ── Calcolo rotazione (effetto "moneta che ruota") ──
    const rotHz   = 1.8;  // velocità di rotazione: 1.8 giri al secondo
    // scaleX va da -1 a +1. Quando è 0 la moneta è di taglio.
    // phaseOffset * 0.5 sfasa anche la rotazione tra le monete del gruppo.
    const scaleX  = Math.cos(
      this._now * 0.001 * rotHz * Math.PI * 2 + coin.phaseOffset * 0.5
    );

    // ── Ombra sul suolo ──
    // L'ombra si "schiaccia" (Math.abs(scaleX)) quando la moneta è di taglio
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, pos.y + 3, r * Math.abs(scaleX) * 0.7, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // ── Corpo della moneta ──
    // ctx.save() / ctx.restore() sono come aprire e chiudere una parentesi:
    // salviamo lo stato corrente del "pennello" (trasformazioni, colori, ecc.)
    // prima di modificarlo, e lo ripristiniamo dopo.
    // Questo evita che la trasformazione scale() si propaghi ai disegni successivi.
    //
    // Analogia: è come salvare le impostazioni del pennello prima di cambiare colore.
    // Dopo il restore() il pennello torna com'era prima.
    ctx.save();
    ctx.translate(cx, cy);  // sposta l'origine al centro della moneta
    ctx.scale(scaleX, 1);   // schiaccia orizzontalmente (effetto rotazione)

    // Gradiente radiale (sfumatura circolare): crea l'effetto lucido della moneta.
    // Parte da quasi bianco al centro (riflesso) fino a oro scuro al bordo.
    // createRadialGradient(x0,y0,r0, x1,y1,r1):
    //   cerchio interno: centro spostato in alto a sinistra (simula la fonte di luce)
    //   cerchio esterno: centro della moneta, raggio pieno
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.05, 0, 0, r);
    grad.addColorStop(0,    '#fff9c4');  // quasi bianco (riflesso luce)
    grad.addColorStop(0.35, '#ffd700');  // oro
    grad.addColorStop(0.75, '#f5a623');  // oro scuro
    grad.addColorStop(1,    '#c68400');  // oro molto scuro (bordo)

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);  // cerchio pieno centrato sull'origine (dopo translate)
    ctx.fill();

    // Cerchio interno inciso (il bordo della moneta)
    ctx.strokeStyle = 'rgba(180, 100, 0, 0.55)';
    ctx.lineWidth   = Math.max(0.8, r * 0.14);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.80, 0, Math.PI * 2);
    ctx.stroke();

    // Highlight bianco (riflesso di luce): un cerchio piccolo in alto a sinistra.
    // Svanisce quando la moneta è di taglio (Math.abs(scaleX) usato indirettamente
    // tramite la trasparenza)
    ctx.fillStyle = `rgba(255, 255, 255, ${0.55 * Math.abs(scaleX)})`;
    ctx.beginPath();
    ctx.arc(-r * 0.28, -r * 0.28, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Ripristiniamo lo stato del ctx (annulliamo translate e scale)
    ctx.restore();

    // ── Glow (bagliore dorato) attorno alla moneta ──
    // Disegnato FUORI da save/restore perché non vogliamo la trasformazione scale.
    const glowAlpha = Math.min(0.35, coin.t * 0.32);
    if (glowAlpha > 0.05) {
      // Gradiente radiale: oro al centro, trasparente verso l'esterno
      const glowGrad = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2.2);
      glowGrad.addColorStop(0,   `rgba(255, 210, 0, ${glowAlpha})`);
      glowGrad.addColorStop(1,   'rgba(255, 210, 0, 0)');  // trasparente al bordo
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ripristina globalAlpha (depth fog moneta)
    ctx.restore();
  }

  /**
   * Disegna l'effetto visivo "+1" che appare quando si raccoglie una moneta.
   *
   * L'effetto si compone di:
   *   1. Il testo "+1" che sale verso l'alto e svanisce
   *   2. Uno o due anelli dorati che si espandono e svaniscono
   *
   * La posizione e la trasparenza si calcolano da pickup.progress (0→1).
   * - progress=0: il "+1" è alla posizione originale, completamente opaco
   * - progress=1: il "+1" è salito di 48px, completamente trasparente
   *
   * @param {CoinPickup} pickup
   */
  _drawCoinPickup(pickup) {
    const ctx = this.ctx;
    const p   = pickup.progress;  // 0.0 (appena spawnato) → 1.0 (finito)

    // L'alpha è piena nei primi 40% del tempo, poi decresce gradualmente a 0
    const alpha = p < 0.4 ? 1 : 1 - (p - 0.4) / 0.6;

    // La Y del testo sale di 48px durante l'animazione completa
    const riseY = pickup.y - p * 48;

    // ctx.save/restore per gestire globalAlpha senza influenzare altri elementi
    ctx.save();
    ctx.globalAlpha = alpha;

    // Ombra del testo "+1" (spostata di 2px): aumenta la leggibilità
    ctx.fillStyle = 'rgba(0,0,0,0.70)';
    ctx.font      = 'bold 24px Arial';  // font più grande per più impatto
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+1', pickup.x + 2, riseY + 2);

    // Testo "+1" dorato con glow manuale (strato sottostante sfumato)
    ctx.fillStyle = 'rgba(255, 200, 0, 0.50)';
    ctx.font      = 'bold 28px Arial';
    ctx.fillText('+1', pickup.x, riseY);

    // Testo "+1" principale: bianco-oro brillante
    ctx.fillStyle = '#fff9c4';
    ctx.font      = 'bold 24px Arial';
    ctx.fillText('+1', pickup.x, riseY);

    ctx.restore();

    // ── Anelli che si espandono (3 anelli per più impatto) ──
    const maxRingR = CONFIG.COIN_PICKUP_RING_MAX_R;
    for (let i = 0; i < 3; i++) {
      const ringP   = Math.min(1, (p + i * 0.12) * 1.4);
      const ringR   = 6 + ringP * maxRingR;
      const ringA   = (1 - ringP) * 0.80 * alpha;
      if (ringA <= 0.01) continue;

      ctx.save();
      ctx.globalAlpha = ringA;
      // Alterno tra oro e bianco per varietà visiva
      ctx.strokeStyle = i % 2 === 0 ? '#ffd700' : '#fff9c4';
      ctx.lineWidth   = Math.max(0.5, 3.0 - ringP * 2.5);
      ctx.beginPath();
      ctx.arc(pickup.x, pickup.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Flash di luce al momento della raccolta (solo nei primi 15% dell'animazione)
    if (p < 0.15) {
      const burstAlpha = (1 - p / 0.15) * 0.45;
      const burstGrad  = ctx.createRadialGradient(
        pickup.x, pickup.y, 0,
        pickup.x, pickup.y, maxRingR * 0.7
      );
      burstGrad.addColorStop(0,   `rgba(255, 255, 200, ${burstAlpha})`);
      burstGrad.addColorStop(0.5, `rgba(255, 215, 0, ${burstAlpha * 0.5})`);
      burstGrad.addColorStop(1,   'rgba(255, 215, 0, 0)');
      ctx.fillStyle = burstGrad;
      ctx.beginPath();
      ctx.arc(pickup.x, pickup.y, maxRingR * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ── PERSONAGGIO ───────────────────────────────────────────

  /**
   * Disegna il personaggio principale.
   *
   * Il personaggio è disegnato come una serie di forme geometriche semplici
   * (rettangoli e cerchi) che insieme formano una figura stilizzata.
   * Non usa sprite o immagini esterne: è tutto codice.
   *
   * Elementi dal basso verso l'alto:
   *   1. Ombra al suolo (varia con l'altezza del salto)
   *   2. Gambe animate (oscillano con Math.sin(runTimer))
   *   3. Scarpe arrotondate
   *   4. Torso (corpo principale)
   *   5. Braccia (oscillano in senso contrario alle gambe)
   *   6. Collo
   *   7. Testa (ellisse)
   *   8. Cappello con visiera
   *   9. Occhi
   *
   * La posizione verticale scende di player.jumpY durante il salto:
   * il canvas ha Y che cresce verso il basso, quindi "salire" = Y più piccola.
   * Il renderer sottrae jumpY da gy per disegnare il personaggio più in alto.
   *
   * @param {Player} player
   */
  _drawPlayer(player) {
    const ctx = this.ctx;

    // Posizione del personaggio: sempre a t=1 (livello del giocatore) nella sua corsia
    const base = this.project(player.worldX, 1);

    const cx = base.x;             // centro orizzontale del personaggio
    const gy = base.y - player.jumpY;  // Y dei piedi (sale quando salta)

    const pw = CONFIG.PLAYER_WIDTH;   // larghezza di riferimento
    const ph = CONFIG.PLAYER_HEIGHT;  // altezza di riferimento

    // ── 1. Ombra al suolo ──
    // L'ombra si restringe quando il personaggio è in aria (è più lontana dal suolo)
    const jumpRatio  = player.jumpY / CONFIG.JUMP_HEIGHT;  // 0=a terra, 1=al massimo
    const shadowScale = 1 - jumpRatio * 0.85;    // si restringe all'85% durante il salto
    const shadowAlpha = 0.50 - jumpRatio * 0.35;  // diventa più pallida in alto

    ctx.fillStyle = `rgba(0,0,0,${shadowAlpha})`;
    ctx.beginPath();
    // L'ombra rimane SEMPRE a base.y (il suolo), non sale col personaggio
    ctx.ellipse(base.x, base.y + 4, pw * 0.62 * shadowScale, 9 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Alone rosso intorno all'ombra (lieve: aggiunge carattere visivo)
    if (shadowScale > 0.20) {
      ctx.strokeStyle = `rgba(233, 69, 96, ${shadowScale * 0.45})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(base.x, base.y + 4, pw * 0.66 * shadowScale, 10 * shadowScale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ── 2 & 3. Gambe e scarpe animate ──
    // legSwing è l'ampiezza dell'oscillazione delle gambe.
    // Durante il salto le gambe sono "tese" (valore fisso 8).
    // Durante la corsa oscillano con Math.sin(runTimer * 0.013) * 9.
    // Il coefficiente 0.013 controlla la velocità dell'oscillazione:
    // con dt≈16ms e runTimer che cresce di 16 per frame, ogni ciclo completo
    // (sin da 0 a 0 passando per 1 e -1) dura circa 480ms ≈ ogni 30 frame.
    const legSwing = player.isJumping
      ? 8
      : Math.sin(player.runTimer * 0.013) * 9;

    const legW = pw * 0.22;   // larghezza della gamba
    const legH = ph * 0.30;   // lunghezza base della gamba
    const legTopY = gy - ph * 0.30;  // Y dell'attaccatura delle gambe al corpo

    // Gamba sinistra (si allunga di +legSwing)
    ctx.fillStyle = CONFIG.COLORS.PLAYER_LEGS;
    ctx.fillRect(cx - pw * 0.28, legTopY, legW, legH + legSwing);

    // Scarpa sinistra (rettangolo arrotondato con roundRect)
    ctx.fillStyle = CONFIG.COLORS.PLAYER_SHOES;
    ctx.beginPath();
    ctx.roundRect(cx - pw * 0.31, legTopY + legH + legSwing - 2, legW + 7, 11, 3);
    ctx.fill();

    // Gamba destra (si accorcia di -legSwing: oscillazione opposta alla sinistra)
    ctx.fillStyle = CONFIG.COLORS.PLAYER_LEGS;
    ctx.fillRect(cx + pw * 0.06, legTopY, legW, legH - legSwing);

    // Scarpa destra
    ctx.fillStyle = CONFIG.COLORS.PLAYER_SHOES;
    ctx.beginPath();
    ctx.roundRect(cx + pw * 0.04, legTopY + legH - legSwing - 2, legW + 7, 11, 3);
    ctx.fill();

    // ── 4. Torso ──
    ctx.fillStyle = CONFIG.COLORS.PLAYER_BODY;
    ctx.beginPath();
    ctx.roundRect(cx - pw * 0.32, gy - ph * 0.72, pw * 0.64, ph * 0.43, 5);
    ctx.fill();

    // Linea centrale del torso (ombra/piega della felpa): piccolo dettaglio visivo
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(cx - 2, gy - ph * 0.72, 4, ph * 0.43);

    // ── 5. Braccia ──
    // Le braccia oscillano in senso OPPOSTO alle gambe (armSwing = -legSwing * 0.65):
    // quando la gamba sinistra va avanti, il braccio sinistro va indietro (corsa naturale).
    const armSwing = player.isJumping ? -12 : -legSwing * 0.65;
    ctx.fillStyle = CONFIG.COLORS.PLAYER_BODY;
    // Braccio sinistro (sopra l'armSwing)
    ctx.fillRect(cx - pw * 0.52, gy - ph * 0.68 + armSwing, pw * 0.20, ph * 0.28);
    // Braccio destro (sotto l'armSwing, opposto)
    ctx.fillRect(cx + pw * 0.32, gy - ph * 0.68 - armSwing, pw * 0.20, ph * 0.28);

    // ── 6. Collo ──
    ctx.fillStyle = CONFIG.COLORS.PLAYER_HEAD;
    ctx.fillRect(cx - pw * 0.10, gy - ph * 0.80, pw * 0.20, ph * 0.10);

    // ── 7. Testa ── (ellisse leggermente più alta che larga)
    ctx.fillStyle = CONFIG.COLORS.PLAYER_HEAD;
    ctx.beginPath();
    ctx.ellipse(cx, gy - ph * 0.93, pw * 0.23, pw * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // ── 8. Cappello con visiera ──
    ctx.fillStyle = CONFIG.COLORS.PLAYER_BODY;
    // Tesa del cappello (rettangolo piatto)
    ctx.beginPath();
    ctx.roundRect(cx - pw * 0.28, gy - ph * 1.06, pw * 0.56, pw * 0.14, 3);
    ctx.fill();
    // Calotta del cappello (ellisse inclinata leggermente con l'angolo -0.15 radianti)
    ctx.beginPath();
    ctx.ellipse(cx - pw * 0.04, gy - ph * 1.12, pw * 0.23, pw * 0.16, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // ── 9. Occhi ── (due piccoli cerchi scuri)
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.arc(cx - pw * 0.08, gy - ph * 0.93, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + pw * 0.08, gy - ph * 0.93, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // ── 10. Dodge flash verde ──
    // Quando il giocatore schiva un ostacolo, un alone verde avvolge il personaggio
    // per 200ms, comunicando il successo della manovra.
    const dodgeFlash = this._dodgeFlash ?? 0;
    if (dodgeFlash > 0) {
      // Curva: piena intensità all'inizio, si attenua verso la fine
      const dAlpha  = dodgeFlash * 0.60;
      const dRadius = pw * 0.80;
      const dGrad   = ctx.createRadialGradient(cx, gy - ph * 0.5, 0, cx, gy - ph * 0.5, dRadius * 1.8);
      dGrad.addColorStop(0,   `rgba(80, 255, 140, ${dAlpha})`);
      dGrad.addColorStop(0.5, `rgba(40, 220, 100, ${dAlpha * 0.5})`);
      dGrad.addColorStop(1,   'rgba(0, 200, 80, 0)');
      ctx.fillStyle = dGrad;
      ctx.beginPath();
      ctx.ellipse(cx, gy - ph * 0.5, dRadius * 1.8, ph * 1.0, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ── HUD (Head-Up Display) ─────────────────────────────────

  /**
   * Disegna l'interfaccia utente durante il gameplay:
   *   - Punteggio al centro in alto
   *   - Contatore monete in alto a destra
   *   - Velocità attuale in alto a destra
   *   - Avviso di pericolo "SALTA!" in alto a sinistra (se c'è pericolo)
   *   - Notifica milestone velocità al centro in basso (se si sale di livello)
   *
   * @param {number} score               - punteggio attuale
   * @param {number} speed               - velocità attuale
   * @param {number} coinCount           - monete raccolte
   * @param {number} dangerLevel         - 0..1 pericolo imminente
   * @param {number} speedFlashProgress  - 0..1 progresso flash milestone
   * @param {number} speedLevel          - indice milestone attivo
   */
  _drawHUD(score, speed, coinCount = 0, dangerLevel = 0, speedFlashProgress = 0, speedLevel = 0) {
    const ctx = this.ctx;
    // textBaseline = 'top' fa sì che le coordinate Y del testo si riferiscano
    // al bordo SUPERIORE del testo (invece del default 'alphabetic' = linea base).
    // Questo rende più semplice allineare il testo ai bordi dello schermo.
    ctx.textBaseline = 'top';

    // ── Punteggio (centro) ──
    // Sfondo semitrasparente dietro il testo per leggibilità
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.roundRect(this.W / 2 - 58, 10, 116, 50, 8);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = CONFIG.COLORS.HUD_TEXT;
    ctx.font      = 'bold 30px Arial, sans-serif';
    // Math.floor() per mostrare numeri interi (il punteggio interno è in virgola mobile)
    ctx.fillText(Math.floor(score), this.W / 2, 13);

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font      = '11px Arial';
    ctx.fillText('PUNTI', this.W / 2, 46);

    // ── Contatore monete (alto a destra) ──
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.roundRect(this.W - 80, 8, 72, 26, 6);
    ctx.fill();

    // Icona moneta (piccolo cerchio dorato con gradiente radiale)
    const coinIconR = 7;
    const coinIconX = this.W - 68;
    const coinIconY = 21;

    const coinGrad = ctx.createRadialGradient(
      coinIconX - 2, coinIconY - 2, 1,  // cerchio interno (più chiaro, spostato in alto a sinistra)
      coinIconX,     coinIconY,     coinIconR  // cerchio esterno
    );
    coinGrad.addColorStop(0,   '#fff176');  // quasi bianco al centro
    coinGrad.addColorStop(0.5, '#ffd700');  // oro
    coinGrad.addColorStop(1,   '#f5a623');  // oro scuro al bordo
    ctx.fillStyle = coinGrad;
    ctx.beginPath();
    ctx.arc(coinIconX, coinIconY, coinIconR, 0, Math.PI * 2);
    ctx.fill();

    // Cerchio inciso sull'icona moneta
    ctx.strokeStyle = 'rgba(180, 100, 0, 0.55)';
    ctx.lineWidth   = 1.5;
    ctx.beginPath();
    ctx.arc(coinIconX, coinIconY, coinIconR - 2.5, 0, Math.PI * 2);
    ctx.stroke();

    // Numero di monete
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd700';
    ctx.font      = 'bold 15px Arial';
    ctx.fillText(coinCount, this.W - 12, 12);

    // ── Velocità ──
    ctx.fillStyle = CONFIG.COLORS.HUD_SPEED;
    ctx.font      = 'bold 13px Arial';
    // toFixed(1) mostra un decimale: es. "1.4×"
    ctx.fillText(`${speed.toFixed(1)}×`, this.W - 12, 44);

    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.font      = '9px Arial';
    ctx.fillText('vel', this.W - 12, 60);

    // ── Avviso di pericolo (alto a sinistra) ──
    // Appare solo quando dangerLevel > 0 (un ostacolo è nella stessa corsia)
    if (dangerLevel > 0) {
      // L'avviso pulsa: più vicino il pericolo, più veloce la pulsazione
      const pulseHz   = 3 + dangerLevel * 4;
      const pulse     = 0.55 + 0.45 * Math.abs(Math.sin(this._now * 0.001 * pulseHz * Math.PI));
      const textAlpha = dangerLevel * pulse;

      // Sfondo rosso
      const bgAlpha = dangerLevel * 0.60;
      ctx.fillStyle = `rgba(200, 30, 10, ${bgAlpha})`;
      ctx.beginPath();
      ctx.roundRect(8, 10, 88, 44, 7);
      ctx.fill();

      // Bordo rosso arancione
      ctx.strokeStyle = `rgba(255, 80, 20, ${textAlpha * 0.85})`;
      ctx.lineWidth   = 1.5;
      ctx.beginPath();
      ctx.roundRect(8, 10, 88, 44, 7);
      ctx.stroke();

      // Testo "SALTA!" (la dimensione cresce con il pericolo)
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(255, 255, 255, ${textAlpha})`;
      ctx.font      = `bold ${Math.round(11 + dangerLevel * 3)}px Arial`;
      ctx.fillText('⚠ SALTA!', 52, 15);

      // Barra di pericolo (progress bar): si riempie man mano che l'ostacolo si avvicina
      const barW = 72;
      const barX = 12;
      const barY = 36;
      // Sfondo della barra (grigio trasparente)
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, 10, 3);
      ctx.fill();

      // Riempimento della barra: rosso sopra il 75%, arancione sotto
      const fillColor = dangerLevel > 0.75
        ? `rgba(255, 40, 10, ${textAlpha})`
        : `rgba(255, 140, 0, ${textAlpha})`;
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      // barW * dangerLevel: la larghezza del riempimento è proporzionale al pericolo
      ctx.roundRect(barX, barY, barW * dangerLevel, 10, 3);
      ctx.fill();
    }

    // ── Notifica milestone velocità ──
    // Appare al centro-basso quando si supera un milestone di velocità.
    // speedFlashProgress va da 1 (appena attivato) a 0 (finito).
    if (speedFlashProgress > 0) {
      // alpha: parte bassa, sale rapidamente, poi ridiscende.
      // Math.min(1, speedFlashProgress * 3): sale da 0 a 1 nel primo terzo.
      // Math.min(1, (1 - speedFlashProgress) * 3): scende a 0 nell'ultimo terzo.
      const alpha   = Math.min(1, speedFlashProgress * 3) * Math.min(1, (1 - speedFlashProgress) * 3);
      // Etichette per ogni livello di velocità (indice 0 = non usato, da 1 in poi)
      const labels  = ['', 'VELOCE!', 'PIU\' VELOCE!', 'TURBO!', 'ULTRA!', 'MASSIMA!', 'LIMITE!'];
      const label   = labels[Math.min(speedLevel, labels.length - 1)] || 'PIU\' VELOCE!';

      const cy = this.H - 130;  // posizione verticale (centro-basso schermo)
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';

      // Sfondo semitrasparente
      ctx.fillStyle = `rgba(245, 192, 72, ${alpha * 0.25})`;
      ctx.beginPath();
      ctx.roundRect(this.W / 2 - 80, cy - 16, 160, 32, 16);
      ctx.fill();

      // Testo del livello
      ctx.fillStyle = `rgba(245, 192, 72, ${alpha})`;
      ctx.font      = `bold 18px Arial`;
      ctx.fillText(label, this.W / 2, cy);

      ctx.textBaseline = 'alphabetic';
    }

    // Ripristiniamo textBaseline al valore di default
    ctx.textBaseline = 'alphabetic';
  }

  // ── SCHERMATE UI ──────────────────────────────────────────

  /**
   * Disegna la schermata iniziale sovrapposta al gioco.
   * Mostra: titolo, sottotitolo, istruzioni, best score.
   *
   * L'effetto "glow" del titolo viene creato manualmente:
   * disegniamo il testo 4 volte leggermente spostato e semitrasparente
   * prima di disegnarlo nella posizione finale e colore pieno.
   * Questo simula una luce diffusa intorno alle lettere.
   *
   * @param {number} bestScore - miglior punteggio precedente (0 se prima partita)
   */
  _drawStartScreen(bestScore = 0) {
    const ctx = this.ctx;
    const cx  = this.W / 2;
    const cy  = this.H / 2;

    // Overlay scuro semitrasparente sopra il gioco (che continua a muoversi dietro)
    ctx.fillStyle = 'rgba(5, 5, 20, 0.88)';
    ctx.fillRect(0, 0, this.W, this.H);

    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';

    // ── Titolo con effetto glow manuale ──
    // Calcola la dimensione massima del font che entra nel canvas (con 16px di margine totale)
    const TITLE_TEXT    = 'ENDLESS RUNNER';
    const MAX_TITLE_W   = this.W - 16;   // 464px per canvas da 480px
    const DESIRED_SIZE  = 52;
    ctx.font = `bold ${DESIRED_SIZE}px 'Arial Black', Arial`;
    const measuredW     = ctx.measureText(TITLE_TEXT).width;
    const titleFontSize = measuredW > MAX_TITLE_W
      ? Math.floor(DESIRED_SIZE * (MAX_TITLE_W / measuredW))
      : DESIRED_SIZE;
    ctx.font = `bold ${titleFontSize}px 'Arial Black', Arial`;

    // Offset glow proporzionali alla dimensione finale del font
    const glowOff = Math.max(4, Math.round(8 * (titleFontSize / DESIRED_SIZE)));
    const shadowOff = Math.max(2, Math.round(3 * (titleFontSize / DESIRED_SIZE)));

    // Passo 1: disegna il testo 4 volte spostato e quasi trasparente (l'"alone")
    ctx.fillStyle = 'rgba(233,69,96,0.25)';
    ctx.fillText(TITLE_TEXT, cx - glowOff, cy - 110);
    ctx.fillText(TITLE_TEXT, cx + glowOff, cy - 110);
    ctx.fillText(TITLE_TEXT, cx, cy - 110 - glowOff);
    ctx.fillText(TITLE_TEXT, cx, cy - 110 + glowOff);

    // Passo 2: ombra nera offset (dà profondità)
    ctx.fillStyle = 'rgba(0,0,0,0.80)';
    ctx.fillText(TITLE_TEXT, cx + shadowOff, cy - 110 + shadowOff);

    // Passo 3: testo finale nella posizione corretta, colore pieno
    ctx.fillStyle = '#e94560';
    ctx.fillText(TITLE_TEXT, cx, cy - 110);

    // Sottotitolo
    ctx.font      = 'bold 14px Arial';
    ctx.fillStyle = 'rgba(255,255,255,0.50)';
    ctx.fillText('Schiva le macchine \u00b7 Raccogli le monete', cx, cy - 68);

    // Best score (mostrato solo se > 0, cioè se si è già giocato almeno una volta)
    if (bestScore > 0) {
      ctx.font      = 'bold 13px Arial';
      ctx.fillStyle = '#ffd700';
      ctx.fillText('BEST: ' + bestScore, cx, cy - 44);
    }

    // Controlli (caratteri freccia Unicode: ↑ = \u2191, ← = \u2190, → = \u2192)
    ctx.font      = '15px Arial';
    ctx.fillStyle = 'rgba(255,255,255,0.70)';
    ctx.fillText('\u2191  SPAZIO  \u2192  Salta', cx, cy + 8);
    ctx.fillText('\u2190 / \u2192   Cambia corsia', cx, cy + 34);

    ctx.textBaseline = 'alphabetic';
  }

  /**
   * Disegna la schermata Game Over sovrapposta al gioco.
   * Design cinematico ad alto contrasto: overlay quasi-nero, vignette rossa,
   * titolo "GAME OVER" con glow multi-strato intenso, punteggio prominente,
   * indicatore record in oro, pulsante RICOMINCIA centrato.
   *
   * @param {number} score     - punteggio finale della partita appena terminata
   * @param {number} bestScore - miglior punteggio di sempre
   */
  _drawGameOver(score, bestScore = 0) {
    const ctx = this.ctx;
    const cx  = this.W / 2;
    const cy  = this.H / 2;

    // ── 1. Overlay quasi-nero ad alta opacità ──────────────────
    // Opacità 0.88: il gioco "congela" visivamente dietro l'overlay,
    // creando la sensazione di un frame finale bloccato.
    ctx.fillStyle = 'rgba(4, 4, 14, 0.88)';
    ctx.fillRect(0, 0, this.W, this.H);

    // ── 2. Vignette rossa ai bordi (tensione cinematica) ───────
    // Un gradiente radiale che parte trasparente al centro e diventa
    // rosso scuro sui bordi, come nelle scene di pericolo nei film.
    const vignette = ctx.createRadialGradient(cx, cy, this.H * 0.15, cx, cy, this.H * 0.80);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(140, 10, 20, 0.45)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, this.W, this.H);

    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';

    // ── 3. Titolo "GAME OVER" con glow multi-strato intenso ────
    // Stessa tecnica della start screen ma con 7 pass di glow invece di 4,
    // offset maggiori e opacità più alta per un effetto più brutale.
    const TITLE         = 'GAME OVER';
    const DESIRED_SIZE  = 85;
    const MAX_TITLE_W   = this.W - 16;
    const titleY        = cy - 115;
    ctx.font = `bold ${DESIRED_SIZE}px 'Arial Black', Arial`;
    const measuredW     = ctx.measureText(TITLE).width;
    const FONT_SIZE     = measuredW > MAX_TITLE_W
      ? Math.floor(DESIRED_SIZE * (MAX_TITLE_W / measuredW))
      : DESIRED_SIZE;
    ctx.font = `bold ${FONT_SIZE}px 'Arial Black', Arial`;

    // Scala tutti gli offset proporzionalmente alla dimensione finale del font
    const scale = FONT_SIZE / DESIRED_SIZE;
    const rawOffsets    = [18, 13, 9, 5, 3, 2, 1];
    const scaledOffsets = rawOffsets.map(o => Math.max(1, Math.round(o * scale)));
    const shadowOff     = Math.max(1, Math.round(4 * scale));
    const alphas        = [0.08, 0.13, 0.18, 0.24, 0.32, 0.40, 0.50];

    // Glow pass: alone largo, molto trasparente (diffusione esterna)
    for (let i = 0; i < scaledOffsets.length; i++) {
      const o = scaledOffsets[i];
      ctx.fillStyle = `rgba(233,69,96,${alphas[i]})`;
      ctx.fillText(TITLE, cx - o, titleY);
      ctx.fillText(TITLE, cx + o, titleY);
      ctx.fillText(TITLE, cx,     titleY - o);
      ctx.fillText(TITLE, cx,     titleY + o);
    }

    // Ombra nera profonda (dà peso e separazione dalla scena)
    ctx.fillStyle = 'rgba(0,0,0,0.90)';
    ctx.fillText(TITLE, cx + shadowOff, titleY + shadowOff);

    // Testo principale: rosso-cremisi pieno
    ctx.fillStyle = '#E94560';
    ctx.fillText(TITLE, cx, titleY);

    // ── 4. Punteggio finale ────────────────────────────────────
    const finalScore = Math.floor(score);
    ctx.font      = 'bold 30px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`PUNTEGGIO: ${finalScore}`, cx, cy - 20);

    // ── 5. Monete raccolte ─────────────────────────────────────
    ctx.font      = 'bold 18px Arial';
    ctx.fillStyle = 'rgba(255,215,0,0.80)';
    ctx.fillText(`Monete: ${this._coinCount ?? 0}`, cx, cy + 18);

    // ── 6. Indicatore record ───────────────────────────────────
    const isNewRecord = finalScore > 0 && finalScore >= bestScore;
    if (isNewRecord) {
      // Nuovo record: pulsante dorato con trofeo
      ctx.font      = 'bold 22px Arial';
      ctx.fillStyle = '#FFD700';
      ctx.fillText('NUOVO RECORD! \uD83C\uDFC6', cx, cy + 60);
    } else if (bestScore > 0) {
      // Record precedente: testo attenuato per non rubare la scena
      ctx.font      = '15px Arial';
      ctx.fillStyle = 'rgba(200,200,200,0.50)';
      ctx.fillText('BEST: ' + bestScore, cx, cy + 60);
    }

    ctx.textBaseline = 'alphabetic';
  }

  // ── INIZIALIZZAZIONE POOL PARALLAX ────────────────────────

  /**
   * Crea l'array di tutti gli elementi parallax depth-based.
   * Viene chiamato UNA SOLA VOLTA nel costruttore.
   *
   * Ogni elemento è un oggetto con:
   *   layer:     1 | 2 | 3  (edificio lontano | albero | erba)
   *   side:      -1 (sinistra) | +1 (destra)
   *   worldX:    posizione laterale fissa per tutta la vita dell'elemento
   *   t:         profondità corrente, aggiornata ogni frame da updateParallax()
   *   speedMult: moltiplicatore della velocità del layer
   *   + campi specifici per tipo (dimensioni, colori, finestre...)
   *
   * I valori t iniziali vengono distribuiti uniformemente in [0..1]
   * per riempire SUBITO tutta la profondità della scena senza aspettare
   * che tutti gli elementi "arrivino" dall'orizzonte uno per volta.
   *
   * @returns {Array} array di elementi parallax
   */
  _initParallaxElements() {
    const elements = [];

    // ── Layer 1: edifici lontani ──
    const cfgL1 = CONFIG.PARALLAX_L1;
    const colorsL1 = [cfgL1.COLOR, cfgL1.COLOR_ALT, cfgL1.COLOR_ALT2, '#0c0c1e'];
    const roofTints = ['#1a1a38', '#141430', '#181828', '#12122a'];

    for (let side of [-1, 1]) {  // -1 = sinistra, +1 = destra
      for (let i = 0; i < cfgL1.COUNT_PER_SIDE; i++) {
        // worldX fisso: posizione laterale fuori dalla strada
        // side * (MIN + random * range) garantisce che worldX sia sempre del segno giusto
        const wx = side * (cfgL1.WORLD_X_MIN +
          Math.random() * (cfgL1.WORLD_X_MAX - cfgL1.WORLD_X_MIN));

        // Dimensioni con variazione casuale (0.7x fino a 1.3x la dimensione base)
        const baseW = cfgL1.BASE_W * (0.7 + Math.random() * 0.6);
        const baseH = cfgL1.BASE_H_MIN +
          Math.random() * (cfgL1.BASE_H_MAX - cfgL1.BASE_H_MIN);

        const color     = colorsL1[Math.floor(Math.random() * colorsL1.length)];
        const roofColor = roofTints[Math.floor(Math.random() * roofTints.length)];

        // Finestre pre-calcolate (posizioni e luminosità fisse, non cambiano ogni frame)
        const windows = this._generateBuildingWindows(baseW, baseH);

        // t iniziale distribuito uniformemente: il primo elemento parte a t=0,
        // l'ultimo a t≈(COUNT-1)/COUNT. Il Math.random() aggiunge un po' di casualità.
        const tInit = (i / cfgL1.COUNT_PER_SIDE) + Math.random() * (1 / cfgL1.COUNT_PER_SIDE);

        elements.push({
          layer:     1,
          side,
          worldX:    wx,
          t:         tInit % 1.0,  // % 1.0 per stare nell'intervallo [0,1)
          speedMult: cfgL1.SPEED_MULT,
          baseW,
          baseH,
          color,
          roofColor,
          windows,
        });
      }
    }

    // ── Layer 2: alberi medi ──
    const cfgL2 = CONFIG.PARALLAX_L2;
    const crownColors = [cfgL2.CROWN_COLOR, cfgL2.CROWN_COLOR_ALT, '#091a09', '#0b200b'];

    for (let side of [-1, 1]) {
      for (let i = 0; i < cfgL2.COUNT_PER_SIDE; i++) {
        const wx = side * (cfgL2.WORLD_X_MIN +
          Math.random() * (cfgL2.WORLD_X_MAX - cfgL2.WORLD_X_MIN));

        // Dimensioni con variazione casuale per ogni albero
        const baseCrownW = cfgL2.BASE_CROWN_W * (0.6 + Math.random() * 0.8);
        const baseCrownH = cfgL2.BASE_CROWN_H * (0.7 + Math.random() * 0.6);
        const baseTrunkW = cfgL2.BASE_TRUNK_W * (0.8 + Math.random() * 0.4);
        const baseTrunkH = cfgL2.BASE_TRUNK_H * (0.8 + Math.random() * 0.4);
        const crownColor = crownColors[Math.floor(Math.random() * crownColors.length)];

        const tInit = (i / cfgL2.COUNT_PER_SIDE) + Math.random() * (1 / cfgL2.COUNT_PER_SIDE);

        elements.push({
          layer:     2,
          side,
          worldX:    wx,
          t:         tInit % 1.0,
          speedMult: cfgL2.SPEED_MULT,
          baseCrownW,
          baseCrownH,
          baseTrunkW,
          baseTrunkH,
          trunkColor: cfgL2.TRUNK_COLOR,
          crownColor,
        });
      }
    }

    // ── Layer 3: erba/cespugli vicini ──
    const cfgL3 = CONFIG.PARALLAX_L3;
    const grassColors = [cfgL3.COLOR, cfgL3.COLOR_ALT, cfgL3.COLOR_ALT2, '#182a0e'];
    const baseColors  = ['#0e1a08', '#111e0a', '#0f1c09'];

    for (let side of [-1, 1]) {
      for (let i = 0; i < cfgL3.COUNT_PER_SIDE; i++) {
        const wx = side * (cfgL3.WORLD_X_MIN +
          Math.random() * (cfgL3.WORLD_X_MAX - cfgL3.WORLD_X_MIN));

        const baseW = cfgL3.BASE_W * (0.6 + Math.random() * 0.8);
        const baseH = cfgL3.BASE_H * (0.7 + Math.random() * 0.6);
        const color     = grassColors[Math.floor(Math.random() * grassColors.length)];
        const baseColor = baseColors[Math.floor(Math.random() * baseColors.length)];

        const tInit = (i / cfgL3.COUNT_PER_SIDE) + Math.random() * (1 / cfgL3.COUNT_PER_SIDE);

        elements.push({
          layer:     3,
          side,
          worldX:    wx,
          t:         tInit % 1.0,
          speedMult: cfgL3.SPEED_MULT,
          baseW,
          baseH,
          color,
          baseColor,
        });
      }
    }

    return elements;
  }

  /**
   * Genera le finestre per un edificio parallax.
   * Ogni finestra è un rettangolino con posizione (rx, ry) relativa
   * all'angolo superiore sinistro dell'edificio e una luminosità casuale.
   *
   * Le finestre vengono generate UNA VOLTA SOLA e rimangono fisse:
   * non cambiano luminosità durante la partita (non sfarfallano).
   * Questo è intenzionale: evita confusione visiva e calcoli inutili ogni frame.
   *
   * Il 50% delle posizioni possibili non ha finestra (Math.random() > 0.50):
   * così gli edifici non sembrano "tutti illuminati" ma hanno zone scure.
   *
   * @param {number} baseW  - larghezza dell'edificio a t=1
   * @param {number} baseH  - altezza dell'edificio a t=1
   * @returns {Array} array di oggetti { rx, ry, w, h, lit, brightness }
   */
  _generateBuildingWindows(baseW, baseH) {
    const windows = [];
    const stepX = 14;  // passo orizzontale tra le finestre
    const stepY = 18;  // passo verticale tra le finestre
    const winW  = 5;   // larghezza di ogni finestra
    const winH  = 6;   // altezza di ogni finestra
    // Quante finestre ci stanno in larghezza e altezza
    const cols  = Math.max(1, Math.floor((baseW - 8) / stepX));
    const rows  = Math.max(1, Math.floor((baseH - 10) / stepY));

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (Math.random() > 0.50) {  // 50% di probabilità che la finestra sia illuminata
          windows.push({
            rx:         col * stepX + 4,  // offset X dall'angolo sinistro dell'edificio
            ry:         row * stepY + 8,  // offset Y dall'angolo superiore dell'edificio
            w:          winW,
            h:          winH,
            lit:        true,
            brightness: 0.12 + Math.random() * 0.35,  // luminosità tra 0.12 e 0.47
          });
        }
      }
    }
    return windows;
  }

  // ── GENERATORI STATICI ────────────────────────────────────

  /**
   * Crea i dati degli edifici fissi dello skyline (generati UNA SOLA VOLTA).
   * Questi edifici non si muovono: sono una "scenografia" fissa di sfondo
   * che rimane identica per tutta la partita.
   *
   * Layout predefinito: 3 edifici a sinistra, 3 a destra (silhouette simmetrica).
   * Ogni edificio ha colore, bordo, finestre e opzionalmente un'insegna neon.
   *
   * @returns {Array} array di oggetti edificio
   */
  _generateBuildings() {
    const W = this.W;
    const buildings = [];

    // Layout fisso: posizioni e dimensioni predeterminate
    const layouts = [
      { x: 0,         w: 64,  h: 145 },
      { x: 54,        w: 50,  h: 98  },
      { x: 94,        w: 60,  h: 125 },
      { x: W - 64,    w: 64,  h: 135 },
      { x: W - 104,   w: 50,  h: 105 },
      { x: W - 148,   w: 58,  h: 118 },
    ];

    const palettes   = ['#131328', '#1b1b38', '#100f26', '#191232'];
    const neonColors = ['#e94560', '#00b4d8', '#8338ec', '#ffd166', '#06d6a0'];

    for (const l of layouts) {
      const color     = palettes[Math.floor(Math.random() * palettes.length)];
      const edgeColor = lightenHex(color, 22);  // bordo superiore leggermente più chiaro

      // Finestre dell'edificio statico (con stepX/Y diversi dagli edifici parallax)
      const windows = [];
      const stepX   = 16;
      const stepY   = 22;
      const winW    = 8;
      const winH    = 12;
      const cols    = Math.floor((l.w - 6)  / stepX);
      const rows    = Math.floor((l.h - 12) / stepY);

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          windows.push({
            row, col, stepX, stepY, w: winW, h: winH,
            lit:        Math.random() > 0.42,       // 58% di finestre illuminate
            brightness: 0.28 + Math.random() * 0.55, // luminosità variabile
          });
        }
      }

      // Insegna neon opzionale (35% di probabilità)
      let neon = null;
      if (Math.random() < 0.35) {
        neon = {
          color: neonColors[Math.floor(Math.random() * neonColors.length)],
          rx: l.w * 0.18,   // posizione X dell'insegna (relativa all'edificio)
          ry: l.h * 0.28,   // posizione Y dell'insegna
          w:  l.w * 0.64,   // larghezza (64% dell'edificio)
          h:  7,            // altezza fissa in pixel
        };
      }

      // Spread operator (...l) copia le proprietà di layout (x, w, h) nell'oggetto
      buildings.push({ ...l, color, edgeColor, windows, neon });
    }

    return buildings;
  }

  /**
   * Genera le stelle fisse nel cielo.
   * Ogni stella è un cerchio con posizione e raggio casuali.
   * Vengono generate UNA VOLTA SOLA nel costruttore e non cambiano mai.
   *
   * La posizione Y è limitata a 0..vpY*0.88 (solo nella zona del cielo,
   * non sconfinano nell'orizzonte).
   *
   * @returns {Array} array di oggetti { x, y, r }
   */
  _generateStars() {
    const stars = [];
    for (let i = 0; i < CONFIG.STAR_COUNT; i++) {
      stars.push({
        x: Math.random() * this.W,          // posizione X: ovunque nel canvas
        y: Math.random() * this.vpY * 0.88, // posizione Y: solo nella zona cielo
        r: Math.random() * 1.4 + 0.3,       // raggio: tra 0.3 e 1.7 pixel
      });
    }
    return stars;
  }
}
