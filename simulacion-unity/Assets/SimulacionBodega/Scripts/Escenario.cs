using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Parte fija de la escena, igual al diseño 3D «Línea completa: del empaque al muelle»:
    /// edificio con muros de vidrio, área de proceso (empaque, banda, brazo clasificador),
    /// estación de inventario, muelles con camiones, cuartos fríos, zona de secos y sala de control.
    /// Medidas en milímetros del plano, como el diseño (x este, y norte, z altura).
    /// Los racks, soportes y robots los arma Bodega.cs porque son los que se operan.
    /// </summary>
    public static class Escenario
    {
        static readonly Color Piso = Paleta.Hex("#C8C8C3");
        static readonly Color Patio = Paleta.Hex("#8C8C86");
        static readonly Color Vidrio = Paleta.Hex("#E8E6E1");
        static readonly Color Gris = Paleta.Hex("#9AA3AD");
        static readonly Color GrisClaro = Paleta.Hex("#C0C7CF");
        static readonly Color Negro = Paleta.Hex("#1E1E1E");
        static readonly Color Oscuro = Paleta.Hex("#3A3F45");
        static readonly Color Naranja = Paleta.Hex("#F5A623");
        static readonly Color Amarillo = Paleta.Hex("#FFC000");
        static readonly Color Cian = Paleta.Hex("#00B0F0");

        public static readonly string[] NombreMuelle = { "Supermercados", "Distribuidores y tiendas", "Pollerías y restaurantes", "Recepción de camiones" };
        public static readonly Color[] ColorMuelle = { Paleta.Hex("#2E75B6"), Paleta.Hex("#70AD47"), Paleta.Hex("#ED7D31"), Paleta.Hex("#7030A0") };

        public static void Construir(Transform padre)
        {
            Edificio(Grupo(padre, "Edificio"));
            Proceso(Grupo(padre, "Proceso"));
            Inventario(Grupo(padre, "Estación de inventario"));
            Rutas(Grupo(padre, "Rutas"));
            Muelles(Grupo(padre, "Muelles"));
            Camiones(Grupo(padre, "Camiones"));
            SalaControl(Grupo(padre, "Sala de control"));
        }

        static Transform Grupo(Transform padre, string nombre)
        {
            var t = new GameObject(nombre).transform;
            t.SetParent(padre, false);
            return t;
        }

        /// <summary>Si no es null, las cajas que se crean son obstáculos con ese nombre (detector de interferencias).</summary>
        static string solido;

        static void B(Transform t, Color c, float x0, float x1, float y0, float y1, float z0, float z1, float a = 1f)
        {
            var g = Paleta.Caja(t, c, x0, x1, y0, y1, z0, z1, a);
            if (solido != null) Paleta.Solido(g, solido);
        }

        static void Etiqueta(Transform t, string texto, float x, float y, float alto, Color c)
            => Paleta.Texto(texto, t, new Vector3(x / 1000f, 0.012f, y / 1000f), alto, c);

        // ------------------------------------------------------------------
        static void Edificio(Transform t)
        {
            B(t, Piso, -16300, 34300, -300, 20300, -1250, 0);
            B(t, Patio, 0, 37000, -24000, -300, -1400, -1250);
            solido = "muro del edificio";
            // Muros de vidrio (norte, oeste, este)
            B(t, Vidrio, -16300, 34300, 20000, 20300, 0, 7000, 0.2f);
            B(t, Vidrio, -16300, -16000, 0, 20000, 0, 7000, 0.2f);
            B(t, Vidrio, 34000, 34300, 0, 20000, 0, 7000, 0.2f);
            // Muro sur con los vanos de los muelles
            B(t, Vidrio, -16300, 3500, -300, 0, 0, 7000, 0.3f);
            B(t, Vidrio, 6500, 11500, -300, 0, 0, 7000, 0.3f);
            B(t, Vidrio, 14500, 19500, -300, 0, 0, 7000, 0.3f);
            B(t, Vidrio, 22500, 27500, -300, 0, 0, 7000, 0.3f);
            B(t, Vidrio, 30500, 34300, -300, 0, 0, 7000, 0.3f);
            foreach (var x in new[] { 3500f, 11500f, 19500f, 27500f })
                B(t, Vidrio, x, x + 3000, -300, 0, 3200, 7000, 0.3f);
            // Muro del área de proceso (con paso para la banda)
            B(t, Vidrio, -9000, -8850, 9000, 12000, 0, 4000, 0.3f);
            B(t, Vidrio, -9000, -8850, 13000, 20000, 0, 4000, 0.3f);
            B(t, Vidrio, -9000, -8850, 12000, 13000, 1300, 4000, 0.3f);
            solido = null;
        }

        static void Proceso(Transform t)
        {
            B(t, Paleta.Hex("#DDE6EE"), -15500, -10500, 10000, 16500, 0, 4, 0.6f);
            // Mesas de empaque con canastillas
            foreach (var y in new[] { 10900f, 12900f, 14900f })
            {
                B(t, GrisClaro, -14900, -11700, y, y + 900, 850, 900);
                foreach (var x in new[] { -14850f, -11800f })
                    foreach (var dy in new[] { 50f, 800f })
                        B(t, Gris, x, x + 50, y + dy, y + dy + 50, 0, 850);
                var cols = new[] { Paleta.Hex("#3A7BD5"), Paleta.Hex("#2DB37A"), Paleta.Hex("#E0A526") };
                for (int i = 0; i < 4; i++)
                    B(t, cols[(i + (int)(y / 1000)) % 3], -14600 + i * 750, -14000 + i * 750, y + 250, y + 650, 900, 1140);
            }
            B(t, GrisClaro, -11700, -10500, 12200, 12800, 750, 800);
            Etiqueta(t, "1 · EMPAQUE", -13000, 16000, 0.5f, Paleta.Oscuro);

            // Banda transportadora con lector de etiqueta
            B(t, Gris, -10500, -6200, 12140, 12200, 650, 860);
            B(t, Gris, -10500, -6200, 12800, 12860, 650, 860);
            B(t, Paleta.Hex("#2B2B2B"), -10500, -6200, 12200, 12800, 760, 800);
            foreach (var x in new[] { -10300f, -8800f, -7300f })
            {
                B(t, Gris, x, x + 60, 12140, 12200, 0, 650);
                B(t, Gris, x, x + 60, 12800, 12860, 0, 650);
            }
            var cajas = new[] { Paleta.Hex("#3A7BD5"), Paleta.Hex("#2DB37A"), Paleta.Hex("#E0A526"), Paleta.Hex("#2DB37A") };
            for (int i = 0; i < 4; i++)
                B(t, cajas[i], -10000 + i * 1000, -9400 + i * 1000, 12300, 12700, 800, 1040);
            B(t, Oscuro, -7100, -7000, 12000, 13000, 800, 1900);
            B(t, Oscuro, -7100, -7000, 12000, 12100, 0, 800);
            B(t, Oscuro, -7100, -7000, 12900, 13000, 0, 800);
            Etiqueta(t, "2 · BANDA + LECTOR", -8400, 13300, 0.32f, Paleta.Oscuro);

            // Brazo clasificador de 4 GDL
            Paleta.Cil(t, Oscuro, -5500, 12500, 0, 450, 150);
            Paleta.Cil(t, Naranja, -5500, 12500, 150, 350, 600);
            B(t, Naranja, -5800, -5200, 12200, 12800, 750, 1150);
            B(t, Naranja, -5650, -5350, 12350, 12650, 1050, 2250);
            Paleta.Cil(t, Oscuro, -5820, 12500, 1050, 200, 640, 'x');
            Paleta.Cil(t, Oscuro, -5720, 12500, 2150, 170, 440, 'x');
            B(t, Naranja, -5630, -5370, 10950, 12650, 2080, 2320);
            B(t, Naranja, -5600, -5400, 10850, 11050, 1500, 2320);
            B(t, Oscuro, -5820, -5180, 10650, 11250, 1420, 1500);
            B(t, Paleta.Hex("#2DB37A"), -5700, -5300, 10650, 11250, 1180, 1420);
            Etiqueta(t, "3 · BRAZO CLASIFICADOR", -5500, 14200, 0.32f, Paleta.Oscuro);

            // Celda de seguridad: postes, malla y cortina de luz al frente
            solido = "celda del brazo";
            foreach (var x in new[] { -7740f, -6640f, -5540f, -4440f, -3340f })
                B(t, Amarillo, x, x + 80, 14760, 14840, 0, 2000);
            foreach (var y in new[] { 9760f, 11010f, 12260f, 13510f })
            {
                B(t, Amarillo, -7740, -7660, y, y + 80, 0, 2000);
                B(t, Amarillo, -3340, -3260, y, y + 80, 0, 2000);
            }
            var malla = Paleta.Hex("#9FB4C7");
            B(t, malla, -7700, -3300, 14790, 14810, 100, 2000, 0.3f);
            B(t, malla, -7710, -7690, 9800, 12000, 100, 2000, 0.3f);
            B(t, malla, -7710, -7690, 13000, 14800, 100, 2000, 0.3f);
            B(t, malla, -3310, -3290, 9800, 14800, 100, 2000, 0.3f);
            B(t, Paleta.Hex("#222222"), -7590, -7510, 9760, 9840, 0, 1900);
            B(t, Paleta.Hex("#222222"), -3490, -3410, 9760, 9840, 0, 1900);
            solido = null;
            B(t, Paleta.Hex("#FF3B30"), -7550, -3450, 9795, 9805, 1850, 1900, 0.6f);
            Etiqueta(t, "ÁREA DE PROCESO (10 °C)", -12000, 18800, 0.6f, Paleta.Oscuro);
        }

        static void Inventario(Transform t)
        {
            B(t, Paleta.Hex("#7F8C8D"), -2750, -1250, 6100, 8100, 0, 20);
            var poste = Paleta.Hex("#D0D5DA");
            solido = "pórtico de inventario";
            B(t, poste, -2100, -1900, 5900, 6100, 0, 2600);
            B(t, poste, -2100, -1900, 8100, 8300, 0, 2600);
            B(t, poste, -2100, -1900, 5900, 8300, 2600, 2800);
            foreach (var y in new[] { 6070f, 8100f })
            {
                B(t, Color.white, -2200, -1800, y, y + 30, 550, 850);   // antenas RFID
                B(t, Color.white, -2200, -1800, y, y + 30, 1350, 1650);
            }
            B(t, Negro, -2060, -1940, 6440, 6560, 2480, 2600);           // cámaras
            B(t, Negro, -2060, -1940, 7640, 7760, 2480, 2600);
            solido = null;
            Paleta.Cil(t, Paleta.Hex("#22C55E"), -2000, 7100, 2800, 70, 160);
            solido = "gabinete de inventario";
            B(t, Paleta.Hex("#5D6D7E"), -1400, -800, 8500, 8900, 0, 1400);
            B(t, Negro, -1350, -850, 8490, 8500, 1250, 1650);
            solido = null;
            Etiqueta(t, "5 · ESTACIÓN DE INVENTARIO", -2000, 5300, 0.32f, Paleta.Oscuro);
        }

        static void Rutas(Transform t)
        {
            B(t, Amarillo, -8800, 33500, 5950, 6050, 0, 8);
            B(t, Amarillo, -8800, 33500, 8150, 8250, 0, 8);
            // Trazos de los dos carriles de los AMR (sur → este, norte → oeste)
            for (float x = -8300; x < 33000; x += 1000)
            {
                B(t, Cian, x, x + 600, Bodega.CarrilSur * 1000 - 45, Bodega.CarrilSur * 1000 + 45, 0, 10);
                B(t, Cian, x + 300, x + 900, Bodega.CarrilNorte * 1000 - 45, Bodega.CarrilNorte * 1000 + 45, 0, 10);
            }
            for (float x = -6000; x < 32000; x += 9000)
            {
                Paleta.Texto("→", t, new Vector3(x / 1000f, 0.015f, Bodega.CarrilSur), 0.6f, Color.white);
                Paleta.Texto("←", t, new Vector3(x / 1000f + 4.5f, 0.015f, Bodega.CarrilNorte), 0.6f, Color.white);
            }
            Etiqueta(t, "4 · PASILLO DE AMR", -7000, 5600, 0.3f, Paleta.Oscuro);
        }

        static void Muelles(Transform t)
        {
            for (int i = 0; i < 4; i++)
            {
                float xc = 5000 + i * 8000;
                Color c = ColorMuelle[i];
                B(t, Paleta.Hex("#4A4F55"), xc - 1000, xc + 1000, 0, 2500, -40, 0);     // rampa niveladora
                B(t, Paleta.Hex("#4A4F55"), xc - 1000, xc + 1000, -700, -300, -60, -20);
                B(t, Amarillo, xc - 1000, xc - 900, 0, 2500, -40, 5);
                B(t, Amarillo, xc + 900, xc + 1000, 0, 2500, -40, 5);
                B(t, Negro, xc - 1450, xc - 1150, -420, -300, -900, -450);               // topes
                B(t, Negro, xc + 1150, xc + 1450, -420, -300, -900, -450);
                var abrigo = Paleta.Hex("#2B2B2B");
                B(t, abrigo, xc - 1800, xc - 1500, -900, -300, -100, 3500);
                B(t, abrigo, xc + 1500, xc + 1800, -900, -300, -100, 3500);
                B(t, abrigo, xc - 1800, xc + 1800, -900, -300, 3200, 3500);
                B(t, Paleta.Hex("#6E8CA8"), xc - 1500, xc + 1500, 20, 420, 2950, 3200);   // puerta enrollable
                // Zona de alistamiento con su color
                B(t, c, xc - 1300, xc + 1300, 600, 5600, 0, 3, 0.35f);
                B(t, c, xc - 1300, xc - 1200, 600, 5600, 0, 8);
                B(t, c, xc + 1200, xc + 1300, 600, 5600, 0, 8);
                B(t, c, xc - 1300, xc + 1300, 5500, 5600, 0, 8);
                // Recuadro del soporte de despacho (en M4 el soporte está corrido al este y el frente es de recepción)
                if (i < 3)
                {
                    B(t, c, xc - 600, xc + 600, 1800, 1860, 0, 8);
                    B(t, c, xc - 600, xc + 600, 3340, 3400, 0, 8);
                    B(t, c, xc - 600, xc - 540, 1800, 3400, 0, 8);
                    B(t, c, xc + 540, xc + 600, 1800, 3400, 0, 8);
                }
                // Letrero (en M4, más al este: por ahí baja el AMR al puesto M4-E3)
                float dx = i == 3 ? 400 : 0;
                solido = "letrero del muelle";
                B(t, Gris, xc + 1500 + dx, xc + 1580 + dx, 5520, 5600, 0, 2600);
                solido = null;
                B(t, c, xc + 700 + dx, xc + 1900 + dx, 5520, 5580, 2600, 3200);
                Paleta.Texto($"M{i + 1}", t, new Vector3((xc + 1300 + dx) / 1000f, 2.9f, 5.51f), 0.4f, Color.white, false);
                if (i == 3) PortalRfid.Construir(t, xc);
                Etiqueta(t, $"MUELLE {i + 1} · {NombreMuelle[i].ToUpperInvariant()}", xc, 900, 0.22f, Paleta.Oscuro);
            }
        }

        /// <summary>Hace parpadear el pórtico RFID del muelle 4 (lectura de una estiba).</summary>
        public static void DestellarPortal() => PortalRfid.Instancia?.Destellar();

        static void Camiones(Transform t)
        {
            foreach (var xc in new[] { 5000f, 21000f })
            {
                B(t, Paleta.Hex("#F4F4F4"), xc - 1250, xc + 1250, -13300, -420, -50, 2650);
                B(t, Paleta.Hex("#DADADA"), xc - 1000, xc + 1000, -13300, -12800, 2650, 3150);
                B(t, Oscuro, xc - 900, xc + 900, -13000, -800, -450, -50);
                B(t, Paleta.Hex("#B22222"), xc - 1250, xc + 1250, -16300, -13500, -650, 2150);
                B(t, Paleta.Hex("#2F3F4F"), xc - 1150, xc + 1150, -16330, -16300, 950, 1850);
                foreach (var y in new[] { -2800f, -4100f, -11800f, -15600f })
                {
                    Paleta.Cil(t, Negro, xc - 1250, y, -750, 500, 300, 'x');
                    Paleta.Cil(t, Negro, xc + 950, y, -750, 500, 300, 'x');
                }
            }
        }

        static void SalaControl(Transform t)
        {
            const float x0 = 30900, x1 = 33800;
            solido = "sala de control";
            B(t, Vidrio, x0, x1, 12850, 13000, 0, 3000, 0.5f);
            B(t, Vidrio, x0, x0 + 150, 8500, 13000, 0, 3000, 0.5f);
            B(t, Vidrio, x1 - 150, x1, 8500, 13000, 0, 3000, 0.5f);
            B(t, Vidrio, x0, x1, 8500, 8650, 0, 900, 0.5f);
            B(t, Paleta.Hex("#9FD3F0"), x0, x1, 8500, 8560, 900, 2700, 0.35f);
            solido = null;
            B(t, Paleta.Hex("#CFC6B5"), x0 + 300, x1 - 300, 9100, 9900, 0, 750);
            for (int i = 0; i < 3; i++)
                B(t, Negro, x0 + 450 + i * 750, x0 + 1050 + i * 750, 9600, 9650, 800, 1300);
            Etiqueta(t, "SALA DE\nCONTROL", (x0 + x1) / 2, 11500, 0.32f, Paleta.Oscuro);
        }

        // ------------------------------------------------------------------
        /// <summary>Cuarto frío de vidrio (o zona abierta de secos) con dos puertas al pasillo.</summary>
        public static void CuartoFrio(Transform t, string zona, float x0m, float anchoM, float puerta1, float puerta2, bool cerrado, string titulo)
        {
            float x0 = x0m * 1000, x1 = (x0m + anchoM) * 1000;
            float y0 = 8500, y1 = 18500;
            Color c = Paleta.DeZona(zona);
            solido = "muro del cuarto " + zona;
            if (cerrado)
            {
                var vidrio = Paleta.Hex("#F7FAFC");
                B(t, vidrio, x0, x1, y1 - 150, y1, 0, 4500, 0.3f);
                B(t, vidrio, x0, x0 + 150, y0, y1, 0, 4500, 0.3f);
                B(t, vidrio, x1 - 150, x1, y0, y1, 0, 4500, 0.3f);
                // Muro sur con dos puertas rápidas
                // Puertas de 1,6 m centradas en los soportes, sin pasar de los muros laterales
                float a1 = Mathf.Max(x0 + 150, (puerta1 - 0.8f) * 1000), b1 = (puerta1 + 0.8f) * 1000;
                float a2 = (puerta2 - 0.8f) * 1000, b2 = Mathf.Min(x1 - 150, (puerta2 + 0.8f) * 1000);
                B(t, vidrio, b1, a2, y0, y0 + 150, 0, 4500, 0.3f);
                if (b2 < x1 - 151) B(t, vidrio, b2, x1, y0, y0 + 150, 0, 4500, 0.3f);
                foreach (var (a, b) in new[] { (a1, b1), (a2, b2) })
                {
                    B(t, vidrio, a, b, y0, y0 + 150, 3000, 4500, 0.3f);
                    B(t, Paleta.Hex("#3C6E91"), a - 100, b + 100, y0 - 350, y0, 3000, 3350);
                    B(t, Amarillo, a, a + 100, y0 - 120, y0, 0, 3000);
                    B(t, Amarillo, b - 100, b, y0 - 120, y0, 0, 3000);
                }
                solido = null;
                B(t, vidrio, x0, x1, y0, y1, 4500, 4650, 0.12f);
                // Evaporadores sobre los pasillos
                foreach (var xe in new[] { x0 + 1300f, x0 + 5800f })
                {
                    B(t, Paleta.Hex("#E0E4E8"), xe, xe + 2500, y1 - 750, y1 - 150, 3700, 4350);
                    for (int i = 0; i < 3; i++)
                        Paleta.Cil(t, Oscuro, xe + 450 + i * 800, y1 - 760, 4025, 260, 10, 'y');
                }
            }
            else
            {
                // Secos: zona abierta con postes y malla perimetral
                for (float x = x0; x <= x1 + 1; x += (x1 - x0) / 4)
                {
                    B(t, Gris, x - 30, x + 30, y1 - 30, y1 + 30, 0, 2400);
                    B(t, Gris, x - 30, x + 30, y0 - 30, y0 + 30, 0, 2400);
                }
                for (float y = y0; y <= y1 + 1; y += 2000)
                {
                    B(t, Gris, x0 - 30, x0 + 30, y - 30, y + 30, 0, 2400);
                    B(t, Gris, x1 - 30, x1 + 30, y - 30, y + 30, 0, 2400);
                }
                var malla = Paleta.Hex("#B0B8C0");
                B(t, malla, x0, x1, y1 - 20, y1, 100, 2400, 0.3f);
                B(t, malla, x0 - 10, x0 + 10, y0, y1, 100, 2400, 0.3f);
                B(t, malla, x1 - 10, x1 + 10, y0, y1, 100, 2400, 0.3f);
                solido = null;
                B(t, Amarillo, x0, x1, y0 - 50, y0 + 50, 0, 8);
            }
            solido = null;
            B(t, Color.Lerp(c, Color.white, 0.82f), x0 + 150, x1 - 150, y0 + 150, y1 - 150, 0, 3);
            Paleta.Texto(titulo, t, new Vector3((x0 + x1) / 2000f, 0.015f, 8.9f), 0.42f, Color.Lerp(c, Color.black, 0.3f));
        }
    }
}
