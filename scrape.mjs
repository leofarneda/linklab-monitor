// Coleta os desafios abertos da LinkLab (ACATE) a partir da view compartilhada do Airtable.
// Saídas:
//   data/desafios.json  -> lista atual de desafios abertos
//   data/novos.json     -> desafios que apareceram nesta execução (comparado com a anterior)
//   data/historico/AAAA-MM-DD.json -> foto do dia
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const URL = 'https://airtable.com/appdJOtbs0twDqq6k/shrvLctkDDJT7Ckgs/tblp5U2EFJzm4uAQb';
const DATA = 'data';
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

const norm = (s) => (s || '').toString().replace(/\s+/g, ' ').trim();
const chave = (d) => norm(d.nome).toLowerCase();

function textoCelula(v) {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(textoCelula).filter(Boolean).join('; ');
  if (typeof v === 'object') return v.name || v.text || v.url || v.filename || '';
  return '';
}

// 1) Tentativa principal: JSON que o próprio Airtable carrega (readSharedViewData)
function dePayload(json) {
  const tabela = json?.data?.table;
  if (!tabela?.columns || !tabela?.rows) return null;
  const cols = Object.fromEntries(tabela.columns.map((c) => [c.id, c.name]));
  return tabela.rows.map((r) => {
    const campos = {};
    for (const [id, v] of Object.entries(r.cellValuesByColumnId || {})) campos[cols[id] || id] = textoCelula(v);
    return campos;
  });
}

// 2) Fallback: texto visível da galeria (rolando a lista virtualizada)
async function doTexto(page) {
  const blocos = await page.evaluate(async () => {
    const vistos = {};
    const scs = [...document.querySelectorAll('*')].filter(
      (e) => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)
    );
    const sc = scs.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement;
    for (let y = 0; y <= sc.scrollHeight + 2000; y += 400) {
      sc.scrollTop = y;
      await new Promise((r) => setTimeout(r, 700));
      for (const p of document.body.innerText.split(/\nMaterial complementar\n?/)) {
        const t = p.replace(/^[\s\S]*?\nSort\n/, '').trim();
        const k = t.split('\n')[0];
        if (k && /Prazo de inscri/.test(t) && !vistos[k]) vistos[k] = t;
      }
    }
    return Object.values(vistos);
  });
  return blocos.map((t) => {
    const pega = (rot, prox) => {
      const m = t.match(new RegExp(rot + '\\n([\\s\\S]*?)\\n(' + prox + ')'));
      return m ? m[1].trim() : '';
    };
    return {
      Nome: t.split('\n')[0],
      'Título': pega('Título', 'Descrição'),
      'Descrição': pega('Descrição', 'Palavras-chaves'),
      'Palavras-chaves': pega('Palavras-chaves', 'Prazo de inscrição'),
      'Prazo de inscrição': (t.match(/Prazo de inscrição\n([^\n]+)/) || [])[1] || '',
    };
  });
}

function padroniza(campos) {
  const get = (...nomes) => {
    for (const n of nomes) {
      const k = Object.keys(campos).find((c) => c.toLowerCase().startsWith(n.toLowerCase()));
      if (k && campos[k]) return norm(campos[k]);
    }
    return '';
  };
  const nome = get('Nome', 'Name', 'Desafio') || Object.values(campos)[0] || '';
  return {
    nome,
    empresa: nome.includes(' - ') ? nome.split(' - ')[0].trim() : get('Empresa', 'Corporate'),
    titulo: get('Título', 'Titulo'),
    descricao: get('Descrição', 'Descricao'),
    palavras_chave: get('Palavras'),
    prazo: get('Prazo'),
  };
}

const browser = await chromium.launch();
const page = await browser.newPage({ locale: 'pt-BR' });
let linhas = null;
page.on('response', async (resp) => {
  if (!resp.url().includes('readSharedViewData')) return;
  try {
    linhas = dePayload(await resp.json()) || linhas;
  } catch {}
});
await page.goto(URL, { waitUntil: 'networkidle', timeout: 90000 });
await page.waitForTimeout(3000);
if (!linhas?.length) {
  console.log('Payload JSON não capturado; usando texto da página.');
  linhas = await doTexto(page);
}
await browser.close();

const desafios = linhas.map(padroniza).filter((d) => d.nome);
if (!desafios.length) {
  console.error('Nenhum desafio encontrado — a página pode ter mudado.');
  process.exit(1);
}

fs.mkdirSync(path.join(DATA, 'historico'), { recursive: true });
const arqAtual = path.join(DATA, 'desafios.json');
const anteriores = fs.existsSync(arqAtual) ? JSON.parse(fs.readFileSync(arqAtual, 'utf8')).desafios : [];
const conhecidos = new Set(anteriores.map(chave));
const novos = desafios.filter((d) => !conhecidos.has(chave(d)));
const encerrados = anteriores.filter((d) => !desafios.some((x) => chave(x) === chave(d))).map((d) => d.nome);

fs.writeFileSync(arqAtual, JSON.stringify({ atualizado_em: hoje, total: desafios.length, desafios }, null, 2));
fs.writeFileSync(path.join(DATA, 'historico', `${hoje}.json`), JSON.stringify(desafios, null, 2));
if (novos.length || encerrados.length || !fs.existsSync(path.join(DATA, 'novos.json'))) {
  fs.writeFileSync(path.join(DATA, 'novos.json'), JSON.stringify({ data: hoje, novos, encerrados }, null, 2));
}
console.log(`${desafios.length} abertos | ${novos.length} novos | ${encerrados.length} encerrados`);
