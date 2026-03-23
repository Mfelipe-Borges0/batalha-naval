@echo off
title Batalha Naval
echo.
echo  *** BATALHA NAVAL - INICIANDO ***
echo.

:: Matar processos antigos
taskkill /F /IM node.exe >nul 2>&1
taskkill /F /IM cloudflared.exe >nul 2>&1
timeout /t 2 >nul

:: Iniciar servidor Node.js em janela separada minimizada
echo  [1/2] Iniciando servidor...
start /min "Servidor" "C:\Program Files\nodejs\node.exe" "C:\Users\mffb1\batalha-naval\server.js"
timeout /t 3 >nul

:: Iniciar tunel Cloudflare e mostrar o link
echo  [2/2] Criando tunel publico...
echo.
echo  Aguarde o link aparecer abaixo:
echo  =====================================================
"C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:3000 2>&1 | findstr /i "trycloudflare.com"
echo  =====================================================
echo.
echo  Use o link acima para jogar com amigos!
pause
