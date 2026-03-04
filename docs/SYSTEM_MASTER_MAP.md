# Pokemon MEGA Kael - Mapa Maestro del Sistema

Ultima actualizacion: 2026-02-24
Estado estimado global: 99%
Objetivo de este documento: tener una vista completa para mantener, extender y escalar el juego sin perder coherencia.

## 1) Snapshot rapido

- Engine/UI: Pixi.js + TypeScript.
- Modos: Story + History.
- Pokedex: Gen3 (1..386) con captura, visto/capturado, track de objetivo.
- Mapas: 14.
- NPCs: 63.
- Warps: 28.
- Dialogos: 86 keys.
- Quests: 24 (main + side + postgame).
- Guardado: 3 slots por modo + backup + migracion.
- Batalla: dano tipo Pokemon, tipo/efectividad, criticos, precision, PP real, estados, Struggle, equipos de entrenador multiples.
- Importacion: .sav GBA Gen3 a PokePark.

## 2) Como correr y validar

### Desarrollo

```bash
npm install
npm run gen-maps
npm run dev
```

### Build

```bash
npm run build
```

### Validaciones clave

```bash
npm run test:content
npm run test:evolution
npm run test:battle
npm run test:encounters
npm run test:quests
npm run test:progression
npm run test:save
```

## 3) Controles

### Overworld

- `WASD` o flechas: mover
- `Shift`: correr
- `Z`: interactuar/confirmar
- `Enter`: menu Start
- `TAB`: menu equipo
- `1..6`: cambiar Pokemon activo rapido
- `Q`: resumen de mision

### Menus

- Party: `W/S`, `Z` confirmar, `E` evolucion item, `V/B/F/R` items
- Pokedex: `W/S` mover, `A/D` tipo, `Q/E` modo, `C` filtro zona, `F` buscar, `R` limpiar, `T` track, `Z` detalle
- PokePark: `Z` retirar, `C` enviar activo, `I` importar .sav

### Batalla

- `WASD/Flechas`: seleccionar movimiento
- `Z`: confirmar ataque
- `C`: capturar (solo salvajes)
- `V`: Potion
- `B`: Super Potion
- `F`: Full Restore
- `N`: Antidote
- `X`: huir (solo salvajes)
- `Z` en dialogo: avanzar paginas de log

## 4) Inventario de contenido

## Mapas y conexiones

- `pallet_town`: npcs=10, warps -> `route_north`, `kael_home`, `ilex_lab`, `field_clinic`
- `route_north`: npcs=10, warps -> `pallet_town`, `route_lakeside [req:defeat_trainer_scout]`, `moss_grove [req:defeat_trainer_scout]`
- `route_lakeside`: npcs=6, warps -> `route_north`, `route_canyon [req:defeat_trainer_ace_mila]`, `tide_port`
- `route_canyon`: npcs=4, warps -> `route_lakeside`, `route_ruins [req:pass_route_canyon]`, `signal_tower`
- `route_ruins`: npcs=5, warps -> `route_canyon`, `ruins_shrine [req:pass_ruins_depth]`, `ashen_dojo`
- `ruins_shrine`: npcs=3, warps -> `route_ruins`, `final_summit [req:shrine_trial_done]`
- `final_summit`: npcs=2, warps -> `ruins_shrine`
- `moss_grove`: npcs=6, warps -> `route_north`, `route_ruins [req:pass_route_canyon]`
- `tide_port`: npcs=5, warps -> `route_lakeside`, `field_clinic [req:dock_manifest_done]`
- `signal_tower`: npcs=3, warps -> `route_canyon`
- `ashen_dojo`: npcs=3, warps -> `route_ruins`
- `kael_home`: npcs=2, warps -> `pallet_town`
- `ilex_lab`: npcs=2, warps -> `pallet_town`
- `field_clinic`: npcs=2, warps -> `pallet_town`

## Quests (24)

Mainline:
- `kael_intro`
- `lab_visit`
- `route_trial`
- `clinic_check`
- `lakeside_clearance`
- `ruins_recon`
- `shrine_entry`
- `shrine_trial`
- `summit_finale`

Side/midgame:
- `home_ledger`
- `supply_run`
- `route_field_briefing`
- `lake_ledger`
- `grove_patrol`
- `dock_manifest`
- `tower_calibration`
- `northline_sparring`
- `courier_chain`
- `dojo_trials`
- `grove_relic_link`
- `medic_roundtrip`
- `ruins_signal_bridge`

Postgame:
- `regional_relay`
- `postgame_liaison`

Nota: la progresion y dependencia de eventos se valida automaticamente con `test:quests` + `test:progression`.

## 5) Sistemas nucleares

## Overworld y exploracion

Ubicacion principal: `src/scenes/OverworldScene.ts`

Incluye:
- Carga/render de mapas LDtk-like desde `public/assets/maps/*.json`.
- Colisiones, camara, warps, grass zones, heal zones.
- Sistema de interaccion con NPC.
- Tutoriales contextuales por zona/progreso.
- HUD de estado/mision/track de Pokedex.

Encuentros salvajes:
- Pool por zona + pool global por bioma/progreso.
- Sesgo a especies faltantes/no vistas y al objetivo trackeado.
- Rare chance por mapa avanzado (ruins/summit).

## Batalla

Archivos:
- `src/engine/BattleManager.ts`
- `src/scenes/BattleScene.ts`

Lo que ya tiene:
- Formula de dano estilo Pokemon (con STAB, random, type chart, stages).
- PP real en jugador/enemigo.
- Precision y fallo.
- Criticos.
- Struggle con recoil.
- Orden de turno por velocidad + stages + penalizacion por par�lisis.
- Estados no volatiles: poison, burn, paralysis, sleep, freeze.
- Logica por turno:
  - sleep/freeze/paralysis pueden bloquear accion
  - residual poison/burn
  - burn reduce ataque fisico
- Aplicacion de estados:
  - secundarios: Poison Sting, Ember/Flame Wheel, ThunderShock/Spark, Lick, Powder Snow
  - status move: Hypnosis/Sing para sleep
- UI de estado en panel HP: `[BRN][PSN][PAR][SLP][FRZ]`.
- Curacion de estado en batalla con Full Restore y Antidote.
- Entrenadores con equipo multiple (hasta 6 en config, actualmente generado 2-4 tipico).
- Persistencia de estado del equipo jugador durante un mismo combate al hacer switch.

## Progresion / Quests / Recompensas

Archivos:
- `src/engine/QuestManager.ts`
- `src/engine/Game.ts`

- Quests con dependencias, start event opcional, objetivos por eventos.
- Journal/activo en HUD.
- Recompensas: xp, creditos, items, heal, unlockEvent.

## Captura / Pokedex

Archivos:
- `src/engine/Game.ts`
- `src/scenes/BattleScene.ts`
- `src/scenes/OverworldScene.ts`

- Captura en salvajes con pokeball/great/ultra.
- Bonus por estado alterado del enemigo.
- Pokedex con `seen/captured`, filtros y objetivo trackeado.
- Encuentros priorizan faltantes para acelerar completismo.

## Evolucion

Archivos:
- `src/data/evolutions.ts`
- `src/engine/Game.ts`
- `src/data/items.ts`

- Nivel, piedras, trade items, requerimientos especiales.
- Soporte de casos especiales (ej. Nincada->Shedinja con condiciones).

## Inventario / Economia / Tienda

Archivos:
- `src/data/items.ts`
- `src/scenes/OverworldScene.ts`
- `src/engine/Game.ts`

- Items de curacion, captura y evolucion.
- Tienda escalada por progreso (mid/late unlock).

## Guardado

Archivos:
- `src/engine/Game.ts`
- `src/scenes/OverworldScene.ts`

- 3 slots x modo (Story/History) con backup.
- Hooks de guardado: visibilidad/pagehide + checkpoints de movimiento + antes de batalla + onExit.
- Migracion de version y hardening de parseo.

## PokePark + Importacion .sav GBA

Archivos:
- `src/engine/Gen3SaveImporter.ts`
- `src/engine/Game.ts`
- `src/scenes/OverworldScene.ts`

- Importa desde saves Gen3 (FR/LG/E/S/R).
- Deposita en PokePark y permite retiro al party.

## 6) Donde tocar cada cosa (guia rapida de mantenimiento)

Agregar/editar mapas:
- `scripts/generate-maps.mjs`
- luego `npm run gen-maps`

Agregar/editar dialogos:
- `public/data/dialogues.json`

Agregar/editar quests:
- `src/engine/QuestManager.ts`
- validar: `npm run test:quests` + `npm run test:progression`

Ajustar balance de encuentros:
- `src/scenes/OverworldScene.ts` (`_pickWildEncounterSpecies`, `_getGlobalEncounterPool`, pesos)

Ajustar mecanicas de combate:
- `src/engine/BattleManager.ts`
- UI/control de batalla: `src/scenes/BattleScene.ts`

Agregar species/moves base:
- `src/data/pokedex.ts`
- dataset: `src/data/gen3_pokedex_data.json`
- regenerar dataset: `npm run gen-gen3-data`

Ajustar items y economia:
- `src/data/items.ts`
- menus de uso/compra: `src/scenes/OverworldScene.ts`, `src/scenes/BattleScene.ts`

Ajustar visual/UI moderno (3DS era):
- `src/ui/NDSOverlay.ts` - overlay ambiental (sin scanlines)
- `src/ui/HPBar.ts` - barra HP moderna con glow
- `src/ui/DialogBox.ts` - panel claro, sans-serif
- Fuentes de pantalla: 'Segoe UI'/'Trebuchet MS' (sin monospace)
- `index.html` - quitar pixelated rendering, shell moderno

Ajustar sprites/assets:
- `public/assets/...`
- aliases de carga: `src/engine/AssetLoader.ts`

## 7) Mapa de archivos importante

Core engine:
- `src/engine/Game.ts`
- `src/engine/BattleManager.ts`
- `src/engine/QuestManager.ts`
- `src/engine/InputManager.ts`
- `src/engine/LDtkParser.ts`

Scenes:
- `src/scenes/TitleScene.ts`
- `src/scenes/StoryIntroScene.ts`
- `src/scenes/OverworldScene.ts`
- `src/scenes/BattleScene.ts`
- `src/scenes/EndingScene.ts`

Data:
- `src/data/pokedex.ts`
- `src/data/gen3_pokedex_data.json`
- `src/data/evolutions.ts`
- `src/data/typeChart.ts`
- `src/data/items.ts`

Content:
- `scripts/generate-maps.mjs`
- `public/assets/maps/*.json`
- `public/data/dialogues.json`

## 8) QA automatizada (que garantiza cada test)

- `test:content`: integridad de mapas, warps, dialog keys.
- `test:evolution`: cobertura de reglas evolutivas (sin unsupported).
- `test:battle`: cobertura mecanica de combate (PP, precision, criticos, estados, equipos trainer, UI status, etc).
- `test:encounters`: sesgo de encuentros + bonus de captura por estado.
- `test:quests`: coherencia de dependencias y productores de eventos.
- `test:progression`: simulacion de run completa sin bloqueos.
- `test:save`: cobertura de hooks criticos de guardado.

## 9) Roadmap para cerrar 100% y dejar base AAA-modable

Fase A (muy alta prioridad, 2-4 sesiones)
- Reglas canon finas de estados y duraciones/chances por gen objetivo.
- Mas movimientos de estado y secundarios por tipo (sleep/paralyze/burn/poison/confuse seeding mas rico).
- Ajustar AI enemiga para elegir movimientos por contexto (no random puro).

Fase B (alta prioridad, 3-6 sesiones)
- Equipos de entrenador definidos por plantilla (no solo generados por heuristica).
- Rematches + escalado postgame.
- Tiendas por mapa con stock/tiers por region.

Fase C (media prioridad, 4-8 sesiones)
- Side quests opcionales adicionales por NPCs claves.
- Eventos narrativos mas visuales (escenas con sprites y transiciones).
- Pulido de UX (menu tuning, accesibilidad, telemetria de errores).

Fase D (expansion fuerte, largo)
- Sistema de habilidades/abilities.
- Naturalezas/IV/EV (si decides fidelidad avanzada).
- Mas modos de endgame (liga/torre/ranked local).

## 10) Orden recomendado de mejora (que, cuando, donde)

1. Estabilizar base (siempre primero)
- Ejecutar toda la suite de tests.
- Si falla, no agregar contenido nuevo hasta corregir.

2. Mecanica antes que contenido
- Ajusta BattleManager + tests de batalla.
- Luego tunea encuentros/captura.

3. Contenido despues del balance
- Agrega mapas/dialogos/quests.
- Regenera mapas y revalida progresion.

4. UX y visual al final de cada bloque
- HUD, menus, legibilidad, tutoriales contextuales.

5. Cierre de release
- Build + pruebas completas + checklist legal + README/docs.

## 11) Checklist para cada PR/cambio grande

- [ ] `npm run test:content`
- [ ] `npm run test:evolution`
- [ ] `npm run test:battle`
- [ ] `npm run test:encounters`
- [ ] `npm run test:quests`
- [ ] `npm run test:progression`
- [ ] `npm run test:save`
- [ ] `npm run build`
- [ ] Verificar flujo Story + History manualmente (inicio, combate, guardado, quest, menu)

## 12) Riesgos actuales conocidos

- README tiene temas de encoding heredados en algunos textos.
- La AI enemiga todavia es simple (seleccion aleatoria entre moves con PP).
- Faltan mas mapas/eventos de endgame para sentir "campania extensa" total.

## 13) Si quieres que yo continue desde aqui

Siguiente bloque recomendado por impacto:
- AI contextual de combate + plantillas fijas de equipos trainer por NPC clave.

Archivos principales para ese bloque:
- `src/engine/BattleManager.ts`
- `src/scenes/BattleScene.ts`
- `src/scenes/OverworldScene.ts`
- `scripts/validate-battle-coverage.mjs`

---

Este documento esta pensado para mantenerse vivo. Si cambias sistemas, actualiza primero secciones 1, 4, 5 y 8.
