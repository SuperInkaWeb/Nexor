using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Networking;

namespace SimulacionBodega
{
    /// <summary>
    /// Conexión directa con el Centro de Control (Vercel) cuando la simulación corre en el
    /// Editor o en escritorio. Lee GET /api/v1/existencias con la API key de un equipo
    /// (Robots y claves) cada pocos segundos y dibuja la ocupación real.
    /// En WebGL no hace falta: la página /simulacion envía los datos.
    /// </summary>
    public class ClienteCentroControl : MonoBehaviour
    {
        const string ClaveUrl = "SimBodega.url", ClaveApi = "SimBodega.clave", ClaveActivo = "SimBodega.activo";
        public const string UrlPorDefecto = "https://centro-control-bodega.vercel.app";

        public string Url = UrlPorDefecto;
        public string ApiKey = "";
        public float Intervalo = 10f;
        public bool Activo { get; private set; }
        public string EstadoTexto { get; private set; } = "Sin conectar";
        public DateTime UltimaLectura { get; private set; }

        PuenteWeb puente;
        string ultimaFirma = "";
        Coroutine ciclo;

        [Serializable] class ExistenciaApi
        {
            public string sku, producto, lote, fecha_vencimiento, estado_lote, ubicacion, zona_codigo, estiba_codigo;
            public int dias_para_vencer;
            public float cantidad;
            public float peso_kg;
        }
        [Serializable] class RespuestaExistencias { public ExistenciaApi[] data; }
        [Serializable] class RespuestaError { public ErrorApi error; }
        [Serializable] class ErrorApi { public string codigo, mensaje; }

        public void Iniciar(PuenteWeb p)
        {
            puente = p;
            Url = PlayerPrefs.GetString(ClaveUrl, UrlPorDefecto);
            ApiKey = PlayerPrefs.GetString(ClaveApi, "");
            if (PlayerPrefs.GetInt(ClaveActivo, 0) == 1 && !string.IsNullOrEmpty(ApiKey)) Conectar();
        }

        public void Conectar()
        {
            Url = (Url ?? "").Trim().TrimEnd('/');
            ApiKey = (ApiKey ?? "").Trim();
            if (string.IsNullOrEmpty(Url) || string.IsNullOrEmpty(ApiKey)) { EstadoTexto = "Falta la URL o la API key"; return; }
            PlayerPrefs.SetString(ClaveUrl, Url);
            PlayerPrefs.SetString(ClaveApi, ApiKey);
            PlayerPrefs.SetInt(ClaveActivo, 1);
            PlayerPrefs.Save();
            Activo = true;
            ultimaFirma = "";
            if (ciclo != null) StopCoroutine(ciclo);
            ciclo = StartCoroutine(Ciclo());
        }

        public void Desconectar()
        {
            Activo = false;
            PlayerPrefs.SetInt(ClaveActivo, 0);
            if (ciclo != null) StopCoroutine(ciclo);
            ciclo = null;
            EstadoTexto = "Desconectado";
        }

        /// <summary>Lee de inmediato, aunque nada haya cambiado.</summary>
        public void LeerAhora()
        {
            ultimaFirma = "";
            if (Activo) { if (ciclo != null) StopCoroutine(ciclo); ciclo = StartCoroutine(Ciclo()); }
        }

        IEnumerator Ciclo()
        {
            while (Activo)
            {
                yield return Leer();
                yield return new WaitForSecondsRealtime(Intervalo);
            }
        }

        IEnumerator Leer()
        {
            EstadoTexto = "Leyendo inventario…";
            using (var req = UnityWebRequest.Get(Url + "/api/v1/existencias"))
            {
                req.SetRequestHeader("Authorization", "Bearer " + ApiKey);
                req.timeout = 20;
                yield return req.SendWebRequest();

                if (req.result != UnityWebRequest.Result.Success)
                {
                    string detalle = req.error;
                    try
                    {
                        var err = JsonUtility.FromJson<RespuestaError>(req.downloadHandler.text);
                        if (err != null && err.error != null && !string.IsNullOrEmpty(err.error.mensaje)) detalle = err.error.mensaje;
                    }
                    catch { /* respuesta sin JSON */ }
                    EstadoTexto = req.responseCode == 401 || req.responseCode == 403
                        ? "La API key no es válida o no tiene permiso de inventario"
                        : $"Error {req.responseCode}: {detalle}";
                    yield break;
                }

                string texto = req.downloadHandler.text;
                UltimaLectura = DateTime.Now;
                if (texto == ultimaFirma) { EstadoTexto = $"Conectado · sin cambios ({UltimaLectura:HH:mm:ss})"; yield break; }
                ultimaFirma = texto;

                RespuestaExistencias r;
                try { r = JsonUtility.FromJson<RespuestaExistencias>(texto); }
                catch (Exception ex) { EstadoTexto = "Respuesta no válida: " + ex.Message; yield break; }
                var ocupacion = Agrupar(r != null ? r.data : null);
                puente.AplicarOcupacion(ocupacion, "Centro de Control");
                EstadoTexto = $"Conectado · {ocupacion.estibas.Length} estibas ({UltimaLectura:HH:mm:ss})";
            }
        }

        /// <summary>Une las filas por ubicación y estiba (una estiba puede tener varios lotes).</summary>
        static OcupacionWeb Agrupar(ExistenciaApi[] filas)
        {
            var mapa = new Dictionary<string, EstibaWeb>();
            var orden = new List<string>();
            if (filas != null)
                foreach (var f in filas)
                {
                    if (f == null || string.IsNullOrEmpty(f.ubicacion)) continue;
                    string clave = f.ubicacion + "|" + (f.estiba_codigo ?? "");
                    if (!mapa.TryGetValue(clave, out var e))
                    {
                        e = new EstibaWeb
                        {
                            codigo = string.IsNullOrEmpty(f.estiba_codigo) ? "SIN-" + f.ubicacion : f.estiba_codigo,
                            ubicacion = f.ubicacion, sku = f.sku, producto = f.producto, lote = f.lote,
                            estado = f.estado_lote, vence = f.fecha_vencimiento, dias = f.dias_para_vencer,
                        };
                        mapa[clave] = e;
                        orden.Add(clave);
                    }
                    e.cantidad += Mathf.RoundToInt(f.cantidad);
                    e.peso += f.peso_kg;
                    if (f.estado_lote == "CADUCADO" || (f.estado_lote == "FEFO" && e.estado != "CADUCADO")) e.estado = f.estado_lote;
                    // La fecha que se muestra es la del lote que vence primero
                    if (f.dias_para_vencer < e.dias) { e.dias = f.dias_para_vencer; e.vence = f.fecha_vencimiento; e.lote = f.lote; }
                    if (e.sku != f.sku && !e.sku.EndsWith("+")) e.sku += "+";
                }
            var lista = new EstibaWeb[orden.Count];
            for (int i = 0; i < orden.Count; i++) lista[i] = mapa[orden[i]];
            return new OcupacionWeb { estibas = lista };
        }
    }
}
