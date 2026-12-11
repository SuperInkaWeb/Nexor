using System.Collections;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// AMR elevador de estibas: 1.000 × 560 × 330 mm, carrera de elevación de 100 mm.
    /// Entra por debajo del soporte (luz libre de 600 mm), sube la plataforma de 330 a 430 mm
    /// y se lleva la estiba.
    /// Plataforma de elevación: 540 × 960 mm (lo máximo que permite el chasis), con 4 bandas de
    /// caucho (μ ≈ 0,6) y 4 conos de centrado de Ø40 que entran entre los tacos de la estiba.
    /// Apoya en los 3 travesaños y el larguero central de la base perimetral: área de apoyo de
    /// 0,54 × 0,96 m bajo una estiba de 0,8 × 1,2 m.
    /// </summary>
    public class RobotAMR : Robot
    {
        public const float PlataformaAbajo = 0.33f;
        public const float PlataformaArriba = 0.43f;
        const float RapidezElevacion = 0.05f; // m/s (levas con sinfín)

        Transform plataforma;

        public const float PlataformaAncho = 0.54f, PlataformaLargo = 0.96f;

        public override string Tipo => "AMR";
        public override float MedioAncho => Carga != null ? Estiba.Ancho / 2 : 0.29f;
        public override float Frente => Carga != null ? Estiba.Largo / 2 : 0.52f;
        public override float Atras => Carga != null ? Estiba.Largo / 2 : 0.52f;

        public override System.Collections.Generic.IEnumerable<(Transform marco, Vector3 centro, Vector3 medio, string parte)> Volumenes()
        {
            yield return (transform, new Vector3(0, 0.17f, 0), new Vector3(0.27f, 0.125f, 0.49f), "chasis");
            yield return (plataforma, new Vector3(0, -0.017f, 0), new Vector3(PlataformaAncho / 2 - 0.01f, 0.012f, PlataformaLargo / 2 - 0.01f), "plataforma");
        }

        protected override void Armar()
        {
            // Colores del diseño: cubierta blanca, base azul marino, defensas amarillas y luces cian
            var t = transform;
            Paleta.Bloque("Base", t, new Vector3(0, 0.045f, 0), new Vector3(0.56f, 0.03f, 1.0f), Paleta.Hex("#1F3864"));
            Paleta.Bloque("Cubierta", t, new Vector3(0, 0.185f, 0), new Vector3(0.56f, 0.25f, 1.0f), Paleta.Hex("#F2F4F7"));
            Paleta.Bloque("Defensa", t, new Vector3(0, 0.14f, 0.5125f), new Vector3(0.56f, 0.12f, 0.025f), Paleta.Hex("#FFC000"));
            Paleta.Bloque("Defensa", t, new Vector3(0, 0.14f, -0.5125f), new Vector3(0.56f, 0.12f, 0.025f), Paleta.Hex("#FFC000"));
            foreach (var dx in new[] { -0.29f, 0.29f })
            {
                Paleta.Bloque("Luz lateral", t, new Vector3(dx, 0.23f, 0), new Vector3(0.02f, 0.02f, 0.96f), Paleta.Hex("#00B0F0"));
                var rueda = Paleta.Cilindro("Rueda", t, new Vector3(dx * 0.9f, 0.09f, 0), 0.18f, 0.05f, Paleta.Hex("#1E1E1E"));
                rueda.transform.localRotation = Quaternion.Euler(0, 0, 90);
            }
            // LiDAR de seguridad en esquinas opuestas
            Paleta.Cilindro("LiDAR", t, new Vector3(0.2f, 0.33f, 0.42f), 0.08f, 0.05f, Paleta.Hex("#1E1E1E"));
            Paleta.Cilindro("LiDAR", t, new Vector3(-0.2f, 0.33f, -0.42f), 0.08f, 0.05f, Paleta.Hex("#1E1E1E"));
            luz = Paleta.Bloque("Luz", t, new Vector3(0, 0.25f, 0.526f), new Vector3(0.3f, 0.04f, 0.01f), Color.green).GetComponent<Renderer>();

            plataforma = new GameObject("Plataforma").transform;
            plataforma.SetParent(t, false);
            plataforma.localPosition = new Vector3(0, PlataformaAbajo, 0);
            Paleta.Bloque("Placa", plataforma, new Vector3(0, -0.018f, 0), new Vector3(PlataformaAncho, 0.024f, PlataformaLargo), Paleta.Hex("#5B6770"));
            // Bandas de caucho (antideslizantes) bajo los 3 travesaños y conos de centrado
            // (bajo el larguero central y los 3 travesaños de la base de la estiba)
            var pads = new[] { new Vector2(0f, -0.3f), new Vector2(0f, 0.3f), new Vector2(-0.18f, 0f), new Vector2(0.18f, 0f),
                               new Vector2(-0.18f, -0.465f), new Vector2(0.18f, -0.465f), new Vector2(-0.18f, 0.465f), new Vector2(0.18f, 0.465f) };
            foreach (var pd in pads)
                Paleta.Bloque("Caucho", plataforma, new Vector3(pd.x, -0.003f, pd.y), new Vector3(0.1f, 0.006f, pd.y == 0f || Mathf.Abs(pd.y) < 0.4f ? 0.1f : 0.03f), Paleta.Hex("#1E1E1E"));
            foreach (var z in new[] { -0.265f, 0.265f })
                foreach (var x in new[] { -0.175f, 0.175f })
                    Paleta.Cilindro("Cono", plataforma, new Vector3(x, 0.012f, z), 0.04f, 0.03f, Paleta.Hex("#FFC000"));
            var rotulo = Paleta.Texto(Id, plataforma, new Vector3(0, 0.002f, -0.25f), 0.11f, Color.white);
            rotulo.transform.localRotation = Quaternion.Euler(90, 0, 0);
        }

        protected override void ReiniciarMecanismo()
        {
            var p = plataforma.localPosition;
            p.y = PlataformaAbajo;
            plataforma.localPosition = p;
        }

        protected override Acceso AccesoA(Ubicacion u) => u.AccesoAMR;

        protected override IEnumerator PrepararRecogida(float baseEstiba) { yield break; }

        protected override IEnumerator Levantar(Estiba e, float baseEstiba)
        {
            yield return MoverEje(plataforma, baseEstiba, RapidezElevacion * 2f);  // hace contacto
            e.transform.SetParent(plataforma, true);
            e.transform.localPosition = Vector3.zero;
            yield return MoverEje(plataforma, PlataformaArriba, RapidezElevacion);
        }

        protected override IEnumerator TrasRecogida() { yield break; }

        protected override IEnumerator PrepararEntrega(float baseEstiba) { yield break; }

        protected override IEnumerator Depositar(float baseEstiba)
        {
            yield return MoverEje(plataforma, baseEstiba, RapidezElevacion);
            if (Carga != null) Carga.transform.SetParent(bodega.ContenedorEstibas, true);
            yield return MoverEje(plataforma, PlataformaAbajo, RapidezElevacion * 2f);
        }

        protected override IEnumerator TrasEntrega() { yield break; }
    }
}
