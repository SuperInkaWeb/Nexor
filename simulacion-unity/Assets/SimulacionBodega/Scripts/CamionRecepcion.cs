using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Tractomula refrigerada que trae mercancía al muelle 4: furgón de 13,6 m con 2,48 m interiores,
    /// paredes y techo translúcidos para ver la carga, puertas traseras que abren 270° en el patio
    /// (antes de atracar, como en la operación real) y hasta 33 estibas de 1.200 × 800 (3 en fondo × 11).
    /// Origen del objeto: centro de la cola del furgón, al nivel del piso del furgón (igual al de la bodega).
    /// </summary>
    public class CamionRecepcion : MonoBehaviour
    {
        const float MedioInterior = 1.24f, Pared = 0.05f, LargoInterior = 13.6f, AltoInterior = 2.6f;
        const float Y_Patio = -26f;      // dónde aparece (cola del furgón)
        const float Y_Puertas = -9f;     // dónde se detiene a abrir las puertas
        public const float CapacidadEstibas = 33;

        public string Id;
        public readonly List<Estiba> Estibas = new List<Estiba>();
        Transform puertaIzq, puertaDer;
        TextMesh rotulo;

        public static CamionRecepcion Crear(Transform padre, CamionWeb d)
        {
            var g = new GameObject("Camión " + d.id);
            g.transform.SetParent(padre, false);
            g.transform.position = new Vector3(Bodega.X_MuelleRecepcion, 0f, Y_Patio);
            var c = g.AddComponent<CamionRecepcion>();
            c.Id = d.id;
            c.Armar(d);
            return c;
        }

        void Armar(CamionWeb d)
        {
            var t = transform;
            float medio = MedioInterior + Pared / 2f, zc = -LargoInterior / 2f;
            var blanco = Paleta.Hex("#F4F4F4");

            Paleta.Bloque("Piso furgón", t, new Vector3(0, -0.025f, zc - 0.03f), new Vector3(2 * (MedioInterior + Pared), 0.05f, LargoInterior + 0.06f), Paleta.Hex("#B7BCC2"));
            foreach (var lado in new[] { -1f, 1f })
            {
                var pared = Paleta.Bloque("Pared furgón", t, new Vector3(lado * medio, AltoInterior / 2, zc - 0.03f), new Vector3(Pared, AltoInterior, LargoInterior + 0.06f), blanco);
                Translucido(pared, blanco, 0.28f);
                Paleta.Solido(pared, "pared del furgón");
                Paleta.Bloque("Marco", t, new Vector3(lado * medio, AltoInterior / 2, -0.03f), new Vector3(Pared + 0.02f, AltoInterior, 0.06f), Paleta.Hex("#9AA3AD"));
                Paleta.Bloque("Franja", t, new Vector3(lado * (medio + 0.03f), 0.25f, zc), new Vector3(0.01f, 0.12f, LargoInterior - 0.4f), Paleta.Hex("#7030A0"));
            }
            var frente = Paleta.Bloque("Frente furgón", t, new Vector3(0, AltoInterior / 2, -LargoInterior - 0.03f), new Vector3(2 * (MedioInterior + Pared), AltoInterior, 0.06f), blanco);
            Paleta.Solido(frente, "frente del furgón");
            var techo = Paleta.Bloque("Techo furgón", t, new Vector3(0, AltoInterior + 0.025f, zc - 0.03f), new Vector3(2 * (MedioInterior + Pared), 0.05f, LargoInterior + 0.06f), blanco);
            Translucido(techo, blanco, 0.12f);
            Paleta.Bloque("Dintel", t, new Vector3(0, AltoInterior + 0.06f, -0.03f), new Vector3(2 * (MedioInterior + Pared) + 0.02f, 0.12f, 0.06f), Paleta.Hex("#9AA3AD"));
            Paleta.Bloque("Equipo de frío", t, new Vector3(0, AltoInterior + 0.3f, -LargoInterior + 0.25f), new Vector3(2.0f, 0.5f, 0.4f), Paleta.Hex("#DADADA"));
            Paleta.Bloque("Chasis", t, new Vector3(0, -0.25f, zc - 0.1f), new Vector3(1.8f, 0.4f, LargoInterior - 1f), Paleta.Oscuro);
            // Cabezote
            Paleta.Bloque("Cabina", t, new Vector3(0, 0.75f, -15.25f), new Vector3(2.5f, 2.8f, 2.7f), Paleta.Hex("#B22222"));
            Paleta.Bloque("Parabrisas", t, new Vector3(0, 1.35f, -16.61f), new Vector3(2.3f, 0.9f, 0.03f), Paleta.Hex("#2F3F4F"));
            foreach (var z in new[] { -1.9f, -3.2f, -11.4f, -15.6f })
                foreach (var lado in new[] { -1f, 1f })
                {
                    var r = Paleta.Cilindro("Llanta", t, new Vector3(lado * 1.12f, -0.75f, z), 1.0f, 0.3f, Paleta.Hex("#1E1E1E"));
                    r.transform.localRotation = Quaternion.Euler(0, 0, 90);
                }

            // Puertas traseras (bisagras por fuera de las paredes)
            puertaIzq = Puerta(t, -1f);
            puertaDer = Puerta(t, 1f);

            rotulo = Paleta.Texto($"{d.id} · {d.placa}\n{d.proveedor}", t, new Vector3(0, AltoInterior + 0.07f, -6.8f), 0.38f, Paleta.Hex("#7030A0"));
            rotulo.transform.localRotation = Quaternion.Euler(90, 180, 0);
        }

        static void Translucido(GameObject g, Color c, float alfa)
        {
            var r = g.GetComponent<Renderer>();
            r.sharedMaterial = Paleta.MatTransparente(c, alfa);
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }

        static Transform Puerta(Transform t, float lado)
        {
            var bisagra = new GameObject(lado < 0 ? "Bisagra izq" : "Bisagra der").transform;
            bisagra.SetParent(t, false);
            bisagra.localPosition = new Vector3(lado * (MedioInterior + Pared + 0.02f), 0, 0.02f);
            // Cerrada, la hoja va hacia el centro del furgón
            Paleta.Bloque("Puerta", bisagra, new Vector3(-lado * MedioInterior / 2, AltoInterior / 2, 0), new Vector3(MedioInterior, AltoInterior, 0.04f), Paleta.Hex("#E8E8E8"));
            Paleta.Bloque("Manija", bisagra, new Vector3(-lado * (MedioInterior - 0.15f), 1.1f, 0.03f), new Vector3(0.04f, 0.6f, 0.03f), Paleta.Hex("#5B6770"));
            return bisagra;
        }

        /// <summary>Carga las estibas del aviso en el furgón: fila 1 junto a la puerta, 3 en fondo.</summary>
        public void Cargar(Bodega bodega, CamionWeb d, string orden)
        {
            int i = 0;
            foreach (var x in d.estibas)
            {
                if (i >= bodega.PuestosCamion.Count) break;
                var puesto = bodega.PuestosCamion[i++];
                var dato = new EstibaWeb
                {
                    codigo = x.codigo, sku = x.sku, producto = x.producto, lote = x.lote, cantidad = x.cantidad,
                    estado = "VIGENTE", vence = x.vence, peso = x.peso,
                };
                var e = Estiba.Crear(bodega.ContenedorEstibas, dato, string.IsNullOrEmpty(x.zona) ? Estiba.ZonaDeSku(x.sku) : x.zona, false);
                e.Orden = orden;   // protegida mientras no esté en el inventario
                e.transform.SetParent(transform, false);
                e.transform.localPosition = new Vector3(puesto.Centro.x - Bodega.X_MuelleRecepcion, 0f, puesto.Centro.z - Bodega.Y_CamionAtracado);
                e.transform.localRotation = Quaternion.identity;
                Estibas.Add(e);
            }
        }

        // ------------------------------ Maniobras ------------------------------
        /// <summary>Entra en reversa, se detiene a abrir puertas en el patio y atraca contra la rampa.</summary>
        public IEnumerator Llegar()
        {
            yield return Mover(Y_Puertas, 10f);
            yield return Puertas(true, 3f);
            yield return Mover(Bodega.Y_CamionAtracado, 8f);
        }

        /// <summary>Se separa de la rampa, cierra puertas y sale del patio.</summary>
        public IEnumerator Salir()
        {
            yield return Mover(-3f, 3f);
            yield return Puertas(false, 2.5f);
            yield return Mover(Y_Patio - 8f, 9f);
        }

        IEnumerator Mover(float yDestino, float duracion)
        {
            Vector3 a = transform.position, b = new Vector3(a.x, a.y, yDestino);
            float t = 0f;
            while (t < 1f)
            {
                t += Time.deltaTime / duracion;
                transform.position = Vector3.Lerp(a, b, Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t)));
                yield return null;
            }
            transform.position = b;
        }

        IEnumerator Puertas(bool abrir, float duracion)
        {
            float t = 0f;
            while (t < 1f)
            {
                t += Time.deltaTime / duracion;
                float k = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t));
                float giro = 270f * (abrir ? k : 1f - k);
                // Ambas hojas giran hacia afuera (pasan por detrás del camión) hasta quedar pegadas a los costados
                puertaIzq.localRotation = Quaternion.Euler(0, -giro, 0);
                puertaDer.localRotation = Quaternion.Euler(0, giro, 0);
                yield return null;
            }
        }
    }
}
