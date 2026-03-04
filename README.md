# Pokemon Mega Kael

Proyecto web (Pixi + TypeScript) de `pokemon-mega-kael`.

## Instalacion Muy Facil

### Opcion 1 (Windows, 1 clic)
1. Instala Node.js LTS: https://nodejs.org/
2. Descarga/clona este repositorio.
3. Haz doble clic en `run-local.bat`.
4. Abre `http://localhost:5173`.

### Opcion 2 (macOS/Linux)
1. Instala Node.js LTS.
2. Ejecuta:

```bash
chmod +x run-local.sh
./run-local.sh
```

3. Abre `http://localhost:5173`.

### Opcion 3 (manual)
```bash
npm install
npm run gen-maps
npm run dev
```

## Scripts utiles
- `npm run setup` instala dependencias, genera mapas y valida contenido.
- `npm run dev` inicia servidor local.
- `npm run build` compila produccion.
- `npm run preview` previsualiza build.
- `npm run test:content` valida mapas/dialogos.
- `npm run test:evolution` valida reglas de evolucion (nivel/piedra/trade/special) en el rango Gen3.
- `npm run gen-gen3-data` regenera datos de especies/evoluciones Gen3.

## Importar Pokemon desde .sav (GBA Gen3)
Dentro del juego:
1. Abre `MENU START` con `Enter`.
2. Elige `Importar .sav GBA` o entra a `PokePark` y pulsa `I`.
3. Selecciona tu archivo `.sav` de FireRed/LeafGreen/Emerald/Ruby/Sapphire.
4. Los Pokemon compatibles se guardan en `PokePark` (no entran directo al equipo).
5. En `PokePark`, usa `Z` para retirar al equipo y `C` para enviar el activo.

Notas:
- Solo se importan especies soportadas actualmente por este proyecto.
- Si el equipo esta lleno (6), retira/enviar primero desde `PokePark`.

## Estado de Gameplay (actual)
- Base de datos expandida a especies Gen3 (`1..386`) con stats/tipos/catch rate.
- Sistema de efectividades de tipo activo en batalla (super efectivo, resistido, inmune).
- Pokedex en `Menu Start` con progreso en tiempo real y filtros (modo, tipo y bioma), busqueda por nombre/ID y objetivo rastreable (`T`).
- Evolucion por nivel automatica cuando aplica (incluye reglas de felicidad/horario).
- Evolucion por objeto desde menu de equipo (`E`): piedras y trade-items.
- Evoluciones por intercambio ahora soportan requisitos dobles (ej. `Cable Link` + item especial).
- Caso especial Nincada->Shedinja implementado cuando hay Pokeball y espacio disponible.
- Encuentros salvajes mezclan fauna de zona + pool global para hacer posible completar el dex.
- Curvas de encuentro por bioma/progreso para que la distribucion salvaje sea mas coherente.
- Tutoriales contextuales dinamicos: tienda, compra de suministros y uso de evolucion por objeto.
- Nuevas zonas opcionales con contenido: `Moss Grove`, `Tide Port`, `Signal Tower` y `Ashen Dojo`.
- Side quests adicionales (patrullas, manifiesto de puerto, cadena de mensajeria, enlace postgame).
- Nuevas cadenas secundarias conectadas a mid/late game: calibracion de torre, pruebas del dojo y rele regional.
- Side quests ahora inician de forma contextual (al entrar en su flujo), para no saturar el diario principal.
- Pulido de movimiento del protagonista: aceleracion/frenado corto, control lateral mas firme y animacion de marcha mas fluida.
- Guardado reforzado en overworld: checkpoints por movimiento, guardado al ocultar/cerrar pestaña y antes de entrar a batalla.

## Validaciones recomendadas
- `npm run test:content` valida mapas, warps y dialogos referenciados.
- `npm run test:evolution` valida reglas de evolucion soportadas.
- `npm run test:quests` valida coherencia de quests (dependencias, eventos y ciclos).
- `npm run test:progression` simula una run completa (main + side + postgame) y detecta bloqueos.
- `npm run test:save` valida cobertura de hooks criticos de guardado.

## Publicar en GitHub
1. Sube este repositorio completo.
2. No borres `LEGAL_DISCLAIMER.txt`.
3. Mantén visible este disclaimer en README y en el juego.

## Disclaimer Legal
ESTE JUEGO FUE CREADO POR RICARDO ROMERO CON EL UNICO FIN DE ENTRENERSE A SI MISMO, NO ESTA AUTORIZADO BAJO NINGUN CONCEPTO QUE NADIE JUEGE O LUCRE CON EL JUEGO DE NINGUNA MANERA, TODAS Y CADA UNA DE LAS CREATURAS, TEMATICAS, Y TODO  LO QUE TENGA QUE VER CON POKEMON ES MERAMENTE DE NINTENDO, NO PRETENDO DE NINGUNA FORMA QUE NADIE MAS QUE YO MISMO PUEDA USAR ESTE SISTEMA DADO QUE LO HICE CON MIS CONOCIMIENTOS DE INGENIERIA Y LO HAGO CON EL UNICO FIN DE PASAR UN RATO AGRADABLE, CUALQUIER OTRO USO QUE ALGUIEN MAS QUE NO SEA YO, INDEPENDIENTE DEL QUE SEA, LE DE, ESTA MAL E INCURRE EN RIESGOS LEGALES CONTRA NINTENDO, BAJO SU PROPIO RIESGO


## Documentacion Tecnica
- Mapa maestro del sistema: `docs/SYSTEM_MASTER_MAP.md`
