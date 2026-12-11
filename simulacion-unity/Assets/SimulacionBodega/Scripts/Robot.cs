using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Robot de tracción diferencial: gira sobre su eje y avanza en línea recta, con
    /// arranques y frenados suaves (perfil trapezoidal). Base común del AMR y del AGV.
    /// </summary>
    public abstract class Robot : MonoBehaviour
    {
        public static readonly List<Robot> Todos = new List<Robot>();

        [Header("Identidad")]
        public string Id;
        public string Zona;
        public string NodoBase;
        public float RumboBase;

        [Header("Movimiento (requisitos del cliente)")]
        public float VelocidadVacio = 1.5f;     // m/s sin carga
        public float VelocidadCargado = 1.0f;   // m/s con carga
        public float Aceleracion = 0.5f;        // m/s²: arranques y frenados suaves
        public float VelocidadGiro = 70f;       // °/s
        public float VelocidadReversa = 0.5f;   // m/s al salir de un rack o soporte
        public float MargenSeguridad = 0.35f;   // m libres que se exigen delante de la huella (más la distancia de frenado)

        [Header("Estado")]
        public string Estado = "Disponible";
        public string OrdenId = "";
        public float Bateria = 100f;
        public Estiba Carga;
        public bool Asignado;
        public string NodoActual;
        public string NodoSiguiente;
        public bool EsperandoPaso { get; private set; }

        public abstract string Tipo { get; }

        // --- Huella en planta (m, respecto al centro de giro), con o sin carga ---
        public abstract float MedioAncho { get; }
        public abstract float Frente { get; }
        public abstract float Atras { get; }
        /// <summary>Radio que barre al girar sobre su eje.</summary>
        public float RadioGiro => Mathf.Sqrt(Mathf.Pow(Mathf.Max(Frente, Atras), 2) + MedioAncho * MedioAncho);

        /// <summary>Huella actual del robot (y su carga) en el piso.</summary>
        public Rect2D Huella()
        {
            Vector3 f = transform.forward;
            Vector3 centro = transform.position + f * ((Frente - Atras) / 2f);
            return Rect2D.Desde(centro, f, (Frente + Atras) / 2f, MedioAncho);
        }

        /// <summary>Volúmenes del robot para el detector de interferencias (locales: centro y medio tamaño).</summary>
        public abstract System.Collections.Generic.IEnumerable<(Transform marco, Vector3 centro, Vector3 medio, string parte)> Volumenes();

        protected Bodega bodega;
        protected Renderer luz;
        float velocidad;
        Coroutine regreso;

        float VelocidadMaxima => Carga != null ? VelocidadCargado : VelocidadVacio;
        /// <summary>% de batería por metro recorrido.</summary>
        protected virtual float ConsumoPorMetro => Carga != null ? 0.03f : 0.02f;

        public virtual void Iniciar(Bodega b, string id, string zona, string nodoBase, float rumbo)
        {
            bodega = b;
            Id = id;
            Zona = zona;
            NodoBase = nodoBase;
            RumboBase = rumbo;
            NodoActual = nodoBase;
            transform.position = b.Grafo.Pos(nodoBase);
            transform.rotation = Quaternion.Euler(0, rumbo, 0);
            Armar();
            Todos.Add(this);
        }

        protected abstract void Armar();

        protected virtual void OnDestroy() => Todos.Remove(this);

        protected virtual void Update()
        {
            if (!Asignado && regreso == null && NodoActual == NodoBase && Bateria < 100f)
                Bateria = Mathf.Min(100f, Bateria + 0.4f * Time.deltaTime);

            if (luz != null)
            {
                Color c = !Asignado && regreso == null ? Paleta.Hex("#1E9E5A")       // disponible
                        : EsperandoPaso ? Paleta.Hex("#D97F06")                     // esperando paso
                        : Carga != null ? Paleta.Hex("#8A5CD6")                     // con carga
                        : Paleta.Hex("#22B8D6");                                    // en movimiento
                luz.sharedMaterial = Paleta.Mat(c);
            }
        }

        // -------------------------- Asignación ----------------------------
        public bool Disponible => !Asignado;

        public void Asignar(string orden)
        {
            if (regreso != null) { StopCoroutine(regreso); regreso = null; }
            Asignado = true;
            OrdenId = orden;
            velocidad = 0f;
            EsperandoPaso = false;
        }

        /// <summary>Termina la tarea y vuelve a su base; puede recibir otra orden en el camino.</summary>
        public void Liberar()
        {
            Asignado = false;
            OrdenId = "";
            Estado = "Regresando a base";
            regreso = StartCoroutine(Regresar());
        }

        IEnumerator Regresar()
        {
            yield return IrANodo(NodoBase);
            yield return Girar(RumboBase);
            Estado = "Disponible";
            regreso = null;
        }

        /// <summary>Va a su base y se orienta, sin soltar la asignación (relevo por batería).</summary>
        public IEnumerator Estacionar()
        {
            Estado = "Va a cargar batería";
            yield return IrANodo(NodoBase);
            yield return Girar(RumboBase);
            Estado = "Cargando batería";
        }

        /// <summary>Vuelve al estado inicial de inmediato (botón reiniciar).</summary>
        public void Reiniciar()
        {
            StopAllCoroutines();
            regreso = null;
            Asignado = false;
            OrdenId = "";
            Estado = "Disponible";
            EsperandoPaso = false;
            velocidad = 0f;
            Bateria = 100f;
            if (Carga != null) { Destroy(Carga.gameObject); Carga = null; }
            NodoActual = NodoBase;
            NodoSiguiente = null;
            transform.position = bodega.Grafo.Pos(NodoBase);
            transform.rotation = Quaternion.Euler(0, RumboBase, 0);
            ReiniciarMecanismo();
        }

        protected abstract void ReiniciarMecanismo();

        // ------------------------ Tareas completas ------------------------
        /// <summary>Va a la ubicación, toma la estiba y sale en reversa hasta su nodo.</summary>
        public IEnumerator Recoger(Ubicacion u)
        {
            var acceso = AccesoA(u);
            Estado = $"Va a {u.Codigo}";
            yield return IrANodo(acceso.Nodo);
            Estado = $"Recogiendo en {u.Codigo}";
            yield return Girar(acceso.Rumbo);
            yield return PrepararRecogida(u.Base);
            yield return Avanzar(acceso.Distancia);
            var e = u.Ocupante;
            u.Ocupante = null;
            if (e != null)
            {
                e.Ubicacion = null;
                Carga = e;
                yield return Levantar(e, u.Base);
            }
            Estado = e != null ? $"Lleva {e.Codigo}" : "Sin estiba";
            yield return Avanzar(-acceso.Distancia);
            yield return TrasRecogida();
        }

        /// <summary>Lleva la carga a la ubicación, la deja y sale en reversa.</summary>
        public IEnumerator Entregar(Ubicacion u)
        {
            var acceso = AccesoA(u);
            Estado = Carga != null ? $"Lleva {Carga.Codigo} a {u.Codigo}" : $"Va a {u.Codigo}";
            yield return IrANodo(acceso.Nodo);
            Estado = $"Dejando en {u.Codigo}";
            yield return Girar(acceso.Rumbo);
            yield return PrepararEntrega(u.Base);
            yield return Avanzar(acceso.Distancia);
            var e = Carga;
            if (e != null)
            {
                yield return Depositar(u.Base);
                Carga = null;
                bodega.Apoyar(e, u, e.transform.eulerAngles.y);
            }
            Estado = "Saliendo";
            yield return Avanzar(-acceso.Distancia);
            yield return TrasEntrega();
        }

        protected abstract Acceso AccesoA(Ubicacion u);
        protected abstract IEnumerator PrepararRecogida(float baseEstiba);
        protected abstract IEnumerator Levantar(Estiba e, float baseEstiba);
        protected abstract IEnumerator TrasRecogida();
        protected abstract IEnumerator PrepararEntrega(float baseEstiba);
        protected abstract IEnumerator Depositar(float baseEstiba);
        protected abstract IEnumerator TrasEntrega();

        // ------------------------- Desplazamiento -------------------------
        /// <summary>Sigue la ruta más corta de la red hasta el nodo pedido.</summary>
        public IEnumerator IrANodo(string destino)
        {
            // Si una tarea anterior quedó a mitad de un tramo, primero termina ese tramo
            if (!string.IsNullOrEmpty(NodoSiguiente))
            {
                var p = bodega.Grafo.Pos(NodoSiguiente);
                yield return GirarHacia(p);
                yield return MoverRecto(p, null);
                NodoActual = NodoSiguiente;
                NodoSiguiente = null;
            }

            var ruta = bodega.Grafo.Ruta(NodoActual, destino);
            if (ruta == null)
            {
                Debug.LogWarning($"[{Id}] No hay ruta de {NodoActual} a {destino}");
                yield break;
            }

            int i = 1;
            while (i < ruta.Count)
            {
                // Une los nodos alineados en un solo tramo para no frenar en cada uno
                Vector3 a = bodega.Grafo.Pos(ruta[i - 1]);
                Vector3 dir = (bodega.Grafo.Pos(ruta[i]) - a).normalized;
                int j = i;
                while (j + 1 < ruta.Count &&
                       Vector3.Dot((bodega.Grafo.Pos(ruta[j + 1]) - bodega.Grafo.Pos(ruta[j])).normalized, dir) > 0.999f)
                    j++;

                int k = i;
                NodoSiguiente = ruta[k];
                yield return GirarHacia(bodega.Grafo.Pos(ruta[j]));
                yield return MoverRecto(bodega.Grafo.Pos(ruta[j]), recorrido =>
                {
                    while (k < j && Vector3.Distance(bodega.Grafo.Pos(ruta[k]), a) <= recorrido + 0.01f)
                    {
                        NodoActual = ruta[k];
                        k++;
                        NodoSiguiente = ruta[k];
                    }
                });
                NodoActual = ruta[j];
                NodoSiguiente = null;
                i = j + 1;
            }
        }

        protected IEnumerator GirarHacia(Vector3 punto)
        {
            Vector3 d = punto - transform.position;
            d.y = 0;
            if (d.sqrMagnitude < 0.0004f) yield break;
            yield return Girar(Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg);
        }

        protected IEnumerator Girar(float rumbo)
        {
            // Antes de girar, espera a que nadie esté dentro del círculo que barre (máx. 8 s)
            if (Mathf.Abs(Mathf.DeltaAngle(transform.eulerAngles.y, rumbo)) > 3f)
            {
                float espera = 0f;
                while (HayRobotEnGiro() && espera < 8f)
                {
                    EsperandoPaso = true;
                    espera += Time.deltaTime;
                    yield return null;
                }
                EsperandoPaso = false;
            }
            while (true)
            {
                float actual = transform.eulerAngles.y;
                float delta = Mathf.DeltaAngle(actual, rumbo);
                if (Mathf.Abs(delta) < 0.3f) break;
                float w = VelocidadGiro * Mathf.Clamp(Mathf.Abs(delta) / 25f, 0.25f, 1f);
                transform.rotation = Quaternion.Euler(0, Mathf.MoveTowardsAngle(actual, rumbo, w * Time.deltaTime), 0);
                yield return null;
            }
            transform.rotation = Quaternion.Euler(0, rumbo, 0);
        }

        /// <summary>Avanza (o retrocede si d &lt; 0) en línea recta, fuera de la red.</summary>
        protected IEnumerator Avanzar(float d)
        {
            if (Mathf.Abs(d) < 0.001f) yield break;
            yield return MoverRecto(transform.position + transform.forward * d, null);
        }

        IEnumerator MoverRecto(Vector3 destino, System.Action<float> alAvanzar)
        {
            Vector3 inicio = transform.position;
            destino.y = inicio.y;
            float total = Vector3.Distance(inicio, destino);
            if (total < 0.001f) yield break;
            Vector3 dir = (destino - inicio) / total;
            bool reversa = Vector3.Dot(dir, transform.forward) < 0f;
            float recorrido = 0f, espera = 0f;

            while (recorrido < total - 0.0005f)
            {
                float dt = Time.deltaTime;
                float restante = total - recorrido;
                float tope = reversa ? Mathf.Min(VelocidadMaxima, VelocidadReversa) : VelocidadMaxima;

                bool obstaculo = HayObstaculo(dir);
                espera = obstaculo ? espera + dt : 0f;
                // Si el paso sigue cerrado más de 6 s se continúa despacio para evitar bloqueos
                EsperandoPaso = obstaculo && espera < 6f;
                if (obstaculo && !EsperandoPaso) tope = Mathf.Min(tope, 0.2f);

                float objetivo = EsperandoPaso ? 0f : Mathf.Min(tope, Mathf.Sqrt(2f * Aceleracion * restante) + 0.04f);
                float tasa = objetivo < velocidad ? 2f * Aceleracion : Aceleracion;
                velocidad = Mathf.MoveTowards(velocidad, objetivo, tasa * dt);

                float paso = Mathf.Min(velocidad * dt, restante);
                recorrido += paso;
                transform.position = inicio + dir * recorrido;
                Bateria = Mathf.Max(0f, Bateria - paso * ConsumoPorMetro);
                alAvanzar?.Invoke(recorrido);
                yield return null;
            }
            transform.position = destino;
            velocidad = 0f;
            EsperandoPaso = false;
        }

        /// <summary>
        /// ¿Hay otro robot (o su carga) en la franja que voy a recorrer? La franja va desde el borde de
        /// mi huella en el sentido de avance, con mi ancho más 5 cm por lado y un largo igual a la
        /// distancia de frenado más el margen de seguridad.
        /// </summary>
        bool HayObstaculo(Vector3 dir)
        {
            bool reversa = Vector3.Dot(dir, transform.forward) < 0f;
            float borde = reversa ? Atras : Frente;
            float frenado = velocidad * velocidad / (2f * 2f * Aceleracion);
            float largo = MargenSeguridad + frenado + 0.1f;
            Vector3 centro = transform.position + dir * (borde + largo / 2f);
            var franja = Rect2D.Desde(centro, dir, largo / 2f, MedioAncho + 0.05f);
            foreach (var r in Todos)
            {
                if (r == this || r == null) continue;
                if (franja.Choca(r.Huella())) return true;
            }
            return false;
        }

        bool HayRobotEnGiro()
        {
            var c = new Vector2(transform.position.x, transform.position.z);
            float radio = RadioGiro + 0.05f;
            foreach (var r in Todos)
            {
                if (r == this || r == null) continue;
                if (r.Huella().ChocaCirculo(c, radio)) return true;
            }
            return false;
        }

        /// <summary>Mueve un eje vertical (plataforma u horquillas) a la altura pedida.</summary>
        protected IEnumerator MoverEje(Transform eje, float altura, float rapidez)
        {
            while (Mathf.Abs(eje.localPosition.y - altura) > 0.0005f)
            {
                var p = eje.localPosition;
                p.y = Mathf.MoveTowards(p.y, altura, rapidez * Time.deltaTime);
                eje.localPosition = p;
                yield return null;
            }
            var f = eje.localPosition;
            f.y = altura;
            eje.localPosition = f;
        }

        public RobotWeb Resumen() => new RobotWeb
        {
            id = Id, tipo = Tipo, zona = Zona ?? "", estado = EsperandoPaso ? "Esperando paso" : Estado,
            orden = OrdenId ?? "", carga = Carga != null ? Carga.Codigo : "", bateria = Mathf.Round(Bateria * 10f) / 10f,
            x = Mathf.Round(transform.position.x * 100f) / 100f, z = Mathf.Round(transform.position.z * 100f) / 100f,
        };
    }
}
