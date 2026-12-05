// O que os instaladores (.exe e pacote Linux) levam embutido, a partir do config.json do fornecedor.
// Nunca embute a chave PRIVADA nem o segredo legado: a escola recebe só a chave PÚBLICA (confere tokens
// e atualizações, não gera), o login/hash do licenciador e as chaves de backup.
export function montarEmbutido(cfg) {
  const inst = cfg.instalador;
  if (!inst?.licenca && !inst?.backup) return null;
  const e = {};
  if (inst.licenca) {
    const chavePublica = cfg.licenca?.chavePublica || inst.licenca.chavePublica;
    if (!chavePublica) throw new Error('Sem chave pública Ed25519 (config.json → licenca.chavePublica). Rode: npm run licenca:configurar -- --chaves');
    e.licenca = { chavePublica, licenciadorLogin: inst.licenca.licenciadorLogin, licenciadorSenhaHash: inst.licenca.licenciadorSenhaHash };
  }
  if (inst.backup) e.backup = inst.backup;
  if (inst.email?.manterAtivaPara) e.email = { manterAtivaPara: inst.email.manterAtivaPara };
  return e;
}
