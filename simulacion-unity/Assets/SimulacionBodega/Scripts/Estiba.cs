using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Estiba 1.200 × 800 mm de base perimetral (4 vías) con 8 canastillas en 2 capas.
    /// Diseño para que no se balancee:
    ///   • Base inferior en las dos direcciones: apoya plana sobre los rieles del soporte y sobre la
    ///     plataforma del AMR (contacto en los 3 travesaños y el larguero central, no en una sola tabla).
    ///   • Peso abajo: la capa inferior lleva las canastillas más pesadas (55 % de la carga).
    ///   • Carga simétrica y centrada (excentricidad del CG ≤ 50 mm, tolerancia del brazo).
    ///   • Unidad de carga amarrada: hoja separadora, tapa de cartón, 4 esquineros y film estirable.
    ///   • Alto total 0,595 m: cabe en los niveles del rack con 4 cm para levantarla.
    /// Pivote en la base, al centro. X = ancho (0,8 m), Z = largo (1,2 m).
    /// </summary>
    public class Estiba : MonoBehaviour
    {
        public const float Ancho = 0.8f;
        public const float Largo = 1.2f;
        public const float AltoBase = 0.144f;
        public const float AltoCanastilla = 0.22f;
        public const float Alto = AltoBase + 2 * AltoCanastilla + 0.011f;   // 0,595 m
        public const float PesoBaseKg = 25f;
        public const float PesoCanastillaKg = 21f;                          // pollo en canastilla (promedio)
        public const float FraccionCapaInferior = 0.55f;

        public static readonly List<Estiba> Todas = new List<Estiba>();
        /// <summary>true = canastillas por estado de vencimiento; false = por zona.</summary>
        public static bool ColorPorVencimiento;
        public static bool EtiquetasVisibles = true;

        public string Codigo;
        public string Sku;
        public string Producto;
        public string Lote;
        public int Cantidad;
        public string Zona;
        public string EstadoLote = "VIGENTE";
        public string Vence;
        public int Dias;
        public float PesoKg;
        public bool Demo;
        /// <summary>Orden que la está moviendo (null = libre).</summary>
        public string Orden;
        /// <summary>Código de la ubicación donde está apoyada (null = va en un robot).</summary>
        public string Ubicacion;
        /// <summary>Momento (tiempo real) en que terminó su última orden; evita deshacerla con datos viejos.</summary>
        public float FinUltimaOrden = -999f;

        Transform modelo;
        TextMesh etiqueta;
        GameObject placa;
        readonly List<GameObject> carga = new List<GameObject>();

        public static Estiba Crear(Transform padre, EstibaWeb d, string zona, bool demo)
        {
            var g = new GameObject("Estiba " + d.codigo);
            g.transform.SetParent(padre, false);
            var e = g.AddComponent<Estiba>();
            e.Codigo = d.codigo;
            e.Demo = demo;
            e.Zona = string.IsNullOrEmpty(zona) ? ZonaDeSku(d.sku) : zona.ToUpperInvariant();
            // Collider de consulta (clic y detector de interferencias), no de física
            var col = g.AddComponent<BoxCollider>();
            col.isTrigger = true;
            col.center = new Vector3(0, Alto / 2, 0);
            col.size = new Vector3(Ancho, Alto, Largo);
            e.Actualizar(d);
            Todas.Add(e);
            return e;
        }

        /// <summary>Cambia los datos; vuelve a pintar solo si cambió algo visible.</summary>
        public void Actualizar(EstibaWeb d)
        {
            string estado = string.IsNullOrEmpty(d.estado) ? "VIGENTE" : d.estado.ToUpperInvariant();
            bool repintar = modelo == null || estado != EstadoLote || (d.sku ?? "") != Sku;
            Sku = d.sku ?? "";
            Producto = d.producto ?? "";
            Lote = d.lote ?? "";
            Cantidad = d.cantidad;
            EstadoLote = estado;
            Vence = string.IsNullOrEmpty(d.vence) ? "" : (d.vence.Length > 10 ? d.vence.Substring(0, 10) : d.vence);
            Dias = d.dias;
            PesoKg = d.peso > 0 ? d.peso + PesoBaseKg : PesoBaseKg + 8 * PesoCanastillaKg;
            if (repintar) Armar();
        }

        /// <summary>En los datos de ejemplo el SKU empieza por la zona (CG-ALA, RF-QSO…).</summary>
        public static string ZonaDeSku(string sku)
        {
            if (string.IsNullOrEmpty(sku) || sku.Length < 3) return "";
            string p = sku.Substring(0, 2).ToUpperInvariant();
            return p == "CG" || p == "RF" || p == "SC" ? p : "";
        }

        public static Color ColorEstado(string estado)
        {
            switch (estado)
            {
                case "CADUCADO": return Paleta.Caducados;
                case "FEFO": return Paleta.Hex("#F08C1A");
                default: return Paleta.Hex("#2DB37A");
            }
        }

        Color ColorCanastillas()
        {
            if (ColorPorVencimiento) return ColorEstado(EstadoLote);
            switch (Zona)
            {
                case "CG": return Paleta.Hex("#3A7BD5");
                case "RF": return Paleta.Hex("#2DB37A");
                case "SC": return Paleta.Hex("#E0A526");
                default: return Paleta.Proceso;
            }
        }

        // ------------------------------------------------------------------
        public void Armar()
        {
            if (modelo != null) Destroy(modelo.gameObject);
            carga.Clear();
            modelo = new GameObject("Modelo").transform;
            modelo.SetParent(transform, false);
            var t = modelo;
            var madera = Paleta.Hex("#A9774A");
            var maderaOscura = Color.Lerp(madera, Color.black, 0.18f);

            // Base inferior perimetral: 3 largueros (Z) + 3 travesaños (X)
            foreach (var x in new[] { -0.35f, 0f, 0.35f })
                Paleta.Bloque("Larguero inferior", t, new Vector3(x, 0.011f, 0), new Vector3(0.1f, 0.022f, Largo), maderaOscura);
            foreach (var z in new[] { -0.53f, 0f, 0.53f })
                Paleta.Bloque("Travesaño inferior", t, new Vector3(0, 0.011f, z), new Vector3(Ancho, 0.0215f, 0.145f), maderaOscura);
            // 9 tacos (las horquillas entran entre las filas, por cualquiera de los 4 lados)
            foreach (var x in new[] { -0.35f, 0f, 0.35f })
                foreach (var z in new[] { -0.53f, 0f, 0.53f })
                    Paleta.Bloque("Taco", t, new Vector3(x, 0.061f, z), new Vector3(0.1f, 0.078f, 0.145f), maderaOscura);
            foreach (var z in new[] { -0.53f, 0f, 0.53f })
                Paleta.Bloque("Travesaño", t, new Vector3(0, 0.111f, z), new Vector3(Ancho, 0.022f, 0.145f), madera);
            // Tablero superior
            float[] xs = { -0.345f, -0.172f, 0f, 0.172f, 0.345f };
            float[] anchos = { 0.11f, 0.1f, 0.145f, 0.1f, 0.11f };
            for (int i = 0; i < xs.Length; i++)
                Paleta.Bloque("Tabla", t, new Vector3(xs[i], 0.133f, 0), new Vector3(anchos[i], 0.022f, Largo), madera);

            // Carga: 2 capas de 2 × 2 canastillas de 400 × 600 × 220 mm, columnas alineadas al borde
            Color c = ColorCanastillas();
            for (int capa = 0; capa < 2; capa++)
            {
                // Capa inferior: canastillas más pesadas (tono pleno); superior: más livianas
                float tono = capa == 0 ? 1f : 0.82f;
                for (int ix = 0; ix < 2; ix++)
                    for (int iz = 0; iz < 2; iz++)
                    {
                        float y0 = AltoBase + capa * (AltoCanastilla + 0.004f);
                        var caja = Paleta.Bloque("Canastilla", t,
                            new Vector3((ix - 0.5f) * 0.4f, y0 + AltoCanastilla / 2, (iz - 0.5f) * 0.6f),
                            new Vector3(0.392f, AltoCanastilla, 0.592f), new Color(c.r * tono, c.g * tono, c.b * tono));
                        carga.Add(caja);
                        // Asas (franja oscura) para que se lea cada canastilla
                        carga.Add(Paleta.Bloque("Asa", t,
                            new Vector3((ix - 0.5f) * 0.4f, y0 + AltoCanastilla * 0.78f, (iz - 0.5f) * 0.6f),
                            new Vector3(0.396f, 0.03f, 0.596f), Color.Lerp(c, Color.black, 0.35f)));
                    }
                if (capa == 0)
                    carga.Add(Paleta.Bloque("Hoja separadora", t, new Vector3(0, AltoBase + AltoCanastilla + 0.002f, 0), new Vector3(Ancho, 0.004f, Largo), Paleta.Hex("#C9B48F")));
            }
            float altoCarga = 2 * AltoCanastilla + 0.004f;
            carga.Add(Paleta.Bloque("Tapa", t, new Vector3(0, AltoBase + altoCarga + 0.0035f, 0), new Vector3(Ancho, 0.007f, Largo), Paleta.Hex("#C9B48F")));
            foreach (var sx in new[] { -1f, 1f })
                foreach (var sz in new[] { -1f, 1f })
                    carga.Add(Paleta.Bloque("Esquinero", t, new Vector3(sx * (Ancho / 2 - 0.012f), AltoBase + altoCarga / 2, sz * (Largo / 2 - 0.012f)),
                        new Vector3(0.03f, altoCarga, 0.03f), Paleta.Hex("#B09872")));
            // Film estirable: envuelve la carga y baja hasta el tablero de la estiba
            var film = Paleta.Bloque("Film", t, new Vector3(0, (AltoBase - 0.03f + AltoBase + altoCarga + 0.012f) / 2, 0),
                new Vector3(Ancho + 0.01f, altoCarga + 0.042f, Largo + 0.01f), Color.white);
            var rf = film.GetComponent<Renderer>();
            rf.sharedMaterial = Paleta.MatTransparente(Paleta.Hex("#EAF2F8"), 0.22f);
            rf.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            carga.Add(film);

            // Franja de estado (naranja = FEFO, rojo = caducado)
            if (!ColorPorVencimiento && (EstadoLote == "FEFO" || EstadoLote == "CADUCADO"))
                Paleta.Bloque("Estado", t, new Vector3(-0.3f, Alto + 0.004f, 0), new Vector3(0.12f, 0.008f, Largo - 0.1f), ColorEstado(EstadoLote));

            placa = Paleta.Bloque("Placa", t, new Vector3(0.15f, Alto + 0.003f, 0), new Vector3(0.4f, 0.004f, 1.0f), Paleta.Oscuro);
            string corto = Codigo.Length > 10 ? "…" + Codigo.Substring(Codigo.Length - 8) : Codigo;
            etiqueta = Paleta.Texto(corto + (string.IsNullOrEmpty(Sku) ? "" : "\n" + Sku), t, new Vector3(0.15f, Alto + 0.008f, 0), 0.09f, Color.white);
            etiqueta.transform.localRotation = Quaternion.Euler(90f, -90f, 0f);
            MostrarEtiqueta(EtiquetasVisibles);
        }

        /// <summary>El brazo arma la estiba: aparecen las canastillas de abajo hacia arriba y luego el film.</summary>
        public IEnumerator AnimarApilado(float paso = 0.35f)
        {
            foreach (var g in carga) if (g != null) g.SetActive(false);
            if (placa != null) placa.SetActive(false);
            if (etiqueta != null) etiqueta.gameObject.SetActive(false);
            foreach (var g in carga)
            {
                if (g == null) continue;
                g.SetActive(true);
                if (g.name == "Canastilla" || g.name == "Tapa" || g.name == "Film") yield return new WaitForSeconds(paso);
            }
            MostrarEtiqueta(EtiquetasVisibles);
        }

        public void MostrarEtiqueta(bool ver)
        {
            if (etiqueta != null) etiqueta.gameObject.SetActive(ver);
            if (placa != null) placa.SetActive(ver);
        }

        public static void RepintarTodas()
        {
            foreach (var e in Todas) if (e != null) e.Armar();
        }

        // ------------------------- Distribución del peso -------------------------
        /// <summary>Altura del centro de gravedad sobre la base de la estiba (m).</summary>
        public float AlturaCG()
        {
            float cargaKg = Mathf.Max(0f, PesoKg - PesoBaseKg);
            float inferior = cargaKg * FraccionCapaInferior, superior = cargaKg - inferior;
            float yInf = AltoBase + AltoCanastilla / 2, ySup = AltoBase + AltoCanastilla * 1.5f + 0.004f;
            return (PesoBaseKg * 0.07f + inferior * yInf + superior * ySup) / Mathf.Max(1f, PesoKg);
        }

        /// <summary>
        /// Aceleración horizontal (m/s²) a la que la estiba empezaría a volcar sobre un apoyo con medio
        /// ancho b (m), con el CG a h sobre el apoyo: a = g · b / h.
        /// </summary>
        public float AceleracionVuelco(float medioAnchoApoyo) => 9.81f * medioAnchoApoyo / Mathf.Max(0.01f, AlturaCG());

        public string Detalle()
        {
            string estado = EstadoLote == "CADUCADO" ? "Caducado" : EstadoLote == "FEFO" ? "FEFO (vence pronto)" : "Vigente";
            string vence = string.IsNullOrEmpty(Vence) ? "" : $"\nVence: {Vence}" + (Dias != 0 || EstadoLote != "VIGENTE" ? $" ({(Dias < 0 ? $"hace {-Dias} días" : Dias == 0 ? "hoy" : $"en {Dias} días")})" : "");
            return $"{Codigo}\n{Sku}{(string.IsNullOrEmpty(Producto) ? "" : " · " + Producto)}\nLote: {Lote} · {Cantidad} und{vence}\nEstado: {estado}"
                   + $"\nPeso ≈ {PesoKg:0} kg · CG a {AlturaCG():0.00} m"
                   + (string.IsNullOrEmpty(Orden) ? "" : $"\nEn la orden {Orden}");
        }

        void OnDestroy() => Todas.Remove(this);

        public static Estiba Buscar(string codigo)
        {
            if (string.IsNullOrEmpty(codigo)) return null;
            foreach (var e in Todas)
                if (e != null && string.Equals(e.Codigo, codigo, System.StringComparison.OrdinalIgnoreCase)) return e;
            return null;
        }
    }
}
