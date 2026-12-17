# After editing a workflow.json: stop n8n first, then run this to re-import + publish all demos.
$root = Split-Path $PSScriptRoot -Parent
$env:N8N_USER_FOLDER = Join-Path $root "n8n-data"
Get-ChildItem $root -Filter workflow.json -Recurse | ForEach-Object {
    n8n import:workflow --input="$($_.FullName)" 2>&1 | Select-Object -Last 1
    $id = (Get-Content $_.FullName -Raw -Encoding utf8 | ConvertFrom-Json).id
    n8n publish:workflow --id=$id 2>&1 | Select-Object -Last 1
}
