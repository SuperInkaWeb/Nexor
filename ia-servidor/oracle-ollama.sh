#!/usr/bin/env bash
# Servidor de IA propio de Nexor en Oracle Cloud Always Free (gratis, sin GPU).
# Máquina: VM.Standard.A1.Flex, 4 OCPU, 24 GB, Ubuntu 24.04 (ARM).
# Ideal para pruebas y demos. Responde más lento que con GPU.
#
# Uso, dentro de la máquina de Oracle:
#   export IA_PROPIA_CLAVE='<una-clave-larga-y-secreta>'
#   export DOMINIO='ia.tudominio.com'     # un dominio o subdominio que apunte a la IP pública
#   bash oracle-ollama.sh
#
# Resultado: https://$DOMINIO/v1 compatible con OpenAI, protegido con la clave.
# En Oracle abre el puerto 443 (Networking › Security Lists › Ingress 0.0.0.0/0 TCP 443).
set -euo pipefail

: "${IA_PROPIA_CLAVE:?Define IA_PROPIA_CLAVE}"
: "${DOMINIO:?Define DOMINIO}"
MODELO="${MODELO:-qwen3:4b}"

# 1. Ollama (solo escucha en la máquina; Caddy lo publica con clave)
curl -fsSL https://ollama.com/install.sh | sh
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo tee /etc/systemd/system/ollama.service.d/nexor.conf >/dev/null <<EOF
[Service]
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_KEEP_ALIVE=24h"
Environment="OLLAMA_CONTEXT_LENGTH=16384"
EOF
sudo systemctl daemon-reload && sudo systemctl restart ollama
ollama pull "$MODELO"

# 2. Caddy: HTTPS automático y solo deja pasar a quien trae la clave
sudo apt-get update -y && sudo apt-get install -y caddy
sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
$DOMINIO {
  @autorizado header Authorization "Bearer $IA_PROPIA_CLAVE"
  handle @autorizado {
    reverse_proxy 127.0.0.1:11434
  }
  respond "No autorizado" 401
}
EOF
sudo iptables -I INPUT -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 80 -j ACCEPT
sudo netfilter-persistent save 2>/dev/null || true
sudo systemctl restart caddy

echo "Listo. En Vercel: IA_PROPIA_URL=https://$DOMINIO/v1  IA_PROPIA_MODELO=$MODELO  IA_PROPIA_CLAVE=(la clave)"
