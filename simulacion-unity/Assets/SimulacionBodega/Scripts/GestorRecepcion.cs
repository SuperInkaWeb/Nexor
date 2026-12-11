using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Recepción de camiones en el muelle 4, paso a paso como en la operación real:
    ///
    ///   1. LLEGANDO     el camión entra al patio, abre puertas y atraca (calzos, seguro, rampa).
    ///   2. ATRACADO     revisión de sellos y temperatura del furgón; se autoriza la descarga.
    ///   3. DESCARGANDO  el AGV de muelle saca cada estiba (fila 1 → 11), el pórtico RFID y la cámara
    ///                   de la puerta la leen (LECTURA), y la deja en un puesto de entrada M4-E1..E3,
    ///                   donde la báscula la pesa. Enseguida se crea la orden de guardado:
    ///                   AMR-03/04 → soporte de recepción del cuarto → AGV del cuarto → rack (FEFO: nivel bajo,
    ///                   posición cercana a la puerta).
    ///   4. DESCARGADO   furgón vacío: cierra puertas y sale (LIBERADO).
    ///   5. COMPLETO     todas las estibas guardadas; la página registró la ENTRADA de cada una.
    ///
    /// Un solo AGV de muelle trabaja a la vez en el frente del muelle (el pasillo es angosto); el otro
    /// espera cargando. Si el que trabaja baja de 35 % de batería, se va a cargar y entra el otro
    /// (relevo por batería, así se cubren turnos de 12 h).
    /// Los camiones que llegan mientras otro descarga esperan su turno en el patio.
    /// </summary>
    public class GestorRecepcion : MonoBehaviour
    {
        public const float BateriaRelevo = 35f;

        public class Recepcion
        {
            public CamionWeb D;
            public string Fase = "EN_COLA";
            public int Total, Descargadas, Leidas, Guardadas;
            public float Inicio;
            public CamionRecepcion Camion;
        }

        /// <summary>true mientras hay un camión de recepción en el muelle 4: no se despacha por M4.</summary>
        public static bool MuelleOcupado { get; private set; }
        public static GestorRecepcion Instancia { get; private set; }

        /// <summary>Camión que está en el muelle 4 (o llegando).</summary>
        public Recepcion Actual { get; private set; }
        /// <summary>Recepciones con estibas aún por guardar (el camión ya pudo haber salido).</summary>
        public readonly List<Recepcion> EnCurso = new List<Recepcion>();
        public readonly List<Recepcion> EnCola = new List<Recepcion>();
        public readonly List<Recepcion> Terminadas = new List<Recepcion>();

        Bodega bodega;
        GestorOrdenes gestor;
        PuenteWeb puente;
        RobotMuelle activo;
        Transform contenedor;
        int pruebas;

        public void Iniciar(Bodega b, GestorOrdenes g, PuenteWeb p)
        {
            Instancia = this;
            bodega = b;
            gestor = g;
            puente = p;
            contenedor = new GameObject("Camiones de recepción").transform;
            contenedor.SetParent(b.transform, false);
            gestor.AlCompletar += OrdenCompletada;
        }

        // ------------------------------------------------------------------
        /// <summary>Valida el aviso del camión. Devuelve null si lo acepta o el motivo del rechazo.</summary>
        public string Recibir(CamionWeb d)
        {
            if (d == null) return "Camión vacío";
            if (string.IsNullOrEmpty(d.id)) d.id = $"CAM-{++pruebas:00}";
            if (d.estibas == null || d.estibas.Length == 0) return $"El camión {d.id} no trae estibas en el aviso";
            if (d.estibas.Length > bodega.PuestosCamion.Count) return $"Un furgón lleva máximo {bodega.PuestosCamion.Count} estibas; el aviso trae {d.estibas.Length}";
            foreach (var r in EnCurso) if (r.D.id == d.id) return $"El camión {d.id} ya se está recibiendo";
            foreach (var r in EnCola) if (r.D.id == d.id) return $"El camión {d.id} ya está en la fila";

            // Códigos únicos y zonas válidas; cupo en los racks (contando lo que ya viene en otros camiones)
            var codigos = new HashSet<string>(System.StringComparer.OrdinalIgnoreCase);
            var necesita = new Dictionary<string, int> { ["CG"] = 0, ["RF"] = 0, ["SC"] = 0 };
            foreach (var x in d.estibas)
            {
                if (x == null || string.IsNullOrEmpty(x.codigo)) return "Hay una estiba sin código en el aviso";
                if (!codigos.Add(x.codigo)) return $"El código {x.codigo} está repetido en el aviso";
                if (Estiba.Buscar(x.codigo) != null) return $"La estiba {x.codigo} ya está en la bodega";
                x.zona = string.IsNullOrEmpty(x.zona) ? Estiba.ZonaDeSku(x.sku) : x.zona.Trim().ToUpperInvariant();
                if (!necesita.ContainsKey(x.zona)) return $"La estiba {x.codigo} ({x.sku}) no tiene zona CG, RF o SC";
                if (x.cantidad <= 0) x.cantidad = 8;
                necesita[x.zona]++;
            }
            var pendientes = new List<Recepcion>(EnCola);
            pendientes.AddRange(EnCurso);
            foreach (var r in pendientes)
                foreach (var x in r.D.estibas)
                {
                    var e = Estiba.Buscar(x.codigo);
                    // Lo que aún no tiene orden de guardado (la orden ya apartó su posición)
                    if (e == null || e.Orden == r.D.id) necesita[x.zona]++;
                }
            foreach (var z in Bodega.ZonasRack)
            {
                int libres = Libres(z);
                if (necesita[z] > libres)
                    return $"No caben: {Bodega.NombreZona[z]} tiene {libres} posiciones libres y llegan {necesita[z]} estibas (con los camiones pendientes)";
            }

            var rec = new Recepcion { D = d, Total = d.estibas.Length, Inicio = Time.time };
            if (Actual == null) Iniciar(rec);
            else
            {
                EnCola.Add(rec);
                Emitir(rec, $"{d.id} espera en el patio: el muelle 4 está ocupado con {Actual.D.id}");
            }
            return null;
        }

        int Libres(string zona)
        {
            int n = 0;
            foreach (var u in bodega.Ubicaciones.Values)
                if (u.Tipo == TipoUbicacion.Rack && u.Zona == zona && u.Libre) n++;
            return n;
        }

        void Iniciar(Recepcion r)
        {
            Actual = r;
            EnCurso.Add(r);
            MuelleOcupado = true;
            StartCoroutine(Procesar(r));
        }

        // ------------------------------------------------------------------
        IEnumerator Procesar(Recepcion r)
        {
            var d = r.D;
            Fase(r, "LLEGANDO", $"{d.id} ({d.placa}) entra al patio con {r.Total} estibas de {d.proveedor}");
            r.Camion = CamionRecepcion.Crear(contenedor, d);
            r.Camion.Cargar(bodega, d, d.id);
            yield return r.Camion.Llegar();

            // Ya atracado: las estibas quedan en sus puestos del furgón
            for (int i = 0; i < r.Camion.Estibas.Count; i++)
                bodega.Apoyar(r.Camion.Estibas[i], bodega.PuestosCamion[i], 0f);
            Fase(r, "ATRACADO", $"{d.id} atracado en M4: calzos, seguro del vehículo y rampa niveladora");
            yield return new WaitForSeconds(4f);
            float tFurgon = Random.Range(-19.5f, -18.2f);
            var ev = Evento(r, "CAMION", $"Sellos íntegros · registro de temperatura del furgón {tFurgon:0.0} °C · descarga autorizada");
            ev.fase = "ATRACADO";
            ev.temperatura = tFurgon;
            puente.Emitir(ev);
            yield return new WaitForSeconds(3f);

            Fase(r, "DESCARGANDO", $"Descarga de {d.id}: el AGV de muelle saca las estibas de la fila 1 a la 11");
            for (int i = 0; i < r.Camion.Estibas.Count; i++)
            {
                var e = r.Camion.Estibas[i];
                var puesto = bodega.PuestosCamion[i];
                var x = d.estibas[i];

                // Puesto de entrada libre, el más cercano a la columna de la estiba
                Ubicacion entrada = null;
                bool avisado = false;
                while ((entrada = EntradaLibre(puesto.Centro.x)) == null)
                {
                    if (!avisado) { Emitir(r, "Los 3 puestos de entrada están llenos: el AGV de muelle espera a los AMR"); avisado = true; }
                    yield return null;
                }
                entrada.Reserva = d.id;

                yield return ElegirAGV(r);
                var m = activo;
                yield return m.Recoger(puesto);

                // Pasó por el pórtico de la puerta: lectura RFID + cámara, y peso en la báscula del puesto
                r.Leidas++;
                Escenario.DestellarPortal();
                var lectura = Evento(r, "LECTURA", $"Pórtico M4 leyó {e.Codigo} · {x.sku} lote {x.lote} · {x.cantidad} und · coincide con el aviso");
                lectura.estiba = e.Codigo; lectura.sku = x.sku; lectura.lote = x.lote; lectura.cantidad = x.cantidad;
                lectura.producto = x.producto; lectura.vence = x.vence; lectura.zona = x.zona; lectura.robot = m.Id;
                lectura.peso = e.PesoKg;
                lectura.temperatura = TemperaturaProducto(x.zona);
                puente.Emitir(lectura);

                yield return m.Entregar(entrada);
                entrada.Reserva = null;
                r.Descargadas++;
                Progreso(r, $"{e.Codigo} en {entrada.Codigo} ({e.PesoKg:0} kg en báscula) · {r.Descargadas}/{r.Total} descargadas");
                StartCoroutine(Guardar(r, e, x));
            }

            // Furgón vacío: el AGV vuelve a su base y el camión sale
            if (activo != null)
            {
                var m = activo;
                activo = null;
                yield return m.Estacionar();
                m.Liberar();
            }
            Fase(r, "DESCARGADO", $"{d.id} descargado en {Time.time - r.Inicio:0} s: cierra puertas y sale del muelle");
            yield return r.Camion.Salir();
            Destroy(r.Camion.gameObject);
            r.Camion = null;
            MuelleOcupado = false;
            Fase(r, "LIBERADO", $"{d.id} salió del muelle 4");
            Actual = null;
            // El muelle queda libre: entra el siguiente camión mientras los AMR terminan de guardar
            if (EnCola.Count > 0)
            {
                var siguiente = EnCola[0];
                EnCola.RemoveAt(0);
                Iniciar(siguiente);
            }

            while (r.Guardadas < r.Total) yield return null;
            Fase(r, "COMPLETO", $"Recepción de {d.id} completa: {r.Total} estibas leídas, pesadas y guardadas en {Time.time - r.Inicio:0} s");
            EnCurso.Remove(r);
            Terminadas.Insert(0, r);
            if (Terminadas.Count > 10) Terminadas.RemoveAt(Terminadas.Count - 1);
        }

        Ubicacion EntradaLibre(float cerca)
        {
            Ubicacion mejor = null;
            foreach (var u in bodega.EntradasM4)
                if (u.Libre && (mejor == null || Mathf.Abs(u.Centro.x - cerca) < Mathf.Abs(mejor.Centro.x - cerca))) mejor = u;
            return mejor;
        }

        /// <summary>Mantiene el AGV de muelle que trabaja; lo releva si se queda sin batería.</summary>
        IEnumerator ElegirAGV(Recepcion r)
        {
            if (activo != null && activo.Bateria >= BateriaRelevo) yield break;
            if (activo != null)
            {
                var cansado = activo;
                activo = null;
                Emitir(r, $"{cansado.Id} con {cansado.Bateria:0} % de batería: va a cargar y entra el relevo");
                yield return cansado.Estacionar();
                cansado.Liberar();
            }
            RobotMuelle elegido = null;
            while (elegido == null)
            {
                foreach (var m in bodega.AGVsMuelle)
                    if (m.Disponible && (elegido == null || m.Bateria > elegido.Bateria)) elegido = m;
                if (elegido == null) yield return null;
            }
            elegido.Asignar(r.D.id);
            activo = elegido;
            Emitir(r, $"{elegido.Id} ({elegido.Bateria:0} % de batería) descarga {r.D.id}");
        }

        /// <summary>Orden de guardado: del puesto de entrada al rack de su zona. Reintenta si no hay cupo.</summary>
        IEnumerator Guardar(Recepcion r, Estiba e, EstibaCamionWeb x)
        {
            int n = r.D.estibas.Length;
            int indice = System.Array.IndexOf(r.D.estibas, x) + 1;
            bool avisado = false;
            while (true)
            {
                e.Orden = null;
                string error = gestor.Recibir(new OrdenWeb
                {
                    id = $"{r.D.id}-{indice:00}", tipo = "TRASLADO", estiba = e.Codigo, zona = x.zona, recepcion = r.D.id,
                    sku = x.sku, lote = x.lote, cantidad = x.cantidad, producto = x.producto, vence = x.vence, peso = x.peso,
                });
                if (error == null) yield break;
                e.Orden = r.D.id;
                if (!avisado) { Emitir(r, $"{e.Codigo} espera en el puesto de entrada: {error}"); avisado = true; }
                yield return new WaitForSeconds(5f);
            }
        }

        void OrdenCompletada(GestorOrdenes.Orden o)
        {
            if (string.IsNullOrEmpty(o.D.recepcion)) return;
            var r = EnCurso.Find(x => x.D.id == o.D.recepcion);
            if (r == null) return;
            r.Guardadas++;
            Progreso(r, $"{o.D.estiba} guardada en {o.D.destino} · {r.Guardadas}/{r.Total} guardadas");
        }

        static float TemperaturaProducto(string zona)
        {
            switch (zona)
            {
                case "CG": return Mathf.Round(Random.Range(-20.5f, -18.3f) * 10f) / 10f;
                case "RF": return Mathf.Round(Random.Range(1.2f, 3.6f) * 10f) / 10f;
                default: return Mathf.Round(Random.Range(17f, 22f) * 10f) / 10f;
            }
        }

        // ------------------------------ Eventos ------------------------------
        EventoWeb Evento(Recepcion r, string tipo, string texto) => new EventoWeb
        {
            tipo = tipo, id = r.D.id, camion = r.D.id, recepcion = r.D.id, texto = texto, fase = r.Fase,
            total = r.Total, descargadas = r.Descargadas, leidas = r.Leidas, guardadas = r.Guardadas,
        };

        void Fase(Recepcion r, string fase, string texto)
        {
            r.Fase = fase;
            puente.Emitir(Evento(r, "CAMION", texto));
        }

        void Progreso(Recepcion r, string texto) => puente.Emitir(Evento(r, "CAMION", texto));
        void Emitir(Recepcion r, string texto) => puente.Emitir(Evento(r, "CAMION", texto));

        // ------------------------------ Pruebas ------------------------------
        /// <summary>Camión de prueba para el panel interno: 12 estibas mezcladas de las 3 zonas.</summary>
        public string Prueba(int cantidad = 12)
        {
            int n = ++pruebas;
            string[] skus = { "CG-POL-ENT", "RF-PEC", "SC-HAR", "CG-ALA", "RF-POL-ENT", "SC-BOL" };
            var lista = new EstibaCamionWeb[Mathf.Clamp(cantidad, 1, 33)];
            for (int i = 0; i < lista.Length; i++)
            {
                string sku = skus[i % skus.Length];
                lista[i] = new EstibaCamionWeb
                {
                    codigo = $"PRB{n:00}-{i + 1:00}-{Random.Range(1000, 9999)}", sku = sku, producto = "Estiba de prueba",
                    lote = $"PRB{n:00}", cantidad = 8, zona = Estiba.ZonaDeSku(sku), peso = 8 * 18f,
                };
            }
            return Recibir(new CamionWeb { id = $"PRB-{n:00}", placa = "SIM-000", proveedor = "Proveedor de prueba", estibas = lista });
        }

        /// <summary>Cancela la recepción y saca el camión (botón reiniciar).</summary>
        public void Reiniciar()
        {
            StopAllCoroutines();
            if (Actual != null && Actual.Camion != null) Destroy(Actual.Camion.gameObject);
            foreach (Transform h in contenedor) Destroy(h.gameObject);
            Actual = null;
            EnCola.Clear();
            EnCurso.Clear();
            activo = null;
            MuelleOcupado = false;
        }
    }
}
