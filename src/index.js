// API do app de gastos — Cloudflare Worker + D1.
// Valores sempre em centavos (inteiros). Datas no fuso de São Paulo.

const TZ = 'America/Sao_Paulo';
const COOKIE = 'gastos_sessao';
const SESSAO_DIAS = 180;
const FORMAS = ['credito', 'debito', 'pix', 'transferencia', 'dinheiro'];
const CAT_INVEST = 'Investimento';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      return await rotear(req, env, url);
    } catch (e) {
      if (e instanceof HttpError) return json({ erro: e.message }, e.status);
      console.error(e);
      return json({ erro: 'Erro interno' }, 500);
    }
  },
};

async function rotear(req, env, url) {
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/login' && m === 'POST') return login(req, env);
  if (p === '/api/logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  if (!(await sessaoValida(req, env))) throw new HttpError(401, 'Faça login');

  const cfg = config(env);
  if (p === '/api/me' && m === 'GET') return json({ ok: true, hoje: hojeSP(), ...cfg });
  if (p === '/api/resumo' && m === 'GET') return resumo(env, url, cfg);
  if (p === '/api/lancamentos' && m === 'GET') return listar(env, url);
  if (p === '/api/lancamentos' && m === 'POST') return salvar(req, env, cfg, null);
  if (p === '/api/cartao' && m === 'GET') return cartao(env, cfg);
  if (p === '/api/investimentos' && m === 'GET') return investimentos(env, url);
  if (p === '/api/saldo' && m === 'POST') return ajustarSaldo(req, env);
  if (p === '/api/por-categoria' && m === 'GET') return porCategoria(env, url);
  if (p === '/api/cartao/pagamentos' && m === 'POST') return pagar(req, env);

  let r;
  if ((r = p.match(/^\/api\/lancamentos\/(\d+)$/))) {
    const id = Number(r[1]);
    if (m === 'GET') return obter(env, id);
    if (m === 'PUT') return salvar(req, env, cfg, id);
    if (m === 'DELETE') return apagar(env, id);
  }
  if ((r = p.match(/^\/api\/cartao\/pagamentos\/(\d+)$/)) && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM pagamentos_fatura WHERE id = ?').bind(Number(r[1])).run();
    return json({ ok: true });
  }
  throw new HttpError(404, 'Rota não encontrada');
}

function config(env) {
  return {
    fechamento: Number(env.DIA_FECHAMENTO) || 14,
    vencimento: Number(env.DIA_VENCIMENTO) || 20,
  };
}

// ---------- Lançamentos ----------

// Itens de um mês: gastos/entradas fora do crédito pela data, e parcelas do crédito pelo mês da parcela.
async function itensDoMes(env, mes) {
  const { results: normais } = await env.DB.prepare(
    `SELECT id, tipo, valor, categoria, forma, data, descricao, parcelas
     FROM lancamentos WHERE forma != 'credito' AND substr(data, 1, 7) = ?`
  ).bind(mes).all();
  const { results: parc } = await env.DB.prepare(
    `SELECT l.id, l.tipo, p.valor, l.categoria, l.forma, l.data, l.descricao, l.parcelas, p.numero, p.fatura
     FROM parcelas p JOIN lancamentos l ON l.id = p.lancamento_id WHERE p.mes = ?`
  ).bind(mes).all();
  return [...normais.map((x) => ({ ...x, numero: null })), ...parc]
    .sort((a, b) => (b.data.localeCompare(a.data)) || (b.id - a.id));
}

async function listar(env, url) {
  const mes = mesValido(url.searchParams.get('mes')) || hojeSP().slice(0, 7);
  return json({ mes, itens: await itensDoMes(env, mes) });
}

async function obter(env, id) {
  const l = await env.DB.prepare('SELECT * FROM lancamentos WHERE id = ?').bind(id).first();
  if (!l) throw new HttpError(404, 'Lançamento não encontrado');
  return json(l);
}

async function salvar(req, env, cfg, id) {
  const b = await req.json().catch(() => ({}));
  const tipo = b.tipo === 'entrada' ? 'entrada' : 'gasto';
  const valor = Math.round(Number(b.valor));
  if (!Number.isFinite(valor) || valor <= 0 || valor > 100000000) throw new HttpError(400, 'Valor inválido');
  const categoria = String(b.categoria || 'Outros').slice(0, 40);
  const forma = FORMAS.includes(b.forma) ? b.forma : 'pix';
  const data = /^\d{4}-\d{2}-\d{2}$/.test(b.data || '') ? b.data : hojeSP();
  const descricao = typeof b.descricao === 'string' ? b.descricao.trim().slice(0, 80) : '';
  const credito = tipo === 'gasto' && forma === 'credito';
  const parcelas = credito ? Math.min(24, Math.max(1, Math.round(Number(b.parcelas) || 1))) : 1;

  if (id) {
    const ex = await env.DB.prepare('SELECT id FROM lancamentos WHERE id = ?').bind(id).first();
    if (!ex) throw new HttpError(404, 'Lançamento não encontrado');
    await env.DB.batch([
      env.DB.prepare('DELETE FROM parcelas WHERE lancamento_id = ?').bind(id),
      env.DB.prepare(`UPDATE lancamentos SET tipo=?, valor=?, categoria=?, forma=?, data=?, descricao=?, parcelas=? WHERE id=?`)
        .bind(tipo, valor, categoria, forma, data, descricao || null, parcelas, id),
    ]);
  } else {
    const r = await env.DB.prepare(
      `INSERT INTO lancamentos (tipo, valor, categoria, forma, data, descricao, parcelas) VALUES (?,?,?,?,?,?,?) RETURNING id`
    ).bind(tipo, valor, categoria, forma, data, descricao || null, parcelas).first();
    id = r.id;
  }

  if (credito) {
    const base = Math.floor(valor / parcelas);
    const resto = valor - base * parcelas;
    const fatura1 = faturaDaCompra(data, cfg.fechamento);
    const stmts = [];
    for (let i = 0; i < parcelas; i++) {
      stmts.push(env.DB.prepare('INSERT INTO parcelas (lancamento_id, numero, valor, mes, fatura) VALUES (?,?,?,?,?)')
        .bind(id, i + 1, base + (i === 0 ? resto : 0), somarMes(data.slice(0, 7), i), somarMes(fatura1, i)));
    }
    await env.DB.batch(stmts);
  }
  return json({ ok: true, id });
}

async function apagar(env, id) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM parcelas WHERE lancamento_id = ?').bind(id),
    env.DB.prepare('DELETE FROM lancamentos WHERE id = ?').bind(id),
  ]);
  return json({ ok: true });
}

// ---------- Resumo do mês ----------

async function resumo(env, url, cfg) {
  const hoje = hojeSP();
  const mes = mesValido(url.searchParams.get('mes')) || hoje.slice(0, 7);
  const [itens, anteriores] = await Promise.all([itensDoMes(env, mes), itensDoMes(env, somarMes(mes, -1))]);

  const soma = (lista, tipo) => lista.filter((i) => i.tipo === tipo).reduce((s, i) => s + i.valor, 0);
  const porCat = (lista) => {
    const r = {};
    lista.filter((i) => i.tipo === 'gasto').forEach((i) => { r[i.categoria] = (r[i.categoria] || 0) + i.valor; });
    return r;
  };
  const cats = porCat(itens);
  const catsAnt = porCat(anteriores);

  // Maior alta de categoria em relação ao mês anterior (só se for relevante)
  let alerta = null;
  for (const [c, v] of Object.entries(cats)) {
    const ant = catsAnt[c] || 0;
    if (ant >= 5000 && v > ant) {
      const pct = Math.round(((v - ant) / ant) * 100);
      if (pct >= 10 && (!alerta || pct > alerta.pct)) alerta = { categoria: c, pct };
    }
  }

  const conta = await saldoConta(env, hoje);
  const aberta = faturaDaCompra(hoje, cfg.fechamento);
  const cart = await resumoFatura(env, aberta);
  const anterior = await resumoFatura(env, somarMes(aberta, -1));

  return json({
    mes, hoje,
    entradas: soma(itens, 'entrada'),
    gastos: soma(itens, 'gasto'),
    investido: itens.filter((i) => i.tipo === 'gasto' && i.categoria === CAT_INVEST).reduce((s, i) => s + i.valor, 0),
    saldo_conta: conta.saldo,
    saldo_definido: conta.definido,
    categorias: Object.entries(cats).map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor),
    alerta,
    ultimos: itens.slice(0, 5),
    cartao: {
      fatura_aberta: aberta,
      restante_aberta: cart.total - cart.pago,
      fatura_anterior: somarMes(aberta, -1),
      restante_anterior: anterior.total - anterior.pago,
      vencimento_anterior: dataFatura(somarMes(aberta, -1), cfg.vencimento, cfg),
    },
  });
}

// ---------- Gastos por categoria, mês a mês (tela de recorrentes) ----------

async function porCategoria(env, url) {
  const hoje = hojeSP();
  const mes = mesValido(url.searchParams.get('mes')) || hoje.slice(0, 7);
  const inicio = somarMes(mes, -5);
  const { results } = await env.DB.prepare(
    `SELECT mes, categoria, SUM(v) AS valor FROM (
       SELECT substr(data, 1, 7) AS mes, categoria, valor AS v FROM lancamentos WHERE tipo = 'gasto' AND forma != 'credito'
       UNION ALL
       SELECT p.mes, l.categoria, p.valor FROM parcelas p JOIN lancamentos l ON l.id = p.lancamento_id
     ) WHERE mes BETWEEN ? AND ? GROUP BY mes, categoria`
  ).bind(inicio, mes).all();
  const meses = [];
  for (let i = 0; i < 6; i++) meses.push(somarMes(inicio, i));
  const itens = (await itensDoMes(env, mes)).filter((i) => i.tipo === 'gasto');
  return json({ mes, hoje, meses, valores: results, itens });
}

// ---------- Saldo em conta ----------
// Dinheiro que entrou e saiu da conta de verdade: entradas, gastos fora do crédito,
// investimentos e pagamentos de fatura (a compra no crédito só sai quando paga a fatura).

async function movimentosConta(env, hoje) {
  const r = await env.DB.prepare(
    `SELECT
      (SELECT COALESCE(SUM(valor),0) FROM lancamentos WHERE tipo = 'entrada' AND data <= ?1) -
      (SELECT COALESCE(SUM(valor),0) FROM lancamentos WHERE tipo = 'gasto' AND forma != 'credito' AND data <= ?1) -
      (SELECT COALESCE(SUM(valor),0) FROM pagamentos_fatura WHERE data <= ?1) AS v`
  ).bind(hoje).first();
  return r.v;
}

async function saldoConta(env, hoje) {
  const ini = await env.DB.prepare("SELECT valor FROM config WHERE chave = 'saldo_inicial'").first();
  return { definido: !!ini, saldo: (ini ? Number(ini.valor) : 0) + (await movimentosConta(env, hoje)) };
}

// Você informa quanto tem hoje; o app guarda a diferença como saldo inicial.
async function ajustarSaldo(req, env) {
  const b = await req.json().catch(() => ({}));
  const valor = Math.round(Number(b.valor));
  if (!Number.isFinite(valor) || Math.abs(valor) > 10000000000) throw new HttpError(400, 'Valor inválido');
  const inicial = valor - (await movimentosConta(env, hojeSP()));
  await env.DB.prepare("INSERT OR REPLACE INTO config (chave, valor) VALUES ('saldo_inicial', ?)").bind(String(inicial)).run();
  return json({ ok: true });
}

// ---------- Investimentos ----------

async function investimentos(env, url) {
  const hoje = hojeSP();
  const mesAtual = hoje.slice(0, 7);
  const mes = mesValido(url.searchParams.get('mes')) || mesAtual;
  const itens = (await itensDoMes(env, mes)).filter((i) => i.tipo === 'gasto' && i.categoria === CAT_INVEST);
  const ent = await env.DB.prepare(
    `SELECT COALESCE(SUM(valor),0) AS v FROM lancamentos WHERE tipo = 'entrada' AND substr(data, 1, 7) = ?`
  ).bind(mes).first();
  // soma por mês: gastos fora do crédito pela data; no crédito, cada parcela no seu mês
  const { results: porMes } = await env.DB.prepare(
    `SELECT mes, SUM(v) AS valor FROM (
       SELECT substr(data, 1, 7) AS mes, valor AS v FROM lancamentos WHERE tipo = 'gasto' AND categoria = ?1 AND forma != 'credito'
       UNION ALL
       SELECT p.mes, p.valor FROM parcelas p JOIN lancamentos l ON l.id = p.lancamento_id WHERE l.categoria = ?1
     ) GROUP BY mes`
  ).bind(CAT_INVEST).all();

  const inicio = somarMes(mes, -5);
  const meses = [];
  for (let i = 0; i < 6; i++) {
    const mm = somarMes(inicio, i);
    meses.push({ mes: mm, valor: (porMes.find((x) => x.mes === mm) || {}).valor || 0 });
  }
  const doAno = porMes.filter((x) => x.mes.slice(0, 4) === mes.slice(0, 4) && x.mes <= mesAtual).reduce((s, x) => s + x.valor, 0);
  return json({
    mes, hoje,
    investido: itens.reduce((s, i) => s + i.valor, 0),
    entradas: ent.v,
    total_ano: doAno,
    total_geral: porMes.filter((x) => x.mes <= mesAtual).reduce((s, x) => s + x.valor, 0),
    meses,
    itens,
  });
}

// ---------- Cartão / faturas ----------

async function resumoFatura(env, fatura) {
  const t = await env.DB.prepare('SELECT COALESCE(SUM(valor),0) AS v FROM parcelas WHERE fatura = ?').bind(fatura).first();
  const pg = await env.DB.prepare('SELECT COALESCE(SUM(valor),0) AS v FROM pagamentos_fatura WHERE fatura = ?').bind(fatura).first();
  return { total: t.v, pago: pg.v };
}

async function detalheFatura(env, fatura, cfg) {
  const { results: compras } = await env.DB.prepare(
    `SELECT p.id AS parcela_id, p.numero, p.valor, l.id, l.descricao, l.categoria, l.data, l.parcelas
     FROM parcelas p JOIN lancamentos l ON l.id = p.lancamento_id WHERE p.fatura = ? ORDER BY l.data, l.id`
  ).bind(fatura).all();
  const { results: pagamentos } = await env.DB.prepare(
    'SELECT id, data, valor FROM pagamentos_fatura WHERE fatura = ? ORDER BY data, id'
  ).bind(fatura).all();

  const inicio = somarDias(dataFatura(somarMes(fatura, -1), cfg.fechamento, cfg), 1);
  const total = compras.reduce((s, c) => s + c.valor, 0);
  const pago = pagamentos.reduce((s, c) => s + c.valor, 0);
  const ultimoPag = pagamentos.length ? pagamentos[pagamentos.length - 1].data : null;

  return {
    fatura,
    inicio,
    fechamento: dataFatura(fatura, cfg.fechamento, cfg),
    vencimento: dataFatura(fatura, cfg.vencimento, cfg),
    total, pago, restante: total - pago,
    ultimo_pagamento: ultimoPag,
    pagamentos,
    compras: compras.map((c) => {
      // parcelas antigas entram no começo do ciclo
      const dataRef = c.numero === 1 ? c.data : inicio;
      return { ...c, data_ref: dataRef, coberta: !!ultimoPag && dataRef <= ultimoPag };
    }),
  };
}

async function cartao(env, cfg) {
  const hoje = hojeSP();
  const aberta = faturaDaCompra(hoje, cfg.fechamento);
  const { results: outras } = await env.DB.prepare(
    `SELECT DISTINCT fatura FROM (SELECT fatura FROM parcelas UNION SELECT fatura FROM pagamentos_fatura)
     WHERE fatura < ? ORDER BY fatura DESC LIMIT 7`
  ).bind(aberta).all();
  const { results: futuras } = await env.DB.prepare(
    'SELECT fatura, SUM(valor) AS total FROM parcelas WHERE fatura > ? GROUP BY fatura ORDER BY fatura LIMIT 12'
  ).bind(aberta).all();

  const anteriores = [];
  for (const o of outras) anteriores.push(await detalheFatura(env, o.fatura, cfg));
  return json({ hoje, ...cfg, aberta: await detalheFatura(env, aberta, cfg), anteriores, futuras });
}

async function pagar(req, env) {
  const b = await req.json().catch(() => ({}));
  const valor = Math.round(Number(b.valor));
  if (!mesValido(b.fatura)) throw new HttpError(400, 'Fatura inválida');
  if (!Number.isFinite(valor) || valor <= 0) throw new HttpError(400, 'Valor inválido');
  const data = /^\d{4}-\d{2}-\d{2}$/.test(b.data || '') ? b.data : hojeSP();
  await env.DB.prepare('INSERT INTO pagamentos_fatura (fatura, data, valor) VALUES (?,?,?)').bind(b.fatura, data, valor).run();
  return json({ ok: true });
}

// Compra até o dia do fechamento entra na fatura deste mês; depois, na do mês seguinte.
function faturaDaCompra(data, fechamento) {
  const mes = data.slice(0, 7);
  return Number(data.slice(8, 10)) <= fechamento ? mes : somarMes(mes, 1);
}

// Data (YYYY-MM-DD) do fechamento/vencimento de uma fatura identificada pelo mês.
function dataFatura(fatura, dia, cfg) {
  // se o vencimento for antes do fechamento no calendário, ele cai no mês seguinte
  const mes = dia === cfg.vencimento && cfg.vencimento < cfg.fechamento ? somarMes(fatura, 1) : fatura;
  const ultimo = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate();
  return `${mes}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

// ---------- Datas ----------

function hojeSP() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function somarDias(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function somarMes(mm, n) {
  const d = new Date(Date.UTC(+mm.slice(0, 4), +mm.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
function mesValido(s) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(s || '') ? s : null; }

// ---------- Login por PIN ----------

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const deHex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));

async function login(req, env) {
  const { pin } = await req.json().catch(() => ({}));
  if (typeof pin !== 'string') throw new HttpError(400, 'Dados inválidos');
  const { results } = await env.DB.prepare("SELECT chave, valor FROM config WHERE chave IN ('pin_hash','pin_salt')").all();
  const c = Object.fromEntries(results.map((r) => [r.chave, r.valor]));
  if (!c.pin_hash) throw new HttpError(500, 'PIN ainda não configurado');

  const desde = new Date(Date.now() - 15 * 60e3).toISOString();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM tentativas_login WHERE quando > ?').bind(desde).first();
  if (n >= 5) throw new HttpError(429, 'Muitas tentativas. Espere 15 minutos.');

  if (!igual(await hashPin(pin, c.pin_salt), c.pin_hash)) {
    await env.DB.prepare('INSERT INTO tentativas_login (quando) VALUES (?)').bind(new Date().toISOString()).run();
    throw new HttpError(401, 'PIN incorreto');
  }
  await env.DB.prepare('DELETE FROM tentativas_login').run();
  const payload = `eu.${Date.now() + SESSAO_DIAS * 864e5}`;
  return json({ ok: true }, 200, { 'set-cookie': cookie(`${payload}.${await hmac(env, payload)}`, SESSAO_DIAS * 86400) });
}

async function hashPin(pin, saltHex) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: deHex(saltHex), iterations: 10000, hash: 'SHA-256' }, chave, 256));
}

function igual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function hmac(env, msg) {
  if (!env.SESSION_SECRET) throw new Error('SESSION_SECRET não configurado');
  const chave = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', chave, enc.encode(msg)));
}

async function sessaoValida(req, env) {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [quem, exp, sig] = m[1].split('.');
  if (!sig || Number(exp) < Date.now()) return false;
  return igual(sig, await hmac(env, `${quem}.${exp}`));
}

function cookie(valor, maxAge) {
  return `${COOKIE}=${valor}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}
