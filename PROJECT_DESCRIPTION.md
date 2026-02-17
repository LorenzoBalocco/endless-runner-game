# Endless Runner — Descrizione Portfolio

## SEO Meta (IT)

**Meta description:** "Endless Runner game in vanilla JavaScript. Architettura pulita con 7 moduli, prospettiva 3D custom, object pooling e difficulty dinamica. Portfolio game development—zero dipendenze."

**OG description:** "Game development portfolio: Endless Runner browser game. JavaScript puro, prospettiva 3D custom, performance optimization con zero garbage collection."

**Keyword tags:** `JavaScript`, `Game Development`, `HTML5 Canvas`, `Browser Game`, `Performance`

---

## SEO Meta (EN)

**Meta description:** "Endless Runner browser game built in vanilla JavaScript. Clean 7-module architecture, custom 3D perspective, object pooling, dynamic difficulty. Game development portfolio."

**OG description:** "Game development portfolio: Endless Runner on HTML5 Canvas. Vanilla JavaScript, custom perspective projection, performance-optimized architecture. Zero dependencies."

**Keyword tags:** `JavaScript`, `Game Development`, `Canvas API`, `Browser Game`, `Vanilla JS`

---

## Italiano

### Titolo
Endless Runner — Browser Game su Canvas Puro

### Tagline
Gioco browser costruito in vanilla JavaScript. Architettura pulita, prospettiva 3D custom, object pooling e difficulty progression dinamica.

### Descrizione
Endless runner browser game costruito in vanilla JavaScript su HTML5 Canvas. Zero framework, zero bundler, zero dipendenze. Solo architettura pulita e 7 moduli orchestrati in strict load order (config → input → player → obstacles → coins → renderer → game).

**Cuore tecnico**: proiezione prospettica custom che crea illusione 3D su canvas 2D. Ogni ostacolo usa un parametro `t ∈ [0,1]` (0=orizzonte, 1=giocatore). Object pooling pre-alloca 12 ostacoli e 24 monete riusate—zero garbage collection durante il gameplay. La difficoltà scala con il punteggio: la velocità interpola tra 5 milestone (0.45–3.20 t/s), lo spawn rate decresce linearmente.

**Gameplay**: 3 corsie, schiva macchine (jump), evita coni (lane change), raccogli monete. UI rifinita con depth fog, color desaturation, speed lines radiali, screen shake su morte, dodge flash verde. Touch controls native via swipe gesture detection.

### Stack & Highlights Tecnici
- **Vanilla JavaScript** su HTML5 Canvas 2D — zero dipendenze
- **Custom perspective projection** per 3D illusion su superficie 2D
- **Object pooling**: 12 ostacoli + 24 monete pre-allocate, zero allocazioni runtime
- **Difficulty scaling**: 5 speed milestones con interpolazione lineare
- **3-layer parallax**: edifici, alberi, erba — stessa formula prospettica degli ostacoli
- **Depth perception**: fog alpha variabile, color desaturation, shadow scaling
- **Effetti visivi**: speed lines radiali, screen shake (420ms quadratico), dodge flash, coin burst
- **Input handling**: keyboard + swipe gesture recognition (soglia 30px)

### CTA
Apri `index.html` nel browser o servi con `npx http-server .` — zero build step.

---

## English

### Title
Endless Runner — Pure Canvas Browser Game

### Tagline
Browser game built in vanilla JavaScript. Clean architecture, custom 3D perspective, object pooling and dynamic difficulty progression.

### Description
Endless runner browser game built in vanilla JavaScript on HTML5 Canvas. Zero framework, zero bundler, zero dependencies. Just clean architecture and 7 orchestrated modules in strict load order (config → input → player → obstacles → coins → renderer → game).

**Technical core**: custom perspective projection creating a 3D illusion on 2D canvas. Every obstacle uses parameter `t ∈ [0,1]` (0=horizon, 1=player). Object pooling pre-allocates 12 obstacles and 24 coins reused throughout—zero garbage collection during gameplay. Difficulty scales with score: speed interpolates across 5 milestones (0.45–3.20 t/s), spawn rate decreases linearly.

**Gameplay**: 3 lanes, dodge cars (jump), avoid cones (lane change), collect coins. Polished UI with depth fog, color desaturation, radial speed lines, screen shake on death, green dodge flash. Native touch controls via swipe gesture detection.

### Stack & Technical Highlights
- **Vanilla JavaScript** on HTML5 Canvas 2D — zero dependencies
- **Custom perspective projection** for 3D illusion on 2D surface
- **Object pooling**: 12 obstacles + 24 coins pre-allocated, zero runtime allocations
- **Difficulty scaling**: 5 speed milestones with linear interpolation
- **3-layer parallax**: buildings, trees, grass — same perspective formula as obstacles
- **Depth perception**: variable fog alpha, color desaturation, shadow scaling
- **Visual effects**: radial speed lines, screen shake (420ms quadratic), dodge flash, coin burst
- **Input handling**: keyboard + swipe gesture recognition (30px threshold)

### CTA
Open `index.html` directly in browser or serve with `npx http-server .` — zero build step.
