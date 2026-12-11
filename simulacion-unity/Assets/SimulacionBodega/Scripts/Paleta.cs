using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Colores, materiales y piezas básicas. Todo se arma con primitivas para que la
    /// simulación funcione en un proyecto vacío (Built-in o URP) sin importar modelos.
    /// </summary>
    public static class Paleta
    {
        // Mismos colores de zona que el Centro de Control
        public static readonly Color Congelado = Hex("#3D6BF5");
        public static readonly Color Refrigerado = Hex("#0FA9A3");
        public static readonly Color Seco = Hex("#D99A2B");
        public static readonly Color Proceso = Hex("#6B7C8F");
        public static readonly Color Despacho = Hex("#8A5CD6");
        public static readonly Color Caducados = Hex("#DC4B3E");
        public static readonly Color Fefo = Hex("#C25E0C");

        public static readonly Color Piso = Hex("#C9D2DB");
        public static readonly Color Pasillo = Hex("#AEB9C4");
        public static readonly Color LineaAmarilla = Hex("#F2C230");
        public static readonly Color Muro = Hex("#E4EAF0");
        public static readonly Color RackParal = Hex("#1F5FA8");
        public static readonly Color RackLarguero = Hex("#F07F1A");
        public static readonly Color Madera = Hex("#B98A55");
        public static readonly Color Acero = Hex("#59646F");
        public static readonly Color Inox = Hex("#B7C0C8");
        public static readonly Color Oscuro = Hex("#1E2833");
        public static readonly Color AmarilloRobot = Hex("#F4B400");
        public static readonly Color Blanco = Color.white;

        static Material materialBase;
        static readonly Dictionary<Color, Material> cache = new Dictionary<Color, Material>();
        static Font fuente;

        public static Color Hex(string hex)
        {
            ColorUtility.TryParseHtmlString(hex, out var c);
            return c;
        }

        public static Color DeZona(string zona)
        {
            switch ((zona ?? "").ToUpperInvariant())
            {
                case "CG": return Congelado;
                case "RF": return Refrigerado;
                case "SC": return Seco;
                case "REC": return Proceso;
                case "DSP": return Despacho;
                case "CAD": return Caducados;
                default: return Proceso;
            }
        }

        /// <summary>Material del color pedido, copiado del material por defecto del pipeline activo.</summary>
        public static Material Mat(Color c)
        {
            if (cache.TryGetValue(c, out var m) && m != null) return m;
            if (materialBase == null)
            {
                var tmp = GameObject.CreatePrimitive(PrimitiveType.Cube);
                materialBase = tmp.GetComponent<Renderer>().sharedMaterial;
                Object.DestroyImmediate(tmp);
            }
            m = new Material(materialBase) { name = "Sim_" + ColorUtility.ToHtmlStringRGB(c) };
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
            if (m.HasProperty("_Color")) m.SetColor("_Color", c);
            if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", 0.25f);
            if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", 0.25f);
            cache[c] = m;
            return m;
        }

        static readonly Dictionary<Color, Material> cacheTransparente = new Dictionary<Color, Material>();

        /// <summary>
        /// Material translúcido (vidrio, mallas, marcas). Usa la plantilla Resources/SimVidrio que crea
        /// el menú del Editor, para que el build WebGL incluya las variantes transparentes; si no
        /// existe, configura el material en tiempo de ejecución (sirve en el Editor).
        /// </summary>
        public static Material MatTransparente(Color c, float alfa)
        {
            c.a = alfa;
            if (cacheTransparente.TryGetValue(c, out var m) && m != null) return m;
            var plantilla = Resources.Load<Material>("SimVidrio");
            if (plantilla != null) m = new Material(plantilla);
            else
            {
                m = new Material(Mat(Color.white));
                HacerTransparente(m);
            }
            m.name = "SimT_" + ColorUtility.ToHtmlStringRGBA(c);
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
            if (m.HasProperty("_Color")) m.SetColor("_Color", c);
            cacheTransparente[c] = m;
            return m;
        }

        /// <summary>Configura un material Lit (URP) o Standard (Built-in) como transparente.</summary>
        public static void HacerTransparente(Material m)
        {
            if (m.HasProperty("_Surface"))
            {
                // URP Lit
                m.SetFloat("_Surface", 1f);
                m.SetFloat("_Blend", 0f);
                m.SetOverrideTag("RenderType", "Transparent");
                m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                m.DisableKeyword("_ALPHATEST_ON");
            }
            else
            {
                // Built-in Standard en modo Fade
                m.SetFloat("_Mode", 2f);
                m.SetOverrideTag("RenderType", "Transparent");
                m.DisableKeyword("_ALPHATEST_ON");
                m.EnableKeyword("_ALPHABLEND_ON");
                m.DisableKeyword("_ALPHAPREMULTIPLY_ON");
            }
            m.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
            m.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
            m.SetInt("_ZWrite", 0);
            if (m.HasProperty("_Cull")) m.SetInt("_Cull", (int)UnityEngine.Rendering.CullMode.Off);
            m.renderQueue = (int)UnityEngine.Rendering.RenderQueue.Transparent;
        }

        /// <summary>Caja en milímetros del plano (x0..x1 este, y0..y1 norte, z0..z1 altura), como el diseño 3D.</summary>
        public static GameObject Caja(Transform padre, Color c, float x0, float x1, float y0, float y1, float z0, float z1, float alfa = 1f)
        {
            var g = Bloque("Caja", padre,
                new Vector3((x0 + x1) * 0.0005f, (z0 + z1) * 0.0005f, (y0 + y1) * 0.0005f),
                new Vector3(Mathf.Abs(x1 - x0) * 0.001f, Mathf.Abs(z1 - z0) * 0.001f, Mathf.Abs(y1 - y0) * 0.001f), c);
            if (alfa < 0.999f)
            {
                var r = g.GetComponent<Renderer>();
                r.sharedMaterial = MatTransparente(c, alfa);
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            }
            return g;
        }

        /// <summary>Cilindro en milímetros del plano. eje "z" = vertical (base en z); "x" o "y" = acostado desde (x, y).</summary>
        public static GameObject Cil(Transform padre, Color c, float x, float y, float z, float r, float h, char eje = 'z')
        {
            float d = 2f * r * 0.001f, l = h * 0.001f;
            Vector3 centro;
            Quaternion rot;
            if (eje == 'x') { centro = new Vector3((x + h / 2) * 0.001f, z * 0.001f, y * 0.001f); rot = Quaternion.Euler(0, 0, 90); }
            else if (eje == 'y') { centro = new Vector3(x * 0.001f, z * 0.001f, (y + h / 2) * 0.001f); rot = Quaternion.Euler(90, 0, 0); }
            else { centro = new Vector3(x * 0.001f, (z + h / 2) * 0.001f, y * 0.001f); rot = Quaternion.identity; }
            var g = Cilindro("Cilindro", padre, centro, d, l, c);
            g.transform.localRotation = rot;
            return g;
        }

        /// <summary>Marca una caja como obstáculo fijo: le pone collider para el detector de interferencias.</summary>
        public static GameObject Solido(GameObject g, string nombre)
        {
            g.AddComponent<BoxCollider>();
            g.AddComponent<Obstaculo>().Nombre = nombre;
            return g;
        }

        public static void Pintar(GameObject g, Color c)
        {
            var r = g.GetComponent<Renderer>();
            if (r != null) r.sharedMaterial = Mat(c);
        }

        static GameObject Primitiva(PrimitiveType tipo, string nombre, Transform padre, Vector3 posLocal, Vector3 escala, Color c)
        {
            var g = GameObject.CreatePrimitive(tipo);
            g.name = nombre;
            var col = g.GetComponent<Collider>();
            if (col != null) Object.Destroy(col);
            g.transform.SetParent(padre, false);
            g.transform.localPosition = posLocal;
            g.transform.localScale = escala;
            g.GetComponent<Renderer>().sharedMaterial = Mat(c);
            return g;
        }

        /// <summary>Caja con centro y tamaño en coordenadas locales del padre.</summary>
        public static GameObject Bloque(string nombre, Transform padre, Vector3 centro, Vector3 tam, Color c)
            => Primitiva(PrimitiveType.Cube, nombre, padre, centro, tam, c);

        /// <summary>Cilindro vertical: diámetro y alto en metros.</summary>
        public static GameObject Cilindro(string nombre, Transform padre, Vector3 centro, float diametro, float alto, Color c)
            => Primitiva(PrimitiveType.Cylinder, nombre, padre, centro, new Vector3(diametro, alto * 0.5f, diametro), c);

        public static Font Fuente
        {
            get
            {
                if (fuente != null) return fuente;
                // Unity 2022.2+ usa LegacyRuntime.ttf; versiones anteriores, Arial.ttf
                try { fuente = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } catch { fuente = null; }
                if (fuente == null)
                {
                    try { fuente = Resources.GetBuiltinResource<Font>("Arial.ttf"); } catch { fuente = null; }
                }
                return fuente;
            }
        }

        /// <summary>Texto 3D. plano = acostado sobre el piso, legible desde la cámara cenital.</summary>
        public static TextMesh Texto(string texto, Transform padre, Vector3 posLocal, float alto, Color c, bool plano = true)
        {
            var g = new GameObject("Texto");
            g.transform.SetParent(padre, false);
            g.transform.localPosition = posLocal;
            g.transform.localRotation = plano ? Quaternion.Euler(90f, 0f, 0f) : Quaternion.identity;
            var tm = g.AddComponent<TextMesh>();
            var f = Fuente;
            if (f != null)
            {
                tm.font = f;
                g.GetComponent<MeshRenderer>().sharedMaterial = f.material;
            }
            tm.text = texto;
            tm.fontSize = 64;
            tm.characterSize = alto / 6.4f; // con fontSize 64 la altura de línea ≈ characterSize × 6,4
            tm.anchor = TextAnchor.MiddleCenter;
            tm.alignment = TextAlignment.Center;
            tm.color = c;
            return tm;
        }
    }
}
