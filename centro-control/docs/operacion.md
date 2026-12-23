# Operación

Cómo instalar, configurar, probar y publicar el Centro de Control.

## 1. Entornos

| Servicio | Recurso |
|---|---|
| Producción | https://centro-control-bodega.vercel.app · estado: `/api/v1/salud` |
| Vercel | Proyecto `centro-control-bodega` (raíz `centro-control/`, región `iad1`). Cada push a `main` publica solo |
| Neon | Proyecto `Centro Control Bodega` (AWS us-east-1, base `neondb`) |
| Auth0 | Tenant `dev-qk3egsfuac48s21x` (compartido con PyxisBot): Application `Centro de Control Bodega` y API `https://centro-control-bodega.vercel.app/api` |
| GitHub | `AndreRo18/Robot-Movil-AMR-AGV-`, carpeta `centro-control/`; GitHub Actions corre las pruebas |

Las credenciales viven solo en las variables de entorno de Vercel, marcadas como sensibles. Nunca en el repositorio ni en el chat.

## 2. Variables de entorno

| Variable | Obligatoria | Para qué |
|---|:-:|---|
| `DATABASE_URL` | ✓ | Conexión *pooled* de Neon |
| `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET` | ✓ | Application de Auth0 |
| `AUTH0_SECRET` | ✓ | Cifrado de la cookie de sesión (`openssl rand -hex 32`) |
| `APP_BASE_URL` | local | Dirección de la app; en Vercel se infiere |
| `AUTH0_AUDIENCE` | | Identificador de la API en Auth0; activa los tokens de acceso |
| `ADMIN_EMAILS` | | Administradores de la plataforma (separados por coma) |
| `SMTP_USUARIO`, `SMTP_CLAVE`, `SMTP_REMITENTE` | | Gmail y su contraseña de aplicación para las invitaciones |
| `IA_PROPIA_URL` | | Servidor de IA propio (Qwen3), compatible con OpenAI, terminado en `/v1`. Ver [ia-propia.md](ia-propia.md) |
| `IA_PROPIA_MODELO` | | Modelo en ese servidor: `qwen3:4b` (Ollama) o `Qwen/Qwen3-4B` (vLLM) |
| `IA_PROPIA_CLAVE` | | Clave secreta del servidor de IA (Bearer) |
| `IA_PROPIA_TIEMPO` | | Milisegundos máximos por respuesta (por defecto 45000) |
| `IA_PROPIA_RAZONAMIENTO` | | `none`, `low`, `medium` o `high`: cuánto razona el modelo antes de responder (por defecto `low` en gpt-oss) |
| `ASISTENTE_MODELO` | | Modelo del AI Gateway, solo si no hay `IA_PROPIA_URL` (por defecto `anthropic/claude-haiku-5.5`) |
| `ASISTENTE_IA` | | `off` para usar solo el asistente por reglas |
| `AI_GATEWAY_API_KEY` | local | Solo fuera de Vercel; en Vercel el AI Gateway usa OIDC |

La plantilla está en `.env.example`.

## 3. Puesta en marcha local

```bash
cp .env.example .env.local
npm install
npm run db:demo     # aplica las migraciones y carga dos bodegas de demostración
npm run dev         # http://localhost:3000
```

## 4. Migraciones

- Están en `db/migrations/`, numeradas (`001_…` a `006_…`), y se aplican en orden, una sola vez cada una.
- `npm run db:migrar` aplica solo las pendientes y las anota en la tabla `_migraciones`.
- Una migración nueva se agrega como archivo nuevo; las ya aplicadas no se editan.
- Si agrega columnas a una vista, van **al final** (PostgreSQL no permite cambiar el orden con `CREATE OR REPLACE VIEW`).

## 5. Pruebas

```bash
npm run lint                    # revisión de tipos
npm run db:pruebas              # 20 pruebas de reglas en la base (no dejan cambios)

createdb cc_pruebas
for f in db/migrations/*.sql db/seed/demo.sql; do psql cc_pruebas -f "$f"; done
PRUEBAS_DB_URL=postgresql:///cc_pruebas npm run prueba:api   # 97 pruebas de la API
```

Las pruebas de la API usan dobles de Neon (psql local), Auth0, IA, jose y correo, así que no necesitan Internet ni gastan créditos. GitHub Actions corre todo en cada cambio de `centro-control/`.

## 6. Publicación

1. Push a `main` → Vercel compila (incluye la revisión de tipos) y publica.
2. Si hay migración nueva, aplicarla en Neon **antes** del push con `npm run db:migrar`, porque el código nuevo puede depender de ella.
3. Revisar `/api/v1/salud` en producción.

## 7. Servicios externos

**Auth0**
- Application (Regular Web Application): *Allowed Callback URLs* `https://centro-control-bodega.vercel.app/auth/callback, http://localhost:3000/auth/callback`; *Allowed Logout URLs* con la portada.
- API `https://centro-control-bodega.vercel.app/api`, autorizada solo para esta Application.
- Para que la pantalla salga en español: *Settings › General › Languages*, activar **Spanish**.
- Opcional: en *Branding › Universal Login* usar el texto `Ingresa para continuar a ${clientName}`.

**Gmail (invitaciones)**
- Verificación en 2 pasos en la cuenta y una *contraseña de aplicación* (Cuenta de Google › Seguridad).
- `SMTP_USUARIO` y `SMTP_CLAVE` en Vercel. En *Equipo e invitaciones* está el botón **Enviarme un correo de prueba**. Gmail permite unos 500 envíos al día.

**IA propia del asistente (Qwen3)**
- Ollama Cloud (`https://ollama.com/v1`, modelo `gpt-oss:20b`), servidor en Modal (GPU) u Oracle Always Free (CPU): ver [ia-propia.md](ia-propia.md).
- `IA_PROPIA_URL`, `IA_PROPIA_MODELO` e `IA_PROPIA_CLAVE` en Vercel. Evaluación con `npm run evaluar:ia`.

**Vercel AI Gateway (asistente, opcional)**
- Requiere una tarjeta registrada en el equipo de Vercel (*AI Gateway*) para activar el crédito. Conviene fijar un presupuesto mensual.
- Mientras no haya crédito, el asistente responde por reglas.

## 8. Problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| Al ingresar aparece la cuenta de otra página | Sesión compartida de Auth0 | Ya resuelto con `prompt=login`; cerrar sesión y volver a ingresar |
| «Aún no perteneces a ninguna bodega» | Correo no verificado o sin invitación | Verificar el correo, o registrar la bodega |
| El chat dice «Respuesta automática sin IA» | El servidor de IA propio está apagado, arrancando en frío o con otra clave | Revisar el servidor (Modal u Oracle), `IA_PROPIA_URL` e `IA_PROPIA_CLAVE`; con Modal, `MINIMO=1` en horario de operación |
| Las invitaciones no llegan | Falta `SMTP_CLAVE` o Gmail la rechazó | Probar con el botón de correo de prueba |
| `401` con un token de Auth0 | Token de otra API o de otro tenant | Pedir el token con la audiencia del Centro de Control |
