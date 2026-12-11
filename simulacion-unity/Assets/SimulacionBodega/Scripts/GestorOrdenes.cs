using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Recibe las órdenes y las ejecuta con los robots, como en la bodega real.
    ///
    ///   NUEVA      el brazo arma la estiba en recepción (y, si trae destino, se guarda de una vez).
    ///   TRASLADO   de cualquier ubicación a cualquier otra:
    ///                rack → rack del mismo cuarto ............ solo el AGV
    ///                rack → soporte de despacho → AMR ......... a otro cuarto, recepción, caducados o muelle
    ///                AMR → soporte de recepción → AGV → rack .. cuando el destino es un rack
    ///   ORGANIZAR  recepción → primera posición libre de la zona (un TRASLADO).
    ///   DESPACHAR  rack → muelle y al camión (un TRASLADO con destino DSP-Mx).
    ///
    /// Para que dos órdenes nunca se bloqueen entre sí, cada orden toma al empezar todos los
    /// soportes y el muelle que va a usar (en orden alfabético) y solo después pide robots;
    /// quien tiene un robot nunca espera por otra cosa.
    /// </summary>
    public class GestorOrdenes : MonoBehaviour
    {
        public class Orden
        {
            public OrdenWeb D;
            public string Estado = "EN_COLA";  // EN_COLA, EN_CURSO, COMPLETADA
            public string Etapa = "En cola";
            public Estiba Estiba;
            public Ubicacion Origen, Destino;   // Destino null = NUEVA sin guardar
            public float Inicio;
            public readonly List<string> Robots = new List<string>();
        }

        class Ref<T> { public T Valor; }

        public readonly List<Orden> Activas = new List<Orden>();
        public readonly List<Orden> Recientes = new List<Orden>();
        readonly Dictionary<string, List<string>> colas = new Dictionary<string, List<string>>();

        Bodega bodega;
        PuenteWeb puente;
        int consecutivo;

        /// <summary>Se llama cuando una orden termina (la recepción cuenta las estibas guardadas).</summary>
        public event System.Action<Orden> AlCompletar;

        public void Iniciar(Bodega b, PuenteWeb p)
        {
            bodega = b;
            puente = p;
        }

        // ------------------------------------------------------------------
        /// <summary>Valida y aparta lo necesario. Devuelve null si la acepta o el motivo del rechazo.</summary>
        public string Recibir(OrdenWeb d)
        {
            if (d == null) return "Orden vacía";
            d.tipo = (d.tipo ?? "").Trim().ToUpperInvariant();
            if (string.IsNullOrEmpty(d.id)) d.id = $"SIM-{++consecutivo:0000}";
            foreach (var a in Activas)
                if (a.D.id == d.id) return "Ya hay una orden activa con ese id";

            var o = new Orden { D = d, Inicio = Time.time };
            string error;
            switch (d.tipo)
            {
                case "NUEVA": error = PrepararNueva(o); break;
                case "ORGANIZAR": error = PrepararOrganizar(o); break;
                case "DESPACHAR": error = PrepararDespachar(o); break;
                case "TRASLADO": error = PrepararTraslado(o); break;
                default: error = "Tipo de orden desconocido (NUEVA, TRASLADO, ORGANIZAR o DESPACHAR)"; break;
            }
            if (error != null) return error;

            o.Estiba.Orden = d.id;
            if (o.Destino != null && o.Destino.Tipo != TipoUbicacion.Muelle) o.Destino.Reserva = d.id; // los muelles se comparten por turnos
            d.estiba = o.Estiba.Codigo;
            d.origen = o.Origen.Codigo;
            d.destino = o.Destino != null ? o.Destino.Codigo : "";
            if (string.IsNullOrEmpty(d.sku)) d.sku = o.Estiba.Sku;
            if (string.IsNullOrEmpty(d.lote)) d.lote = o.Estiba.Lote;
            if (d.cantidad == 0) d.cantidad = o.Estiba.Cantidad;
            Activas.Add(o);

            string texto = d.tipo == "NUEVA"
                ? $"Nueva estiba {d.estiba} en {d.origen}" + (o.Destino != null ? $" → {d.destino}" : "")
                : $"{Nombre(d.tipo)} {d.estiba}: {d.origen} → {d.destino}";
            puente.Emitir(Evento("ORDEN_ACEPTADA", o, texto));
            StartCoroutine(Ejecutar(o));
            return null;
        }

        static string Nombre(string tipo) => tipo == "ORGANIZAR" ? "Organizar" : tipo == "DESPACHAR" ? "Despachar" : tipo == "NUEVA" ? "Nueva estiba" : "Traslado";

        static EstibaWeb DatosDe(OrdenWeb d, string codigo) => new EstibaWeb
        {
            codigo = codigo, sku = d.sku, producto = d.producto, lote = d.lote, cantidad = d.cantidad,
            estado = string.IsNullOrEmpty(d.estado) ? "VIGENTE" : d.estado, vence = d.vence, peso = d.peso,
        };

        // ----------------------------- Validación -----------------------------
        string PrepararNueva(Orden o)
        {
            var d = o.D;
            if (string.IsNullOrEmpty(d.estiba)) d.estiba = $"EST-{System.DateTime.Now:yyMMdd-HHmmss}";
            if (Estiba.Buscar(d.estiba) != null) return $"Ya existe la estiba {d.estiba}";
            string zona = !string.IsNullOrEmpty(d.zona) ? d.zona.ToUpperInvariant() : Estiba.ZonaDeSku(d.sku);
            var origen = !string.IsNullOrEmpty(d.origen) ? bodega.Buscar(d.origen) : bodega.RecepcionLibre(zona);
            if (origen == null) return string.IsNullOrEmpty(d.origen) ? "Recepción no tiene puestos libres" : $"{d.origen} no existe en la simulación";
            if (origen.Tipo != TipoUbicacion.Recepcion) return $"{origen.Codigo} no es un puesto de recepción (REC-B01 a REC-B06)";
            if (!origen.Libre) return $"El puesto {origen.Codigo} está ocupado";

            Ubicacion destino = null;
            if (!string.IsNullOrEmpty(d.destino))
            {
                destino = bodega.Buscar(d.destino);
                string err = DestinoValido(destino, d.destino, origen);
                if (err != null) return err;
            }
            if (d.cantidad <= 0) d.cantidad = 8;
            o.Estiba = bodega.ColocarNueva(origen, DatosDe(d, d.estiba), d.demo);
            o.Estiba.gameObject.SetActive(true);
            o.Origen = origen;
            o.Destino = destino;
            return null;
        }

        string PrepararOrganizar(Orden o)
        {
            var d = o.D;
            Estiba e = Estiba.Buscar(d.estiba);
            if (d.demo || (e == null && string.IsNullOrEmpty(d.origen)))
            {
                // Estiba de prueba: se crea en el puesto del brazo de su zona
                string zonaDemo = string.IsNullOrEmpty(d.zona) ? Bodega.ZonasRack[Random.Range(0, 3)] : d.zona.ToUpperInvariant();
                var puesto = bodega.RecepcionLibre(zonaDemo);
                if (puesto == null) return "Recepción no tiene puestos libres";
                e = bodega.ColocarNueva(puesto, new EstibaWeb
                {
                    codigo = string.IsNullOrEmpty(d.estiba) ? $"DEMO-{Random.Range(100000, 999999)}" : d.estiba,
                    sku = string.IsNullOrEmpty(d.sku) ? zonaDemo + "-DEMO" : d.sku, producto = "Estiba de prueba",
                    lote = string.IsNullOrEmpty(d.lote) ? "DEMO" : d.lote, cantidad = d.cantidad > 0 ? d.cantidad : 8, estado = "VIGENTE",
                }, true);
                if (string.IsNullOrEmpty(d.zona)) d.zona = zonaDemo;
            }
            else if (e == null)
            {
                var u = bodega.Buscar(d.origen);
                if (u == null) return $"La ubicación {d.origen} no existe en la simulación";
                if (!u.Libre) return $"En {u.Codigo} hay otra estiba o está apartada";
                e = bodega.ColocarNueva(u, DatosDe(d, d.estiba), false);
            }
            var origen = bodega.DondeEsta(e);
            if (origen == null) return $"La estiba {e.Codigo} está en movimiento";
            if (origen.Tipo != TipoUbicacion.Recepcion) return $"La estiba {e.Codigo} está en {origen.Codigo}; para organizar debe estar en recepción";

            if (string.IsNullOrEmpty(d.destino))
            {
                string zona = !string.IsNullOrEmpty(d.zona) ? d.zona.ToUpperInvariant() : !string.IsNullOrEmpty(e.Zona) ? e.Zona : "SC";
                if (System.Array.IndexOf(Bodega.ZonasRack, zona) < 0) return $"La zona {zona} no tiene racks";
                var libre = bodega.PosicionLibre(zona);
                if (libre == null) return $"No hay posiciones libres en {Bodega.NombreZona[zona]}";
                d.destino = libre.Codigo;
            }
            return Completo(o, e, origen, bodega.Buscar(d.destino), d.destino);
        }

        string PrepararDespachar(Orden o)
        {
            var d = o.D;
            Estiba e = Estiba.Buscar(d.estiba);
            if (d.demo && e == null && string.IsNullOrEmpty(d.origen))
            {
                var u = bodega.RackOcupadoAlAzar();
                if (u == null) return "No hay estibas en los racks para despachar (organiza alguna primero)";
                e = u.Ocupante;
            }
            else if (e == null)
            {
                var u = bodega.Buscar(d.origen);
                if (u == null) return $"La ubicación {d.origen} no existe en la simulación";
                if (u.Ocupante != null) e = u.Ocupante;
                else if (u.Tipo == TipoUbicacion.Rack && u.Libre)
                    e = bodega.ColocarNueva(u, DatosDe(d, string.IsNullOrEmpty(d.estiba) ? "EST-" + u.Codigo : d.estiba), false);
                else return $"En {u.Codigo} no hay ninguna estiba";
            }
            var origen = bodega.DondeEsta(e);
            if (origen == null) return $"La estiba {e.Codigo} está en movimiento";
            if (origen.Tipo != TipoUbicacion.Rack) return $"La estiba {e.Codigo} está en {origen.Codigo}; solo se despacha desde los racks";
            if (e.EstadoLote == "CADUCADO") return $"La estiba {e.Codigo} está caducada: va al puesto de caducados, no al muelle";
            if (string.IsNullOrEmpty(d.destino)) d.destino = "DSP-M1";
            return Completo(o, e, origen, bodega.Buscar(d.destino), d.destino);
        }

        string PrepararTraslado(Orden o)
        {
            var d = o.D;
            Estiba e = Estiba.Buscar(d.estiba);
            if (e == null && !string.IsNullOrEmpty(d.origen)) e = bodega.Buscar(d.origen)?.Ocupante;
            if (e == null) return string.IsNullOrEmpty(d.estiba) ? $"No hay estiba en {d.origen}" : $"La estiba {d.estiba} no está en la simulación";
            var origen = bodega.DondeEsta(e);
            if (origen == null) return $"La estiba {e.Codigo} está en movimiento";
            if (string.IsNullOrEmpty(d.destino) && !string.IsNullOrEmpty(d.zona))
            {
                var libre = bodega.PosicionLibre(d.zona.ToUpperInvariant());
                if (libre == null) return $"No hay posiciones libres en {d.zona}";
                d.destino = libre.Codigo;
            }
            return Completo(o, e, origen, bodega.Buscar(d.destino), d.destino);
        }

        string Completo(Orden o, Estiba e, Ubicacion origen, Ubicacion destino, string codigoDestino)
        {
            if (!string.IsNullOrEmpty(e.Orden)) return $"La estiba {e.Codigo} ya está en la orden {e.Orden}";
            if (origen.Tipo == TipoUbicacion.Muelle || origen.Tipo == TipoUbicacion.Transferencia || origen.Tipo == TipoUbicacion.Camion)
                return $"La estiba está en {origen.Codigo}; desde ahí no se traslada";
            string err = DestinoValido(destino, codigoDestino, origen);
            if (err != null) return err;
            if (destino.Tipo == TipoUbicacion.Muelle && destino.Codigo == "DSP-M4" && GestorRecepcion.MuelleOcupado)
                return "El muelle 4 está recibiendo un camión: despacha por M1, M2 o M3";
            if (destino.Tipo == TipoUbicacion.Muelle && e.EstadoLote == "CADUCADO")
                return $"La estiba {e.Codigo} está caducada: no se despacha";
            if (destino.Tipo == TipoUbicacion.Rack && e.EstadoLote == "CADUCADO")
                return $"La estiba {e.Codigo} está caducada: va al puesto de caducados, no a un rack";
            o.Estiba = e;
            o.Origen = origen;
            o.Destino = destino;
            return null;
        }

        static string DestinoValido(Ubicacion destino, string codigo, Ubicacion origen)
        {
            if (destino == null) return $"La ubicación {codigo} no existe en la simulación";
            if (destino == origen) return "El origen y el destino son el mismo";
            if (destino.Tipo == TipoUbicacion.Transferencia) return $"{destino.Codigo} es un soporte interno; elige un rack, recepción, caducados o un muelle";
            if (destino.Tipo == TipoUbicacion.Entrada || destino.Tipo == TipoUbicacion.Camion) return $"{destino.Codigo} es del muelle de recepción: ahí solo deja estibas el AGV de muelle";
            if (destino.Tipo != TipoUbicacion.Muelle && !destino.Libre) return $"{destino.Codigo} está ocupada o apartada por otra orden";
            return null;
        }

        // ----------------------------- Ejecución ------------------------------
        IEnumerator Ejecutar(Orden o)
        {
            if (o.D.tipo == "NUEVA")
            {
                o.Estado = "EN_CURSO";
                Etapa(o, $"El brazo arma la estiba en {o.Origen.Codigo}");
                yield return o.Estiba.AnimarApilado();
                if (o.Destino == null) { Completar(o); yield break; }
            }
            yield return Mover(o);
            Completar(o);
        }

        IEnumerator Mover(Orden o)
        {
            var origen = o.Origen;
            var destino = o.Destino;
            bool mismoCuarto = origen.Tipo == TipoUbicacion.Rack && destino.Tipo == TipoUbicacion.Rack && origen.Zona == destino.Zona;

            // 1. Recursos compartidos, todos al principio y en orden alfabético
            Ubicacion despacho = null, recepcion = null;
            var recursos = new List<string>();
            if (!mismoCuarto)
            {
                if (origen.Tipo == TipoUbicacion.Rack) { despacho = bodega.SoporteDespacho(origen.Zona); recursos.Add(despacho.Codigo); }
                if (destino.Tipo == TipoUbicacion.Rack) { recepcion = bodega.SoporteRecepcion(destino.Zona); recursos.Add(recepcion.Codigo); }
                if (destino.Tipo == TipoUbicacion.Muelle) recursos.Add(destino.Codigo);
            }
            recursos.Sort(System.StringComparer.Ordinal);
            foreach (var r in recursos)
            {
                Etapa(o, $"Esperando {Recurso(r)}");
                yield return Tomar(r, o);
            }
            o.Estado = "EN_CURSO";

            // 2. Tramos con robots
            if (mismoCuarto)
            {
                yield return TramoAGV(o, origen.Zona, origen, destino);
            }
            else
            {
                var actual = origen;
                if (despacho != null)
                {
                    yield return TramoAGV(o, origen.Zona, origen, despacho);
                    actual = despacho;
                }
                yield return TramoAMR(o, actual, recepcion ?? destino);
                if (despacho != null) Soltar(despacho.Codigo, o);
                if (recepcion != null)
                {
                    yield return TramoAGV(o, destino.Zona, recepcion, destino);
                    Soltar(recepcion.Codigo, o);
                }
                if (destino.Tipo == TipoUbicacion.Muelle)
                {
                    Etapa(o, $"Cargando en el vehículo del {destino.Codigo}");
                    yield return CargarEnVehiculo(destino);
                    Soltar(destino.Codigo, o);
                }
            }
        }

        string Recurso(string codigo)
        {
            if (codigo.EndsWith("-TR")) return "el soporte de recepción de " + Bodega.NombreZona[codigo.Substring(0, 2)];
            if (codigo.EndsWith("-TD")) return "el soporte de despacho de " + Bodega.NombreZona[codigo.Substring(0, 2)];
            return "el muelle " + codigo;
        }

        IEnumerator TramoAGV(Orden o, string zona, Ubicacion de, Ubicacion a)
        {
            var agv = bodega.AGVs[zona];
            Etapa(o, $"Esperando el {agv.Id}");
            yield return Tomar(agv.Id, o);
            agv.Asignar(o.D.id);
            if (!o.Robots.Contains(agv.Id)) o.Robots.Add(agv.Id);
            Etapa(o, $"{agv.Id} toma la estiba en {de.Codigo}", agv);
            yield return agv.Recoger(de);
            Etapa(o, $"{agv.Id} la lleva a {a.Codigo}" + (a.Tipo == TipoUbicacion.Rack ? $" (nivel {a.Nivel})" : ""), agv);
            yield return agv.Entregar(a);
            agv.Liberar();
            Soltar(agv.Id, o);
        }

        IEnumerator TramoAMR(Orden o, Ubicacion de, Ubicacion a)
        {
            var amr = new Ref<Robot>();
            Etapa(o, "Esperando un AMR libre");
            yield return TomarAMR(o, de.Centro, amr);
            if (!o.Robots.Contains(amr.Valor.Id)) o.Robots.Add(amr.Valor.Id);
            Etapa(o, $"{amr.Valor.Id} recoge en {de.Codigo}", amr.Valor);
            yield return amr.Valor.Recoger(de);
            string via = de.Tipo == TipoUbicacion.Recepcion ? " pasando por la estación de inventario" : "";
            Etapa(o, $"{amr.Valor.Id} la lleva a {a.Codigo}{via}", amr.Valor);
            yield return amr.Valor.Entregar(a);
            amr.Valor.Liberar();
        }

        IEnumerator CargarEnVehiculo(Ubicacion muelle)
        {
            var e = muelle.Ocupante;
            if (e == null) yield break;
            muelle.Ocupante = null;
            e.Ubicacion = null;
            // El montacargas del cliente la sube al camión (animación sencilla)
            var puntos = new List<Vector3> { e.transform.position };
            Vector3 a = e.transform.position;
            if (muelle.Codigo == "DSP-M4")
            {
                // El soporte de M4 está al este: pasa entre los puestos de entrada y el pasillo del AGV de muelle
                puntos.Add(new Vector3(a.x, 0.02f, 2.48f));
                puntos.Add(new Vector3(Bodega.X_MuelleRecepcion, 0.02f, 2.48f));
                a.x = Bodega.X_MuelleRecepcion;
            }
            puntos.Add(new Vector3(a.x, 0.02f, -0.9f));
            puntos.Add(new Vector3(a.x, 0.02f, -6.5f));
            for (int i = 1; i < puntos.Count; i++)
            {
                float d = Vector3.Distance(puntos[i - 1], puntos[i]);
                float t = 0f;
                while (t < 1f)
                {
                    t += Time.deltaTime / Mathf.Clamp(d / 2.5f, 0.8f, 3f);
                    e.transform.position = Vector3.Lerp(puntos[i - 1], puntos[i], Mathf.SmoothStep(0, 1, t));
                    yield return null;
                }
            }
            Destroy(e.gameObject);
        }

        void Completar(Orden o)
        {
            o.Estado = "COMPLETADA";
            o.Etapa = "Completada";
            if (o.Estiba != null)
            {
                o.Estiba.Orden = null;
                o.Estiba.FinUltimaOrden = Time.realtimeSinceStartup;
            }
            if (o.Destino != null && o.Destino.Reserva == o.D.id) o.Destino.Reserva = null;
            Activas.Remove(o);
            Recientes.Insert(0, o);
            if (Recientes.Count > 20) Recientes.RemoveAt(Recientes.Count - 1);
            var ev = Evento("ORDEN_COMPLETADA", o, $"Orden {o.D.id} completada en {Time.time - o.Inicio:0} s");
            ev.robot = string.Join(" + ", o.Robots);
            puente.Emitir(ev);
            AlCompletar?.Invoke(o);
        }

        // ----------------------- Recursos y colas -------------------------
        IEnumerator Tomar(string recurso, Orden o)
        {
            if (!colas.TryGetValue(recurso, out var cola)) colas[recurso] = cola = new List<string>();
            if (!cola.Contains(o.D.id)) cola.Add(o.D.id);
            while (cola.Count > 0 && cola[0] != o.D.id) yield return null;
        }

        void Soltar(string recurso, Orden o)
        {
            if (colas.TryGetValue(recurso, out var cola)) cola.Remove(o.D.id);
        }

        /// <summary>
        /// AMR para un tramo. Las estibas que llegan en camión las guardan AMR-03 y AMR-04 (así la
        /// recepción no frena los despachos); el resto usa cualquiera, primero AMR-01 y AMR-02.
        /// </summary>
        IEnumerator TomarAMR(Orden o, Vector3 cerca, Ref<Robot> r)
        {
            bool recepcion = !string.IsNullOrEmpty(o.D.recepcion);
            string cola = recepcion ? "AMR-REC" : "AMR";
            yield return Tomar(cola, o);
            Robot elegido = null;
            while (elegido == null)
            {
                float mejor = float.MaxValue;
                for (int i = 0; i < bodega.AMRs.Count; i++)
                {
                    var a = bodega.AMRs[i];
                    bool deRecepcion = i >= 2;
                    if (!a.Disponible || (recepcion && !deRecepcion)) continue;
                    float dist = Vector3.Distance(a.transform.position, cerca) - a.Bateria * 0.05f + (!recepcion && deRecepcion ? 15f : 0f);
                    if (dist < mejor) { mejor = dist; elegido = a; }
                }
                if (elegido == null) yield return null;
            }
            elegido.Asignar(o.D.id);
            Soltar(cola, o);
            r.Valor = elegido;
        }

        // ---------------------------- Varios ------------------------------
        void Etapa(Orden o, string texto, Robot robot = null)
        {
            o.Etapa = texto;
            var ev = Evento("ETAPA", o, texto);
            ev.robot = robot != null ? robot.Id : "";
            puente.Emitir(ev);
        }

        static EventoWeb Evento(string tipo, Orden o, string texto) => new EventoWeb
        {
            tipo = tipo, id = o.D.id, tipoOrden = o.D.tipo, texto = texto, externa = o.D.externa, recepcion = o.D.recepcion ?? "",
            producto = o.D.producto ?? "", vence = o.D.vence ?? "", peso = o.D.peso,
            estiba = o.D.estiba ?? "", sku = o.D.sku ?? "", lote = o.D.lote ?? "", cantidad = o.D.cantidad,
            origen = o.D.origen ?? "", destino = o.D.destino ?? "",
            zona = o.Destino != null && o.Destino.Tipo == TipoUbicacion.Rack ? o.Destino.Zona : (o.Origen != null ? o.Origen.Zona : ""),
        };

        /// <summary>Órdenes de prueba para el panel interno (sin la página).</summary>
        public string Prueba(string tipo)
        {
            switch (tipo)
            {
                case "NUEVA":
                {
                    string zona = Bodega.ZonasRack[Random.Range(0, 3)];
                    var libre = bodega.PosicionLibre(zona);
                    return Recibir(new OrdenWeb
                    {
                        tipo = "NUEVA", demo = true, zona = zona, sku = zona + "-DEMO", producto = "Estiba de prueba",
                        lote = "DEMO", cantidad = 8, destino = libre != null ? libre.Codigo : "",
                    });
                }
                case "TRASLADO":
                {
                    var de = bodega.RackOcupadoAlAzar();
                    if (de == null) return "No hay estibas en los racks";
                    string zona = Bodega.ZonasRack[Random.Range(0, 3)];
                    var a = bodega.PosicionLibre(zona);
                    if (a == null) return "No hay posiciones libres";
                    return Recibir(new OrdenWeb { tipo = "TRASLADO", demo = true, estiba = de.Ocupante.Codigo, destino = a.Codigo });
                }
                default:
                    return Recibir(new OrdenWeb { tipo = tipo, demo = true });
            }
        }

        /// <summary>Cancela todo y deja la bodega vacía con los robots en sus bases.</summary>
        public void Reiniciar()
        {
            StopAllCoroutines();
            colas.Clear();
            Activas.Clear();
            Recientes.Clear();
            foreach (var r in Robot.Todos.ToArray()) r.Reiniciar();
            bodega.LimpiarTodo();
            Interferencias.Reiniciar();
        }
    }
}
