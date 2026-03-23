const socket = io();

const salaId = extrairSalaIdDaUrl();
const telaInicial = document.getElementById('tela-inicial');
const telaAguardando = document.getElementById('tela-aguardando');
const telaEntrar = document.getElementById('tela-entrar');
const msgErro = document.getElementById('msg-erro');

function extrairSalaIdDaUrl() {
  const match = window.location.pathname.match(/^\/sala\/([A-Z0-9]+)$/i);
  return match ? match[1].toUpperCase() : null;
}

function mostrarErro(msg) {
  msgErro.textContent = msg;
  msgErro.classList.remove('hidden');
  setTimeout(() => msgErro.classList.add('hidden'), 4000);
}

function getNome(inputId) {
  const val = document.getElementById(inputId).value.trim();
  if (!val) { mostrarErro('Digite seu nome de guerra!'); return null; }
  return val;
}

// ─── Determinar tela inicial ──────────────────────────────────────────────────
if (salaId) {
  telaInicial.classList.add('hidden');
  telaEntrar.classList.remove('hidden');
} else {
  telaInicial.classList.remove('hidden');
}

// ─── Criar Sala ───────────────────────────────────────────────────────────────
document.getElementById('btn-criar')?.addEventListener('click', () => {
  const nome = getNome('nome');
  if (!nome) return;
  socket.emit('criar-sala', { nome });
});

document.getElementById('nome')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btn-criar')?.click();
});

// ─── Entrar na Sala ───────────────────────────────────────────────────────────
document.getElementById('btn-entrar')?.addEventListener('click', () => {
  const nome = getNome('nome-entrar');
  if (!nome) return;
  socket.emit('entrar-sala', { nome, salaId });
});

document.getElementById('nome-entrar')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btn-entrar')?.click();
});

// ─── Copiar Link ──────────────────────────────────────────────────────────────
document.getElementById('btn-copiar')?.addEventListener('click', () => {
  const link = document.getElementById('link-sala').textContent;
  navigator.clipboard.writeText(link).then(() => {
    const msg = document.getElementById('copiado-msg');
    msg.classList.remove('hidden');
    setTimeout(() => msg.classList.add('hidden'), 2500);
  });
});

// ─── Eventos Socket ───────────────────────────────────────────────────────────
socket.on('sala-criada', ({ salaId: id }) => {
  const link = `${window.location.origin}/sala/${id}`;
  document.getElementById('link-sala').textContent = link;
  telaInicial.classList.add('hidden');
  telaAguardando.classList.remove('hidden');

  // Armazenar para uso no game.html
  sessionStorage.setItem('batalha_salaId', id);
  sessionStorage.setItem('batalha_nome', document.getElementById('nome').value.trim());
  sessionStorage.setItem('batalha_jogadorIdx', '0');
  sessionStorage.setItem('batalha_criador', 'true');
});

socket.on('oponente-conectou', ({ nome }) => {
  // Oponente chegou → ir para o jogo (criador segue junto)
  sessionStorage.setItem('batalha_oponenteNome', nome);
  const id = sessionStorage.getItem('batalha_salaId');
  window.location.href = `/sala/${id}?jogar=1`;
});

socket.on('sala-entrou', ({ salaId: id, jogadorIdx, oponenteNome }) => {
  sessionStorage.setItem('batalha_salaId', id);
  sessionStorage.setItem('batalha_nome', document.getElementById('nome-entrar').value.trim());
  sessionStorage.setItem('batalha_jogadorIdx', String(jogadorIdx));
  sessionStorage.setItem('batalha_oponenteNome', oponenteNome);
  sessionStorage.setItem('batalha_criador', 'false');
  window.location.href = `/sala/${id}?jogar=1`;
});

socket.on('erro', ({ mensagem }) => {
  mostrarErro(mensagem);
});
