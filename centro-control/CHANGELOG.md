# Historial de cambios

Cambios del Centro de Control por versión. Las fechas son las del despliegue en producción.

## 1.15.0 · 2026-12-23 · El asistente habla del sector de cada bodega
- Registro y alta de bodegas: el sector se elige de una lista y, con «Otro», aparece un campo para escribirlo.
- El asistente usa el sector: el saludo lo nombra y los ejemplos son de ese sector (a una bodega de helados ya no se le habla de pechuga) mientras la bodega no tenga productos propios.
- «¿Qué hay en la bodega?» ya se entiende: lista los productos con existencias (cantidad, estibas, temperatura, vencimiento y estado) o, si la bodega está vacía, explica cómo empezar.
- Nueva herramienta de la IA `inventario`, obligatoria para esas preguntas; la IA recibe el sector en sus instrucciones.

## 1.14.1 · 2026-12-23 · La IA siempre consulta antes de responder con datos
- Camiones, caducados, FEFO, reposición, alertas, resumen y plan de optimización: la IA queda obligada a usar la herramienta correspondiente en su primer paso.
- Si la pregunta pide datos y la IA responde sin consultar ninguna herramienta, se descarta su texto y responde el asistente por reglas (con datos reales). Queda un aviso en los registros.

## 1.15.0 · 2026-12-23 · Programar camiones
- Pantalla nueva **Operación › Programar camiones** (`/camiones`): fecha, hora, placa, proveedor y los productos que trae cada camión, con estibas, unidades por estiba, lote y vencimiento (los tres últimos opcionales).
- Muestra el total frente a las 33 estibas del furgón, las estibas por zona y la descarga y el cierre estimados. Lista los próximos camiones y los de los últimos 7 días; los que aún no llegan se pueden quitar.
- Al recibir el camión en la Simulación 3D, el aviso de estibas se arma con esos productos, lotes y vencimientos (sin productos, sigue repartiendo por zona).
- La API valida que los productos sean de la bodega (`422 PRODUCTO_INVALIDO`) y que sus estibas coincidan con la mezcla por zona.
- El asistente dice qué productos trae cada camión y enlaza a la pantalla nueva.
- 6 pruebas nuevas de la API (130 en total). Sin cambios en la base de datos.

## 1.14.0 · 2026-12-23 · La IA arma el plan de optimización de la bodega
- Nueva herramienta de la IA `plan_optimizacion`: lista ordenada y ejecutable de traslados para optimizar por espacio y tipo de producto (caducados a CAD, FEFO al nivel 1, estibas de más de 1.000 kg al nivel 1, lotes repartidos en un solo rack), con ocupación por zona, qué reponer y qué está en sobrestock.
- Cuando la pregunta pide optimizar, reorganizar o un plan de ubicación, la IA queda obligada a usar esa herramienta en su primer paso.
- Prompt 1.2.0 con la sección «Optimizar la bodega» y un ejemplo; el asistente por reglas también responde esa pregunta.
- Pruebas: `npm run prueba:plan` y 3 preguntas nuevas en la evaluación. Sin cambios en la base de datos.

## 1.13.0 · 2026-12-22 · Camiones programados en la base de datos
- **Migración 006:** tabla `camiones` con la programación de recepción de cada bodega. Antes vivía solo en el navegador de quien programaba, así que ni el equipo ni el asistente la veían.
- API `GET/PUT /api/v1/camiones` y `DELETE /api/v1/camiones/{id}`.
- La Simulación 3D carga los camiones del servidor, sube los que solo estaban en el navegador (no se pierde lo ya programado) y guarda cada cambio. Si no hay conexión, sigue con la copia local y lo avisa.
- Asistente: intención `CAMIONES` («¿hay camiones programados hoy?», «qué camiones llegan mañana») y herramienta de IA `camiones_programados`. Prompt maestro v1.1.0.
- 9 pruebas nuevas de la API (119 en total).

## 1.12.0 · 2026-12-22 · Portada para bodegas y almacenes
- Nuevo lema de la portada con la palabra que rota: «El cerebro de tu bodega de frío / almacén / centro de distribución / bodega de secos».
- Texto de presentación más directo y cuatro tarjetas bajo el lema: Sabe qué hay, Saca primero lo que vence, Mueve a los robots y Te responde en español.
- La descripción del sitio habla de bodegas y almacenes, no solo de cadena de frío.
- «Qué hace Nexor» pasa a una sección oscura con cinco tarjetas numeradas, ícono y títulos nuevos («Cada estiba, localizada», «Lo que vence, sale primero»…).
- «Para quién es» reemplaza a «Para bodegas que no pueden romper la cadena de frío»: ocho sectores (avícola, lácteos y bebidas, farmacéutico, retail y comercio electrónico, operadores logísticos, manufactura, consumo masivo, agroindustria) y los roles del equipo que usan Nexor.
- El pie de página dice «Centro de control para bodegas y almacenes».
- Respeta «reducir movimiento»: sin animación se ve la primera palabra fija. Sin cambios en la API ni en la base de datos.

## 1.11.3 · 2026-12-22 · Más tiempo para la IA en CPU
- La ruta del asistente admite hasta 300 s (antes 60) e `IA_PROPIA_TIEMPO` se limita a 280 s.
- El chat avisa a los 8 segundos que la primera respuesta puede tardar si el servidor de IA estaba apagado.

## 1.11.2 · 2026-12-22 · Modal sin GPU más económico
- El servidor en CPU usa 4 núcleos y 8 GB y se apaga a los 2 minutos sin preguntas (`NUCLEOS` y `APAGADO` lo cambian al desplegar).

## 1.11.1 · 2026-12-22 · Modal sin GPU
- `ia-servidor/modal_qwen3_cpu.py`: Qwen3-4B en CPU con llama.cpp (`llama-server`) en Modal, compatible con OpenAI y con herramientas, para cuentas sin GPU.

## 1.11.0 · 2026-12-18 · Marca Nexor y portada
- Logo de Nexor: una N hecha con dos parales de rack y la ruta amarilla de un robot que termina en una estiba (`components/marca/LogoNexor.tsx`, ícono de la pestaña en `app/icon.svg`).
- Portada pública nueva: explica qué es Nexor y trae un plano interactivo de la bodega donde el visitante recibe un camión, despacha por FEFO o retira caducados y ve al AMR y a los AGV moverse, con la ocupación por zona y el registro de movimientos (datos de ejemplo).
- Secciones: qué hace Nexor, el recorrido de una estiba, sectores y registro de la bodega. Funciona en celular, con teclado y respeta «reducir movimiento».
- La marca Nexor en la barra lateral, el título de la pestaña y los correos de invitación.
- Sin cambios en la API ni en la base de datos.

## 1.10.1 · 2026-12-18 · Ollama Cloud
- El asistente se conecta a Ollama Cloud (`https://ollama.com/v1`) con `gpt-oss:20b` u otro modelo abierto del catálogo.
- Nueva variable `IA_PROPIA_RAZONAMIENTO` (`none`, `low`, `medium`, `high`); en gpt-oss queda en `low` por defecto para responder rápido.
- El registro de Vercel muestra el código HTTP y la respuesta del servidor de IA cuando falla.

## 1.10.0 · 2026-12-17 · IA propia con Qwen3
- El asistente usa una IA propia: Qwen3 (Apache 2.0) en un servidor compatible con OpenAI (`IA_PROPIA_URL`); el AI Gateway queda como alternativa.
- Prompt maestro por módulos en `lib/asistente/prompt/`: identidad, reglas de negocio, forma de responder, órdenes, cuándo no responder, ejemplos y seguridad.
- Herramientas separadas en `lib/asistente/herramientas/`. Nueva `proponer_movimiento`: la IA deja lista una orden de traslado o salida y la persona la confirma en el chat.
- Banco de evaluación de 100 preguntas y `npm run evaluar:ia`, con exactitud, herramientas, seguridad y latencia.
- Despliegue del servidor de IA en `ia-servidor/`: Modal con GPU L4 (vLLM) u Oracle Always Free (Ollama).
- Sin cambios en la base de datos.

## 1.9.0 · 2026-12-10 · Organización
- Componentes por tema (`ui`, `marco`, `inventario`, `catalogo`, `admin`, `asistente`, `registro`, `simulacion`); los archivos grandes de administración y catálogo se dividieron por pantalla.
- Estilos divididos en `app/estilos/` por área.
- Menú por grupos: Operación, Bodega, Catálogo, Administración y Plataforma.
- Rutas con nombres consistentes: `/admin/bodegas` y `POST /api/v1/registro-bodega`.
- Documentación nueva: funcionamiento, arquitectura, operación e historial.
- Sin cambios en el funcionamiento ni en la base de datos.

## 1.8.1 · 2026-12-10 · Ingreso separado de PyxisBot
- El ingreso siempre pide la cuenta (`prompt=login`), en español.

## 1.8.0 · 2026-12-10 · Bodegas y clientes
- Cada bodega se registra sola y queda aislada de las demás.
- Clientes dueños de la mercancía (migración 005); cada producto con su cliente.
- Filtro por cliente en inventario, stock y existencias; pantalla *Catálogo › Clientes*.

## 1.7.0 · 2026-12-10 · API propia en Auth0
- La API acepta tokens de acceso emitidos solo para la API del Centro de Control (`AUTH0_AUDIENCE`).
- Cada persona ingresa con su bodega.

## 1.6.0 · 2026-12-09 · Asistente con IA y recepción de camiones
- Asistente con IA por Vercel AI Gateway, herramientas de solo lectura y respaldo por reglas.
- Simulación 3D v3: recepción de camiones en el muelle 4 y botón «Llega un camión ahora».

## 1.5.0 · 2026-12-07 · Simulación 3D
- Gemelo digital en Unity conectado al inventario real, con órdenes a los robots.

## 1.4.0 · 2026-12-01 · Asistente de bodega
- Asistente por reglas, luego flotante abajo a la derecha en todas las pantallas.

## 1.3.0 · 2026-11-30 · Vencimiento por producto
- Días de aviso, FEFO y caducado propios de cada producto (migración 004).

## 1.2.0 · 2026-11-27 · Multiempresa e invitaciones
- Varias bodegas, invitaciones por correo (Gmail), FEFO y puesto de caducados (migraciones 002 y 003).

## 1.0.0 · 2026-11-27 · Primera versión
- Inventario por lote y ubicación, movimientos, alertas, API REST v1 y tablero web.
- Producción en Vercel, Neon y Auth0.
