using UnityEngine;

namespace SimulacionBodega
{
    /// <summary>Mantiene un texto de pie siempre de frente a la cámara (solo gira en Y).</summary>
    public class MirarCamara : MonoBehaviour
    {
        void LateUpdate()
        {
            var cam = Camera.main;
            if (cam == null) return;
            Vector3 d = transform.position - cam.transform.position;
            d.y = 0;
            if (d.sqrMagnitude > 0.001f) transform.rotation = Quaternion.LookRotation(d);
        }
    }
}
