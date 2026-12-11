using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Pórtico de lectura del muelle 4: dos antenas RFID UHF en el marco de la puerta y una cámara
    /// (lee la etiqueta GS1-128 / SSCC) en el dintel. Cada estiba que sale del furgón pasa entre las
    /// antenas; la luz se pone verde un instante cuando la lectura coincide con el aviso.
    /// </summary>
    public class PortalRfid : MonoBehaviour
    {
        public static PortalRfid Instancia { get; private set; }

        Renderer[] luces;
        float hasta;
        static readonly Color Reposo = Paleta.Hex("#3A3F45");
        static readonly Color Leido = Paleta.Hex("#22C55E");

        public static void Construir(Transform padre, float xc)
        {
            var g = new GameObject("Pórtico RFID M4");
            g.transform.SetParent(padre, false);
            var t = g.transform;
            var blanco = Paleta.Hex("#F2F4F7");
            // Antenas pegadas al muro, a los lados del vano (27,5 … 30,5 m): sobresalen 6 cm
            Paleta.Solido(Paleta.Caja(t, blanco, xc - 1720, xc - 1500, 0, 60, 300, 2400), "antena RFID del muelle 4");
            Paleta.Solido(Paleta.Caja(t, blanco, xc + 1500, xc + 1720, 0, 60, 300, 2400), "antena RFID del muelle 4");
            // Cámara en el dintel, por encima del mástil del AGV de muelle
            Paleta.Caja(t, Paleta.Hex("#1E1E1E"), xc - 100, xc + 100, 0, 250, 2900, 3100);
            var l1 = Paleta.Caja(t, Reposo, xc - 1680, xc - 1540, 60, 75, 2250, 2350);
            var l2 = Paleta.Caja(t, Reposo, xc + 1540, xc + 1680, 60, 75, 2250, 2350);
            var l3 = Paleta.Caja(t, Reposo, xc - 60, xc + 60, 250, 262, 2950, 3000);
            Paleta.Texto("PÓRTICO RFID · CÁMARA", t, new Vector3(xc / 1000f, 0.015f, 0.35f), 0.16f, Paleta.Oscuro);

            var p = g.AddComponent<PortalRfid>();
            p.luces = new[] { l1.GetComponent<Renderer>(), l2.GetComponent<Renderer>(), l3.GetComponent<Renderer>() };
            Instancia = p;
        }

        public void Destellar() => hasta = Time.time + 0.8f;

        void Update()
        {
            if (luces == null) return;
            var m = Paleta.Mat(Time.time < hasta ? Leido : Reposo);
            foreach (var r in luces) if (r != null && r.sharedMaterial != m) r.sharedMaterial = m;
        }
    }
}
