using UnityEngine;
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
using UnityEngine.InputSystem;
#endif

namespace SimulacionBodega
{
    /// <summary>
    /// Ratón y teclado con el sistema de entrada que tenga el proyecto
    /// (Input Manager clásico o el paquete Input System de Unity 6).
    /// </summary>
    public static class Entrada
    {
#if ENABLE_INPUT_SYSTEM && !ENABLE_LEGACY_INPUT_MANAGER
        public static Vector2 PosicionRaton => Mouse.current != null ? Mouse.current.position.ReadValue() : Vector2.zero;

        public static bool Boton(int b)
        {
            var m = Mouse.current;
            if (m == null) return false;
            return b == 0 ? m.leftButton.isPressed : b == 1 ? m.rightButton.isPressed : m.middleButton.isPressed;
        }

        public static float Rueda => Mouse.current != null ? Mathf.Clamp(Mouse.current.scroll.ReadValue().y / 120f, -3f, 3f) : 0f;

        public static bool Mayus => Keyboard.current != null && Keyboard.current.shiftKey.isPressed;

        public static bool Tecla(string nombre)
        {
            var k = Keyboard.current;
            if (k == null) return false;
            switch (nombre)
            {
                case "1": return k.digit1Key.wasPressedThisFrame;
                case "2": return k.digit2Key.wasPressedThisFrame;
                case "3": return k.digit3Key.wasPressedThisFrame;
                case "4": return k.digit4Key.wasPressedThisFrame;
                case "5": return k.digit5Key.wasPressedThisFrame;
                case "6": return k.digit6Key.wasPressedThisFrame;
                case "F": return k.fKey.wasPressedThisFrame;
                case "H": return k.hKey.wasPressedThisFrame;
                case "O": return k.oKey.wasPressedThisFrame;
                case "D": return k.dKey.wasPressedThisFrame;
                case "ESC": return k.escapeKey.wasPressedThisFrame;
                default: return false;
            }
        }
#else
        public static Vector2 PosicionRaton => Input.mousePosition;
        public static bool Boton(int b) => Input.GetMouseButton(b);
        public static float Rueda => Mathf.Clamp(Input.mouseScrollDelta.y, -3f, 3f);
        public static bool Mayus => Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);

        public static bool Tecla(string nombre)
        {
            switch (nombre)
            {
                case "1": return Input.GetKeyDown(KeyCode.Alpha1);
                case "2": return Input.GetKeyDown(KeyCode.Alpha2);
                case "3": return Input.GetKeyDown(KeyCode.Alpha3);
                case "4": return Input.GetKeyDown(KeyCode.Alpha4);
                case "5": return Input.GetKeyDown(KeyCode.Alpha5);
                case "6": return Input.GetKeyDown(KeyCode.Alpha6);
                case "F": return Input.GetKeyDown(KeyCode.F);
                case "H": return Input.GetKeyDown(KeyCode.H);
                case "O": return Input.GetKeyDown(KeyCode.O);
                case "D": return Input.GetKeyDown(KeyCode.D);
                case "ESC": return Input.GetKeyDown(KeyCode.Escape);
                default: return false;
            }
        }
#endif
    }
}
