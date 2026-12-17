# Starts everything for the demos:
#   - demo booking system + owner dashboard  -> http://127.0.0.1:3001/
#   - separate n8n instance for the business -> http://localhost:5690/
# Ollama must be running (it normally starts with Windows).
$root = $PSScriptRoot
$env:N8N_USER_FOLDER = Join-Path $root "n8n-data"
$env:N8N_PORT = "5690"

Start-Process node -ArgumentList "booking-api.js" -WorkingDirectory (Join-Path $root "demo-booking") -WindowStyle Minimized
Write-Host "Booking dashboard: http://127.0.0.1:3001/"
Write-Host "n8n editor:        http://localhost:5690/"
Write-Host "Demo chat page:    http://localhost:5690/webhook/5f0c9a52-7d1e-4b8a-9c3f-2e6d1a7b8c90/chat"
n8n start
