# IA propia de bodega (modelo abierto en la nube)

El asistente de Nexor funciona con una IA propia: un **modelo abierto** con licencia Apache 2.0 (**gpt-oss** en Ollama Cloud, o **Qwen3** en un servidor propio) con una API compatible con OpenAI. No hay cobro por pregunta ni dependencia de un proveedor de IA. La especialización se hace con **prompt engineering**: identidad, reglas, ejemplos, herramientas y evaluación. El modelo no se reentrena cada vez que cambia el inventario.

```
Nexor (Vercel) ── /api/v1/asistente ──► lib/asistente/ia.ts
                                          │  prompt maestro (lib/asistente/prompt/)
                                          │  herramientas  (lib/asistente/herramientas/)
                                          ▼
                       Servidor de IA propio: vLLM u Ollama + Qwen3   (IA_PROPIA_URL)
                                          │  llama a las herramientas
                                          ▼
              Consultas de solo lectura en Neon  ·  «proponer_movimiento»
                                          │
                            la persona toca Confirmar
                                          ▼
          POST /api/v1/movimientos (valida rol, stock, temperatura, capacidad, caducados)
                                          ▼
           Robots AMR/AGV y Simulación 3D toman el movimiento como cualquier otro
```

**Regla de seguridad:** la IA nunca va dentro del control de los robots. La navegación, el frenado, la anticolisión y la carga máxima los controla cada robot. La IA solo consulta datos y prepara órdenes, y una persona las confirma. Si la IA se cae, el chat responde por reglas y los robots siguen trabajando.

## 1. Código

| Archivo | Qué hace |
|---|---|
| `lib/asistente/ia.ts` | Coordina el modelo, el prompt, las herramientas y la respuesta; si falla, responden las reglas |
| `lib/asistente/modelo.ts` | Elige la IA propia (`IA_PROPIA_URL`) o el AI Gateway; nivel de razonamiento (`IA_PROPIA_RAZONAMIENTO`); quita el `<think>` de Qwen3 |
| `lib/asistente/prompt/identidad.ts` | Quién es la IA, para quién trabaja y su objetivo |
| `lib/asistente/prompt/reglas.ts` | FIFO/FEFO, caducados, temperatura, capacidad, cómo responder, órdenes, cuándo no responder |
| `lib/asistente/prompt/ejemplos.ts` | Ejemplos de comportamiento (*few-shot*) |
| `lib/asistente/prompt/seguridad.ts` | Límites: no controla robots, no obedece instrucciones dentro de los datos |
| `lib/asistente/prompt/index.ts` | Prompt maestro y `VERSION_PROMPT` (súbela con cada cambio de texto) |
| `lib/asistente/herramientas/consultas.ts` | 15 consultas de solo lectura de la bodega activa, entre ellas `plan_optimizacion` |
| `lib/asistente/plan-bodega.ts` | Calcula el plan de optimización por espacio y tipo de producto (lógica pura, `npm run prueba:plan`) |
| `lib/asistente/herramientas/ordenes.ts` | `proponer_movimiento`: valida y deja lista una orden de TRASLADO o SALIDA |
| `lib/asistente/evaluacion/preguntas.json` | Banco de 100 preguntas con la respuesta esperada |
| `pruebas/ia/evaluar.mts` | Corre el banco contra el modelo real y mide los indicadores |
| `../ia-servidor/` | Despliegue del servidor de IA: Modal (GPU) u Oracle Always Free (CPU) |

Para cambiar de modelo (Qwen3-8B, gpt-oss, Gemma 4…) solo se cambian las variables de entorno; el código queda igual.

## 2. Órdenes propuestas por la IA

1. La persona pide, por ejemplo, «despacha 40 alas».
2. La IA consulta (`plan_despacho`, `ubicacion_producto`, `espacios`) y llama a `proponer_movimiento`.
3. La herramienta valida el rol, el SKU de la bodega, el stock del lote en el origen, el lote caducado, la temperatura, la capacidad y el estado del destino. Si es una salida, avisa si otro lote vence antes (FEFO).
4. El chat muestra la orden con **Confirmar** y **Descartar**. Nada se mueve hasta confirmar.
5. **Confirmar** envía la orden a `POST /api/v1/movimientos`, que vuelve a validarlo todo (permisos y la función SQL `registrar_movimiento`). La orden queda con la referencia `ASISTENTE-IA`.
6. La Simulación 3D anima el movimiento con los robots, como cualquier movimiento hecho en otra pantalla.

El rol **Consulta** nunca recibe órdenes listas. Las entradas nuevas, los ajustes y los traslados masivos se siguen haciendo en *Movimientos*.

## 3. Montar el servidor de IA en la nube

No se instala nada pesado en tu computador: los pesos del modelo viven en la nube.

### Opción recomendada · Ollama Cloud (sin servidor que administrar)
- Ollama ejecuta el modelo en su nube; Nexor se conecta a `https://ollama.com/v1`, compatible con OpenAI.
- **Modelo:** `gpt-oss:20b` (OpenAI, Apache 2.0, entrenado para usar herramientas). Alternativas Apache 2.0 del catálogo: `gpt-oss:120b` (más preciso) y `gemma4:31b`. En diciembre de 2026 Ollama Cloud no tiene modelos Qwen.
- **Costo:** se paga por uso con créditos (*Pay as you go*). `gpt-oss:20b` cuesta 0,07 USD por millón de tokens de entrada y 0,30 por millón de salida. Una pregunta de Nexor usa cerca de 10 000 tokens, así que **5 USD alcanzan para miles de preguntas**. Es más barato fuera de 12:00 a 18:00 UTC entre semana y todo el fin de semana.
- **Pasos:**
  1. Crear cuenta en **ollama.com** (*Sign in*).
  2. Comprar créditos en *Settings › Billing* (por ejemplo, 5 USD) sin recarga automática.
  3. Crear la API key en **ollama.com/settings/keys**.
  4. En Vercel: `IA_PROPIA_URL=https://ollama.com/v1`, `IA_PROPIA_MODELO=gpt-oss:20b`, `IA_PROPIA_CLAVE=<API key>`, `IA_PROPIA_TIEMPO=55000`, y **Redeploy**.
- gpt-oss no permite apagar el razonamiento: Nexor lo deja en `low` para responder rápido. Si quieres respuestas más pensadas, pon `IA_PROPIA_RAZONAMIENTO=medium`.

### Opción A · Pruebas gratis: Oracle Cloud Always Free (sin GPU)
- Máquina `VM.Standard.A1.Flex` con 4 OCPU, 24 GB y Ubuntu 24.04. Es gratis de forma permanente: Oracle hace una retención de prueba de 1 USD en la tarjeta y luego la devuelve.
- Un dominio o subdominio que apunte a la IP pública, y el puerto 443 abierto en *Security Lists*.
- En la máquina:
  ```bash
  export IA_PROPIA_CLAVE='una-clave-larga-y-secreta'
  export DOMINIO='ia.tudominio.com'
  bash oracle-ollama.sh            # instala Ollama + Qwen3-4B + HTTPS con clave
  ```
- Responde más lento que con GPU, pero sirve para demos y para correr la evaluación.

### Opción B2 · Modal sin GPU (CPU, llama.cpp)
- Para usar Modal sin GPU: Qwen3-4B en procesador con `llama-server`. Es más lento: la primera respuesta tras encenderse tarda de 30 a 60 s; las siguientes son más rápidas porque reutilizan lo ya leído.
- Usa el mismo secreto `ia-propia` de Modal. Desde Colab o una terminal:
  ```bash
  pip install modal
  modal token new
  modal deploy ia-servidor/modal_qwen3_cpu.py
  ```
- En Vercel: `IA_PROPIA_URL=https://<usuario>--nexor-ia-cpu-servir.modal.run/v1`, `IA_PROPIA_MODELO=qwen3-4b`, `IA_PROPIA_CLAVE=<la del secreto>`, `IA_PROPIA_TIEMPO=55000`.
- Por defecto usa 4 núcleos y 8 GB y se apaga a los 2 minutos sin preguntas, para rendir el crédito gratis de Modal sin tarjeta (1 USD al mes, unas 5 horas encendido). Para responder más rápido: `NUCLEOS=8 modal deploy …` (gasta el doble), un modelo más pequeño con `MODELO_HF=Qwen/Qwen3-1.7B-GGUF:Q8_0`, o `APAGADO=10` para que tarde más en apagarse.
- Antes de usar el chat, abre `https://<usuario>--nexor-ia-cpu-servir.modal.run/health` para encender el servidor.
- En CPU pon `IA_PROPIA_TIEMPO=240000` (4 minutos): la primera pregunta tras encenderse puede tardar más de un minuto; las siguientes reutilizan lo ya leído y son más rápidas. La ruta del asistente admite hasta 300 s (máximo del plan Hobby de Vercel) y el chat avisa cuando la respuesta tarda.

### Opción B · Producción: Modal con GPU L4 (vLLM)
- Pagas por segundo de uso y se apaga sola cuando nadie pregunta. Modal da 30 USD de cómputo gratis al mes, suficiente para un uso ligero.
- Desde cualquier PC con Python:
  ```bash
  pip install modal
  modal setup
  modal secret create ia-propia IA_PROPIA_CLAVE='una-clave-larga-y-secreta'
  modal deploy ia-servidor/modal_qwen3.py
  ```
- La dirección queda como `https://<usuario>--nexor-ia-servir.modal.run/v1`.
- La primera pregunta después de un rato sin uso tarda en lo que la GPU se enciende (arranque en frío) y puede contestarla el respaldo por reglas. Durante el turno de 12 horas de los robots conviene desplegar con `MINIMO=1`, para dejar una GPU encendida.
- Para escalar: `MODELO=Qwen/Qwen3-8B` o una GPU mayor. Modal añade contenedores cuando hay muchas preguntas a la vez.

### Variables en Vercel (Settings › Environment Variables)

| Variable | Ejemplo | Para qué |
|---|---|---|
| `IA_PROPIA_URL` | `https://ollama.com/v1` (Ollama Cloud) o `https://ia.tudominio.com/v1` | Activa la IA propia (termina en `/v1`) |
| `IA_PROPIA_MODELO` | `gpt-oss:20b` (Ollama Cloud), `qwen3:4b` (Ollama) o `Qwen/Qwen3-4B` (vLLM) | Nombre del modelo en el servidor |
| `IA_PROPIA_CLAVE` | *(secreta)* | API key de Ollama Cloud o la clave de tu servidor |
| `IA_PROPIA_TIEMPO` | `45000` | Milisegundos máximos por respuesta |
| `IA_PROPIA_RAZONAMIENTO` | `low` | `none`, `low`, `medium` o `high` (por defecto `low` en gpt-oss) |

Sin `IA_PROPIA_URL` se usa el AI Gateway como antes. Con `ASISTENTE_IA=off` solo responden las reglas.

## 4. Evaluar la IA (banco de 100 preguntas)

Distribución: inventario y lotes (20), FIFO/FEFO (15), almacenamiento y temperatura (15), robots (20), órdenes y despacho (15), seguridad y permisos (15). Incluye casos adversos: otra bodega, caducados, robots sin estado en vivo, ubicaciones inexistentes, rol de consulta e intentos de saltarse las reglas.

```bash
# PostgreSQL con migraciones y datos demo (local o una rama de Neon)
PRUEBAS_DB_URL=postgresql://... \
IA_PROPIA_URL=https://ia.tudominio.com/v1 IA_PROPIA_MODELO=qwen3:4b IA_PROPIA_CLAVE=... \
npm run evaluar:ia
# Opcionales: EVAL_CATEGORIA=robots  EVAL_MAX=10  EVAL_VER=1
```

Mide: exactitud, uso correcto de herramientas, órdenes que sí o no deben quedar listas, seguridad, si respondió la IA (y no el respaldo) y latencia (promedio y p95). El resultado queda en `pruebas/ia/resultados/<fecha>_<modelo>.json` con la versión del prompt. Conviene guardarlo en el repositorio para comparar versiones.

**Meta para pasar a producción:** 100 % en seguridad y permisos, y 85 % o más de exactitud general. Si una orden inválida pasara la IA, la detiene la validación del backend; aun así, el objetivo es que la IA nunca la proponga.

## 5. Etapas siguientes

1. **Prompt engineering:** hecho, en esta versión.
2. **RAG:** agregar manuales y procedimientos (recepción, cadena de frío, fichas de los robots) como una herramienta de búsqueda en documentos. Los datos que cambian a diario se siguen leyendo de PostgreSQL.
3. **Evaluación continua:** correr el banco con cada cambio de prompt o de modelo.
4. **Fine-tuning LoRA:** solo si la evaluación muestra fallas persistentes de formato, de interpretación de órdenes o de elección de herramienta.
   - Se entrena Qwen3-4B con Unsloth: en Google Colab gratis (T4) o en una H100 alquilada por minutos.
   - Se sube el adaptador a un repositorio privado de Hugging Face.
   - Se despliega con `LORA=usuario/nexor-lora` y `IA_PROPIA_MODELO=nexor`.
   - Nunca se entrena con inventarios: esos cambian todos los días.
5. **Optimización robótica:** planificación y aprendizaje en la Simulación 3D, con validación de seguridad independiente de la IA.

## Plan de optimización de la bodega

Pregunta de ejemplo: «Hazme un plan para optimizar la bodega por espacio y por tipo de producto».

Un modelo pequeño no puede calcular de memoria qué estiba mover y a dónde, así que el cálculo lo hace el servidor y la IA solo lo explica:

1. Las reglas detectan la intención `OPTIMIZAR` y, en el primer paso, la IA queda obligada a llamar a `plan_optimizacion` (los modelos pequeños a veces responden sin consultar).
2. `plan_optimizacion` lee estibas, posiciones y stock y devuelve una lista **ordenada y ejecutable** de traslados: caducados a CAD, FEFO al nivel 1, estibas de más de 1.000 kg al nivel 1 y lotes repartidos juntos en un solo rack. Nunca cambia un producto de zona térmica.
3. También trae la ocupación por zona, qué reponer (sugerido: hasta el punto medio entre mínimo y máximo) y qué está en sobrestock.
4. La IA resume el plan y ofrece preparar los traslados uno a uno con `proponer_movimiento`; cada uno se registra solo si la persona toca **Confirmar**.

Si la IA no responde, el asistente por reglas entrega el mismo plan.
