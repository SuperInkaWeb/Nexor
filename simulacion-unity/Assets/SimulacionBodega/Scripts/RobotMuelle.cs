using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// AGV de muelle: apilador angosto de horquillas largas que descarga el furgón refrigerado.
    /// Entra al camión por la columna de cada estiba (3 en fondo, 0,8 m de ancho cada una), la toma
    /// por el lado de 0,8 m (estiba a lo largo de las horquillas), sale en reversa, pasa por el pórtico
    /// RFID de la puerta y la deja en un puesto de entrada (M4-E1..E3), donde la báscula la pesa.
    ///
    /// Medidas pensadas para el furgón de 2,48 m interiores:
    ///   ancho total 0,80 m (3 cm libres a cada pared con la estiba de la columna lateral)
    ///   cuerpo   z −0,90 … −0,05   (detrás del eje)
    ///   mástil   z  0,00 …  0,08   alto 1,85 m (techo del furgón a 2,60 m)
    ///   uñas     z  0,12 …  1,27   (1,15 m; estiba de 1,2 m centrada en z = 0,74)
    /// Radio de giro cargado 1,40 m: solo gira en el pasillo del muelle (y = 1,5 m), nunca dentro del camión.
    /// </summary>
    public class RobotMuelle : Robot
    {
        /// <summary>Distancia del centro de giro al centro de la estiba en las horquillas.</summary>
        public const float Alcance = 0.74f;
        const float Entrada = 0.06f;
        const float Despegue = 0.04f;
        const float AlturaTransporte = 0.12f;
        const float HorquillaReposo = 0.06f;
        const float RapidezMastil = 0.3f;
        const float Z_Horquilla = 0.1f;
        const float LargoUna = 1.15f;

        Transform horquilla;
        Transform anclaje;

        public override string Tipo => "AGV-M";
        public override float MedioAncho => 0.4f;
        public override float Frente => Carga != null ? Alcance + Estiba.Largo / 2 : Z_Horquilla + 0.02f + LargoUna;
        public override float Atras => 0.9f;
        /// <summary>Consume más que un AMR: mueve el mástil con cada estiba y trabaja en frío.</summary>
        protected override float ConsumoPorMetro => Carga != null ? 0.12f : 0.08f;

        public override IEnumerable<(Transform marco, Vector3 centro, Vector3 medio, string parte)> Volumenes()
        {
            yield return (transform, new Vector3(0, 0.5f, -0.475f), new Vector3(0.39f, 0.45f, 0.42f), "cuerpo");
            yield return (transform, new Vector3(0, 0.95f, 0.04f), new Vector3(0.34f, 0.9f, 0.035f), "mástil");
            yield return (horquilla, new Vector3(0, 0f, 0.02f + LargoUna / 2), new Vector3(0.26f, 0.018f, LargoUna / 2), "horquillas");
        }

        protected override void Armar()
        {
            VelocidadVacio = 1.5f;
            VelocidadCargado = 1.0f;
            VelocidadReversa = 0.8f;   // sale del furgón en reversa: se le permite un poco más que a los otros
            var t = transform;
            var morado = Paleta.Hex("#7030A0");   // color del muelle 4

            Paleta.Bloque("Cuerpo", t, new Vector3(0, 0.5f, -0.475f), new Vector3(0.78f, 0.9f, 0.85f), morado);
            Paleta.Bloque("Techo", t, new Vector3(0, 0.97f, -0.475f), new Vector3(0.78f, 0.04f, 0.85f), Paleta.Hex("#20262E"));
            Paleta.Bloque("Defensa", t, new Vector3(0, 0.2f, -0.91f), new Vector3(0.78f, 0.16f, 0.03f), Paleta.Hex("#FFC000"));
            Paleta.Bloque("Pantalla", t, new Vector3(0, 0.72f, -0.902f), new Vector3(0.34f, 0.24f, 0.01f), Paleta.Hex("#20262E"));
            foreach (var dx in new[] { -0.33f, 0.33f })
            {
                var motriz = Paleta.Cilindro("Rueda motriz", t, new Vector3(dx, 0.09f, -0.12f), 0.18f, 0.06f, Paleta.Hex("#1E1E1E"));
                motriz.transform.localRotation = Quaternion.Euler(0, 0, 90);
                var loca = Paleta.Cilindro("Rueda loca", t, new Vector3(dx * 0.8f, 0.06f, -0.78f), 0.12f, 0.05f, Paleta.Hex("#1E1E1E"));
                loca.transform.localRotation = Quaternion.Euler(0, 0, 90);
            }
            Paleta.Cilindro("LiDAR", t, new Vector3(0, 1.03f, -0.75f), 0.12f, 0.08f, Paleta.Hex("#1E1E1E"));
            luz = Paleta.Bloque("Luz", t, new Vector3(0, 1.0f, -0.25f), new Vector3(0.3f, 0.05f, 0.06f), Color.green).GetComponent<Renderer>();
            // Lector RFID de mano en el cuerpo (segunda lectura) y mástil corto
            Paleta.Bloque("Lector RFID", t, new Vector3(0.3f, 0.85f, -0.05f), new Vector3(0.12f, 0.12f, 0.04f), Paleta.Hex("#00B0F0"));
            foreach (var dx in new[] { -0.3f, 0.3f })
                Paleta.Bloque("Mástil", t, new Vector3(dx, 0.95f, 0.04f), new Vector3(0.08f, 1.8f, 0.07f), Paleta.Hex("#9AA3AD"));
            Paleta.Bloque("Cabezal", t, new Vector3(0, 1.87f, 0.04f), new Vector3(0.68f, 0.05f, 0.07f), Paleta.Hex("#9AA3AD"));
            Paleta.Cilindro("Baliza", t, new Vector3(0, 1.93f, 0.04f), 0.09f, 0.08f, Paleta.Hex("#FF8C00"));

            horquilla = new GameObject("Horquilla").transform;
            horquilla.SetParent(t, false);
            horquilla.localPosition = new Vector3(0, HorquillaReposo, Z_Horquilla);
            Paleta.Bloque("Carro", horquilla, new Vector3(0, 0.22f, 0f), new Vector3(0.68f, 0.44f, 0.04f), Paleta.Hex("#5B6770"));
            foreach (var dx in new[] { -0.2f, 0.2f })
                Paleta.Bloque("Uña", horquilla, new Vector3(dx, 0f, 0.02f + LargoUna / 2), new Vector3(0.12f, 0.04f, LargoUna), Paleta.Hex("#5B6770"));
            anclaje = new GameObject("Anclaje").transform;
            anclaje.SetParent(horquilla, false);
            anclaje.localPosition = new Vector3(0, -Entrada, Alcance - Z_Horquilla);

            var rotulo = Paleta.Texto(Id, t, new Vector3(0, 0.995f, -0.475f), 0.13f, Color.white);
            rotulo.transform.localRotation = Quaternion.Euler(90, 0, 0);
        }

        protected override void ReiniciarMecanismo()
        {
            var p = horquilla.localPosition;
            p.y = HorquillaReposo;
            horquilla.localPosition = p;
        }

        protected override Acceso AccesoA(Ubicacion u) => u.AccesoMuelle;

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
