# Arquitectura

Cómo está construido el Centro de Control y por qué.

## 1. Vista general

```
Navegador (personas)          Robots y equipos           Otras apps con Auth0
  sesión de Auth0               clave ccb_…               token de acceso (audience)
        │                           │                            │
        └───────────────┬───────────┴────────────────────────────┘
                        ▼
              Next.js 16 en Vercel
   proxy.ts → páginas (app/(panel)) y API REST (app/api/v1)
                        │
        lib/sesion.ts: quién es, qué bodega, qué rol
        lib/validacion.ts: qué datos son válidos
        lib/repos/*: consultas SQL (siempre filtradas por bodega)
                        │
                        ▼
          PostgreSQL en Neon: tablas, vistas y funciones
          (las reglas de inventario viven en la base)
```

Servicios externos: Auth0 (ingreso), Gmail SMTP (invitaciones), servidor de IA propio con Qwen3 (asistente; AI Gateway como alternativa).

## 2. Carpetas

```
centro-control/
├── proxy.ts                       Protege las páginas del panel y delega /auth a Auth0
├── app/
│   ├── layout.tsx                 Fuente, metadatos y carga de estilos (en orden)
│   ├── page.tsx                   Portada: ingresar o registrar una bodega
│   ├── invitacion/[token]/        Página pública de una invitación
│   ├── estilos/                   01-base · 02-marco · 03-componentes · 04-pantallas ·
│   │                              05-pantallas-pequenas · 06-productos · 07-asistente · 08-simulacion
│   ├── (panel)/                   Pantallas con sesión y bodega activa
│   │   ├── layout.tsx             Menú lateral, registro de bodega y asistente flotante
│   │   ├── tablero/ movimientos/ camiones/ inventario/ caducados/ alertas/
│   │   ├── ubicaciones/ simulacion/
│   │   ├── clientes/ productos/
│   │   └── admin/                 equipo · equipos (robots) · ajustes · bodegas (plataforma)
│   └── api/v1/                    Una carpeta por recurso; cada route.ts exporta GET/POST/PATCH/…
├── components/
│   ├── ui/                        Piezas base (Encabezado, Panel, Insignia, Nivel…) e Icono
│   ├── marco/                     Barra lateral con selector de bodega
│   ├── inventario/                Mapa de racks, formulario de movimientos, botón de caducados
│   ├── catalogo/                  Productos, clientes y utilidad de envío compartida
│   ├── admin/                     Equipo, robots, ajustes, bodegas, correo y piezas comunes
│   ├── asistente/                 Chat flotante
│   ├── recepcion/                 Programación de camiones con sus productos
│   ├── registro/                  Registro de la bodega propia
│   └── simulacion/                Simulador Unity, órdenes y recepción de camiones
├── lib/
│   ├── sesion.ts                  Sesión de Auth0, invitaciones, bodega activa, claves y tokens
│   ├── auth0.ts                   Cliente de Auth0 (prompt=login, audience, español)
│   ├── permisos.ts                Matriz rol → permisos
│   ├── validacion.ts              Esquemas Zod de cada entrada de la API
│   ├── api.ts · errores.ts        Formato de respuesta y traducción de errores SQL
│   ├── db.ts                      Conexión a Neon y armado de filtros
│   ├── repos/                     Consultas por tema: inventario, movimientos, catalogo, clientes,
│   │                              ubicaciones, alertas, usuarios, empresas (bodegas), auditoria
│   ├── asistente/                 ia.ts (IA con herramientas) · responder.ts (consultas) ·
│   │                              interpretar.ts (reglas) · tipos.ts
│   ├── correo.ts                  Invitaciones por Gmail
│   ├── simulacion.ts · recepcion.ts  Apoyo de la simulación 3D y la recepción de camiones
│   └── formato.ts · tipos.ts · cliente.ts · pagina.ts
├── db/
│   ├── migrations/                001 esquema · 002 zona de caducados · 003 multiempresa y vencimientos ·
│   │                              004 vencimiento por producto · 005 clientes de la bodega
│   │                              006 camiones de recepción programados
│   ├── seed/demo.sql              Dos bodegas de demostración con clientes
│   └── pruebas/reglas_negocio.sql Pruebas de las reglas en la base (no dejan cambios)
├── pruebas/api/                   Pruebas de la API con dobles de Neon, Auth0, IA, jose y correo
└── scripts/migrar.mjs             Aplica las migraciones pendientes
```

## 3. Modelo de datos

```
empresas (bodegas) ─┬─< membresias >── usuarios      rol de cada persona en cada bodega
                    ├─< invitaciones                  correo + rol + token, 14 días
                    ├─< clientes ─< productos          dueños de la mercancía
                    ├─< categorias ─< productos ─< lotes ─< existencias >── ubicaciones >── zonas
                    ├─< movimientos                    historial inmutable
                    ├─< api_keys                       una clave por robot o equipo
                    ├─< configuracion                  días de alerta, FEFO y caducado
                    └─< auditoria                      cambios administrativos
```

- **Aislamiento:** todas las tablas llevan `empresa_id`, y las llaves foráneas compuestas (por ejemplo `productos(empresa_id, cliente_id) → clientes(empresa_id, id)`) impiden mezclar datos de dos bodegas.
- **Una sola puerta para el stock:** `registrar_movimiento(...)` valida y actualiza `existencias` y el historial en una transacción.
- **Funciones:** `zona_compatible`, `parametro`, `umbral_producto`, `estado_lote_producto`, `trasladar_caducados`, `crear_bodega_estandar`.
- **Vistas:** `v_existencias` (estado del lote, orden de despacho, cliente), `v_stock_producto` (disponible, FEFO, caducado, cliente), `v_ocupacion_zona` y `v_alertas`.

## 4. Seguridad

| Quién llama | Cómo se identifica | Qué valida el backend |
|---|---|---|
| Persona en el navegador | Cookie de sesión de Auth0 | Usuario activo, membresía en la bodega, rol |
| Robot o equipo | `Authorization: Bearer ccb_…` | Hash de la clave, clave activa, bodega activa |
| Otra app con Auth0 | `Authorization: Bearer <token>` | Firma (JWKS), emisor `AUTH0_DOMAIN`, audiencia `AUTH0_AUDIENCE` |

- El tenant de Auth0 se comparte con PyxisBot: cada página tiene su **Application** y su **API**. Los tokens emitidos para la API de PyxisBot se rechazan, y el ingreso usa `prompt=login` para no reutilizar la sesión de la otra página.
- El rol de administrador de la plataforma solo se da a correos **verificados** que estén en `ADMIN_EMAILS`.
- Las claves de robots se guardan solo como hash y se muestran una vez.
- Las consultas usan parámetros, nunca texto del usuario pegado en el SQL.

## 5. Asistente con IA

- `lib/asistente/ia.ts` llama a `generateText` (AI SDK 7) con hasta 6 pasos. El modelo es **Qwen3 propio** en un servidor compatible con OpenAI (`IA_PROPIA_URL`, ver [ia-propia.md](ia-propia.md)); sin esa variable usa el AI Gateway (`ASISTENTE_MODELO`).
- El prompt maestro está en `lib/asistente/prompt/` por módulos (identidad, reglas, ejemplos, seguridad) con `VERSION_PROMPT`.
- La IA usa 14 herramientas de **solo lectura** que reutilizan las consultas de `responder.ts`, siempre con la bodega de la sesión, y `proponer_movimiento`, que valida y deja lista una orden de traslado o salida. La orden se registra solo cuando la persona toca **Confirmar** (`POST /api/v1/movimientos`). SKU, zonas y ubicaciones se validan contra el catálogo de la bodega.
- Banco de 100 preguntas en `lib/asistente/evaluacion/preguntas.json`; se evalúa con `npm run evaluar:ia`.
- La tabla y el enlace que ve la persona salen de la última consulta real.
- Si la IA falla o `ASISTENTE_IA=off`, responde `interpretar.ts` + `responder.ts` (reglas) y la respuesta lleva `modo: "reglas"`.

## 6. Decisiones

| Fecha | Decisión |
|---|---|
| 2026-11-27 | Reglas de inventario en la base de datos (funciones y vistas), no solo en la API |
| 2026-11-27 | Multiempresa con `empresa_id` en todas las tablas e invitaciones por correo verificado |
| 2026-11-30 | Días de vencimiento por producto, con los de la bodega como respaldo |
| 2026-12-01 | Asistente flotante en todas las pantallas |
| 2026-12-09 | Asistente con IA por AI Gateway, con herramientas de solo lectura y respaldo por reglas |
| 2026-12-10 | Cada bodega se registra sola; clientes dueños de la mercancía dentro de cada bodega |
| 2026-12-10 | API propia en Auth0 y `prompt=login` para separar el Centro de Control de PyxisBot |
| 2026-12-17 | IA propia con Qwen3 (Apache 2.0) en la nube, prompt engineering por módulos y órdenes con confirmación humana |
| 2026-12-10 | Componentes, estilos y documentación organizados por tema |
