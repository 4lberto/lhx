# LHX: Attack Chopper — Web Edition

Recreación no oficial, para navegador, del clásico **LHX: Attack Chopper** (Electronic Arts, 1990)
a partir de los datos originales del juego (`LHX0.LIB` … `LHX4.LIB`, `LHX.EXE`, `LHX.DOC`), que están
en `original/` dentro de este repositorio.

Es un juego nuevo escrito desde cero en JavaScript (WebGL con three.js + Web Audio), pero usa
**arte y datos reales extraídos del LHX original** y reproduce su spirit: cabina pixelada, MFDs,
misiles SAM, chaff/bengalas, los cuatro aparatos (Apache, LHX, Black Hawk y Osprey con modo avión),
los tres teatros (Golfo/Libia, Asia/Vietnam, Europa/RDA) y seis misiones con nombres de escenarios
originales.

## Cómo se juega

Servidor local (ya está corriendo en el puerto **8090**):

```
python3 serve.py 8090            # sirve la raíz del repo en http://0.0.0.0:8090
```

Abre `http://<ip-de-la-máquina>:8090/` en el navegador (escritorio, teclado).

1. **START MISSION** → elige teatro y escenario (FREE FLIGHT es el tutorial).
2. En el briefing (escritorio original del juego) elige aeronave con `◄` `►` y pulsa **LAUNCH**.
   En pantallas verticales/estrechas (móvil o panel lateral) el vuelo ocupa toda la pantalla con
   un HUD y un panel inferior con los MFD ampliados; en pantallas horizontales se usa la cabina
   original 4:3.
3. En vuelo:
   - `5` colectivo máximo para despegar; `3` = 50% (hover); `1`–`4` presets; `6`/`7` ±10%.
   - Flechas o teclado numérico (`8/2/4/6`, `5` centra) = cyclic; `Q`/`E` = rudder; `G` tren.
   - `Espacio` dispara, `[` `]` cambia de arma, `Enter`/`Tab` siguiente objetivo, `'` objetivo bajo la mira.
   - `+` `-` zoom de la vista (×1 a ×6, como el «Zoom In / Zoom Out» original), `C` chaff, `F` bengalas, `R` jammer radar, `I` jammer IR, `,` `.` zoom del radar.
   - `A`/`S`/`D` cambian los modos de los MFD (y `Shift+` al revés).
   - `F1` cabina, `F2` mástil, `F3` mapa táctico, `F5` vista exterior, `F9` satélite, `Retroceso` oculta la cabina.
   - `P`/`Esc` pausa, `Ctrl+Q` abortar, `Ctrl+R` reabastecer (renunciando a la puntuación), `T` ×2 tiempo, `M` silencio.
   - Con el **Osprey**: `V` alterna helicóptero ⇄ avión cuando vas alto y rápido.

## Misiones

| Teatro | Escenario | Título | Objetivo |
|---|---|---|---|
| ESPAÑA (Guadalajara) | `DEMO.S` | DEMO · GUADALAJARA | demo sobre topografía real de Guadalajara: vuela hacia las sierras y destruye 4 blancos |
| GULF (Libia) | `FREE.S` | FREE FLIGHT | tutorial: despegar y destruir 4 blancos |
| GULF (Libia) | `STRIKEA.S` | ALPHA STRIKE | 2 baterías SA-6 + radar (ojo con los aliados) |
| ASIA (Vietnam) | `PILOT.S` | DUSTOFF | recoger al piloto derribado y volver a la base |
| ASIA (Vietnam) | `CONVOY.S` | TRUCK CONVOY | destruir la fuerza blindada; conservar ≥3 vehículos del convoy |
| EUROPE (RDA) | `PALACE.S` | PALACE | búnker de mando + 2 radares (Hellfire/cohetes) |
| EUROPE (RDA) | `INTERCEP.S` | AERIAL INTERCEPT | derribar 4 MiG-27 antes de que bombardeén la base |

## Lo que es original del LHX (extraído de los `.LIB`)

- **Paleta VGA** (`palette.2`), formato EALIB + LZSS descifrado en `tools/lzx.py`.
- **Cabinas VGA 320×200** de AH-64A Apache, LHX, V-22 Osprey y UH-60 Black Hawk
  (`CP_AP2`, `CP_LHX2`, `CP_OSP2`, `CP_BLK2`): se usan tal cual, con la ventana de cielo transparente
  y los MFD redibujados en vivo sobre sus pantallas.
- **Pantallas de menú**: mapa del mundo (`TOUR2`), escritorio de briefing (`DESK2`), medallas
  (`MEDALS2`), tira de aeronaves (`SELECT2`), etc.
- **Escenarios y títulos** tomados de `LHX2/scenario.bin` y `LHX3/*.S` (Alpha Strike, Dustoff,
  Truck Convoy, Palace, Aerial Intercept, Free Flight…). Frases como *THE PILOT IS NOW ON BOARD* son
  del propio juego.
- **Guadalajara (España)**: teatro adicional para la misión DEMO, a escala real: recuadro de 72×72 km centrado en 40.78°N, 3.25°O (Guadalajara, valle del Henares, Alcarria, Sierra de la Cabrera y Sierra Norte), con alturas SRTM (Terrain Tiles, AWS Open Data) e imagen Sentinel-2 cloudless de EOX IT Services GmbH (CC BY 4.0). Se descarga con `tools/fetch_guadalajara.py`.
- **Terreno**: los tres teatros georreferenciados del proyecto
  [kznsq/lhx-attack-chopper-gpu](https://github.com/kznsq/lhx-attack-chopper-gpu) (MIT) con
  Sentinel-2 cloudless 2016 © EOX IT Services GmbH (datos modificados Copernicus Sentinel 2016, CC BY 4.0),
  Terrain Tiles de AWS Open Data (SRTM, GMTED…), © OpenStreetMap contributors (ODbL) y los cerros
  del juego original. Se remuestrean a 257×257 (relieve) + textura 2048² + minimapa.

## Lo que es nuevo

- Motor de vuelo arcade (helicóptero + modo avión del Osprey), armas (cañón, cohetes, Hellfire,
  Stinger/Sidewinder), contramedidas, IA de SAM/AAA/vehículos/aviación, objetivos y debriefing.
- Modelos 3D procedurales (low-poly, inspirados en las siluetas del original) en `js/models.js`.
- Detalle procedural del terreno en el shader (fbm en coordenadas de mundo que se intensifica al
  acercarse al suelo): rompe la textura satelital de ~16 m/píxel y hace evidente la velocidad y la altura.
- Relieve aumentado al cargar (`js/terrain.js`): rejilla 513×513, exageración vertical por teatro y
  relieve procedural determinista (ondulaciones suaves + crestas/escalones en zonas altas); física y
  render usan la misma rejilla.
- **Instrumentos de cabina vivos** sobre el arte original: aguja de velocidad, altímetro (aguja + dígitos),
  VSI, bola de horizonte (actitud), contadores de chaff/bengalas, pantalla RWR (amenazas por rumbo) y en
  el Osprey indicadores de ALT/SPD/VSI/TILT.
- MFD programables (CAM / WPN / OBJ / TGT / MAP / SYS) dibujados en canvas 320×200, HUD, mapa táctico.
- Pantalla central (MFD) con tres páginas principales que se cambian con `A`/`S`/`D`: **CAM** (cámara de
  objetivo: vista 3D ampliada del objetivo seleccionado, encuadrada automáticamente), **WPN** (munición)
  y **OBJ** (objetivos de la misión), además de TGT/MAP/SYS.
- Sonido procedural con Web Audio (rotor, turbina, cañón, explosiones, alarmas, radio).
- Menús y briefing en HTML/CSS con el arte original como fondo.

## Estructura

```
index.html, css/style.css     interfaz y pantallas
serve.py                      servidor estático (Cache-Control: no-store) de la raíz del repo
js/config.js                  aeronaves, armas, tipos de unidad
js/missions.js                teatros y 6 misiones
js/terrain.js                 altura del terreno desde los datos compactos
js/game.js                    simulación (vuelo, IA, armas, objetivos)
js/view.js                    render WebGL: terreno, cielo, unidades, efectos, cámaras
js/models.js                  modelos procedurales
js/hud.js                     cabina, MFDs, HUD y mapa táctico (canvas 320×200)
js/audio.js                   síntesis de sonido
js/main.js                    carga de assets, menús, entrada, bucle principal
assets/cockpit/*.png          cabinas originales con el cielo transparentado
assets/menu/*.png             arte original de menús
assets/theatre/*.jpg|json     texturas, minimapas y relieves de los 3 teatros
vendor/three.module.min.js    three.js r160 (MIT)
original/                     archivos DOS originales del LHX (LHX.EXE, LHX0-4.LIB, LHX.DOC…)
tools/
  fetch_guadalajara.py        descarga relieve (terrarium z12) y Sentinel-2 cloudless (EOX) de Guadalajara → tools/_ref/terrain/guadalajara*
  lzx.py                      extractor EALIB (LZSS) → tools/extracted/
  pic.py                      decodificador PXPK (.PIC) → tools/extracted_png/
  build_assets.py             genera assets/ a partir de tools/extracted y tools/_ref
  extracted/                  .LIB descomprimidos (intermedio, regenerable)
  extracted_png/              .PIC decodificados a PNG (vista previa)
  _ref/terrain/               datos de referencia de teatros descargados de kznsq/lhx-attack-chopper-gpu
```

Regenerar assets desde cero (desde la raíz del repo):

```
python3 tools/lzx.py original tools/extracted
python3 tools/pic.py tools/extracted tools/extracted_png
python3 tools/build_assets.py
```

El servidor corre como servicio de usuario systemd (`~/.config/systemd/user/lhx-web.service`,
puerto 8090): `systemctl --user status lhx-web`.

## Créditos

- *LHX: Attack Chopper* © 1990 Electronic Arts. Diseño y dirección: Brent Iverson. Proyecto no oficial,
  sin afiliación con EA. El arte original pertenece a sus autores.
- Terreno: kznsq/lhx-attack-chopper-gpu (MIT), Sentinel-2 cloudless 2016 © EOX IT Services GmbH
  (CC BY 4.0), Terrain Tiles (AWS Open Data), © OpenStreetMap contributors (ODbL).
- three.js © three.js authors (MIT).
