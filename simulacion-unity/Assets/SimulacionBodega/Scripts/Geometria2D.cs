using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>Rectángulo orientado en el plano del piso (X, Z) y pruebas de choque (ejes separadores).</summary>
    public struct Rect2D
    {
        public Vector2 Centro;
        public Vector2 EjeU;      // unitario: dirección "adelante"
        public Vector2 EjeV;      // unitario: dirección "lateral"
        public float MedioU, MedioV;

        public static Rect2D Desde(Vector3 centro, Vector3 adelante, float medioLargo, float medioAncho)
        {
            var u = new Vector2(adelante.x, adelante.z);
            if (u.sqrMagnitude < 1e-6f) u = Vector2.up;
            u.Normalize();
            return new Rect2D { Centro = new Vector2(centro.x, centro.z), EjeU = u, EjeV = new Vector2(-u.y, u.x), MedioU = medioLargo, MedioV = medioAncho };
        }

        float Proyeccion(Vector2 eje) => MedioU * Mathf.Abs(Vector2.Dot(EjeU, eje)) + MedioV * Mathf.Abs(Vector2.Dot(EjeV, eje));

        public bool Choca(Rect2D o)
        {
            Vector2 d = o.Centro - Centro;
            foreach (var eje in new[] { EjeU, EjeV, o.EjeU, o.EjeV })
                if (Mathf.Abs(Vector2.Dot(d, eje)) > Proyeccion(eje) + o.Proyeccion(eje)) return false;
            return true;
        }

        public bool ChocaCirculo(Vector2 c, float r)
        {
            Vector2 d = c - Centro;
            float u = Mathf.Clamp(Vector2.Dot(d, EjeU), -MedioU, MedioU);
            float v = Mathf.Clamp(Vector2.Dot(d, EjeV), -MedioV, MedioV);
            Vector2 cercano = Centro + EjeU * u + EjeV * v;
            return (cercano - c).sqrMagnitude < r * r;
        }
    }
}
