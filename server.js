const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// /sala/:id sem ?jogar=1 → lobby (para convidados entrarem)
// /sala/:id?jogar=1     → game.html (jogo em andamento)
app.get('/sala/:id', (req, res) => {
  if (req.query.jogar === '1') {
    res.sendFile(path.join(__dirname, 'public', 'game.html'));
  } else {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── Constantes ───────────────────────────────────────────────────────────────
const NAVIOS_CONFIG = [
  { id: 0, nome: 'Porta-aviões', tamanho: 5 },
  { id: 1, nome: 'Cruzador',     tamanho: 4 },
  { id: 2, nome: 'Destroyer',    tamanho: 3 },
  { id: 3, nome: 'Submarino',    tamanho: 3 },
  { id: 4, nome: 'Bote',         tamanho: 2 }
];

// ─── Game State ───────────────────────────────────────────────────────────────
const rooms = new Map();
// Room: {
//   id, players: [{ id, nome, board, navios, naviosAfundados, ready, disconnected }],
//   currentTurn, phase: 'waiting'|'placement'|'battle'|'finished',
//   _deleteTimer
// }

function gerarId() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function criarBoard() {
  return Array.from({ length: 100 }, () => ({ state: 'empty', shipIdx: null }));
}

function getCells({ linha, coluna, tamanho, horizontal }) {
  const cells = [];
  for (let i = 0; i < tamanho; i++) {
    const r = horizontal ? linha : linha + i;
    const c = horizontal ? coluna + i : coluna;
    if (r > 9 || c > 9 || r < 0 || c < 0) return null;
    cells.push(r * 10 + c);
  }
  return cells;
}

function validarNavios(navios) {
  const esperados = [2, 3, 3, 4, 5].sort().toString();
  const recebidos = navios.map(n => n.tamanho).sort((a, b) => a - b).toString();
  if (esperados !== recebidos) return { valido: false, erro: 'Navios inválidos' };
  const ocupadas = new Set();
  for (const navio of navios) {
    const cells = getCells(navio);
    if (!cells) return { valido: false, erro: 'Navio fora dos limites' };
    for (const cell of cells) {
      if (ocupadas.has(cell)) return { valido: false, erro: 'Navios sobrepostos' };
      ocupadas.add(cell);
    }
  }
  return { valido: true };
}

function aplicarNavios(board, navios) {
  for (let i = 0; i < navios.length; i++) {
    const cells = getCells(navios[i]);
    for (const idx of cells) board[idx] = { state: 'ship', shipIdx: i };
  }
}

function agendarDelecao(sala) {
  if (sala._deleteTimer) clearTimeout(sala._deleteTimer);
  sala._deleteTimer = setTimeout(() => {
    const conectados = sala.players.filter(p => !p.disconnected);
    if (conectados.length === 0) {
      rooms.delete(sala.id);
      console.log(`Sala ${sala.id} deletada por inatividade`);
      return;
    }
    if (sala.phase !== 'finished') {
      conectados.forEach(p => io.to(p.id).emit('oponente-saiu'));
    }
  }, 20000); // 20s de graça para reconexão
}

// ─── Socket.io ────────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`+ ${socket.id}`);

  // ── Criar sala (lobby) ────────────────────────────────────────────────────
  socket.on('criar-sala', ({ nome }) => {
    if (!nome?.trim()) return socket.emit('erro', { mensagem: 'Nome inválido' });
    const salaId = gerarId();
    const sala = {
      id: salaId,
      players: [{
        id: socket.id, nome: nome.trim().slice(0, 20),
        board: criarBoard(), navios: [], naviosAfundados: 0,
        ready: false, disconnected: false
      }],
      currentTurn: null, phase: 'waiting', _deleteTimer: null
    };
    rooms.set(salaId, sala);
    socket.join(salaId);
    socket.data.salaId = salaId;
    socket.data.nome = nome.trim();
    socket.emit('sala-criada', { salaId });
    console.log(`Sala criada: ${salaId} por ${nome.trim()}`);
  });

  // ── Entrar na sala (lobby ou reconexão do game.html) ──────────────────────
  socket.on('entrar-sala', ({ nome, salaId }) => {
    if (!nome?.trim()) return socket.emit('erro', { mensagem: 'Nome inválido' });
    const sala = rooms.get(salaId?.toUpperCase());
    if (!sala) return socket.emit('erro', { mensagem: 'Sala não encontrada' });

    // Reconexão: jogador já existia
    const existente = sala.players.find(p => p.nome === nome.trim());
    if (existente) {
      if (sala._deleteTimer) { clearTimeout(sala._deleteTimer); sala._deleteTimer = null; }
      existente.id = socket.id;
      existente.disconnected = false;
      socket.join(salaId);
      socket.data.salaId = salaId;
      socket.data.nome = nome.trim();

      const jogadorIdx = sala.players.indexOf(existente);
      socket.emit('reconectado', { phase: sala.phase, jogadorIdx, salaId });

      // Se ambos estão conectados e na fase placement, reenviar config
      const ambosConectados = sala.players.length === 2 && sala.players.every(p => !p.disconnected);
      if (ambosConectados && sala.phase === 'placement') {
        // Re-enviar para AMBOS (o que reconectou pode ter chegado antes do outro)
        io.to(salaId).emit('fase-posicionamento', { naviosConfig: NAVIOS_CONFIG });
        // Se o oponente já estava pronto, notificar o reconectado
        const oponente = sala.players.find(p => p.id !== socket.id);
        if (oponente?.ready) {
          socket.emit('oponente-pronto');
        }
        if (existente.ready) {
          io.to(oponente.id).emit('oponente-pronto');
        }
      }
      return;
    }

    // Novo jogador
    if (sala.players.length >= 2) return socket.emit('erro', { mensagem: 'Sala cheia' });

    const jogador = {
      id: socket.id, nome: nome.trim().slice(0, 20),
      board: criarBoard(), navios: [], naviosAfundados: 0,
      ready: false, disconnected: false
    };
    sala.players.push(jogador);
    socket.join(salaId);
    socket.data.salaId = salaId;
    socket.data.nome = nome.trim();

    const oponente = sala.players[0];
    socket.emit('sala-entrou', { salaId, jogadorIdx: 1, oponenteNome: oponente.nome });
    io.to(oponente.id).emit('oponente-conectou', { nome: jogador.nome });

    sala.phase = 'placement';
    io.to(salaId).emit('fase-posicionamento', { naviosConfig: NAVIOS_CONFIG });
    console.log(`${nome.trim()} entrou na sala ${salaId}`);
  });

  // ── Posicionar navios ─────────────────────────────────────────────────────
  socket.on('posicionar-navios', ({ navios }) => {
    const salaId = socket.data.salaId;
    const sala = rooms.get(salaId);
    if (!sala || sala.phase !== 'placement') return;
    const jogador = sala.players.find(p => p.id === socket.id);
    if (!jogador || jogador.ready) return;

    const { valido, erro } = validarNavios(navios);
    if (!valido) return socket.emit('erro', { mensagem: erro });

    jogador.board = criarBoard();
    jogador.navios = navios;
    aplicarNavios(jogador.board, navios);
    jogador.ready = true;

    const oponente = sala.players.find(p => p.id !== socket.id);
    if (oponente) io.to(oponente.id).emit('oponente-pronto');

    if (sala.players.length === 2 && sala.players.every(p => p.ready)) {
      const primeiro = sala.players[Math.floor(Math.random() * 2)];
      sala.currentTurn = primeiro.id;
      sala.phase = 'battle';
      io.to(salaId).emit('jogo-iniciado', { primeiroNome: primeiro.nome, primeiroId: primeiro.id });
      io.to(primeiro.id).emit('sua-vez');
    }
  });

  // ── Atacar ────────────────────────────────────────────────────────────────
  socket.on('atacar', ({ linha, coluna }) => {
    const salaId = socket.data.salaId;
    const sala = rooms.get(salaId);
    if (!sala || sala.phase !== 'battle') return;
    if (sala.currentTurn !== socket.id) return socket.emit('erro', { mensagem: 'Não é sua vez' });
    if (linha < 0 || linha > 9 || coluna < 0 || coluna > 9) return;

    const atacante = sala.players.find(p => p.id === socket.id);
    const oponente = sala.players.find(p => p.id !== socket.id);
    if (!atacante || !oponente) return;

    const idx = linha * 10 + coluna;
    const celula = oponente.board[idx];
    if (celula.state === 'hit' || celula.state === 'miss') {
      return socket.emit('erro', { mensagem: 'Célula já atacada' });
    }

    let resultado, afundou = false, navioCells = null, vitoria = false;

    if (celula.state === 'ship') {
      celula.state = 'hit';
      resultado = 'acerto';
      const shipIdx = celula.shipIdx;
      const navioAkela = oponente.navios[shipIdx];
      const allCells = getCells(navioAkela);
      afundou = allCells.every(i => oponente.board[i].state === 'hit');
      if (afundou) {
        oponente.naviosAfundados++;
        navioCells = allCells;
        navioCells._navioId = shipIdx; // attach for client
        vitoria = oponente.naviosAfundados >= oponente.navios.length;
      }
    } else {
      celula.state = 'miss';
      resultado = 'agua';
    }

    io.to(salaId).emit('resultado-ataque', {
      atacanteId: socket.id,
      linha, coluna, resultado, afundou,
      navioCells: afundou ? navioCells : null,
      navioAfundadoId: afundou ? navioCells._navioId : null,
      vitoria
    });

    if (vitoria) {
      sala.phase = 'finished';
      io.to(salaId).emit('fim-de-jogo', { vencedorNome: atacante.nome, vencedorId: socket.id });
    } else if (resultado === 'agua') {
      sala.currentTurn = oponente.id;
      io.to(oponente.id).emit('sua-vez');
    } else {
      // Acerto → mesma pessoa ataca de novo
      io.to(socket.id).emit('sua-vez');
    }
  });

  // ── Desconexão ────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log(`- ${socket.id}`);
    const salaId = socket.data.salaId;
    const sala = rooms.get(salaId);
    if (!sala) return;
    const jogador = sala.players.find(p => p.id === socket.id);
    if (jogador) jogador.disconnected = true;
    agendarDelecao(sala);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n⚓ Batalha Naval → http://localhost:${PORT}\n`);
});
