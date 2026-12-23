# API REST v1 · Referencia

Base: `https://TU-APP.vercel.app/api/v1`

## Autenticación

| Quién | Cómo |
|---|---|
| Personas (navegador) | Cookie de sesión de Auth0 (ingresando por `/auth/login`) |
| Equipos (AMR, AGV, brazo, estación) | Cabecera `Authorization: Bearer ccb_…` |
| Otras aplicaciones con ingreso de Auth0 (app móvil, integraciones) | Cabecera `Authorization: Bearer <token de acceso de Auth0>` emitido para la API del Centro de Control (`AUTH0_AUDIENCE`). Opcional: `X-Empresa: <id o slug>` para elegir la bodega |

Si se envía la cabecera `Authorization`, la cookie se ignora. Un token de Auth0 solo se acepta si su emisor es el tenant configurado (`AUTH0_DOMAIN`) y su audiencia es la API del Centro de Control: un token emitido para otra API del mismo Auth0 (por ejemplo la de PyxisBot) responde `401`. La persona debe haber ingresado al menos una vez por la web.

**Bodega activa.** Todo dato pertenece a una bodega (en la API y la base de datos se llama `empresa`). Un equipo opera siempre en la bodega de su clave. Una persona opera en la bodega elegida con `POST /sesion/empresa` (se guarda en cookie); si no ha elegido, usa la última que usó o la primera a la que pertenece. Si la cuenta aún no pertenece a ninguna bodega, la API responde `403 SIN_EMPRESA`; puede registrar la suya con `POST /registro-bodega`.

## Formato de respuesta

```jsonc
// Éxito
{ "data": { … }, "meta": { "pagina": 1, "por_pagina": 50, "total": 120, "paginas": 3 } }

// Error
{ "error": { "codigo": "STOCK_INSUFICIENTE", "mensaje": "Hay 40 unidades del lote en la ubicación y se pidieron 999" } }
```

| HTTP | Códigos de error |
|---|---|
| 400 | `JSON_INVALIDO`, `ID_INVALIDO` |
| 401 | `NO_AUTENTICADO` |
| 403 | `SIN_PERMISO`, `SOLO_USUARIOS`, `SOLO_PLATAFORMA`, `SIN_EMPRESA`, `SIN_ACCESO_EMPRESA` |
| 404 | `NO_ENCONTRADO`, `LOTE_NO_EXISTE`, `UBICACION_NO_EXISTE` |
| 409 | `STOCK_INSUFICIENTE`, `UBICACION_LLENA`, `UBICACION_INACTIVA`, `LOTE_CADUCADO`, `CADUCADOS_LLENO`, `DUPLICADO`, `YA_ES_MIEMBRO`, `ULTIMO_ADMIN`, `AUTO_DEGRADACION` |
| 422 | `VALIDACION` (con `detalles: [{campo, mensaje}]`), `ZONA_INCOMPATIBLE`, `DATOS_INVALIDOS`, `CANTIDAD_INVALIDA` |

Los códigos son estables: los equipos deben decidir por `codigo`, no por el texto.

## Endpoints

### Estado e identidad

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| GET | `/salud` | público | Estado de la app y la base de datos |
| GET | `/yo` | cualquiera autenticado | Quién soy, bodega activa, rol y permisos |
| POST | `/sesion/empresa` | persona | Cambia la bodega activa (`{empresa_id}`) |

### Inventario (lectura)

| Método | Ruta | Parámetros | Descripción |
|---|---|---|---|
| GET | `/resumen` | — | Indicadores del tablero + ocupación por zona |
| GET | `/stock` | `q`, `cliente` (id), `clase` (CONGELADO·REFRIGERADO·SECO), `estado` (OK·BAJO·AGOTADO·SOBRESTOCK) | Stock consolidado por producto |
| GET | `/existencias` | `sku`, `cliente` (id), `zona`, `ubicacion`, `lote`, `estado` (VIGENTE·FEFO·CADUCADO) | Detalle por estiba con `estado_lote` y `orden_despacho` |
| GET | `/despacho/sugerencia` | `sku`, `cantidad` | Qué estibas recoger: FEFO (≤ 30 días) primero, luego FIFO; nunca caducados |
| GET | `/caducados` | — | Caducados `pendientes` (fuera del puesto) y `en_puesto` |
| GET | `/configuracion` | — | Umbrales de la bodega: alerta (90), FEFO (30), caducado (7) |
| GET | `/alertas` | `severidad` (CRITICA·ADVERTENCIA·INFO), `tipo` | Alertas en vivo |
| GET | `/zonas` | — | Zonas con ocupación |
| GET | `/zonas/{codigo}/mapa` | — | Celdas rack × nivel × posición |
| GET | `/ubicaciones` | `zona`, `tipo`, `libres=true` | Ubicaciones; `libres` = con espacio |
| GET | `/clientes` | `inactivos=true` | Clientes de la bodega (dueños de la mercancía) con productos, unidades, estibas, FEFO y caducadas |
| GET | `/clientes/{id}` | — | Un cliente |
| GET | `/productos` | `inactivos=true` | Catálogo, con `cliente_id` y `cliente` (dueño); con el vencimiento propio (`dias_*`, `null` = de la bodega) y el efectivo (`alerta_efectiva`, `fefo_efectivo`, `caducado_efectivo`) |
| GET | `/productos/{id}` | — | Un producto |
| GET | `/categorias` | — | Categorías |
| GET | `/lotes` | `sku` | Lotes con cantidad en bodega |
| GET | `/movimientos` | `pagina`, `por_pagina` (≤200), `tipo`, `sku`, `ubicacion`, `dispositivo`, `desde`, `hasta` (AAAA-MM-DD) | Historial paginado |
| GET | `/movimientos/{id}` | — | Un movimiento |
| GET | `/asistente` | — | Saludo del asistente con preguntas sugeridas armadas con los datos de la bodega |
| POST | `/asistente` | — | Asistente de bodega. Cuerpo `{ "pregunta": "¿dónde hay pechuga?", "historial"?: [{ "rol": "persona" \| "asistente", "texto": "…" }] }` (pregunta de 1 a 500 caracteres; hasta 10 mensajes de historial). Responde `{ intencion, texto, tabla?, enlace?, sugerencias, modo, propuesta? }` con datos de la bodega activa; `modo` es `ia` o `reglas` (respaldo cuando la IA no está disponible). `propuesta` es una orden de TRASLADO o SALIDA preparada por la IA (`tipo, sku, lote, cantidad, origen, destino?, estiba?, motivo, referencia, advertencias`); no se registra hasta enviarla a `POST /movimientos` |

### Operación

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/movimientos` | `movimientos:registrar` (AJUSTE: `movimientos:ajustar`) | Registra un movimiento |
| POST | `/lotes` | `movimientos:registrar` | Registra un lote de producción |
| POST | `/caducados/trasladar` | `movimientos:registrar` | Registra el traslado de todos los caducados pendientes al puesto de caducados |
| GET | `/camiones?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` | `inventario:leer` | Camiones de recepción programados de la bodega (fechas opcionales) |
| PUT | `/camiones` | `movimientos:registrar` | Crea o actualiza camiones programados: `{ camiones: [{ id, fecha, hora, placa, proveedor, fase, mezcla: { CG, RF, SC }, productos?, … }] }`; el objeto completo se guarda en `datos`. `productos` = `[{ sku, producto, estibas, unidades?, lote?, vence? }]`: deben ser productos activos de la bodega (si no, `422 PRODUCTO_INVALIDO`) y sus estibas deben sumar lo mismo que `mezcla` |
| DELETE | `/camiones/{id}` | `movimientos:registrar` | Quita un camión de la programación |

**Cuerpo de `POST /movimientos`**

| Campo | Tipo | Obligatorio | Notas |
|---|---|---|---|
| `tipo` | `ENTRADA` · `SALIDA` · `TRASLADO` · `AJUSTE` | sí | |
| `sku` | texto | sí | |
| `lote` | texto | sí | Código del lote |
| `cantidad` | entero | sí | Positivo; en AJUSTE puede ser negativo |
| `origen` | código de ubicación | SALIDA, TRASLADO | |
| `destino` | código de ubicación | ENTRADA, TRASLADO, AJUSTE | En AJUSTE es la ubicación ajustada |
| `estiba` | texto | no | Código de la estiba/LPN |
| `motivo` | texto | AJUSTE | |
| `referencia` | texto | no | Orden de producción, despacho… |
| `dispositivo` | texto | no | Si no se envía, un equipo usa el de su clave |
| `fecha_produccion` | AAAA-MM-DD | no | Solo ENTRADA: crea el lote si no existe |
| `fecha_vencimiento` | AAAA-MM-DD | no | Si falta, producción + vida útil del producto |

Flujo típico de una estiba (como lo hace la operación real):

```text
Estación  ENTRADA   → REC-B01                (lote nuevo con fecha_produccion)
AMR       TRASLADO  REC-B01 → CG-R04-N3-P05
AGV       TRASLADO  CG-R04-N3-P05 → DSP-M2   (preparar despacho)
Sistema   SALIDA    DSP-M2                    (camión despachado)
```

### Administración

| Método | Ruta | Permiso | Descripción |
|---|---|---|---|
| POST | `/productos` | `catalogo:gestionar` | Crear producto |
| POST | `/clientes` | `catalogo:gestionar` | `{ nombre, nit?, contacto?, telefono?, email? }`. El nombre no se repite dentro de la bodega (`409`) |
| PATCH | `/clientes/{id}` | `catalogo:gestionar` | Edita datos o `activo` |
| PATCH | `/productos/{id}` | `catalogo:gestionar` | Nombre, cliente dueño (`cliente_id`, de esta bodega; si no, `422 CLIENTE_INVALIDO`), mínimos/máximos, vida útil, activo y vencimiento propio: `dias_alerta_vencimiento`, `dias_fefo`, `dias_caducado` (`null` = usar los de la bodega). Debe cumplirse caducado < FEFO ≤ alerta; si no, `422 UMBRALES_INVALIDOS` |
| POST | `/ubicaciones` | `ubicaciones:gestionar` | Crear ubicación |
| PATCH | `/ubicaciones/{id}` | `ubicaciones:gestionar` | Capacidad o fuera de servicio |
| GET | `/miembros` | `usuarios:gestionar` | Personas de la bodega |
| PATCH | `/miembros/{id}` | `usuarios:gestionar` | Rol o retiro (`activo`) |
| GET | `/invitaciones` | `usuarios:gestionar` | Invitaciones con su estado |
| POST | `/invitaciones` | `usuarios:gestionar` | Invita `{email, rol}` y envía el correo; devuelve `enlace` y `correo: {enviado, motivo?}` |
| POST | `/invitaciones/{id}/reenviar` | `usuarios:gestionar` | Vuelve a enviar el correo de una invitación pendiente |
| POST | `/correo/prueba` | `usuarios:gestionar` | Envía un correo de prueba a quien lo pide |
| DELETE | `/invitaciones/{id}` | `usuarios:gestionar` | Revoca una invitación pendiente |
| POST | `/registro-bodega` | sesión sin empresa y correo verificado | `{ nombre, nit?, sector? }`. Registra la bodega propia con las zonas estándar y deja a la persona como administradora. `409 YA_TIENE_EMPRESA` si ya pertenece a una |
| PUT | `/configuracion` | `configuracion:gestionar` | Cambia los umbrales de vencimiento de la bodega |
| GET | `/empresas` | autenticado | Bodegas. Plataforma: todas con métricas; resto: las propias |
| POST | `/empresas` | plataforma | Crea una bodega `{nombre, nit?, sector?, bodega_estandar, email_admin?}` |
| PATCH | `/empresas/{id}` | plataforma | Edita o suspende (`activa`) |
| GET | `/api-keys` | `apikeys:gestionar` | Claves de equipos |
| POST | `/api-keys` | `apikeys:gestionar` | Crea clave (`{nombre, dispositivo}`); la devuelve una vez |
| DELETE | `/api-keys/{id}` | `apikeys:gestionar` | Revoca |

Las acciones de administración solo las puede hacer una persona (no un equipo) y quedan en la tabla `auditoria`, con su bodega.

Un lote **caducado** (≤ 7 días para vencer) solo puede moverse al puesto de caducados o a recepción; cualquier otro destino responde `409 LOTE_CADUCADO`.
