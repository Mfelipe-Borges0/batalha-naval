// ─── URL / Sessão ─────────────────────────────────────────────────────────────
const salaId = (() => {
  const m = window.location.pathname.match(/^\/sala\/([A-Z0-9]+)$/i);
  return m ? m[1].toUpperCase() : null;
})();

const jogar = new URLSearchParams(window.location.search).get('jogar') === '1';

if (!salaId || !jogar) {
  // Sem sala ou sem flag jogar → redirecionar para lobby desta sala (ou home)
  window.location.href = salaId ? `/sala/${salaId}` : '/';
}

const meuNome        = sessionStorage.getItem('batalha_nome')        || 'Jogador';
let   oponenteNome   = sessionStorage.getItem('batalha_oponenteNome') || 'Oponente';
const ehCriador      = sessionStorage.getItem('batalha_criador')      === 'true';

// ─── Socket ───────────────────────────────────────────────────────────────────
const socket = io();

// ─── Estado ───────────────────────────────────────────────────────────────────
let minhaVez      = false;
let naviosConfig  = [];
let placer        = null;
let tabPos        = null;   // Tabuleiro de posicionamento
let meuTab        = null;   // Tabuleiro de batalha (meu)
let opTab         = null;   // Tabuleiro de batalha (oponente)
let naviosPosCopy = [];     // Cópia dos navios posicionados

// ─── Helpers de UI ────────────────────────────────────────────────────────────
function $id(id) { return document.getElementById(id); }

function atualizarStatus(msg, pulsar = true) {
  const el = $id('bat-status');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('pulsar', pulsar);
}

function adicionarLog(texto, tipo) {
  const log = $id('log-ataque');
  if (!log) return;
  const item = document.createElement('div');
  item.className = `log-item ${tipo}`;
  item.textContent = texto;
  log.insertBefore(item, log.firstChild);
  while (log.children.length > 25) log.removeChild(log.lastChild);
}

function coordLabel(linha, col) {
  return `${'ABCDEFGHIJ'[col]}${linha + 1}`;
}

// ─── Posicionamento ───────────────────────────────────────────────────────────
function mostrarPosicionamento() {
  $id('tela-aguardando-jogo')?.classList.add('hidden');
  $id('tela-posicionamento').classList.remove('hidden');
  $id('pos-sala-id').textContent = salaId;
  $id('pos-vs').textContent = `${meuNome} vs ${oponenteNome}`;

  tabPos = new Tabuleiro('tabuleiro-posicionamento', { atacavel: false });
  placer = new ShipPlacer(tabPos);
}

function configurarNaviosUI(config) {
  naviosConfig = config;
  placer.setConfig(config);
  renderListaNavios(config);
  atualizarPainelNavio(config[0]);
}

function renderListaNavios(config) {
  const lista = $id('lista-navios');
  lista.innerHTML = '';
  config.forEach((navio, i) => {
    const item = document.createElement('div');
    item.className = `lista-navios-item${i === 0 ? ' atual' : ''}`;
    item.id = `navio-item-${navio.id}`;

    const mini = document.createElement('div');
    mini.className = 'navio-mini';
    for (let j = 0; j < navio.tamanho; j++) {
      const cel = document.createElement('div'); cel.className = 'navio-mini-cel'; mini.appendChild(cel);
    }
    const nome = document.createElement('span');
    nome.textContent = `${navio.nome} (${navio.tamanho})`;
    nome.style.fontSize = '0.82rem';
    item.appendChild(mini); item.appendChild(nome);
    lista.appendChild(item);
  });
}

function atualizarPainelNavio(navioAtual) {
  const posStatus = $id('pos-status');
  if (!posStatus) return;
  if (navioAtual) {
    posStatus.textContent = `Posicione: ${navioAtual.nome} (${navioAtual.tamanho} células)`;
  } else {
    posStatus.textContent = '✓ Pronto para batalhar!';
  }
}

document.addEventListener('navio-colocado', (e) => {
  const { navio, proximo, completo } = e.detail;
  $id(`navio-item-${navio.id}`)?.classList.replace('atual', 'colocado') ||
  $id(`navio-item-${navio.id}`)?.classList.add('colocado');
  if (proximo) $id(`navio-item-${proximo.id}`)?.classList.add('atual');
  $id('btn-desfazer').disabled = false;
  atualizarPainelNavio(proximo);
  if (completo) {
    $id('btn-pronto').disabled = false;
    $id('pos-status').classList.remove('pulsar');
  }
});

document.addEventListener('navio-desfeito', (e) => {
  if (placer?._todaConfig) {
    placer._todaConfig.forEach((n, i) => {
      const item = $id(`navio-item-${n.id}`);
      if (!item) return;
      item.classList.remove('atual', 'colocado');
      if (i < placer.naviosColocados.length) item.classList.add('colocado');
      else if (i === placer.naviosColocados.length) item.classList.add('atual');
    });
  }
  atualizarPainelNavio(e.detail.navioAtual);
  $id('btn-pronto').disabled = true;
  $id('pos-status').classList.add('pulsar');
  if (placer?.naviosColocados.length === 0) $id('btn-desfazer').disabled = true;
});

document.addEventListener('navio-girado', (e) => {
  $id('icone-orientacao').textContent = e.detail.horizontal ? '↔' : '↕';
});

$id('btn-girar')?.addEventListener('click', () => placer?.girar());
$id('btn-desfazer')?.addEventListener('click', () => placer?.desfazerUltimo());

$id('btn-pronto')?.addEventListener('click', () => {
  if (!placer?.completo()) return;
  naviosPosCopy = placer.naviosColocados.map(n => ({ ...n }));
  const layout = placer.getLayout();
  socket.emit('posicionar-navios', { navios: layout });
  $id('btn-pronto').disabled = true;
  $id('btn-pronto').textContent = '⏳ Aguardando...';
  $id('btn-girar').disabled = true;
  $id('btn-desfazer').disabled = true;
  $id('pos-status').textContent = `Aguardando ${oponenteNome}...`;
  $id('pos-status').classList.add('pulsar');
});

// ─── Batalha ──────────────────────────────────────────────────────────────────
function iniciarBatalha(primeiroId) {
  placer?.destruir();
  $id('tela-posicionamento').classList.add('hidden');
  $id('tela-batalha').classList.remove('hidden');
  $id('bat-sala-id').textContent = salaId;
  $id('bat-vs').textContent = `${meuNome} vs ${oponenteNome}`;

  meuTab = new Tabuleiro('meu-tabuleiro',         { atacavel: false });
  opTab  = new Tabuleiro('tabuleiro-oponente',    { atacavel: true });

  // Renderizar meus navios no tabuleiro de batalha
  naviosPosCopy.forEach(n => meuTab.marcarNavio(n.cells, n.id));

  criarBadges('meus-navios-badges',       naviosConfig);
  criarBadges('navios-oponente-badges',   naviosConfig);

  opTab.onClique = ({ linha, col }) => {
    if (!minhaVez) return;
    minhaVez = false;
    opTab.bloquear();
    socket.emit('atacar', { linha, coluna: col });
    atualizarStatus('Atacando...');
  };

  minhaVez = primeiroId === socket.id;
  if (minhaVez) {
    opTab.desbloquear();
    atualizarStatus('Sua vez! Ataque o inimigo.');
  } else {
    atualizarStatus(`Vez de ${oponenteNome}...`);
  }
}

function criarBadges(containerId, config) {
  const container = $id(containerId);
  if (!container) return;
  container.innerHTML = '';
  config.forEach(navio => {
    const badge = document.createElement('div');
    badge.className = 'navio-badge';
    badge.id = `badge-${containerId}-${navio.id}`;
    for (let i = 0; i < navio.tamanho; i++) {
      const cel = document.createElement('div'); cel.className = 'navio-badge-cel'; badge.appendChild(cel);
    }
    container.appendChild(badge);
  });
}

function afundarBadge(containerId, navioId) {
  $id(`badge-${containerId}-${navioId}`)?.classList.add('afundado');
}

// ─── Aguardando Oponente (criador) ────────────────────────────────────────────
function mostrarAguardando() {
  const overlay = $id('tela-aguardando-jogo');
  overlay?.classList.remove('hidden');
  const link = `${window.location.origin}/sala/${salaId}`;
  const linkEl = $id('link-sala-jogo');
  if (linkEl) linkEl.textContent = link;

  $id('btn-copiar-jogo')?.addEventListener('click', () => {
    navigator.clipboard.writeText(link).then(() => {
      const msg = $id('copiado-msg-jogo');
      if (!msg) return;
      msg.classList.remove('hidden');
      setTimeout(() => msg.classList.add('hidden'), 2500);
    });
  });
}

// ─── Eventos Socket ───────────────────────────────────────────────────────────
socket.on('connect', () => {
  // Sempre tentar reconectar ao entrar em game.html
  // O servidor vai identificar se é reconexão ou novo jogador
  socket.emit('entrar-sala', { nome: meuNome, salaId });
});

socket.on('reconectado', ({ phase, jogadorIdx, salaId: id }) => {
  // Reconexão bem-sucedida
  if (phase === 'waiting' || phase === 'placement') {
    // Mostrar tela de espera enquanto ambos não estão conectados
    mostrarAguardando();
    // fase-posicionamento chegará quando ambos estiverem conectados
  }
  // battle/finished serão tratados por eventos subsequentes
});

socket.on('sala-entrou', ({ salaId: id, jogadorIdx, oponenteNome: opNome }) => {
  // Isso só ocorre para novos jogadores (não reconexão)
  // Mas aqui no game.html, isso não deveria acontecer normalmente
  oponenteNome = opNome;
  sessionStorage.setItem('batalha_oponenteNome', opNome);
});

socket.on('oponente-conectou', ({ nome }) => {
  oponenteNome = nome;
  sessionStorage.setItem('batalha_oponenteNome', nome);
  // fase-posicionamento virá logo depois
});

socket.on('fase-posicionamento', ({ naviosConfig: config }) => {
  $id('tela-aguardando-jogo')?.classList.add('hidden');
  if (!tabPos) mostrarPosicionamento();
  configurarNaviosUI(config);
});

socket.on('oponente-pronto', () => {
  $id('pos-oponente-status')?.classList.remove('hidden');
});

socket.on('jogo-iniciado', ({ primeiroNome, primeiroId }) => {
  iniciarBatalha(primeiroId);
  adicionarLog(`${primeiroNome} ataca primeiro!`, 'agua');
});

socket.on('resultado-ataque', ({ atacanteId, linha, coluna, resultado, afundou, navioCells, navioAfundadoId, vitoria }) => {
  const fui_eu = atacanteId === socket.id;
  const coord = coordLabel(linha, coluna);

  if (fui_eu) {
    opTab?.marcarResultado(linha, coluna, resultado);
    if (afundou && navioCells) {
      opTab?.revelarAfundado(navioCells);
      if (navioAfundadoId !== null && navioAfundadoId !== undefined) {
        afundarBadge('navios-oponente-badges', navioAfundadoId);
      }
    }
    adicionarLog(
      afundou ? `⚡ Você afundou um navio em ${coord}!` :
      resultado === 'acerto' ? `🔥 Acerto em ${coord}!` : `💧 Água em ${coord}.`,
      afundou ? 'afundou' : resultado
    );
  } else {
    meuTab?.marcarResultado(linha, coluna, resultado);
    if (afundou && navioCells) {
      meuTab?.revelarAfundado(navioCells);
      if (navioAfundadoId !== null && navioAfundadoId !== undefined) {
        afundarBadge('meus-navios-badges', navioAfundadoId);
      }
    }
    adicionarLog(
      afundou ? `💀 ${oponenteNome} afundou seu navio em ${coord}!` :
      resultado === 'acerto' ? `💥 ${oponenteNome} acertou ${coord}!` : `💧 ${oponenteNome} errou em ${coord}.`,
      afundou ? 'afundou' : resultado
    );
  }
});

socket.on('sua-vez', () => {
  minhaVez = true;
  opTab?.desbloquear();
  atualizarStatus('⚔️ Sua vez! Ataque o inimigo.');
});

socket.on('fim-de-jogo', ({ vencedorNome, vencedorId }) => {
  const venceu = vencedorId === socket.id;
  $id('fim-icone').textContent = venceu ? '🏆' : '💀';
  $id('fim-titulo').textContent = venceu ? 'VITÓRIA!' : 'DERROTA!';
  $id('fim-descricao').textContent = venceu
    ? `Você destruiu toda a frota de ${oponenteNome}!`
    : `${vencedorNome} destruiu sua frota completamente.`;
  $id('overlay-fim').classList.remove('hidden');
});

socket.on('oponente-saiu', () => {
  $id('overlay-oponente-saiu').classList.remove('hidden');
});

socket.on('erro', ({ mensagem }) => {
  console.warn('[servidor]', mensagem);
  // Se erro na conexão inicial, voltar ao lobby
  if (mensagem === 'Sala não encontrada') {
    alert('Sala não encontrada. Voltando ao início.');
    window.location.href = '/';
  }
});

// ─── Kickoff (via socket 'connect' event acima) ───────────────────────────────
// Criador: enquanto aguarda oponente nesta tela, mostrar link de espera
if (ehCriador) {
  // Vamos mostrar a tela de espera imediatamente enquanto socket conecta
  mostrarAguardando();
}
