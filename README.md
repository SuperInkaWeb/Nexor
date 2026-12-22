# Robot móvil AMR / AGV · Bodega de cadena de frío

Sistema de automatización para la bodega de producto terminado de una planta avícola (casos de referencia: San Fernando y Mac Pollo). Cubre el recorrido completo de la mercancía:

```
Empaque → banda → Brazo clasificador → AMR (estación de inventario) → Zona → AGV a rack
                                                                              ↓
                                        Muelle de despacho ← AMR ← punto de despacho
```

| Módulo | Qué hace | Estado |
|---|---|---|
| [**Centro de control**](centro-control/) | Bodegas que se registran solas, clientes, inventario por lote y ubicación, vencimientos, asistente con IA propia (Qwen3) y API para los robots | **En línea** · [centro-control-bodega.vercel.app](https://centro-control-bodega.vercel.app) |
| [**Simulación 3D (Unity)**](simulacion-unity/) | Gemelo digital de la bodega: los robots ejecutan las órdenes de la página y la escena muestra el inventario real | **v3** · página `/simulacion`, con recepción de camiones |
| Estación de monitoreo de inventarios | Lee y registra cada estiba al entrar (prioridad alta) | Pendiente |
| Brazo clasificador | 4 grados de libertad, pinzas para canastas y ventosas para cajas livianas | Pendiente |
| AMR de procesos | Plataforma baja que se mete bajo el carro, eleva la estiba y la lleva a su zona | Pendiente |
| AGV de almacenamiento | Uno por zona (congelados, refrigerados, secos); ubica estibas en racks de 3 niveles | Pendiente |

## Especificaciones base

- Carga útil: estibas de 1.000 a 1.200 kg.
- Velocidad: 1,5 m/s vacío y 1,0 m/s con carga, con arranques y frenados suaves.
- Chasis sellado para trabajar en frío.
- Racks de 220 cm de alto con 3 niveles.
- Orden de inventario: FIFO y luego FEFO.
- Bodega con 4 muelles de despacho.

## Estructura del repositorio

```
.
├── centro-control/      Aplicación web + API (Next.js, Neon, Auth0, Vercel)
├── simulacion-unity/    Proyecto Unity 6 (6000.0.38f1) de la simulación 3D; su build WebGL va a centro-control/public/unity
├── ia-servidor/         Servidor de la IA propia (Qwen3): Modal con GPU u Oracle Always Free
├── docs/                Índice de la documentación
└── .github/workflows/   Pruebas automáticas
```

Las carpetas de diseño 3D (FreeCAD y Blender), del firmware y de la navegación de los robots se agregarán a medida que avance cada módulo.

La documentación completa empieza en [docs/README.md](docs/README.md). PyxisBot es otra aplicación, en su propio repositorio.
