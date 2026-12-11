using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    public enum TipoUbicacion { Recepcion, Transferencia, Rack, Muelle, Caducados, Entrada, Camion }

    /// <summary>Cómo llega un robot a una ubicación: nodo de la red, rumbo y cuánto avanza fuera de la red.</summary>
    public struct Acceso
    {
        public string Nodo;
        public float Rumbo;      // grados: 0 = norte (+Z), 90 = este (+X), 180 = sur, 270 = oeste
        public float Distancia;  // metros desde el nodo hasta dejar la estiba en su sitio
        public bool Valido => !string.IsNullOrEmpty(Nodo);
    }

    /// <summary>Sitio donde se apoya una estiba. Los códigos son los mismos del Centro de Control.</summary>
    public class Ubicacion
    {
        public string Codigo;
        public TipoUbicacion Tipo;
        public string Zona;
        public int Rack, Nivel, Posicion;
        public Vector3 Centro;   // x, z del centro de la estiba; y = altura de la base de la estiba
        public Acceso AccesoAMR;
        public Acceso AccesoAGV;
        public Acceso AccesoMuelle;   // AGV de muelle (descarga de camiones)
        public Estiba Ocupante;
        public string Reserva;   // orden que ya la tiene apartada
        public MarcaPosicion Marca;
        public float Base => Centro.y;
        public bool Libre => Ocupante == null && string.IsNullOrEmpty(Reserva);
    }

    /// <summary>
    /// Bodega con el diseño del chat (edificio, proceso, inventario, cuartos fríos de vidrio,
    /// muelles y camiones) y, dentro de cada cuarto, los racks del Centro de Control:
    /// 4 racks × 3 niveles × 5 posiciones por zona (CG, RF y SC).
    /// Medidas en metros: X crece hacia el este y Z hacia el norte (la Y del plano).
    /// </summary>
    public class Bodega : MonoBehaviour
    {
        // --- Pasillo principal de los AMR (entre las líneas amarillas del diseño, y 6,0 a 8,2 m) ---
        public const float CarrilSur = 6.55f;   // sentido este (+X)
        public const float CarrilNorte = 7.65f; // sentido oeste (−X)
        public const float AlturaSoporte = 0.40f;
        const float X_Inicio = -8.5f, X_Fin = 32.8f;

        // --- Cuartos de almacenamiento ---
        public static readonly string[] ZonasRack = { "CG", "RF", "SC" };
        static readonly Dictionary<string, float> origenZona = new Dictionary<string, float> { ["CG"] = 0.4f, ["RF"] = 10.6f, ["SC"] = 20.8f };
        public static readonly Dictionary<string, string> NombreZona = new Dictionary<string, string>
        {
            ["CG"] = "Congelado", ["RF"] = "Refrigerado", ["SC"] = "Seco",
        };
        static readonly Dictionary<string, string> tituloZona = new Dictionary<string, string>
        {
            ["CG"] = "CONGELADO (−18 °C)", ["RF"] = "REFRIGERADO (0 a 4 °C)", ["SC"] = "SECO (15 a 25 °C)",
        };
        public const float AnchoCuarto = 9.6f;
        public const int Racks = 4, Niveles = 3, Posiciones = 5;
        public static readonly float[] BaseNivel = { 0f, 0f, 0.755f, 1.485f };          // índice = nivel (1..3), como el diseño
        static readonly float[] X_Rack = { 0f, 0.65f, 4.35f, 5.25f, 8.95f };            // centro de cada rack, relativo al cuarto
        static readonly bool[] RackMiraEste = { false, true, false, true, false };     // R01 y R03 dan al este; R02 y R04 al oeste
        const float X_PasilloA = 2.5f, X_PasilloB = 7.1f, X_BaseAGV = 4.8f;
        const float Y_Cruce = 10.5f;                                                   // pasillo transversal y soportes
        const float Y_Posicion1 = 12.4f, PasoPosicion = 1.3f;
        // Soportes separados de los pasillos: el AGV gira junto a ellos (radio 1,17 m) sin tocarlos
        const float X_SoporteRecepcion = 0.75f, X_SoporteDespacho = 8.85f;
        public const float FondoRack = 0.8f, AltoRack = 2.2f;

        // --- Recepción (brazo y estación de inventario), muelles y bases ---
        static readonly float[] X_Recepcion = { -6.7f, -5.5f, -4.3f };
        const float Y_RecepcionBrazo = 10.8f, Y_RecepcionEspera = 3.6f;
        static readonly float[] X_Muelle = { 5f, 13f, 21f, 29f };
        // Soporte de despacho de cada muelle. El de M4 está corrido al este: el frente del muelle 4 es la recepción.
        static readonly float[] X_SoporteMuelle = { 5f, 13f, 21f, 32.2f };
        static readonly float[] Y_SoporteMuelle = { 2.6f, 2.6f, 2.6f, 3.7f };

        // --- Recepción de camiones en el muelle 4 ---
        // El AGV de muelle saca las estibas del furgón (3 en fondo × 11 filas = 33) y las deja en 3 puestos
        // de entrada (M4-E1..E3); de ahí las toman los AMR como cualquier soporte.
        public const float X_MuelleRecepcion = 29f;
        public const float Y_CamionAtracado = -0.45f;                                      // cola del furgón contra la rampa
        public const float Y_PasilloMuelle = 1.5f;                                         // pasillo del AGV de muelle
        public static readonly float[] X_ColumnaCamion = { 28.19f, 29f, 29.81f };          // 3 estibas en fondo (0,8 m + 1 cm)
        public const int FilasCamion = 11;
        public const float PasoFilaCamion = 1.22f;
        static readonly float[] X_EntradaM4 = { 27.7f, 29f, 30.4f };
        const float Y_EntradaM4 = 3.7f;
        static readonly float[] X_BaseMuelle = { 25.6f, 32.4f };
        static readonly float[] Rumbo_BaseMuelle = { 90f, 270f };
        static readonly float[] Y_BaseMuelle = { 1.5f, 1.4f };
        public static float YFilaCamion(int fila) => Y_CamionAtracado - 0.02f - Estiba.Largo / 2 - (fila - 1) * PasoFilaCamion;
        public static string CodigoCamion(int i) => $"M4-C{i:00}";
        static readonly float[] X_BaseAMR = { 7.4f, 8.6f, 9.8f, 11.0f };
        // Puesto de caducados: 8 soportes al sur del pasillo, entre los muelles (el AMR los atiende)
        static readonly float[] X_Caducados = { 15.4f, 16.5f, 17.6f, 18.7f, 23.1f, 24.2f, 25.3f, 26.4f };
        const float Y_Caducados = 3.6f;
        const float Y_BaseAMR = 4.2f;

        public readonly Grafo Grafo = new Grafo();
        public readonly Dictionary<string, Ubicacion> Ubicaciones = new Dictionary<string, Ubicacion>();
        public readonly List<RobotAMR> AMRs = new List<RobotAMR>();
        public readonly Dictionary<string, RobotAGV> AGVs = new Dictionary<string, RobotAGV>();
        public readonly List<RobotMuelle> AGVsMuelle = new List<RobotMuelle>();
        public readonly List<Ubicacion> EntradasM4 = new List<Ubicacion>();
        public readonly List<Ubicacion> PuestosCamion = new List<Ubicacion>();   // orden de descarga: fila 1 (puerta) a 11
        public Transform ContenedorEstibas { get; private set; }
        readonly Dictionary<string, TextMesh> letreroZona = new Dictionary<string, TextMesh>();
        float proximoConteo;

        public static float XZona(string zona) => origenZona[zona];
        public static float XRack(string zona, int r) => origenZona[zona] + X_Rack[r];
        public static float YPosicion(int p) => Y_Posicion1 + (p - 1) * PasoPosicion;
        public static string CodigoRack(string zona, int r, int n, int p) => $"{zona}-R{r:00}-N{n}-P{p:00}";

        // ------------------------------------------------------------------
        public void Construir()
        {
            ContenedorEstibas = new GameObject("Estibas").transform;
            ContenedorEstibas.SetParent(transform, false);

            Escenario.Construir(transform);
            ConstruirRed();
            foreach (var z in ZonasRack) ConstruirZona(z);
            ConstruirRecepcion();
            ConstruirMuelles();
            ConstruirRecepcionCamiones();
            ConstruirCaducados();
            ConstruirBasesAMR();
            CrearRobots();
        }

        // ------------------------- Red de caminos -------------------------
        readonly SortedSet<float> columnas = new SortedSet<float>();
        static string F(float x) => x.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);
        static string Sur(float x) => "S@" + F(x);
        static string Norte(float x) => "N@" + F(x);

        void ConstruirRed()
        {
            columnas.Add(X_Inicio);
            columnas.Add(X_Fin);
            foreach (var x in X_Recepcion) columnas.Add(x);
            foreach (var x in X_SoporteMuelle) columnas.Add(x);
            foreach (var x in X_EntradaM4) columnas.Add(x);
            foreach (var x in X_BaseAMR) columnas.Add(x);
            foreach (var x in X_Caducados) columnas.Add(x);
            foreach (var z in ZonasRack)
            {
                columnas.Add(XZona(z) + X_SoporteRecepcion);
                columnas.Add(XZona(z) + X_SoporteDespacho);
            }

            string antS = null, antN = null;
            foreach (var x in columnas)
            {
                string s = Sur(x), n = Norte(x);
                Grafo.Agregar(s, new Vector3(x, 0, CarrilSur));
                Grafo.Agregar(n, new Vector3(x, 0, CarrilNorte));
                Grafo.Unir(s, n);                     // cruce entre carriles (doble sentido)
                if (antS != null)
                {
                    Grafo.Unir(antS, s, false);       // carril sur: solo hacia el este
                    Grafo.Unir(n, antN, false);       // carril norte: solo hacia el oeste
                }
                antS = s; antN = n;
            }
        }

        // ----------------------- Cuartos con racks ------------------------
        void ConstruirZona(string zona)
        {
            var t = new GameObject("Zona " + zona).transform;
            t.SetParent(transform, false);
            float x0 = XZona(zona);
            Color c = Paleta.DeZona(zona);

            Escenario.CuartoFrio(t, zona, x0, AnchoCuarto, x0 + X_SoporteRecepcion, x0 + X_SoporteDespacho, zona != "SC", tituloZona[zona]);

            // Red interna del AGV (separada del pasillo: el traspaso es por los soportes)
            string A(int p) => p == 0 ? $"{zona}-A0" : $"{zona}-A{p}";
            string Bn(int p) => p == 0 ? $"{zona}-B0" : $"{zona}-B{p}";
            string baseAgv = $"{zona}-BASE";
            Grafo.Agregar(A(0), new Vector3(x0 + X_PasilloA, 0, Y_Cruce));
            Grafo.Agregar(baseAgv, new Vector3(x0 + X_BaseAGV, 0, Y_Cruce));
            Grafo.Agregar(Bn(0), new Vector3(x0 + X_PasilloB, 0, Y_Cruce));
            Grafo.Unir(A(0), baseAgv);
            Grafo.Unir(baseAgv, Bn(0));
            for (int p = 1; p <= Posiciones; p++)
            {
                Grafo.Agregar(A(p), new Vector3(x0 + X_PasilloA, 0, YPosicion(p)));
                Grafo.Agregar(Bn(p), new Vector3(x0 + X_PasilloB, 0, YPosicion(p)));
                Grafo.Unir(A(p - 1), A(p));
                Grafo.Unir(Bn(p - 1), Bn(p));
            }

            for (int r = 1; r <= Racks; r++) ConstruirRack(t, zona, r);

            // Ruta del AGV pintada en el piso (naranja, como el diseño)
            var naranja = Paleta.Hex("#FF8C00");
            foreach (var xp in new[] { X_PasilloA, X_PasilloB })
                for (float y = Y_Cruce + 0.4f; y < YPosicion(Posiciones); y += 1f)
                    Paleta.Bloque("Ruta AGV", t, new Vector3(x0 + xp, 0.006f, y + 0.3f), new Vector3(0.09f, 0.008f, 0.6f), naranja);
            Paleta.Bloque("Ruta AGV", t, new Vector3(x0 + (X_PasilloA + X_PasilloB) / 2, 0.006f, Y_Cruce), new Vector3(X_PasilloB - X_PasilloA, 0.008f, 0.09f), naranja);

            // Cargador del AGV junto a su base
            Paleta.Solido(Paleta.Bloque("Cargador AGV", t, new Vector3(x0 + X_BaseAGV, 0.55f, 8.85f), new Vector3(0.4f, 1.1f, 0.3f), Paleta.Hex("#3A3F45")), "cargador AGV");
            Paleta.Bloque("Led", t, new Vector3(x0 + X_BaseAGV, 0.95f, 9.005f), new Vector3(0.36f, 0.1f, 0.01f), Paleta.Hex("#22C55E"));

            // Soportes de transferencia: recepción (AMR → AGV) y despacho (AGV → AMR).
            // El AMR entra por la puerta, por debajo; el AGV llega de lado con las horquillas.
            var tr = new Ubicacion
            {
                Codigo = zona + "-TR", Tipo = TipoUbicacion.Transferencia, Zona = zona,
                Centro = new Vector3(x0 + X_SoporteRecepcion, AlturaSoporte, Y_Cruce),
                AccesoAMR = new Acceso { Nodo = Norte(x0 + X_SoporteRecepcion), Rumbo = 0f, Distancia = Y_Cruce - CarrilNorte },
                AccesoAGV = new Acceso { Nodo = A(0), Rumbo = 270f, Distancia = X_PasilloA - (X_SoporteRecepcion + RobotAGV.AlcanceHorquilla) },
            };
            var td = new Ubicacion
            {
                Codigo = zona + "-TD", Tipo = TipoUbicacion.Transferencia, Zona = zona,
                Centro = new Vector3(x0 + X_SoporteDespacho, AlturaSoporte, Y_Cruce),
                AccesoAMR = new Acceso { Nodo = Norte(x0 + X_SoporteDespacho), Rumbo = 0f, Distancia = Y_Cruce - CarrilNorte },
                AccesoAGV = new Acceso { Nodo = Bn(0), Rumbo = 90f, Distancia = (X_SoporteDespacho - RobotAGV.AlcanceHorquilla) - X_PasilloB },
            };
            Registrar(tr);
            Registrar(td);
            ConstruirSoporte(t, tr.Centro, Paleta.Hex("#00B0F0"));
            ConstruirSoporte(t, td.Centro, Paleta.Hex("#22C55E"));
            Paleta.Texto("6 · RECEPCIÓN\nAMR → AGV", t, new Vector3(tr.Centro.x, 0.015f, Y_Cruce - 1.05f), 0.16f, Paleta.Oscuro);
            Paleta.Texto("8 · DESPACHO\nAGV → AMR", t, new Vector3(td.Centro.x, 0.015f, Y_Cruce - 1.05f), 0.16f, Paleta.Oscuro);

            // Letrero flotante con la ocupación de la zona
            var letrero = Paleta.Texto(tituloZona[zona], t, new Vector3(x0 + AnchoCuarto / 2, 5.4f, 13.5f), 0.55f, Color.Lerp(c, Color.black, 0.35f), false);
            letrero.gameObject.AddComponent<MirarCamara>();
            letreroZona[zona] = letrero;
        }

        void ConstruirRack(Transform padre, string zona, int r)
        {
            var t = new GameObject($"Rack {zona}-R{r:00}").transform;
            t.SetParent(padre, false);
            float xc = XRack(zona, r);
            float y0 = YPosicion(1) - PasoPosicion / 2, y1 = YPosicion(Posiciones) + PasoPosicion / 2;
            float largo = y1 - y0, ym = (y0 + y1) / 2;
            var paral = Paleta.Hex("#9AA3AD");
            var larguero = Paleta.Hex("#E46C0A");
            var bandeja = Paleta.Hex("#B7BCC2");

            // Holguras con la estiba de 0,595 m levantada 4 cm: N1 4,5 cm, N2 2 cm, N3 5 cm
            string nombre = $"rack {zona}-R{r:00}";
            for (int k = 0; k <= Posiciones; k++)
                foreach (var dx in new[] { -FondoRack / 2, FondoRack / 2 })
                    Paleta.Solido(Paleta.Bloque("Paral", t, new Vector3(xc + dx, AltoRack / 2, y0 + k * PasoPosicion), new Vector3(0.07f, AltoRack, 0.07f), paral), nombre);
            foreach (var h in new[] { 0.705f, 1.435f, 2.185f })
                foreach (var dx in new[] { -FondoRack / 2, FondoRack / 2 })
                    Paleta.Solido(Paleta.Bloque("Larguero", t, new Vector3(xc + dx, h, ym), new Vector3(0.06f, h > 2f ? 0.03f : 0.05f, largo), larguero), nombre);
            foreach (var h in new[] { 0.7425f, 1.4725f })
                Paleta.Solido(Paleta.Bloque("Bandeja", t, new Vector3(xc, h, ym), new Vector3(FondoRack, 0.025f, largo), bandeja), nombre);
            float frente = xc + (RackMiraEste[r] ? FondoRack / 2 + 0.02f : -FondoRack / 2 - 0.02f);
            Paleta.Bloque("Línea", t, new Vector3(frente, 0.004f, ym), new Vector3(0.04f, 0.008f, largo), Paleta.Hex("#FFC000"));

            var etiqueta = Paleta.Texto($"{zona}-R{r:00}", t, new Vector3(xc, 2.45f, y0 - 0.05f), 0.22f, Paleta.Oscuro, false);
            etiqueta.gameObject.AddComponent<MirarCamara>();

            for (int n = 1; n <= Niveles; n++)
                for (int p = 1; p <= Posiciones; p++)
                {
                    bool pasilloA = r <= 2;
                    float xPasillo = XZona(zona) + (pasilloA ? X_PasilloA : X_PasilloB);
                    // El AGV queda en el pasillo mirando al rack, con la estiba a AlcanceHorquilla de su centro
                    float centroAgv = RackMiraEste[r] ? xc + RobotAGV.AlcanceHorquilla : xc - RobotAGV.AlcanceHorquilla;
                    var u = new Ubicacion
                    {
                        Codigo = CodigoRack(zona, r, n, p), Tipo = TipoUbicacion.Rack, Zona = zona, Rack = r, Nivel = n, Posicion = p,
                        Centro = new Vector3(xc, BaseNivel[n], YPosicion(p)),
                        AccesoAGV = new Acceso
                        {
                            Nodo = $"{zona}-{(pasilloA ? "A" : "B")}{p}",
                            Rumbo = RackMiraEste[r] ? 270f : 90f,
                            Distancia = Mathf.Abs(xPasillo - centroAgv),
                        },
                    };
                    Registrar(u);
                    u.Marca = MarcaPosicion.Crear(t, u);
                }
        }

        void ConstruirSoporte(Transform padre, Vector3 centro, Color marco)
        {
            var t = new GameObject("Soporte").transform;
            t.SetParent(padre, false);
            t.localPosition = new Vector3(centro.x, 0, centro.z);
            var gris = Paleta.Hex("#9AA3AD");
            // Patas a ±0,35 m: luz libre de 600 mm para que pase el AMR de 560 mm
            foreach (var dx in new[] { -0.35f, 0.35f })
                foreach (var dz in new[] { -0.55f, 0.55f })
                    Paleta.Solido(Paleta.Bloque("Pata", t, new Vector3(dx, AlturaSoporte / 2, dz), new Vector3(0.1f, AlturaSoporte, 0.1f), gris), "soporte");
            // Rieles bajo los largueros exteriores de la estiba (x = ±0,35)
            foreach (var dx in new[] { -0.35f, 0.35f })
                Paleta.Solido(Paleta.Bloque("Riel", t, new Vector3(dx, AlturaSoporte - 0.03f, 0), new Vector3(0.1f, 0.06f, 1.2f), gris), "soporte");
            // Marco de color en el piso (cian = recepción, verde = despacho)
            Paleta.Bloque("Marco", t, new Vector3(0, 0.004f, -0.77f), new Vector3(1.2f, 0.008f, 0.06f), marco);
            Paleta.Bloque("Marco", t, new Vector3(0, 0.004f, 0.77f), new Vector3(1.2f, 0.008f, 0.06f), marco);
            Paleta.Bloque("Marco", t, new Vector3(-0.57f, 0.004f, 0), new Vector3(0.06f, 0.008f, 1.6f), marco);
            Paleta.Bloque("Marco", t, new Vector3(0.57f, 0.004f, 0), new Vector3(0.06f, 0.008f, 1.6f), marco);
        }

        // ----------------- Recepción, muelles, caducados ------------------
        void ConstruirRecepcion()
        {
            var t = new GameObject("Recepción").transform;
            t.SetParent(transform, false);
            string[] zonaBrazo = { "CG", "RF", "SC" };
            for (int i = 0; i < X_Recepcion.Length; i++)
            {
                float x = X_Recepcion[i];
                // REC-B01..B03: estibas que arma el brazo (una por zona)
                var u = new Ubicacion
                {
                    Codigo = $"REC-B{i + 1:00}", Tipo = TipoUbicacion.Recepcion, Zona = "REC",
                    Centro = new Vector3(x, AlturaSoporte, Y_RecepcionBrazo),
                    AccesoAMR = new Acceso { Nodo = Norte(x), Rumbo = 0f, Distancia = Y_RecepcionBrazo - CarrilNorte },
                };
                Registrar(u);
                ConstruirSoporte(t, u.Centro, Paleta.DeZona(zonaBrazo[i]));
                Paleta.Texto($"{u.Codigo}\nESTIBA {Escenario_Nombre(zonaBrazo[i])}", t, new Vector3(x, 0.015f, Y_RecepcionBrazo - 1.0f), 0.14f, Paleta.Oscuro);

                // REC-B04..B06: espera antes de pasar a la zona
                var e = new Ubicacion
                {
                    Codigo = $"REC-B{i + 4:00}", Tipo = TipoUbicacion.Recepcion, Zona = "REC",
                    Centro = new Vector3(x, AlturaSoporte, Y_RecepcionEspera),
                    AccesoAMR = new Acceso { Nodo = Sur(x), Rumbo = 180f, Distancia = CarrilSur - Y_RecepcionEspera },
                };
                Registrar(e);
                ConstruirSoporte(t, e.Centro, Paleta.Proceso);
                Paleta.Texto(e.Codigo, t, new Vector3(x, 0.015f, Y_RecepcionEspera - 1.0f), 0.18f, Paleta.Oscuro);
            }
            Paleta.Texto("RECEPCIÓN · ESPERA", t, new Vector3(-5.5f, 0.015f, 1.6f), 0.3f, Paleta.Oscuro);
        }

        static string Escenario_Nombre(string zona) => NombreZona[zona].ToUpperInvariant();

        void ConstruirMuelles()
        {
            var t = new GameObject("Soportes muelles").transform;
            t.SetParent(transform, false);
            for (int i = 0; i < X_Muelle.Length; i++)
            {
                float x = X_SoporteMuelle[i], y = Y_SoporteMuelle[i];
                var u = new Ubicacion
                {
                    Codigo = $"DSP-M{i + 1}", Tipo = TipoUbicacion.Muelle, Zona = "DSP",
                    Centro = new Vector3(x, AlturaSoporte, y),
                    AccesoAMR = new Acceso { Nodo = Sur(x), Rumbo = 180f, Distancia = CarrilSur - y },
                };
                Registrar(u);
                ConstruirSoporte(t, u.Centro, Escenario.ColorMuelle[i]);
                if (i == 3) Paleta.Texto("DSP-M4\nDESPACHO", t, new Vector3(x, 0.015f, y - 1.0f), 0.14f, Paleta.Oscuro);
            }
        }

        /// <summary>Muelle 4: pasillo del AGV de muelle, puestos del furgón, puestos de entrada y cargadores.</summary>
        void ConstruirRecepcionCamiones()
        {
            var t = new GameObject("Recepción de camiones").transform;
            t.SetParent(transform, false);

            // Red del AGV de muelle: una línea este-oeste a 1,5 m del muro, separada de la red de los AMR
            var xs = new SortedSet<float>();
            foreach (var x in X_ColumnaCamion) xs.Add(x);
            foreach (var x in X_EntradaM4) xs.Add(x);
            foreach (var x in X_BaseMuelle) xs.Add(x);
            string ant = null;
            foreach (var x in xs)
            {
                int b = System.Array.IndexOf(X_BaseMuelle, x);
                string id = Muelle(x);
                Grafo.Agregar(id, new Vector3(x, 0, b >= 0 ? Y_BaseMuelle[b] : Y_PasilloMuelle));
                if (ant != null) Grafo.Unir(ant, id);
                ant = id;
            }
            // Pasillo pintado (naranja, como la ruta de los AGV)
            var naranja = Paleta.Hex("#FF8C00");
            for (float x = 25.9f; x < 32.2f; x += 1f)
                Paleta.Bloque("Ruta AGV muelle", t, new Vector3(x + 0.3f, 0.006f, Y_PasilloMuelle), new Vector3(0.6f, 0.008f, 0.09f), naranja);

            // Puestos dentro del furgón atracado: el AGV entra de frente (rumbo sur) por la columna de la estiba
            int n = 0;
            for (int f = 1; f <= FilasCamion; f++)
                foreach (var xc in X_ColumnaCamion)
                {
                    float y = YFilaCamion(f);
                    var u = new Ubicacion
                    {
                        Codigo = CodigoCamion(++n), Tipo = TipoUbicacion.Camion, Zona = "CAM", Posicion = f,
                        Centro = new Vector3(xc, 0f, y),
                        AccesoMuelle = new Acceso { Nodo = Muelle(xc), Rumbo = 180f, Distancia = Y_PasilloMuelle - (y + RobotMuelle.Alcance) },
                    };
                    Registrar(u);
                    PuestosCamion.Add(u);
                }

            // Puestos de entrada: el AGV de muelle llega desde el sur con la estiba a lo largo; el AMR, desde el pasillo
            for (int i = 0; i < X_EntradaM4.Length; i++)
            {
                float x = X_EntradaM4[i];
                var u = new Ubicacion
                {
                    Codigo = $"M4-E{i + 1}", Tipo = TipoUbicacion.Entrada, Zona = "REC",
                    Centro = new Vector3(x, AlturaSoporte, Y_EntradaM4),
                    AccesoAMR = new Acceso { Nodo = Sur(x), Rumbo = 180f, Distancia = CarrilSur - Y_EntradaM4 },
                    AccesoMuelle = new Acceso { Nodo = Muelle(x), Rumbo = 0f, Distancia = (Y_EntradaM4 - RobotMuelle.Alcance) - Y_PasilloMuelle },
                };
                Registrar(u);
                EntradasM4.Add(u);
                ConstruirSoporte(t, u.Centro, Paleta.Hex("#00B0F0"));
                Paleta.Texto($"M4-E{i + 1}\nENTRADA", t, new Vector3(x, 0.015f, Y_EntradaM4 + 0.95f), 0.13f, Paleta.Oscuro);
            }
            Paleta.Texto("RECEPCIÓN DE CAMIONES · BÁSCULA EN CADA PUESTO", t, new Vector3(29f, 0.015f, 5.0f), 0.2f, Paleta.Oscuro);

            // Cargadores de los AGV de muelle, detrás de la base y fuera del círculo que barren las horquillas (1,33 m)
            var gris = Paleta.Hex("#3A3F45");
            Paleta.Solido(Paleta.Bloque("Cargador AGV muelle", t, new Vector3(24.1f, 0.45f, Y_BaseMuelle[0]), new Vector3(0.2f, 0.9f, 0.6f), gris), "cargador AGV de muelle");
            Paleta.Solido(Paleta.Bloque("Cargador AGV muelle", t, new Vector3(33.88f, 0.45f, Y_BaseMuelle[1]), new Vector3(0.2f, 0.9f, 0.6f), gris), "cargador AGV de muelle");
            Paleta.Bloque("Led", t, new Vector3(24.205f, 0.75f, Y_BaseMuelle[0]), new Vector3(0.01f, 0.08f, 0.3f), Paleta.Hex("#22C55E"));
            Paleta.Bloque("Led", t, new Vector3(33.775f, 0.75f, Y_BaseMuelle[1]), new Vector3(0.01f, 0.08f, 0.3f), Paleta.Hex("#22C55E"));
            Paleta.Texto("CARGA AGV\nMUELLE", t, new Vector3(24.9f, 0.015f, 0.55f), 0.16f, Paleta.Oscuro);
        }

        static string Muelle(float x) => "MU@" + F(x);

        void ConstruirCaducados()
        {
            var t = new GameObject("Caducados").transform;
            t.SetParent(transform, false);
            for (int i = 0; i < X_Caducados.Length; i++)
            {
                float x = X_Caducados[i];
                var u = new Ubicacion
                {
                    Codigo = $"CAD-P{i + 1:00}", Tipo = TipoUbicacion.Caducados, Zona = "CAD",
                    Centro = new Vector3(x, AlturaSoporte, Y_Caducados),
                    AccesoAMR = new Acceso { Nodo = Sur(x), Rumbo = 180f, Distancia = CarrilSur - Y_Caducados },
                };
                Registrar(u);
                ConstruirSoporte(t, u.Centro, Paleta.Caducados);
                Paleta.Texto(u.Codigo, t, new Vector3(x, 0.015f, Y_Caducados - 1.0f), 0.16f, Color.Lerp(Paleta.Caducados, Color.black, 0.3f));
            }
            foreach (var (xa, xb) in new[] { (14.9f, 19.2f), (22.6f, 26.9f) })
            {
                Paleta.Caja(t, Paleta.Caducados, xa * 1000, xb * 1000, 2700, 4500, 0, 3, 0.18f);
                Paleta.Texto("PUESTO DE CADUCADOS", t, new Vector3((xa + xb) / 2, 0.015f, 2.2f), 0.22f, Color.Lerp(Paleta.Caducados, Color.black, 0.3f));
            }
        }

        void ConstruirBasesAMR()
        {
            var t = new GameObject("Bases AMR").transform;
            t.SetParent(transform, false);
            for (int i = 0; i < X_BaseAMR.Length; i++)
            {
                float x = X_BaseAMR[i];
                string id = $"BASE-AMR-{i + 1:00}";
                Grafo.Agregar(id, new Vector3(x, 0, Y_BaseAMR));
                Grafo.Unir(Sur(x), id);
                Paleta.Solido(Paleta.Bloque("Cargador", t, new Vector3(x, 0.3f, Y_BaseAMR - 0.75f), new Vector3(0.6f, 0.6f, 0.2f), Paleta.Hex("#3A3F45")), "cargador AMR");
                Paleta.Bloque("Led", t, new Vector3(x, 0.5f, Y_BaseAMR - 0.645f), new Vector3(0.3f, 0.06f, 0.01f), Paleta.Hex("#22C55E"));
                Paleta.Bloque("Marca", t, new Vector3(x, 0.004f, Y_BaseAMR), new Vector3(0.9f, 0.006f, 1.3f), Paleta.Hex("#FFC000"));
            }
            Paleta.Texto("CARGA AMR", t, new Vector3(8.6f, 0.015f, 2.9f), 0.3f, Paleta.Oscuro);
        }

        // ----------------------------- Robots -----------------------------
        void CrearRobots()
        {
            var t = new GameObject("Robots").transform;
            t.SetParent(transform, false);
            for (int i = 0; i < X_BaseAMR.Length; i++)
            {
                var g = new GameObject($"AMR-{i + 1:00}");
                g.transform.SetParent(t, false);
                var amr = g.AddComponent<RobotAMR>();
                amr.Iniciar(this, $"AMR-{i + 1:00}", "", $"BASE-AMR-{i + 1:00}", 0f);
                AMRs.Add(amr);
            }
            for (int i = 0; i < X_BaseMuelle.Length; i++)
            {
                string id = $"AGV-M{i + 1}";
                var g = new GameObject(id);
                g.transform.SetParent(t, false);
                var m = g.AddComponent<RobotMuelle>();
                m.Iniciar(this, id, "M4", Muelle(X_BaseMuelle[i]), Rumbo_BaseMuelle[i]);
                AGVsMuelle.Add(m);
            }
            foreach (var z in ZonasRack)
            {
                var g = new GameObject("AGV-" + z);
                g.transform.SetParent(t, false);
                var agv = g.AddComponent<RobotAGV>();
                agv.Iniciar(this, "AGV-" + z, z, $"{z}-BASE", 180f);
                AGVs[z] = agv;
            }
        }

        // ------------------------ Ocupación por zona ----------------------
        public struct Conteo { public int Total, Llenas, Fefo, Caducadas; }

        public Conteo Contar(string zona)
        {
            var c = new Conteo();
            foreach (var u in Ubicaciones.Values)
            {
                if (u.Tipo != TipoUbicacion.Rack || u.Zona != zona) continue;
                c.Total++;
                if (u.Ocupante == null) continue;
                c.Llenas++;
                if (u.Ocupante.EstadoLote == "FEFO") c.Fefo++;
                else if (u.Ocupante.EstadoLote == "CADUCADO") c.Caducadas++;
            }
            return c;
        }

        void Update()
        {
            if (Time.unscaledTime < proximoConteo) return;
            proximoConteo = Time.unscaledTime + 0.5f;
            foreach (var u in Ubicaciones.Values)
                if (u.Marca != null) u.Marca.Actualizar();
            foreach (var z in ZonasRack)
            {
                var c = Contar(z);
                int pct = c.Total == 0 ? 0 : Mathf.RoundToInt(100f * c.Llenas / c.Total);
                string extra = (c.Fefo > 0 ? $" · FEFO {c.Fefo}" : "") + (c.Caducadas > 0 ? $" · caducadas {c.Caducadas}" : "");
                letreroZona[z].text = $"{tituloZona[z]}\n{c.Llenas} / {c.Total} llenas · {pct} %{extra}";
            }
        }

        // ---------------------------- Consultas ---------------------------
        void Registrar(Ubicacion u) => Ubicaciones[u.Codigo] = u;

        public Ubicacion Buscar(string codigo)
        {
            if (string.IsNullOrEmpty(codigo)) return null;
            Ubicaciones.TryGetValue(codigo.Trim().ToUpperInvariant(), out var u);
            return u;
        }

        public Ubicacion SoporteRecepcion(string zona) => Buscar(zona + "-TR");
        public Ubicacion SoporteDespacho(string zona) => Buscar(zona + "-TD");

        /// <summary>Primera posición libre de la zona: posición más cercana a la puerta, nivel bajo primero.</summary>
        public Ubicacion PosicionLibre(string zona)
        {
            for (int p = 1; p <= Posiciones; p++)
                for (int n = 1; n <= Niveles; n++)
                    for (int r = 1; r <= Racks; r++)
                    {
                        var u = Buscar(CodigoRack(zona, r, n, p));
                        if (u != null && u.Libre) return u;
                    }
            return null;
        }

        /// <summary>Puesto de recepción libre; primero el del brazo de esa zona (REC-B01 CG, B02 RF, B03 SC).</summary>
        public Ubicacion RecepcionLibre(string zona)
        {
            int preferido = System.Array.IndexOf(ZonasRack, zona);
            if (preferido >= 0)
            {
                var u = Buscar($"REC-B{preferido + 1:00}");
                if (u.Libre) return u;
            }
            for (int i = 1; i <= 6; i++)
            {
                var u = Buscar($"REC-B{i:00}");
                if (u.Libre) return u;
            }
            return null;
        }

        public Ubicacion RackOcupadoAlAzar()
        {
            var lista = new List<Ubicacion>();
            foreach (var u in Ubicaciones.Values)
                if (u.Tipo == TipoUbicacion.Rack && u.Ocupante != null && string.IsNullOrEmpty(u.Ocupante.Orden) && string.IsNullOrEmpty(u.Reserva)
                    && u.Ocupante.EstadoLote != "CADUCADO")
                    lista.Add(u);
            return lista.Count == 0 ? null : lista[Random.Range(0, lista.Count)];
        }

        public Ubicacion DondeEsta(Estiba e)
        {
            if (e == null || string.IsNullOrEmpty(e.Ubicacion)) return null;
            return Buscar(e.Ubicacion);
        }

        /// <summary>Crea una estiba apoyada en una ubicación libre.</summary>
        public Estiba ColocarNueva(Ubicacion u, EstibaWeb datos, bool demo)
        {
            string zona = u.Tipo == TipoUbicacion.Rack ? u.Zona : Estiba.ZonaDeSku(datos.sku);
            var e = Estiba.Crear(ContenedorEstibas, datos, zona, demo);
            Apoyar(e, u, 0f);
            return e;
        }

        /// <summary>Deja la estiba en su sitio exacto (rumbo redondeado a 90°).</summary>
        public void Apoyar(Estiba e, Ubicacion u, float rumbo)
        {
            e.transform.SetParent(ContenedorEstibas, true);
            e.transform.position = u.Centro;
            e.transform.rotation = Quaternion.Euler(0, Mathf.Round(rumbo / 90f) * 90f, 0);
            e.Ubicacion = u.Codigo;
            u.Ocupante = e;
        }

        public void Quitar(Estiba e)
        {
            var u = DondeEsta(e);
            if (u != null && u.Ocupante == e) u.Ocupante = null;
            Destroy(e.gameObject);
        }

        public void LimpiarTodo()
        {
            foreach (var u in Ubicaciones.Values) { u.Ocupante = null; u.Reserva = null; }
            foreach (var e in Estiba.Todas.ToArray()) if (e != null) Destroy(e.gameObject);
            Estiba.Todas.Clear();
        }
    }
}
