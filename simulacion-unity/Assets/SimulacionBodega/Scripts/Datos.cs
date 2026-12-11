using System;

namespace SimulacionBodega
{
    // Mensajes que viajan entre la página (Centro de Control) y Unity, en JSON.
    // JsonUtility solo lee y escribe campos públicos de clases [Serializable].

    /// <summary>Orden enviada por la página: ORGANIZAR (recepción → rack) o DESPACHAR (rack → muelle).</summary>
    [Serializable]
    public class OrdenWeb
    {
        public string id;
        public string tipo;      // "NUEVA" | "TRASLADO" | "ORGANIZAR" | "DESPACHAR"
        public string estiba;    // código de la estiba (SSCC o el que use la bodega)
        public string sku;
        public string lote;
        public int cantidad;
        public string origen;    // REC-B01, CG-R01-N2-P03…
        public string destino;   // CG-R01-N2-P03, DSP-M2… (vacío = lo elige la simulación)
        public string zona;      // CG | RF | SC (opcional)
        public bool demo;        // true = estiba de prueba creada por la simulación
        public bool externa;     // true = el movimiento ya está registrado en el Centro de Control (solo se anima)
        // Datos de la estiba nueva (NUEVA)
        public string producto;
        public string vence;
        public string estado;
        public float peso;       // kg de la carga
        public string recepcion; // id del camión cuando la orden guarda una estiba recibida (la página registra la ENTRADA)
    }

    /// <summary>Estiba existente en el inventario real, para dibujar la bodega como está.</summary>
    [Serializable]
    public class EstibaWeb
    {
        public string codigo;
        public string ubicacion;
        public string sku;
        public string lote;
        public int cantidad;
        public string estado;    // VIGENTE | FEFO | CADUCADO
        public string producto;
        public string vence;     // fecha de vencimiento (AAAA-MM-DD)
        public int dias;         // días para vencer (negativo = ya venció)
        public float peso;       // kg de la carga (sin la estiba)
    }

    /// <summary>Estiba que trae un camión (aviso de despacho del proveedor).</summary>
    [Serializable]
    public class EstibaCamionWeb
    {
        public string codigo;    // SSCC o código del proveedor; es el código con que queda en el inventario
        public string sku;
        public string producto;
        public string lote;
        public int cantidad;
        public string vence;
        public float peso;
        public string zona;      // CG | RF | SC (si viene vacía se deduce del SKU)
    }

    /// <summary>Camión que llega al muelle de recepción (M4) con su aviso de despacho.</summary>
    [Serializable]
    public class CamionWeb
    {
        public string id;          // CAM-0909-1
        public string placa;
        public string proveedor;
        public string hora;        // hora programada (texto)
        public EstibaCamionWeb[] estibas;
    }

    [Serializable]
    public class OcupacionWeb
    {
        public EstibaWeb[] estibas;
    }

    /// <summary>Ajustes de la simulación. -1 = no cambiar.</summary>
    [Serializable]
    public class ConfigWeb
    {
        public float velocidad = -1f;  // multiplicador de tiempo (0,25 a 8)
        public int hud = -1;           // 1 muestra el panel interno, 0 lo oculta
        public int etiquetas = -1;     // 1 muestra los códigos sobre las estibas
        public string color = "";      // "zona" o "vencimiento": color de las canastillas
        public int libres = -1;        // 1 marca en verde las posiciones libres
        public int animar = -1;        // 1 = los cambios del inventario se animan con los robots
    }

    [Serializable]
    public class RobotWeb
    {
        public string id;
        public string tipo;      // AMR | AGV | AGV-M (AGV de muelle)
        public string zona;
        public string estado;
        public string orden;
        public string carga;     // código de la estiba que lleva
        public float bateria;
        public float x;
        public float z;
    }

    /// <summary>Evento que Unity envía a la página.</summary>
    [Serializable]
    public class EventoWeb
    {
        public string tipo;      // LISTO, CAMION, LECTURA, SELECCION, INTERFERENCIA, ORDEN_ACEPTADA, ORDEN_RECHAZADA, ETAPA, ORDEN_COMPLETADA, OCUPACION, ROBOTS, REINICIADA
        public string id;
        public string tipoOrden;
        public string texto;
        public string robot;
        public string estiba;
        public string sku;
        public string lote;
        public int cantidad;
        public string origen;
        public string destino;
        public string zona;
        public int colocadas;
        public int ignoradas;
        public string version;
        public string ubicacion;     // SELECCION: posición elegida con clic
        public string producto;
        public string estado;
        public string vence;
        public int dias;
        public bool libre;
        public bool externa;
        public float peso;
        public string recepcion;     // id del camión (órdenes que guardan estibas recibidas)
        // Recepción de camiones (CAMION y LECTURA)
        public string camion;
        public string fase;          // LLEGANDO, ATRACADO, DESCARGANDO, DESCARGADO, LIBERADO, COMPLETO
        public int total;
        public int descargadas;
        public int leidas;
        public int guardadas;
        public float temperatura;
        public RobotWeb[] robots;
    }
}
