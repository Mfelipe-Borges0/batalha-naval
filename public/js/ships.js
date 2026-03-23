class ShipPlacer {
  constructor(tabuleiro) {
    this.tabuleiro = tabuleiro;
    this.horizontal = true;
    this.naviosColocados = []; // { id, nome, tamanho, linha, coluna, horizontal, cells }
    this.ocupadas = new Set();
    this.navioAtualIdx = 0;

    this._bindTeclado = this._bindTeclado.bind(this);
    document.addEventListener('keydown', this._bindTeclado);

    this._bindMouseTabuleiro();
  }

  _bindTeclado(e) {
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      this.girar();
    }
  }

  _bindMouseTabuleiro() {
    const el = this.tabuleiro.el;
    el.addEventListener('mouseover', (e) => {
      const cell = e.target.closest('.cell');
      if (!cell || this.completo()) return;
      const linha = parseInt(cell.dataset.linha);
      const col = parseInt(cell.dataset.col);
      this._mostrarPreview(linha, col);
    });
    el.addEventListener('mouseleave', () => {
      this.tabuleiro.limparPreview();
    });
    el.addEventListener('click', (e) => {
      const cell = e.target.closest('.cell');
      if (!cell || this.completo()) return;
      const linha = parseInt(cell.dataset.linha);
      const col = parseInt(cell.dataset.col);
      this._tentarColocar(linha, col);
    });
  }

  _getNavioAtual(config) {
    if (this.navioAtualIdx >= config.length) return null;
    return config[this.navioAtualIdx];
  }

  _calcularCells(linha, col, tamanho, horizontal) {
    const cells = [];
    for (let i = 0; i < tamanho; i++) {
      const r = horizontal ? linha : linha + i;
      const c = horizontal ? col + i : col;
      if (r > 9 || c > 9 || r < 0 || c < 0) return null;
      cells.push(r * 10 + c);
    }
    return cells;
  }

  _validarCells(cells) {
    if (!cells) return false;
    return cells.every(idx => !this.ocupadas.has(idx));
  }

  _mostrarPreview(linha, col) {
    if (!this._configAtual) return;
    const tamanho = this._configAtual.tamanho;
    const cells = this._calcularCells(linha, col, tamanho, this.horizontal);
    const valido = this._validarCells(cells);
    this.tabuleiro.mostrarPreview(cells, valido);
  }

  setConfig(config) {
    this._todaConfig = config;
    this._configAtual = config[this.navioAtualIdx] || null;
  }

  getConfigAtual() {
    return this._configAtual;
  }

  girar() {
    this.horizontal = !this.horizontal;
    // Dispatch evento para atualizar UI
    document.dispatchEvent(new CustomEvent('navio-girado', { detail: { horizontal: this.horizontal } }));
  }

  _tentarColocar(linha, col) {
    if (!this._configAtual) return;
    const tamanho = this._configAtual.tamanho;
    const cells = this._calcularCells(linha, col, tamanho, this.horizontal);
    if (!this._validarCells(cells)) {
      // Feedback visual de erro
      this.tabuleiro.mostrarPreview(cells, false);
      setTimeout(() => this.tabuleiro.limparPreview(), 300);
      return;
    }

    // Colocar navio
    const navio = {
      id: this._configAtual.id,
      nome: this._configAtual.nome,
      tamanho,
      linha,
      coluna: col,
      horizontal: this.horizontal,
      cells
    };
    this.naviosColocados.push(navio);
    cells.forEach(idx => this.ocupadas.add(idx));
    this.tabuleiro.marcarNavio(cells, navio.id);
    this.tabuleiro.limparPreview();

    this.navioAtualIdx++;
    this._configAtual = this._todaConfig?.[this.navioAtualIdx] || null;

    document.dispatchEvent(new CustomEvent('navio-colocado', {
      detail: { navio, proximo: this._configAtual, completo: this.completo() }
    }));
  }

  desfazerUltimo() {
    if (this.naviosColocados.length === 0) return;
    const ultimo = this.naviosColocados.pop();
    ultimo.cells.forEach(idx => {
      this.ocupadas.delete(idx);
      const cell = this.tabuleiro.cells[idx];
      if (cell) {
        cell.classList.remove('navio');
        cell.dataset.estado = '';
        cell.dataset.navioId = '';
      }
    });
    this.navioAtualIdx--;
    this._configAtual = this._todaConfig?.[this.navioAtualIdx] || null;
    document.dispatchEvent(new CustomEvent('navio-desfeito', {
      detail: { navioAtual: this._configAtual }
    }));
  }

  completo() {
    return this._todaConfig && this.naviosColocados.length >= this._todaConfig.length;
  }

  getLayout() {
    return this.naviosColocados.map(n => ({
      id: n.id,
      tamanho: n.tamanho,
      linha: n.linha,
      coluna: n.coluna,
      horizontal: n.horizontal
    }));
  }

  destruir() {
    document.removeEventListener('keydown', this._bindTeclado);
  }
}
