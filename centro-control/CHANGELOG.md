# Historial de cambios

Cambios del Centro de Control por versión. Las fechas son las del despliegue en producción.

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
