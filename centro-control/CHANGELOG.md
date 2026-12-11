# Historial de cambios

Cambios del Centro de Control por versión. Las fechas son las del despliegue en producción.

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
