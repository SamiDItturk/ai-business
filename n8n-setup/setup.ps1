# One-time setup: imports the demo workflows into a SEPARATE n8n instance
# (data in ai-business\n8n-data, port 5690), so it never touches your other n8n.
$root = Split-Path $PSScriptRoot -Parent
$env:N8N_USER_FOLDER = Join-Path $root "n8n-data"
$env:N8N_PORT = "5690"
New-Item -ItemType Directory -Force $env:N8N_USER_FOLDER | Out-Null

n8n import:credentials --input="$PSScriptRoot\credentials.json"
Get-ChildItem $root -Filter workflow.json -Recurse | ForEach-Object {
    n8n import:workflow --input="$($_.FullName)"
}
# Publish (activate) every imported workflow so chat pages / triggers go live.
n8n list:workflow --onlyId | ForEach-Object { if ($_ -match '^\w{16}$') { n8n publish:workflow --id=$_ } }
n8n list:workflow
