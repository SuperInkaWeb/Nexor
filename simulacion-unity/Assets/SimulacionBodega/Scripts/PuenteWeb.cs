using System;
using System.Collections.Generic;
using UnityEngine;
#if UNITY_WEBGL && !UNITY_EDITOR
using System.Runtime.InteropServices;
#endif

namespace SimulacionBodega
{
    /// <summary>
    /// Puente con la página del Centro de Control.
    ///
    /// Página → Unity (WebGL):
    ///   unityInstance.SendMessage("PuenteWeb", "RecibirOrden", json)      // OrdenWeb: NUEVA, TRASLADO, ORGANIZAR, DESPACHAR
    ///   unityInstance.SendMessage("PuenteWeb", "RecibirCamion", json)     // CamionWeb: camión con su aviso de despacho (muelle 4)
    ///   unityInstance.SendMessage("PuenteWeb", "CargarOcupacion", json)   // OcupacionWeb
    ///   unityInstance.SendMessage("PuenteWeb", "Configurar", json)        // ConfigWeb
    ///   unityInstance.SendMessage("PuenteWeb", "Prueba", "NUEVA|ORGANIZAR|TRASLADO|DESPACHAR|CAMION")
    ///   unityInstance.SendMessage("PuenteWeb", "Camara", "general|proceso|CG|RF|SC|despacho|recepcion|planta")
    ///   unityInstance.SendMessage("PuenteWeb", "Reiniciar")
    ///
    /// Unity → página: window recibe el evento "simulacion-unity" con el JSON de EventoWeb en detail.
    /// </summary>
    public class PuenteWeb : MonoBehaviour
    {
        public const string Version = "3.0.0";

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void SimEnviarEvento(string json);
#endif

        public static PuenteWeb Instancia { get; private set; }

        /// <summary>Últimos eventos (para el panel interno).</summary>
        public readonly List<string> Bitacora = new List<string>();

        Bodega bodega;
        GestorOrdenes gestor;
        CamaraOrbital camara;
        HudSimulacion hud;

        public void Iniciar(Bodega b, GestorOrdenes g, CamaraOrbital c, HudSimulacion h)
        {
            Instancia = this;
            bodega = b;
            gestor = g;
            camara = c;
            hud = h;
        }

        void Start()
        {
            Emitir(new EventoWeb { tipo = "LISTO", texto = "Simulación lista", version = Version });
            StartCoroutine(Telemetria());
        }

        // Estado de los robots cada 0,5 s de tiempo real (no depende de la velocidad de simulación)
        System.Collections.IEnumerator Telemetria()
        {
            var espera = new WaitForSecondsRealtime(0.5f);
            while (true)
            {
                yield return espera;
                EmitirRobots();
            }
        }

        // --------------------- Llamados desde la página --------------------
        public void RecibirOrden(string json)
        {
            OrdenWeb d;
            try { d = JsonUtility.FromJson<OrdenWeb>(json); }
            catch (Exception ex) { Rechazar(null, "JSON de la orden no válido: " + ex.Message); return; }
            string error = gestor.Recibir(d);
            if (error != null) Rechazar(d, error);
        }

        public void RecibirCamion(string json)
        {
            CamionWeb d;
            try { d = JsonUtility.FromJson<CamionWeb>(json); }
            catch (Exception ex) { RechazarCamion(null, "JSON del camión no válido: " + ex.Message); return; }
            var r = GestorRecepcion.Instancia;
            string error = r == null ? "La recepción de camiones no está lista" : r.Recibir(d);
            if (error != null) RechazarCamion(d, error);
        }

        void RechazarCamion(CamionWeb d, string motivo)
        {
            Emitir(new EventoWeb { tipo = "CAMION_RECHAZADO", id = d?.id ?? "", camion = d?.id ?? "", texto = motivo, fase = "RECHAZADO" });
        }

        public void CargarOcupacion(string json)
        {
            OcupacionWeb datos;
            try { datos = JsonUtility.FromJson<OcupacionWeb>(json); }
            catch (Exception ex) { Emitir(new EventoWeb { tipo = "OCUPACION", texto = "JSON no válido: " + ex.Message }); return; }
            AplicarOcupacion(datos, "página");
        }

        /// <summary>true = los cambios que llegan del Centro de Control se hacen con los robots (no de golpe).</summary>
        public static bool AnimarCambios = true;
        int consecutivoExterno;

        /// <summary>
        /// Deja la bodega igual al inventario recibido, por diferencias:
        ///   • estiba nueva en recepción → el brazo la arma (NUEVA);
        ///   • estiba que cambió de ubicación → los robots la llevan (TRASLADO ya registrado);
        ///   • estiba que pasó a un muelle → la despachan y sube al camión;
        ///   • estiba que ya no está → se retira;
        ///   • datos (lote, estado, vencimiento) → se actualizan.
        /// Las estibas que una orden está moviendo, o que la terminaron hace menos de 20 s, no se tocan.
        /// Si un movimiento no se puede hacer con robots, la estiba se pone en su sitio directamente.
        /// </summary>
        public void AplicarOcupacion(OcupacionWeb datos, string fuente)
        {
            var lista = new List<(EstibaWeb dato, Ubicacion u)>();
            int ignoradas = 0;
            if (datos != null && datos.estibas != null)
                foreach (var it in datos.estibas)
                {
                    var u = it == null ? null : bodega.Buscar(it.ubicacion);
                    if (u == null || u.Tipo == TipoUbicacion.Transferencia) { ignoradas++; continue; }
                    if (string.IsNullOrEmpty(it.codigo)) it.codigo = "EST-" + u.Codigo;
                    lista.Add((it, u));
                }
            float ahora = Time.realtimeSinceStartup;
            bool Ocupada(Estiba e) => e != null && (!string.IsNullOrEmpty(e.Orden) || ahora - e.FinUltimaOrden < 20f);

            // 1. Retirar las estibas libres que ya no aparecen
            var codigos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var (dato, _) in lista) codigos.Add(dato.codigo);
            int quitadas = 0;
            foreach (var e in Estiba.Todas.ToArray())
                if (e != null && !Ocupada(e) && !codigos.Contains(e.Codigo))
                {
                    bodega.Quitar(e);
                    quitadas++;
                }

            // 2. Las que cambiaron de sitio: con robots si se puede
            var aMano = new List<(Estiba e, Ubicacion u)>();
            int animadas = 0;
            foreach (var (dato, u) in lista)
            {
                var e = Estiba.Buscar(dato.codigo);
                if (e == null || Ocupada(e)) continue;
                e.Actualizar(dato);
                if (e.Ubicacion == u.Codigo) continue;
                if (AnimarCambios && (u.Libre || u.Tipo == TipoUbicacion.Muelle))
                {
                    var orden = new OrdenWeb { id = $"EXT-{++consecutivoExterno:0000}", tipo = "TRASLADO", estiba = e.Codigo, destino = u.Codigo, externa = true };
                    if (gestor.Recibir(orden) == null) { animadas++; continue; }
                }
                if (u.Tipo != TipoUbicacion.Muelle) aMano.Add((e, u));
                else bodega.Quitar(e);
            }
            // Liberar primero todos los sitios de las que van a mano (así dos estibas pueden intercambiarse)
            foreach (var (e, _) in aMano)
            {
                var anterior = bodega.DondeEsta(e);
                if (anterior != null && anterior.Ocupante == e) anterior.Ocupante = null;
                e.Ubicacion = null;
            }
            int movidas = 0;
            foreach (var (e, u) in aMano)
            {
                if (u.Libre) { bodega.Apoyar(e, u, 0f); movidas++; }
                else { bodega.Quitar(e); ignoradas++; }
            }

            // 3. Nuevas: en recepción las arma el brazo; en otros sitios aparecen directamente
            int colocadas = 0;
            foreach (var (dato, u) in lista)
            {
                if (Estiba.Buscar(dato.codigo) != null || u.Tipo == TipoUbicacion.Muelle) continue;
                if (!u.Libre) { ignoradas++; continue; }
                if (AnimarCambios && u.Tipo == TipoUbicacion.Recepcion && sincronizada)
                {
                    var orden = new OrdenWeb
                    {
                        id = $"EXT-{++consecutivoExterno:0000}", tipo = "NUEVA", externa = true, estiba = dato.codigo, origen = u.Codigo,
                        sku = dato.sku, producto = dato.producto, lote = dato.lote, cantidad = dato.cantidad, estado = dato.estado,
                        vence = dato.vence, peso = dato.peso,
                    };
                    if (gestor.Recibir(orden) == null) { colocadas++; continue; }
                }
                bodega.ColocarNueva(u, dato, false);
                colocadas++;
            }
            sincronizada = true;

            Emitir(new EventoWeb
            {
                tipo = "OCUPACION", colocadas = colocadas, ignoradas = ignoradas,
                texto = $"Inventario ({fuente}): {lista.Count} estibas" +
                        (colocadas + movidas + quitadas + animadas > 0
                            ? $" · {colocadas} nuevas, {animadas} movidas por los robots, {movidas} reubicadas, {quitadas} retiradas"
                            : " · sin cambios") +
                        (ignoradas > 0 ? $" · {ignoradas} sin lugar en la simulación" : ""),
            });
        }

        /// <summary>La primera carga dibuja la bodega tal cual; después, los cambios se animan.</summary>
        bool sincronizada;

        /// <summary>Avisa a la página qué posición o estiba se eligió con clic.</summary>
        public void EmitirSeleccion(Ubicacion u, Estiba e)
        {
            Emitir(new EventoWeb
            {
                tipo = "SELECCION",
                ubicacion = u != null ? u.Codigo : (e != null ? e.Ubicacion ?? "" : ""),
                libre = e == null,
                estiba = e != null ? e.Codigo : "", sku = e != null ? e.Sku : "", producto = e != null ? e.Producto : "",
                lote = e != null ? e.Lote : "", cantidad = e != null ? e.Cantidad : 0, estado = e != null ? e.EstadoLote : "",
                vence = e != null ? e.Vence : "", dias = e != null ? e.Dias : 0, zona = u != null ? u.Zona : (e != null ? e.Zona : ""),
                peso = e != null ? e.PesoKg : 0f,
                texto = "",
            });
        }

        public void Configurar(string json)
        {
            var c = new ConfigWeb();
            try { JsonUtility.FromJsonOverwrite(json, c); } catch { return; }
            if (c.velocidad > 0f) Time.timeScale = Mathf.Clamp(c.velocidad, 0.25f, 8f);
            if (c.hud >= 0 && hud != null) hud.Visible = c.hud == 1;
            if (!string.IsNullOrEmpty(c.color))
            {
                bool porVencimiento = c.color.Trim().ToLowerInvariant().StartsWith("venc");
                if (porVencimiento != Estiba.ColorPorVencimiento)
                {
                    Estiba.ColorPorVencimiento = porVencimiento;
                    Estiba.RepintarTodas();
                }
            }
            if (c.libres >= 0) MarcaPosicion.Visibles = c.libres == 1;
            if (c.animar >= 0) AnimarCambios = c.animar == 1;
            if (c.etiquetas >= 0)
            {
                Estiba.EtiquetasVisibles = c.etiquetas == 1;
                foreach (var e in Estiba.Todas) if (e != null) e.MostrarEtiqueta(Estiba.EtiquetasVisibles);
            }
        }

        /// <summary>Orden de prueba sin datos reales: NUEVA, ORGANIZAR, TRASLADO o DESPACHAR.</summary>
        public void Prueba(string tipo)
        {
            string t = (tipo ?? "").Trim().ToUpperInvariant();
            if (t == "CAMION")
            {
                string e = GestorRecepcion.Instancia != null ? GestorRecepcion.Instancia.Prueba() : "Sin recepción";
                if (e != null) RechazarCamion(null, e);
                return;
            }
            string error = gestor.Prueba(t);
            if (error != null) Rechazar(null, error);
        }

        public void Camara(string vista)
        {
            if (camara != null) camara.IrAVista(vista);
        }

        public void Reiniciar()
        {
            if (GestorRecepcion.Instancia != null) GestorRecepcion.Instancia.Reiniciar();
            gestor.Reiniciar();
            sincronizada = false;
            Emitir(new EventoWeb { tipo = "REINICIADA", texto = "Simulación reiniciada" });
        }

        // ------------------------ Hacia la página -------------------------
        void Rechazar(OrdenWeb d, string motivo)
        {
            Emitir(new EventoWeb
            {
                tipo = "ORDEN_RECHAZADA", id = d?.id ?? "", tipoOrden = d?.tipo ?? "", texto = motivo,
                estiba = d?.estiba ?? "", origen = d?.origen ?? "", destino = d?.destino ?? "",
            });
        }

        void EmitirRobots()
        {
            var lista = new RobotWeb[Robot.Todos.Count];
            for (int i = 0; i < lista.Length; i++) lista[i] = Robot.Todos[i].Resumen();
            Emitir(new EventoWeb { tipo = "ROBOTS", robots = lista });
        }

        public void Emitir(EventoWeb e)
        {
            if (e.tipo != "ROBOTS" && !string.IsNullOrEmpty(e.texto))
            {
                Bitacora.Insert(0, $"{DateTime.Now:HH:mm:ss}  {e.texto}");
                if (Bitacora.Count > 12) Bitacora.RemoveAt(Bitacora.Count - 1);
            }
            string json = JsonUtility.ToJson(e);
#if UNITY_WEBGL && !UNITY_EDITOR
            SimEnviarEvento(json);
#else
            if (e.tipo != "ROBOTS") Debug.Log("[Simulación] " + json);
#endif
        }
    }
}
