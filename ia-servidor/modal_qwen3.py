"""
Servidor de IA propio de Nexor en Modal: Qwen3 (Apache 2.0) con vLLM y GPU L4.

- API compatible con OpenAI en  https://<tu-usuario>--nexor-ia-servir.modal.run/v1
- Se apaga solo cuando no hay preguntas (pagas por segundo de uso) y se enciende
  con la primera pregunta (arranque en frío de 1 a 3 minutos la primera vez).
- Exige la clave IA_PROPIA_CLAVE (Bearer), la misma que se pone en Vercel.

Uso (desde cualquier PC, nada se instala en el disco C:):
    pip install modal
    modal setup
    modal secret create ia-propia IA_PROPIA_CLAVE=<una-clave-larga-y-secreta>
    modal deploy ia-servidor/modal_qwen3.py

Variables opcionales al desplegar:
    MODELO=Qwen/Qwen3-8B         otro modelo de la familia Qwen3
    LORA=usuario/nexor-lora      adaptador LoRA propio (Hugging Face) cuando exista
    MINIMO=1                     deja 1 GPU encendida (sin arranque en frío)
"""

import os
import subprocess

import modal

MODELO = os.environ.get("MODELO", "Qwen/Qwen3-4B")
LORA = os.environ.get("LORA", "")
MINIMO = int(os.environ.get("MINIMO", "0"))
PUERTO = 8000

imagen = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install("vllm", "huggingface_hub[hf_transfer]")
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)

# Los pesos se descargan una vez y quedan en volúmenes de Modal (no en tu PC)
pesos = modal.Volume.from_name("nexor-ia-pesos", create_if_missing=True)
cache_vllm = modal.Volume.from_name("nexor-ia-vllm", create_if_missing=True)

app = modal.App("nexor-ia")


@app.function(
    image=imagen,
    gpu="L4",
    min_containers=MINIMO,
    scaledown_window=10 * 60,  # se apaga tras 10 min sin preguntas
    timeout=24 * 60 * 60,
    secrets=[modal.Secret.from_name("ia-propia")],
    volumes={"/root/.cache/huggingface": pesos, "/root/.cache/vllm": cache_vllm},
)
@modal.concurrent(max_inputs=16)
@modal.web_server(port=PUERTO, startup_timeout=15 * 60)
def servir():
    comando = [
        "vllm", "serve", MODELO,
        "--host", "0.0.0.0",
        "--port", str(PUERTO),
        "--served-model-name", MODELO,
        "--api-key", os.environ["IA_PROPIA_CLAVE"],
        "--max-model-len", "16384",
        # Herramientas: Qwen3 usa el formato hermes
        "--enable-auto-tool-choice",
        "--tool-call-parser", "hermes",
        # El razonamiento queda aparte del texto de la respuesta
        "--reasoning-parser", "qwen3",
    ]
    if LORA:
        comando += ["--enable-lora", "--lora-modules", f"nexor={LORA}"]
    subprocess.Popen(comando)
