/**
 * config.js
 * ─────────────────────────────────────────────────────────────
 * Configurazione centrale del gioco.
 *
 * Questo file è come il "pannello di controllo" del gioco: contiene
 * tutti i numeri magici in un unico posto. Invece di scrivere "135"
 * direttamente nel codice del salto, scriviamo CONFIG.JUMP_HEIGHT = 135
 * qui, così se vogliamo cambiarlo basta farlo in un solo punto.
 *
 * CHI LEGGE QUESTO FILE: chiunque voglia modificare il comportamento
 * del gioco senza capire la logica interna. Cambia un valore → ricarica
 * la pagina → vedi subito l'effetto.
 *
 * COME SI USA: è una costante globale (const CONFIG = {...}) disponibile
 * in tutti gli altri file JS che vengono caricati dopo questo.
 */

const CONFIG = {

  // ── CANVAS ────────────────────────────────────────────────
  // Dimensioni in pixel del "foglio" su cui disegniamo il gioco.
  // Il canvas è come una tela da pittore: più è grande, più spazio abbiamo.
  // 480×720 è un formato verticale simile a uno schermo mobile.
  WIDTH:  480,   // larghezza canvas in pixel
  HEIGHT: 720,   // altezza canvas in pixel

  // ── PROSPETTIVA ───────────────────────────────────────────
  //
  // Il gioco usa una proiezione prospettica semplificata per dare
  // l'illusione del 3D su uno schermo 2D. Funziona così:
  //
  //   Immagina di stare su una strada e guardare avanti.
  //   Le corsie convergono verso un "punto di fuga" all'orizzonte.
  //   Gli oggetti lontani sembrano piccoli, quelli vicini grandi.
  //
  // Usiamo un parametro "t" che va da 0 a 1:
  //   t = 0 → oggetto all'orizzonte (lontanissimo, piccolissimo)
  //   t = 1 → oggetto a livello dei piedi del giocatore (vicino, grande)
  //
  // Le formule per convertire da "coordinate mondo" a "coordinate schermo":
  //   screenX = VP_X + worldX * LANE_SPREAD * t
  //   screenY = VP_Y + (GROUND_Y - VP_Y) * t
  //
  // Esempio concreto con worldX=0 (centro pista), t=0.5 (a metà strada):
  //   screenX = 240 + 0 * 105 * 0.5  = 240  (centro schermo)
  //   screenY = 195 + (630 - 195) * 0.5 = 195 + 217.5 = 412.5

  // Punto di fuga X: dove convergono le linee della strada sull'orizzonte.
  // È al centro del canvas (240 = 480/2). Se lo sposti, la strada "curva".
  VP_X:       240,

  // Punto di fuga Y: altezza dell'orizzonte.
  // 195px dall'alto = circa il 27% della schermata.
  // Se lo abbassi (es. 300), l'orizzonte scende e vedi più cielo.
  // Se lo alzi (es. 100), vedi più strada.
  VP_Y:       195,

  // Y del suolo: dove si trovano i "piedi" del personaggio e la base degli ostacoli.
  // 630px = vicino al fondo dello schermo (720px totali).
  // Se abbassi questo valore, tutto "si appiattisce" e sembra più lontano.
  GROUND_Y:   630,

  // Distanza tra le corsie a livello del giocatore (t=1).
  // Con 105px, le tre corsie (-1, 0, +1 in coordinate mondo) si trovano a:
  //   corsia sinistra:  240 + (-1)*105*1 = 135px
  //   corsia centro:    240 +  0 *105*1 = 240px
  //   corsia destra:    240 + (+1)*105*1 = 345px
  // Se aumenti LANE_SPREAD le corsie si allargano, se lo diminuisci si stringono.
  LANE_SPREAD: 105,

  // Le tre corsie in "coordinate mondo": -1 (sinistra), 0 (centro), 1 (destra).
  // Questi valori vengono moltiplicati per LANE_SPREAD nella formula sopra.
  LANES: [-1, 0, 1],

  // ── PERSONAGGIO ───────────────────────────────────────────
  // Dimensioni visive del personaggio a livello del suolo (t=1).
  // Questi valori influenzano solo quanto spazio visivo occupa il personaggio,
  // NON influenzano la collision detection (quella usa le coordinate mondo).
  PLAYER_WIDTH:  38,   // larghezza sprite personaggio a livello suolo
  PLAYER_HEIGHT: 60,   // altezza sprite personaggio

  // Durata totale del salto in millisecondi (andata + ritorno).
  // 520ms = circa mezzo secondo. Se aumenti questo valore il personaggio
  // sta in aria più a lungo (come al rallentatore). Se lo diminuisci
  // il salto è veloce e scattante.
  JUMP_DURATION:        520,

  // Altezza massima raggiunta durante il salto, in pixel sullo schermo.
  // Il salto segue una parabola: parte da 0, sale fino a JUMP_HEIGHT,
  // poi ridiscende a 0. La formula è: h(t) = 4 * JUMP_HEIGHT * t * (1 - t)
  // dove t va da 0 a 1 durante il salto.
  //
  // Attenzione: se abbassi JUMP_HEIGHT a es. 80, il personaggio salterà molto
  // meno e sarà difficile schivare le macchine. Se lo alzi a 200, il salto
  // diventa enorme e il gioco diventa facile.
  JUMP_HEIGHT:          135,

  // Durata dell'animazione di cambio corsia in millisecondi.
  // 175ms = rapido ma visivamente fluido. Se aumenti (es. 400ms) il
  // personaggio si muove lentamente tra le corsie. Se diminuisci (es. 80ms)
  // il cambio è quasi istantaneo (effetto "teletrasporto").
  LANE_SWITCH_DURATION: 175,

  // ── OSTACOLI (MACCHINE) ───────────────────────────────────
  // Dimensioni della macchina a t=1 (quando è a livello del giocatore, massima grandezza).
  // A t=0.5 (a metà strada), la macchina appare grande la metà: 36×23px.
  OBS_BASE_WIDTH:  72,   // larghezza macchina a t=1 (a livello giocatore)
  OBS_BASE_HEIGHT: 46,   // altezza macchina a t=1

  // JUMP_FORGIVENESS controlla quanto deve essere alto il salto per evitare la macchina.
  // Formula: devi avere i piedi a OBS_BASE_HEIGHT * obs.t * JUMP_FORGIVENESS pixel da terra.
  //
  // Esempio con macchina a t=0.95 (quasi impatto):
  //   clearHeight = 46 * 0.95 * 0.60 = 26.2px
  //   Quindi basta avere jumpY > 26px (non serve saltare al massimo)
  //
  // 0.0 = impossibile saltare (qualsiasi salto ti fa passare)
  // 1.0 = devi saltare esattamente quanto è alta la macchina
  // 0.60 = abbastanza permissivo: un salto a metà altezza di solito basta
  JUMP_FORGIVENESS: 0.60,

  // ── OSTACOLI (BIRILLI / TRAFFIC CONES) ───────────────────
  // I birilli sono ostacoli più bassi delle macchine e più semplici da saltare,
  // ma spawna in gruppi di 2-3 ravvicinati che rendono difficile cambiare corsia.
  CONE_BASE_WIDTH:  22,   // larghezza base cono a t=1
  CONE_BASE_HEIGHT: 38,   // altezza cono a t=1 (più basso della macchina: 38 vs 46)

  // I birilli sono più bassi → più facile saltarli (fattore di tolleranza maggiore).
  // 0.45 significa che serve un salto più basso rispetto alle macchine (0.60).
  CONE_JUMP_FORGIVENESS: 0.45,

  // Probabilità che ogni spawn produca birilli invece di una macchina.
  // 0.32 = 32% dei casi spawnano birilli, 68% macchine.
  // Se aumenti a 0.6, vedrai molti più birilli (più facile schivare ma più confusione).
  // Se metti 0, non appariranno mai birilli.
  CONE_SPAWN_CHANCE: 0.32,

  // Quanti birilli nel gruppo: min 2, max 3.
  // Con questi valori spawna 2 o 3 birilli ravvicinati nella stessa "ondata".
  CONE_GROUP_MIN: 2,
  CONE_GROUP_MAX: 3,

  // Ritardo in millisecondi tra la comparsa di un birillo e il successivo nello stesso gruppo.
  // 120ms = i birilli appaiono in rapida sequenza, creando un ostacolo "a treno".
  // Se aumenti a 500ms i birilli arrivano più distanziati (più semplice da evitare).
  CONE_GROUP_STAGGER_MS: 120,

  // ── GIOCO ─────────────────────────────────────────────────
  // Velocità di partenza: quanto avanzano gli ostacoli al secondo, in unità-t.
  // 0.45 significa che un ostacolo parte da t=0.08 (orizzonte) e arriva a t=1
  // (giocatore) in circa (1 - 0.08) / 0.45 ≈ 2 secondi.
  // Se aumenti questo valore il gioco parte già veloce.
  INITIAL_SPEED:    0.45,

  // Velocità massima raggiungibile. Oltre questo valore il gioco non accelera più.
  // 3.20 è circa 7 volte la velocità iniziale.
  MAX_SPEED:        3.20,

  // Questo valore è mantenuto per compatibilità ma non è più il meccanismo
  // principale di accelerazione (ora usiamo SPEED_MILESTONES).
  SPEED_SCALE:      0.00016,

  // ── SISTEMA SPEED_MILESTONES ──────────────────────────────
  //
  // La velocità NON cresce in modo continuo, ma a "salti" predefiniti.
  // Funziona come il cambio di marcia in una macchina: arrivi a un certo
  // numero di giri e "scatti" alla marcia successiva.
  //
  // Ogni milestone ha:
  //   score: il punteggio a cui si attiva
  //   speed: la velocità target da raggiungere
  //
  // Tra un milestone e il successivo, la velocità si interpola linearmente
  // (transizione fluida, non brusca).
  //
  // Esempio: a score=700 siamo a metà tra milestone[1] (score:400, speed:0.70)
  // e milestone[2] (score:1000, speed:1.00).
  //   t = (700 - 400) / (1000 - 400) = 300/600 = 0.5
  //   velocità = 0.70 + (1.00 - 0.70) * 0.5 = 0.70 + 0.15 = 0.85
  //
  // Modificare questi valori cambia drasticamente la curva di difficoltà:
  //   - Abbassa "score" di un milestone → quella velocità arriva prima
  //   - Alza "speed" di un milestone → quel livello è più veloce
  SPEED_MILESTONES: [
    { score: 0,    speed: 0.45 },   // inizio: lento, per imparare
    { score: 400,  speed: 0.70 },   // dopo 400 punti: leggera accelerazione
    { score: 1000, speed: 1.00 },   // mille punti: si comincia a sudare
    { score: 2000, speed: 1.40 },   // ritmo sostenuto
    { score: 3500, speed: 1.90 },   // abbastanza veloce per un giocatore esperto
    { score: 5500, speed: 2.50 },   // molto veloce
    { score: 8000, speed: 3.20 },   // massima velocità (stesso valore di MAX_SPEED)
  ],

  // Intervallo iniziale tra due spawn di ostacoli, in millisecondi.
  // 2200ms = un ostacolo ogni 2.2 secondi all'inizio.
  // Questo intervallo si riduce man mano che il punteggio cresce.
  INITIAL_SPAWN_INTERVAL: 2200,

  // Intervallo minimo garantito tra spawn: non scende mai sotto questa soglia.
  // 500ms = al massimo due ostacoli al secondo. Senza questo "freno"
  // a velocità massima gli ostacoli si sovrapporrebbero rendendolo impossibile.
  MIN_SPAWN_INTERVAL:      500,

  // Quante istanze di Obstacle pre-allochiamo nella pool.
  // Con 12 ostacoli massimi a schermo contemporaneamente non ne serviranno mai di più
  // (considerando che a piena velocità ne abbiamo 2-3 visibili alla volta).
  OBSTACLE_POOL_SIZE: 12,

  // Zona di t in cui l'ostacolo è "a livello" del giocatore e può colpirlo.
  // t < 0.88: l'ostacolo è ancora troppo lontano, non tocca il giocatore
  // t > 1.08: l'ostacolo è già passato oltre il giocatore, nessuna collisione
  // La finestra [0.88, 1.08] è leggermente asimmetrica: inizia un po' prima
  // (t=0.88) e finisce un po' dopo (t=1.08) per compensare i ritardi di rendering.
  COLLISION_T_MIN: 0.88,
  COLLISION_T_MAX: 1.08,

  // Indicatori di prossimità: segnali visivi che avvertono il giocatore
  // che un ostacolo si sta avvicinando nella sua corsia.

  // Da questo valore di t in poi appare l'"anello di pericolo" (cerchio pulsante)
  // sotto l'ostacolo. t=0.50 significa che l'allerta inizia a metà strada.
  DANGER_RING_START_T: 0.50,

  // Da questo valore di t compare il testo "SALTA!" nell'HUD in alto a sinistra.
  // t=0.72 = quando l'ostacolo è al 72% del percorso verso il giocatore.
  // Non troppo presto (allarme inutile) né troppo tardi (non si riesce a reagire).
  DANGER_WARN_T:       0.72,

  // ── COLORI ────────────────────────────────────────────────
  // Tutti i colori del gioco centralizzati qui.
  // Sono in formato esadecimale (#rrggbb) o rgba(r,g,b,a).
  // Cambia questi valori per ottenere un tema visivo completamente diverso.
  COLORS: {
    // Cielo: gradiente dall'alto (più scuro) all'orizzonte (più chiaro/viola)
    SKY_TOP:    '#07071a',  // blu quasi nero in cima
    SKY_BOTTOM: '#1a0f3c',  // viola scuro all'orizzonte

    // Asfalto: più scuro lontano, più chiaro vicino al giocatore
    TRACK_NEAR: '#3c3c50',  // grigio bluastro vicino al giocatore
    TRACK_FAR:  '#26263a',  // grigio più scuro all'orizzonte

    // Personaggio: colori dei vari "pezzi" del corpo
    PLAYER_BODY:  '#e94560',   // felpa rossa
    PLAYER_HEAD:  '#f5c048',   // testa/cappello giallo
    PLAYER_LEGS:  '#1e1e30',   // pantaloni scuri
    PLAYER_SHOES: '#ff4d6d',   // scarpe rosse brillanti
    PLAYER_HAIR:  '#2a1a0a',   // capelli scuri

    // Palette colori per le macchine: viene scelta una a caso a ogni spawn.
    // Aggiungere o togliere colori da questo array cambia la varietà visiva.
    OBSTACLES: ['#00b4d8', '#06d6a0', '#ffd166', '#ef476f', '#8338ec', '#fb5607', '#43aa8b'],

    // Interfaccia utente (HUD)
    HUD_TEXT:    '#ffffff',              // testo bianco per il punteggio
    HUD_SPEED:   '#f5c048',             // testo giallo per la velocità
    OVERLAY_BG:  'rgba(5, 5, 20, 0.80)', // sfondo scuro semitrasparente per start/game over
  },

  // ── EFFETTI VISIVI ────────────────────────────────────────

  // Numero di linee orizzontali sull'asfalto che scorrono verso il basso.
  // Queste linee creano l'illusione del movimento in avanti.
  // Più ne metti, più sembra che si vada veloci (ma aumenta il carico grafico).
  TRACK_LINE_COUNT: 9,

  // Numero di stelle/puntini bianchi nel cielo.
  // Vengono generati una volta sola all'avvio e non si muovono.
  // 40 stelle è un buon compromesso tra densità visiva e leggerezza.
  STAR_COUNT: 40,

  // ── DEPTH PERCEPTION (percezione profondità 3D) ──────────
  //
  // FOG: gli ostacoli lontani (t piccolo) appaiono semitrasparenti.
  // alpha = FOG_MIN + (1 - FOG_MIN) * t
  // t=0.08 → alpha ≈ 0.35 (quasi invisibile all'orizzonte)
  // t=1.0  → alpha = 1.0  (completamente opaco vicino al giocatore)
  FOG_MIN: 0.30,

  // DEPTH COLOR: colore di miscela per desaturare gli oggetti lontani.
  // A t piccolo l'ostacolo viene sfumato verso questo grigio-verde scuro.
  DEPTH_BLEND_COLOR: '#1a1f2e',

  // Forza della miscela di colore con la distanza.
  // 0.0 = nessun effetto, 1.0 = completamente il colore di blend a t=0
  DEPTH_BLEND_STRENGTH: 0.60,

  // ── SPEED LINES (scie di velocità) ───────────────────────
  // Linee radiali che partono dal punto di fuga a velocità alta.
  // Numero di linee visibili contemporaneamente.
  SPEED_LINE_COUNT: 16,

  // Soglia di velocità oltre la quale le speed lines appaiono.
  // 0.9 = iniziano ad apparire dopo il primo milestone.
  SPEED_LINE_MIN_SPEED: 0.90,

  // Velocità massima di riferimento per l'intensità delle speed lines.
  // Oltre questo valore le linee sono a piena intensità.
  SPEED_LINE_MAX_SPEED: 2.50,

  // Lunghezza massima delle speed lines in pixel (a piena velocità).
  SPEED_LINE_MAX_LENGTH: 160,

  // ── DODGE FLASH (flash verde quando si schiva un ostacolo) ──
  // Durata in ms del flash verde sul personaggio dopo una schivata.
  DODGE_FLASH_DURATION: 200,

  // ── SCREEN SHAKE (scossa schermo alla morte) ─────────────
  // Durata totale della scossa in ms.
  SHAKE_DURATION: 420,

  // Ampiezza massima della scossa in pixel (frame iniziale).
  SHAKE_MAX_AMPLITUDE: 10,

  // ── COIN PICKUP ENHANCEMENT ─────────────────────────────
  // Raggio massimo dell'anello di raccolta moneta (più grande = più visibile).
  COIN_PICKUP_RING_MAX_R: 42,

  // Durata aggiornata dell'effetto pickup (ms). Aumentata per più impatto.
  // Sovrascrive COIN_PICKUP_DURATION per dare più tempo all'animazione.
  COIN_PICKUP_DURATION: 520,

  // ── JUMP TUNING ──────────────────────────────────────────
  // Valori già presenti in JUMP_HEIGHT (135) e JUMP_DURATION (520).
  // Aggiustati con precisione nella sezione PERSONAGGIO sopra.
  // Nessuna modifica necessaria: la parabola 4*H*t*(1-t) funziona bene.

  // ── PARALLAX DEPTH-BASED (effetto 3D per gli elementi di sfondo) ──────────
  //
  // Per dare ulteriore senso di profondità, edifici, alberi ed erba ai lati
  // della strada si spostano usando la STESSA formula prospettica degli ostacoli.
  //
  // Ogni elemento ha:
  //   worldX fisso: la posizione laterale (fuori dalla carreggiata)
  //   t che cresce ogni frame: simula il movimento verso il giocatore
  //
  // Quando t supera 1.15 (l'elemento "ci ha superati"), torna a t≈0 (orizzonte)
  // e riparte, creando un loop infinito di elementi che scorrono.
  //
  // I tre layer hanno velocità diverse per amplificare l'effetto di profondità:
  //   Layer 1 (edifici)  — il più lento (0.30×): sembra più lontano
  //   Layer 2 (alberi)   — velocità media (0.55×)
  //   Layer 3 (erba)     — il più veloce (1.00×): sembra vicinissimo
  //
  // Questo effetto si chiama "parallax": nella realtà, gli oggetti lontani
  // sembrano spostarsi più lentamente di quelli vicini (es. le montagne
  // vs i pali del telefono visti da un'auto in corsa).

  // Layer 1: edifici lontani, oltre il bordo della strada
  PARALLAX_L1: {
    SPEED_MULT:     0.30,   // gli edifici si muovono al 30% della velocità del gioco
    COUNT_PER_SIDE: 6,      // 6 edifici a sinistra + 6 a destra = 12 totali
    WORLD_X_MIN:    2.5,    // il più vicino alla strada: 2.5× la larghezza corsia
    WORLD_X_MAX:    4.0,    // il più lontano dalla strada: 4× la larghezza corsia
    BASE_W:         90,     // larghezza edificio a t=1 (in pixel)
    BASE_H_MIN:     110,    // altezza minima edificio a t=1
    BASE_H_MAX:     220,    // altezza massima edificio a t=1
    COLOR:          '#0d0d20',  // blu quasi nero (tonalità principale)
    COLOR_ALT:      '#111128',  // alternativa leggermente più chiara
    COLOR_ALT2:     '#0f0f25',  // terza variante
  },

  // Layer 2: alberi a media distanza
  PARALLAX_L2: {
    SPEED_MULT:     0.55,   // più veloce degli edifici ma più lento dell'erba
    COUNT_PER_SIDE: 7,      // 7 alberi per lato
    WORLD_X_MIN:    1.8,    // più vicini alla strada rispetto agli edifici
    WORLD_X_MAX:    2.5,
    BASE_CROWN_W:   52,     // larghezza della chioma dell'albero a t=1
    BASE_CROWN_H:   90,     // altezza della chioma
    BASE_TRUNK_W:   10,     // larghezza del tronco
    BASE_TRUNK_H:   40,     // lunghezza del tronco (sotto la chioma)
    TRUNK_COLOR:    '#1a1208',   // marrone scuro del tronco
    CROWN_COLOR:    '#0a1f0a',   // verde molto scuro della chioma
    CROWN_COLOR_ALT: '#0d280d', // variante leggermente più chiara
  },

  // Layer 3: erba/cespugli vicinissimi ai bordi della carreggiata
  PARALLAX_L3: {
    SPEED_MULT:     1.00,   // stessa velocità degli ostacoli: sembra a bordo strada
    COUNT_PER_SIDE: 8,      // 8 ciuffi per lato
    WORLD_X_MIN:    1.2,    // quasi sul bordo della carreggiata
    WORLD_X_MAX:    1.8,
    BASE_W:         32,     // larghezza del ciuffo d'erba a t=1
    BASE_H:         22,     // altezza del ciuffo
    COLOR:          '#1a2e10',   // verde scuro dell'erba
    COLOR_ALT:      '#223815',   // variante
    COLOR_ALT2:     '#1f3512',   // altra variante
  },

  // ── MONETE ────────────────────────────────────────────────

  // Raggio visivo della moneta quando è a livello del giocatore (t=1).
  // A t=0.5 il raggio sarà 10 * 0.5 = 5px (più piccola in lontananza).
  COIN_BASE_RADIUS: 10,

  // Altezza a cui "galleggia" la moneta sopra il suolo (in pixel, a t=1).
  // Le monete non stanno sul suolo: fluttuano a 42px di altezza.
  COIN_FLOAT_HEIGHT: 42,

  // Ampiezza del movimento sinusoidale su/giù della fluttuazione (in pixel, a t=1).
  // 7px = la moneta si muove di 7px in su e 7px in giù rispetto alla quota COIN_FLOAT_HEIGHT.
  COIN_FLOAT_AMP: 7,

  // Frequenza della fluttuazione in oscillazioni al secondo (Hz).
  // 1.4Hz ≈ una oscillazione completa ogni 0.7 secondi. Sensazione di "galleggiamento leggero".
  // Se aumenti (es. 4Hz) le monete "tremolano" rapidamente.
  COIN_FLOAT_HZ: 1.4,

  // Numero massimo di monete a schermo contemporaneamente (object pool).
  // 24 monete è abbondante: difficilmente ne avremo più di 6-7 visibili.
  COIN_POOL_SIZE: 24,

  // Intervallo in millisecondi tra lo spawn di gruppi di monete.
  // 1800ms = un nuovo gruppo ogni 1.8 secondi.
  COIN_SPAWN_INTERVAL: 1800,

  // Zona di t in cui il giocatore può raccogliere la moneta.
  // Leggermente più ampia della zona di collisione ostacoli per rendere
  // la raccolta più "generosa" e soddisfacente.
  COIN_COLLECT_T_MIN: 0.90,
  COIN_COLLECT_T_MAX: 1.06,

  // Distanza massima in coordinate mondo entro cui una moneta viene raccolta.
  // 0.55 è più permissivo di 0.70 (usato per gli ostacoli): le monete si
  // raccolgono anche se il giocatore non è perfettamente allineato.
  COIN_COLLECT_DIST_X: 0.55,

  // Durata in millisecondi dell'animazione "+1" che appare alla raccolta di una moneta.
  // 520ms = più lungo del precedente 380ms per dare più tempo all'animazione migliorata.
  // Durante questo tempo il "+1" sale verso l'alto e svanisce con anelli espansi.

  // Numero massimo di effetti pickup "+1" visibili contemporaneamente.
  // 6 è più che sufficiente: raramente si raccolgono più di 3 monete quasi simultaneamente.
  COIN_PICKUP_POOL: 6,
};
