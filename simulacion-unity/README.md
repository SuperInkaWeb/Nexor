# Simulación 3D de la bodega (Unity)

Gemelo digital con el diseño de la línea completa: área de proceso (empaque, banda, brazo clasificador), estación de inventario, pasillo de AMR, cuartos fríos de vidrio (Congelado y Refrigerado), zona de Secos, sala de control, 4 muelles y camiones. Dentro de cada cuarto están los racks del Centro de Control (4 racks × 3 niveles × 5 posiciones). La página **Simulación 3D** (`/simulacion`) carga esta simulación en WebGL. Desde su formulario **Nueva orden** se escriben tres tipos de orden:

- **Nueva estiba (entrada):** se registra la ENTRADA, el brazo arma la estiba en su puesto (`REC-B01` CG, `B02` RF, `B03` SC; `B04…B06` son de espera) y, si se pide, el AMR la pasa por la estación de inventario y el AGV la sube al rack.
- **Traslado:** entre racks del mismo cuarto lo hace solo el AGV; a otro cuarto, AGV → soporte de despacho → AMR → soporte de recepción → AGV; también a recepción o al puesto de caducados (`CAD-P01…P08`).
- **Salida:** por producto (plan FEFO/FIFO) o por estiba. El AGV la deja en el soporte de despacho, el AMR la lleva al muelle (`DSP-M1…M4`) y sube al camión. Se registran el TRASLADO al muelle y la SALIDA.

## Recepción de camiones (versión 3)

En el panel **Recepción de camiones · muelle 4** de la página se programan los camiones del día (hora, placa, proveedor y cuántas estibas trae de cada zona; máximo 33). Al pulsar **Llegó: iniciar descarga**, la página arma el aviso de despacho (una estiba por código, con producto, lote, producción y vencimiento del catálogo) y lo envía a Unity:

1. **Llegada:** la tractomula entra en reversa al patio, abre las puertas y atraca en el muelle 4 (calzos, seguro y rampa). Se revisan sellos y la temperatura del furgón.
2. **Descarga:** el **AGV de muelle** (`AGV-M1`, relevo `AGV-M2`) entra al furgón por la columna de cada estiba (3 en fondo × 11 filas), la toma por el lado de 0,8 m y sale en reversa.
3. **Inventario en línea:** al pasar la puerta, el **pórtico RFID y la cámara** leen la estiba (evento `LECTURA`) y la báscula del puesto de entrada (`M4-E1…E3`) la pesa.
4. **Guardado:** **AMR-03 o AMR-04** la llevan al soporte de recepción del cuarto y el **AGV del cuarto** la sube al rack (posición cercana a la puerta, nivel bajo primero).
5. **Registro:** cuando la estiba queda en su rack, la página registra la **ENTRADA** en esa posición. Así el inventario se llena estiba por estiba y coincide con la escena.

Solo un AGV de muelle trabaja a la vez en el frente del muelle (el pasillo es angosto); si baja de 35 % de batería se va a su cargador y entra el otro. Mientras un camión descarga en M4, no se despacha por ese muelle (el soporte `DSP-M4` se corrió al este). Un segundo camión que llega antes de tiempo espera en el patio. Si la página se recarga a mitad de una recepción, el camión queda *Interrumpido* y se reanuda con las estibas que faltan.

Los códigos de ubicación son los mismos del Centro de Control. Con *Registrar en el inventario* (activo por defecto), cada orden queda en Movimientos (dispositivo `SIM-UNITY`), así Unity y la página muestran lo mismo. Los movimientos que se registran en otras pantallas también aparecen en la escena, hechos por los robots.

## Conexión con el Centro de Control (Vercel)

La escena muestra el inventario real:
- Estibas en su posición (`CG-R01-N2-P03`…).
- Posiciones libres en verde.
- Color **por zona** o **por vencimiento**: vigente verde, FEFO naranja, caducado rojo.
- Contador de llenas/libres sobre cada cuarto.
- Con **clic** en una estiba o posición se ve su detalle: producto, lote, cantidad, vencimiento.

Hay dos formas de conectarla:
- **En la página `/simulacion` (WebGL):**
  - La página lee el inventario y lo envía a Unity.
  - Cada 10 s revisa si cambió y, si cambió, la escena se ajusta sola por diferencias: mueve, crea o retira estibas.
- **En el Editor o en escritorio:**
  1. En el panel de la esquina, botón **Datos**, escribe la URL (`https://centro-control-bodega.vercel.app`) y una **API key** de *Robots y claves*.
  2. Pulsa **Conectar**. Unity lee `GET /api/v1/existencias` cada 10 s.
  - La clave se guarda solo en ese equipo (PlayerPrefs).

## Estiba estable y sin traspasos

- **Estiba 1.200 × 800 de base perimetral (4 vías):** apoya plana en los rieles del soporte y en la plataforma del AMR.
- **Carga:** 8 canastillas de 400 × 600 × 220 en 2 capas, con las más pesadas abajo (55 %), hoja separadora, tapa, esquineros y film.
- **Alto 0,595 m:** cabe en cada nivel del rack con holgura para levantarla.
- **Plataforma del AMR:** 540 × 960 mm, con caucho antideslizante y 4 conos de centrado.
- **AGV:** gira cerca del mástil (radio 1,17 m con carga) y así cabe en pasillos de 2,9 m.
- **Anticolisión:** cada robot frena si otro entra en la franja que va a recorrer y espera a que el círculo de giro esté libre antes de girar.
- **Detector de interferencias (`Interferencias.cs`):** revisa 10 veces por segundo robots, horquillas, estibas, racks, muros y soportes. En el panel debe decir «Sin interferencias». Cualquier contacto queda en la bitácora de la página.

## Requisitos

- Unity **6000.0.38f1** (Unity 6) con el módulo **WebGL Build Support** (también sirve 2022.3 LTS).
- No necesita modelos ni paquetes extra: la bodega, las estibas y los robots se arman con primitivas. El proyecto usa el render Built-in y funciona con el Input Manager clásico o con el paquete Input System.

## Abrir el proyecto

1. Clona el repositorio.
2. En Unity Hub: **Add › Add project from disk** y elige la carpeta `simulacion-unity`. Unity Hub ya sabe que es 6000.0.38f1. La primera vez tarda unos minutos importando.
3. Menú **Simulación bodega › 1. Crear escena de la bodega** y luego **Play**. La simulación se arma sola.
   - Para probar sin la página: botones del panel o teclas **O** (organizar) y **D** (despachar).

## Publicar en el Centro de Control

1. Menú **Simulación bodega › 2. Construir WebGL para el Centro de Control**.
2. Como el proyecto está dentro del repositorio, propone la carpeta `../centro-control/public`; acepta.
   - Compila sin compresión (Vercel ya comprime) y deja `simulacion.loader.js`, `.data`, `.framework.js` y `.wasm` en `centro-control/public/unity/Build/`.
3. Haz commit de esa carpeta y push a `main`. Vercel despliega y la página `/simulacion` la carga.

## Controles

| Acción | Ratón o teclado |
| --- | --- |
| Girar la cámara | Arrastrar con clic izquierdo o derecho |
| Mover la cámara | Mayús + arrastrar, o clic central |
| Acercar | Rueda |
| Vistas | 1 general · 2 congelado · 3 refrigerado · 4 seco · 5 muelles · 6 proceso · 7 muelle 4 (recepción) |
| Detalle | Clic en una estiba o posición libre |
| Seguir un robot | F (Esc para soltar) |
| Panel interno | H |

Colores de la luz de cada robot:
- Verde: disponible.
- Cian: en movimiento.
- Morado: con carga.
- Naranja: esperando paso.

## Cómo funciona

| Archivo | Qué hace |
| --- | --- |
| `Simulacion.cs` | Arranque automático. Crea la bodega, la cámara, la luz, el gestor de órdenes y el puente web. |
| `Escenario.cs` | Parte fija del diseño: edificio, proceso, brazo, inventario, muelles, camiones y cuartos fríos. |
| `Bodega.cs` | Racks, soportes de recepción/despacho, red de caminos, ubicaciones y contador por zona. |
| `MarcaPosicion.cs`, `Seleccion.cs` | Posiciones libres y clic para ver el detalle. |
| `Interferencias.cs`, `Obstaculo.cs`, `Geometria2D.cs` | Detector de traspasos y huellas de los robots. |
| `ClienteCentroControl.cs` | Conexión directa con la API desde el Editor o escritorio. |
| `Grafo.cs` | Calcula rutas con A*. El pasillo principal tiene dos carriles de un solo sentido: sur → este, norte → oeste. |
| `Robot.cs` | Tracción diferencial con perfil trapezoidal (1,5 m/s sin carga, 1,0 m/s con carga, 0,5 m/s²). Se detiene detrás de otro robot. |
| `RobotAMR.cs` | 4 AMR elevadores de 1.000 × 560 × 330 mm. Entran bajo el soporte y suben la plataforma de 330 a 430 mm. |
| `RobotAGV.cs` | Apilador de la zona (uno por cuarto). Sube la estiba a 0 / 0,755 / 1,485 m (niveles 1, 2 y 3). |
| `GestorRecepcion.cs` | Recepción de camiones: llegada, descarga con el AGV de muelle, lecturas, relevo por batería y órdenes de guardado. |
| `CamionRecepcion.cs` | Tractomula refrigerada de 13,6 m con furgón translúcido, puertas que abren 270° y 33 puestos de estiba. |
| `RobotMuelle.cs` | AGV de muelle de 0,80 m de ancho y horquillas de 1,15 m; radio de giro cargado 1,40 m, solo gira en el pasillo del muelle. |
| `PortalRfid.cs` | Antenas RFID y cámara en la puerta del muelle 4; destellan en verde con cada lectura. |
| `GestorOrdenes.cs` | Valida las órdenes, aparta destinos y reparte soportes, AGV, AMR y muelles por orden de llegada, sin bloqueos. |
| `PuenteWeb.cs` + `Plugins/WebGL/PuenteWeb.jslib` | Comunicación con la página. |
| `HudSimulacion.cs`, `CamaraOrbital.cs`, `Entrada.cs` | Panel interno, cámara y entrada. |
| `Editor/ConstruirWebGL.cs` | Menú para crear la escena y compilar WebGL. |

### Mensajes página → Unity

```js
unityInstance.SendMessage("PuenteWeb", "RecibirOrden", JSON.stringify({
  id: "SIM-1", tipo: "ORGANIZAR", estiba: "376...", origen: "REC-B01", destino: "CG-R01-N1-P01"
}));
unityInstance.SendMessage("PuenteWeb", "RecibirOrden", JSON.stringify({
  id: "SIM-2", tipo: "DESPACHAR", estiba: "376...", origen: "CG-R01-N1-P01", destino: "DSP-M2"
}));
unityInstance.SendMessage("PuenteWeb", "CargarOcupacion", JSON.stringify({ estibas: [{ codigo, ubicacion, sku, lote, cantidad, estado }] }));
unityInstance.SendMessage("PuenteWeb", "Configurar", JSON.stringify({ velocidad: 2, hud: 0, etiquetas: 1, color: "vencimiento", libres: 1 }));
unityInstance.SendMessage("PuenteWeb", "Camara", "CG");
unityInstance.SendMessage("PuenteWeb", "RecibirOrden", JSON.stringify({ id: "W-3", tipo: "NUEVA", estiba: "EST-1", origen: "REC-B01", destino: "CG-R01-N1-P01", sku: "CG-ALA", lote: "L1", cantidad: 8 }));
unityInstance.SendMessage("PuenteWeb", "RecibirOrden", JSON.stringify({ id: "W-4", tipo: "TRASLADO", estiba: "EST-1", destino: "RF-R02-N3-P04" }));
unityInstance.SendMessage("PuenteWeb", "Prueba", "TRASLADO");
unityInstance.SendMessage("PuenteWeb", "RecibirCamion", JSON.stringify({
  id: "CAM-261209-1", placa: "TRK-101", proveedor: "Planta de beneficio", hora: "09:00",
  estibas: [{ codigo: "CAM-261209-1-01", sku: "CG-ALA", producto: "Alas", lote: "L261208-ALA", cantidad: 8, vence: "2027-12-08", peso: 144, zona: "CG" }]
}));
unityInstance.SendMessage("PuenteWeb", "Prueba", "CAMION");   // camión de prueba con 12 estibas
unityInstance.SendMessage("PuenteWeb", "Reiniciar");
```

- Sin `destino`, la orden de organizar elige la primera posición libre de la zona.
- Con `demo: true`, la simulación crea una estiba de prueba.

### Eventos Unity → página

La página escucha `window.addEventListener("simulacion-unity", e => JSON.parse(e.detail))`. Estos son los eventos:

- `LISTO`
- `SELECCION` (clic en una estiba o posición)
- `INTERFERENCIA` (algo se tocó; no debería pasar)
- `ORDEN_ACEPTADA` (con origen y destino definitivos; `recepcion` trae el camión si es el guardado de una estiba recibida)
- `CAMION` (fase `LLEGANDO`, `ATRACADO`, `DESCARGANDO`, `DESCARGADO`, `LIBERADO`, `COMPLETO` y los conteos `total`, `descargadas`, `leidas`, `guardadas`)
- `CAMION_RECHAZADO` (con el motivo: no cabe, códigos repetidos…)
- `LECTURA` (pórtico RFID: estiba, SKU, lote, peso en báscula y temperatura del producto)
- `ETAPA`
- `ORDEN_COMPLETADA`
- `ORDEN_RECHAZADA` (con el motivo)
- `OCUPACION`
- `ROBOTS` (cada 0,5 s: estado, carga, batería y posición)
- `REINICIADA`
