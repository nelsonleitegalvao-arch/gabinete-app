'use strict';
// Gabinete – app. Aqui só há telas: nenhum dado, nome ou senha. Quem calcula e grava é sempre o script da planilha.
{
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const LS = localStorage, dois = n => String(n).padStart(2, '0');
const isoDe = d => d.getFullYear() + '-' + dois(d.getMonth() + 1) + '-' + dois(d.getDate()), hojeISO = () => isoDe(new Date());
const diaISO = n => { const d = new Date(); d.setDate(d.getDate() + n); return isoDe(d); };
const ddmm = () => { const h = hojeISO(); return h.slice(8, 10) + '/' + h.slice(5, 7); };
const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const espera = ms => new Promise(r => setTimeout(r, ms));
// Botões: data-ac guarda a ação e os dados. Assim a página não precisa aceitar código dentro do HTML.
const ac = (...a) => `data-ac="${esc(JSON.stringify(a))}"`;

// ---------- cofre: o acesso e a última tela Hoje, criptografados com a digital (ou com o PIN, onde não há digital) ----------
const APP = 'Gabinete';
const b64 = a => { a = new Uint8Array(a); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), b64u = a => b64(a).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sorte = n => crypto.getRandomValues(new Uint8Array(n));
let K = null, con = null, vida = 0; // vida muda a cada bloqueio: resposta de antes do bloqueio é ignorada
async function chaveDoPin(pin, sal) {
  const m = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 600000 }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function cifrar(obj, k = K) { const iv = sorte(12); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(obj)))); }
async function decifrar(v, k = K) { const [iv, c] = v.split('.'); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(iv) }, k, un64(c)))); }
async function guardar(nome, obj) { const k = K; if (!k) return; const v = await cifrar(obj, k); if (K === k) LS.setItem(nome, v); }
const ler = (nome, k = K) => LS.getItem(nome) ? decifrar(LS.getItem(nome), k) : Promise.resolve(null);
function esquecer() { soltarDigital(digGuardada()); ['gp_sal', 'gp_dig', 'gp_con', 'gp_hoje', 'gp_erros', 'gp_login', 'gp_depois'].forEach(k => LS.removeItem(k)); limpar(); guardado = null; }
let guardado = null; // rascunhos durante o bloqueio, criptografados e só na memória
function limpar() {
  vida++; K = con = null; contatos = oracao = ficha = leitura = chamadas = aberta = ends = null; ideias = []; tarefas = []; agendas = []; rascunho = {}; adiado = {}; pend = {}; ids = {};
  feito = {}; tHoje = 0; pilha = []; mostrarTodos = soPG = false; ctAberto = null; oraAtual = 'lista'; ultimaBusca = '';
  document.body.classList.remove('com-folha'); $('folha').innerHTML = ''; $('msg').className = 'msg'; $('msg').textContent = '';
  ['hoje', 'contato', 'oracao', 'chamadas', 'ideias', 'script'].forEach(p => { $(p).innerHTML = '<div class="carregando">Carregando…</div>'; $(p).classList.remove('antigo', 'falhou'); });
  ['fRes', 'fFicha', 'eRes'].forEach(p => { $(p).innerHTML = ''; }); $('fBusca').value = $('eBusca').value = '';
}

// ---------- digital: a chave do cofre sai do próprio celular, só depois da digital (ou do bloqueio de tela) ----------
async function temDigital() { try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; } }
const semDigital = () => Object.assign(new Error('Este aparelho não libera a digital para o app.'), { sem: true });
const erroDigital = e => e.name === 'NotAllowedError' ? 'A digital não foi confirmada. Toque para tentar de novo.' : e.sem || e.rede || e.cod ? e.message : 'Não consegui usar a digital. Tente de novo.';
async function criarDigital() {
  const sal = sorte(32), c = await navigator.credentials.create({ publicKey: { challenge: sorte(32), rp: { id: location.hostname, name: APP }, user: { id: sorte(16), name: APP, displayName: APP }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000,
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' }, extensions: { prf: { eval: { first: sal } } } } });
  const d = { id: b64(c.rawId), sal: b64(sal) }, p = c.getClientExtensionResults().prf;
  if (!p || !(p.enabled || p.results)) { soltarDigital(d); throw semDigital(); }
  return d;
}
let abDig = null;
async function lerDigital(d) {
  if (abDig) abDig.abort(); const ab = abDig = new AbortController();
  const c = await navigator.credentials.get({ signal: ab.signal, publicKey: { challenge: sorte(32), rpId: location.hostname, timeout: 60000, userVerification: 'required', allowCredentials: [{ type: 'public-key', id: un64(d.id), transports: ['internal'] }], extensions: { prf: { eval: { first: un64(d.sal) } } } } });
  const p = c.getClientExtensionResults().prf; if (!p || !p.results || !p.results.first) throw semDigital();
  const m = await crypto.subtle.importKey('raw', p.results.first, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: un64(d.sal), info: new TextEncoder().encode('gp-cofre') }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const digGuardada = () => { try { return JSON.parse(LS.getItem('gp_dig')); } catch { return null; } };
// Avisa o gerenciador de senhas do celular que esta chave não serve mais.
function soltarDigital(d) { try { if (d && PublicKeyCredential.signalUnknownCredential) PublicKeyCredential.signalUnknownCredential({ rpId: location.hostname, credentialId: b64(un64(d.id)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }).catch(() => { }); } catch { } }
// Troca a chave do cofre: prepara tudo antes e grava de uma vez.
async function trocarCofre(k, c, marca) {
  const h = K ? await ler('gp_hoje').catch(() => null) : null, r = K && guardado ? await decifrar(guardado).catch(() => null) : null, velha = digGuardada();
  const v = { gp_con: await cifrar(c, k), ...(h ? { gp_hoje: await cifrar(h, k) } : {}), ...marca }; if (r) guardado = await cifrar(r, k);
  ['gp_sal', 'gp_dig', 'gp_hoje', 'gp_erros'].forEach(n => LS.removeItem(n)); Object.keys(v).forEach(n => LS.setItem(n, v[n]));
  K = k; con = c; if (velha) soltarDigital(velha);
}

// ---------- entrar ----------
function tranca(h) { $('tranca').firstElementChild.innerHTML = '<img src="icone-192.png" alt="">' + h; $('tranca').classList.add('on'); $('app').inert = true; const i = $('tranca').querySelector('input'); if (i) i.focus(); }
const erroT = t => { const e = $('er'); if (e) e.textContent = t; };
const ER = '<div class="er" id="er" role="alert"></div>', campoPin = (id, r) => `<input id="${id}" class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" aria-label="${r}">`;
function telaLogin(m) {
  tranca(`<h1>Gabinete</h1><p>Entre com a sua conta Google. Só a conta dona da planilha tem acesso.</p><button id="ggl">Entrar com o Google</button>${ER}`);
  erroT(m || ''); $('ggl').onclick = async () => {
    if (!navigator.onLine) return erroT('Você está sem internet.');
    $('ggl').disabled = true;
    const l = { state: b64u(sorte(24)), nonce: b64u(sorte(24)), ver: b64u(sorte(48)), t: Date.now() };
    LS.setItem('gp_login', JSON.stringify(l));
    const des = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(l.ver)));
    location.replace(CFG.login + '?' + new URLSearchParams({ client_id: CFG.cliente, redirect_uri: CFG.app, response_type: 'code', scope: 'openid email', state: l.state, nonce: l.nonce, code_challenge: des, code_challenge_method: 'S256', prompt: 'select_account' }));
  };
}
async function voltaDoGoogle(q) {
  let l = null; try { l = JSON.parse(LS.getItem('gp_login')); } catch { }
  LS.removeItem('gp_login');
  if (q.get('error')) return telaLogin('A entrada foi cancelada.');
  if (!l || q.get('state') !== l.state || Date.now() - l.t > 15 * 60000) return telaLogin('A entrada venceu. Tente de novo.');
  tranca('<h1>Gabinete</h1><p>Confirmando a entrada…</p>');
  try {
    const s = await pedir({ fn: 'entrar', code: q.get('code'), ver: l.ver, nonce: l.nonce });
    if (temCofre()) telaAbrir(s); else if (await temDigital()) telaNovaDigital(s, entrar); else telaCriarPin(s);
  } catch (e) { telaLogin(e.message); }
}
const temCofre = () => !!(LS.getItem('gp_con') && (LS.getItem('gp_sal') || digGuardada()));
const telaAbrir = nova => digGuardada() ? telaDigital(nova) : telaPin(nova);
function telaNovaDigital(c, fim, nao) {
  let d = null, k = null;
  tranca(`<h1>Abrir com a digital</h1><p>O celular vai pedir a digital duas vezes: uma para criar o acesso e outra para conferir.</p><button id="dg">Usar a digital</button>${ER}<button class="lv" id="nao">${nao ? 'Agora não' : 'Usar um PIN'}</button>`);
  const b = $('dg'); $('nao').onclick = nao || (() => telaCriarPin(c));
  b.onclick = async () => {
    b.disabled = true; erroT('');
    try { d = d || await criarDigital(); k = k || await lerDigital(d); if ($('dg') !== b) return; await trocarCofre(k, c, { gp_dig: JSON.stringify(d) }); fim(); }
    catch (e) { if ($('dg') !== b || e.name === 'AbortError') return; b.disabled = false; if (e.sem) { soltarDigital(d); d = null; } erroT(erroDigital(e) + (e.sem ? (nao ? ' Continue com o PIN.' : ' Use um PIN.') : '')); }
  };
}
function telaDigital(nova) {
  tranca(`<h1>Gabinete</h1><p>Use a digital para abrir.</p><button id="dg">Abrir com a digital</button>${ER}<button class="lv" id="esq">Não consigo abrir</button>`);
  const b = $('dg'), vai = async so => {
    b.disabled = true; erroT('');
    try {
      const k = await lerDigital(digGuardada()), c = await ler('gp_con', k); if ($('dg') !== b) return;
      K = k; con = nova || c; if (nova) await guardar('gp_con', nova);
      if (con.ate < Date.now()) { limpar(); return telaLogin('Já faz 30 dias. Entre de novo com o Google.'); }
      entrar();
    } catch (e) { if ($('dg') !== b) return; b.disabled = false; if (!so) erroT(erroDigital(e)); }
  };
  b.onclick = () => vai(); esqueceu(); vai(true);
}
function esqueceu() { $('esq').onclick = () => { if ($('esq').dataset.c) { esquecer(); telaLogin(); } else { $('esq').dataset.c = 1; $('esq').textContent = 'Toque de novo para apagar o acesso deste celular e entrar outra vez com o Google.'; } }; }
function telaCriarPin(c, trocar) {
  tranca(`<h1>${trocar ? 'Trocar o PIN' : 'Crie um PIN de 6 números'}</h1><p>Ele será pedido sempre que o app abrir.</p>${campoPin('p1', 'PIN')}<p style="margin:14px 0 8px">Repita o PIN</p>${campoPin('p2', 'Repita o PIN')}<button id="ok2">Salvar o PIN</button>${ER}${trocar ? '<button class="lv" id="nao">Cancelar</button>' : ''}`);
  if (trocar) $('nao').onclick = destrancar;
  $('ok2').onclick = async () => {
    const p = $('p1').value; if (!/^\d{6}$/.test(p)) return erroT('Use 6 números.');
    if (/^(\d)\1{5}$/.test(p) || '01234567890 9876543210'.includes(p)) return erroT('Escolha um PIN menos óbvio.');
    if (p !== $('p2').value) return erroT('Os dois PINs não são iguais.');
    $('ok2').disabled = true; const sal = sorte(16); await trocarCofre(await chaveDoPin(p, sal), c, { gp_sal: b64(sal), gp_erros: '0', ...(trocar ? { gp_depois: '1' } : {}) });
    if (trocar) { destrancar(); botoesAcesso(); aviso('Agora o app abre com o PIN novo.'); } else entrar();
  };
}
function telaPin(nova) {
  tranca(`<h1>Gabinete</h1><p>Digite o PIN</p>${campoPin('p1', 'PIN')}${ER}<button class="lv" id="esq">Esqueci o PIN</button>`);
  $('p1').oninput = async () => {
    const p = $('p1').value; if (p.length < 6) return;
    $('p1').disabled = true; let k, c;
    try { k = await chaveDoPin(p, un64(LS.getItem('gp_sal'))); c = await ler('gp_con', k); } catch { c = null; }
    if (!c) {
      const n = Number(LS.getItem('gp_erros') || 0) + 1; LS.setItem('gp_erros', n);
      if (n >= 10) { esquecer(); return telaLogin('Dez erros: o acesso foi apagado deste celular. Seus dados continuam na planilha.'); }
      $('p1').disabled = false; $('p1').value = ''; $('p1').focus(); return erroT('PIN errado.' + (n >= 5 ? ` Restam ${10 - n} tentativas.` : ''));
    }
    LS.setItem('gp_erros', '0'); K = k; con = nova || c; if (nova) await guardar('gp_con', nova);
    if (con.ate < Date.now()) { limpar(); return telaLogin('Já faz 30 dias. Entre de novo com o Google.'); }
    if (!LS.getItem('gp_depois') && await temDigital()) return telaNovaDigital(con, () => { entrar(); aviso('Pronto: agora o app abre com a digital.'); }, () => { LS.setItem('gp_depois', '1'); entrar(); });
    entrar();
  };
  esqueceu();
}
function destrancar() { $('tranca').classList.remove('on'); $('tranca').firstElementChild.innerHTML = ''; $('app').inert = false; }
async function entrar() {
  destrancar(); if (guardado) { rascunho = await decifrar(guardado).catch(() => ({})); guardado = null; }
  const h = await ler('gp_hoje').catch(() => null); if (!K) return;
  if (h && !feito.hoje) { $('hoje').dataset.hora = memHora(h.t); mostrar('hoje', h.d, true); }
  abrir('hoje', true);
}
let saiu = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { saiu = Date.now(); return; }
  if (!K) return;
  if (Date.now() - saiu > 5 * 60000) { const r = rascunho, k = K; limpar(); guardado = Object.keys(r).length ? await cifrar(r, k) : null; telaAbrir(); }
  else if (atual === 'hoje' && Date.now() - tHoje > 120000 && !digitando('hoje')) carregar('hoje');
});
const memHora = t => { const d = new Date(t), hm = dois(d.getHours()) + ':' + dois(d.getMinutes()); return d.toDateString() === new Date().toDateString() ? 'hoje, ' + hm : dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + ' ' + hm; };

// ---------- conversa com a planilha ----------
const LEITURA = ['celHoje', 'celContatos', 'celFichasBuscar', 'celFicha', 'celOracao', 'celOracaoPGLer', 'celChamadas', 'celChamada', 'celPedidos', 'celIdeias', 'celEnderecos', 'sair', 'sairDeTodos'];
let ids = {};
async function pedir(corpo) {
  const ab = new AbortController(), t = setTimeout(() => ab.abort(), 70000); let o;
  try { const r = await fetch(CFG.porta, { method: 'POST', body: JSON.stringify(corpo), signal: ab.signal, credentials: 'omit' }); o = await r.json(); }
  catch { const e = new Error('Sem conexão com a planilha.'); e.rede = true; throw e; }
  finally { clearTimeout(t); }
  if (!o.ok) { const e = new Error(o.erro || 'Erro na planilha.'); e.cod = o.cod; e.rede = o.cod === 'andando' || o.cod === 'fora'; throw e; }
  return o.r;
}
// Uma gravação que ficou sem resposta é repetida com o mesmo número: a porta não deixa gravar duas vezes.
async function api(fn, args) {
  const v = vida, grava = !LEITURA.includes(fn), ch = fn + JSON.stringify(args), k = con.k;
  const id = grava ? (ids[ch] = ids[ch] || crypto.randomUUID()) : undefined;
  for (let n = 0; ; n++) {
    try { const r = await pedir({ k, fn, args, id }); if (v !== vida) throw new Error('velho'); delete ids[ch]; return r; }
    catch (e) {
      if (v !== vida) { e.velho = true; throw e; }
      if (e.cod === 'login') { limpar(); telaLogin(e.message); e.velho = true; throw e; }
      if (!e.rede) { delete ids[ch]; throw e; }
      if (!navigator.onLine || n >= (e.cod === 'andando' ? 8 : 2)) { if (grava) e.message += ' Se tocar de novo, não grava duas vezes.'; throw e; }
      await espera(e.cod === 'andando' ? 4000 : 1500);
      if (v !== vida) { e.velho = true; throw e; }
    }
  }
}
async function chamar(fn, args, ok, botao, falha) {
  if (botao) botao.disabled = true;
  try {
    const r = await api(fn, args || []);
    if (r === null) { aviso('Gravado.'); fecharFolha(); return carregar(atual); }
    if (r && r.aviso) aviso(r.aviso); ok(r);
  } catch (e) { if (!e.velho) { aviso(e.message, true); if (falha) falha(e); } }
  finally { if (botao) botao.disabled = false; }
}
// Resposta imediata: a tela muda na hora e a gravação segue por trás.
let pend = {};
async function otimista(grupo, fn, args, ok, recarregar, chave, valor) {
  pend[grupo] = (pend[grupo] || 0) + 1; if (chave && valor) rascunho[chave] = valor;
  try { const r = await api(fn, args); pend[grupo]--; if (chave) largar(chave, valor); if (r === null) return recarregar(); if (r.aviso) aviso(r.aviso); if (!pend[grupo]) ok(r); }
  catch (e) { if (e.velho) return; pend[grupo]--; aviso('Não gravou: ' + e.message, true); if (grupo === 'contato') ctAberto = String(args[0]); recarregar(); }
}
let tMsg;
function aviso(t, erro) { const m = $('msg'); m.textContent = t; m.className = 'msg ' + (erro ? 'erro' : 'ok'); clearTimeout(tMsg); tMsg = setTimeout(() => { m.className = 'msg'; }, erro ? 8000 : 4000); }
function confirma(b, t, verde) { if (b.classList.contains('confirmar')) return true; b.classList.add('confirmar'); if (verde) b.classList.add('cv'); b.textContent = t; return false; }

// ---------- navegação ----------
const TITULOS = { hoje: 'Hoje', contato: 'Contatos', oracao: 'Oração', ficha: 'Fichas', outros: 'Mais', chamadas: 'Chamadas', enderecos: 'Endereços', ideias: 'Ideias', script: 'Rotinas da planilha' };
const DE_MAIS = ['chamadas', 'enderecos', 'ideias', 'script'], SEM_ATUALIZAR = ['ficha', 'outros', 'enderecos'];
let atual = 'hoje', pilha = [], feito = {};
function abrir(p, raiz) {
  if (p === 'outros') botoesAcesso();
  if (!raiz && p !== atual) pilha.push(atual);
  atual = p; const aba = DE_MAIS.includes(p) ? 'outros' : p;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('ativo', b.dataset.p === aba));
  document.querySelectorAll('.parte').forEach(s => s.classList.toggle('ativa', s.id === p));
  $('abaAtual').textContent = TITULOS[p]; $('topo').classList.toggle('sub-tela', pilha.length > 0); $('recarrega').style.visibility = SEM_ATUALIZAR.includes(p) ? 'hidden' : '';
  scrollTo(0, 0);
  if (!feito[p]) carregar(p); else if (p === 'hoje' && Date.now() - tHoje > 120000) carregar(p);
}
const TELAS = { hoje: 'celHoje', contato: 'celContatos', oracao: 'celOracao', chamadas: 'celChamadas', ideias: 'celIdeias', script: 'celPedidos' };
function carregar(p) {
  if (p === 'ficha') return setTimeout(() => $('fBusca').focus(), 50);
  if (p === 'enderecos') { feito[p] = true; endCarregar(desenharEnderecos); return setTimeout(() => $('eBusca').focus(), 50); }
  if (p === 'oracao' && oraAtual === 'ler') return oraModo('ler');
  if (!TELAS[p]) return;
  const ja = feito[p]; feito[p] = true;
  chamar(TELAS[p], [], d => mostrar(p, d), null, e => {
    feito[p] = false; const s = $(p);
    if (s.classList.contains('antigo')) s.classList.add('falhou');
    else if (!ja && !s.querySelector('.cartao')) s.innerHTML = `<div class="cartao"><div class="sub">${esc(e.message)}</div><button class="botao leve" ${ac('recarregar')}>Tentar de novo</button></div>`;
    else feito[p] = ja;
  });
}
const recarregar = () => { aviso('Atualizando…'); carregar(atual); };
function voltar() { if (document.body.classList.contains('com-folha')) { fecharFolha(); return true; } if (pilha.length) { abrir(pilha.pop(), true); return true; } if (atual !== 'hoje') { abrir('hoje', true); return true; } return false; }
// O botão Voltar do celular volta de tela em vez de fechar o app.
addEventListener('popstate', () => { if (K && !$('tranca').classList.contains('on') && voltar()) history.pushState(1, ''); });

// Redesenho: devolve o que estava digitado e espera se a pessoa estiver digitando naquela tela.
let rascunho = {}, adiado = {}, tHoje = 0;
const digitando = p => { const f = document.activeElement; return f && $(p).contains(f) && /^(INPUT|TEXTAREA)$/.test(f.tagName) ? f : null; };
function mostrar(p, d, velho, ja) {
  const s = $(p), foco = !velho && !ja && digitando(p);
  if (foco) {
    const primeiro = !adiado[p]; adiado[p] = { d }; const v = vida;
    if (primeiro) foco.addEventListener('blur', () => setTimeout(() => { const a = adiado[p]; delete adiado[p]; if (a && v === vida) mostrar(p, a.d); }, 400), { once: true });
    return;
  }
  delete adiado[p]; DES[p](d); if (!velho) feito[p] = true;
  if (!ja) { s.classList.toggle('antigo', !!velho); s.classList.remove('falhou'); }
  if (p === 'hoje' && !velho) { tHoje = Date.now(); guardar('gp_hoje', { t: tHoje, d }).catch(() => { }); }
  restaurar(s); if (p === 'contato' || p === 'oracao') filtrar(p);
}
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.k; if (k) rascunho[k] = e.target.value; });
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.k; if (k) rascunho[k] = e.target.value; });
function restaurar(s) { s.querySelectorAll('[data-k]').forEach(c => { const k = c.dataset.k; if (rascunho[k] == null) return; c.value = rascunho[k]; const x = c.closest('.extra'); if (x) x.classList.add('aberto'); }); }
function largar(k, valor) { if (rascunho[k] === valor) delete rascunho[k]; }
function largarTudo(pre) { Object.keys(rascunho).forEach(k => { if (k.startsWith(pre)) delete rascunho[k]; }); }

// ---------- botão +: cria de qualquer tela ----------
let agendas = [];
const REPETIR = '<option value="">Não repete</option>' + ['Diária', 'Semanal', 'Quinzenal', 'Mensal', 'Anual'].map(x => `<option>${x}</option>`).join('');
function folha(h) { $('folha').innerHTML = h; document.body.classList.add('com-folha'); $('folha').scrollTop = 0; restaurar($('folha')); }
function fecharFolha() { document.body.classList.remove('com-folha'); }
const op = (t, s, ...a) => `<button class="opcao" ${ac(...a)}>${t}${s ? `<small>${s}</small>` : ''}</button>`;
function menuNovo() { folha('<h2>Novo</h2>' + op('Tarefa', 'Entra na sua lista', 'novo', 'tarefa') + op('Evento', 'Entra na agenda', 'novo', 'evento') + op('Pedido de oração', '', 'novo', 'oracao') + op('Registro de visita ou conversa', 'Busca a ficha e abre o registro', 'novo', 'registro') + op('Ideia', '', 'novo', 'ideia')); }
function novo(t) {
  if (t === 'registro') { fecharFolha(); pilha = []; abrir('ficha', true); return $('fBusca').focus(); }
  if (t === 'ideia') { fecharFolha(); return abrir('ideias'); }
  if (t === 'tarefa') folha(`<h2>Nova tarefa</h2><label for="tfn1">Tarefa</label><input id="tfn1" data-k="t|1"><div class="duas"><div><label for="tfn2">Dia</label><input type="date" id="tfn2" data-k="t|2" value="${hojeISO()}" min="${hojeISO()}"></div><div><label for="tfn3">Repetir</label><select id="tfn3" data-k="t|3">${REPETIR}</select></div></div><button class="botao" ${ac('tfNova')}>Criar tarefa</button>`);
  if (t === 'evento') folha(`<h2>Novo evento</h2><label for="evn1">Evento</label><input id="evn1" data-k="e|1"><label for="evn2">Dia</label><input type="date" id="evn2" data-k="e|2" value="${hojeISO()}">
    <div class="duas"><div><label for="evn3">Início</label><input type="time" id="evn3" data-k="e|3"></div><div><label for="evn4">Fim (opcional)</label><input type="time" id="evn4" data-k="e|4"></div></div><div class="sub">Sem início = dia inteiro</div>
    <details style="margin-top:12px"><summary>Agenda, local e descrição</summary><label for="evn5">Agenda</label><select id="evn5" data-k="e|5"><option value="">Padrão (a sua)</option>${agendas.map(a => `<option>${esc(a)}</option>`).join('')}</select>
    <label for="evn6">Local</label><input id="evn6" data-k="e|6"><label for="evn7">Descrição</label><textarea id="evn7" data-k="e|7"></textarea><label for="evn8">Situação</label><select id="evn8" data-k="e|8"><option>Publicado</option><option>Planejado</option></select><div class="sub">Planejado = só na planilha, não vai para o Google Agenda</div></details>
    <button class="botao" ${ac('evNovo')}>Lançar evento</button>`);
  if (t === 'oracao') folha(`<h2>Novo pedido de oração</h2><label for="onNome">Nome</label><input id="onNome" data-k="o|1"><label for="onPed">Pedido</label><textarea id="onPed" data-k="o|2"></textarea><label for="onCat">Categoria</label><select id="onCat" data-k="o|3"><option value="Msg">Msg (contato, mensagem, ligação)</option><option value="PG">PG de hoje</option><option value="">Sem categoria</option></select><button class="botao" ${ac('oraNovo')}>Lançar pedido</button>`);
  const c = $('folha').querySelector('input'); if (c) c.focus();
}
const criado = (p, pre) => d => { largarTudo(pre); fecharFolha(); mostrar(p, d); };
function tfNova(b) { const t = $('tfn1').value.trim(); if (!t) return aviso('Escreva a tarefa.', true); chamar('celTarefaNova', [t, $('tfn2').value, $('tfn3').value], criado('hoje', 't|'), b); }
function evNovo(b) {
  const v = i => $('evn' + i).value.trim(); if (!v(1)) return aviso('Escreva o nome do evento.', true);
  if (!v(2)) return aviso('Escolha o dia.', true);
  if (v(4) && !v(3)) return aviso('Preencha o início (o fim sozinho não vale).', true);
  chamar('celEventoNovo', [{ titulo: v(1), dia: v(2), ini: v(3), fim: v(4), agenda: v(5), local: v(6), desc: v(7), sit: v(8) }], criado('hoje', 'e|'), b);
}
function oraNovo(b) {
  if (!$('onNome').value.trim() || !$('onPed').value.trim()) return aviso('Preencha o nome e o pedido.', true);
  chamar('celOracaoNovo', [$('onNome').value, $('onPed').value, $('onCat').value], criado('oracao', 'o|'), b);
}

// ---------- Hoje ----------
let tarefas = [];
const DES = {};
DES.hoje = d => {
  agendas = d.agendas || []; tarefas = d.tarefas || [];
  const c = d.contatos, minha = t => norm(t.quem) === norm(con.eu), hj = x => String(x).includes(ddmm());
  const ordem = tarefas.map((t, i) => i).sort((a, b) => minha(tarefas[b]) - minha(tarefas[a]) || a - b);
  let h = `<button class="cartao tudo" ${ac('abrir', 'contato')}><div class="lado"><b>Contatos de hoje</b><span class="lnk">${esc(c.feitos)} de ${esc(c.total)} ›</span></div><div class="barra"><i style="width:${c.total ? Math.round(100 * c.feitos / c.total) : 0}%"></i></div>${c.fila ? `<div class="sub" style="margin-top:6px">+${esc(c.fila)} na fila</div>` : ''}</button>`;
  h += '<div class="cartao"><h2>Tarefas da semana</h2>' + (ordem.map(i => {
    const t = tarefas[i], m = minha(t);
    return `<div class="tf"><div>${esc(t.tar)}</div><div class="sub">${hj(t.data) ? '<b>hoje</b>' : esc(t.data)}${m ? '' : ' · ' + esc(t.quem)}</div>` + (m ? `<div class="botoes"><button class="verde" ${ac('tfFeita', i)}>Feita</button><button ${ac('extra', 'tfa_' + i)}>Adiar</button></div>
      <div class="extra" id="tfa_${i}"><label>Adiar para</label><div class="botoes" style="margin-top:0"><button ${ac('tfAdiar', i, 1)}>Amanhã</button><button ${ac('tfAdiar', i, 7)}>Em 7 dias</button></div><label for="tfd_${i}">Outro dia</label><div class="duas"><div><input type="date" id="tfd_${i}" value="${diaISO(2)}" min="${hojeISO()}"></div><div><button class="botao" style="margin-top:0;padding:10px" ${ac('tfAdiar', i, 0)}>Adiar</button></div></div></div>` : '') + '</div>';
  }).join('') || '<div class="sub">Nenhuma tarefa.</div>') + '</div>';
  let dia = null;
  h += '<div class="cartao"><h2>Próximos 7 dias</h2>' + (d.agenda.map(a => { const cab = a.dia !== dia ? `<div class="dia">${esc(a.dia)}${hj(a.dia) ? ' · hoje' : ''}</div>` : ''; dia = a.dia; return `${cab}<div class="ev"><b>${esc(a.hora || '—')}</b><div>${esc(a.ev)}</div></div>`; }).join('') || '<div class="sub">Nada na agenda.</div>') + '</div>';
  $('hoje').innerHTML = h;
};
function tfFeita(i, b) { const t = tarefas[i]; if (t && confirma(b, 'Confirmar feita', true)) chamar('celTarefaFeita', [t.quem, t.tar, t.data], d => mostrar('hoje', d), b); }
function tfAdiar(i, dias, b) { const t = tarefas[i], dia = dias ? diaISO(dias) : $('tfd_' + i).value; if (!t) return; if (!dia) return aviso('Escolha o novo dia.', true); chamar('celTarefaAdiar', [t.quem, t.tar, t.data, dia], d => mostrar('hoje', d), b); }

// ---------- Contatos: um aberto por vez; ao marcar Feito, abre o próximo ----------
let contatos = null, mostrarTodos = false, ctAberto = null;
const telBotoes = l => (l || []).map(t => { t = String(t).replace(/\D/g, ''); const w = t.startsWith('55') && t.length > 11 ? t : '55' + t; return `<a href="tel:${t}">Ligar ${t.slice(-4)}</a>` + (t.length === 11 && t[2] === '9' ? `<a href="https://wa.me/${w}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''); }).join('');
DES.contato = d => {
  contatos = d; const l = d.itens, vis = mostrarTodos ? l : l.slice(0, d.vagas), n = l.filter(x => x.ok).length;
  if (ctAberto === null) { const p = vis.find(x => !x.ok); ctAberto = p ? String(p.cod) : ''; }
  let h = `<div class="cartao"><b>${n} de ${l.length} feitos</b> <span class="sub">· ${esc(d.dia)}</span><div class="barra"><i style="width:${l.length ? Math.round(100 * n / l.length) : 0}%"></i></div>${mostrarTodos ? '<input id="ctQ" data-k="ctQ" type="search" placeholder="Buscar na lista" aria-label="Buscar na lista" style="margin-top:12px">' : ''}</div>`;
  if (!l.length) h += '<div class="cartao">Nenhum contato pendente hoje.</div>';
  h += vis.map(x => {
    const c = String(x.cod), e = esc(c);
    return `<div class="cartao ct" data-q="${esc(norm(x.nome + ' ' + c))}"><div class="cab" ${ac('ctAbrir', c)}><div><div class="nome${x.ok ? ' ok' : ''}">${x.transf && !x.ok ? '↻ ' : ''}${esc(x.nome)}</div><div class="sub">${e}${x.ok ? ` <span class="chip verde">${esc(x.acao || 'Feito')}</span>` : ''}</div></div>${x.ok ? '' : `<button ${ac('ctAcao', c, 'Feito')}>✓ Feito</button>`}</div>` +
      (c !== ctAberto ? '' : `<div class="corpo"><div class="botoes" style="margin-top:0">${telBotoes(x.tels)}<button ${ac('abrirFicha', c)}>Abrir ficha</button></div><label for="ctD">O que conversaram (ou o pedido de oração)</label><textarea id="ctD" data-k="cd|${e}">${esc(x.desc)}</textarea>` +
        (x.ok ? `<div class="botoes"><button ${ac('ctAcao', c, '')}>Salvar descrição</button><button class="perigo" ${ac('ctAcao', c, 'Desmarcar')}>Desmarcar</button></div>`
          : `<div class="botoes"><button ${ac('ctAcao', c, 'Oração')}>Lançar em Oração</button><button ${ac('extra', 'ctT')}>Criar tarefa</button></div><div class="extra" id="ctT"><label for="ct1">Tarefa</label><input id="ct1" data-k="ct1|${e}" value="${esc(x.nome + (x.desc ? ' – ' + x.desc : ''))}"><div class="duas"><div><label for="ct2">Dia</label><input type="date" id="ct2" value="${hojeISO()}" min="${hojeISO()}"></div><div><label for="ct3">Repetir</label><select id="ct3">${REPETIR}</select></div></div><button class="botao" ${ac('ctTarefa', c)}>Criar tarefa na minha lista</button></div><div class="botoes" style="margin-top:18px"><button class="perigo solto" ${ac('ctExcluir', c)}>Excluir da lista</button></div>`) + '</div>') + '</div>';
  }).join('');
  if (l.length > d.vagas) h += `<button class="botao leve" ${ac('ctTodos')}>${mostrarTodos ? 'Mostrar só os ' + d.vagas + ' de hoje' : 'Ver a fila (' + (l.length - d.vagas) + ')'}</button>`;
  $('contato').innerHTML = h;
};
const ctRedes = () => mostrar('contato', contatos, false, true);
function ctAbrir(c) { ctAberto = ctAberto === c ? '' : c; ctRedes(); }
function ctTodos() { mostrarTodos = !mostrarTodos; ctRedes(); }
function ctAcao(c, a) {
  const k = 'cd|' + c, x = contatos.itens.find(y => String(y.cod) === c), desc = rascunho[k] ?? (x ? x.desc || '' : '');
  if (x) {
    x.desc = desc;
    if (a === 'Excluir') contatos.itens = contatos.itens.filter(y => y !== x); else if (a === 'Desmarcar') { x.ok = false; x.acao = ''; } else { x.ok = true; if (a) x.acao = a; }
    if (a && a !== 'Desmarcar') ctAberto = null; ctRedes();
  }
  tHoje = 0;
  otimista('contato', 'celContatoAcao', [c, a, desc], d => mostrar('contato', d), () => chamar('celContatos', [], d => mostrar('contato', d)), k, desc);
}
function ctExcluir(c, b) { if (confirma(b, 'Confirmar exclusão')) ctAcao(c, 'Excluir'); }
function ctTarefa(c, b) { const t = $('ct1').value.trim(); if (!t) return aviso('Escreva a tarefa.', true); chamar('celContatoTarefa', [c, t, $('ct2').value, $('ct3').value], d => { delete rascunho['ct1|' + c]; ctAberto = null; tHoje = 0; mostrar('contato', d); }, b); }
function filtrar(p) {
  const c = $(p === 'contato' ? 'ctQ' : 'oraQ'), q = norm(c ? c.value : '').split(' ');
  $(p).querySelectorAll('[data-q]').forEach(e => { e.style.display = q.every(x => e.dataset.q.includes(x)) && !(p === 'oracao' && soPG && !('pg' in e.dataset)) ? '' : 'none'; });
}
document.addEventListener('input', e => { if (e.target.id === 'ctQ') filtrar('contato'); if (e.target.id === 'oraQ') filtrar('oracao'); });

// ---------- Fichas ----------
let ficha = null, tBusca, ultimaBusca = '';
$('fBusca').addEventListener('input', () => {
  clearTimeout(tBusca); const q = ultimaBusca = $('fBusca').value.trim(); if (q.length < 2) { $('fRes').innerHTML = ''; return; }
  tBusca = setTimeout(() => {
    if (!K || q !== ultimaBusca) return; $('fRes').innerHTML = '<div class="carregando">Buscando…</div>';
    chamar('celFichasBuscar', [q], r => { if (q === ultimaBusca) $('fRes').innerHTML = r.map(x => `<button class="opcao" ${ac('abrirFicha', String(x.cod))}>${esc(x.nome)}<small>${esc(x.cod)} · ${esc(x.tipo)}</small></button>`).join('') || '<div class="sub">Nenhuma ficha encontrada.</div>'; }, null, () => { $('fRes').innerHTML = ''; });
  }, 400);
});
let fVez = 0;
function abrirFicha(c) {
  const v = ++fVez; ultimaBusca = ''; feito.ficha = true; $('fBusca').value = ''; $('fRes').innerHTML = ''; abrir('ficha'); ficha = null; $('fFicha').innerHTML = '<div class="carregando">Abrindo a ficha…</div>';
  chamar('celFicha', [c], f => { if (v === fVez) desenharFicha(f); }, null, () => { if (v === fVez) $('fFicha').innerHTML = `<div class="cartao"><button class="botao leve" style="margin-top:0" ${ac('abrirFicha', c)}>Tentar de novo</button></div>`; });
}
function desenharFicha(f) {
  ficha = f; const k = 'fr|' + esc(f.cod) + '|';
  $('fFicha').innerHTML = `<div class="cartao"><div class="nome">${esc(f.nome)}</div><div class="sub">${esc(f.cod)} · acompanha: ${esc(f.acomp || con.eu)}</div><div class="sub" style="margin-top:6px">${esc(f.info)}</div><div class="botoes">${telBotoes(f.tels)}</div></div>
    <div class="cartao"><h2>Novo registro</h2><textarea id="frTxt" data-k="${k}1" aria-label="Novo registro" placeholder="O que aconteceu na visita ou conversa"></textarea><label for="frTipo">Tipo</label>${f.tipos && f.tipos.length ? `<select id="frTipo" data-k="${k}2"><option value=""></option>${f.tipos.map(t => `<option>${esc(t)}</option>`).join('')}</select>` : `<input id="frTipo" data-k="${k}2">`}<label for="frTema">Tema</label><input id="frTema" data-k="${k}3"><button class="botao" ${ac('fichaRegistrar')}>Lançar na ficha</button></div>
    <div class="cartao"><h2>Últimos registros</h2>${f.regs.map(r => `<div class="reg"><div class="sub">${esc([r.data, r.tipo, r.tema].filter(Boolean).join(' · '))}</div>${esc(r.txt)}</div>`).join('') || '<div class="sub">Sem registros.</div>'}</div>`;
  restaurar($('fFicha')); endNaFicha(f);
}
function fichaRegistrar(b) { const c = ficha.cod, t = $('frTxt').value; if (!t.trim()) return aviso('Escreva o registro.', true); chamar('celFichaRegistrar', [c, t, $('frTipo').value, $('frTema').value], d => { largarTudo('fr|' + c + '|'); if (ficha && ficha.cod === c) desenharFicha(d); }, b); }

// ---------- Oração ----------
let oracao = null, soPG = false, oraAtual = 'lista', leitura = null;
const oraAbas = m => `<div class="abas"><button class="${m === 'lista' ? 'ativo' : ''}" ${ac('oraModo', 'lista')}>Pedidos</button><button class="${m === 'ler' ? 'ativo' : ''}" ${ac('oraModo', 'ler')}>Ler no PG</button></div>`;
const oaK = x => 'oa|' + x.nome + '|' + String(x.pedido || '').slice(0, 60);
const oraRec = () => chamar('celOracao', [], d => { if (oraAtual === 'lista') mostrar('oracao', d); });
function oraModo(m) {
  oraAtual = m;
  if (m !== 'ler') { if (oracao) mostrar('oracao', oracao, false, true); return oraRec(); }
  if (document.activeElement) document.activeElement.blur(); $('oracao').innerHTML = oraAbas('ler') + '<div class="carregando">Carregando…</div>';
  chamar('celOracaoPGLer', [], lerPG, null, () => { if (oraAtual === 'ler') $('oracao').innerHTML = oraAbas('ler') + `<div class="cartao"><button class="botao leve" style="margin-top:0" ${ac('oraModo', 'ler')}>Tentar de novo</button></div>`; });
}
DES.oracao = d => {
  oracao = d; if (oraAtual === 'ler') return;
  $('oracao').innerHTML = oraAbas('lista') + '<input id="oraQ" data-k="oraQ" type="search" placeholder="Buscar nome ou pedido" aria-label="Buscar nome ou pedido">' +
    `<div class="filtros"><button class="${soPG ? '' : 'ativo'}" ${ac('oraFiltro', false)}>Todos (${d.itens.length})</button><button class="${soPG ? 'ativo' : ''}" ${ac('oraFiltro', true)}>Vão ao PG (${d.itens.filter(x => x.pg).length})</button></div>` +
    d.itens.map((x, i) => `<div class="cartao" data-q="${esc(norm(x.nome + ' ' + x.pedido))}"${x.pg ? ' data-pg' : ''}><div class="nome">${esc(x.nome)}</div><div style="margin-top:4px;white-space:pre-wrap">${esc(x.pedido)}</div><div class="sub">${esc([x.data, x.sit, x.acomp].filter(Boolean).join(' · '))}</div>
      <div class="botoes"><button class="${x.pg ? 'verde' : ''}" ${ac('oraPG', i)}>${x.pg ? '✓ Vai ao PG' : 'Levar ao PG'}</button><button ${ac('extra', 'ox_' + i)}>Acompanhar</button></div>
      <div class="extra" id="ox_${i}"><label for="oa_${i}">Acompanhamento</label><textarea id="oa_${i}" data-k="${esc(oaK(x))}">${esc(x.acomp)}</textarea><div class="botoes"><button class="cheio" ${ac('oraAcao', i, '')}>Salvar</button></div><label>Mudar a situação</label><div class="botoes" style="margin-top:0">${d.acoes.map(a => `<button class="${fim(a) ? 'perigo' : ''}" ${ac('oraAcao', i, a)}>${esc(a)}</button>`).join('')}</div></div></div>`).join('');
};
const fim = a => a === 'Respondido' || a === 'Encerrado';
function oraFiltro(v) { soPG = v; mostrar('oracao', oracao, false, true); }
function oraPG(i) { const x = oracao.itens[i]; x.pg = !x.pg; mostrar('oracao', oracao, false, true); otimista('oracao', 'celOracaoPG', [x.lin, x.nome, x.pg], d => mostrar('oracao', d), oraRec); }
function oraAcao(i, a, b) {
  if (fim(a) && !confirma(b, 'Confirmar: ' + a)) return;
  const x = oracao.itens[i], v = $('oa_' + i).value; chamar('celOracaoAcao', [x.lin, x.nome, a, v], d => { largar(oaK(x), v); mostrar('oracao', d); }, b);
}
function lerPG(d) {
  leitura = d; if (oraAtual !== 'ler') return; const s = (x, i, extra) => `<div class="ler"><span class="n">${i + 1}.</span><b>${esc(x.curto)}</b> · ${esc(x.pedido)}${extra}</div>`;
  $('oracao').innerHTML = oraAbas('ler') + `<div class="cartao"><h2>Pedidos do PG (${d.pg.length})</h2>${d.pg.map((x, i) => s(x, i, `<div class="botoes"><button ${ac('pgOrado', i)}>Orado no PG</button></div>`)).join('') || '<div class="sub">Nenhum pedido marcado. Em Pedidos, toque em "Levar ao PG" nos que quer ler.</div>'}${d.pg.length > 1 ? `<div class="botoes"><button class="verde" ${ac('pgOrado', -1)}>Todos orados no PG</button></div>` : ''}</div>
    <div class="cartao"><h2>Gratidão (${d.grat.length})</h2>${d.grat.map((x, i) => s(x, i, (x.acomp ? `<div class="sub" style="font-size:14px">${esc(x.acomp)}</div>` : '') + `<div class="botoes"><button class="verde" ${ac('gratMencionar', i)}>Mencionado no PG</button></div>`)).join('') || '<div class="sub">Nenhum motivo de gratidão. Em Pedidos, use "Acompanhar" e depois "Gratidão".</div>'}</div>`;
}
function gratMencionar(i, b) { const x = leitura.grat[i]; if (confirma(b, 'Confirmar: vai para o histórico', true)) chamar('celGratidaoMencionada', [x.lin, x.nome], lerPG, b); }
function pgOrado(i, b) {
  if (!confirma(b, i < 0 ? 'Confirmar: tirar todos do PG' : 'Confirmar: tirar do PG', true)) return;
  const idsPG = (i < 0 ? leitura.pg : [leitura.pg[i]]).map(x => [x.lin, x.nome]); leitura.pg = i < 0 ? [] : leitura.pg.filter((x, k) => k !== i); lerPG(leitura);
  otimista('leitura', 'celOradoPG', [idsPG], lerPG, () => chamar('celOracaoPGLer', [], lerPG));
}

// ---------- Chamadas ----------
let chamadas = null, aberta = null;
DES.chamadas = d => {
  chamadas = d; aberta = null;
  $('chamadas').innerHTML = (d.turmas.map((t, i) => {
    const padrao = d.nova && d.nova.titulo === t.titulo ? d.nova.col : t.vazia || (t.aulas[0] && t.aulas[0].col);
    return `<div class="cartao"><h2>${esc(t.titulo)}</h2><div class="sub">${esc(t.alunos)} alunos</div>${t.aulas.length ? `<label for="chA_${i}">Aula</label><select id="chA_${i}">${t.aulas.map(a => `<option value="${esc(a.col)}"${a.col === padrao ? ' selected' : ''}>${esc(a.cab)}${a.marcadas ? ' · feita (' + esc(a.pres) + ' P)' : ' · sem chamada'}</option>`).join('')}</select><button class="botao" ${ac('chAbrir', i)}>Fazer chamada</button>` : '<div class="aviso">Nenhuma aula com data. Crie a aula abaixo.</div>'}<div id="chL_${i}" class="chL"></div>
      <button class="botao leve" ${ac('extra', 'chN_' + i)}>+ Nova aula</button><div id="chN_${i}" class="extra"><label for="chND_${i}">Data da aula</label><input type="date" id="chND_${i}" value="${hojeISO()}"><label for="chNT_${i}">Tema</label><input id="chNT_${i}" placeholder="ex.: Aula 2"><button class="botao" ${ac('chCriar', i)}>Criar aula</button></div></div>`;
  }).join('') || '<div class="cartao"><div class="sub">Nenhuma turma aberta com alunos na aba Cham.</div></div>') + '<div class="sub" style="margin:0 2px 8px">"Nova aula" cria a coluna da aula na turma, na aba Cham.</div>';
};
document.addEventListener('input', e => { if (!/^chN[DT]_/.test(e.target.id)) return; const b = e.target.parentNode.querySelector('.confirmar'); if (b) { b.classList.remove('confirmar', 'cv'); b.textContent = 'Criar aula'; } });
function chCriar(i, b) {
  const t = chamadas.turmas[i], d = $('chND_' + i).value, tema = $('chNT_' + i).value.replace(/\s+/g, ' ').trim(); if (!d || !tema) return aviso('Preencha a data e o tema da aula.', true);
  const sep = t.aulas[0] && /^\d{1,2}\//.test(t.aulas[0].cab) ? '/' : '.', nome = d.slice(8, 10) + sep + d.slice(5, 7) + sep + d.slice(2, 4) + ' - ' + tema;
  if (confirma(b, `Confirmar: criar "${nome}" em ${t.titulo}`, true)) chamar('celNovaAula', [t.titulo, d, tema], x => mostrar('chamadas', x), b);
}
function chAbrir(i, b) {
  const t = chamadas.turmas[i];
  chamar('celChamada', [t.titulo, Number($('chA_' + i).value)], c => {
    document.querySelectorAll('.chL').forEach(e => { e.innerHTML = ''; }); c.i = i; c.feita = !!(t.aulas.find(a => a.col === c.col) || {}).marcadas; c.marc = c.alunos.map(a => c.feita && a.v === 'P'); aberta = c; chLista();
  }, b);
}
function chLista() {
  const c = aberta, p = c.marc.filter(Boolean).length;
  $('chL_' + c.i).innerHTML = '<div class="sub" style="margin-top:10px">Toque em quem veio. Quem não for marcado fica com F.</div>' + c.alunos.map((a, j) => `<button class="aluno${c.marc[j] ? ' p' : ''}" aria-pressed="${c.marc[j]}" ${ac('chTroca', j)}><span class="marca">${c.marc[j] ? 'P' : 'F'}</span>${esc(a.nome)}</button>`).join('') +
    `<div class="botoes"><button ${ac('chTodos', true)}>Todos P</button><button ${ac('chTodos', false)}>Todos F</button></div>${c.feita ? '<div class="aviso">Essa aula já tem chamada. Salvar troca as marcações dela.</div>' : ''}<button class="botao" ${ac('chSalvar')}>Lançar chamada: ${p} P, ${c.alunos.length - p} F</button>`;
}
function chTroca(j) { aberta.marc[j] = !aberta.marc[j]; chLista(); }
function chTodos(v) { aberta.marc = aberta.marc.map(() => v); chLista(); }
function chSalvar(b) { const c = aberta; if (c.feita && !confirma(b, 'Confirmar: substituir a chamada de ' + c.cab)) return; chamar('celChamadaSalvar', [c.titulo, c.col, c.cab, c.alunos.filter((a, j) => c.marc[j]).map(a => a.nome)], d => mostrar('chamadas', d), b); }

// ---------- Rotinas da planilha ----------
DES.script = d => {
  $('script').innerHTML = `<div class="cartao"><h2>Pedido à planilha</h2><label for="psTipo" style="margin-top:0">Pedido</label><select id="psTipo">${d.tipos.map(t => `<option>${esc(t)}</option>`).join('')}</select><div id="psDia"><label for="psTar">Tarefa (nome como está na lista)</label><input id="psTar"><label for="psNum">Novo dia do mês</label><input id="psNum" type="number" min="1" max="31" inputmode="numeric"></div><div id="psRot"><label for="psRotSel">Rotina</label><select id="psRotSel">${d.rotinas.map(r => `<option>${esc(r)}</option>`).join('')}</select></div><button class="botao" ${ac('psEnviar')}>Anotar pedido</button><div class="sub" style="margin-top:8px">A planilha lê os pedidos a cada 15 minutos.</div></div>
    <div class="cartao"><h2>Últimos pedidos</h2>${d.ultimos.map(x => `<div class="reg"><b>${esc(x.tipo)}</b>: ${esc(x.alvo)}${x.dia ? ' → dia ' + esc(x.dia) : ''}<div class="sub">${esc([x.st || 'Aguardando', x.res, x.em].filter(Boolean).join(' · '))}</div></div>`).join('') || '<div class="sub">Nenhum.</div>'}</div>`;
  psTroca();
};
const rot = () => $('psTipo').value === 'Rodar rotina';
function psTroca() { $('psRot').style.display = rot() ? '' : 'none'; $('psDia').style.display = rot() ? 'none' : ''; }
document.addEventListener('change', e => { if (e.target.id === 'psTipo') psTroca(); });
function psEnviar(b) { const r = rot(), a = r ? $('psRotSel').value : $('psTar').value.trim(); if (!a || (!r && !$('psNum').value)) return aviso('Preencha a tarefa e o dia.', true); chamar('celPedidoNovo', [$('psTipo').value, a, r ? '' : $('psNum').value], d => mostrar('script', d), b); }

// ---------- Ideias ----------
let ideias = [];
const titulo = s => String(s || '').split('\n')[0].split(' — ')[0].slice(0, 100);
DES.ideias = d => {
  ideias = d.itens || []; const l = ideias.map((x, i) => ({ x, i })), novas = l.filter(o => o.x.status === 'Nova'), usadas = l.filter(o => o.x.status !== 'Nova');
  $('ideias').innerHTML = `<div class="cartao"><h2>Nova ideia</h2><textarea id="idN" data-k="idN" aria-label="Nova ideia" placeholder="Escreva a ideia"></textarea><button class="botao" ${ac('idNova')}>Anotar ideia</button></div>
    <div class="cartao"><h2>Ideias novas · ${novas.length}</h2>${novas.map(({ x, i }) => `<div class="reg">${esc(x.ideia)}<div class="sub">${esc([x.data, x.obs].filter(Boolean).join(' · '))}</div><div class="botoes"><button class="verde" ${ac('extra', 'ida_' + i)}>Virar tarefa</button></div><div class="extra" id="ida_${i}"><label for="idt_${i}">Tarefa</label><input id="idt_${i}" value="${esc(titulo(x.ideia))}"><label for="idd_${i}">Dia</label><input type="date" id="idd_${i}" value="${hojeISO()}" min="${hojeISO()}"><button class="botao" ${ac('idTarefa', i)}>Criar tarefa e marcar a ideia</button></div></div>`).join('') || '<div class="sub">Nenhuma ideia nova.</div>'}</div>` +
    (usadas.length ? `<div class="cartao"><button class="botao leve" style="margin-top:0" ${ac('extra', 'ida_u')}>Ver as já usadas (${usadas.length})</button><div class="extra" id="ida_u">${usadas.map(({ x }) => `<div class="reg">${esc(x.ideia)}<div class="sub">${esc([x.data, x.status, x.obs].filter(Boolean).join(' · '))}</div></div>`).join('')}</div></div>` : '');
};
function idNova(b) { const t = $('idN').value.trim(); if (!t) return aviso('Escreva a ideia.', true); chamar('celIdeiaNova', [t], d => { delete rascunho.idN; mostrar('ideias', d); }, b); }
function idTarefa(i, b) { const x = ideias[i], t = $('idt_' + i).value.trim(), d = $('idd_' + i).value; if (!t) return aviso('Escreva o nome da tarefa.', true); if (!d) return aviso('Escolha o dia.', true); chamar('celIdeiaTarefa', [x.lin, x.ideia, t, d], r => { tHoje = 0; mostrar('ideias', r); }, b); }

// ---------- Endereços ----------
let ends = null, endEspera = [];
async function endCarregar(cb) {
  if (ends) return cb(); endEspera.push(cb); if (endEspera.length > 1) return;
  $('eRes').innerHTML = '<div class="carregando">Carregando…</div>';
  const solta = () => { const e = endEspera; endEspera = []; return e; };
  try { const r = await api('celEnderecos', []); ends = r || []; solta().forEach(f => f()); }
  catch (e) { solta(); if (e.velho) return; feito.enderecos = false; $('eRes').innerHTML = `<div class="cartao"><div class="sub">${esc(e.message)}</div><button class="botao leve" ${ac('recarregar')}>Tentar de novo</button></div>`; }
}
const and = /Android/i.test(navigator.userAgent);
function endLinks(x) {
  const q = encodeURIComponent(x.waze), w = `https://waze.com/ul?q=${q}&navigate=yes`, m = `https://www.google.com/maps/search/?api=1&query=${q}`;
  const wz = and ? `intent://waze.com/ul?q=${q}&navigate=yes#Intent;scheme=https;package=com.waze;S.browser_fallback_url=${encodeURIComponent(w)};end` : w, mp = and ? `intent:0,0?q=${q}#Intent;scheme=geo;package=com.google.android.apps.maps;S.browser_fallback_url=${encodeURIComponent(m)};end` : m;
  return `<a class="cheio" href="${esc(wz)}" target="_blank" rel="noopener noreferrer">Waze</a><a href="${esc(mp)}" target="_blank" rel="noopener noreferrer">Mapa</a><button ${ac('copiar', x.end)}>Copiar</button>`;
}
async function copiar(t) { try { await navigator.clipboard.writeText(t); aviso('Endereço copiado.'); } catch { aviso('Não consegui copiar. Toque e segure no endereço.', true); } }
function desenharEnderecos() {
  const q = norm($('eBusca').value), l = ends || []; if (q.length < 2) { $('eRes').innerHTML = `<div class="sub" style="padding:4px 6px">${l.length} pessoas com endereço. Digite parte do nome ou da rua.</div>`; return; }
  const a = l.filter(x => { const n = norm(x.nome + ' ' + x.end); return q.split(' ').every(p => n.includes(p)); });
  $('eRes').innerHTML = a.slice(0, 30).map(x => `<div class="cartao"><div class="nome">${esc(x.nome)}</div><div class="sub">${esc(x.fonte)}${x.de ? ' · endereço da família de ' + esc(x.de) : ''}</div><div class="ende">${esc(x.end)}</div><div class="botoes">${endLinks(x)}</div></div>`).join('') + (a.length > 30 ? `<div class="sub" style="padding:4px 6px">Mostrando 30 de ${a.length}. Digite mais letras.</div>` : '') || '<div class="sub" style="padding:4px 6px">Nenhum endereço encontrado.</div>';
}
$('eBusca').addEventListener('input', () => { if (ends) desenharEnderecos(); });
function endNaFicha(f) {
  endCarregar(() => {
    if (atual !== 'ficha' || ficha !== f) { if (atual === 'enderecos') desenharEnderecos(); return; }
    const n = norm(f.nome), nomes = [n, ...n.split('·').map(s => s.trim())].filter(Boolean); let x = null;
    nomes.forEach(k => { x = x || ends.find(e => norm(e.nome) === k); });
    if (!x && n.length > 5) x = ends.find(e => { const m = norm(e.nome); return m && (m.startsWith(n) || n.startsWith(m)); });
    if (!x) return; const d = document.createElement('div'); d.className = 'cartao';
    d.innerHTML = `<h2>Endereço</h2><div class="ende">${esc(x.end)}</div>${x.de ? `<div class="sub">da família de ${esc(x.de)}</div>` : ''}<div class="botoes">${endLinks(x)}</div>`; $('fFicha').insertBefore(d, $('fFicha').children[1] || null);
  });
}

// ---------- este celular ----------
async function sair(todos, b) {
  if (!confirma(b, todos ? 'Confirmar: todos saem' : 'Confirmar')) return;
  b.disabled = true; try { await api(todos ? 'sairDeTodos' : 'sair', []); } catch (e) { if (e.velho) return; b.disabled = false; return aviso('Não desconectei: ' + e.message, true); }
  esquecer(); telaLogin('Desconectado.');
}
// Em Mais: mostra só a troca que faz sentido neste aparelho.
async function botoesAcesso() {
  const p = document.querySelector(`#outros [data-ac='["pin"]']`), dig = !!digGuardada(); p.textContent = dig ? 'Usar PIN no lugar da digital' : 'Trocar o PIN';
  let b = $('bDig'); if (!b) { b = document.createElement('button'); b.id = 'bDig'; b.dataset.ac = '["digital"]'; b.textContent = 'Usar a digital'; b.style.display = 'none'; p.before(b); }
  b.style.display = !dig && await temDigital() ? '' : 'none';
}
const digital = () => telaNovaDigital(con, () => { destrancar(); botoesAcesso(); aviso('Pronto: agora o app abre com a digital.'); }, destrancar);
const extra = id => $(id).classList.toggle('aberto');
const AC = { abrir: p => abrir(p), recarregar, menuNovo, novo, fecharFolha, extra, tfNova, evNovo, oraNovo, tfFeita, tfAdiar, ctAbrir, ctTodos, ctAcao, ctExcluir, ctTarefa, abrirFicha, fichaRegistrar, oraModo, oraFiltro, oraPG, oraAcao, gratMencionar, pgOrado, chCriar, chAbrir, chTroca, chTodos, chSalvar, psEnviar, idNova, idTarefa, copiar, sair, voltar, raiz: p => { pilha = []; abrir(p, true); }, digital, pin: () => telaCriarPin(con, true) };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ac]'); if (!b || b.disabled || !K || $('tranca').classList.contains('on')) return;
  if (b.id === 'fundo' && e.target !== b) return;
  const [f, ...a] = JSON.parse(b.dataset.ac); if (Object.hasOwn(AC, f)) AC[f](...a, b);
});
document.querySelectorAll('#nav button').forEach(b => { b.dataset.ac = JSON.stringify(['raiz', b.dataset.p]); });

if ('serviceWorker' in navigator && !CFG.teste) navigator.serviceWorker.register('sw.js').catch(() => { });
const q = new URLSearchParams(location.search); history.replaceState(0, '', location.pathname); history.pushState(1, '');
if (q.get('state')) voltaDoGoogle(q); else if (temCofre()) telaAbrir(); else telaLogin();
}
