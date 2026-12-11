using System.Collections.Generic;
using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Red de caminos de la bodega. Los carriles del pasillo principal son de un solo
    /// sentido (aristas dirigidas) para que dos AMR nunca se encuentren de frente.
    /// </summary>
    public class Grafo
    {
        public class Nodo
        {
            public string Id;
            public Vector3 Pos;
            public readonly List<string> Salidas = new List<string>();
        }

        readonly Dictionary<string, Nodo> nodos = new Dictionary<string, Nodo>();

        public IEnumerable<Nodo> Todos => nodos.Values;
        public bool Existe(string id) => id != null && nodos.ContainsKey(id);
        public Nodo this[string id] => nodos[id];
        public Vector3 Pos(string id) => nodos[id].Pos;

        public Nodo Agregar(string id, Vector3 pos)
        {
            if (!nodos.TryGetValue(id, out var n))
            {
                n = new Nodo { Id = id, Pos = pos };
                nodos[id] = n;
            }
            return n;
        }

        /// <summary>Une a → b. Con doble = true también b → a.</summary>
        public void Unir(string a, string b, bool doble = true)
        {
            if (!nodos[a].Salidas.Contains(b)) nodos[a].Salidas.Add(b);
            if (doble && !nodos[b].Salidas.Contains(a)) nodos[b].Salidas.Add(a);
        }

        /// <summary>Ruta más corta (A*). Incluye origen y destino; null si no hay camino.</summary>
        public List<string> Ruta(string desde, string hasta)
        {
            if (!Existe(desde) || !Existe(hasta)) return null;
            if (desde == hasta) return new List<string> { desde };

            var abiertos = new List<string> { desde };
            var vino = new Dictionary<string, string>();
            var g = new Dictionary<string, float> { [desde] = 0f };
            var f = new Dictionary<string, float> { [desde] = Vector3.Distance(Pos(desde), Pos(hasta)) };
            var cerrados = new HashSet<string>();

            while (abiertos.Count > 0)
            {
                int mejor = 0;
                for (int i = 1; i < abiertos.Count; i++)
                    if (f[abiertos[i]] < f[abiertos[mejor]]) mejor = i;
                string actual = abiertos[mejor];
                if (actual == hasta)
                {
                    var ruta = new List<string> { actual };
                    while (vino.TryGetValue(actual, out var previo))
                    {
                        actual = previo;
                        ruta.Insert(0, actual);
                    }
                    return ruta;
                }
                abiertos.RemoveAt(mejor);
                cerrados.Add(actual);

                foreach (var vecino in nodos[actual].Salidas)
                {
                    if (cerrados.Contains(vecino)) continue;
                    float tentativo = g[actual] + Vector3.Distance(Pos(actual), Pos(vecino));
                    if (g.TryGetValue(vecino, out var previoG) && tentativo >= previoG) continue;
                    vino[vecino] = actual;
                    g[vecino] = tentativo;
                    f[vecino] = tentativo + Vector3.Distance(Pos(vecino), Pos(hasta));
                    if (!abiertos.Contains(vecino)) abiertos.Add(vecino);
                }
            }
            return null;
        }
    }
}
