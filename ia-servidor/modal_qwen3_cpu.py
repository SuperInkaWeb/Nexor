"""
Servidor de IA propio de Nexor en Modal SIN GPU: Qwen3-4B (Apache 2.0) en CPU
con llama.cpp (llama-server), compatible con OpenAI y con herramientas.

- Dirección:  https://<tu-usuario>--nexor-ia-cpu-servir.modal.run/v1
- Más lento que con GPU: la primera respuesta tras encenderse puede tardar
  30-60 s; las siguientes reutilizan lo ya leído y son más rápidas.
- Se apaga solo tras 2 minutos sin preguntas y se enciende con la siguiente.
- Pensado para el crédito gratis de Modal sin tarjeta (1 USD al mes): 4 núcleos
  y 8 GB, unos 0,2 USD por hora encendido.
- Exige la clave IA_PROPIA_CLAVE (secreto «ia-propia» en Modal), la misma de Vercel.

Uso (Colab o cualquier terminal con Python):
    pip install modal
    modal token new
    modal deploy ia-servidor/modal_qwen3_cpu.py

En Vercel:
    IA_PROPIA_URL=https://<tu-usuario>--nexor-ia-cpu-servir.modal.run/v1
    IA_PROPIA_MODELO=qwen3-4b
    IA_PROPIA_CLAVE=<la del secreto>
    IA_PROPIA_TIEMPO=55000

Variables opcionales al desplegar:
    MODELO_HF=Qwen/Qwen3-1.7B-GGUF:Q8_0   modelo más pequeño y rápido
    NUCLEOS=8                             más núcleos = más rápido, pero gasta más
    APAGADO=10                            minutos sin preguntas antes de apagarse
    MINIMO=1                              deja el servidor siempre encendido
"""

import os
import subprocess

import modal

MODELO_HF = os.environ.get("MODELO_HF", "Qwen/Qwen3-4B-GGUF:Q4_K_M")
NUCLEOS = float(os.environ.get("NUCLEOS", "4"))
APAGADO = int(os.environ.get("APAGADO", "2"))
MINIMO = int(os.environ.get("MINIMO", "0"))
PUERTO = 8080

# Imagen oficial de llama.cpp con el servidor ya compilado para CPU
imagen = modal.Image.from_registry("ghcr.io/ggml-org/llama.cpp:server", add_python="3.12").entrypoint([])

# El modelo se descarga una vez de Hugging Face y queda en un volumen de Modal
modelos = modal.Volume.from_name("nexor-ia-modelos", create_if_missing=True)

app = modal.App("nexor-ia-cpu")


@app.function(
    image=imagen,
    cpu=NUCLEOS,
    memory=8 * 1024,
    min_containers=MINIMO,
    scaledown_window=APAGADO * 60,  # se apaga tras APAGADO minutos sin preguntas
    timeout=24 * 60 * 60,
    secrets=[modal.Secret.from_name("ia-propia")],
    volumes={"/modelos": modelos},
)
@modal.concurrent(max_inputs=4)
@modal.web_server(port=PUERTO, startup_timeout=20 * 60)
def servir():
    entorno = {**os.environ, "LLAMA_CACHE": "/modelos"}
    subprocess.Popen(
        [
            "/app/llama-server",
            "-hf", MODELO_HF,              # descarga (o reutiliza) el modelo
            "--no-mmproj",                 # sin archivos de visión: no se usan
            "--alias", "qwen3-4b",         # nombre que se pone en IA_PROPIA_MODELO
            "--host", "0.0.0.0",
            "--port", str(PUERTO),
            "--api-key", os.environ["IA_PROPIA_CLAVE"],
            "--ctx-size", "16384",
            "--parallel", "1",
            "--threads", str(int(NUCLEOS)),
            "--jinja",                     # plantilla de Qwen3: herramientas (tool calling)
            "--reasoning-budget", "0",     # sin razonamiento largo: responde más rápido
        ],
        env=entorno,
    )
    # El volumen se guarda al terminar el contenedor; así la descarga no se repite
