using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Marca de una posición de rack: verde translúcida si está libre, azul si una orden la
    /// apartó, oculta si hay una estiba. Tiene collider para hacer clic y ver el código.
    /// </summary>
    public class MarcaPosicion : MonoBehaviour
    {
        public Ubicacion Ubicacion;
        Renderer render;
        Collider col;
        int estado = -1;
        public static bool Visibles = true;

        static readonly Color Libre = Paleta.Hex("#22C55E");
        static readonly Color Apartada = Paleta.Hex("#2E75B6");

        public static MarcaPosicion Crear(Transform padre, Ubicacion u)
        {
            var g = Paleta.Bloque("Libre " + u.Codigo, padre, u.Centro + new Vector3(0, 0.02f, 0), new Vector3(0.62f, 0.03f, 1.0f), Libre);
            var m = g.AddComponent<MarcaPosicion>();
            m.Ubicacion = u;
            m.render = g.GetComponent<Renderer>();
            m.render.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            m.col = g.AddComponent<BoxCollider>();
            m.Actualizar();
            return m;
        }

        public void Actualizar()
        {
            int nuevo = Ubicacion.Ocupante != null ? 0 : !string.IsNullOrEmpty(Ubicacion.Reserva) ? 2 : 1;
            if (!Visibles) nuevo = 0;
            if (nuevo == estado) return;
            estado = nuevo;
            render.enabled = nuevo != 0;
            col.enabled = nuevo != 0;
            if (nuevo == 1) render.sharedMaterial = Paleta.MatTransparente(Libre, 0.45f);
            else if (nuevo == 2) render.sharedMaterial = Paleta.MatTransparente(Apartada, 0.6f);
        }

    }
}
