using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Comprueba, 10 veces por segundo, que nada se traspase:
    ///   • cada parte de cada robot (chasis, plataforma, cuerpo, mástil, horquillas) y la estiba que lleva
    ///     contra los obstáculos fijos (muros, racks, soportes, cargadores, pórtico…);
    ///   • el cuerpo de los robots y su carga contra las estibas apoyadas (las horquillas sí entran en ellas);
    ///   • la huella de cada robot contra la de los demás.
    /// Cada contacto nuevo queda en la bitácora y se envía a la página como INTERFERENCIA.
    /// Con la geometría actual no debería aparecer ninguno: es la prueba de que la simulación es coherente.
    /// </summary>
    public class Interferencias : MonoBehaviour
    {
        public static int Total { get; private set; }
        public static string Ultima { get; private set; } = "";

        PuenteWeb puente;
        readonly HashSet<string> activas = new HashSet<string>();
        readonly HashSet<string> vistas = new HashSet<string>();
        readonly Collider[] buffer = new Collider[32];
        float proxima;
        const float Holgura = 0.01f; // se descuenta 1 cm por lado: tocar sin traspasar no cuenta

        public void Iniciar(PuenteWeb p) => puente = p;

        public static void Reiniciar() { Total = 0; Ultima = ""; }

        void LateUpdate()
        {
            if (Time.unscaledTime < proxima) return;
            proxima = Time.unscaledTime + 0.1f;
            Physics.SyncTransforms();
            vistas.Clear();

            var robots = Robot.Todos;
            foreach (var r in robots)
            {
                if (r == null) continue;
                foreach (var (marco, centro, medio, parte) in r.Volumenes())
                    Revisar(r, parte, marco, centro, medio, parte != "horquillas");
                if (r.Carga != null)
                {
                    var t = r.Carga.transform;
                    Revisar(r, "estiba " + r.Carga.Codigo, t, new Vector3(0, Estiba.Alto / 2, 0),
                        new Vector3(Estiba.Ancho / 2, Estiba.Alto / 2, Estiba.Largo / 2), true);
                }
            }

            // Robot contra robot (huellas en planta)
            for (int i = 0; i < robots.Count; i++)
                for (int j = i + 1; j < robots.Count; j++)
                {
                    var a = robots[i];
                    var b = robots[j];
                    if (a == null || b == null) continue;
                    var ha = a.Huella(); ha.MedioU -= Holgura; ha.MedioV -= Holgura;
                    var hb = b.Huella(); hb.MedioU -= Holgura; hb.MedioV -= Holgura;
                    if (ha.Choca(hb)) Registrar($"{a.Id}|{b.Id}", $"{a.Id} y {b.Id} se tocan");
                }

            activas.IntersectWith(vistas);
        }

        void Revisar(Robot r, string parte, Transform marco, Vector3 centro, Vector3 medio, bool contraEstibas)
        {
            if (marco == null) return;
            Vector3 c = marco.TransformPoint(centro);
            Vector3 m = Vector3.Scale(medio, marco.lossyScale) - Vector3.one * Holgura;
            if (m.x <= 0 || m.y <= 0 || m.z <= 0) return;
            int n = Physics.OverlapBoxNonAlloc(c, m, buffer, marco.rotation, ~0, QueryTriggerInteraction.Collide);
            for (int i = 0; i < n; i++)
            {
                var col = buffer[i];
                var obs = col.GetComponent<Obstaculo>();
                if (obs != null)
                {
                    Registrar($"{r.Id}|{parte}|{col.GetInstanceID()}", $"{r.Id}: {parte} toca {obs.Nombre}");
                    continue;
                }
                if (!contraEstibas) continue;
                var e = col.GetComponent<Estiba>();
                if (e != null && e != r.Carga && !string.IsNullOrEmpty(e.Ubicacion))
                    Registrar($"{r.Id}|{parte}|{e.Codigo}", $"{r.Id}: {parte} toca la estiba {e.Codigo} en {e.Ubicacion}");
            }
        }

        void Registrar(string clave, string texto)
        {
            vistas.Add(clave);
            if (!activas.Add(clave)) return; // ya se avisó de este contacto
            Total++;
            Ultima = texto;
            Debug.LogWarning("[Simulación] Interferencia: " + texto);
            if (puente != null) puente.Emitir(new EventoWeb { tipo = "INTERFERENCIA", texto = "Interferencia: " + texto });
        }
    }
}
