using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Clic (sin arrastrar) sobre una estiba o una posición libre: la resalta, muestra su
    /// detalle en una tarjeta y avisa a la página con el evento SELECCION.
    /// </summary>
    public class Seleccion : MonoBehaviour
    {
        public static Estiba EstibaElegida { get; private set; }
        public static Ubicacion UbicacionElegida { get; private set; }

        Bodega bodega;
        PuenteWeb puente;
        Camera cam;
        Vector2 inicio;
        bool presionado;
        GameObject resalte;
        GUIStyle estilo, titulo;

        public void Iniciar(Bodega b, PuenteWeb p)
        {
            bodega = b;
            puente = p;
            cam = GetComponent<Camera>();
            resalte = Paleta.Bloque("Resalte", null, Vector3.zero, Vector3.one, Color.yellow);
            resalte.GetComponent<Renderer>().sharedMaterial = Paleta.MatTransparente(Paleta.Hex("#FFD400"), 0.35f);
            resalte.SetActive(false);
        }

        void Update()
        {
            Vector2 raton = Entrada.PosicionRaton;
            bool boton = Entrada.Boton(0);
            if (boton && !presionado) { presionado = true; inicio = raton; }
            else if (!boton && presionado)
            {
                presionado = false;
                bool sobrePanel = HudSimulacion.Mostrando && HudSimulacion.Area.Contains(new Vector2(raton.x, Screen.height - raton.y));
                if ((raton - inicio).sqrMagnitude < 36f && !sobrePanel && !SobreTarjeta(raton)) Elegir(raton);
            }
            ActualizarResalte();
        }

        void Elegir(Vector2 raton)
        {
            if (cam == null) return;
            var rayo = cam.ScreenPointToRay(raton);
            Estiba e = null;
            Ubicacion u = null;
            if (Physics.Raycast(rayo, out var hit, 300f))
            {
                e = hit.collider.GetComponentInParent<Estiba>();
                var m = hit.collider.GetComponent<MarcaPosicion>();
                if (m != null) u = m.Ubicacion;
                if (e != null) u = bodega.DondeEsta(e);
            }
            EstibaElegida = e;
            UbicacionElegida = u;
            if (e != null || u != null) puente.EmitirSeleccion(u, e);
        }

        void ActualizarResalte()
        {
            if (resalte == null) return;
            Transform objetivo = EstibaElegida != null ? EstibaElegida.transform : null;
            if (objetivo != null)
            {
                resalte.SetActive(true);
                resalte.transform.SetPositionAndRotation(objetivo.position + objetivo.rotation * new Vector3(0, Estiba.Alto / 2, 0), objetivo.rotation);
                resalte.transform.localScale = new Vector3(Estiba.Ancho + 0.08f, Estiba.Alto + 0.08f, Estiba.Largo + 0.08f);
            }
            else if (UbicacionElegida != null)
            {
                resalte.SetActive(true);
                resalte.transform.SetPositionAndRotation(UbicacionElegida.Centro + new Vector3(0, 0.31f, 0), Quaternion.identity);
                resalte.transform.localScale = new Vector3(Estiba.Ancho + 0.08f, 0.62f, Estiba.Largo + 0.08f);
            }
            else resalte.SetActive(false);
        }

        static Rect Tarjeta => new Rect(Screen.width - 290, Screen.height - 190, 280, 180);
        static bool SobreTarjeta(Vector2 raton)
            => (EstibaElegida != null || UbicacionElegida != null) && Tarjeta.Contains(new Vector2(raton.x, Screen.height - raton.y));

        void OnGUI()
        {
            if (!HudSimulacion.Mostrando || (EstibaElegida == null && UbicacionElegida == null)) return;
            if (estilo == null)
            {
                estilo = new GUIStyle(GUI.skin.box) { alignment = TextAnchor.UpperLeft, fontSize = 12, wordWrap = true, padding = new RectOffset(10, 10, 26, 8) };
                var fondo = new Texture2D(1, 1);
                fondo.SetPixel(0, 0, new Color(0.04f, 0.11f, 0.2f, 0.9f));
                fondo.Apply();
                estilo.normal.background = fondo;
                estilo.normal.textColor = Color.white;
                titulo = new GUIStyle(GUI.skin.label) { fontStyle = FontStyle.Bold, fontSize = 13 };
                titulo.normal.textColor = new Color(0.55f, 0.89f, 0.95f);
            }
            var r = Tarjeta;
            string texto = EstibaElegida != null
                ? (UbicacionElegida != null ? $"Ubicación: {UbicacionElegida.Codigo}\n" : "En un robot\n") + EstibaElegida.Detalle()
                : $"Posición {UbicacionElegida.Codigo}\n{(UbicacionElegida.Libre ? "Libre" : "Apartada por la orden " + UbicacionElegida.Reserva)}\nRack {UbicacionElegida.Rack:00} · nivel {UbicacionElegida.Nivel} · posición {UbicacionElegida.Posicion:00}";
            GUI.Box(r, texto, estilo);
            GUI.Label(new Rect(r.x + 10, r.y + 4, 200, 20), EstibaElegida != null ? "Estiba" : "Posición", titulo);
            if (GUI.Button(new Rect(r.xMax - 26, r.y + 4, 20, 18), "×")) { EstibaElegida = null; UbicacionElegida = null; }
        }
    }
}
