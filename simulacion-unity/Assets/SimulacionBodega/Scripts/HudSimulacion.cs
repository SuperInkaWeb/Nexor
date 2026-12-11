using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Panel interno (IMGUI). Sirve para probar en el Editor sin la página:
    /// botones de órdenes de prueba, velocidad y estado de los robots. H lo oculta.
    /// </summary>
    public class HudSimulacion : MonoBehaviour
    {
        public static Rect Area;
        public static bool Mostrando;

        public bool Visible = true;
        bool compacto;
        GestorOrdenes gestor;
        PuenteWeb puente;
        CamaraOrbital camara;
        ClienteCentroControl cliente;
        GUIStyle titulo, chico, caja;
        bool verConexion;

        public void Iniciar(GestorOrdenes g, PuenteWeb p, CamaraOrbital c, ClienteCentroControl cc)
        {
            gestor = g;
            puente = p;
            camara = c;
            cliente = cc;
            verConexion = cc != null && !cc.Activo;
        }

        /// <summary>true mientras se escribe en un campo del panel (no usar atajos de teclado).</summary>
        public static bool Escribiendo => GUIUtility.keyboardControl != 0;

        void Update()
        {
            if (Escribiendo) return;
            if (Entrada.Tecla("H")) Visible = !Visible;
            if (Entrada.Tecla("O")) OrdenPrueba("ORGANIZAR");
            if (Entrada.Tecla("D")) OrdenPrueba("DESPACHAR");
        }

        void OrdenPrueba(string tipo)
        {
            string error = gestor.Prueba(tipo);
            if (error != null) puente.Emitir(new EventoWeb { tipo = "ORDEN_RECHAZADA", texto = error });
        }

        void Estilos()
        {
            if (titulo != null) return;
            titulo = new GUIStyle(GUI.skin.label) { fontStyle = FontStyle.Bold, fontSize = 14 };
            titulo.normal.textColor = Color.white;
            chico = new GUIStyle(GUI.skin.label) { fontSize = 11, wordWrap = false };
            chico.normal.textColor = new Color(0.85f, 0.9f, 0.95f);
            caja = new GUIStyle(GUI.skin.box);
            var fondo = new Texture2D(1, 1);
            fondo.SetPixel(0, 0, new Color(0.04f, 0.11f, 0.2f, 0.86f));
            fondo.Apply();
            caja.normal.background = fondo;
        }

        void OnGUI()
        {
            Mostrando = Visible;
            if (!Visible) { Area = Rect.zero; return; }
            Estilos();

            float ancho = 330f;
            float alto = compacto ? 64f : 300f + Robot.Todos.Count * 17f + Mathf.Min(gestor.Activas.Count, 5) * 17f + Mathf.Min(puente.Bitacora.Count, 5) * 15f
                                     + (cliente != null ? (verConexion ? 120f : 42f) : 0f);
            Area = new Rect(10, 10, ancho, alto);
            GUI.Box(Area, GUIContent.none, caja);
            GUILayout.BeginArea(new Rect(Area.x + 10, Area.y + 6, ancho - 20, alto - 12));

            GUILayout.BeginHorizontal();
            GUILayout.Label("Simulación de bodega", titulo);
            GUILayout.FlexibleSpace();
            if (GUILayout.Button(compacto ? "▼" : "▲", GUILayout.Width(28))) compacto = !compacto;
            GUILayout.EndHorizontal();

            GUILayout.BeginHorizontal();
            GUILayout.Label($"Velocidad ×{Time.timeScale:0.##}", chico, GUILayout.Width(100));
            if (GUILayout.Button("−", GUILayout.Width(26))) Time.timeScale = Mathf.Max(0.25f, Time.timeScale / 2f);
            if (GUILayout.Button("+", GUILayout.Width(26))) Time.timeScale = Mathf.Min(8f, Time.timeScale * 2f);
            GUILayout.FlexibleSpace();
            if (GUILayout.Button(string.IsNullOrEmpty(camara.Siguiendo) ? "Seguir robot" : "Sigue " + camara.Siguiendo, GUILayout.Width(110))) camara.SeguirSiguiente();
            GUILayout.EndHorizontal();

            if (!compacto)
            {
                GUILayout.Label("Órdenes de prueba", chico);
                GUILayout.BeginHorizontal();
                if (GUILayout.Button("Nueva estiba")) OrdenPrueba("NUEVA");
                if (GUILayout.Button("Organizar")) OrdenPrueba("ORGANIZAR");
                if (GUILayout.Button("Traslado")) OrdenPrueba("TRASLADO");
                if (GUILayout.Button("Despachar")) OrdenPrueba("DESPACHAR");
                if (GUILayout.Button("Camión")) puente.Prueba("CAMION");
                GUILayout.EndHorizontal();
                var estiloInterf = new GUIStyle(chico);
                estiloInterf.normal.textColor = Interferencias.Total == 0 ? new Color(0.5f, 0.9f, 0.6f) : new Color(1f, 0.5f, 0.45f);
                GUILayout.Label(Interferencias.Total == 0 ? "Sin interferencias: nada se traspasa"
                    : $"Interferencias: {Interferencias.Total} · última: {Interferencias.Ultima}", estiloInterf);

                GUILayout.BeginHorizontal();
                if (GUILayout.Button(Estiba.ColorPorVencimiento ? "Color: vencimiento" : "Color: zona"))
                {
                    Estiba.ColorPorVencimiento = !Estiba.ColorPorVencimiento;
                    Estiba.RepintarTodas();
                }
                if (GUILayout.Button(MarcaPosicion.Visibles ? "Libres: visibles" : "Libres: ocultas")) MarcaPosicion.Visibles = !MarcaPosicion.Visibles;
                GUILayout.EndHorizontal();

                if (cliente != null) PanelConexion();

                GUILayout.Space(4);
                GUILayout.Label("Robots", titulo);
                foreach (var r in Robot.Todos)
                {
                    string estado = r.EsperandoPaso ? "Esperando paso" : r.Estado;
                    GUILayout.Label($"{r.Id,-7} {r.Bateria,3:0}%  {estado}", chico);
                }

                GUILayout.Label($"Órdenes activas: {gestor.Activas.Count}", titulo);
                for (int i = 0; i < gestor.Activas.Count && i < 5; i++)
                {
                    var o = gestor.Activas[i];
                    GUILayout.Label($"{o.D.tipo.Substring(0, 3)} {o.D.estiba}: {o.Etapa}", chico);
                }

                for (int i = 0; i < puente.Bitacora.Count && i < 5; i++)
                    GUILayout.Label(puente.Bitacora[i], chico);

                GUILayout.Label("Clic en una estiba o posición: detalle", chico);
                GUILayout.Label("Ratón: girar / Mayús o rueda: mover y acercar · 1–6 vistas · F seguir · O/D pruebas · H ocultar", chico);
            }
            GUILayout.EndArea();
        }

        /// <summary>Conexión directa con el Centro de Control (solo Editor y escritorio).</summary>
        void PanelConexion()
        {
            GUILayout.BeginHorizontal();
            GUILayout.Label("Centro de Control: " + cliente.EstadoTexto, chico, GUILayout.Width(240));
            if (GUILayout.Button(verConexion ? "▲" : "Datos", GUILayout.Width(50))) verConexion = !verConexion;
            GUILayout.EndHorizontal();
            if (!verConexion) return;
            GUILayout.BeginHorizontal();
            GUILayout.Label("URL", chico, GUILayout.Width(50));
            cliente.Url = GUILayout.TextField(cliente.Url ?? "");
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            GUILayout.Label("API key", chico, GUILayout.Width(50));
            cliente.ApiKey = GUILayout.PasswordField(cliente.ApiKey ?? "", '•');
            GUILayout.EndHorizontal();
            GUILayout.BeginHorizontal();
            if (!cliente.Activo) { if (GUILayout.Button("Conectar")) { cliente.Conectar(); verConexion = false; } }
            else
            {
                if (GUILayout.Button("Leer ahora")) cliente.LeerAhora();
                if (GUILayout.Button("Desconectar")) cliente.Desconectar();
            }
            GUILayout.EndHorizontal();
            GUILayout.Label("La clave se crea en Robots y claves (permiso de inventario).", chico);
        }
    }
}
