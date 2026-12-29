# Meu dinheiro 💸

App simples para controlar gastos e entradas, com foco no cartão de crédito pago em duas partes.
Roda como site e pode ser instalado no celular (PWA).

- **Front:** HTML + CSS + JS puro (`public/`)
- **API:** Cloudflare Worker (`src/index.js`)
- **Banco:** Cloudflare D1 (`migrations/`)

## Como funciona

- **Lançar:** gasto ou entrada, valor, categoria, forma de pagamento, data e descrição.
  No crédito dá para parcelar: cada parcela cai numa fatura e conta como gasto no seu mês.
- **Início:** quanto sobrou no mês, entradas x gastos, gráfico por categoria, alerta quando
  uma categoria sobe em relação ao mês anterior e últimos lançamentos.
- **Investir:** lance um gasto na categoria **Investimento** (Pix, débito ou crédito) e veja a soma do mês, do ano, o total e os últimos 6 meses.
- **Recorrentes x não recorrentes:** iFood, Mensalidades, Gasolina e Assinaturas aparecem mês a mês (6 meses, com média); o resto fica em não recorrentes. A lista fica em `RECORRENTES`, no `public/app.js`.
- **Saldo em conta:** informe uma vez quanto tem na conta; o app atualiza com entradas, gastos no débito/Pix e pagamentos de fatura.
- **Cartão:** fatura aberta, o que já foi pago e o **gasto desde o último pagamento**
  (o valor da próxima parte). Registre cada pagamento (Parte 1 no início do mês,
  Parte 2 depois do fechamento) e veja o histórico e as parcelas futuras.
- Compra até o dia do fechamento (14) entra na fatura do mês; depois disso, na do mês seguinte.
  Os dias ficam em `wrangler.toml` (`DIA_FECHAMENTO` e `DIA_VENCIMENTO`).

## Atualizar depois de mudanças

Quando aparecer um arquivo novo em `migrations/`, rode antes do deploy:

```powershell
npm run db:migrate:remote
npm run deploy
```

## Colocar no ar (PowerShell)

O banco D1 `gastos` já existe e já tem o PIN configurado. Falta só publicar:

```powershell
npm install
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" | npx wrangler secret put SESSION_SECRET
npm run deploy
```

O app fica em `https://gastos.gustavofurtado.workers.dev`.

## Trocar o PIN

```powershell
node scripts/definir-pin.mjs 123456
npm run db:seed:remote
```

## Rodar no PC

```powershell
Copy-Item .dev.vars.example .dev.vars
npm run db:migrate:local
node scripts/definir-pin.mjs 1234
npm run db:seed:local
npm run dev
```

Abra http://localhost:8787.

> `seed.sql` e `.dev.vars` estão no `.gitignore`.
