// Identidade visual configurável: nome da escola, logo, cores e tela de login.
// Padrões vêm do config.json (chave "identidade"); alterações feitas pelo admin ficam em data/identidade.json.
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, basename } from 'node:path';
import { config, DIR_DADOS, lerJsonSeguro } from './config.js';

export const DIR_MARCA = join(DIR_DADOS, 'marca');
mkdirSync(DIR_MARCA, { recursive: true });
const ARQUIVO = join(DIR_DADOS, 'identidade.json');

const PADRAO = {
  nomeEscola: 'Retirada Escolar', corPrimaria: '#38c808', corDestaque: '#38c808', logo: null,
  // Tela de login
  loginTitulo: 'Bem-vindo', loginMensagem: 'Entre com seu usuário e senha.', loginLogo: null, loginFundo: null, loginCorFundo: '#f4f6f3',
  // Menu do admin: cor da fonte e do passar o mouse (também a aba aberta), no modo claro e no escuro. null = cor padrão do tema.
  menuCorClaro: null, menuHoverClaro: null, menuCorEscuro: null, menuHoverEscuro: null,
  // Cores por item do menu: { <aba>: { claro: { cor, fundo, corHover, fundoHover }, escuro: {...} } }; ausente = cor geral acima.
  menuItens: {},
};
/** Propriedades de cada item do menu e a variável CSS que cada uma alimenta em admin.css. */
const PROPS_ITEM = { cor: 'mi-cor', fundo: 'mi-fundo', corHover: 'mi-cor-h', fundoHover: 'mi-fundo-h' };
const ABA = /^[a-z][a-z0-9-]{0,30}$/;
/** Cores do menu e o padrão do tema de cada uma (o mesmo de tema.css: --ink-muted e --ink). */
export const CORES_MENU = {
  menuCorClaro: { padrao: '#6e6e73', variavel: 'ink-muted' }, menuHoverClaro: { padrao: '#1d1d1f', variavel: 'ink' },
  menuCorEscuro: { padrao: '#a1a1a6', variavel: 'ink-muted' }, menuHoverEscuro: { padrao: '#f5f5f7', variavel: 'ink' },
};
// Padrões antigos (azul Apple e verde da logo anterior): quem nunca personalizou passa para a paleta atual.
const PADRAO_ANTIGO = { corPrimaria: ['#0066cc', '#6cbd45'], corDestaque: ['#0071e3', '#6cbd45'], loginCorFundo: ['#f5f5f7'] };
const HEX = /^#[0-9a-f]{6}$/i;

// Toda imagem enviada tem limite de 100 KB (logos e fundo do login também).
// Logos: horizontal ~4:1, SVG ou PNG transparente. Fundo: 1920×1080, JPG/WEBP (o admin comprime antes de enviar).
export const LOGO_MAX_BYTES = 100 * 1024;
export const FUNDO_MAX_BYTES = 100 * 1024;
const TIPOS_LOGO = { 'image/png': 'png', 'image/svg+xml': 'svg', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const TIPOS_FUNDO = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function obterIdentidade() {
  const salvo = lerJsonSeguro(ARQUIVO);
  const base = { ...(config.identidade || {}) };
  for (const [k, lista] of Object.entries(PADRAO_ANTIGO)) {
    if (lista.includes(String(salvo[k] || '').toLowerCase())) delete salvo[k];
    if (lista.includes(String(base[k] || '').toLowerCase())) delete base[k];
  }
  return { ...PADRAO, ...base, ...salvo };
}

const erro = (msg) => Object.assign(new Error(msg), { status: 400 });

function gravarImagem(dataUrl, prefixo, tipos, maxBytes, rotulo) {
  const m = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(dataUrl);
  const ext = m && tipos[m[1]];
  if (!ext) throw erro(`${rotulo}: formato não aceito (${Object.values(tipos).join(', ').toUpperCase()})`);
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > maxBytes) throw erro(`${rotulo} acima de ${Math.round(maxBytes / 1024)} KB`);
  const nome = `${prefixo}-${Date.now()}.${ext}`;
  writeFileSync(join(DIR_MARCA, nome), buf);
  return nome;
}

function apagarArquivo(nome) {
  if (nome) try { unlinkSync(join(DIR_MARCA, basename(nome))); } catch {}
}

export function salvarIdentidade(dados) {
  const atual = obterIdentidade();
  const novo = { ...atual };
  const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

  if (texto(dados.nomeEscola, 80)) novo.nomeEscola = texto(dados.nomeEscola, 80);
  if (dados.loginTitulo !== undefined) novo.loginTitulo = texto(dados.loginTitulo, 80) || PADRAO.loginTitulo;
  if (dados.loginMensagem !== undefined) novo.loginMensagem = texto(dados.loginMensagem, 240);

  for (const k of ['corPrimaria', 'corDestaque', 'loginCorFundo']) {
    if (dados[k] !== undefined) {
      if (!HEX.test(dados[k])) throw erro(`Cor inválida: ${dados[k]} (use #RRGGBB)`);
      novo[k] = dados[k].toLowerCase();
    }
  }

  // Cores do menu: vazio/null volta ao padrão do tema.
  for (const k of Object.keys(CORES_MENU)) {
    if (dados[k] === undefined) continue;
    if (dados[k] === null || dados[k] === '') { novo[k] = null; continue; }
    if (!HEX.test(dados[k])) throw erro(`Cor inválida: ${dados[k]} (use #RRGGBB)`);
    novo[k] = dados[k].toLowerCase();
  }

  // Cores por item do menu: substitui o conjunto inteiro; só guarda o que tem cor.
  if (dados.menuItens !== undefined) {
    if (!dados.menuItens || typeof dados.menuItens !== 'object' || Array.isArray(dados.menuItens)) throw erro('Cores do menu inválidas');
    const limpo = {};
    for (const [aba, modos] of Object.entries(dados.menuItens).slice(0, 40)) {
      if (!ABA.test(aba)) throw erro(`Item do menu inválido: ${aba}`);
      const item = {};
      for (const modo of ['claro', 'escuro']) {
        const c = {};
        for (const p of Object.keys(PROPS_ITEM)) {
          const v = modos?.[modo]?.[p];
          if (v === undefined || v === null || v === '') continue;
          if (!HEX.test(v)) throw erro(`Cor inválida: ${v} (use #RRGGBB)`);
          c[p] = v.toLowerCase();
        }
        if (Object.keys(c).length) item[modo] = c;
      }
      if (Object.keys(item).length) limpo[aba] = item;
    }
    novo.menuItens = limpo;
  }

  // Arquivos: [campo salvo, campo enviado, flag remover, prefixo, tipos, limite, rótulo]
  const arquivos = [
    ['logo', dados.logo, dados.removerLogo, 'logo', TIPOS_LOGO, LOGO_MAX_BYTES, 'Logo'],
    ['loginLogo', dados.loginLogoNovo, dados.removerLoginLogo, 'login-logo', TIPOS_LOGO, LOGO_MAX_BYTES, 'Logo do login'],
    ['loginFundo', dados.loginFundoNovo, dados.removerLoginFundo, 'login-fundo', TIPOS_FUNDO, FUNDO_MAX_BYTES, 'Imagem de fundo'],
  ];
  for (const [campo, enviado, remover, prefixo, tipos, max, rotulo] of arquivos) {
    if (enviado) {
      novo[campo] = gravarImagem(enviado, prefixo, tipos, max, rotulo);
      apagarArquivo(atual[campo]);
    } else if (remover) {
      apagarArquivo(atual[campo]);
      novo[campo] = null;
    }
  }
  writeFileSync(ARQUIVO, JSON.stringify(novo, null, 2));
  return novo;
}

/** Cor de texto legível (preto/branco) sobre uma cor de fundo, pelo contraste WCAG. */
export function corTextoSobre(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? '#ffffff' : '#1d1d1f';
}

/**
 * Cores próprias de cada item do menu. Os dois modos declaram as 4 variáveis; "initial" (sem valor) faz o admin.css
 * cair na cor geral, e impede a cor do claro de vazar para o escuro.
 */
function cssItensMenu(itens = {}) {
  const decl = (cores) => Object.entries(PROPS_ITEM).map(([p, v]) => `--${v}: ${HEX.test(cores?.[p] || '') ? cores[p] : 'initial'};`).join(' ');
  return Object.entries(itens).filter(([aba]) => ABA.test(aba)).map(([aba, m]) =>
    `nav button[data-aba="${aba}"] { ${decl(m.claro)} }\n:root[data-tema="escuro"] nav button[data-aba="${aba}"] { ${decl(m.escuro)} }\n`).join('');
}

export function cssIdentidade() {
  const i = obterIdentidade();
  // Sem cor escolhida, usa a variável do tema; o bloco do escuro sempre é emitido para a cor do claro não vazar para ele.
  const menu = (k) => i[k] || `var(--${CORES_MENU[k].variavel})`;
  return `:root {
  --menu-texto: ${menu('menuCorClaro')};
  --menu-hover: ${menu('menuHoverClaro')};
  --primaria: ${i.corPrimaria};
  --primaria-texto: ${corTextoSobre(i.corPrimaria)};
  --destaque: ${i.corDestaque};
  --destaque-texto: ${corTextoSobre(i.corDestaque)};
  --login-fundo: ${i.loginCorFundo};
  --login-imagem: ${i.loginFundo ? `url("/marca/${encodeURIComponent(i.loginFundo)}")` : 'none'};
}
:root[data-tema="escuro"] {
  --menu-texto: ${menu('menuCorEscuro')};
  --menu-hover: ${menu('menuHoverEscuro')};
}\n${cssItensMenu(i.menuItens)}`;
}
