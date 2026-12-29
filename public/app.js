// Front do app de gastos — JS puro, sem build.
const $app = document.getElementById('app');

const CATS_GASTO = {
  'Alimentação': '#E8590C', 'iFood': '#C92A2A', 'Mercado': '#2F9E44', 'Transporte': '#1C7ED6', 'Gasolina': '#8D6E63',
  'Mensalidades': '#4C6EF5', 'Lazer': '#7048E8', 'Assinaturas': '#F59F00', 'Saúde': '#E64980', 'Casa': '#0C8599',
  'Compras': '#9C36B5', 'Investimento': '#1C5FD1', 'Outros': '#868E96',
};
// Categorias que se repetem todo mês (tela de recorrentes). Investimento tem aba própria.
const RECORRENTES = ['iFood', 'Mensalidades', 'Gasolina', 'Assinaturas'];
const ehRecorrente = (cat) => RECORRENTES.includes(cat);
const CATS_ENTRADA = { 'Salário': '#1A7F4B', 'Freela': '#0C8599', 'Outros': '#868E96' };
const COR_INVEST = '#1C5FD1';
const FORMAS_GASTO = [['credito', 'Crédito'], ['debito', 'Débito'], ['pix', 'Pix']];
const FORMAS_ENTRADA = [['pix', 'Pix'], ['transferencia', 'Transferência'], ['dinheiro', 'Dinheiro']];
const NOME_FORMA = { credito: 'Crédito', debito: 'Débito', pix: 'Pix', transferencia: 'Transferência', dinheiro: 'Dinheiro' };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const estado = { logado: false, hoje: null, mes: null, filtro: 'tudo', form: null, abaRec: 'rec' };

// ---------- Utilidades ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlNum = (c) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const centavos = (txt) => {
  const s = String(txt || '').replace(/[^\d,.-]/g, '');
  const n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};
const dt = (iso) => new Date(iso + 'T12:00:00Z');
const diaSemana = (iso) => dt(iso).getUTCDay();
const somarMes = (mm, n) => new Date(Date.UTC(+mm.slice(0, 4), +mm.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
const nomeMes = (mm) => MESES[Number(mm.slice(5, 7)) - 1];
const Mes = (mm) => { const n = nomeMes(mm); return n[0].toUpperCase() + n.slice(1); };
const diaMes = (iso) => `${Number(iso.slice(8, 10))} ${nomeMes(iso.slice(0, 7)).slice(0, 3)}`;
const corCat = (c, tipo) => (tipo === 'entrada' ? CATS_ENTRADA[c] : CATS_GASTO[c]) || '#868E96';

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('visivel');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('visivel'), 2500);
}

async function api(caminho, { method = 'GET', body } = {}) {
  const r = await fetch(caminho, {
    method, credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== '/api/login') { estado.logado = false; renderLogin(); throw new Error('sessao'); }
  if (!r.ok) throw new Error(dados.erro || 'Algo deu errado');
  return dados;
}
const avisar = (e) => { if (e.message !== 'sessao') toast(e.message); };

const svg = (d, cor = 'currentColor', w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="${cor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  inicio: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  mais: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cartao: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  esq: '<path d="M15 18l-6-6 6-6"/>', dir: '<path d="M9 18l6-6-6-6"/>',
  sobe: '<path d="M12 19V5M5 12l7-7 7 7"/>', desce: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  alta: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>', cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  check: '<path d="M5 12l5 5L20 7"/>', repete: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>', invest: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>', lapis: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', lixo: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
};

function nav(ativa) {
  const it = (r, rot, ic) => `<a href="#/${r}" ${ativa === r ? 'aria-current="page"' : ''}>${svg(IC[ic])}${rot}</a>`;
  return `<nav class="nav"><div class="nav-interno">${it('inicio', 'Início', 'inicio')}${it('lancar', 'Lançar', 'mais')}${it('lancamentos', 'Lançamentos', 'lista')}${it('cartao', 'Cartão', 'cartao')}${it('investimentos', 'Investir', 'invest')}</div></nav>`;
}
const tela = (html, ativa, extra = '') => { $app.innerHTML = `<main class="conteudo">${html}</main>${extra}${nav(ativa)}`; };
const carregando = (ativa) => tela('<p class="carregando">Carregando…</p>', ativa);

function itemHtml(i, { apagado = false } = {}) {
  const cor = corCat(i.categoria, i.tipo);
  const parc = i.numero && i.parcelas > 1 ? ` (${i.numero}/${i.parcelas})` : '';
  const forma = NOME_FORMA[i.forma] + (i.forma === 'credito' && i.parcelas > 1 ? ` ${i.parcelas}x` : '');
  const titulo = (i.descricao || i.categoria) + parc;
  const sinal = i.tipo === 'entrada' ? '+ ' : '- ';
  return `<button type="button" class="item ${apagado ? 'apagado' : ''}" data-id="${i.id}">
    <span class="bolinha" style="background:${cor}22"><i style="background:${cor}"></i></span>
    <span class="meio"><strong>${esc(titulo)}</strong><span>${esc(diaMes(i.data))} · ${esc(i.categoria)} · ${esc(forma)}</span></span>
    <span class="val ${i.tipo === 'entrada' ? 'pos' : 'neg'}">${sinal}${brl(i.valor)}</span>
  </button>`;
}
const ligarItens = () => $app.querySelectorAll('.item[data-id]').forEach((b) => { b.onclick = () => { location.hash = '#/lancar?id=' + b.dataset.id; }; });

// ---------- Rotas ----------

window.addEventListener('hashchange', rotear);

async function rotear() {
  if (!estado.logado) return renderLogin();
  const [rota, qs] = (location.hash.replace('#/', '') || 'inicio').split('?');
  const params = new URLSearchParams(qs || '');
  try {
    if (rota === 'lancar') await abrirLancar(params.get('id'), params.get('cat'));
    else if (rota === 'lancamentos') await abrirLancamentos();
    else if (rota === 'cartao') await abrirCartao();
    else if (rota === 'investimentos') await abrirInvestimentos();
    else if (rota === 'recorrentes') await abrirRecorrentes();
    else await abrirInicio();
  } catch (e) { avisar(e); }
}

async function iniciar() {
  try {
    const me = await api('/api/me');
    estado.logado = true;
    estado.hoje = me.hoje;
    estado.mes = estado.mes || me.hoje.slice(0, 7);
    rotear();
  } catch (e) {
    if (e.message !== 'sessao') $app.innerHTML = '<p class="carregando">Não consegui conectar. Tente de novo.</p>';
  }
}

// ---------- Login ----------

function renderLogin() {
  $app.innerHTML = `<main class="conteudo login">
    <h1 class="titulo">Meu dinheiro</h1>
    <form id="form-pin" class="card">
      <label for="pin" class="campo-titulo">Seu PIN</label>
      <input id="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="current-password" required>
      <button class="btn-principal" type="submit">Entrar</button>
      <p class="erro" id="erro"></p>
    </form>
  </main>`;
  document.getElementById('pin').focus();
  document.getElementById('form-pin').onsubmit = async (ev) => {
    ev.preventDefault();
    const erro = document.getElementById('erro');
    erro.textContent = '';
    try {
      await api('/api/login', { method: 'POST', body: { pin: document.getElementById('pin').value } });
      location.hash = '#/inicio';
      iniciar();
    } catch (e) { erro.textContent = e.message; }
  };
}

// ---------- Início ----------

async function abrirInicio() {
  carregando('inicio');
  const r = await api('/api/resumo?mes=' + estado.mes);
  estado.hoje = r.hoje;
  const sobra = r.entradas - r.gastos;
  const atual = r.mes === r.hoje.slice(0, 7);

  // gráfico de rosca por categoria
  let acum = 0;
  const fatias = r.categorias.map((c) => {
    const ini = acum; acum += r.gastos ? (c.valor / r.gastos) * 100 : 0;
    return `${corCat(c.categoria)} ${ini.toFixed(2)}% ${acum.toFixed(2)}%`;
  });
  const rosca = r.categorias.length
    ? `<div class="rosca-linha">
        <div class="rosca" role="img" aria-label="Gastos por categoria" style="background:conic-gradient(${fatias.join(',')})"><div>${r.categorias.length} ${r.categorias.length === 1 ? 'categoria' : 'categorias'}</div></div>
        <div class="cats">${r.categorias.map((c) => `<div><i class="ponto" style="background:${corCat(c.categoria)}"></i><span class="nomecat">${esc(c.categoria)}</span><strong>${brl(c.valor)}</strong></div>`).join('')}</div>
      </div>`
    : '<p class="vazio">Nenhum gasto nesse mês ainda.</p>';
  const alerta = r.alerta
    ? `<div class="sequencia">${svg(IC.alta, '#C2410C', 16)}<span>${esc(r.alerta.categoria)} subiu <strong>${r.alerta.pct}%</strong> em relação a ${nomeMes(somarMes(r.mes, -1))}</span></div>` : '';

  const c = r.cartao;
  const pendenteAnterior = c.restante_anterior > 0;
  const cartaoCard = pendenteAnterior
    ? `<a href="#/cartao" class="cartao-link"><span class="icone-roxo">${svg(IC.cartao, '#5B3FD1')}</span>
        <span style="flex:1;display:flex;flex-direction:column;gap:2px"><span class="dica" style="font-size:13px">Fatura de ${nomeMes(c.fatura_anterior)} fechada · falta pagar</span>
        <span class="valor-medio">${brl(c.restante_anterior)}</span><span class="dica">Vence ${diaMes(c.vencimento_anterior)}</span></span>${svg(IC.dir, '#8F8D87', 20)}</a>`
    : `<a href="#/cartao" class="cartao-link"><span class="icone-roxo">${svg(IC.cartao, '#5B3FD1')}</span>
        <span style="flex:1;display:flex;flex-direction:column;gap:2px"><span class="dica" style="font-size:13px">Cartão · gasto desde o último pagamento</span>
        <span class="valor-medio">${brl(c.restante_aberta)}</span><span class="dica">Fatura de ${nomeMes(c.fatura_aberta)} aberta</span></span>${svg(IC.dir, '#8F8D87', 20)}</a>`;

  tela(`
    <div class="topo">
      <div><div class="data">Meu dinheiro</div><h1 class="titulo" style="text-transform:capitalize">${nomeMes(r.mes)}${r.mes.slice(0, 4) !== r.hoje.slice(0, 4) ? ' ' + r.mes.slice(0, 4) : ''}</h1></div>
      <div style="display:flex;gap:4px">
        <button type="button" class="btn-icone" id="ant" aria-label="Mês anterior" style="background:#fff">${svg(IC.esq)}</button>
        <button type="button" class="btn-icone" id="prox" aria-label="Próximo mês" style="background:#fff" ${atual ? 'disabled' : ''}>${svg(IC.dir)}</button>
      </div>
    </div>
    <section class="saldo">
      <div class="linha-entre" style="align-items:flex-start">
        <div><div class="rotulo">Saldo em conta</div><div class="grande ${r.saldo_definido && r.saldo_conta < 0 ? 'laranja' : ''}">${r.saldo_definido ? brl(r.saldo_conta) : '—'}</div></div>
        <button type="button" id="ajustar" class="btn-ajustar">${svg(IC.lapis, 'currentColor', 15)}${r.saldo_definido ? 'Ajustar' : 'Informar'}</button>
      </div>
      ${r.saldo_definido ? '' : '<div class="rotulo" style="font-size:12px;margin-top:-6px">Toque em Informar e diga quanto tem na conta hoje.</div>'}
      <div class="linha-sobra"><span>${sobra >= 0 ? 'Sobrou' : 'Faltou'} em ${nomeMes(r.mes)}</span><strong class="${sobra < 0 ? 'laranja' : 'verde'}">${brl(Math.abs(sobra))}</strong></div>
      <div class="duas">
        <div class="mini"><span>${svg(IC.sobe, '#5FD38D', 14)} Entradas</span><strong class="verde">${brl(r.entradas)}</strong></div>
        <div class="mini"><span>${svg(IC.desce, '#FFB59A', 14)} Gastos</span><strong class="laranja">${brl(r.gastos)}</strong></div>
      </div>
      <a href="#/investimentos" class="linha-invest"><span>${svg(IC.invest, '#8DB4FF', 16)} Investido no mês</span><strong>${brl(r.investido)}</strong>${svg(IC.dir, '#8F8D87', 18)}</a>
    </section>
    ${cartaoCard}
    <section class="card"><span class="card-titulo">Onde foi o dinheiro</span>${rosca}${alerta}</section>
    ${cardRecorrentes(r)}
    <section class="card" style="gap:4px">
      <div class="linha-entre" style="padding-bottom:4px"><span class="card-titulo">Últimos lançamentos</span><a href="#/lancamentos" style="font-size:13px;font-weight:600">Ver todos</a></div>
      ${r.ultimos.length ? r.ultimos.map((i) => itemHtml(i)).join('') : '<p class="vazio">Nada lançado nesse mês.</p>'}
    </section>
  `, 'inicio', `<a href="#/lancar" class="fab" aria-label="Novo lançamento">${svg('<path d="M12 5v14M5 12h14"/>', '#fff', 26)}</a>`);

  document.getElementById('ant').onclick = () => { estado.mes = somarMes(estado.mes, -1); abrirInicio().catch(avisar); };
  document.getElementById('prox').onclick = () => { estado.mes = somarMes(estado.mes, 1); abrirInicio().catch(avisar); };
  document.getElementById('ajustar').onclick = () => abrirAjusteSaldo(r.saldo_definido ? r.saldo_conta : null);
  ligarItens();
}

function abrirAjusteSaldo(atual) {
  const fundo = document.createElement('div');
  fundo.className = 'folha-fundo';
  fundo.innerHTML = `<form class="folha" id="form-saldo">
    <h2 class="titulo" style="font-size:22px">Quanto tem na sua conta agora?</h2>
    <p class="dica">Olhe o saldo no app do banco e digite aqui. Depois o app atualiza sozinho com as entradas, os gastos no débito/Pix, os investimentos e os pagamentos de fatura.</p>
    <div class="valor-box"><label for="saldo-valor">Saldo em conta</label><div class="linha"><span>R$</span><input id="saldo-valor" inputmode="decimal" placeholder="0,00" value="${atual !== null ? brlNum(atual) : ''}"></div></div>
    <button type="submit" class="btn-principal">Salvar saldo</button>
    <button type="button" class="btn-secundario" id="saldo-cancelar">Cancelar</button>
  </form>`;
  document.body.appendChild(fundo);
  const fechar = () => fundo.remove();
  fundo.onclick = (e) => { if (e.target === fundo) fechar(); };
  document.getElementById('saldo-cancelar').onclick = fechar;
  document.getElementById('saldo-valor').focus();
  document.getElementById('form-saldo').onsubmit = async (e) => {
    e.preventDefault();
    const txt = document.getElementById('saldo-valor').value.trim();
    const v = centavos(txt);
    if (!txt || !Number.isFinite(v)) { toast('Digite o saldo'); return; }
    try {
      await api('/api/saldo', { method: 'POST', body: { valor: v } });
      fechar(); toast('Saldo atualizado'); abrirInicio().catch(avisar);
    } catch (err) { avisar(err); }
  };
}

function cardRecorrentes(r) {
  const cats = r.categorias.filter((c) => c.categoria !== 'Investimento');
  const rec = cats.filter((c) => ehRecorrente(c.categoria)).reduce((s, c) => s + c.valor, 0);
  const nao = cats.filter((c) => !ehRecorrente(c.categoria)).reduce((s, c) => s + c.valor, 0);
  if (!rec && !nao) return '';
  const pct = (rec / (rec + nao)) * 100;
  return `<a href="#/recorrentes" class="card" style="text-decoration:none;color:inherit">
    <div class="linha-entre"><span class="card-titulo">Recorrentes x não recorrentes</span>${svg(IC.dir, '#8F8D87', 18)}</div>
    <div class="barra-dupla"><div style="width:${pct}%"></div></div>
    <div class="duas-col">
      <div><div class="dica"><i class="ponto" style="background:#4C6EF5;display:inline-block;margin-right:5px"></i>Recorrentes</div><strong>${brl(rec)}</strong></div>
      <div><div class="dica"><i class="ponto" style="background:#C9C7C1;display:inline-block;margin-right:5px"></i>Não recorrentes</div><strong>${brl(nao)}</strong></div>
    </div>
  </a>`;
}

// ---------- Lançar / editar ----------

// O valor digitado é o de cada parcela; o total é valor × parcelas.
function textoParcelas(n, v) {
  if (n <= 1) return 'À vista';
  return v > 0 ? `${n}x de ${brl(v)} = ${brl(v * n)} no total` : `${n}x, uma por fatura`;
}

async function abrirLancar(id, cat) {
  if (id) {
    carregando('lancar');
    const l = await api('/api/lancamentos/' + id);
    estado.form = { ...l, valorTxt: brlNum(Math.round(l.valor / (l.parcelas || 1))), descricao: l.descricao || '' };
  } else {
    const investir = cat === 'Investimento';
    estado.form = { id: null, tipo: 'gasto', valorTxt: '', categoria: investir ? 'Investimento' : 'Alimentação', forma: investir ? 'pix' : 'credito', parcelas: 1, data: estado.hoje, descricao: '' };
  }
  renderLancar();
}

function renderLancar() {
  const f = estado.form;
  const gasto = f.tipo === 'gasto';
  const cats = gasto ? CATS_GASTO : CATS_ENTRADA;
  const formas = gasto ? FORMAS_GASTO : FORMAS_ENTRADA;
  const credito = gasto && f.forma === 'credito';
  const valor = centavos(f.valorTxt);
  const infoParc = textoParcelas(f.parcelas, valor);

  tela(`
    <div class="topo">
      <a href="#/inicio" class="btn-icone" aria-label="Voltar" style="color:inherit;margin-left:-10px">${svg(IC.esq)}</a>
      <h1 class="titulo" style="font-size:24px;flex:1">${f.id ? 'Editar lançamento' : 'Novo lançamento'}</h1>
    </div>
    <div class="segmento">
      <button type="button" class="gasto" data-tipo="gasto" aria-pressed="${gasto}">Gasto</button>
      <button type="button" class="entrada" data-tipo="entrada" aria-pressed="${!gasto}">Entrada</button>
    </div>
    <div class="valor-box ${gasto ? 'neg' : 'pos'}">
      <label for="valor">${credito && f.parcelas > 1 ? 'Valor da parcela' : 'Valor'}</label>
      <div class="linha"><span>R$</span><input id="valor" inputmode="decimal" placeholder="0,00" value="${esc(f.valorTxt)}" autocomplete="off"></div>
    </div>
    <div class="campo">
      <span class="campo-titulo">Categoria</span>
      <div class="tipos">${Object.entries(cats).map(([c, cor]) => `<button type="button" class="chip-cat" data-cat="${esc(c)}" aria-pressed="${f.categoria === c}"><i style="background:${cor}"></i>${esc(c)}</button>`).join('')}</div>
    </div>
    ${`<div class="campo">
      <span class="campo-titulo">${gasto ? 'Como pagou?' : 'Como recebeu?'}</span>
      <div class="formas">${formas.map(([k, n]) => `<button type="button" class="chip-forma" data-forma="${k}" aria-pressed="${f.forma === k}">${n}</button>`).join('')}</div>
    </div>`}
    ${credito ? `<div class="parcelas">
      <div style="flex:1;display:flex;flex-direction:column;gap:2px"><strong style="font-size:14px">Parcelas</strong><span class="dica" id="info-parc">${esc(infoParc)}</span></div>
      <button type="button" id="menos" aria-label="Menos parcelas">−</button><span class="num">${f.parcelas}x</span><button type="button" id="mais" aria-label="Mais parcelas">+</button>
    </div>` : ''}
    <div class="duas-col">
      <div class="campo" style="gap:6px"><label for="data" class="campo-titulo">Data</label><input id="data" type="date" value="${esc(f.data)}" max="${estado.hoje}"></div>
      <div class="campo" style="gap:6px"><label for="desc" class="campo-titulo">Descrição</label><input id="desc" type="text" maxlength="80" placeholder="Opcional" value="${esc(f.descricao)}"></div>
    </div>
    <button type="button" class="btn-principal" id="salvar">${svg(IC.check)}${f.id ? 'Salvar alterações' : gasto ? 'Salvar gasto' : 'Salvar entrada'}</button>
    ${f.id ? '<button type="button" class="btn-secundario" id="apagar">Apagar lançamento</button>' : ''}
  `, 'lancar');

  const valorEl = document.getElementById('valor');
  if (!f.id && !f.valorTxt) valorEl.focus();
  valorEl.oninput = () => {
    f.valorTxt = valorEl.value;
    const info = document.getElementById('info-parc');
    const v = centavos(f.valorTxt);
    if (info) info.textContent = textoParcelas(f.parcelas, v);
  };
  document.getElementById('data').onchange = (e) => { f.data = e.target.value || estado.hoje; };
  document.getElementById('desc').oninput = (e) => { f.descricao = e.target.value; };
  $app.querySelectorAll('[data-tipo]').forEach((b) => {
    b.onclick = () => {
      if (f.tipo === b.dataset.tipo) return;
      f.tipo = b.dataset.tipo;
      f.categoria = f.tipo === 'gasto' ? 'Alimentação' : 'Salário';
      f.forma = f.tipo === 'gasto' ? 'credito' : 'pix';
      f.parcelas = 1;
      renderLancar();
    };
  });
  $app.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { f.categoria = b.dataset.cat; renderLancar(); }; });
  $app.querySelectorAll('[data-forma]').forEach((b) => { b.onclick = () => { f.forma = b.dataset.forma; if (f.forma !== 'credito') f.parcelas = 1; renderLancar(); }; });
  const menos = document.getElementById('menos');
  if (menos) {
    menos.onclick = () => { f.parcelas = Math.max(1, f.parcelas - 1); renderLancar(); };
    document.getElementById('mais').onclick = () => { f.parcelas = Math.min(24, f.parcelas + 1); renderLancar(); };
  }
  document.getElementById('salvar').onclick = async (ev) => {
    const v = centavos(f.valorTxt);
    if (!(v > 0)) { toast('Digite o valor'); valorEl.focus(); return; }
    const btn = ev.currentTarget; btn.disabled = true;
    try {
      const body = { tipo: f.tipo, valor: v * (f.tipo === 'gasto' && f.forma === 'credito' ? f.parcelas : 1), categoria: f.categoria, forma: f.forma, parcelas: f.parcelas, data: f.data, descricao: f.descricao };
      if (f.id) await api('/api/lancamentos/' + f.id, { method: 'PUT', body });
      else await api('/api/lancamentos', { method: 'POST', body });
      toast(f.id ? 'Lançamento atualizado' : f.tipo === 'gasto' ? 'Gasto salvo' : 'Entrada salva');
      estado.mes = f.data.slice(0, 7);
      location.hash = f.categoria === 'Investimento' ? '#/investimentos' : '#/inicio';
    } catch (e) { btn.disabled = false; avisar(e); }
  };
  const apagar = document.getElementById('apagar');
  if (apagar) apagar.onclick = async () => {
    if (!confirm('Apagar esse lançamento?' + (f.parcelas > 1 ? ' Todas as parcelas serão removidas.' : ''))) return;
    try {
      await api('/api/lancamentos/' + f.id, { method: 'DELETE' });
      toast('Lançamento apagado');
      location.hash = '#/lancamentos';
    } catch (e) { avisar(e); }
  };
}

// ---------- Lançamentos ----------

async function abrirLancamentos() {
  carregando('lancamentos');
  const r = await api('/api/lancamentos?mes=' + estado.mes);
  renderLancamentos(r);
}

function renderLancamentos(r) {
  const atual = r.mes === estado.hoje.slice(0, 7);
  const filtros = { tudo: () => true, gastos: (i) => i.tipo === 'gasto', entradas: (i) => i.tipo === 'entrada', investimentos: (i) => i.tipo === 'gasto' && i.categoria === 'Investimento', credito: (i) => i.forma === 'credito' };
  const itens = r.itens.filter(filtros[estado.filtro]);
  const porDia = {};
  // parcelas de compras de meses anteriores ficam num grupo próprio
  itens.forEach((i) => { const k = i.numero > 1 ? 'parcelas' : i.data; (porDia[k] = porDia[k] || []).push(i); });
  const dias = Object.keys(porDia).filter((k) => k !== 'parcelas').sort().reverse();
  if (porDia.parcelas) dias.push('parcelas');

  const grupos = dias.map((d) => {
    const total = porDia[d].reduce((s, i) => s + (i.tipo === 'entrada' ? i.valor : -i.valor), 0);
    const titulo = d === 'parcelas' ? 'Parcelas de compras anteriores' : d === estado.hoje ? 'Hoje' : `${SEM[diaSemana(d)]}, ${Number(d.slice(8))} de ${nomeMes(d.slice(0, 7))}`;
    return `<div style="display:flex;flex-direction:column;gap:6px">
      <div class="dia-titulo"><span>${titulo}</span><span>${total >= 0 ? '+ ' : '- '}${brl(Math.abs(total))}</span></div>
      <div class="lista-card">${porDia[d].map((i) => itemHtml(i)).join('')}</div>
    </div>`;
  }).join('');

  const totalFiltro = itens.reduce((s, i) => s + i.valor, 0);
  tela(`
    <div class="topo">
      <h1 class="titulo">Lançamentos</h1>
      <div style="display:flex;align-items:center;gap:2px">
        <button type="button" class="btn-icone" id="ant" aria-label="Mês anterior">${svg(IC.esq, 'currentColor', 20)}</button>
        <span style="font-size:14px;font-weight:600;text-transform:capitalize;min-width:72px;text-align:center">${nomeMes(r.mes)}</span>
        <button type="button" class="btn-icone" id="prox" aria-label="Próximo mês" ${atual ? 'disabled' : ''}>${svg(IC.dir, 'currentColor', 20)}</button>
      </div>
    </div>
    <a href="#/recorrentes" class="link-rec">${svg(IC.repete, 'currentColor', 16)} Ver recorrentes e não recorrentes</a>
    <div class="filtros">${[['tudo', 'Tudo'], ['gastos', 'Gastos'], ['entradas', 'Entradas'], ['investimentos', 'Investimentos'], ['credito', 'Só crédito']].map(([k, n]) => `<button type="button" data-filtro="${k}" aria-pressed="${estado.filtro === k}">${n}</button>`).join('')}</div>
    ${estado.filtro !== 'tudo' && itens.length ? `<p class="dica">Total: <strong>${brl(totalFiltro)}</strong> em ${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'}</p>` : ''}
    ${grupos || '<p class="vazio">Nada por aqui nesse mês.</p>'}
    <p class="dica">Compras parceladas aparecem uma parcela por mês.</p>
  `, 'lancamentos');

  $app.querySelectorAll('[data-filtro]').forEach((b) => { b.onclick = () => { estado.filtro = b.dataset.filtro; renderLancamentos(r); }; });
  document.getElementById('ant').onclick = () => { estado.mes = somarMes(estado.mes, -1); abrirLancamentos().catch(avisar); };
  document.getElementById('prox').onclick = () => { estado.mes = somarMes(estado.mes, 1); abrirLancamentos().catch(avisar); };
  ligarItens();
}

// ---------- Cartão ----------

async function abrirCartao() {
  carregando('cartao');
  const c = await api('/api/cartao');
  renderCartao(c);
}

function compraHtml(c, apagado) {
  const cor = corCat(c.categoria);
  const parc = c.parcelas > 1 ? ` (${c.numero}/${c.parcelas})` : '';
  const info = c.numero > 1 ? `Parcela de compra de ${diaMes(c.data)}` : `${diaMes(c.data)} · ${c.categoria}`;
  return `<button type="button" class="item ${apagado ? 'apagado' : ''}" data-id="${c.id}">
    <span class="bolinha" style="background:${cor}22"><i style="background:${cor}"></i></span>
    <span class="meio"><strong>${esc((c.descricao || c.categoria) + parc)}</strong><span>${esc(info)}</span></span>
    <span class="val">${brl(c.valor)}</span>
  </button>`;
}

// No que foi gasto numa fatura: total por categoria e as compras que cada pagamento cobriu.
function detalheGastos(f) {
  if (!f.compras.length) return '';
  const porCat = {};
  f.compras.forEach((x) => { porCat[x.categoria] = (porCat[x.categoria] || 0) + x.valor; });
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([cat, v]) => `
    <div class="cat-barra">
      <div class="linha-entre"><span style="display:flex;align-items:center;gap:7px"><i class="ponto" style="background:${corCat(cat)}"></i>${esc(cat)}</span><strong>${brl(v)}</strong></div>
      <div class="barra"><div style="width:${(v / f.total) * 100}%;background:${corCat(cat)}"></div></div>
    </div>`).join('');

  const pags = [...f.pagamentos].sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id);
  const grupos = pags.map(() => []);
  const semPagamento = [];
  f.compras.forEach((x) => {
    const i = pags.findIndex((p) => x.data_ref <= p.data);
    (i >= 0 ? grupos[i] : semPagamento).push(x);
  });
  const blocos = pags.map((p, i) => grupos[i].length ? `
    <div class="cab-grupo" style="color:var(--suave)">Parte ${i + 1} · ${diaMes(p.data)} cobriu ${brl(grupos[i].reduce((s, x) => s + x.valor, 0))}</div>
    ${grupos[i].map((x) => compraHtml(x, false)).join('')}` : '').join('');
  const resto = semPagamento.length ? `
    <div class="cab-grupo neg">${pags.length ? 'Depois do último pagamento' : 'Compras'} · ${brl(semPagamento.reduce((s, x) => s + x.valor, 0))}</div>
    ${semPagamento.map((x) => compraHtml(x, false)).join('')}` : '';

  return `<details class="detalhes">
    <summary>No que foi gasto <span>${f.compras.length} ${f.compras.length === 1 ? 'compra' : 'compras'}</span></summary>
    <div class="detalhes-corpo">
      <div style="display:flex;flex-direction:column;gap:10px;padding:6px 0 4px">${cats}</div>
      ${blocos}${resto}
    </div>
  </details>`;
}

function renderCartao(c) {
  const a = c.aberta;
  const fechada = c.anteriores[0] && c.anteriores[0].fatura === somarMes(a.fatura, -1) ? c.anteriores[0] : null;
  const fechadaPendente = fechada && fechada.restante > 0 ? fechada : null;
  const pct = a.total > 0 ? Math.min(100, (a.pago / a.total) * 100) : 0;

  // próximo passo
  let prox;
  if (fechadaPendente) {
    prox = { titulo: `Fatura de ${nomeMes(fechadaPendente.fatura)} · vence ${diaMes(fechadaPendente.vencimento)}`,
      texto: `Já fechou no dia ${c.fechamento}. Falta pagar ${brl(fechadaPendente.restante)} (o que você gastou depois do último pagamento).`,
      fatura: fechadaPendente.fatura, valor: fechadaPendente.restante };
  } else if (a.restante > 0) {
    prox = { titulo: a.pago > 0 ? `Parte 2 · depois do fechamento (dia ${c.fechamento})` : 'Parte 1 · quando receber',
      texto: `Pague o que gastou desde ${a.ultimo_pagamento ? 'o último pagamento (' + diaMes(a.ultimo_pagamento) + ')' : 'o dia ' + Number(a.inicio.slice(8))}. Hoje está em ${brl(a.restante)} e vai subindo conforme você usa o cartão.`,
      fatura: a.fatura, valor: a.restante };
  } else {
    prox = { titulo: 'Tudo pago até agora', texto: 'Nenhum gasto no cartão desde o último pagamento.', fatura: a.fatura, valor: 0 };
  }

  const desde = a.compras.filter((x) => !x.coberta);
  const cobertas = a.compras.filter((x) => x.coberta);
  const compras = a.compras.length ? `
    ${desde.length ? `<div class="cab-grupo neg">Desde o último pagamento</div>${desde.map((x) => compraHtml(x, false)).join('')}` : ''}
    ${cobertas.length ? `<div class="cab-grupo pos">Já pagas</div>${cobertas.map((x) => compraHtml(x, true)).join('')}` : ''}`
    : '<p class="vazio" style="padding:8px 0">Nenhuma compra nesta fatura ainda.</p>';

  const pagamentosHtml = (f) => f.pagamentos.map((p, i) => `<div class="linha-pag">
      <span><strong>Parte ${i + 1}</strong> · ${diaMes(p.data)}</span>
      <span style="display:flex;align-items:center;gap:4px"><strong>${brl(p.valor)}</strong><button type="button" class="lixo" data-pag="${p.id}" aria-label="Apagar pagamento de ${diaMes(p.data)}">${svg(IC.lixo, 'currentColor', 18)}</button></span>
    </div>`).join('');

  const faturaHist = (f) => `<section class="card" style="gap:4px">
      <div class="linha-entre" style="padding-bottom:6px">
        <div><strong style="font-size:14px">Fatura de ${nomeMes(f.fatura)}</strong><div class="dica">Fechou ${diaMes(f.fechamento)} · vence ${diaMes(f.vencimento)}</div></div>
        ${f.restante <= 0 && f.total > 0 ? `<span class="selo pos" style="background:#DFF3E6">${svg(IC.check, 'currentColor', 13)}Paga</span>`
          : f.restante > 0 ? `<span class="selo neg" style="background:#FDE7E4">Falta ${brl(f.restante)}</span>` : ''}
      </div>
      ${pagamentosHtml(f)}
      <div class="linha-pag"><span style="font-weight:600">Total da fatura</span><strong>${brl(f.total)}</strong></div>
      ${detalheGastos(f)}
      ${f.restante > 0 ? `<button type="button" class="btn-secundario" data-pagar="${f.fatura}" data-valor="${f.restante}" style="margin-top:6px">Registrar pagamento</button>` : ''}
    </section>`;

  const futuras = c.futuras.length ? `<section class="card" style="gap:4px">
      <span class="card-titulo" style="padding-bottom:4px">Parcelas nas próximas faturas</span>
      ${c.futuras.map((f) => `<div class="linha-pag"><span style="text-transform:capitalize">${nomeMes(f.fatura)}</span><strong>${brl(f.total)}</strong></div>`).join('')}
    </section>` : '';

  tela(`
    <div class="topo"><div><h1 class="titulo">Cartão de crédito</h1><div class="data">Fecha dia ${c.fechamento} · vence dia ${c.vencimento}</div></div></div>
    ${fechadaPendente ? faturaHist(fechadaPendente) : ''}
    <section class="saldo">
      <div class="linha-entre" style="align-items:flex-start">
        <div><div class="rotulo" style="text-transform:none">Fatura de ${nomeMes(a.fatura)} · aberta</div><div style="font-size:12px;color:#A8A6A0">${diaMes(a.inicio)} → ${diaMes(a.fechamento)} · vence ${diaMes(a.vencimento)}</div></div>
      </div>
      <div><div class="rotulo" style="font-size:12px">Total até agora</div><div class="grande">${brl(a.total)}</div></div>
      <div class="barra-escura"><div style="width:${pct}%"></div></div>
      <div class="duas">
        <div class="mini"><span>Já pago</span><strong class="verde">${brl(a.pago)}</strong></div>
        <div class="mini"><span>Desde o último pagamento</span><strong class="laranja">${brl(a.restante)}</strong></div>
      </div>
    </section>
    <section class="card">
      <div style="display:flex;gap:12px;align-items:flex-start">
        <span class="icone-roxo" style="width:40px;height:40px">${svg(IC.cal, '#5B3FD1', 20)}</span>
        <div style="flex:1;display:flex;flex-direction:column;gap:3px"><span class="dica" style="font-size:13px">Próximo pagamento</span><strong style="font-size:16px">${esc(prox.titulo)}</strong><span style="font-size:13px;color:#3A3936;line-height:1.4">${esc(prox.texto)}</span></div>
      </div>
      ${prox.valor > 0 ? `<button type="button" class="btn-principal" data-pagar="${prox.fatura}" data-valor="${prox.valor}" style="height:52px;font-size:15px">Registrar pagamento de ${brl(prox.valor)}</button>` : ''}
    </section>
    ${a.pagamentos.length ? `<section class="card" style="gap:4px"><span class="card-titulo" style="padding-bottom:4px">Pagamentos desta fatura</span>${pagamentosHtml(a)}</section>` : ''}
    <section class="card" style="gap:0;padding-bottom:6px"><span class="card-titulo" style="padding-bottom:4px">Compras nesta fatura</span>${compras}</section>
    ${futuras}
    ${c.anteriores.filter((f) => f !== fechadaPendente).map(faturaHist).join('')}
  `, 'cartao');

  ligarItens();
  $app.querySelectorAll('[data-pagar]').forEach((b) => { b.onclick = () => abrirPagamento(b.dataset.pagar, Number(b.dataset.valor)); });
  $app.querySelectorAll('[data-pag]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Apagar esse pagamento?')) return;
      try { await api('/api/cartao/pagamentos/' + b.dataset.pag, { method: 'DELETE' }); toast('Pagamento apagado'); abrirCartao().catch(avisar); } catch (e) { avisar(e); }
    };
  });
}

function abrirPagamento(fatura, valor) {
  const fundo = document.createElement('div');
  fundo.className = 'folha-fundo';
  fundo.innerHTML = `<form class="folha" id="form-pag">
    <h2 class="titulo" style="font-size:22px">Pagamento da fatura de ${nomeMes(fatura)}</h2>
    <div class="valor-box"><label for="pag-valor">Valor pago</label><div class="linha"><span>R$</span><input id="pag-valor" inputmode="decimal" value="${brlNum(valor)}"></div></div>
    <div class="campo" style="gap:6px"><label for="pag-data" class="campo-titulo">Data do pagamento</label><input id="pag-data" type="date" value="${estado.hoje}" max="${estado.hoje}"></div>
    <button type="submit" class="btn-principal">Registrar pagamento</button>
    <button type="button" class="btn-secundario" id="pag-cancelar">Cancelar</button>
  </form>`;
  document.body.appendChild(fundo);
  const fechar = () => fundo.remove();
  fundo.onclick = (e) => { if (e.target === fundo) fechar(); };
  document.getElementById('pag-cancelar').onclick = fechar;
  document.getElementById('form-pag').onsubmit = async (e) => {
    e.preventDefault();
    const v = centavos(document.getElementById('pag-valor').value);
    if (!(v > 0)) { toast('Digite o valor'); return; }
    try {
      await api('/api/cartao/pagamentos', { method: 'POST', body: { fatura, valor: v, data: document.getElementById('pag-data').value } });
      fechar();
      toast('Pagamento registrado');
      abrirCartao().catch(avisar);
    } catch (err) { avisar(err); }
  };
}

// ---------- Recorrentes e não recorrentes ----------

async function abrirRecorrentes() {
  carregando('lancamentos');
  const r = await api('/api/por-categoria?mes=' + estado.mes);
  renderRecorrentes(r);
}

function renderRecorrentes(r) {
  const atual = r.mes === r.hoje.slice(0, 7);
  const valor = (cat, mes) => (r.valores.find((v) => v.categoria === cat && v.mes === mes) || {}).valor || 0;
  const itens = r.itens.filter((i) => i.categoria !== 'Investimento');
  const recItens = itens.filter((i) => ehRecorrente(i.categoria));
  const naoItens = itens.filter((i) => !ehRecorrente(i.categoria));
  const totalRec = recItens.reduce((s, i) => s + i.valor, 0);
  const totalNao = naoItens.reduce((s, i) => s + i.valor, 0);
  const aba = estado.abaRec;

  let corpo = '';
  if (aba === 'rec') {
    const cards = RECORRENTES.map((cat) => {
      const serie = r.meses.map((m) => valor(cat, m));
      if (!serie.some((v) => v > 0)) return '';
      const cor = corCat(cat);
      const doMes = serie[5];
      const anteriores = serie.slice(0, 5).filter((v) => v > 0);
      const media = anteriores.length ? Math.round(anteriores.reduce((s, v) => s + v, 0) / anteriores.length) : 0;
      const max = Math.max(1, ...serie);
      const dif = media ? Math.round(((doMes - media) / media) * 100) : null;
      const lista = recItens.filter((i) => i.categoria === cat);
      return `<section class="card" style="gap:10px">
        <div class="linha-entre">
          <span style="display:flex;align-items:center;gap:8px;font-weight:700"><i class="ponto" style="background:${cor}"></i>${esc(cat)}</span>
          <span class="valor-medio" style="font-size:20px">${brl(doMes)}</span>
        </div>
        <div class="rec-barras">${r.meses.map((m, i) => `<div class="rec-col">
          <div class="rec-barra"><div style="height:${(serie[i] / max) * 100}%;background:${i === 5 ? cor : cor + '55'}"></div></div>
          <span>${nomeMes(m).slice(0, 3)}</span></div>`).join('')}</div>
        <div class="dica">${media ? `Média dos meses anteriores: <strong>${brl(media)}</strong>${dif !== null && doMes ? ` · ${dif >= 0 ? '+' : ''}${dif}% neste mês` : ''}` : 'Primeiro mês com esse gasto.'}</div>
        ${lista.length ? `<div>${lista.map((i) => itemHtml(i)).join('')}</div>` : `<p class="vazio">Nada em ${nomeMes(r.mes)} ainda.</p>`}
      </section>`;
    }).join('');
    corpo = cards || '<p class="vazio">Nenhum gasto recorrente nos últimos 6 meses.</p>';
  } else {
    const porCat = {};
    naoItens.forEach((i) => { (porCat[i.categoria] = porCat[i.categoria] || []).push(i); });
    corpo = Object.entries(porCat)
      .map(([cat, lista]) => ({ cat, lista, total: lista.reduce((s, i) => s + i.valor, 0) }))
      .sort((a, b) => b.total - a.total)
      .map((g) => `<div style="display:flex;flex-direction:column;gap:6px">
        <div class="dia-titulo"><span style="display:flex;align-items:center;gap:6px"><i class="ponto" style="background:${corCat(g.cat)}"></i>${esc(g.cat)}</span><span>${brl(g.total)}</span></div>
        <div class="lista-card">${g.lista.map((i) => itemHtml(i)).join('')}</div>
      </div>`).join('') || `<p class="vazio">Nenhum gasto não recorrente em ${nomeMes(r.mes)}.</p>`;
  }

  tela(`
    <div class="topo">
      <a href="#/lancamentos" class="btn-icone" aria-label="Voltar" style="color:inherit;margin-left:-10px">${svg(IC.esq)}</a>
      <h1 class="titulo" style="font-size:24px;flex:1">Recorrentes</h1>
      <div style="display:flex;align-items:center;gap:2px">
        <button type="button" class="btn-icone" id="ant" aria-label="Mês anterior">${svg(IC.esq, 'currentColor', 20)}</button>
        <span style="font-size:14px;font-weight:600;text-transform:capitalize;min-width:64px;text-align:center">${nomeMes(r.mes)}</span>
        <button type="button" class="btn-icone" id="prox" aria-label="Próximo mês" ${atual ? 'disabled' : ''}>${svg(IC.dir, 'currentColor', 20)}</button>
      </div>
    </div>
    <div class="segmento seg-rec">
      <button type="button" data-aba="rec" aria-pressed="${aba === 'rec'}">Recorrentes<small>${brl(totalRec)}</small></button>
      <button type="button" data-aba="nao" aria-pressed="${aba === 'nao'}">Não recorrentes<small>${brl(totalNao)}</small></button>
    </div>
    ${corpo}
    <p class="dica">${aba === 'rec' ? `Recorrentes são as categorias que se repetem todo mês: ${RECORRENTES.join(', ')}.` : 'Tudo que não é recorrente. Investimentos ficam na aba Investir.'}</p>
  `, 'lancamentos');

  $app.querySelectorAll('[data-aba]').forEach((b) => { b.onclick = () => { estado.abaRec = b.dataset.aba; renderRecorrentes(r); }; });
  document.getElementById('ant').onclick = () => { estado.mes = somarMes(estado.mes, -1); abrirRecorrentes().catch(avisar); };
  document.getElementById('prox').onclick = () => { estado.mes = somarMes(estado.mes, 1); abrirRecorrentes().catch(avisar); };
  ligarItens();
}

// ---------- Investimentos ----------

async function abrirInvestimentos() {
  carregando('investimentos');
  const r = await api('/api/investimentos?mes=' + estado.mes);
  const atual = r.mes === r.hoje.slice(0, 7);
  const pct = r.entradas > 0 ? Math.round((r.investido / r.entradas) * 100) : null;
  const max = Math.max(1, ...r.meses.map((m) => m.valor));

  const barras = r.meses.map((m) => `<div class="inv-col">
      <span class="inv-val">${m.valor ? brl(m.valor).replace('R$', '').trim().replace(/,\d\d$/, '') : ''}</span>
      <div class="inv-barra"><div style="height:${(m.valor / max) * 100}%;background:${m.mes === r.mes ? COR_INVEST : '#B9CCF3'}"></div></div>
      <span class="inv-mes">${nomeMes(m.mes).slice(0, 3)}</span>
    </div>`).join('');


  tela(`
    <div class="topo">
      <h1 class="titulo">Investimentos</h1>
      <div style="display:flex;align-items:center;gap:2px">
        <button type="button" class="btn-icone" id="ant" aria-label="Mês anterior">${svg(IC.esq, 'currentColor', 20)}</button>
        <span style="font-size:14px;font-weight:600;text-transform:capitalize;min-width:72px;text-align:center">${nomeMes(r.mes)}</span>
        <button type="button" class="btn-icone" id="prox" aria-label="Próximo mês" ${atual ? 'disabled' : ''}>${svg(IC.dir, 'currentColor', 20)}</button>
      </div>
    </div>
    <section class="saldo" style="background:#132B5E">
      <div><div class="rotulo" style="color:#C7D6F5">Investido em ${nomeMes(r.mes)}</div><div class="grande">${brl(r.investido)}</div></div>
      ${pct !== null ? `<div class="rotulo" style="color:#C7D6F5">${pct}% do que entrou no mês (${brl(r.entradas)})</div>` : ''}
      <div class="duas">
        <div class="mini" style="background:#1D3A78"><span style="color:#C7D6F5">Em ${r.mes.slice(0, 4)}</span><strong>${brl(r.total_ano)}</strong></div>
        <div class="mini" style="background:#1D3A78"><span style="color:#C7D6F5">Total até hoje</span><strong>${brl(r.total_geral)}</strong></div>
      </div>
    </section>
    <section class="card"><span class="card-titulo">Últimos 6 meses</span><div class="inv-grafico">${barras}</div></section>
    <section class="card" style="gap:4px">
      <div class="linha-entre" style="padding-bottom:4px"><span class="card-titulo">Aportes do mês</span><a href="#/lancar?cat=Investimento" style="font-size:13px;font-weight:600">+ Novo</a></div>
      ${r.itens.length ? r.itens.map((i) => itemHtml(i)).join('') : '<p class="vazio">Nenhum gasto na categoria Investimento nesse mês.</p>'}
    </section>
    <p class="dica">Soma dos gastos lançados na categoria <strong>Investimento</strong> (no crédito, cada parcela conta no seu mês). O rendimento não entra aqui.</p>
  `, 'investimentos');

  document.getElementById('ant').onclick = () => { estado.mes = somarMes(estado.mes, -1); abrirInvestimentos().catch(avisar); };
  document.getElementById('prox').onclick = () => { estado.mes = somarMes(estado.mes, 1); abrirInvestimentos().catch(avisar); };
  ligarItens();
}

// ---------- PWA: atualização automática ----------

if ('serviceWorker' in navigator) {
  const tinhaControle = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let recarregando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!tinhaControle || recarregando) return;
    recarregando = true;
    location.reload();
  });
}

iniciar();
