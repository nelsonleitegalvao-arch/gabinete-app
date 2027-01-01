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
function esquecer() { avSoltar(); soltarDigital(digGuardada()); ['gp_sal', 'gp_dig', 'gp_con', 'gp_hoje', 'gp_fichas', 'gp_erros', 'gp_login', 'gp_depois', 'gp_avisos'].forEach(k => LS.removeItem(k)); limpar(); guardado = null; }
let guardado = null; // rascunhos durante o bloqueio, criptografados e só na memória
function limpar() {
  evFic = evExX = null; evFiC = {};
  vida++; K = con = null; contatos = oracao = ficha = leitura = chamadas = aberta = ends = null; ideias = []; tarefas = []; agendas = []; agD = evAb = hjD = tfAb = null; hjTodas = false; hjEv = []; agQ = agMes = ''; agN++; if ($('agRes')) { $('agRes').innerHTML = ''; $('agQ').value = ''; } rascunho = {}; adiado = {}; pend = {}; ids = {};
  feito = {}; tHoje = 0; pilha = []; mostrarTodos = soPG = false; ctLig = ''; fRec = []; oraAb = null; oraI = 0; $('fProc').hidden = false; oraAtual = 'lista'; ultimaBusca = '';
  visitas = reunioes = sumidos = abertos = anivs = servem = null; suPedi = anPedi = false; seArea = ''; abAba = ''; abN = 8; abVer = ''; visAba = 'sug'; reAba = 'ag'; visN = 5; reAberto = ''; reAuto = ''; reTar = 0;
  document.body.classList.remove('com-folha'); $('folha').innerHTML = ''; $('fila').innerHTML = ''; $('msg').className = 'msg'; $('msg').textContent = '';
  ['hoje', 'contato', 'oracao', 'visitas', 'reunioes', 'sumidos', 'abertos', 'chamadas', 'ideias', 'aniversarios', 'servir', 'script'].forEach(p => { $(p).innerHTML = '<div class="carregando">Carregando…</div>'; $(p).classList.remove('antigo', 'falhou'); });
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
  const h = K ? await ler('gp_hoje').catch(() => null) : null, fi = K && fRec.length ? fRec : null, r = K && guardado ? await decifrar(guardado).catch(() => null) : null, velha = digGuardada();
  const v = { gp_con: await cifrar(c, k), ...(h ? { gp_hoje: await cifrar(h, k) } : {}), ...(fi ? { gp_fichas: await cifrar(fi, k) } : {}), ...marca }; if (r) guardado = await cifrar(r, k);
  ['gp_sal', 'gp_dig', 'gp_hoje', 'gp_fichas', 'gp_erros'].forEach(n => LS.removeItem(n)); Object.keys(v).forEach(n => LS.setItem(n, v[n]));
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
  fila().forEach(x => { if (x.st === 'indo') x.st = 'duvida'; }); filaVer();
  const h = await ler('gp_hoje').catch(() => null), fi = await ler('gp_fichas').catch(() => null); if (!K) return; fRec = Array.isArray(fi) ? fi : [];
  if (h && !feito.hoje) { $('hoje').dataset.hora = memHora(h.t); mostrar('hoje', h.d, true); }
  abrir('hoje', true); avIr(); avConferir();
}
let saiu = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { saiu = Date.now(); return; }
  if (!K) return;
  if (Date.now() - saiu > 5 * 60000) { const r = rascunho, k = K; limpar(); guardado = Object.keys(r).length ? await cifrar(r, k) : null; telaAbrir(); }
  else if (atual === 'hoje' && Date.now() - tHoje > 120000 && !digitando('hoje')) carregar('hoje');
  else if (ctLig) ctVoltou();
});
const memHora = t => { const d = new Date(t), hm = dois(d.getHours()) + ':' + dois(d.getMinutes()); return d.toDateString() === new Date().toDateString() ? 'hoje, ' + hm : dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + ' ' + hm; };

// ---------- conversa com a planilha ----------
const LEITURA = ['celHoje', 'celAgenda', 'celEventoAbrir', 'celEventoFichas', 'celEventoSerie', 'celContatos', 'celFichasBuscar', 'celFicha', 'celOracao', 'celOracaoPGLer', 'celChamadas', 'celChamada', 'celPedidos', 'celIdeias', 'celEnderecos', 'celVisitas', 'celReunioes', 'celSumidos', 'celAbertos', 'celCeia', 'celAniversarios', 'celServir', 'sair', 'sairDeTodos', 'avisoChave', 'avisoLigar', 'avisoDesligar', 'avisoTeste'];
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
    if (r && r.aviso) aviso(r.aviso, r.falhou); ok(r);
  } catch (e) { if (!e.velho) { aviso(e.message, true); if (falha) falha(e); } }
  finally { if (botao) botao.disabled = false; }
}
// Resposta imediata: a tela muda na hora e a gravação segue por trás.
let pend = {};
async function otimista(grupo, fn, args, ok, recarregar, chave, valor) {
  pend[grupo] = (pend[grupo] || 0) + 1; if (chave && valor) rascunho[chave] = valor;
  try { const r = await api(fn, args); pend[grupo]--; if (chave) largar(chave, valor); if (r === null) return recarregar(); if (r.aviso) aviso(r.aviso); if (!pend[grupo]) ok(r); }
  catch (e) { if (e.velho) return; pend[grupo]--; aviso('Não gravou: ' + e.message, true); recarregar(); }
}
let tMsg;
function aviso(t, erro) { const m = $('msg'); m.textContent = t; m.className = 'msg ' + (erro ? 'erro' : 'ok'); clearTimeout(tMsg); tMsg = setTimeout(() => { m.className = 'msg'; }, erro ? 8000 : 4000); }
function confirma(b, t, verde) { if (b.classList.contains('confirmar')) return true; b.classList.add('confirmar'); if (verde) b.classList.add('cv'); b.textContent = t; return false; }

// ---------- navegação ----------
const TITULOS = { hoje: 'Hoje', agenda: 'Agenda', contato: 'Contatos', oracao: 'Oração', ficha: 'Fichas', outros: 'Mais', visitas: 'Visitas', reunioes: 'Reuniões', sumidos: 'Quem está sumindo', abertos: 'O que ficou em aberto', chamadas: 'Chamadas', enderecos: 'Endereços', ideias: 'Ideias', ceia: 'Ceia', aniversarios: 'Aniversários', servir: 'Quem quer servir', script: 'Rotinas da planilha' };
const DE_MAIS = ['agenda', 'visitas', 'reunioes', 'sumidos', 'abertos', 'chamadas', 'enderecos', 'ideias', 'ceia', 'aniversarios', 'servir', 'script'], SEM_ATUALIZAR = ['ficha', 'outros', 'enderecos'];
let atual = 'hoje', pilha = [], feito = {};
function abrir(p, raiz) {
  if (p !== 'ficha') evFic = null;
  if (p === 'outros') { botoesAcesso(); avTela(); maCarregar(); }
  if (!raiz && p !== atual) pilha.push(atual);
  atual = p; const aba = DE_MAIS.includes(p) ? 'outros' : p;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('ativo', b.dataset.p === aba));
  document.querySelectorAll('.parte').forEach(s => s.classList.toggle('ativa', s.id === p));
  $('abaAtual').textContent = p === 'hoje' ? hojeExt() : TITULOS[p]; topoSeta(); $('recarrega').style.visibility = SEM_ATUALIZAR.includes(p) ? 'hidden' : '';
  scrollTo(0, 0);
  if (!feito[p]) carregar(p); else if (p === 'hoje' && Date.now() - tHoje > 120000) carregar(p);
}
// Dentro de uma ficha, ou lendo e orando, a seta volta para a lista da própria aba.
const dentro = () => atual === 'ficha' ? $('fProc').hidden : atual === 'oracao' && oraAtual !== 'lista';
function topoSeta() { $('topo').classList.toggle('sub-tela', pilha.length > 0 || dentro()); $('mais2').hidden = dentro(); }
const TELAS = { hoje: 'celHoje', contato: 'celContatos', oracao: 'celOracao', visitas: 'celVisitas', reunioes: 'celReunioes', sumidos: 'celSumidos', abertos: 'celAbertos', chamadas: 'celChamadas', ideias: 'celIdeias', ceia: 'celCeia', aniversarios: 'celAniversarios', servir: 'celServir', script: 'celPedidos' };
function carregar(p) {
  if (p === 'ficha') { feito.ficha = true; return fInicio(); }
  if (p === 'enderecos') { feito[p] = true; endCarregar(desenharEnderecos); return setTimeout(() => $('eBusca').focus(), 50); }
  if (p === 'agenda') return agCarregar();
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
function voltar() { if (document.body.classList.contains('com-folha')) { fecharFolha(); return true; } if (atual === 'oracao' && dentro()) { oraModo('lista'); return true; } if (pilha.length) { abrir(pilha.pop(), true); return true; } if (dentro()) { fLimpa(); return true; } if (atual !== 'hoje') { abrir('hoje', true); return true; } return false; }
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
function menuNovo() { folha('<h2>Novo</h2>' + op('Tarefa', 'Entra na sua lista', 'novo', 'tarefa') + op('Evento', 'Entra na agenda', 'novo', 'evento') + op('Pedido de oração', '', 'novo', 'oracao') + op('Visitante', 'Cadastro e lembretes', 'novo', 'visitante') + op('Visita', 'Agendar ou registrar', 'visOutra') + op('Reunião', 'Agendar ou registrar', 'reMenu') + op('Registro na ficha', 'Conversa, mensagem, hospital…', 'novo', 'registro') + op('Ideia', '', 'novo', 'ideia')); }
function novo(t) {
  if (t === 'registro') { fecharFolha(); pilha = []; abrir('ficha', true); fLimpa(); return $('fBusca').focus(); }
  if (t === 'ideia') { fecharFolha(); return abrir('ideias'); }
  if (t === 'tarefa') folha(`<h2>Nova tarefa</h2><label for="tfn1">Tarefa</label><input id="tfn1" data-k="t|1"><div class="duas"><div><label for="tfn2">Dia</label><input type="date" id="tfn2" data-k="t|2" value="${hojeISO()}" min="${hojeISO()}"></div><div><label for="tfn3">Repetir</label><select id="tfn3" data-k="t|3">${REPETIR}</select></div></div><button class="botao" ${ac('tfNova')}>Criar tarefa</button>`);
  if (t === 'evento') folha(`<h2>Novo evento</h2><label for="evn1">Evento</label><input id="evn1" data-k="e|1"><label for="evn2">Dia</label><input type="date" id="evn2" data-k="e|2" value="${hojeISO()}">
    <div class="duas"><div><label for="evn3">Início</label><input type="time" id="evn3" data-k="e|3"></div><div><label for="evn4">Fim (opcional)</label><input type="time" id="evn4" data-k="e|4"></div></div><div class="sub">Sem início = dia inteiro</div>
    <details style="margin-top:12px"><summary>Agenda, local e descrição</summary><label for="evn5">Agenda</label><select id="evn5" data-k="e|5"><option value="">Padrão (a sua)</option>${agendas.map(a => `<option>${esc(a)}</option>`).join('')}</select>
    <label for="evn6">Local</label><input id="evn6" data-k="e|6"><label for="evn7">Descrição</label><textarea id="evn7" data-k="e|7"></textarea><label for="evn8">Situação</label><select id="evn8" data-k="e|8"><option>Publicado</option><option>Planejado</option></select><div class="sub">Planejado = só na planilha, não vai para o Google Agenda</div></details>
    <button class="botao" ${ac('evNovo')}>Lançar evento</button>`);
  if (t === 'visitante') folha(`<h2>Novo visitante</h2><label for="vn1">Nome</label><input id="vn1" data-k="n|1" autocomplete="off"><div class="duas"><div><label for="vn2">Telefone (opcional)</label><input id="vn2" data-k="n|2" type="tel" autocomplete="off" placeholder="19 90000-0000"></div><div><label for="vn3">Dia em que veio</label><input type="date" id="vn3" data-k="n|3" value="${hojeISO()}" max="${hojeISO()}"></div></div>
    <label for="vn4">Quem convidou (opcional)</label><input id="vn4" data-k="n|4" autocomplete="off"><label for="vn5">Veio com (opcional)</label><input id="vn5" data-k="n|5" autocomplete="off" placeholder="Esposa, filhos…"><label for="vn6">Pedido de oração (opcional)</label><textarea id="vn6" data-k="n|6"></textarea>
    <label for="vn7">Lembrar de mandar mensagem e de convidar</label><select id="vn7" data-k="n|7"><option value="dois">2 dias e 2 semanas depois</option><option value="msg">Só a mensagem, 2 dias depois</option><option value="">Nenhum</option></select><div id="vnR" role="alert"></div><button class="botao" id="vnOk" ${ac('vnSalvar')}>Cadastrar visitante</button>`);
  if (t === 'oracao') folha(`<h2>Novo pedido de oração</h2><label for="onNome">Nome</label><input id="onNome" data-k="o|1"><label for="onPed">Pedido</label><textarea id="onPed" data-k="o|2"></textarea><label for="onCat">Categoria</label><select id="onCat" data-k="o|3"><option value="Msg">Msg (contato, mensagem, ligação)</option><option value="PG">PG de hoje</option><option value="">Sem categoria</option></select><button class="botao" ${ac('oraNovo')}>Lançar pedido</button>`);
  const c = $('folha').querySelector('input'); if (c) c.focus();
}
const criado = (p, pre) => d => { largarTudo(pre); fecharFolha(); mostrar(p, d); };
function tfNova(b) { const t = $('tfn1').value.trim(); if (!t) return aviso('Escreva a tarefa.', true); chamar('celTarefaNova', [t, $('tfn2').value, $('tfn3').value], criado('hoje', 't|'), b); }
function evNovo(b) {
  const v = i => $('evn' + i).value.trim(); if (!v(1)) return aviso('Escreva o nome do evento.', true);
  if (!v(2)) return aviso('Escolha o dia.', true);
  if (v(4) && !v(3)) return aviso('Preencha o início (o fim sozinho não vale).', true);
  const o = { titulo: v(1), dia: v(2), ini: v(3), fim: v(4), agenda: v(5), local: v(6), desc: v(7), sit: v(8) }, ch = JSON.stringify(o);
  if (fila().some(x => x.st === 'indo' && JSON.stringify(x.o) === ch)) return aviso('Este evento já está sendo lançado.', true);
  fila().push({ o, st: 'indo', id: ids['celEventoNovo' + JSON.stringify([o])] || crypto.randomUUID() });
  largarTudo('e|'); fecharFolha(); filaVer(); filaAnda();
}
// Evento novo: a folha fecha na hora e a gravação segue por trás, um evento de cada vez (gp-20).
// A fila mora no rascunho: durante o bloqueio fica criptografada junto com ele.
let filaOcup = -1; // vida em que há gravação andando
const fila = () => rascunho.fila = rascunho.fila || [];
async function filaAnda() {
  if (filaOcup === vida) return; const x = fila().find(i => i.st === 'indo'); if (!x) return;
  const v = filaOcup = vida; ids['celEventoNovo' + JSON.stringify([x.o])] = x.id;
  try {
    const r = await api('celEventoNovo', [x.o]); rascunho.fila = fila().filter(i => i !== x);
    aviso((r && r.aviso) || 'Evento lançado na agenda.', r && r.falhou); feito.visitas = feito.reunioes = false;
    if (atual === 'agenda') agCarregar(true); else feito.agenda = false;
    if (r) mostrar('hoje', r); else if (atual === 'hoje') carregar('hoje'); else feito.hoje = false;
  } catch (e) { if (e.velho || v !== vida) return; x.st = 'erro'; x.m = e.message; if (!e.rede) x.id = ''; }
  filaOcup = -1; filaVer(); filaAnda();
}
function filaVer() {
  $('fila').innerHTML = fila().map((x, i) => { const t = `<b>${esc(x.o.titulo)}</b>`; return x.st === 'indo' ? `<div class="fl">Lançando ${t}… Pode continuar usando o app.</div>`
    : `<div class="fl ruim">${x.st === 'duvida' ? `O app foi bloqueado enquanto lançava ${t}. Confira na agenda se entrou.` : `Não confirmei ${t}: ${esc(x.m)} Confira na agenda antes de repetir.`}<div class="botoes"><button ${ac('filaVolta', i)}>Abrir de novo</button><button ${ac('filaTira', i)}>Dispensar</button></div></div>`; }).join('');
}
function filaTira(i) { fila().splice(i, 1); filaVer(); }
function filaVolta(i) {
  const [x] = fila().splice(i, 1), o = x.o; if (x.id) ids['celEventoNovo' + JSON.stringify([o])] = x.id;
  [o.titulo, o.dia, o.ini, o.fim, o.agenda, o.local, o.desc, o.sit].forEach((c, n) => { rascunho['e|' + (n + 1)] = c; }); filaVer(); novo('evento');
}
function oraNovo(b) {
  if (!$('onNome').value.trim() || !$('onPed').value.trim()) return aviso('Preencha o nome e o pedido.', true);
  chamar('celOracaoNovo', [$('onNome').value, $('onPed').value, $('onCat').value], criado('oracao', 'o|'), b);
}

// Visitante: se já houver nome ou telefone igual na planilha, mostra onde e pede confirmação.
function vnSalvar(b) {
  const v = i => $('vn' + i).value.trim(), sim = b.dataset.sim === v(1) + '|' + v(2); if (!v(1)) return aviso('Escreva o nome.', true); if (!v(3)) return aviso('Escolha o dia em que veio.', true);
  chamar('celVisitanteNovo', [{ nome: v(1), tel: v(2), dia: v(3), convite: v(4), junto: v(5), pedido: v(6), lembrar: v(7), confirmar: sim }], d => {
    if (d.repetido) { $('vnR').innerHTML = `<div class="aviso">Parece que já está na planilha: ${esc(d.repetido.join('; '))}. Se for outra pessoa, toque de novo para cadastrar.</div>`; b.dataset.sim = v(1) + '|' + v(2); b.textContent = 'É outra pessoa, cadastrar'; return; }
    largarTudo('n|'); tHoje = 0; feito.oracao = false; vnPronto(d);
  }, b);
}
document.addEventListener('input', e => { const b = $('vnOk'); if (b && b.dataset.sim && /^vn[12]$/.test(e.target.id)) { delete b.dataset.sim; b.textContent = 'Cadastrar visitante'; $('vnR').innerHTML = ''; } });
function vnPronto(d) {
  const t = String(d.tel || ''), zap = t.length === 11 && t[2] === '9', txt = `Olá, ${d.nome.split(' ')[0]}! Aqui é o Pr. ${con.eu}, da PIBI. Foi muito bom receber você na igreja. Se eu puder orar por você ou ajudar em algo, é só me escrever.`;
  folha(`<h2>${esc(d.nome)}</h2><div class="sub">Já está em Congregados · ficha ${esc(d.cod)}${d.feitos.length ? ' · também criado: ' + esc(d.feitos.join(', ')) : ''}</div>${d.falhou ? `<div class="aviso">${esc(d.msg)}</div>` : ''}${zap ? `<div class="reg" style="border:0">${esc(txt)}</div>` : ''}<div class="botoes">${zap ? `<a class="cheio" href="https://wa.me/55${t}?text=${esc(encodeURIComponent(txt))}" target="_blank" rel="noopener noreferrer">Abrir no WhatsApp</a>` : ''}<button ${ac('vnFicha', d.cod)}>Abrir ficha</button><button ${ac('vnFim')}>Fechar</button></div>${zap ? '<div class="sub" style="margin-top:8px">Você ainda pode mudar o texto no WhatsApp antes de enviar.</div>' : ''}`);
}
function vnFicha(c) { fecharFolha(); abrirFicha(c); }
function vnFim() { fecharFolha(); if (atual === 'hoje' || atual === 'oracao') carregar(atual); }

// ---------- Hoje: o que eu faço agora? ----------
let tarefas = [], hjD = null, hjTodas = false, tfAb = null;
const DES = {};
const hojeExt = () => { const d = new Date(); return ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()] + ', ' + d.getDate() + ' de ' + MESN[d.getMonth()].toLowerCase(); };
// "Culto: Dir.: Fulano | Preg.: Sicrano" vira título e linha de baixo.
function partes(t) { const m = /^(.*?\S)\s*[:.]?\s+(Dir\.?\s*:.*)$/i.exec(String(t || '')); return m ? [m[1].replace(/[:.]$/, ''), m[2].replace(/\s*\|\s*/g, ' · ')] : [String(t || ''), '']; }
const minDe = h => { const m = /^(\d{1,2}):(\d{2})/.exec(h || ''); return m ? m[1] * 60 + Number(m[2]) : null; };
const agoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const fimEv = a => { const i = minDe(a.hora), f = a.x && !a.x.vira ? minDe(a.x.f) : null; return f > i ? f : i + 60; };
// Dias até a data dd/mm (negativo = atrasada), cuidando da virada do ano.
function faltaDias(dm) { const m = /(\d{2})\/(\d{2})/.exec(dm || ''); if (!m) return 0; const h = new Date(); h.setHours(0, 0, 0, 0); let n = Math.round((new Date(h.getFullYear(), m[2] - 1, m[1]) - h) / 864e5); if (n < -180) n += 365; if (n > 180) n -= 365; return n; }
const adiada = t => { const m = /^(.*?)\s*\(adiada (\d+)x\)$/.exec(t); return m ? [m[1], Number(m[2])] : [t, 0]; };
const wzHref = x => (/href="([^"]+)"/.exec(endLinks(x)) || [])[1] || '#';
const localDe = a => a.end || a.l || (a.x && a.x.l) || '';
const semLocal = a => !localDe(a) && !!(a.x || a.ref) && !/^(PIBI|Feriados)$/i.test(a.ag || (a.x && a.x.ag) || 'PIBI');
// O próximo compromisso com hora: o de agora, o de hoje ou o primeiro dos próximos dias.
const ehHj = a => String(a.dia).includes(ddmm());
const hjProx = () => { const n = agoraMin(); return hjEv.find(a => a.hora && (ehHj(a) ? fimEv(a) > n : faltaDias(a.dia) > 0)); };
function falta(a) {
  if (!ehHj(a)) return faltaDias(a.dia) === 1 ? 'Amanhã' : esc(a.dia);
  const i = minDe(a.hora), n = agoraMin(); if (n >= i) return 'Acontecendo agora';
  const d = i - n, h = Math.floor(d / 60), m = d % 60; return 'Daqui a ' + (h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min');
}
const hjChave = p => p ? p.dia + p.hora + (falta(p) === 'Acontecendo agora') : '';
const IC = { pino: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>', seta: '<svg class="ic seta" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' };
function evLinha(a, passou) {
  const i = hjEv.indexOf(a), [t, s] = partes(a.ev), fer = /^Feriados$/i.test(a.ag || (a.x && a.x.ag) || '');
  const txt = `<span class="evn">${a.hora ? `<b>${esc(a.hora)}</b> ` : ''}${esc(t)}</span>${s ? `<span class="sub">${esc(s)}</span>` : ''}${localDe(a) ? `<span class="sub">${esc(localDe(a))}</span>` : ''}`;
  return `<div class="evl${passou ? ' foi' : ''}${fer ? ' fer' : ''}">${a.x || a.ref ? `<button class="evb" ${ac('hjAbrir', i)}>${txt}</button>` : `<div class="evb">${txt}</div>`}${a.waze ? `<a class="pil" href="${wzHref(a)}" target="_blank" rel="noopener noreferrer" aria-label="Waze: ${esc(t)}">Waze</a>` : ''}</div>`;
}
function tfLinha(i) {
  const t = tarefas[i], [b, n] = adiada(t.tar), minha = norm(t.quem) === norm(con.eu), d = faltaDias(t.data);
  const sub = [minha ? '' : esc(t.quem), n ? `<span class="${n > 2 ? 'verm' : ''}">adiada ${n} ${n === 1 ? 'vez' : 'vezes'}</span>` : d < 0 ? '<span class="verm">atrasada, de ' + esc(t.data) + '</span>' : '', d > 0 ? 'para ' + esc(t.data) : ''].filter(Boolean).join(', '), txt = `${esc(b)}${sub ? `<span class="sub">${sub}</span>` : ''}`;
  if (!minha) return `<div class="tfl"><span class="tfo so"></span><div class="tft">${txt}</div></div>`;
  return `<div class="tfl"><button class="tfo" aria-label="Marcar como feita: ${esc(b)}" ${ac('tfFeita', i)}></button><button class="tft" ${ac('tfMenu', i)}>${txt}</button>${n > 2 ? `<button class="pil" ${ac('tfMarcarDe', i)}>Marcar dia</button>` : `<button class="pil" ${ac('tfMenu', i)}>Adiar</button>`}</div>`;
}
DES.hoje = d => {
  hjD = d; agendas = d.agendas || []; tarefas = d.tarefas || []; hjEv = d.agenda || [];
  if (atual === 'hoje') $('abaAtual').textContent = hojeExt();
  const n = agoraMin(), prox = hjProx(), resto = hjEv.filter(a => ehHj(a) && a !== prox), futuros = hjEv.filter(a => faltaDias(a.dia) > 0 && a !== prox);
  let h = '<div class="alto">';
  if (prox) {
    const i = hjEv.indexOf(prox), [t, s] = partes(prox.ev), pode = prox.x || prox.ref, l = localDe(prox);
    h += `<div class="quando" id="hjFalta">${falta(prox)}</div><div class="hora">${esc(prox.hora)}</div><div class="quem">${esc(t)}</div>${s ? `<div class="onde">${esc(s)}</div>` : ''}${l ? `<div class="onde">${esc(l)}</div>` : semLocal(prox) ? '<div class="onde">Sem endereço na agenda</div>' : ''}
      <div class="acoes">${prox.waze ? `<a class="p" href="${wzHref(prox)}" target="_blank" rel="noopener noreferrer">${IC.pino}Abrir no Waze</a>` : semLocal(prox) ? `<button class="p" ${ac('hjLocal', i)}>${IC.pino}Pôr endereço</button>` : ''}${pode ? `<button ${ac('hjAbrir', i)}>Mudar</button>` : ''}</div>`;
  } else h += `<div class="quem">Agenda livre</div><div class="onde">Nenhum compromisso com hora marcada nos próximos dias.</div><div class="acoes"><button class="p" ${ac('novo', 'evento')}>Criar evento</button></div>`;
  // Primeiro tudo o que é agenda; depois, tudo o que é tarefa (29.12.26).
  h += '</div><div class="corpo2">';
  if (resto.length) h += `<section><h2>${prox && ehHj(prox) ? 'Também hoje' : 'Hoje'}</h2>${resto.map(a => evLinha(a, a.hora && fimEv(a) <= n)).join('')}</section>`;
  const dias = []; futuros.forEach(a => { const u = dias[dias.length - 1]; if (u && u[0].dia === a.dia) u.push(a); else dias.push([a]); });
  h += '<section><h2>Próximos dias</h2>' + (dias.map(l => { const m = /^(\S+)\s+(\d{2})/.exec(l[0].dia) || ['', l[0].dia, '']; return `<div class="dl"><div class="dn"><b>${esc(Number(m[2]) || '')}</b><span>${faltaDias(l[0].dia) === 1 ? 'amanhã' : esc(m[1])}</span></div><div class="de">${l.map(a => evLinha(a)).join('')}</div></div>`; }).join('') || '<div class="vazio">Nada mais marcado.</div>') + `<button class="mais" ${ac('abrir', 'agenda')}>Ver a agenda inteira</button></section>` + semanaCartao();
  const minha = i => norm(tarefas[i].quem) === norm(con.eu), todas = tarefas.map((t, i) => i), peso = i => adiada(tarefas[i].tar)[1];
  const ja = todas.filter(i => minha(i) && faltaDias(tarefas[i].data) <= 0).sort((a, b) => peso(b) - peso(a) || a - b), depois = todas.filter(i => !ja.includes(i)).sort((a, b) => minha(b) - minha(a) || a - b);
  const mostra = hjTodas ? ja : ja.slice(0, 3), mais = todas.length - ja.slice(0, 3).length;
  h += `<section><h2>Para resolver${ja.length ? ` <span class="qt">${ja.length}</span>` : ''}</h2>${mostra.map(tfLinha).join('') || '<div class="vazio">Tudo em dia por hoje.</div>'}${hjTodas && depois.length ? '<h3>Próximos dias e da equipe</h3>' + depois.map(tfLinha).join('') : ''}${mais > 0 ? `<button class="mais" ${ac('hjMais')}>${hjTodas ? 'Mostrar menos' : `Ver mais ${mais} ${mais === 1 ? 'tarefa' : 'tarefas'}`}</button>` : ''}</section>`;
  const c = d.contatos, meta = Math.max(0, c.total - c.fila), f = Number(c.feitos) || 0;
  h += '<section class="pessoas">';
  if (meta) h += `<button class="vai" ${ac('abrir', 'contato')}><span class="vt">Contatos de hoje<span class="sub">${f >= meta ? `${f} feitos, meta cumprida` : `${f} de ${meta} feitos`}</span></span>${IC.seta}<span class="passos" aria-hidden="true">${Array.from({ length: Math.min(meta, 14) }, (_, i) => `<i${i < f ? ' class="ok"' : ''}></i>`).join('')}</span></button>`;
  h += '<div id="hAn"></div><div id="hSu"></div></section></div>';
  $('hoje').innerHTML = h; hjRel = hjChave(prox); suHoje(); anHoje();
};
// O "Daqui a 1 h 12 min" anda sozinho; quando o compromisso começa ou termina, a tela se refaz.
let hjRel = '';
setInterval(() => {
  if (!K || atual !== 'hoje' || document.hidden || !hjD || document.body.classList.contains('com-folha') || document.querySelector('#hoje .confirmar')) return;
  const p = hjProx();
  if (hjChave(p) !== hjRel) { DES.hoje(hjD); restaurar($('hoje')); } else if (p && $('hjFalta')) $('hjFalta').textContent = falta(p);
}, 30000);
function tfMarcarDe(i) { tfAb = tarefas[i]; if (tfAb) tfMarcar(); }
function hjMais() { hjTodas = !hjTodas; DES.hoje(hjD); }
function hjLocal(i, b) { const a = hjEv[i], vai = e => { evAbrir(e); const c = $('ee5'); if (c) { c.focus(); c.scrollIntoView({ block: 'center' }); } }; if (!a) return; if (a.x) return vai(a.x); aviso('Abrindo…'); chamar('celEventoAbrir', [a.ref], vai, b); }
function tfFeita(i, b) {
  const t = tarefas[i]; if (!t) return;
  if (!confirma(b, 'Feita?', true)) { setTimeout(() => { if (b.isConnected && !b.disabled) { b.classList.remove('confirmar', 'cv'); b.textContent = ''; } }, 5000); return; }
  chamar('celTarefaFeita', [t.quem, t.tar, t.data], d => mostrar('hoje', d), b);
}
function tfMenu(i) {
  const t = tfAb = tarefas[i]; if (!t) return; const [b, n] = adiada(t.tar);
  const adiar = `<div class="botoes"><button ${ac('tfAdiar', 1)}>Amanhã</button><button ${ac('tfAdiar', 7)}>Em 7 dias</button></div><label for="tfD">Outro dia</label><div class="duas"><div><input type="date" id="tfD" value="${diaISO(2)}" min="${hojeISO()}"></div><div><button class="botao" style="margin-top:0;padding:10px" ${ac('tfAdiar', 0)}>Adiar</button></div></div>`;
  folha(`<h2>${esc(b)}</h2>` + (n > 2 ? `<div class="sub verm">Já foi adiada ${n} vezes. Marque um dia e ela sai da lista.</div><button class="botao" ${ac('tfMarcar')}>Marcar dia na agenda</button><details style="margin-top:14px"><summary>Adiar mesmo assim</summary>${adiar}</details>`
    : `<label>Adiar para</label>${adiar}<button class="botao leve" ${ac('tfMarcar')}>Marcar dia na agenda</button>`));
}
function tfAdiar(dias, b) { const t = tfAb, dia = dias ? diaISO(dias) : $('tfD').value; if (!t) return; if (!dia) return aviso('Escolha o novo dia.', true); chamar('celTarefaAdiar', [t.quem, t.tar, t.data, dia], d => { fecharFolha(); mostrar('hoje', d); }, b); }
// A tarefa vira evento: fica só o nome das pessoas, para a planilha achar a ficha e o endereço.
function tfMarcar() {
  const b = adiada(tfAb.tar)[0], nome = b.replace(/^\s*(re)?agendar\s*:?\s+(com\s+)?/i, '').replace(/\s+(retorno|conversa|visita|reuni[ãa]o|sobre|para)\b.*$/i, '');
  folha(`<h2>Marcar dia na agenda</h2><div class="sub">Tarefa: ${esc(b)}</div><label for="tm1">Evento</label><input id="tm1" value="${esc(nome)}"><div class="sub">Só os nomes: assim a planilha acha a ficha e o endereço.</div><label for="tm2">Dia</label><input type="date" id="tm2" min="${hojeISO()}">
    <div class="duas"><div><label for="tm3">Início</label><input type="time" id="tm3"></div><div><label for="tm4">Fim (opcional)</label><input type="time" id="tm4"></div></div><div class="sub">Sem início = dia inteiro</div><label for="tm5">Local (opcional)</label><input id="tm5"><button class="botao" ${ac('tfMarcarOk')}>Marcar e concluir a tarefa</button>`);
}
function tfMarcarOk(b) {
  const t = tfAb, v = i => $('tm' + i).value.trim(); if (!t) return;
  if (!v(1)) return aviso('Escreva o nome do evento.', true);
  if (!v(2)) return aviso('Escolha o dia.', true);
  if (v(4) && !v(3)) return aviso('Preencha o início (o fim sozinho não vale).', true);
  if (v(4) && v(4) <= v(3)) return aviso('O fim tem de ser depois do início.', true);
  chamar('celTarefaMarcar', [t.quem, t.tar, t.data, { t: v(1), d: v(2), h: v(3), f: v(4), l: v(5) }], d => { fecharFolha(); feito.agenda = false; mostrar('hoje', d); }, b);
}

// ---------- Agenda: ver e mudar qualquer evento ----------
let agMes = '', agQ = '', agD = null, agVelhos = false, agN = 0, hjEv = [], evAb = null;
const MESN = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const diaSem = i => { const [a, m, d] = i.split('-').map(Number); return ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'][new Date(a, m - 1, d).getDay()] + ` ${dois(d)}/${dois(m)}`; };
async function agCarregar(foco) {
  const n = ++agN, r = $('agRes'); if (!agMes) agMes = hojeISO().slice(0, 7);
  if (!foco || !agD) r.innerHTML = '<div class="carregando">Carregando…</div>';
  try { const d = await api('celAgenda', [agMes, agQ]); if (n !== agN) return; agD = d; feito.agenda = true; agDesenhar(); }
  catch (e) { if (e.velho || n !== agN) return; feito.agenda = false; r.innerHTML = `<div class="cartao"><div class="sub">${esc(e.message)}</div><button class="botao leve" ${ac('recarregar')}>Tentar de novo</button></div>`; }
}
function agDesenhar() {
  const d = agD, hoje = hojeISO(), esteMes = !d.busca && d.mes === hoje.slice(0, 7), velhos = esteMes ? d.evs.filter(e => fimDia(e) < hoje).length : 0; let dia = null;
  let h = d.busca ? `<div class="lado" style="margin:0 2px 10px"><b>${d.evs.length ? 'De hoje em diante' : ''}</b><button class="link" ${ac('agLimpar')}>Limpar a busca</button></div>`
    : `<div class="lado" style="align-items:center;margin-bottom:10px"><button class="botao leve" style="width:auto;margin:0;padding:8px 18px" aria-label="Mês anterior" ${ac('agIr', -1)}>‹</button><b>${MESN[Number(d.mes.slice(5)) - 1]} ${d.mes.slice(0, 4)}</b><button class="botao leve" style="width:auto;margin:0;padding:8px 18px" aria-label="Próximo mês" ${ac('agIr', 1)}>›</button></div>`;
  if (d.erros.length) h += `<div class="cartao"><div class="sub alerta">Não consegui ler: ${esc(d.erros.join(', '))}.</div></div>`;
  if (velhos && !agVelhos) h += `<button class="botao leve" style="margin:0 0 10px" ${ac('agPassados')}>Mostrar os dias que já passaram</button>`;
  h += '<div class="cartao">' + (d.evs.map((e, i) => {
    if (velhos && !agVelhos && fimDia(e) < hoje) return '';
    const cab = e.d !== dia ? `<div class="dia">${esc(diaSem(e.d))}${e.d.slice(0, 4) !== hoje.slice(0, 4) && d.busca ? '/' + e.d.slice(0, 4) : ''}${e.d === hoje ? ' · hoje' : ''}</div>` : ''; dia = e.d;
    const ate = e.dn > 1 ? 'até ' + ddDe(fimDia(e)) : '';
    return `${cab}<div class="ev"><b>${esc(e.h || '—')}</b><button class="evb" ${ac('agAbrir', i)}>${esc(partes(e.t)[0] || '(sem nome)')}${partes(e.t)[1] ? `<span class="sub">${esc(partes(e.t)[1])}</span>` : ''}<span class="sub"><i class="pt" style="background:${/^#[0-9a-f]{3,8}$/i.test(e.cor) ? e.cor : '#999'}"></i>${esc([e.ag, e.pl ? 'Planejado' : '', ate, e.s ? 'repete' : '', e.l].filter(Boolean).join(' · '))}</span></button></div>`;
  }).join('') || `<div class="sub">${d.busca ? 'Nenhum evento com essa busca.' : 'Nada na agenda.'}</div>`) + '</div>' + (d.mais ? '<div class="sub" style="text-align:center">Mostrei os 80 primeiros. Escreva mais do nome para achar o resto.</div>' : '');
  $('agRes').innerHTML = h;
}
const ddDe = i => i.slice(8) + '/' + i.slice(5, 7);
function maisDias(i, n) { const [a, m, d] = i.split('-').map(Number); return isoDe(new Date(a, m - 1, d + n)); }
const fimDia = e => e.dn > 1 ? maisDias(e.d, e.dn - 1) : e.d;
function agIr(n) { const [a, m] = agMes.split('-').map(Number), x = new Date(a, m - 1 + n, 1); agMes = x.getFullYear() + '-' + dois(x.getMonth() + 1); agVelhos = false; agCarregar(); }
function agPassados() { agVelhos = true; agDesenhar(); }
function agLimpar() { agQ = ''; $('agQ').value = ''; agCarregar(); }
let agT; document.addEventListener('input', e => { if (e.target.id !== 'agQ') return; clearTimeout(agT); agT = setTimeout(() => { const v = e.target.value.trim(), q = v.length > 2 ? v : ''; if (K && q !== agQ) { agQ = q; agCarregar(); } }, 700); });
function agAbrir(i) { evAbrir(agD.evs[i]); }
// No Hoje: a lista vem da planilha, então o evento é buscado na agenda ao tocar.
function hjAbrir(i, b) { const a = hjEv[i]; if (!a) return; if (a.x) return evAbrir(a.x); aviso('Abrindo…'); chamar('celEventoAbrir', [a.ref], evAbrir, b); }
function evAbrir(e) {
  evAb = e; const lk = e.waze ? `<div class="botoes">${endLinks(e)}</div>` : '';
  if (!e.p) { folha(`<h2>${esc(e.t)}</h2><div class="sub">${esc(diaSem(e.d))}${e.h ? ` · ${esc(e.h)} às ${esc(e.f)}` : ''} · ${esc(e.ag)}</div>${evFiCaixa(e)}${e.l ? `<div style="margin-top:8px">${esc(e.l)}</div>` : ''}${e.ds ? `<div style="margin-top:8px;white-space:pre-wrap">${esc(e.ds)}</div>` : ''}${lk}<div class="sub" style="margin-top:12px">Esta agenda é só de leitura.</div>`); return evFiVer(e); }
  folha(`<h2>Mudar evento</h2><div class="sub">${esc([e.ag, e.pl ? 'Planejado (só na planilha)' : '', e.s ? 'se repete' : ''].filter(Boolean).join(' · '))}</div>${ehCeia(e) ? `<button class="botao" ${ac('ceEvento', e.d)}>Escolher auxiliares da Ceia</button>` : ''}${evFiCaixa(e)}
    <label for="ee1">Evento</label><input id="ee1" value="${esc(e.t)}"><label for="ee2">Dia</label><input type="date" id="ee2" value="${esc(e.d)}">
    <div class="duas"><div><label for="ee3">Início</label><input type="time" id="ee3" value="${esc(e.h)}"></div><div><label for="ee4">Fim</label><input type="time" id="ee4" value="${esc(e.f)}"></div></div>
    <div class="sub">${e.dn > 1 ? `Dura ${e.dn} dias. Ao mudar o dia, continua com ${e.dn}.` : e.vira ? 'Termina no dia seguinte.' : 'Sem início = dia inteiro'}</div>
    <label for="ee5">Local</label><input id="ee5" value="${esc(e.l)}">${lk}<label for="ee6">Descrição</label><textarea id="ee6">${esc(e.ds)}</textarea>
    ${e.s ? '<label for="ee7">O que mudar</label><select id="ee7"><option value="">Só este dia</option><option value="prox">Este e os próximos</option></select>' : ''}${e.pl ? '<label for="ee8">Situação</label><select id="ee8"><option value="">Planejado</option><option value="1">Publicado</option></select><div class="sub">Publicado = vai para o Google Agenda</div>' : ''}
    <div id="eeR" role="status"></div><button class="botao" id="eeOk" ${ac('evSalvar')}>Salvar</button><div class="botoes"><button class="perigo solto" ${ac('evExcluir')}>Excluir evento</button></div>`);
  evFiVer(e);
}
// Evento com nome de gente: leva ao registro na ficha. Quem casa o nome com a ficha é a planilha.
let evFic = null, evFiC = {}; // evFic: evento de onde veio o registro aberto · evFiC: títulos já procurados
const evFiPode = e => !/^Feriados$/i.test(e.ag || '') && !/\b(culto|ceia|natal|feriado)\b|^(viage[mn]s?|aniver\w*|aniv|niver|ferias|folga|voo)\b/.test(norm(e.t));
const evFiCaixa = e => evFiPode(e) ? '<div class="botoes" id="evFi"><button disabled>Procurando a ficha…</button></div>' : '';
async function evFiVer(e) {
  if (!$('evFi')) return; let r = evFiC[e.t]; const v = vida;
  if (!r) try { r = await api('celEventoFichas', [e.t]); evFiC[e.t] = r; } catch { r = { l: [] }; }
  if (v !== vida || evAb !== e || !$('evFi')) return;
  $('evFi').innerHTML = r.certo ? `<button class="cheio" ${ac('evFicha', r.l[0].cod, r.l[0].nome)}>Registrar na ficha: ${esc(primeiros(r.l[0].nome))}</button>`
    : r.l.length ? `<button class="cheio" ${ac('evFiDeQuem')}>Registrar na ficha</button>`
    : (r.ext || []).length ? `<button class="cheio" ${r.ext.length === 1 ? ac('evExt', 0) : ac('evExtDeQuem')}>Registrar conversa${r.ext.length === 1 ? ': ' + esc(r.ext[0].nome) : ''}</button>`
    : `<button class="link" ${ac('evFiOutro')}>Registrar uma conversa</button>`;
}
// Pessoa de fora da PIBI: a conversa vai para a aba Externos, que não tem ficha.
let evExX = null;
function evFiOutro() { folha(`<h2>Registrar uma conversa</h2><div class="sub">${esc(evAb.t)}</div>` + op('Procurar uma ficha', 'Membros, congregados e desligados', 'evFiBuscar') + op('Pessoa de fora', 'Vai para a aba Externos', 'evExt', -1)); }
function evExtDeQuem() { folha(`<h2>Conversa com quem?</h2><div class="sub">${esc(evAb.t)}</div>` + evFiC[evAb.t].ext.map((x, i) => op(esc(x.nome), x.novo ? 'Pessoa nova' : esc(x.igreja || 'Aba Externos'), 'evExt', i)).join('') + op('Procurar uma ficha', '', 'evFiBuscar')); }
function evExt(i) {
  const e = evAb, h = hojeISO(), x = evExX = i < 0 ? { nome: e.t.replace(/^\s*(conversa|almo[cç]o|jantar|caf[eé]|visita|reuni[aã]o|atendimento)\b[\s:.\-]*(com\s+)?/i, '').trim(), novo: true } : evFiC[e.t].ext[i], u = x.ult, k = 'ex|' + esc(x.novo ? '+' + e.t : x.nome) + '|';
  folha(`<h2>Registrar conversa</h2>${x.novo ? `<label for="ex1">Nome</label><input id="ex1" data-k="${k}1" value="${esc(x.nome)}" autocomplete="off"><label for="ex2">Igreja ou instituição (opcional)</label><input id="ex2" data-k="${k}2" autocomplete="off">` : `<div class="nome">${esc(x.nome)}</div>`}<div class="sub">${esc([x.igreja, 'Aba Externos'].filter(Boolean).join(' · '))}</div>
    ${u ? `<details style="margin-top:10px"><summary>Última conversa${u.dia ? ', ' + esc(u.dia) : ''}</summary><div class="sub" style="white-space:pre-wrap">${esc(u.txt)}${u.prox ? '\n\nPróximo passo: ' + esc(u.prox) : ''}</div></details>` : ''}
    <label for="ex3">Dia da conversa</label><input type="date" id="ex3" data-k="${k}3" max="${h}" value="${e.d < h ? esc(e.d) : h}">
    <label for="ex4">O que conversaram</label><textarea id="ex4" data-k="${k}4" style="min-height:110px"></textarea>${DITAR}
    <label for="ex5">Próximo passo (opcional)</label><input id="ex5" data-k="${k}5"><button class="botao" ${ac('evExtSalvar')}>Lançar na aba Externos</button>`);
}
function evExtSalvar(b) {
  const x = evExX, t = evAb.t, v = i => $('ex' + i) ? $('ex' + i).value.trim() : '', nome = x.novo ? v(1) : x.nome;
  if (!nome) return aviso('Escreva o nome.', true); if (!v(3)) return aviso('Escolha o dia da conversa.', true); if (!v(4)) return aviso('Escreva o que conversaram.', true);
  chamar('celExternoRegistrar', [{ nome, novo: !!x.novo, igreja: v(2), dia: v(3), texto: v(4), prox: v(5) }], () => { largarTudo('ex|' + (x.novo ? '+' + t : x.nome) + '|'); evFiC = {}; if (evExX === x) { evExX = null; fecharFolha(); } }, b);
}
function evFiDeQuem() { const l = evFiC[evAb.t].l; folha(`<h2>Registrar na ficha de quem?</h2><div class="sub">${esc(evAb.t)}</div>` + l.map(x => op(esc(x.nome), esc(x.cod), 'evFicha', x.cod, x.nome)).join('') + op('Outra pessoa', '', 'evFiOutro')); }
function evFiBuscar() { const e = evAb; fecharFolha(); abrir('ficha'); fLimpa(); evFic = { cod: '', d: e.d, t: e.t }; $('fBusca').focus(); }
// Visita de membro ou congregado usa o registro de visita, que também dá baixa na lista de Visitas.
function evFicha(c, n) {
  const e = evAb; if (/^visita/.test(norm(e.t)) && /^[MC]-/.test(c) && e.d <= hojeISO()) return visRegistrar(c, n, e.d);
  fecharFolha(); evFic = { cod: c, d: e.d, t: e.t }; abrirFicha(c);
}
function evExcluir(b) {
  const e = evAb; if (!confirma(b, e.s ? 'Confirmar: excluir só este dia' : 'Confirmar: excluir')) return;
  chamar('celEventoExcluir', [{ cal: e.cal, id: e.id, de: { t: e.t, d: e.d, h: e.h, f: e.f, l: e.l, ds: e.ds } }], evPronto, b);
}
function evPronto() {
  feito.hoje = feito.visitas = feito.reunioes = false; if (atual === 'hoje') carregar('hoje');
  if (atual === 'agenda') agCarregar(true); else feito.agenda = false;
  fecharFolha();
}
function evSalvar(b) {
  const e = evAb, v = i => $('ee' + i).value.trim(), de = { t: e.t, d: e.d, h: e.h, f: e.f, l: e.l, ds: e.ds }, pa = { t: v(1), d: v(2), h: v(3), f: v(4), l: v(5), ds: v(6) };
  if (!pa.t) return aviso('Escreva o nome do evento.', true);
  if (!pa.d) return aviso('Escolha o dia.', true);
  if (pa.f && !pa.h) return aviso('Preencha o início (o fim sozinho não vale).', true);
  if (pa.f && pa.f <= pa.h && !(e.vira && pa.f === de.f)) return aviso('O fim tem de ser depois do início.', true);
  const o = { cal: e.cal, id: e.id, esc: $('ee7') ? v(7) : '', pub: !!($('ee8') && v(8)), de, pa }, ch = JSON.stringify(o);
  if (!o.pub && Object.keys(pa).every(c => pa[c] === de[c])) return aviso('Nada mudou.', true);
  if (o.esc && b.dataset.ok !== ch) return chamar('celEventoSerie', [o], r => {
    if (evAb !== e || !$('eeR')) return;
    $('eeR').innerHTML = `<div class="sub" style="margin-top:12px">${r.n ? `Vou mudar <b>${esc(r.n)}</b> ${r.n === 1 ? 'data' : 'datas'}, desta em diante.` : 'Nenhuma data para mudar.'}${r.pula ? ` ${esc(r.pula)} já ${r.pula === 1 ? 'foi personalizada e fica' : 'foram personalizadas e ficam'} como está${r.pula === 1 ? '' : 'o'}.` : ''}</div>`;
    if (r.n) { b.dataset.ok = ch; b.textContent = `Confirmar: mudar ${r.n}`; }
  }, b);
  chamar('celEventoSalvar', [o], r => {
    feito.hoje = false; feito.visitas = feito.reunioes = false; if (atual === 'hoje') carregar('hoje');
    if (atual === 'agenda') agCarregar(true); else feito.agenda = false;
    if (r.falhou) { delete b.dataset.ok; b.textContent = 'Continuar'; } else fecharFolha();
  }, b);
}
document.addEventListener('input', e => { const b = $('eeOk'); if (b && b.dataset.ok && /^ee\d$/.test(e.target.id)) { delete b.dataset.ok; b.textContent = 'Salvar'; $('eeR').innerHTML = ''; } });

// ---------- Ceia: quem me auxilia? ----------
// A escolha vai para a aba Ceia e para a descrição do evento, só naquele dia.
let ceia = null, ceAb = null;
const domCeia = i => { const [a, m, d] = i.split('-').map(Number); return d < 8 && !new Date(a, m - 1, d).getDay(); }; // 1º domingo do mês
const ehCeia = e => !e.pl && e.d >= hojeISO() && /^PIBI$/i.test(e.ag || '') && domCeia(e.d) && /\b(ceia|culto)\b/i.test(e.t || '');
const listaE = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0] || '';
// Quadro como o da planilha: pessoas nas linhas, Ceias nas colunas (a mais recente à esquerda). Com marc, a linha é o botão de escolher.
function ceQuadro(cols, marc) {
  const cab = `<div class="cq cab">${marc ? '<span class="marca"></span>' : ''}<span class="cqn"></span>${cols.map(c => `<b${c.fut ? ' class="fut"' : ''}>${esc(ddDe(c.d))}</b>`).join('')}</div>`;
  return cab + ceia.pessoas.map((p, j) => {
    const foi = cols.map(c => c.nomes.includes(p.nome)), dias = cols.filter((c, i) => foi[i]).map(c => ddDe(c.d));
    const cel = `<span class="cqn">${esc(p.nome)}</span>` + foi.map(v => `<i class="${v ? 'sim' : 'nao'}" aria-hidden="true">${v ? '✓' : '✗'}</i>`).join(''), txt = esc(p.nome + ': ' + (dias.length ? 'serviu em ' + listaE(dias) : 'não serviu nessas Ceias'));
    return marc ? `<button class="aluno cq${marc[j] ? ' p' : ''}" aria-pressed="${marc[j]}" aria-label="${txt}" ${ac('ceTroca', j)}><span class="marca${marc[j] ? '' : ' vaga'}">${marc[j] ? '✓' : ''}</span>${cel}</button>` : `<div class="aluno cq" role="img" aria-label="${txt}">${cel}</div>`;
  }).join('');
}
DES.ceia = d => {
  ceia = d;
  const cartao = (x, i) => `<div class="cartao"><h2>${esc(diaSem(x.d))}${x.h ? ' · ' + esc(x.h) : ''}</h2><div class="sub">${x.ev ? esc(partes(x.t)[0]) : 'Ainda sem evento na agenda'}</div><div style="margin-top:8px">${x.nomes.length ? esc(listaE(x.nomes)) : 'Auxiliares ainda não escolhidos'}</div>${x.rep ? '<div class="sub">A agenda repete os mesmos nomes em várias Ceias. Escolha para corrigir.</div>' : x.difere ? '<div class="sub alerta">A agenda está diferente da aba Ceia. Salve de novo para igualar.</div>' : ''}<button class="botao${i ? ' leve' : ''}" ${ac('ceAbrir', i)}>${x.nomes.length ? 'Mudar auxiliares' : 'Escolher auxiliares'}</button></div>`;
  $('ceia').innerHTML = d.datas.map(cartao).join('') +
    (d.hist.length ? `<div class="cartao"><h2>Quem serviu nas últimas Ceias</h2>${ceQuadro(d.hist.slice(0, 4))}</div>` : '');
};
function ceAbrir(i) { const x = ceia.datas[i]; if (!x) return; ceAb = { x, marc: ceia.pessoas.map(p => x.nomes.includes(p.nome)) }; ceLista(); }
function ceEvento(dia, b) {
  chamar('celCeia', [], d => {
    mostrar('ceia', d); const i = d.datas.findIndex(x => x.d === dia);
    if (i < 0) return aviso('O app mostra só as próximas 6 Ceias. Essa ainda está longe.', true);
    ceAbrir(i);
  }, b);
}
function ceLista() {
  const { x, marc } = ceAb, n = marc.filter(Boolean).length, topo = $('folha').scrollTop;
  // As já escaladas antes desta data também contam: servem para não repetir a mesma pessoa.
  const cols = ceia.datas.filter(y => y.d < x.d && y.nomes.length).map(y => ({ d: y.d, nomes: y.nomes, fut: true })).reverse().concat(ceia.hist).slice(0, 4);
  folha(`<h2>Ceia de ${esc(diaSem(x.d))}</h2><div class="sub">Toque em quem vai auxiliar. Ao lado, quem serviu nas últimas Ceias.${cols.some(c => c.fut) ? ' Data em dourado: já escalada, ainda não aconteceu.' : ''}</div>` + ceQuadro(cols, marc) +
    (x.ev || !n ? `<button class="botao" ${ac('ceSalvar', false)}>${n ? `Salvar ${n} ${n === 1 ? 'auxiliar' : 'auxiliares'}` : 'Salvar sem auxiliares'}</button><div class="sub" style="margin-top:8px">${x.ev ? 'Vai para a aba Ceia e para a descrição do evento desse dia.' : 'Vai para a aba Ceia.'}</div>`
      : `<button class="botao" ${ac('ceSalvar', true)}>Salvar ${n} e criar o evento</button><button class="botao leve" ${ac('ceSalvar', false)}>Salvar só na aba Ceia</button><div class="sub" style="margin-top:8px">Esse domingo não tem evento na agenda PIBI. O novo se chama "Ceia", das 19h às 20h30, com os auxiliares na descrição.</div>`));
  $('folha').scrollTop = topo;
}
function ceTroca(j) { ceAb.marc[j] = !ceAb.marc[j]; ceLista(); }
function ceSalvar(criar, b) {
  const nomes = ceia.pessoas.filter((p, j) => ceAb.marc[j]).map(p => p.nome);
  if (!nomes.length && !confirma(b, 'Confirmar: ninguém escalado')) return;
  chamar('celCeiaSalvar', [{ d: ceAb.x.d, nomes, criar }], d => {
    fecharFolha(); feito.hoje = false; if (atual === 'hoje') carregar('hoje');
    if (atual === 'agenda') agCarregar(true); else feito.agenda = false;
    mostrar('ceia', d);
  }, b);
}

// ---------- Contatos: com quem eu falo agora? ----------
let contatos = null, mostrarTodos = false, ctLig = '';
const zapDe = t => { t = String(t).replace(/\D/g, ''); return t.length === 11 && t[2] === '9' ? 'https://wa.me/55' + t : /^55\d{2}9\d{8}$/.test(t) ? 'https://wa.me/' + t : ''; };
// cod: ao voltar do WhatsApp ou da ligação, o app pergunta como foi.
const telBotoes = (l, cod) => (l || []).map(t => { t = String(t).replace(/\D/g, ''); const f = cod ? ` data-fal="${esc(cod)}"` : '', z = zapDe(t), n = l.length > 1 ? ' ' + t.slice(-4) : ''; return (z ? `<a href="${z}"${f} target="_blank" rel="noopener noreferrer">WhatsApp${n}</a>` : '') + `<a href="tel:${t}"${f}>Ligar${n || ' ' + t.slice(-4)}</a>`; }).join('');
const passos = (n, t) => `<span class="passos" aria-hidden="true">${Array.from({ length: Math.min(t, 14) }, (_, i) => `<i${i < n ? ' class="ok"' : ''}></i>`).join('')}</span>`;
const ctSub = x => [x.cod, x.transf && !x.ok ? 'transferido' : '', x.ok ? x.acao || 'Feito' : '', x.desc].filter(Boolean).join(' · ');
function ctLinha(x) {
  const c = String(x.cod), um = (x.tels || []).length === 1 && zapDe(x.tels[0]);
  return `<div class="tfl${x.ok ? ' foi' : ''}" data-q="${esc(norm(x.nome + ' ' + c))}">${x.ok ? '<span class="tfo ok"></span>' : `<button class="tfo" aria-label="Marcar como feito: ${esc(x.nome)}" ${ac('ctAcao', c, 'Feito')}></button>`}<button class="tft" ${ac('ctAbrir', c)}>${esc(x.nome)}<span class="sub uma">${esc(ctSub(x))}</span></button>${x.ok ? '' : um ? `<a class="pil" href="${um}" data-fal="${esc(c)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp: ${esc(x.nome)}">WhatsApp</a>` : (x.tels || []).length ? `<button class="pil" ${ac('ctAbrir', c)}>Falar</button>` : ''}</div>`;
}
DES.contato = d => {
  contatos = d; const l = d.itens, dia = l.slice(0, d.vagas), fila = l.slice(d.vagas), n = l.filter(x => x.ok).length, meta = Math.min(d.vagas, l.length), px = dia.find(x => !x.ok);
  let h = '<div class="alto">';
  if (px) {
    const c = String(px.cod), t = px.tels || [], z = t.length === 1 && zapDe(t[0]);
    h += `<div class="quando">Próximo contato</div><div class="quem">${esc(px.nome)}</div><div class="onde uma">${esc(ctSub(px))}</div>` +
      (t.length === 1 ? `<div class="acoes">${z ? `<a class="p" href="${z}" data-fal="${esc(c)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}<a class="${z ? '' : 'p'}" href="tel:${esc(String(t[0]).replace(/\D/g, ''))}" data-fal="${esc(c)}">Ligar</a></div>` : t.length ? `<div class="acoes"><button class="p" ${ac('ctAbrir', c)}>Ligar ou mandar mensagem</button></div>` : '') +
      `<div class="acoes"><button class="${t.length ? '' : 'p'}" ${ac('ctAcao', c, 'Feito')}>Feito</button><button ${ac('ctAbrir', c)}>Anotar conversa</button></div>`;
  } else h += `<div class="quem">${l.length ? 'Contatos de hoje feitos' : 'Nenhum contato para hoje'}</div><div class="onde">${fila.length ? 'Se quiser adiantar, há mais gente na fila.' : 'Tudo em dia.'}</div>${fila.length && !mostrarTodos ? `<div class="acoes"><button class="p" ${ac('ctTodos')}>Ver a fila</button></div>` : ''}`;
  h += '</div><div class="corpo2">';
  const falta = dia.filter(x => !x.ok && x !== px), ok = dia.filter(x => x.ok);
  if (l.length) h += `<section><h2>Hoje <span class="qt">${n} de ${meta} feitos</span></h2>${passos(n, meta)}${falta.map(ctLinha).join('')}${ok.map(ctLinha).join('')}</section>`;
  if (fila.length) h += `<section>${mostrarTodos ? `<h2>Na fila <span class="qt">${fila.length}</span></h2><input id="ctQ" data-k="ctQ" type="search" placeholder="Buscar na lista" aria-label="Buscar na lista">${fila.map(ctLinha).join('')}` : ''}<button class="mais" ${ac('ctTodos')}>${mostrarTodos ? 'Esconder a fila' : `Ver a fila (${fila.length})`}</button></section>`;
  $('contato').innerHTML = h + '</div>';
};
const ctRedes = () => mostrar('contato', contatos, false, true);
function ctTodos() { mostrarTodos = !mostrarTodos; ctRedes(); }
// Um contato aberto: falar, anotar e dar o destino, tudo na mesma folha.
function ctAbrir(c, volta) {
  const x = contatos && contatos.itens.find(y => String(y.cod) === c), e = esc(c); if (!x) return;
  folha(`<h2>${volta === true ? 'Como foi com ' + esc(primeiros(x.nome)) + '?' : esc(x.nome)}</h2><div class="sub">${volta === true ? 'Se conversaram, toque em Feito. Senão, é só fechar.' : esc([x.cod, x.ok ? x.acao || 'Feito' : ''].filter(Boolean).join(' · '))}</div>${volta === true ? '' : `<div class="botoes">${telBotoes(x.tels, x.ok ? '' : c)}</div>`}
    <label for="ctD">O que conversaram (ou o pedido de oração)</label><textarea id="ctD" data-k="cd|${e}">${esc(x.desc)}</textarea>` +
    (x.ok ? `<button class="botao" ${ac('ctAcao', c, '')}>Salvar anotação</button><div class="botoes"><button ${ac('ctFicha', c)}>Abrir ficha</button><button class="perigo" ${ac('ctAcao', c, 'Desmarcar')}>Desmarcar</button></div>`
      : `<button class="botao" ${ac('ctAcao', c, 'Feito')}>Feito</button><div class="botoes"><button ${ac('ctAcao', c, 'Oração')}>Lançar em Oração</button><button ${ac('extra', 'ctT')}>Criar tarefa</button></div>
      <div class="extra" id="ctT"><label for="ct1">Tarefa</label><input id="ct1" value="${esc(x.nome + (x.desc ? ' – ' + x.desc : ''))}"><div class="duas"><div><label for="ct2">Dia</label><input type="date" id="ct2" value="${hojeISO()}" min="${hojeISO()}"></div><div><label for="ct3">Repetir</label><select id="ct3">${REPETIR}</select></div></div><button class="botao" ${ac('ctTarefa', c)}>Criar tarefa na minha lista</button></div>
      <div class="botoes"><button ${ac('ctFicha', c)}>Abrir ficha</button><button class="perigo solto" ${ac('ctExcluir', c)}>Excluir da lista</button></div>`));
}
function ctFicha(c) { fecharFolha(); abrirFicha(c); }
function ctVoltou() { const c = ctLig, x = c && contatos && contatos.itens.find(y => String(y.cod) === c); ctLig = ''; if (x && !x.ok && atual === 'contato') ctAbrir(c, true); }
document.addEventListener('click', e => { const a = e.target.closest('a[data-fal]'); if (a) ctLig = a.dataset.fal; });
function ctAcao(c, a) {
  const k = 'cd|' + c, x = contatos.itens.find(y => String(y.cod) === c), desc = rascunho[k] ?? (x ? x.desc || '' : '');
  if (x) {
    x.desc = desc;
    if (a === 'Excluir') contatos.itens = contatos.itens.filter(y => y !== x); else if (a === 'Desmarcar') { x.ok = false; x.acao = ''; } else { x.ok = true; if (a) x.acao = a; }
    fecharFolha(); ctRedes();
  }
  tHoje = 0;
  otimista('contato', 'celContatoAcao', [c, a, desc], d => mostrar('contato', d), () => chamar('celContatos', [], d => mostrar('contato', d)), k, desc);
}
function ctExcluir(c, b) { if (confirma(b, 'Confirmar exclusão')) ctAcao(c, 'Excluir'); }
function ctTarefa(c, b) { const t = $('ct1').value.trim(); if (!t) return aviso('Escreva a tarefa.', true); chamar('celContatoTarefa', [c, t, $('ct2').value, $('ct3').value], d => { fecharFolha(); tHoje = 0; mostrar('contato', d); }, b); }
function filtrar(p) {
  const c = $(p === 'contato' ? 'ctQ' : 'oraQ'); if (!c) return; const q = norm(c.value).split(' '), raiz = p === 'contato' ? c.parentNode : $(p);
  raiz.querySelectorAll('[data-q]').forEach(e => { e.style.display = q.every(x => e.dataset.q.includes(x)) && !(p === 'oracao' && soPG && !('pg' in e.dataset)) ? '' : 'none'; });
}
document.addEventListener('input', e => { if (e.target.id === 'ctQ') filtrar('contato'); if (e.target.id === 'oraQ') filtrar('oracao'); });

// Ditado: pelo microfone do teclado, que ouve a fala corrida (o botão Ditar do app errava mais e saiu em 29.12.26).
const DITAR = '<div class="sub">Para ditar, toque no campo e use o microfone do teclado.</div>';

// ---------- Fichas: quem eu procuro? ----------
let ficha = null, tBusca, ultimaBusca = '', fRec = [];
// Abertas há pouco: ficam no cofre, criptografadas como a tela Hoje.
const fLinha = x => `<button class="lin" ${ac('abrirFicha', String(x.cod))}><span class="vt">${esc(x.nome)}<span class="sub">${esc([x.cod, x.tipo].filter(Boolean).join(' · '))}</span></span>${IC.seta}</button>`;
function fInicio() { $('fRes').innerHTML = fRec.length ? `<section><h2>Abertas há pouco</h2>${fRec.map(fLinha).join('')}</section>` : '<section><div class="vazio">As fichas que você abrir ficam aqui, para voltar a elas com um toque.</div></section>'; }
function fLembrar(f) { fRec = [{ cod: f.cod, nome: f.nome }, ...fRec.filter(x => x.cod !== f.cod)].slice(0, 8); guardar('gp_fichas', fRec).catch(() => { }); }
function fLimpa() { evFic = null; fVez++; ficha = null; ultimaBusca = ''; $('fBusca').value = ''; $('fFicha').innerHTML = ''; $('fProc').hidden = false; fInicio(); topoSeta(); }
$('fBusca').addEventListener('input', () => {
  clearTimeout(tBusca); const q = ultimaBusca = $('fBusca').value.trim(); if (q.length < 2) return fInicio();
  tBusca = setTimeout(() => {
    if (!K || q !== ultimaBusca) return; $('fRes').innerHTML = '<div class="carregando">Buscando…</div>';
    chamar('celFichasBuscar', [q], r => { if (q === ultimaBusca) $('fRes').innerHTML = '<section>' + (r.map(fLinha).join('') || '<div class="vazio">Nenhuma ficha encontrada.</div>') + '</section>'; }, null, () => { if (q === ultimaBusca) fInicio(); });
  }, 400);
});
let fVez = 0;
function abrirFicha(c) {
  if (evFic && evFic.cod !== c) evFic = evFic.cod ? null : { ...evFic, cod: c };
  const v = ++fVez; ultimaBusca = ''; feito.ficha = true; $('fBusca').value = ''; abrir('ficha'); ficha = null; $('fProc').hidden = true; $('fFicha').innerHTML = '<div class="carregando">Abrindo a ficha…</div>'; topoSeta();
  chamar('celFicha', [c], f => { if (v === fVez) { fLembrar(f); desenharFicha(f); } }, null, () => { if (v === fVez) $('fFicha').innerHTML = `<div class="cartao"><button class="botao leve" style="margin-top:0" ${ac('abrirFicha', c)}>Tentar de novo</button></div>`; });
}
function desenharFicha(f) {
  ficha = f; const ev = evFic && evFic.cod === String(f.cod) ? evFic : null, k = 'fr|' + esc(f.cod) + '|', r = 'fr|' + f.cod + '|', ti = f.tipos || [], bot = telBotoes(f.tels) + (/^[MC]-/.test(f.cod) ? `<button ${ac('visAgendar', String(f.cod), f.nome)}>Agendar visita</button>` : '');
  $('fFicha').innerHTML = `<div class="alto"><div class="quando">${esc(f.cod)}</div><div class="quem">${esc(f.nome)}</div>${f.info ? `<div class="onde">${esc(f.info)}</div>` : ''}<div class="onde">Acompanha: ${esc(f.acomp || con.eu)}</div>${bot ? `<div class="acoes varias">${bot}</div>` : ''}</div>
    <div class="corpo2"><section><h2>Novo registro</h2>${ev ? `<div class="sub" style="margin-bottom:8px">Do evento: ${esc(ev.t)}</div>${ev.d < hojeISO() ? `<label for="frDia" style="margin-top:0">Dia da conversa</label><input type="date" id="frDia" max="${hojeISO()}" value="${esc(ev.d)}" style="margin-bottom:8px">` : ''}` : ''}<textarea id="frTxt" data-k="${k}1" aria-label="Novo registro" placeholder="O que aconteceu na visita ou conversa"></textarea>
    ${DITAR}
    ${ti.length && ti.length < 10 ? `<input type="hidden" id="frTipo" data-k="${k}2"><div class="chips" role="group" aria-label="Tipo">${ti.map(t => `<button data-t="${esc(t)}" ${ac('frTp', t)}>${esc(t)}</button>`).join('')}</div>` : `<label for="frTipo">Tipo</label>${ti.length ? `<select id="frTipo" data-k="${k}2"><option value=""></option>${ti.map(t => `<option>${esc(t)}</option>`).join('')}</select>` : `<input id="frTipo" data-k="${k}2">`}`}
    <details${rascunho[r + 3] || rascunho[r + 4] ? ' open' : ''}><summary>Tema e o que ficou combinado</summary><label for="frTema">Tema</label><input id="frTema" data-k="${k}3"><label for="frComb">Ficou combinado</label><input id="frComb" data-k="${k}4" placeholder="Aparece em O que ficou em aberto"></details><button class="botao" ${ac('fichaRegistrar')}>Lançar na ficha</button></section>
    <div id="fEnd"></div><section><h2>Histórico</h2>${f.regs.map((x, i) => `<div class="hist"><div class="sub"><b>${esc(x.data)}</b> ${esc([x.tipo, x.tema].filter(Boolean).join(' · '))}</div><div class="corta" id="frg_${i}">${esc(x.txt)}</div>${String(x.txt).length > 220 ? `<button class="link" ${ac('extra', 'frg_' + i)}>Ver tudo ou menos</button>` : ''}</div>`).join('') || '<div class="vazio">Sem registros.</div>'}</section></div>`;
  restaurar($('fFicha')); frChips(); endNaFicha(f); topoSeta();
}
function frChips() { const v = $('frTipo').value; $('fFicha').querySelectorAll('.chips button').forEach(b => { const s = b.dataset.t === v; b.classList.toggle('ativo', s); b.setAttribute('aria-pressed', s); }); }
function frTp(t) { const i = $('frTipo'); i.value = i.value === t ? '' : t; rascunho['fr|' + ficha.cod + '|2'] = i.value; frChips(); }
function fichaRegistrar(b) { const c = ficha.cod, t = $('frTxt').value; if (!t.trim()) return aviso('Escreva o registro.', true); const m = $('frComb').value.trim(), a = [c, t, $('frTipo').value, $('frTema').value], dia = $('frDia') ? $('frDia').value : hojeISO(); if (!dia) return aviso('Escolha o dia da conversa.', true); if (m) a.push(m); if (dia !== hojeISO()) a.push(dia); chamar(m ? 'celFichaCombinado' : 'celFichaRegistrar', a, d => { evFic = null; largarTudo('fr|' + c + '|'); suVelho(); if (ficha && ficha.cod === c) desenharFicha(d); }, b); }

// ---------- Oração: por quem eu oro agora? ----------
let oracao = null, soPG = false, oraAtual = 'lista', leitura = null, oraI = 0, oraAb = null;
const oaK = x => 'oa|' + x.nome + '|' + String(x.pedido || '').slice(0, 60);
const oraRec = () => chamar('celOracao', [], d => { if (oraAtual !== 'ler') mostrar('oracao', d); });
function oraModo(m) {
  oraAtual = m; topoSeta(); scrollTo(0, 0);
  if (m === 'orar') { oraI = 0; return oraOrar(); }
  if (m !== 'ler') { if (oracao) mostrar('oracao', oracao, false, true); return oraRec(); }
  if (document.activeElement) document.activeElement.blur(); $('oracao').innerHTML = '<div class="carregando">Carregando…</div>';
  chamar('celOracaoPGLer', [], lerPG, null, () => { if (oraAtual === 'ler') $('oracao').innerHTML = `<div class="cartao"><button class="botao leve" style="margin-top:0" ${ac('oraModo', 'ler')}>Tentar de novo</button></div>`; });
}
DES.oracao = d => {
  oracao = d; if (oraAtual === 'ler') return; if (oraAtual === 'orar') return oraOrar();
  const n = d.itens.length, pg = d.itens.filter(x => x.pg).length;
  $('oracao').innerHTML = `<div class="alto"><div class="quem">${n ? plural(n, 'pedido de oração', 'pedidos de oração') : 'Nenhum pedido de oração'}</div><div class="onde">${pg ? plural(pg, 'vai ao PG', 'vão ao PG') : 'Nenhum marcado para o PG'}</div><div class="acoes">${n ? `<button class="p" ${ac('oraModo', 'orar')}>Orar agora</button>` : `<button class="p" ${ac('novo', 'oracao')}>Novo pedido</button>`}<button ${ac('oraModo', 'ler')}>Ler no PG</button></div></div>
    <div class="corpo2"><section>${n ? `<input id="oraQ" data-k="oraQ" type="search" placeholder="Buscar nome ou pedido" aria-label="Buscar nome ou pedido"><div class="filtros"><button class="${soPG ? '' : 'ativo'}" ${ac('oraFiltro', false)}>Todos (${n})</button><button class="${soPG ? 'ativo' : ''}" ${ac('oraFiltro', true)}>Vão ao PG (${pg})</button></div>` : ''}` +
    d.itens.map((x, i) => `<div class="tfl" data-q="${esc(norm(x.nome + ' ' + x.pedido))}"${x.pg ? ' data-pg' : ''}><button class="tft" ${ac('oraAbrir', i)}><b>${esc(x.nome)}</b><span class="ped">${esc(x.pedido)}</span><span class="sub">${esc([x.data, x.sit, x.acomp].filter(Boolean).join(' · '))}</span></button><button class="pil${x.pg ? ' ok' : ''}" aria-pressed="${!!x.pg}" aria-label="Levar ao PG: ${esc(x.nome)}" ${ac('oraPG', i)}>${x.pg ? '✓ PG' : 'PG'}</button></div>`).join('') + '</section></div>';
};
// Orar: um pedido por vez, em letra grande. Passar de um para outro não grava nada.
function oraOrar() {
  const l = oracao.itens.filter(x => !soPG || x.pg), fimL = oraI >= l.length, x = l[oraI];
  $('oracao').innerHTML = fimL ? `<div class="alto"><div class="quem">${l.length ? 'Você passou por todos os pedidos' : 'Nenhum pedido nesta lista'}</div><div class="acoes"><button class="p" ${ac('oraModo', 'lista')}>Voltar aos pedidos</button></div></div><div class="corpo2"></div>`
    : `<div class="alto"><div class="quando">${oraI + 1} de ${l.length}${soPG ? ' que vão ao PG' : ''}</div><div class="quem">${esc(x.nome)}</div></div><div class="corpo2"><section><div class="orar">${esc(x.pedido)}</div>${x.acomp ? `<div class="sub">${esc(x.acomp)}</div>` : ''}<div class="sub">${esc([x.data, x.sit].filter(Boolean).join(' · '))}</div>
      <button class="botao" ${ac('oraVai', 1)}>${oraI + 1 < l.length ? 'Próximo' : 'Terminar'}</button><div class="botoes">${oraI ? `<button ${ac('oraVai', -1)}>Anterior</button>` : ''}<button ${ac('oraAbrir', oracao.itens.indexOf(x))}>Acompanhar</button></div></section></div>`;
}
function oraVai(n) { oraI = Math.max(0, oraI + n); oraOrar(); scrollTo(0, 0); }
const fim = a => a === 'Respondido' || a === 'Encerrado';
function oraFiltro(v) { soPG = v; mostrar('oracao', oracao, false, true); }
function oraPG(i) { const x = oracao.itens[i]; x.pg = !x.pg; mostrar('oracao', oracao, false, true); otimista('oracao', 'celOracaoPG', [x.lin, x.nome, x.pg], d => mostrar('oracao', d), oraRec); }
function oraAbrir(i) {
  const x = oraAb = oracao.itens[i]; if (!x) return;
  folha(`<h2>${esc(x.nome)}</h2><div style="white-space:pre-wrap">${esc(x.pedido)}</div><div class="sub">${esc([x.data, x.sit].filter(Boolean).join(' · '))}</div><label for="oaT">Acompanhamento</label><textarea id="oaT" data-k="${esc(oaK(x))}">${esc(x.acomp)}</textarea><button class="botao" ${ac('oraAcao', '')}>Salvar</button>
    <label>Mudar a situação</label><div class="botoes" style="margin-top:0">${oracao.acoes.map(a => `<button class="${fim(a) ? 'perigo' : ''}" ${ac('oraAcao', a)}>${esc(a)}</button>`).join('')}</div>`);
}
function oraAcao(a, b) {
  if (fim(a) && !confirma(b, 'Confirmar: ' + a)) return;
  const x = oraAb, v = $('oaT').value; chamar('celOracaoAcao', [x.lin, x.nome, a, v], d => { largar(oaK(x), v); fecharFolha(); mostrar('oracao', d); }, b);
}
function lerPG(d) {
  leitura = d; if (oraAtual !== 'ler') return; const s = (x, i, extra) => `<div class="ler"><span class="n">${i + 1}.</span><b>${esc(x.curto)}</b> · ${esc(x.pedido)}${extra}</div>`;
  $('oracao').innerHTML = `<div class="alto"><div class="quem">Para ler no PG</div><div class="onde">${plural(d.pg.length, 'pedido', 'pedidos')} e ${plural(d.grat.length, 'motivo de gratidão', 'motivos de gratidão')}</div>${d.pg.length > 1 ? `<div class="acoes"><button class="p" ${ac('pgOrado', -1)}>Todos orados no PG</button></div>` : ''}</div>
    <div class="corpo2"><section><h2>Pedidos</h2>${d.pg.map((x, i) => s(x, i, `<div class="botoes"><button ${ac('pgOrado', i)}>Orado no PG</button></div>`)).join('') || '<div class="vazio">Nenhum pedido marcado. Na lista de pedidos, toque em "PG" nos que quer ler.</div>'}</section>
    <section><h2>Gratidão</h2>${d.grat.map((x, i) => s(x, i, (x.acomp ? `<div class="sub">${esc(x.acomp)}</div>` : '') + `<div class="botoes"><button class="verde" ${ac('gratMencionar', i)}>Mencionado no PG</button></div>`)).join('') || '<div class="vazio">Nenhum motivo de gratidão. Toque num pedido e escolha "Gratidão".</div>'}</section></div>`;
}
function gratMencionar(i, b) { const x = leitura.grat[i]; if (confirma(b, 'Confirmar: vai para o histórico', true)) chamar('celGratidaoMencionada', [x.lin, x.nome], lerPG, b); }
function pgOrado(i, b) {
  if (!confirma(b, i < 0 ? 'Confirmar: tirar todos do PG' : 'Confirmar: tirar do PG', true)) return;
  const idsPG = (i < 0 ? leitura.pg : [leitura.pg[i]]).map(x => [x.lin, x.nome]); leitura.pg = i < 0 ? [] : leitura.pg.filter((x, k) => k !== i); lerPG(leitura);
  otimista('leitura', 'celOradoPG', [idsPG], lerPG, () => chamar('celOracaoPGLer', [], lerPG));
}

// ---------- Mais: os números do alto são lidos um por vez, sem travar a tela ----------
let maVez = 0;
const MA = { visitas: () => visitas && visitas.ag.filter(x => x.passou).length, sumidos: () => sumidos && sumidos.itens.length, abertos: () => abertos && abertos.fichas.length + abertos.reunioes.length };
function maNum() { Object.keys(MA).forEach(p => { const n = MA[p]() ?? '…', e = $('ma_' + p); e.textContent = n; e.classList.toggle('tem', n > 0); }); }
async function maCarregar() {
  const v = vida, vez = ++maVez; maNum();
  for (const p of Object.keys(MA)) {
    if (feito[p] && MA[p]() != null) continue;
    try { const d = await api(TELAS[p], []); if (v !== vida) return; if (d) mostrar(p, d); } catch { if (v !== vida) return; if (MA[p]() == null) $('ma_' + p).textContent = '–'; continue; }
    if (vez !== maVez) return; maNum();
  }
}

// ---------- Visitas ----------
let visitas = null, visAba = 'sug', visN = 5, tVis;
const DS = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const diaBr = s => { const p = String(s).split('-').map(Number); return DS[new Date(p[0], p[1] - 1, p[2]).getDay()] + ', ' + dois(p[2]) + '/' + dois(p[1]) + (p[0] === new Date().getFullYear() ? '' : '/' + p[0]); };
const abas = (fn, l, m) => `<div class="abas">${l.map(([k, t]) => `<button class="${m === k ? 'ativo' : ''}" ${ac(fn, k)}>${t}</button>`).join('')}</div>`;
const equipe = () => { const l = (visitas && visitas.equipe) || (reunioes && reunioes.equipe) || [con.eu]; return l; };
const opcoes = (l, v) => l.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('');
const comEla = l => l.length > 1 ? [...l, l.join(' e ')] : l;
const visExtra = x => `${x.end ? `<div class="ende">${esc(x.end)}</div>` : ''}<div class="botoes">${telBotoes(x.tels)}${x.end ? endLinks(x) : ''}<button ${ac('abrirFicha', x.cod)}>Abrir ficha</button></div>`;
DES.visitas = d => {
  visitas = d; const atras = d.ag.filter(x => x.passou).length;
  let h = abas('visModo', [['sug', 'Sugestões'], ['ag', `Agendadas (${d.ag.length})`]], visAba);
  if (visAba === 'sug') {
    if (atras) h += `<button class="cartao tudo" ${ac('visModo', 'ag')}><b>${atras === 1 ? '1 visita já passou' : atras + ' visitas já passaram'} e falta registrar</b> <span class="lnk">Ver ›</span></button>`;
    h += `<div class="cartao"><b>${esc(d.emDia)} de ${esc(d.familias)} famílias</b> <span class="sub">visitadas nos últimos 12 meses</span><div class="barra"><i style="width:${d.familias ? Math.round(100 * d.emDia / d.familias) : 0}%"></i></div></div>`;
    h += d.sug.slice(0, visN).map((x, i) => `<div class="cartao"><div class="nome">${esc(x.nome)}</div><div class="sub">${esc([x.tipo, x.bairro].filter(Boolean).join(' · '))}</div><div class="motivo">${x.mot.map(m => `<span class="chip">${esc(m)}</span>`).join('')}</div>
      <div class="botoes"><button class="cheio" ${ac('visAgendar', x.cod, x.nome)}>Agendar</button><button ${ac('visRegistrar', x.cod, x.nome)}>Registrar</button><button ${ac('extra', 'vp_' + i)}>Agora não</button><button ${ac('extra', 'vm_' + i)}>Contato</button></div>
      <div class="extra" id="vp_${i}"><label style="margin-top:0">Voltar a sugerir em</label><div class="botoes" style="margin-top:0">${[30, 60, 90].map(n => `<button ${ac('visPular', x.cod, n)}>${n} dias</button>`).join('')}</div></div>
      <div class="extra" id="vm_${i}">${visExtra(x)}</div>
      ${x.perto.length ? `<div class="sub" style="margin-top:8px">No mesmo bairro: ${x.perto.map(y => `<button class="link" ${ac('visAgendar', y.cod, y.nome)}>${esc(y.nome)}</button>`).join(', ')}</div>` : ''}</div>`).join('') || '<div class="cartao">Nenhuma família para sugerir agora.</div>';
    if (d.sug.length > visN) h += `<button class="botao leve" ${ac('visMais')}>Ver mais (${d.total - visN})</button>`;
    h += `<button class="botao leve" ${ac('visOutra')}>Escolher outra família</button>`;
  } else {
    h += d.ag.map((x, i) => `<div class="cartao"><div class="nome">${esc(x.nome)}</div><div class="sub">${esc([diaBr(x.dia), x.hora, x.quem].filter(Boolean).join(' · '))}</div>${x.passou ? '<div class="aviso">Essa visita já passou. Registre como foi, mude o dia ou cancele.</div>' : ''}${visExtra(x)}
      <div class="botoes"><button class="${x.passou || x.dia === hojeISO() ? 'cheio' : ''}" ${ac('visRegistrar', x.cod, x.nome, x.dia, x.quem)}>Registrar</button><button ${ac('visAgendar', x.cod, x.nome, i)}>Mudar</button><button class="perigo" ${ac('visCancelar', x.cod)}>Cancelar</button></div></div>`).join('') || '<div class="cartao">Nenhuma visita agendada.</div>';
    h += `<button class="botao leve" ${ac('visOutra')}>Agendar ou registrar outra</button>`;
  }
  $('visitas').innerHTML = h;
};
function visModo(m) { visAba = m; if (visitas) mostrar('visitas', visitas, false, true); }
function visMais() { visN += 5; mostrar('visitas', visitas, false, true); }
function visOutra() { folha('<h2>Visita: qual família?</h2><input id="vsQ" type="search" autocomplete="off" placeholder="Nome ou código" aria-label="Nome ou código"><div id="vsRes"></div>'); $('vsQ').focus(); }
document.addEventListener('input', e => {
  if (e.target.id !== 'vsQ') return; clearTimeout(tVis); const q = e.target.value.trim(); if (q.length < 2) { $('vsRes').innerHTML = ''; return; }
  const vale = () => K && $('vsQ') && $('vsQ').value.trim() === q;
  tVis = setTimeout(() => { if (!vale()) return; $('vsRes').innerHTML = '<div class="carregando">Buscando…</div>';
    chamar('celFichasBuscar', [q], r => { if (vale()) $('vsRes').innerHTML = r.filter(x => /^[MC]-/.test(x.cod)).map(x => op(esc(x.nome), esc(x.cod), 'visEscolher', String(x.cod), x.nome)).join('') || '<div class="sub">Nenhum membro ou congregado encontrado.</div>'; }, null, () => { if (vale()) $('vsRes').innerHTML = ''; }); }, 400);
});
function visEscolher(c, n) { folha(`<h2>${esc(n)}</h2>` + op('Agendar visita', '', 'visAgendar', c, n) + op('Registrar visita feita', 'O texto vai para a ficha', 'visRegistrar', c, n)); }
const feitoV = (pre, m) => d => { suVelho(); largarTudo(pre); fecharFolha(); visAba = m; tHoje = 0; if (atual !== 'visitas') { feito.visitas = true; abrir('visitas'); } mostrar('visitas', d); };
function visAgendar(c, n, i) {
  const x = typeof i === 'number' ? visitas.ag[i] : null, k = 'va|' + esc(c) + '|';
  folha(`<h2>${x ? 'Mudar a visita' : 'Agendar visita'}</h2><div class="nome">${esc(n)}</div><div class="duas"><div><label for="va1">Dia</label><input type="date" id="va1" data-k="${k}1" min="${hojeISO()}" value="${x && !x.passou ? x.dia : ''}"></div><div><label for="va2">Hora</label><input type="time" id="va2" data-k="${k}2" value="${x ? esc(x.hora) : ''}"></div></div>
    <label for="va3">Quem vai</label><select id="va3" data-k="${k}3">${opcoes(comEla(equipe()), (x && x.quem) || con.eu)}</select><div class="sub" style="margin-top:8px">Na agenda aparece só "Visita" e o nome. O motivo não vai.</div><button class="botao" ${ac('visSalvarAg', c, !!x)}>${x ? 'Salvar mudança' : 'Agendar'}</button>`);
}
function visSalvarAg(c, mudar, b) { if (!$('va1').value) return aviso('Escolha o dia.', true); chamar('celVisitaAgendar', [{ cod: c, dia: $('va1').value, hora: $('va2').value, quem: $('va3').value, mudar }], feitoV('va|' + c + '|', 'ag'), b); }
function visRegistrar(c, n, dia, quem) {
  const k = 'vr|' + esc(c) + '|', h = hojeISO(); if (typeof dia !== 'string' || dia > h) dia = h; if (typeof quem !== 'string') quem = con.eu;
  folha(`<h2>Registrar visita</h2><div class="nome">${esc(n)}</div><div class="duas"><div><label for="vr1">Dia</label><input type="date" id="vr1" data-k="${k}1" max="${h}" value="${dia}"></div><div><label for="vr2">Quem foi</label><select id="vr2" data-k="${k}2">${opcoes(comEla(equipe()), quem)}</select></div></div>
    <label for="vr3">Como foi</label><textarea id="vr3" data-k="${k}3" style="min-height:110px"></textarea>${DITAR}<label for="vr4">Tema (opcional)</label><input id="vr4" data-k="${k}4">
    <label for="vr5">Próximo passo</label><select id="vr5" data-k="${k}5"><option value="">Nenhum</option><option value="tarefa">Criar tarefa</option><option value="oracao">Lançar pedido de oração</option><option value="retorno">Marcar retorno</option></select>
    <div id="vrT"><label for="vr6">Texto</label><input id="vr6" data-k="${k}6"></div><div id="vrD" class="duas"><div><label for="vr7">Dia</label><input type="date" id="vr7" data-k="${k}7" min="${h}"></div><div id="vrH"><label for="vr8">Hora</label><input type="time" id="vr8" data-k="${k}8"></div></div>
    <button class="botao" ${ac('visSalvarReg', c)}>Lançar na ficha</button>`); vrTroca();
}
function vrTroca() { const v = $('vr5').value, m = (i, s) => { $(i).style.display = s ? '' : 'none'; }; m('vrT', v === 'tarefa' || v === 'oracao'); m('vrD', v === 'tarefa' || v === 'retorno'); m('vrH', v === 'retorno'); }
document.addEventListener('change', e => { if (e.target.id === 'vr5') vrTroca(); });
function visSalvarReg(c, b) {
  const v = i => $('vr' + i).value.trim(), t = v(5); if (!v(1)) return aviso('Escolha o dia da visita.', true); if (!v(3)) return aviso('Escreva como foi a visita.', true);
  if ((t === 'tarefa' || t === 'oracao') && !v(6)) return aviso('Escreva o texto do próximo passo.', true); if ((t === 'tarefa' || t === 'retorno') && !v(7)) return aviso('Escolha o dia do próximo passo.', true);
  chamar('celVisitaRegistrar', [{ cod: c, dia: v(1), quem: v(2), texto: v(3), tema: v(4), prox: { tipo: t, texto: v(6), dia: v(7), hora: v(8) } }], feitoV('vr|' + c + '|', visAba), b);
}
function visPular(c, n, b) { chamar('celVisitaPular', [c, n], d => mostrar('visitas', d), b); }
function visCancelar(c, b) { if (confirma(b, 'Confirmar: cancelar')) chamar('celVisitaCancelar', [c], d => { tHoje = 0; mostrar('visitas', d); }, b); }

// ---------- Reuniões ----------
let reunioes = null, reAba = 'ag', reAberto = '', reAuto = '', reTar = 0;
const reMin = n => reunioes.mins.find(m => m.nome === n) || { nome: n, assuntos: [], ult: null };
const reParada = m => !m.ult || m.ult.dias > reunioes.limite;
const reQuando = m => !m.ult ? 'Nenhuma reunião registrada' : 'Última: ' + diaBr(m.ult.dia) + (m.ult.dias ? ` · há ${m.ult.dias} dia${m.ult.dias > 1 ? 's' : ''}` : ' · hoje');
DES.reunioes = d => {
  reunioes = d; let h = abas('reModo', [['ag', `Agendadas (${d.ag.length})`], ['min', 'Ministérios']], reAba);
  if (reAba === 'ag') {
    h += `<div class="botoes" style="margin:0 0 10px"><button class="cheio" ${ac('reAgendar', '')}>Agendar reunião</button><button ${ac('reRegistrar', '')}>Registrar reunião</button></div>`;
    h += d.ag.map((x, i) => `<div class="cartao"><div class="nome">${esc(x.min)}</div><div class="sub">${esc([diaBr(x.dia), x.hora, x.local].filter(Boolean).join(' · '))}</div>${x.passou ? '<div class="aviso">Essa reunião já passou. Registre, mude o dia ou cancele.</div>' : ''}${x.pauta ? `<div class="reg" style="border:0">${esc(x.pauta)}</div>` : ''}
      <div class="botoes"><button class="${x.passou || x.dia === hojeISO() ? 'cheio' : ''}" ${ac('reRegistrar', x.min, i)}>Registrar</button><button ${ac('reAgendar', x.min, i)}>Mudar</button><button class="perigo" ${ac('reCancelar', i)}>Cancelar</button></div></div>`).join('') || '<div class="cartao">Nenhuma reunião agendada.</div>';
  } else {
    const n = d.mins.filter(reParada).length; if (n) h += `<div class="cartao"><b>${n}</b> <span class="sub">sem reunião registrada nos últimos ${esc(d.limite)} dias</span></div>`;
    h += d.mins.map((m, i) => `<div class="cartao ct"><div class="cab" ${ac('reAbrir', m.nome)}><div><div class="nome">${esc(m.nome)}</div><div class="sub${reParada(m) ? ' alerta' : ''}">${esc(reQuando(m))}</div></div>${m.assuntos.length ? `<span class="chip">${m.assuntos.length} assunto${m.assuntos.length > 1 ? 's' : ''}</span>` : ''}</div>` + (reAberto !== m.nome ? '' : `<div class="corpo">${m.lider ? `<div class="sub">Líder: ${esc(m.lider)}</div>` : ''}
      ${m.ult && m.ult.dec ? `<label>Decisões da última reunião</label><div class="reg" style="border:0;padding-top:0">${esc(m.ult.dec)}</div>` : ''}
      ${m.assuntos.length ? `<label>Assuntos para a próxima</label>${m.assuntos.map((a, j) => `<div class="tf lado"><span>${esc(a)}</span><button class="link" ${ac('reTirar', i, j)}>Tirar</button></div>`).join('')}` : ''}
      <label for="reA">Anotar assunto para a próxima</label><input id="reA" data-k="ra|${esc(m.nome)}"><div class="botoes"><button ${ac('reAssunto', m.nome)}>Anotar assunto</button></div>
      <div class="botoes"><button class="cheio" ${ac('reAgendar', m.nome)}>Agendar</button><button ${ac('reRegistrar', m.nome)}>Registrar</button>${m.ult ? `<button ${ac('reResumo', i)}>Resumo da última</button>` : ''}</div></div>`) + '</div>').join('');
  }
  $('reunioes').innerHTML = h;
};
const reRedes = () => mostrar('reunioes', reunioes, false, true);
function reModo(m) { reAba = m; if (reunioes) reRedes(); }
function reAbrir(n) { reAberto = reAberto === n ? '' : n; reRedes(); }
// Do botão +: a lista de ministérios precisa estar carregada antes de abrir o formulário.
function reMenu(b) { if (reunioes) return folha('<h2>Reunião</h2>' + op('Agendar reunião', 'Entra na agenda', 'reAgendar', '') + op('Registrar reunião', 'Vai para a aba do ministério', 'reRegistrar', '')); chamar('celReunioes', [], d => { mostrar('reunioes', d); reMenu(); }, b); }
const reSel = n => `<label for="rnM">Ministério</label><select id="rnM"${n ? ' disabled' : ''}>${n ? '' : '<option value="">Escolha</option>'}${opcoes(reunioes.mins.map(m => m.nome), n)}</select>`;
const reK = n => 'rn|' + n + '|';
// Ao escolher o ministério: mostra as últimas decisões e leva os assuntos anotados para a pauta.
function reTroca(ag) {
  const n = $('rnM').value, m = reMin(n), a = m.assuntos.map(x => '- ' + x).join('\n'), novoT = [ag ? ag.pauta : '', a].filter(Boolean).join('\n');
  if (!$('rnP').value.trim() || $('rnP').value === reAuto) { $('rnP').value = novoT; } reAuto = novoT;
  $('rnU').innerHTML = m.ult && m.ult.dec ? `<details><summary>Decisões da última reunião (${esc(diaBr(m.ult.dia))})</summary><div class="reg" style="border:0;padding-top:0">${esc(m.ult.dec)}</div></details>` : '';
}
document.addEventListener('change', e => { if (e.target.id === 'rnM') reTroca(); });
// Só saem da lista os assuntos que continuam escritos na pauta.
const reUsados = n => reMin(n).assuntos.filter(a => $('rnP').value.includes(a));
const reDe = i => { const x = typeof i === 'number' && reunioes.ag[i]; return x ? { de: x.dia, deHora: x.hora } : {}; };
const feitoR = m => d => { fecharFolha(); reAba = m || reAba; tHoje = 0; if (atual !== 'reunioes') { feito.reunioes = true; abrir('reunioes'); } mostrar('reunioes', d); };
function reAgendar(n, i) {
  const x = typeof i === 'number' ? reunioes.ag[i] : null;
  folha(`<h2>${x ? 'Mudar a reunião' : 'Agendar reunião'}</h2>${reSel(n)}<div class="duas"><div><label for="rn1">Dia</label><input type="date" id="rn1" min="${hojeISO()}" value="${x && !x.passou ? x.dia : ''}"></div><div><label for="rn2">Hora</label><input type="time" id="rn2" value="${x ? esc(x.hora) : ''}"></div></div><label for="rn3">Local</label><input id="rn3" value="${x ? esc(x.local) : ''}">
    <label for="rnP">Pauta</label><textarea id="rnP" style="min-height:110px"></textarea><div id="rnU"></div><div class="sub" style="margin-top:8px">A pauta fica na planilha e não vai para a agenda.</div><button class="botao" ${ac('reSalvarAg', x ? i : -1)}>${x ? 'Salvar mudança' : 'Agendar'}</button>`); reAuto = ''; reTroca(x);
}
function reSalvarAg(i, b) {
  const n = $('rnM').value; if (!n) return aviso('Escolha o ministério.', true); if (!$('rn1').value) return aviso('Escolha o dia.', true);
  chamar('celReuniaoAgendar', [{ min: n, dia: $('rn1').value, hora: $('rn2').value, local: $('rn3').value, pauta: $('rnP').value, assuntos: reUsados(n), ...(i >= 0 ? reDe(i) : {}) }], feitoR('ag'), b);
}
function reRegistrar(n, i) {
  const x = typeof i === 'number' ? reunioes.ag[i] : null, h = hojeISO(), k = reK(n || '');
  folha(`<h2>Registrar reunião</h2>${reSel(n)}<label for="rn1">Dia</label><input type="date" id="rn1" max="${h}" value="${x && x.dia <= h ? x.dia : h}"><label for="rn4">Presentes</label><input id="rn4" data-k="${esc(k)}4">
    <label for="rnP">Pauta</label><textarea id="rnP" data-k="${esc(k)}P" style="min-height:90px"></textarea><div id="rnU"></div><label for="rn5">Decisões</label><textarea id="rn5" data-k="${esc(k)}5" style="min-height:90px"></textarea><label for="rn6">Observação (não vai no resumo)</label><textarea id="rn6" data-k="${esc(k)}6"></textarea>
    <label>Tarefas que saíram da reunião</label><div id="rnT"></div><button class="botao leve" style="margin-top:0" ${ac('reTarefa')}>+ Tarefa</button><button class="botao" ${ac('reSalvarReg', x ? i : -1, k)}>Registrar no ministério</button>`); reTar = 0; reAuto = ''; reTroca(x);
}
function reTarefa() {
  const i = reTar++, d = document.createElement('div'); d.className = 'tf'; d.dataset.t = i;
  d.innerHTML = `<input id="rt1_${i}" placeholder="O que fazer" aria-label="O que fazer"><div class="duas"><div><label for="rt2_${i}">Responsável</label><input id="rt2_${i}" list="rtL" value="${esc(con.eu)}"></div><div><label for="rt3_${i}">Prazo</label><input type="date" id="rt3_${i}" min="${hojeISO()}" value="${diaISO(7)}"></div></div>${i ? '' : `<datalist id="rtL">${equipe().map(x => `<option value="${esc(x)}">`).join('')}</datalist><div class="sub" style="margin-top:6px">Se o responsável não for da equipe, a tarefa entra na sua lista com o nome da pessoa.</div>`}`;
  $('rnT').append(d); $('rt1_' + i).focus();
}
let reFim = null;
function reSalvarReg(i, k, b) {
  const n = $('rnM').value, v = x => $(x).value.trim(); if (!n) return aviso('Escolha o ministério.', true); if (!v('rn1')) return aviso('Escolha o dia.', true); if (!v('rnP') && !v('rn5')) return aviso('Escreva a pauta ou as decisões.', true);
  const tarefas = [...$('rnT').querySelectorAll('[data-t]')].map(e => e.dataset.t).map(j => ({ t: v('rt1_' + j), quem: v('rt2_' + j), dia: v('rt3_' + j) })).filter(x => x.t); if (tarefas.some(x => !x.dia)) return aviso('Escolha o prazo de cada tarefa.', true);
  const o = { min: n, dia: v('rn1'), pres: v('rn4'), pauta: v('rnP'), dec: v('rn5'), obs: v('rn6'), tarefas, assuntos: reUsados(n), ...(i >= 0 ? reDe(i) : {}) };
  chamar('celReuniaoRegistrar', [o], d => { suVelho(); largarTudo(k); feitoR()(d); resumo({ ...o, tarefas: d.falhou ? [] : tarefas }); }, b);
}
// Resumo para WhatsApp: a pessoa escolhe para quem mandar. A observação fica de fora.
function resumo(o) {
  reFim = [`*Reunião: ${o.min}*`, diaBr(o.dia), o.pauta && '\n*Pauta*\n' + o.pauta, o.dec && '\n*Decisões*\n' + o.dec, o.tarefas.length && '\n*Tarefas*\n' + o.tarefas.map(t => `- ${t.t}${t.quem ? ' (' + t.quem + ')' : ''} até ${diaBr(t.dia)}`).join('\n')].filter(Boolean).join('\n');
  folha(`<h2>Resumo da reunião</h2><div class="reg" style="border:0">${esc(reFim)}</div><div class="sub">Confira antes de enviar. A observação ficou de fora.</div><div class="botoes"><a class="cheio" href="https://wa.me/?text=${esc(encodeURIComponent(reFim))}" target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a><button ${ac('fecharFolha')}>Fechar</button></div>`);
}
function reResumo(i) { const m = reunioes.mins[i]; resumo({ min: m.nome, dia: m.ult.dia, pauta: m.ult.pauta, dec: m.ult.dec, tarefas: [] }); }
function reCancelar(i, b) { const x = reunioes.ag[i]; if (confirma(b, 'Confirmar: cancelar')) chamar('celReuniaoCancelar', [{ min: x.min, de: x.dia, deHora: x.hora }], d => { tHoje = 0; mostrar('reunioes', d); }, b); }
function reAssunto(n, b) { const t = $('reA').value.trim(); if (!t) return aviso('Escreva o assunto.', true); chamar('celReuniaoAssunto', [n, t], d => { delete rascunho['ra|' + n]; mostrar('reunioes', d); }, b); }
function reTirar(i, j, b) { const m = reunioes.mins[i]; if (confirma(b, 'Confirmar')) chamar('celReuniaoAssuntoTirar', [m.nome, m.assuntos[j]], d => mostrar('reunioes', d), b); }

// ---------- Quem está sumindo ----------
let sumidos = null, suPedi = false;
const plural = (n, u, v) => n + ' ' + (n === 1 ? u : v);
// As listas são lidas de novo na próxima vez que forem abertas.
function suVelho() { feito.sumidos = feito.abertos = false; suPedi = false; }
// Na tela Hoje: um aviso curto, lido depois que a tela já abriu. Não fica guardado no celular.
function suHoje() {
  const c = $('hSu'); if (!c) return; const n = sumidos ? sumidos.itens.length : 0;
  c.innerHTML = n ? `<button class="vai" ${ac('abrir', 'sumidos')}><span class="vt">${plural(n, 'pessoa sumindo das aulas', 'pessoas sumindo das aulas')}</span>${IC.seta}</button>` : '';
  if (suPedi || !K) return; suPedi = true; const v = vida;
  api('celSumidos', []).then(d => { if (v === vida && d) { sumidos = d; if ($('hSu')) suHoje(); } }).catch(() => { });
}
DES.sumidos = d => {
  sumidos = d; suPedi = true; suHoje();
  $('sumidos').innerHTML = '<div class="sub" style="margin:0 2px 10px">Quem faltou às 2 últimas aulas, ou mais, nas turmas com chamada.</div>' + (d.itens.map((x, i) => `<div class="cartao"><div class="nome">${esc(x.nome)}</div><div class="sub">${esc(x.turma)}</div>
      <div class="motivo"><span class="chip">${x.seg} faltas seguidas</span><span class="chip">${x.veio ? 'Veio pela última vez: ' + esc(diaBr(x.veio)) : 'Não veio a nenhuma aula'}</span></div>${x.visita ? `<div class="sub" style="margin-top:6px">Visita agendada: ${esc(diaBr(x.visita))}</div>` : ''}
      ${x.cod ? `${norm(x.ficha) === norm(x.nome) ? '' : `<div class="sub" style="margin-top:6px">Ficha: ${esc(x.ficha)}</div>`}<div class="botoes">${telBotoes(x.tels)}${/^[MC]-/.test(x.cod) && !x.visita ? `<button ${ac('visAgendar', x.cod, x.ficha)}>Agendar visita</button>` : ''}<button ${ac('abrirFicha', x.cod)}>Abrir ficha</button><button class="cheio" ${ac('suFalei', i)}>Já falei</button></div>`
      : `<div class="aviso">Na chamada não dá para saber de quem é a ficha. Escolha uma vez e o app guarda.</div><div class="botoes">${x.opc.map(o => `<button ${ac('suLigar', i, o.cod)}>${esc(o.nome)}</button>`).join('')}<button ${ac('suBuscar', i)}>Procurar a ficha</button><button class="cheio" ${ac('suFalei', i)}>Já falei</button></div>`}</div>`).join('') || '<div class="cartao">Ninguém com 2 faltas seguidas esperando contato.</div>') +
    (d.falados ? `<div class="sub" style="margin:0 2px 8px">${plural(d.falados, 'pessoa já teve contato e volta', 'pessoas já tiveram contato e voltam')} para a lista se faltar de novo.</div>` : '');
};
const suDe = x => ({ turma: x.turma, nome: x.nome, cab: x.cab });
function suLigar(i, c, b) { chamar('celSumidoFicha', [{ ...suDe(sumidos.itens[i]), cod: c }], d => { fecharFolha(); mostrar('sumidos', d); }, b); }
let suI = 0, tSu;
function suBuscar(i) { suI = i; folha(`<h2>De quem é a ficha?</h2><div class="sub">Nome na chamada: ${esc(sumidos.itens[i].nome)}</div><input id="suQ" type="search" autocomplete="off" placeholder="Nome ou código" aria-label="Nome ou código" style="margin-top:10px"><div id="suRes"></div>`); $('suQ').focus(); }
document.addEventListener('input', e => {
  if (e.target.id !== 'suQ') return; clearTimeout(tSu); const q = e.target.value.trim(); if (q.length < 2) { $('suRes').innerHTML = ''; return; }
  const vale = () => K && $('suQ') && $('suQ').value.trim() === q;
  tSu = setTimeout(() => { if (!vale()) return; $('suRes').innerHTML = '<div class="carregando">Buscando…</div>';
    chamar('celFichasBuscar', [q], r => { if (vale()) $('suRes').innerHTML = r.filter(x => /^(M|C|MI)-/.test(x.cod)).map(x => op(esc(x.nome), esc(x.cod), 'suLigar', suI, String(x.cod))).join('') || '<div class="sub">Nenhuma ficha encontrada.</div>'; }, null, () => { if (vale()) $('suRes').innerHTML = ''; }); }, 400);
});
function suFalei(i) {
  const x = sumidos.itens[i], k = 'su|' + esc(x.turma + '|' + x.nome);
  folha(`<h2>Já falei</h2><div class="nome">${esc(x.nome)}</div>${x.cod ? `<label for="suT">O que conversaram (opcional, vai para a ficha)</label><textarea id="suT" data-k="${k}"></textarea>` : '<div class="sub" style="margin-top:8px">Para escrever o que conversaram, escolha antes a ficha.</div>'}<div class="sub" style="margin-top:8px">Sai da lista e só volta se faltar de novo.</div><button class="botao" ${ac('suSalvar', i)}>Anotar contato</button>`);
}
function suSalvar(i, b) { const x = sumidos.itens[i]; chamar('celSumidoFalei', [{ ...suDe(x), cod: x.cod, texto: $('suT') ? $('suT').value : '' }], d => { delete rascunho['su|' + x.turma + '|' + x.nome]; fecharFolha(); mostrar('sumidos', d); }, b); }

// ---------- Aniversários ----------
let anivs = null, anPedi = false;
const anNome = n => String(n).replace(/\s*\(.*?\)/g, '').trim();
const anDia = x => x.falta === 0 ? 'Hoje' : x.falta === 1 ? 'Amanhã' : x.falta === -1 ? 'Ontem' : diaBr(x.dia);
// Menor de idade: sem mensagem pronta, porque o telefone costuma ser dos pais.
function anBotoes(x) {
  if (x.menor || x.falta > 0) return telBotoes(x.tels);
  const t = `Olá, ${anNome(x.nome).split(' ')[0]}! Aqui é o Pr. ${con.eu}, da PIBI. ${x.falta ? 'Seu aniversário foi há poucos dias, e quero deixar o meu abraço.' : 'Feliz aniversário!'} Agradeço a Deus pela sua vida e oro para que ele abençoe este novo ano.`;
  return telBotoes(x.tels).replace(/href="(https:\/\/wa\.me\/\d+)"/g, (m, u) => `href="${u}?text=${esc(encodeURIComponent(t))}"`);
}
const anCartao = x => `<div class="cartao"><div class="nome">${esc(x.nome)}</div><div class="sub">${esc([anDia(x), x.idade ? (x.falta < 0 ? 'fez ' : 'faz ') + x.idade : '', x.tipo].filter(Boolean).join(' · '))}</div>${x.menor ? '<div class="sub">Menor de idade: o telefone pode ser dos pais.</div>' : ''}<div class="botoes">${anBotoes(x)}<button ${ac('abrirFicha', x.cod)}>Abrir ficha</button></div></div>`;
// Na tela Hoje: só quem faz anos hoje. Lido depois que a tela já abriu e nunca guardado no celular.
function anHoje() {
  const c = $('hAn'); if (!c) return; const l = anivs && anivs.de === hojeISO() ? anivs.itens.filter(x => x.falta === 0) : [];
  c.innerHTML = l.length ? `<button class="vai" ${ac('abrir', 'aniversarios')}><span class="vt">Aniversário hoje<span class="sub">${esc(l.map(x => anNome(x.nome)).join(', '))}</span></span>${IC.seta}</button>` : '';
  if (!K || anPedi === hojeISO()) return; anPedi = hojeISO(); const v = vida;
  api('celAniversarios', []).then(d => { if (v === vida && d) { d.de = hojeISO(); anivs = d; anHoje(); } }).catch(() => { if (v === vida) anPedi = false; });
}
DES.aniversarios = d => {
  d.de = d.de || hojeISO(); anivs = d; anPedi = d.de; anHoje();
  const g = (t, l) => l.length ? `<h2 class="tg">${t}</h2>${l.map(anCartao).join('')}` : '', i = d.itens;
  $('aniversarios').innerHTML = (g('Hoje', i.filter(x => !x.falta)) || '<div class="cartao">Ninguém faz aniversário hoje.</div>') + g('Próximos 7 dias', i.filter(x => x.falta > 0 && x.falta < 8)) + g('Últimos 7 dias', i.filter(x => x.falta < 0).reverse()) + g('Mais adiante', i.filter(x => x.falta > 7)) +
    (d.dif.length ? `<details class="cartao"><summary>Datas que não batem (${d.dif.length})</summary>${d.dif.map(x => `<button class="linha" ${ac('abrirFicha', x.cod)}>${esc(x.nome)}<small>Aniversário ${esc(x.a)}, nascimento ${esc(x.b)}</small></button>`).join('')}</details>` : '') +
    (d.sem.length ? `<details class="cartao"><summary>Sem data na planilha (${d.sem.length})</summary>${d.sem.map(x => `<button class="linha" ${ac('abrirFicha', x.cod)}>${esc(x.nome)}</button>`).join('')}</details>` : '');
};

// ---------- Quem quer servir ----------
let servem = null, seArea = '';
const SE = [['Música', /music|louvor|\bsom\b/], ['Crianças e ensino', /crian|infan|kids|bercar|ensin|e\.?b\.?d|adolesc/], ['Jovens', /juven|jove/], ['Recepção', /recep/], ['Cozinha', /cozinh|cantina|aliment/], ['Mídia e informática', /midia|tecnolog|informat/], ['Aconselhamento', /aconselh|discipul/], ['Apoio', /transito|limpeza|decora|event|obras|onde|no que|qualquer|apoio/]];
function seTroca(a) { seArea = seArea === a ? '' : a; mostrar('servir', servem, false, true); }
const seCartao = x => `<div class="cartao"><div class="nome">${esc(x.nome)}</div><div class="sub">${esc(x.tipo)}</div><div class="ende">${esc(x.area)}</div><div class="botoes">${telBotoes(x.tels)}<button ${ac('abrirFicha', x.cod)}>Abrir ficha</button></div></div>`;
DES.servir = d => {
  servem = d; const tem = (x, r) => r.test(norm(x.area)), r = (SE.find(s => s[0] === seArea) || [])[1];
  const ch = SE.map(([n, e]) => [n, d.itens.filter(x => tem(x, e)).length]).filter(c => c[1]);
  const l = r ? d.itens.filter(x => tem(x, r)) : d.itens;
  $('servir').innerHTML = `<div class="sub" style="margin:0 2px 10px">O que cada um respondeu no cadastro. Confirme antes de escalar: a resposta pode ser antiga.</div><div class="chips" role="group" aria-label="Área">${ch.map(([n, q]) => `<button class="${n === seArea ? 'ativo' : ''}" aria-pressed="${n === seArea}" ${ac('seTroca', n)}>${n} (${q})</button>`).join('')}</div>` +
    l.map(seCartao).join('') + (!r && d.indecisos.length ? `<h2 class="tg">Ainda não decidiram</h2>${d.indecisos.map(seCartao).join('')}` : '') + `<div class="sub" style="margin:0 2px 8px">${plural(d.semResposta, 'pessoa está', 'pessoas estão')} sem essa resposta na planilha.</div>`;
};

// ---------- O que ficou em aberto ----------
let abertos = null, abAba = '', abN = 8, abVer = '';
DES.abertos = d => {
  abertos = d; const m = abAba || (d.fichas.length || !d.reunioes.length ? 'f' : 'r');
  let h = abas('abModo', [['f', `Aconselhamentos (${d.fichas.length})`], ['r', `Reuniões (${d.reunioes.length})`]], m);
  if (m === 'f') {
    h += d.fichas.slice(0, abN).map((x, i) => `<div class="cartao"><div class="nome">${esc(x.nome)}</div><div class="sub">${esc([diaBr(x.dia), x.tipo].filter(Boolean).join(' · '))}</div><div class="reg corta" id="abx_${i}" style="border:0">${esc(x.txt)}</div>${x.txt.length > 220 ? `<button class="link" ${ac('extra', 'abx_' + i)}>Ver tudo ou menos</button>` : ''}
      <div class="botoes"><button class="cheio" ${ac('abFicha', i, 'feito')}>Resolvido</button><button ${ac('abFicha', i, 'tarefa')}>Virar tarefa</button><button ${ac('abNada', i)}>Não precisa</button><button ${ac('abrirFicha', x.cod)}>Abrir ficha</button></div></div>`).join('') || '<div class="cartao">Nada em aberto nas fichas dos últimos 6 meses.</div>';
    if (d.fichas.length > abN) h += `<button class="botao leve" ${ac('abMais')}>Ver mais (${d.fichas.length - abN})</button>`;
    h += '<div class="sub" style="margin:0 2px 8px">Vem da coluna Orientação das fichas. No app, use "Ficou combinado" ao lançar um registro.</div>';
  } else {
    h += d.reunioes.map((x, i) => { const k = x.min + '|' + x.dia, v = abVer === k; return `<div class="cartao ct"><div class="cab" ${ac('abAbrir', k)}><div><div class="nome">${esc(x.min)}</div><div class="sub">${esc(diaBr(x.dia))}</div></div><span class="chip">${plural(x.linhas.length, 'linha', 'linhas')}</span></div>${!v ? '' : `<div class="corpo"><div class="sub">Toque só no que precisa de ação. Depois, marque a reunião como conferida.</div>${x.linhas.map((l, j) => l.ok ? `<div class="linha ok">${esc(l.t)}<small>✓ ${esc(l.ok)}</small></div>` : `<button class="linha" ${ac('abLinha', i, j)}>${esc(l.t)}</button>`).join('')}<button class="botao" ${ac('abConferir', i)}>Reunião conferida</button></div>`}</div>`; }).join('') || '<div class="cartao">Nenhuma decisão para conferir nos últimos 90 dias.</div>';
    h += '<div class="sub" style="margin:0 2px 8px">Vem da coluna Decisões das abas dos ministérios.</div>';
  }
  $('abertos').innerHTML = h;
};
const abRedes = () => mostrar('abertos', abertos, false, true);
function abModo(m) { abAba = m; abRedes(); }
function abMais() { abN += 8; abRedes(); }
function abAbrir(k) { abVer = abVer === k ? '' : k; abRedes(); }
const abFim = pre => d => { if (pre) largarTudo(pre); fecharFolha(); tHoje = 0; mostrar('abertos', d); };
const abIdF = x => ({ cod: x.cod, num: x.num, dia: x.dia }), abTar = (v, k) => `<label for="abT">Tarefa</label><input id="abT" data-k="${k}t" value="${esc(v)}"><label for="abD">Dia</label><input type="date" id="abD" min="${hojeISO()}" value="${diaISO(1)}">`;
function abFicha(i, como) {
  const x = abertos.fichas[i], k = 'ab|' + esc(x.cod + '|' + x.num) + '|';
  folha(como === 'tarefa' ? `<h2>Virar tarefa</h2>${abTar('Acompanhar ' + primeiros(x.nome), k)}<div class="sub" style="margin-top:8px">A tarefa vai para o Google Tarefas. O texto da ficha não vai junto.</div><button class="botao" ${ac('abFichaOk', i, 'tarefa')}>Criar tarefa</button>`
    : `<h2>Resolvido</h2><div class="nome">${esc(x.nome)}</div><label for="abR">Como ficou (opcional)</label><textarea id="abR" data-k="${k}r"></textarea><div class="sub" style="margin-top:8px">Vai para o Desdobramento, na ficha.</div><button class="botao" ${ac('abFichaOk', i, 'feito')}>Marcar como resolvido</button>`);
}
const primeiros = n => String(n).split('·').map(x => x.trim().split(/\s+/)[0]).filter(Boolean).slice(0, 2).join(' e ');
function abTarefa(como) { if (como !== 'tarefa') return {}; const t = $('abT').value.trim(), p = $('abD').value; if (!t) { aviso('Escreva a tarefa.', true); return null; } if (!p) { aviso('Escolha o dia.', true); return null; } return { tarefa: t, prazo: p }; }
function abFichaOk(i, como, b) { const x = abertos.fichas[i], t = abTarefa(como); if (t) chamar('celAbertoFicha', [{ ...abIdF(x), como, texto: como === 'feito' ? $('abR').value : '', ...t }], abFim('ab|' + x.cod + '|' + x.num + '|'), b); }
function abNada(i, b) { if (confirma(b, 'Confirmar: tirar da lista')) chamar('celAbertoFicha', [{ ...abIdF(abertos.fichas[i]), como: 'nada' }], abFim(), b); }
function abLinha(i, j) {
  const x = abertos.reunioes[i], l = x.linhas[j];
  folha(`<h2>${esc(x.min)}</h2><div class="reg" style="border:0">${esc(l.t)}</div><button class="botao leve" ${ac('abLinhaOk', i, j, 'feito')}>Já está resolvido</button>${abTar((x.min + ': ' + l.t.replace(/^[-•*]\s*/, '')).slice(0, 120), 'ab|' + esc(x.min + '|' + x.dia + '|' + j) + '|')}<button class="botao" ${ac('abLinhaOk', i, j, 'tarefa')}>Criar tarefa</button><div class="sub" style="margin-top:8px">A tarefa vai para o Google Tarefas. Confira o texto antes.</div>`);
}
function abLinhaOk(i, j, como, b) { const x = abertos.reunioes[i], t = abTarefa(como); if (t) chamar('celAbertoReuniao', [{ min: x.min, dia: x.dia, linha: x.linhas[j].t, como, ...t }], abFim('ab|' + x.min + '|' + x.dia + '|' + j + '|'), b); }
function abConferir(i, b) { const x = abertos.reunioes[i]; if (confirma(b, 'Confirmar: sai da lista', true)) chamar('celAbertoReuniao', [{ min: x.min, dia: x.dia }], abFim(), b); }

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
function chSalvar(b) { const c = aberta; if (c.feita && !confirma(b, 'Confirmar: substituir a chamada de ' + c.cab)) return; chamar('celChamadaSalvar', [c.titulo, c.col, c.cab, c.alunos.filter((a, j) => c.marc[j]).map(a => a.nome)], d => { suVelho(); mostrar('chamadas', d); }, b); }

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
    if (!x) return; const d = $('fEnd'); if (!d) return;
    d.innerHTML = `<section><h2>Endereço</h2><div class="ende">${esc(x.end)}</div>${x.de ? `<div class="sub">da família de ${esc(x.de)}</div>` : ''}<div class="botoes">${endLinks(x)}</div></section>`;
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
// ---------- avisos: o celular recebe só um toque; o texto genérico está no sw.js ----------
const temAvisos = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const avLigado = () => LS.getItem('gp_avisos') === '1' && temAvisos() && Notification.permission === 'granted';
function avTela() {
  const lig = avLigado(), neg = temAvisos() && Notification.permission === 'denied';
  $('avisosCel').innerHTML = `<h2>Avisos</h2><div class="sub">Manhã, noite e a revisão de sexta. Segunda não tem aviso, e nenhum nome aparece na tela.</div>` +
    (!temAvisos() ? '<div class="aviso">Este navegador não aceita avisos. Use o app instalado no celular.</div>'
      : neg ? '<div class="aviso">As notificações estão bloqueadas. Libere em Configurações do Android &gt; Apps &gt; Gabinete &gt; Notificações.</div>'
      : lig ? `<div class="botoes"><button ${ac('avTeste')}>Enviar um teste</button><button class="perigo" ${ac('avDesligar')}>Desligar</button></div>`
      : `<div class="botoes"><button class="cheio" ${ac('avLigar')}>Ligar os avisos</button></div>`);
}
async function avInscrever() {
  const v = vida, reg = await navigator.serviceWorker.ready, pub = await api('avisoChave', []), chave = un64(pub.replace(/-/g, '+').replace(/_/g, '/'));
  let s = await reg.pushManager.getSubscription();
  if (s && b64u(s.options.applicationServerKey || []) !== pub) { await s.unsubscribe(); s = null; }
  s = s || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  await api('avisoLigar', [s.endpoint]); if (v !== vida) return;
  con.av = s.endpoint; await guardar('gp_con', con); LS.setItem('gp_avisos', '1');
}
async function avLigar(b) {
  b.disabled = true;
  try {
    if (await Notification.requestPermission() !== 'granted') return avTela();
    await avInscrever(); aviso('Avisos ligados neste celular.');
  } catch (e) { if (!e.velho) aviso('Não liguei os avisos: ' + e.message, true); }
  if (K) avTela();
}
async function avDesligar(b) {
  if (!confirma(b, 'Confirmar')) return; b.disabled = true;
  try { await api('avisoDesligar', []); LS.removeItem('gp_avisos'); delete con.av; await guardar('gp_con', con); avSoltar(); aviso('Avisos desligados.'); }
  catch (e) { if (!e.velho) aviso('Não desliguei: ' + e.message, true); }
  if (K) avTela();
}
async function avTeste(b) {
  b.disabled = true;
  try { await (await caches.open('aviso-teste')).put('teste', new Response(String(Date.now()))); await api('avisoTeste', []); aviso('Teste enviado. Deve aparecer em alguns segundos.'); }
  catch (e) { if (!e.velho) aviso(e.message, true); }
  b.disabled = false;
}
function avSoltar() { if (temAvisos()) navigator.serviceWorker.getRegistration().then(r => r && r.pushManager.getSubscription()).then(s => s && s.unsubscribe()).catch(() => { }); }
// Depois de entrar de novo com o Google, ou se o celular trocar o endereço dos avisos, religa sozinho.
async function avConferir() {
  if (!avLigado()) return;
  try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (K && (!s || s.endpoint !== con.av)) await avInscrever(); } catch { }
}
// Toque no aviso: a tela certa só aparece depois da digital.
let irPara = /^#(noite|semana|manha|teste)$/.test(location.hash) ? location.hash.slice(1) : '';
function avIr() {
  const p = irPara; irPara = ''; if (!p) return;
  if (p === 'noite') { visAba = reAba = 'ag'; folha('<h2>Há algo para registrar</h2>' + op('Visitas', 'Agendadas e sem registro', 'raiz2', 'visitas') + op('Reuniões', 'Agendadas e sem registro', 'raiz2', 'reunioes')); }
  else if (atual !== 'hoje') { pilha = []; abrir('hoje', true); }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (!e.data || !e.data.ir) return; irPara = e.data.ir; if (K && !$('tranca').classList.contains('on')) avIr(); });

// ---------- sexta-feira: revisão da semana, no alto da lista do Hoje ----------
const semanaCartao = () => new Date().getDay() !== 5 ? '' : `<section><h2>Revisão da semana</h2>${op('Agendar conversas', 'Para a semana que vem', 'semConversa')}${op('Quem está sumindo', '', 'abrir', 'sumidos')}${op('O que ficou em aberto', '', 'abrir', 'abertos')}</section>`;
// Abre o novo evento já na terça da semana que vem.
function semConversa() { novo('evento'); if (!rascunho['e|2']) $('evn2').value = diaISO((9 - new Date().getDay()) % 7 || 7); }

const extra = id => $(id).classList.toggle('aberto');
const AC = { evFicha, evFiDeQuem, evFiBuscar, evFiOutro, evExt, evExtDeQuem, evExtSalvar, avLigar, avDesligar, avTeste, semConversa, raiz2: p => { fecharFolha(); pilha = []; abrir(p); }, abrir: p => abrir(p), recarregar, menuNovo, novo, fecharFolha, extra, hjMais, hjLocal, tfMenu, tfMarcar, tfMarcarDe, tfMarcarOk, agIr, agAbrir, agPassados, agLimpar, hjAbrir, evSalvar, evExcluir, ceAbrir, ceEvento, ceTroca, ceSalvar, tfNova, evNovo, filaTira, filaVolta, oraNovo, vnSalvar, vnFicha, vnFim, tfFeita, tfAdiar, ctAbrir, ctFicha, frTp, oraAbrir, oraVai, ctTodos, ctAcao, ctExcluir, ctTarefa, abrirFicha, fichaRegistrar, oraModo, oraFiltro, oraPG, oraAcao, gratMencionar, pgOrado, chCriar, chAbrir, chTroca, chTodos, chSalvar, psEnviar, idNova, idTarefa, copiar, visModo, visMais, visOutra, visEscolher, visAgendar, visSalvarAg, visRegistrar, visSalvarReg, visPular, visCancelar, reModo, reAbrir, reMenu, reAgendar, reSalvarAg, reRegistrar, reSalvarReg, reCancelar, reAssunto, reTirar, reTarefa, reResumo, suLigar, suBuscar, suFalei, suSalvar, abModo, abMais, abAbrir, abFicha, abFichaOk, abNada, abLinha, abLinhaOk, abConferir, seTroca, sair, voltar, raiz: p => { pilha = []; if (p === 'ficha' && atual === 'ficha') fLimpa(); if (p === 'oracao' && atual === 'oracao' && dentro()) { abrir(p, true); return oraModo('lista'); } abrir(p, true); }, digital, pin: () => telaCriarPin(con, true) };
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
