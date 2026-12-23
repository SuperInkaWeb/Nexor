# Funcionamiento

Cómo se usa el Centro de Control, pantalla por pantalla y regla por regla.

## 1. Bodegas y clientes

- **Bodega:** un dueño y un espacio cerrado. Tiene su inventario, sus clientes, su equipo, sus robots y sus ajustes. Ninguna bodega ve los datos de otra, aunque compartan clientes con el mismo nombre. En el código y en la base de datos la bodega se llama `empresa`.
- **Cliente:** empresa dueña de la mercancía que guarda una bodega. Por ejemplo, una bodega de lácteos recibe productos de varias marcas, y una bodega de helados recibe de otras. Cada bodega registra sus propios clientes en *Catálogo › Clientes*.
- **Producto:** pertenece a un cliente de la misma bodega, o a la bodega misma si no tiene cliente. La base de datos impide asignarle un cliente de otra bodega.

### Registro de una bodega

1. El gerente entra a la portada y pulsa **Crear cuenta y registrar mi bodega**.
2. Crea su cuenta en Auth0 y verifica su correo.
3. En **Registra tu bodega** escribe el nombre y, si quiere, el NIT y el sector.
4. La bodega se crea con las zonas estándar y él queda como **administrador**.
5. Registra a sus clientes, asigna los productos, invita a su equipo y crea las claves de sus robots.

**Bodega estándar:** recepción (REC); congelados (CG), refrigerados (RF) y secos (SC), cada una con 4 racks × 3 niveles × 5 posiciones; puesto de caducados (CAD) con 8 posiciones de 2 estibas; despacho (DSP) con 4 muelles.

## 2. Ingreso, equipo y roles

- El ingreso es con Auth0 y siempre pide la cuenta, incluso si la persona tiene abierta otra página del mismo Auth0 (por ejemplo PyxisBot).
- El administrador invita en *Equipo e invitaciones* con un correo y un rol. La app envía el correo desde Gmail; también se puede reenviar o copiar el enlace. La invitación vence en 14 días.
- Al ingresar con **ese mismo correo verificado**, la persona queda en la bodega que la invitó.
- Quien pertenece a varias bodegas cambia entre ellas con el selector de la barra lateral.

| Permiso | Admin | Supervisor | Operador | Consulta | Robot (clave) |
|---|:-:|:-:|:-:|:-:|:-:|
| Ver inventario, clientes, alertas e historial | ✓ | ✓ | ✓ | ✓ | ✓ |
| Registrar entradas, salidas y traslados | ✓ | ✓ | ✓ | | ✓ |
| Ajustes de inventario | ✓ | ✓ | | | |
| Clientes, productos y ubicaciones | ✓ | ✓ | | | |
| Equipo, invitaciones, claves y vencimientos | ✓ | | | | |

El **administrador de la plataforma** (correos en `ADMIN_EMAILS`, con correo verificado) ve el menú *Plataforma › Bodegas*: crea o suspende bodegas y, para soporte, entra a todas.

## 3. Menú

| Grupo | Pantalla | Para qué |
|---|---|---|
| Operación | Tablero | Indicadores, accesos rápidos, ocupación por zona, alertas y actividad |
| | Movimientos | Formulario guiado (tipo → producto → lote → ubicación) e historial |
| | Programar camiones | Camiones que llegan: hora, placa, proveedor y los productos que traen (estibas, lote y vencimiento) |
| | Inventario | Por producto o por estiba en orden de despacho; filtros por cliente, zona y estado |
| | Caducados | Estibas por trasladar y las que ya están en el puesto |
| | Alertas | Alertas activas por gravedad con qué hacer en cada una |
| Bodega | Mapa de bodega | Vista frontal de cada rack; mover o despachar desde la posición |
| | Simulación 3D | Gemelo digital en Unity, órdenes a los robots y recepción de camiones |
| Catálogo | Clientes | Dueños de la mercancía con lo que tiene guardado cada uno |
| | Productos | Catálogo con cliente, temperatura, mínimos, máximos y vencimiento |
| Administración | Equipo e invitaciones, Robots y claves, Ajustes de vencimiento | Solo administradores |
| Plataforma | Bodegas | Solo el administrador de la plataforma |

## 4. Inventario y movimientos

- Toda modificación del stock pasa por un movimiento: **entrada**, **salida**, **traslado** o **ajuste** (los ajustes necesitan motivo y solo los hacen supervisor y admin).
- La base valida la cadena de frío (un congelado no va a refrigerados), la capacidad de cada posición, el stock suficiente y que el lote y las ubicaciones sean de la misma bodega.
- El historial no se puede editar ni borrar. Cada movimiento guarda quién lo hizo, con qué equipo y cuándo.
- **Orden de despacho:** primero los lotes en FEFO, del más próximo a vencer; luego el resto por orden de llegada (FIFO). Los caducados no se despachan.

## 5. Vencimientos

Cada bodega fija sus días en *Ajustes de vencimiento* (por defecto 90 · 30 · 7) y cada producto puede tener los suyos en *Productos › Configurar*. Se debe cumplir caducado < FEFO ≤ alerta.

| Días para vencer | Estado | Qué hace el sistema |
|---|---|---|
| ≤ alerta (90) | Aviso | Alerta informativa |
| ≤ FEFO (30) | **FEFO** | Pasa al frente de la fila de despacho |
| ≤ caducado (7) | **Caducado** | Sale del disponible, no se despacha y solo puede ir al **puesto de caducados** (o a proceso) |

En *Caducados*, **Trasladar al puesto de caducados** registra de una vez el traslado de todas las estibas pendientes a posiciones libres. El AGV las consulta en `GET /api/v1/caducados`.

## 6. Asistente de bodega

- Botón redondo abajo a la derecha en todas las pantallas; abre una mini ventana de chat.
- Responde en español: dónde está un producto o un lote, qué vence pronto (con plazo, zona o cliente), qué despachar primero, qué caducados hay, cuánto espacio libre queda y dónde guardar según la temperatura, cuánto hay, qué reponer, qué estibas tomar para despachar una cantidad, qué hizo un robot y qué tiene cada cliente.
- **Con IA propia (Qwen3):** entiende preguntas libres y de seguimiento («¿y en congelados?»). La IA no inventa cifras: consulta herramientas de la bodega activa, y la tabla que se muestra es la de esa consulta.
- **Órdenes con confirmación:** si se le pide mover o despachar una estiba («despacha 40 alas»), la IA deja lista la orden de traslado o salida, ya validada (stock, lote, FEFO, temperatura, capacidad, caducados). La orden solo se registra cuando la persona toca **Confirmar**, y los robots y la Simulación 3D la ejecutan como cualquier movimiento. El rol Consulta no recibe órdenes. Detalle en [ia-propia.md](ia-propia.md).
- **Respaldo sin IA:** si la IA no está disponible, responde el asistente por reglas y el chat lo indica.

## 7. Simulación 3D

Gemelo digital en Unity (proyecto en `simulacion-unity/`, build en `public/unity/Build`) que se carga en *Bodega › Simulación 3D*:

- Muestra el inventario real: cada estiba en su posición, color por zona o por vencimiento, y detalle con un clic.
- **Órdenes:** nueva estiba, traslado y salida (por producto con plan FEFO/FIFO o por estiba). Los AMR y AGV las ejecutan y, con *Registrar en el inventario*, cada orden queda en Movimientos con el dispositivo `SIM-UNITY`.
- **Recepción de camiones · muelle 4:** los camiones se programan en *Operación › Programar camiones* con los productos que traen (o en el panel de la simulación, por zona); al llegar, el AGV de muelle descarga, el pórtico RFID lee cada estiba y se registra la ENTRADA cuando queda en su rack.

## 8. Robots y otras aplicaciones

- Cada robot o equipo tiene su **clave** (`ccb_…`), creada en *Robots y claves*; pertenece a una bodega y solo opera en ella.
- Otras aplicaciones con ingreso de Auth0 (por ejemplo una app móvil) pueden usar tokens de acceso emitidos para la API del Centro de Control.
- Detalle de cada ruta en [API REST v1](api.md).
