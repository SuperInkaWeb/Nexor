using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// AGV apilador de cada cuarto. Toma la estiba del soporte de recepción y la sube al rack
    /// (2,2 m, 3 niveles), o la saca del rack y la deja en el soporte de despacho.
    ///
    /// Geometría pensada para no rozar nada: el eje de las ruedas motrices está junto al mástil,
    /// así gira sobre un punto cercano a la carga. Con una estiba de 0,8 × 1,2 m en horquillas de
    /// 0,9 m el radio de giro es 1,17 m, y cabe en pasillos de 2,9 m (medio pasillo 1,45 m).
    ///   cuerpo   z −1,05 … −0,05   (detrás del eje)
    ///   mástil   z  0,00 …  0,08
    ///   uñas     z  0,12 …  1,02   (estiba centrada en z = 0,60)
    /// </summary>
    public class RobotAGV : Robot
    {
        /// <summary>Distancia del centro de giro al centro de la estiba que lleva en las horquillas.</summary>
        public const float AlcanceHorquilla = 0.6f;
        const float Entrada = 0.06f;        // uñas a media altura de las aberturas de la estiba
        const float Despegue = 0.04f;       // cuánto se levanta para sacarla (holgura con el larguero de arriba)
        const float AlturaTransporte = 0.15f;
        const float HorquillaReposo = 0.06f;
        const float RapidezMastil = 0.3f;   // m/s
        const float Z_Horquilla = 0.1f;

        Transform horquilla;
        Transform anclaje;

        public override string Tipo => "AGV";
        public override float MedioAncho => Carga != null ? Estiba.Largo / 2 : 0.45f;
        public override float Frente => 1.02f;
        public override float Atras => 1.05f;

        public override IEnumerable<(Transform marco, Vector3 centro, Vector3 medio, string parte)> Volumenes()
        {
            yield return (transform, new Vector3(0, 0.6f, -0.55f), new Vector3(0.44f, 0.5f, 0.49f), "cuerpo");
            yield return (transform, new Vector3(0, 1.25f, 0.04f), new Vector3(0.38f, 1.15f, 0.035f), "mástil");
            yield return (horquilla, new Vector3(0, 0f, 0.47f), new Vector3(0.26f, 0.018f, 0.44f), "horquillas");
        }

        protected override void Armar()
        {
            VelocidadVacio = 1.5f;
            VelocidadCargado = 1.0f;
            var t = transform;
            // Colores del diseño: cuerpo del color de la zona, mástil gris y baliza naranja
            Color cuerpo = Zona == "CG" ? Paleta.Hex("#2E75B6") : Zona == "RF" ? Paleta.Hex("#00A88F") : Paleta.Hex("#C9A227");

            Paleta.Bloque("Cuerpo", t, new Vector3(0, 0.6f, -0.55f), new Vector3(0.9f, 1.0f, 1.0f), cuerpo);
            Paleta.Bloque("Techo", t, new Vector3(0, 1.12f, -0.55f), new Vector3(0.9f, 0.04f, 1.0f), Paleta.Hex("#20262E"));
            Paleta.Bloque("Defensa", t, new Vector3(0, 0.21f, -1.06f), new Vector3(0.9f, 0.18f, 0.03f), Paleta.Hex("#FFC000"));
            Paleta.Bloque("Pantalla", t, new Vector3(0, 0.85f, -1.052f), new Vector3(0.4f, 0.3f, 0.01f), Paleta.Hex("#20262E"));
            // Ruedas motrices en el eje (z = 0) y ruedas locas atrás
            foreach (var dx in new[] { -0.4f, 0.4f })
            {
                var motriz = Paleta.Cilindro("Rueda motriz", t, new Vector3(dx, 0.09f, -0.12f), 0.18f, 0.07f, Paleta.Hex("#1E1E1E"));
                motriz.transform.localRotation = Quaternion.Euler(0, 0, 90);
                var loca = Paleta.Cilindro("Rueda loca", t, new Vector3(dx * 0.8f, 0.06f, -0.9f), 0.12f, 0.05f, Paleta.Hex("#1E1E1E"));
                loca.transform.localRotation = Quaternion.Euler(0, 0, 90);
            }
            Paleta.Cilindro("LiDAR", t, new Vector3(0, 1.18f, -0.85f), 0.12f, 0.09f, Paleta.Hex("#1E1E1E"));
            luz = Paleta.Bloque("Luz", t, new Vector3(0, 1.15f, -0.3f), new Vector3(0.3f, 0.05f, 0.06f), Color.green).GetComponent<Renderer>();
            // Mástil de 2,4 m con baliza
            foreach (var dx in new[] { -0.34f, 0.34f })
                Paleta.Bloque("Mástil", t, new Vector3(dx, 1.24f, 0.04f), new Vector3(0.08f, 2.32f, 0.08f), Paleta.Hex("#9AA3AD"));
            Paleta.Bloque("Cabezal", t, new Vector3(0, 2.43f, 0.04f), new Vector3(0.76f, 0.06f, 0.08f), Paleta.Hex("#9AA3AD"));
            Paleta.Cilindro("Baliza", t, new Vector3(0, 2.51f, 0.04f), 0.1f, 0.1f, Paleta.Hex("#FF8C00"));

            horquilla = new GameObject("Horquilla").transform;
            horquilla.SetParent(t, false);
            horquilla.localPosition = new Vector3(0, HorquillaReposo, Z_Horquilla);
            Paleta.Bloque("Carro", horquilla, new Vector3(0, 0.25f, 0f), new Vector3(0.76f, 0.5f, 0.04f), Paleta.Hex("#5B6770"));
            foreach (var dx in new[] { -0.2f, 0.2f })
                Paleta.Bloque("Uña", horquilla, new Vector3(dx, 0f, 0.47f), new Vector3(0.12f, 0.04f, 0.9f), Paleta.Hex("#5B6770"));
            anclaje = new GameObject("Anclaje").transform;
            anclaje.SetParent(horquilla, false);
            anclaje.localPosition = new Vector3(0, -Entrada, AlcanceHorquilla - Z_Horquilla);

            var rotulo = Paleta.Texto(Id, t, new Vector3(0, 1.145f, -0.55f), 0.14f, Color.white);
            rotulo.transform.localRotation = Quaternion.Euler(90, 0, 0);
        }

        protected override void ReiniciarMecanismo()
        {
            var p = horquilla.localPosition;
            p.y = HorquillaReposo;
            horquilla.localPosition = p;
        }

        protected override Acceso AccesoA(Ubicacion u) => u.AccesoAGV;

        protected override IEnumerator PrepararRecogida(float baseEstiba)
        {
            yield return MoverEje(horquilla, baseEstiba + Entrada, RapidezMastil);
        }

        protected override IEnumerator Levantar(Estiba e, float baseEstiba)
        {
            e.transform.SetParent(anclaje, true);
            e.transform.localPosition = Vector3.zero;
            yield return MoverEje(horquilla, baseEstiba + Entrada + Despegue, RapidezMastil * 0.3f);
        }

        protected override IEnumerator TrasRecogida()
        {
            yield return MoverEje(horquilla, AlturaTransporte + Entrada, RapidezMastil);
        }

        protected override IEnumerator PrepararEntrega(float baseEstiba)
        {
            yield return MoverEje(horquilla, baseEstiba + Entrada + Despegue, RapidezMastil);
        }

        protected override IEnumerator Depositar(float baseEstiba)
        {
            yield return MoverEje(horquilla, baseEstiba + Entrada, RapidezMastil * 0.3f);
            if (Carga != null) Carga.transform.SetParent(bodega.ContenedorEstibas, true);
            yield return MoverEje(horquilla, baseEstiba + Entrada - 0.02f, RapidezMastil * 0.3f);
        }

        protected override IEnumerator TrasEntrega()
        {
            yield return MoverEje(horquilla, HorquillaReposo, RapidezMastil);
        }
    }
}
