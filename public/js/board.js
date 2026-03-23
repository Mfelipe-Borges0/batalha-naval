class Tabuleiro {
  constructor(elementId, opcoes = {}) {
    this.el = document.getElementById(elementId);
    this.atacavel = opcoes.atacavel || false;
    this.cells = [];
    this.onClique = null;
    this._bloqueado = true;
    this._inicializar();
  }

  _inicializar() {
    this.el.innerHTML = '';
    // Labels de colunas (A-J)
    const colunas = ['', 'A','B','C','D','E','F','G','H','I','J'];
    colunas.forEach(letra => {
      const lbl = document.createElement('div');
      lbl.className = 'label-col';
      lbl.textContent = letra;
      this.el.appendChild(lbl);
    });

    for (let linha = 0; linha < 10; linha++) {
      // Label de linha (1-10)
      const lblLinha = document.createElement('div');
      lblLinha.className = 'label-row';
      lblLinha.textContent = linha + 1;
      this.el.appendChild(lblLinha);

      for (let col = 0; col < 10; col++) {
        const idx = linha * 10 + col;
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.idx = idx;
        cell.dataset.linha = linha;
        cell.dataset.col = col;

        if (this.atacavel) {
          cell.addEventListener('click', () => this._handleClique(linha, col, cell));
          cell.addEventListener('mouseenter', () => this._handleHover(linha, col));
          cell.addEventListener('mouseleave', () => this._handleHoverOut());
        }

        this.el.appendChild(cell);
        this.cells[idx] = cell;
      }
    }
  }

  _handleClique(linha, col, cell) {
    if (this._bloqueado) return;
    const estado = cell.dataset.estado;
    if (estado === 'hit' || estado === 'miss') return;
    if (this.onClique) this.onClique({ linha, col });
  }

  _handleHover(linha, col) {
    if (this._bloqueado) return;
    const idx = linha * 10 + col;
    const cell = this.cells[idx];
    if (cell && !cell.dataset.estado) {
      cell.classList.add('hover-mira');
    }
  }

  _handleHoverOut() {
    this.cells.forEach(c => c.classList.remove('hover-mira'));
  }

  desbloquear() { this._bloqueado = false; this.el.classList.add('ativo'); }
  bloquear()    { this._bloqueado = true;  this.el.classList.remove('ativo'); }

  marcarNavio(cellIndexes, navioId) {
    cellIndexes.forEach(idx => {
      const cell = this.cells[idx];
      if (cell) {
        cell.classList.add('navio');
        cell.dataset.estado = 'navio';
        cell.dataset.navioId = navioId;
      }
    });
  }

  limparPreview() {
    this.cells.forEach(c => {
      c.classList.remove('preview-ok', 'preview-erro');
    });
  }

  mostrarPreview(cellIndexes, valido) {
    this.limparPreview();
    if (!cellIndexes) return;
    const cls = valido ? 'preview-ok' : 'preview-erro';
    cellIndexes.forEach(idx => {
      if (this.cells[idx]) this.cells[idx].classList.add(cls);
    });
  }

  marcarResultado(linha, col, resultado) {
    const idx = linha * 10 + col;
    const cell = this.cells[idx];
    if (!cell) return;

    cell.classList.remove('navio');
    if (resultado === 'acerto') {
      cell.dataset.estado = 'hit';
      cell.classList.add('hit');
      this._animacaoExplosao(cell);
    } else {
      cell.dataset.estado = 'miss';
      cell.classList.add('miss');
      this._animacaoAgua(cell);
    }
  }

  revelarAfundado(cellIndexes) {
    cellIndexes.forEach((idx, i) => {
      const cell = this.cells[idx];
      if (!cell) return;
      setTimeout(() => {
        cell.classList.remove('hit', 'navio');
        cell.classList.add('afundado');
        cell.dataset.estado = 'afundado';
      }, i * 60);
    });
    // Shake na última célula
    setTimeout(() => {
      cellIndexes.forEach(idx => {
        const cell = this.cells[idx];
        if (cell) {
          cell.classList.add('tremor');
          setTimeout(() => cell.classList.remove('tremor'), 500);
        }
      });
    }, cellIndexes.length * 60 + 50);
  }

  _animacaoExplosao(cell) {
    cell.classList.add('explodindo');
    setTimeout(() => cell.classList.remove('explodindo'), 500);
    this._criarParticula(cell);
  }

  _animacaoAgua(cell) {
    cell.classList.add('splash');
    setTimeout(() => cell.classList.remove('splash'), 600);
  }

  _criarParticula(cell) {
    const rect = cell.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    for (let i = 0; i < 6; i++) {
      const p = document.createElement('div');
      p.className = 'particula';
      const angulo = (i / 6) * 360;
      const raio = 20 + Math.random() * 20;
      p.style.setProperty('--x', `${Math.cos(angulo * Math.PI / 180) * raio}px`);
      p.style.setProperty('--y', `${Math.sin(angulo * Math.PI / 180) * raio}px`);
      p.style.left = `${cx}px`;
      p.style.top = `${cy}px`;
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 600);
    }
  }

  resetar() {
    this.cells.forEach(cell => {
      cell.className = 'cell';
      cell.dataset.estado = '';
      cell.dataset.navioId = '';
    });
    this._bloqueado = true;
    this.el.classList.remove('ativo');
  }
}
