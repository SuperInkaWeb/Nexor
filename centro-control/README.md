# Centro de Control · Bodegas de cadena de frío

Plataforma web para operar bodegas de cadena de frío. Cada **bodega** se registra sola y es un espacio cerrado: sus **clientes** (las empresas dueñas de la mercancía), su inventario por lote y ubicación, sus vencimientos, su equipo de personas y sus robots (**AMR** de procesos, **AGV** de almacenamiento, **brazo clasificador** y **estación de inventario**). Ninguna bodega ve los datos de otra.

**Producción:** https://centro-control-bodega.vercel.app · estado: [`/api/v1/salud`](https://centro-control-bodega.vercel.app/api/v1/salud)

## Qué hace

| Área | Funciones |
|---|---|
| Bodegas y clientes | Registro propio de cada bodega, clientes dueños de la mercancía, cada producto con su cliente |
| Inventario | Stock por producto, cliente, lote, ubicación y estiba; mapa de racks; orden de despacho FEFO/FIFO |
| Movimientos | Entradas, salidas, traslados y ajustes con historial inmutable (personas y robots) |
| Vencimientos | Aviso, FEFO y caducado por bodega o por producto; puesto de caducados |
| Alertas | Stock bajo o agotado, sobrestock, vencimientos y zona incompatible, calculadas en vivo |
| Asistente con IA | Chat flotante que responde con los datos reales de la bodega |
| Simulación 3D | Gemelo digital en Unity con órdenes a los robots y recepción de camiones |
| Equipo y robots | Invitaciones por correo, roles, claves de API para cada equipo |

## Tecnología

| Capa | Tecnología | Dónde corre |
|---|---|---|
| Páginas y API REST | Next.js 16 (App Router, TypeScript) | Vercel |
| Base de datos | PostgreSQL 17 | Neon |
| Ingreso de personas | Auth0 (`@auth0/nextjs-auth0` v4) con API propia | Auth0 |
| Ingreso de equipos | Claves `ccb_…` por bodega (hash SHA-256) | Esta app |
| Asistente | AI SDK 7 + IA propia Qwen3 (vLLM/Ollama en la nube), con respaldo por reglas | Modal u Oracle Cloud |
| Correo | Gmail SMTP (invitaciones) | Google |

## Documentación

| Documento | Para quién |
|---|---|
| [Funcionamiento](docs/funcionamiento.md) | Quien usa o vende la plataforma: bodegas, clientes, roles, vencimientos, asistente, simulación |
| [Arquitectura](docs/arquitectura.md) | Quien programa: carpetas, modelo de datos, seguridad y decisiones |
| [Operación](docs/operacion.md) | Quien instala y mantiene: entornos, variables, migraciones, pruebas y despliegue |
| [API REST v1](docs/api.md) | Quien conecta robots u otras aplicaciones |
| [Historial de cambios](CHANGELOG.md) | Todos |

## Inicio rápido

```bash
cp .env.example .env.local      # completa las variables (ver docs/operacion.md)
npm install
npm run db:demo                 # migraciones + dos bodegas de demostración
npm run dev                     # http://localhost:3000
```

## Estructura

```
centro-control/
├── app/            Páginas (panel, ingreso, invitación), API REST v1 y estilos
├── components/     Interfaz por tema: ui, marco, inventario, catalogo, admin, asistente, registro, simulacion
├── lib/            Lógica: sesión y permisos, validación, repos SQL, asistente, correo
├── db/             Migraciones, datos de demostración y pruebas SQL
├── pruebas/api/    Pruebas de la API de punta a punta
├── docs/           Documentación
└── public/unity/   Build WebGL de la simulación 3D
```

El detalle de cada carpeta está en [Arquitectura](docs/arquitectura.md).
