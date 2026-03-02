#!/bin/bash
# ════════════════════════════════════════════════════════
#  VoiceIQ — AWS EC2 Ubuntu Deployment Script
#  Tested on: Ubuntu 22.04 LTS
#  Run as: sudo bash deploy.sh
# ════════════════════════════════════════════════════════

set -e  # Exit on any error

RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m'

log() { echo -e "${CYAN}[VoiceIQ]${NC} $1"; }
ok()  { echo -e "${GREEN}[  OK  ]${NC} $1"; }
err() { echo -e "${RED}[ ERR  ]${NC} $1"; exit 1; }

APP_DIR="/opt/voiceiq"
WEB_DIR="/var/www/voiceiq"
REPO_DIR="$(pwd)"  # Run from cloned project root

# ── 1. System Update ──────────────────────────────────────
log "Updating system packages..."
apt-get update -qq && apt-get upgrade -y -qq
ok "System updated"

# ── 2. Install Dependencies ───────────────────────────────
log "Installing system dependencies..."
apt-get install -y -qq \
    python3 python3-pip python3-venv \
    nodejs npm \
    nginx \
    espeak-ng \
    ffmpeg \
    curl wget git unzip \
    build-essential
ok "System dependencies installed"

# ── 3. Install Whisper (Open Source STT) ─────────────────
log "Installing OpenAI Whisper (open source)..."
pip3 install openai-whisper --quiet
ok "Whisper installed"

# ── 4. Setup App Directory ────────────────────────────────
log "Setting up application directory..."
mkdir -p "$APP_DIR" "$WEB_DIR"

# Copy backend
cp -r "$REPO_DIR/backend/"* "$APP_DIR/backend/" 2>/dev/null || {
    mkdir -p "$APP_DIR/backend"
    cp -r "$REPO_DIR/backend/"* "$APP_DIR/backend/"
}

mkdir -p "$APP_DIR/backend"
cp -r backend/* "$APP_DIR/backend/"
ok "App directory ready"

# ── 5. Python Virtual Environment ────────────────────────
log "Creating Python virtual environment..."
python3 -m venv "$APP_DIR/venv"
"$APP_DIR/venv/bin/pip" install --upgrade pip -q
"$APP_DIR/venv/bin/pip" install -r "$APP_DIR/backend/requirements.txt" -q
ok "Python environment ready"

# ── 6. Build React Frontend ───────────────────────────────
log "Installing Node.js dependencies and building frontend..."
cd "$REPO_DIR/frontend"
npm install --silent
npm run build --silent
cp -r dist/* "$WEB_DIR/"
ok "Frontend built and deployed"

# ── 7. Configure Nginx ───────────────────────────────────
log "Configuring Nginx..."
cp "$REPO_DIR/nginx/voiceiq.conf" /etc/nginx/sites-available/voiceiq
ln -sf /etc/nginx/sites-available/voiceiq /etc/nginx/sites-enabled/voiceiq
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
ok "Nginx configured"

# ── 8. Setup Systemd Service ──────────────────────────────
log "Setting up systemd service..."
cp "$REPO_DIR/scripts/voiceiq.service" /etc/systemd/system/voiceiq.service
systemctl daemon-reload
systemctl enable voiceiq
systemctl start voiceiq
ok "Service started"

# ── 9. Get Public IP ──────────────────────────────────────
PUBLIC_IP=$(curl -s http://169.254.169.254/latest/meta-data/public-ipv4 2>/dev/null || echo "your-ec2-ip")

echo ""
echo -e "${GREEN}════════════════════════════════════════${NC}"
echo -e "${GREEN}  VoiceIQ Deployed Successfully! 🎉${NC}"
echo -e "${GREEN}════════════════════════════════════════${NC}"
echo ""
echo -e "  🌐 Frontend:  http://${PUBLIC_IP}"
echo -e "  🔧 API:       http://${PUBLIC_IP}/api"
echo -e "  ❤️  Health:   http://${PUBLIC_IP}/api/health"
echo ""
echo -e "  📋 Logs:      journalctl -u voiceiq -f"
echo -e "  🔄 Restart:   systemctl restart voiceiq"
echo -e "  📊 Status:    systemctl status voiceiq"
echo ""
echo -e "${CYAN}  ⚠️  EC2 Security Group: Allow port 80 (HTTP) and 22 (SSH)${NC}"
echo ""
