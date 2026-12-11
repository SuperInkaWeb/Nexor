using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Punto de entrada. Se crea solo al dar Play en cualquier escena (incluso vacía):
    /// arma la bodega, los robots, la cámara, la luz y el puente con la página.
    /// Para usarla dentro de una escena propia, agrega este componente a un objeto vacío.
    /// </summary>
    public class Simulacion : MonoBehaviour
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void CrearAutomaticamente()
        {
#if UNITY_2023_1_OR_NEWER
            if (FindFirstObjectByType<Simulacion>() != null) return;
#else
            if (FindObjectOfType<Simulacion>() != null) return;
#endif
            new GameObject("SimulacionBodega").AddComponent<Simulacion>();
        }

        void Awake()
        {
            Application.targetFrameRate = 60;
            Application.runInBackground = true;
#if UNITY_WEBGL && !UNITY_EDITOR
            // Deja que los campos de la página reciban el teclado
            WebGLInput.captureAllKeyboardInput = false;
#endif
            // Bodega y robots
            var bodega = new GameObject("Bodega").AddComponent<Bodega>();
            bodega.transform.SetParent(transform, false);
            bodega.Construir();

            // Cámara
            var cam = Camera.main;
            if (cam == null)
            {
                var gc = new GameObject("Main Camera") { tag = "MainCamera" };
                cam = gc.AddComponent<Camera>();
                gc.AddComponent<AudioListener>();
            }
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = Paleta.Hex("#1C1F24");
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 400f;
            cam.fieldOfView = 45f;
            var orbital = cam.GetComponent<CamaraOrbital>();
            if (orbital == null) orbital = cam.gameObject.AddComponent<CamaraOrbital>();

            // Luz
            if (FindLuz() == null)
            {
                var gl = new GameObject("Luz");
                var luz = gl.AddComponent<Light>();
                luz.type = LightType.Directional;
                luz.intensity = 1.0f;
                luz.shadows = LightShadows.Soft;
                gl.transform.rotation = Quaternion.Euler(55f, 30f, 0f);
            }
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.55f, 0.6f, 0.66f);

            // Órdenes, panel y puente. El puente debe llamarse "PuenteWeb" y estar en la raíz:
            // la página le envía mensajes con unityInstance.SendMessage("PuenteWeb", …)
            var gestor = gameObject.AddComponent<GestorOrdenes>();
            var hud = gameObject.AddComponent<HudSimulacion>();
            var puente = new GameObject("PuenteWeb").AddComponent<PuenteWeb>();
            gestor.Iniciar(bodega, puente);
            puente.Iniciar(bodega, gestor, orbital, hud);
            gameObject.AddComponent<GestorRecepcion>().Iniciar(bodega, gestor, puente);

            // Clic para ver el detalle de una estiba o posición
            var seleccion = cam.GetComponent<Seleccion>();
            if (seleccion == null) seleccion = cam.gameObject.AddComponent<Seleccion>();
            seleccion.Iniciar(bodega, puente);

            // En el Editor y en escritorio, conexión directa con el Centro de Control (Vercel).
            // En WebGL los datos llegan desde la página /simulacion.
            ClienteCentroControl cliente = null;
#if !UNITY_WEBGL || UNITY_EDITOR
            cliente = gameObject.AddComponent<ClienteCentroControl>();
            cliente.Iniciar(puente);
#endif
            hud.Iniciar(gestor, puente, orbital, cliente);

            // Detector de interferencias: avisa si algo se traspasa (no debería pasar)
            gameObject.AddComponent<Interferencias>().Iniciar(puente);
        }

        static Light FindLuz()
        {
#if UNITY_2023_1_OR_NEWER
            foreach (var l in FindObjectsByType<Light>(FindObjectsSortMode.None))
#else
            foreach (var l in FindObjectsOfType<Light>())
#endif
                if (l.type == LightType.Directional) return l;
            return null;
        }
    }
}
