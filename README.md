# بوابة طلاب جامعة الزيتونة (ZU Portal)
Node 22+ (uses built-in node:sqlite). One dependency: qrcode-generator.
Run: npm install && PORT=3000 DATA_DIR=./data node server.mjs
First start seeds admin@zu.local and writes the password to data/admin-initial-password.txt (or set ADMIN_PASSWORD).
Optional env: TG_TOKEN + TG_CHAT (Telegram notifications), SECURE=1 (Secure cookie, behind HTTPS).
Put behind HTTPS reverse proxy (Caddy/nginx); pass X-Forwarded-For for rate limiting.
