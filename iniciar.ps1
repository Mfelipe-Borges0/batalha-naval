$node = "C:\Program Files\nodejs\node.exe"
$npx  = "C:\Program Files\nodejs\node_modules\npm\bin\npx-cli.js"
$jogo = "C:\Users\mffb1\batalha-naval\server.js"

Write-Host "Iniciando servidor do jogo..." -ForegroundColor Cyan
$servidor = Start-Process -FilePath $node -ArgumentList $jogo -PassThru -WindowStyle Minimized
Start-Sleep -Seconds 3

$ok = Test-NetConnection -ComputerName localhost -Port 3000 -InformationLevel Quiet
if (-not $ok) {
    Write-Host "ERRO: servidor nao subiu!" -ForegroundColor Red
    exit 1
}
Write-Host "Servidor rodando em http://localhost:3000" -ForegroundColor Green

Write-Host "Iniciando tunel publico..." -ForegroundColor Cyan
& $node $npx --yes localtunnel --port 3000
