using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>
    /// Cámara orbital: arrastrar con clic derecho (o izquierdo) gira, clic central o
    /// Mayús + arrastrar desplaza, la rueda acerca. Teclas 1–6 = vistas; F = seguir robot.
    /// </summary>
    public class CamaraOrbital : MonoBehaviour
    {
        // Vista general isométrica, como la imagen del diseño (desde el suroeste)
        static readonly Vector3 CentroGeneral = new Vector3(9f, 0f, 8f);
        Vector3 objetivo = CentroGeneral;
        float yaw = 35f, pitch = 42f, distancia = 58f;
        Vector3 objetivoDeseado;
        float yawDeseado, pitchDeseado, distanciaDeseada;
        Vector2 ratonAnterior;
        bool arrastrando;
        Robot siguiendo;
        int indiceSeguir = -1;

        void Awake()
        {
            objetivoDeseado = objetivo;
            yawDeseado = yaw;
            pitchDeseado = pitch;
            distanciaDeseada = distancia;
        }

        public void IrAVista(string vista)
        {
            siguiendo = null;
            switch ((vista ?? "").Trim().ToUpperInvariant())
            {
                case "CG": Fijar(new Vector3(Bodega.XZona("CG") + 4.8f, 0, 14f), 0f, 55f, 19f); break;
                case "RF": Fijar(new Vector3(Bodega.XZona("RF") + 4.8f, 0, 14f), 0f, 55f, 19f); break;
                case "SC": Fijar(new Vector3(Bodega.XZona("SC") + 4.8f, 0, 14f), 0f, 55f, 19f); break;
                case "DESPACHO": Fijar(new Vector3(17f, 0, 1.5f), 10f, 35f, 26f); break;
                case "MUELLE4": case "CAMION": Fijar(new Vector3(29f, 0, -3f), 20f, 38f, 24f); break;
                case "RECEPCION": case "PROCESO": Fijar(new Vector3(-6f, 0, 9f), 25f, 40f, 17f); break;
                case "PLANTA": Fijar(new Vector3(9f, 0, 10f), 0f, 85f, 58f); break;
                default: Fijar(CentroGeneral, 35f, 42f, 58f); break;
            }
        }

        void Fijar(Vector3 o, float y, float p, float d)
        {
            objetivoDeseado = o;
            yawDeseado = y;
            pitchDeseado = p;
            distanciaDeseada = d;
        }

        public void SeguirSiguiente()
        {
            if (Robot.Todos.Count == 0) return;
            indiceSeguir = (indiceSeguir + 1) % Robot.Todos.Count;
            siguiendo = Robot.Todos[indiceSeguir];
            distanciaDeseada = 9f;
            pitchDeseado = 40f;
        }

        void LateUpdate()
        {
            float dt = Time.unscaledDeltaTime;
            Vector2 raton = Entrada.PosicionRaton;
            Vector2 delta = raton - ratonAnterior;
            ratonAnterior = raton;

            // No mover la cámara cuando el ratón está sobre el panel interno
            bool sobrePanel = HudSimulacion.Area.Contains(new Vector2(raton.x, Screen.height - raton.y)) && HudSimulacion.Mostrando;
            bool dentro = raton.x >= 0 && raton.y >= 0 && raton.x <= Screen.width && raton.y <= Screen.height;
            bool algunBoton = Entrada.Boton(0) || Entrada.Boton(1) || Entrada.Boton(2);
            if (!algunBoton) arrastrando = false;
            else if (!arrastrando && dentro && !sobrePanel) arrastrando = true;

            if (arrastrando)
            {
                if (Entrada.Boton(2) || (Entrada.Mayus && Entrada.Boton(0)))
                {
                    siguiendo = null;
                    var rot = Quaternion.Euler(0, yaw, 0);
                    float k = distancia * 0.0018f;
                    objetivoDeseado += rot * new Vector3(-delta.x * k, 0, -delta.y * k);
                }
                else
                {
                    yawDeseado += delta.x * 0.25f;
                    pitchDeseado = Mathf.Clamp(pitchDeseado - delta.y * 0.2f, 12f, 85f);
                }
            }

            if (dentro && !sobrePanel && Mathf.Abs(Entrada.Rueda) > 0.01f)
                distanciaDeseada = Mathf.Clamp(distanciaDeseada * (1f - Entrada.Rueda * 0.1f), 4f, 110f);

            if (!HudSimulacion.Escribiendo)
            {
                if (Entrada.Tecla("1")) IrAVista("general");
                if (Entrada.Tecla("2")) IrAVista("CG");
                if (Entrada.Tecla("3")) IrAVista("RF");
                if (Entrada.Tecla("4")) IrAVista("SC");
                if (Entrada.Tecla("5")) IrAVista("despacho");
                if (Entrada.Tecla("6")) IrAVista("recepcion");
                if (Entrada.Tecla("7")) IrAVista("muelle4");
                if (Entrada.Tecla("F")) SeguirSiguiente();
                if (Entrada.Tecla("ESC")) siguiendo = null;
            }

            if (siguiendo != null) objetivoDeseado = siguiendo.transform.position;

            float s = 1f - Mathf.Exp(-6f * dt);
            objetivo = Vector3.Lerp(objetivo, objetivoDeseado, s);
            yaw = Mathf.LerpAngle(yaw, yawDeseado, s);
            pitch = Mathf.Lerp(pitch, pitchDeseado, s);
            distancia = Mathf.Lerp(distancia, distanciaDeseada, s);

            var q = Quaternion.Euler(pitch, yaw, 0);
            transform.position = objetivo + q * new Vector3(0, 0, -distancia);
            transform.rotation = q;
        }

        public string Siguiendo => siguiendo != null ? siguiendo.Id : "";
    }
}
