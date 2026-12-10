// src/server/node-server.ts
import { readFile, stat } from "node:fs/promises";
import {
  createServer
} from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

// src/domain/erro-dominio.ts
var ErroDominio = class extends Error {
  constructor(codigo, mensagem) {
    super(mensagem);
    this.codigo = codigo;
    this.name = "ErroDominio";
  }
  codigo;
};

// src/server/middleware/erros.ts
var ErroAplicacao = class extends Error {
  constructor(status, codigo, mensagem, headers) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.headers = headers;
    this.name = "ErroAplicacao";
  }
  status;
  codigo;
  headers;
};
function comErroDeDominio(acao) {
  try {
    return acao();
  } catch (erro2) {
    if (erro2 instanceof ErroDominio) {
      const status = erro2.codigo === "BOLSA_JA_BAIXADA" ? 409 : erro2.codigo === "BOLSA_VENCIDA_CIRURGIA" ? 422 : 400;
      throw new ErroAplicacao(status, erro2.codigo, erro2.message);
    }
    throw erro2;
  }
}

// src/server/middleware/cors.ts
var METODOS_MUTACAO = /* @__PURE__ */ new Set(["POST", "PUT", "PATCH", "DELETE"]);
function obterOrigensPermitidas(urlRequisicao) {
  const permitidas = /* @__PURE__ */ new Set([urlRequisicao.origin]);
  const extra = process.env["ALLOWED_ORIGINS"] ?? "";
  for (const item of extra.split(",")) {
    const limpa = item.trim();
    if (limpa.length > 0) permitidas.add(limpa);
  }
  return permitidas;
}
function validarOrigemRequisicao(req, url) {
  const origin = req.headers.get("origin");
  if (!origin) return null;
  const permitidas = obterOrigensPermitidas(url);
  if (!permitidas.has(origin)) {
    if (METODOS_MUTACAO.has(req.method) || req.method === "OPTIONS") {
      throw new ErroAplicacao(403, "ORIGEM_NAO_PERMITIDA", "Origem da requisi\xE7\xE3o n\xE3o autorizada.");
    }
    return null;
  }
  return origin;
}
function aplicarCabecalhosSeguranca(res, origemAutorizada) {
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Cache-Control", "no-store");
  headers.set("Pragma", "no-cache");
  if (origemAutorizada) {
    headers.set("Access-Control-Allow-Origin", origemAutorizada);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
}
function responderPreflight(req, url) {
  const origemAutorizada = validarOrigemRequisicao(req, url);
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600"
  });
  return aplicarCabecalhosSeguranca(new Response(null, { status: 204, headers }), origemAutorizada);
}

// src/server/respostas.ts
var CABECALHOS_JSON = { "Content-Type": "application/json; charset=utf-8" };
function json(dados, status = 200, extras) {
  const headers = new Headers(CABECALHOS_JSON);
  if (extras) {
    const origem = new Headers(extras);
    origem.forEach((valor, chave) => {
      if (chave.toLowerCase() !== "set-cookie") {
        headers.set(chave, valor);
      }
    });
    for (const cookie of origem.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
  }
  return new Response(JSON.stringify(dados), { status, headers });
}
function erro(status, codigo, mensagem, extras) {
  const corpo = { erro: { codigo, mensagem } };
  return json(corpo, status, extras);
}

// src/server/router.ts
function casar(padrao, caminho) {
  const partesPadrao = padrao.split("/").filter(Boolean);
  const partesCaminho = caminho.split("/").filter(Boolean);
  if (partesPadrao.length !== partesCaminho.length) return null;
  const params = {};
  for (const [i, parte] of partesPadrao.entries()) {
    const atual = partesCaminho[i];
    if (atual === void 0) return null;
    if (parte.startsWith(":")) {
      try {
        params[parte.slice(1)] = decodeURIComponent(atual);
      } catch {
        throw new ErroAplicacao(400, "URL_INVALIDA", "Par\xE2metro de rota malformado.");
      }
    } else if (parte !== atual) {
      return null;
    }
  }
  return params;
}
function criarRoteador(rotas2) {
  return async (req) => {
    const url = new URL(req.url);
    let origemAutorizada = null;
    try {
      if (req.method === "OPTIONS") {
        return responderPreflight(req, url);
      }
      origemAutorizada = validarOrigemRequisicao(req, url);
      let caminhoExiste = false;
      for (const rota of rotas2) {
        const params = casar(rota.caminho, url.pathname);
        if (params === null) continue;
        caminhoExiste = true;
        if (rota.metodo !== req.method) continue;
        const resposta = await rota.handler({ req, url, params });
        return aplicarCabecalhosSeguranca(resposta, origemAutorizada);
      }
      const respostaFallback = caminhoExiste ? erro(405, "metodo_nao_permitido", "M\xE9todo n\xE3o permitido.") : erro(404, "nao_encontrado", "Recurso n\xE3o encontrado.");
      return aplicarCabecalhosSeguranca(respostaFallback, origemAutorizada);
    } catch (e) {
      if (e instanceof ErroAplicacao) {
        return aplicarCabecalhosSeguranca(
          erro(e.status, e.codigo, e.message, e.headers),
          origemAutorizada
        );
      }
      console.error(
        "Erro n\xE3o tratado na rota",
        req.method,
        url.pathname,
        e instanceof Error ? e.name : "desconhecido"
      );
      return aplicarCabecalhosSeguranca(
        erro(500, "erro_interno", "N\xE3o foi poss\xEDvel concluir a opera\xE7\xE3o."),
        origemAutorizada
      );
    }
  };
}

// src/server/middleware/auth.ts
import { createHmac as createHmac2, randomBytes as randomBytes2, timingSafeEqual } from "node:crypto";

// src/shared/tipos.ts
var TIPOS_SANGUINEOS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
var PERFIS_FUNCIONARIO = ["admin", "coletor", "estoquista", "gestor"];
var STATUS_BOLSA = ["disponivel", "utilizada", "descartada"];
var MOTIVOS_BAIXA = ["cirurgia", "descarte_vencimento", "descarte_inaptidao"];
var VERSAO_TERMO_LGPD_ATUAL = "1.0.0";
var LIMITES_ESTOQUE_PADRAO = {
  volumeMinimoMl: 50,
  volumeMaximoMl: 600,
  prazoValidadeDias: 35,
  diasAlertaVencimento: 5,
  minimosPorTipo: {
    "A+": 2,
    "A-": 2,
    "B+": 2,
    "B-": 2,
    "AB+": 2,
    "AB-": 2,
    "O+": 2,
    "O-": 2
  },
  atualizadoEm: null,
  atualizadoPor: null
};

// src/domain/validadores.ts
function limparCpf(cpf) {
  return cpf.replace(/\D/g, "");
}
function validarCpf(cpfBruto) {
  const cpf = limparCpf(cpfBruto);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digitos = cpf.split("").map(Number);
  let soma1 = 0;
  for (let i = 0; i < 9; i += 1) soma1 += (digitos[i] ?? 0) * (10 - i);
  const resto1 = soma1 * 10 % 11;
  const dv1 = resto1 === 10 ? 0 : resto1;
  if (dv1 !== digitos[9]) return false;
  let soma2 = 0;
  for (let i = 0; i < 10; i += 1) soma2 += (digitos[i] ?? 0) * (11 - i);
  const resto2 = soma2 * 10 % 11;
  const dv2 = resto2 === 10 ? 0 : resto2;
  return dv2 === digitos[10];
}
function mascararCpf(cpfBruto) {
  const cpf = limparCpf(cpfBruto);
  if (cpf.length !== 11) return "***.***.***-**";
  return "***." + cpf.slice(3, 6) + "." + cpf.slice(6, 9) + "-**";
}
function ehTipoSanguineoValido(valor) {
  return typeof valor === "string" && TIPOS_SANGUINEOS.includes(valor);
}
function ehMotivoBaixaValido(valor) {
  return typeof valor === "string" && MOTIVOS_BAIXA.includes(valor);
}
function ehPerfilValido(valor) {
  return typeof valor === "string" && PERFIS_FUNCIONARIO.includes(valor);
}
function ehStatusBolsaValido(valor) {
  return typeof valor === "string" && STATUS_BOLSA.includes(valor);
}
function validarDataIso(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = /* @__PURE__ */ new Date(valor + "T00:00:00Z");
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(valor);
}
function formatarDataIso(data) {
  if (Number.isNaN(data.getTime()))
    throw new RangeError("N\xE3o \xE9 poss\xEDvel formatar uma data inv\xE1lida.");
  return data.toISOString().slice(0, 10);
}
function adicionarDiasIso(dataIso, dias) {
  if (!validarDataIso(dataIso) || !Number.isInteger(dias)) {
    throw new RangeError("Data ou quantidade de dias inv\xE1lida.");
  }
  const data = /* @__PURE__ */ new Date(dataIso + "T00:00:00Z");
  data.setUTCDate(data.getUTCDate() + dias);
  return formatarDataIso(data);
}

// src/domain/pessoa.ts
var Pessoa = class {
  _id;
  _nome;
  _cpf;
  _contato;
  _cpfAnonimizado;
  constructor(props) {
    if (!Number.isInteger(props.id) || props.id < 0) {
      throw new ErroDominio("ID_INVALIDO", "Identificador de pessoa inv\xE1lido.");
    }
    const nomeLimpo = props.nome.trim();
    if (nomeLimpo.length < 3 || nomeLimpo.length > 120) {
      throw new ErroDominio("NOME_INVALIDO", "O nome completo deve ter entre 3 e 120 caracteres.");
    }
    const cpfLimpo = limparCpf(props.cpf);
    if (!props.cpfAnonimizado && !props.ignorarValidacaoCpfLegado && !validarCpf(cpfLimpo)) {
      throw new ErroDominio("CPF_INVALIDO", "CPF inv\xE1lido.");
    }
    const contatoLimpo = props.contato.trim();
    if (contatoLimpo.length < 5 || contatoLimpo.length > 120) {
      throw new ErroDominio("CONTATO_INVALIDO", "O contato deve ter entre 5 e 120 caracteres.");
    }
    this._id = props.id;
    this._nome = nomeLimpo;
    this._cpf = cpfLimpo;
    this._contato = contatoLimpo;
    this._cpfAnonimizado = Boolean(props.cpfAnonimizado);
  }
  get id() {
    return this._id;
  }
  get nome() {
    return this._nome;
  }
  get cpf() {
    return this._cpf;
  }
  get contato() {
    return this._contato;
  }
  cpfMascarado() {
    if (this._cpfAnonimizado) return "***.***.***-**";
    return mascararCpf(this._cpf);
  }
};

// src/domain/funcionario.ts
var MATRIZ_PERMISSOES = {
  admin: [
    "doadores:listar",
    "doadores:cadastrar",
    "doadores:editar",
    "doadores:lgpd",
    "doadores:exportar_completo",
    "bolsas:listar",
    "bolsas:registrar",
    "bolsas:baixar",
    "estoque:visualizar",
    "auditoria:listar",
    "funcionarios:gerenciar",
    "configuracoes:gerenciar"
  ],
  coletor: [
    "doadores:listar",
    "doadores:cadastrar",
    "bolsas:listar",
    "bolsas:registrar",
    "estoque:visualizar"
  ],
  estoquista: ["bolsas:listar", "bolsas:baixar", "estoque:visualizar"],
  gestor: [
    "doadores:listar",
    "doadores:cadastrar",
    "doadores:editar",
    "doadores:lgpd",
    "bolsas:listar",
    "bolsas:registrar",
    "bolsas:baixar",
    "estoque:visualizar",
    "auditoria:listar"
  ]
};
var Funcionario = class extends Pessoa {
  _perfil;
  _ativo;
  _authUserId;
  constructor(props) {
    super(props);
    if (!ehPerfilValido(props.perfil)) {
      throw new ErroDominio("PERFIL_INVALIDO", "Perfil de funcion\xE1rio inv\xE1lido.");
    }
    if (typeof props.ativo !== "boolean") {
      throw new ErroDominio("STATUS_FUNCIONARIO_INVALIDO", "Estado do funcion\xE1rio inv\xE1lido.");
    }
    const authUserId = props.authUserId.trim();
    if (authUserId.length === 0) {
      throw new ErroDominio("AUTH_USER_OBRIGATORIO", "V\xEDnculo de autentica\xE7\xE3o ausente.");
    }
    this._perfil = props.perfil;
    this._ativo = props.ativo;
    this._authUserId = authUserId;
  }
  get perfil() {
    return this._perfil;
  }
  get ativo() {
    return this._ativo;
  }
  get authUserId() {
    return this._authUserId;
  }
  podeExecutar(acao) {
    if (!this._ativo) return false;
    return MATRIZ_PERMISSOES[this._perfil].includes(acao);
  }
};

// src/shared/sessao.ts
var IDLE_TIMEOUT_MS = 5 * 60 * 1e3;
var WARNING_COUNTDOWN_MS = 60 * 1e3;
var INTERVALO_PING_ATIVIDADE_MS = 60 * 1e3;
var FOLGA_SESSAO_MS = 30 * 1e3;
var JANELA_SESSAO_SERVIDOR_MS = IDLE_TIMEOUT_MS + WARNING_COUNTDOWN_MS + INTERVALO_PING_ATIVIDADE_MS + FOLGA_SESSAO_MS;

// src/server/lib/supabase.ts
import { createClient } from "@supabase/supabase-js";
var clienteAdminCache = null;
function exigirEnv(nome) {
  const valor = process.env[nome];
  if (!valor) {
    throw new ErroAplicacao(500, "CONFIG_AUSENTE", "Configura\xE7\xE3o do servidor incompleta.");
  }
  return valor;
}
function obterSupabaseAdmin() {
  if (!clienteAdminCache) {
    clienteAdminCache = createClient(
      exigirEnv("SUPABASE_URL"),
      exigirEnv("SUPABASE_SERVICE_ROLE_KEY"),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );
  }
  return clienteAdminCache;
}
function criarClienteSupabaseAuth() {
  return createClient(exigirEnv("SUPABASE_URL"), exigirEnv("SUPABASE_ANON_KEY"), {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
}

// src/server/lib/criptografia-cpf.ts
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
var PREFIXO_CIFRADO = "v1:";
var PREFIXO_ANONIMIZADO = "ANONIMIZADO#";
var TAMANHO_IV_BYTES = 12;
var TAMANHO_TAG_BYTES = 16;
var CHAVE_DEV_EFEMERA = "hemovida-chave-desenvolvimento-nao-usar-em-producao-32b";
function ehAmbienteProducao() {
  return process.env["CONTEXT"] === "production" || process.env["NODE_ENV"] === "production";
}
function derivarChave256(segredo, contexto) {
  return createHmac("sha256", segredo).update(contexto).digest();
}
function obterSegredoBase(envPrincipal) {
  const explicito = process.env[envPrincipal];
  if (explicito && explicito.trim().length >= 32) {
    return explicito.trim();
  }
  const fallbackSessao = process.env["SESSAO_SEGREDO"];
  if (fallbackSessao && fallbackSessao.trim().length >= 32) {
    return fallbackSessao.trim();
  }
  const serviceRole = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (serviceRole && serviceRole.trim().length > 0) {
    return serviceRole.trim();
  }
  if (ehAmbienteProducao()) {
    throw new ErroAplicacao(
      500,
      "CONFIG_AUSENTE",
      "Chave criptogr\xE1fica de CPF n\xE3o configurada no servidor."
    );
  }
  return CHAVE_DEV_EFEMERA;
}
function obterChaveCifra() {
  return derivarChave256(obterSegredoBase("CPF_CRIPTO_CHAVE"), "hemovida:cpf-aes-gcm:v1");
}
function obterChaveHash() {
  return derivarChave256(obterSegredoBase("CPF_HASH_SEGREDO"), "hemovida:cpf-hmac:v1");
}
function ehValorCpfAnonimizado(valor) {
  return valor.startsWith(PREFIXO_ANONIMIZADO) || /^00000\d{6}$/.test(valor);
}
function cifrarCpf(cpfBruto) {
  const cpfLimpo = limparCpf(cpfBruto);
  if (cpfLimpo.length !== 11) {
    throw new ErroAplicacao(400, "CPF_INVALIDO", "CPF deve conter 11 d\xEDgitos.");
  }
  const iv = randomBytes(TAMANHO_IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", obterChaveCifra(), iv);
  const cifrado = Buffer.concat([cipher.update(cpfLimpo, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIXO_CIFRADO}${iv.toString("base64url")}:${tag.toString("base64url")}:${cifrado.toString("base64url")}`;
}
function decifrarCpf(valorArmazenado) {
  if (ehValorCpfAnonimizado(valorArmazenado)) {
    return "00000000000";
  }
  if (!valorArmazenado.startsWith(PREFIXO_CIFRADO)) {
    return limparCpf(valorArmazenado);
  }
  const partes = valorArmazenado.slice(PREFIXO_CIFRADO.length).split(":");
  if (partes.length !== 3) {
    throw new ErroAplicacao(500, "ERRO_CRIPTOGRAFIA", "Formato de CPF cifrado inv\xE1lido.");
  }
  const [ivStr = "", tagStr = "", dadoStr = ""] = partes;
  try {
    const iv = Buffer.from(ivStr, "base64url");
    const tag = Buffer.from(tagStr, "base64url");
    const dado = Buffer.from(dadoStr, "base64url");
    if (iv.length !== TAMANHO_IV_BYTES || tag.length !== TAMANHO_TAG_BYTES) {
      throw new Error("Tamanho inv\xE1lido");
    }
    const decipher = createDecipheriv("aes-256-gcm", obterChaveCifra(), iv);
    decipher.setAuthTag(tag);
    const claro = Buffer.concat([decipher.update(dado), decipher.final()]).toString("utf8");
    return limparCpf(claro);
  } catch {
    throw new ErroAplicacao(500, "ERRO_CRIPTOGRAFIA", "Falha ao decifrar campo protegido.");
  }
}
function gerarHashCpf(cpfBruto) {
  const cpfLimpo = limparCpf(cpfBruto);
  return createHmac("sha256", obterChaveHash()).update(cpfLimpo).digest("hex");
}
function marcadorCpfAnonimizado(id) {
  return `${PREFIXO_ANONIMIZADO}${String(id)}`;
}

// src/server/repositories/funcionario-repository.ts
function mapearFuncionario(row) {
  return { ...row, cpf: decifrarCpf(row.cpf) };
}
async function buscarFuncionarioPorAuthUserId(authUserId) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("funcionarios").select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em").eq("auth_user_id", authUserId).maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar dados do funcion\xE1rio.");
  }
  return data ? mapearFuncionario(data) : null;
}
async function buscarEmailAuthPorId(authUserId) {
  try {
    const supabase = obterSupabaseAdmin();
    const { data, error } = await supabase.auth.admin.getUserById(authUserId);
    if (error) return void 0;
    return data.user.email ?? void 0;
  } catch {
    return void 0;
  }
}
async function mapearEmailsAuth() {
  const mapa = /* @__PURE__ */ new Map();
  try {
    const supabase = obterSupabaseAdmin();
    const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1e3 });
    if (error) return mapa;
    for (const user of data.users) {
      if (user.email) {
        mapa.set(user.id, user.email);
      }
    }
  } catch {
  }
  return mapa;
}
async function listarFuncionariosDB() {
  const supabase = obterSupabaseAdmin();
  const [res, mapaEmails] = await Promise.all([
    supabase.from("funcionarios").select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em").order("id", { ascending: true }).overrideTypes(),
    mapearEmailsAuth()
  ]);
  if (res.error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar funcion\xE1rios.");
  }
  return Promise.all(
    res.data.map(async (f) => {
      const decifrado = mapearFuncionario(f);
      const email = mapaEmails.get(decifrado.auth_user_id) ?? await buscarEmailAuthPorId(decifrado.auth_user_id);
      return email ? { ...decifrado, email } : decifrado;
    })
  );
}
async function buscarFuncionarioPorIdDB(id) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("funcionarios").select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em").eq("id", id).maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar funcion\xE1rio.");
  }
  return data ? mapearFuncionario(data) : null;
}
async function inserirFuncionarioDB(novo) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("funcionarios").insert({
    auth_user_id: novo.auth_user_id,
    nome: novo.nome,
    cpf: cifrarCpf(novo.cpf),
    cpf_hash: novo.cpf_hash ?? gerarHashCpf(novo.cpf),
    contato: novo.contato,
    perfil: novo.perfil,
    ativo: novo.ativo
  }).select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em").single();
  if (error) {
    if (error.code === "23505") {
      throw new ErroAplicacao(
        409,
        "FUNCIONARIO_DUPLICADO",
        "J\xE1 existe um funcion\xE1rio cadastrado com este CPF ou v\xEDnculo."
      );
    }
    if (error.code === "22001" || error.code === "PGRST204" || error.code === "42703") {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v4.sql no Supabase para habilitar criptografia de CPF."
      );
    }
    if (error.code === "23514") {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v2.sql no Supabase para habilitar o perfil gestor."
      );
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao cadastrar funcion\xE1rio.");
  }
  return mapearFuncionario(data);
}
async function atualizarFuncionarioDB(id, dados) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("funcionarios").update({
    nome: dados.nome,
    contato: dados.contato,
    perfil: dados.perfil
  }).eq("id", id).select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em").maybeSingle();
  if (error) {
    if (error.code === "23514") {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v2.sql no Supabase para habilitar o perfil gestor."
      );
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar cadastro do funcion\xE1rio.");
  }
  if (!data) return null;
  const decifrado = mapearFuncionario(data);
  const email = await buscarEmailAuthPorId(decifrado.auth_user_id);
  return email ? { ...decifrado, email } : decifrado;
}
async function atualizarAtivoFuncionarioDB(id, ativo) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("funcionarios").update({ ativo }).eq("id", id).select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em").maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar status do funcion\xE1rio.");
  }
  if (!data) return null;
  const decifrado = mapearFuncionario(data);
  const email = await buscarEmailAuthPorId(decifrado.auth_user_id);
  return email ? { ...decifrado, email } : decifrado;
}
async function criarUsuarioAuthAdmin(email, senha) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true
  });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
      throw new ErroAplicacao(
        409,
        "EMAIL_DUPLICADO",
        "J\xE1 existe uma conta cadastrada com este e-mail."
      );
    }
    throw new ErroAplicacao(500, "ERRO_AUTH", "N\xE3o foi poss\xEDvel criar a conta de autentica\xE7\xE3o.");
  }
  return data.user.id;
}
async function removerUsuarioAuthAdmin(authUserId) {
  const supabase = obterSupabaseAdmin();
  await supabase.auth.admin.deleteUser(authUserId);
}

// src/server/middleware/auth.ts
var NOME_COOKIE_SESSAO = "hemovida_session";
var DURACAO_SESSAO_SEGUNDOS = 3600;
var VERSAO_ENVELOPE = "v1";
var TAMANHO_MINIMO_SEGREDO = 32;
var validadorPadrao = {
  async validarToken(token) {
    const supabaseAuth = criarClienteSupabaseAuth();
    const { data, error } = await supabaseAuth.auth.getUser(token);
    if (error) return null;
    return data.user.id;
  },
  async carregarFuncionario(authUserId) {
    const registro = await buscarFuncionarioPorAuthUserId(authUserId);
    if (!registro) return null;
    return comErroDeDominio(
      () => new Funcionario({
        id: registro.id,
        nome: registro.nome,
        cpf: registro.cpf,
        contato: registro.contato,
        perfil: registro.perfil,
        ativo: registro.ativo,
        authUserId: registro.auth_user_id
      })
    );
  }
};
function extrairCookie(req, nome) {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const parte of header.split(";")) {
    const indice = parte.indexOf("=");
    if (indice <= 0) continue;
    const chave = parte.slice(0, indice).trim();
    if (chave === nome) {
      const valor = parte.slice(indice + 1).trim();
      try {
        return decodeURIComponent(valor);
      } catch {
        return valor;
      }
    }
  }
  return null;
}
function deveUsarCookieSecure(req) {
  if (req.url.startsWith("https://")) return true;
  if (req.headers.get("x-forwarded-proto") === "https") return true;
  if (process.env["CONTEXT"] === "production" || process.env["CONTEXT"] === "deploy-preview") {
    return true;
  }
  return false;
}
var segredoEfemero = null;
function ehAmbienteProducao2() {
  return process.env["CONTEXT"] === "production" || process.env["NODE_ENV"] === "production";
}
function obterSegredoSessao() {
  const explicito = process.env["SESSAO_SEGREDO"];
  if (explicito) {
    if (explicito.length < TAMANHO_MINIMO_SEGREDO) {
      throw new ErroAplicacao(500, "CONFIG_INVALIDA", "Configura\xE7\xE3o do servidor incompleta.");
    }
    return Buffer.from(explicito, "utf8");
  }
  const serviceRole = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (serviceRole) {
    return createHmac2("sha256", serviceRole).update("hemovida:sessao-inatividade:v1").digest();
  }
  if (ehAmbienteProducao2()) {
    throw new ErroAplicacao(500, "CONFIG_AUSENTE", "Configura\xE7\xE3o do servidor incompleta.");
  }
  segredoEfemero ??= randomBytes2(32);
  return segredoEfemero;
}
function assinar(expiraEmMs, token) {
  return createHmac2("sha256", obterSegredoSessao()).update(`${VERSAO_ENVELOPE}.${String(expiraEmMs)}.${token}`).digest("base64url");
}
function assinaturasIguais(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}
function montarValorCookieSessao(token, expiraEmMs) {
  const expira = Math.floor(expiraEmMs);
  return `${VERSAO_ENVELOPE}.${String(expira)}.${assinar(expira, token)}.${token}`;
}
function abrirEnvelopeSessao(valor) {
  const partes = valor.split(".");
  if (partes.length < 4 || partes[0] !== VERSAO_ENVELOPE) return null;
  const [, expiraTexto = "", assinatura = ""] = partes;
  const token = partes.slice(3).join(".");
  if (!/^\d{1,15}$/.test(expiraTexto) || token.length < 10) return null;
  const expiraEmMs = Number(expiraTexto);
  if (!assinaturasIguais(assinatura, assinar(expiraEmMs, token))) return null;
  return { token, expiraEmMs };
}
function sessaoExpirada(envelope, agoraMs = Date.now()) {
  return agoraMs >= envelope.expiraEmMs;
}
function lerExpiracaoJwtMs(token) {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const dados = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (dados && typeof dados === "object" && "exp" in dados && typeof dados.exp === "number") {
      return dados.exp * 1e3;
    }
  } catch {
  }
  return null;
}
function emitirSessao(token, req, maxAgeSegundos = DURACAO_SESSAO_SEGUNDOS, agoraMs = Date.now()) {
  const tetoSolicitado = Math.min(Math.floor(maxAgeSegundos), DURACAO_SESSAO_SEGUNDOS) * 1e3;
  const expJwt = lerExpiracaoJwtMs(token);
  let expiraEmMs = Math.min(agoraMs + JANELA_SESSAO_SERVIDOR_MS, agoraMs + tetoSolicitado);
  if (expJwt !== null) expiraEmMs = Math.min(expiraEmMs, expJwt);
  const maxAge = Math.max(1, Math.ceil((expiraEmMs - agoraMs) / 1e3));
  const partes = [
    `${NOME_COOKIE_SESSAO}=${encodeURIComponent(montarValorCookieSessao(token, expiraEmMs))}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${String(maxAge)}`,
    `Expires=${new Date(agoraMs + maxAge * 1e3).toUTCString()}`
  ];
  if (deveUsarCookieSecure(req)) {
    partes.push("Secure");
  }
  return { cookie: partes.join("; "), expiraEm: new Date(expiraEmMs) };
}
function criarCookieLogout(req) {
  const partes = [
    `${NOME_COOKIE_SESSAO}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT"
  ];
  if (deveUsarCookieSecure(req)) {
    partes.push("Secure");
  }
  return partes.join("; ");
}
function lerTokenSessao(req, ignorarExpiracao = false) {
  const valor = extrairCookie(req, NOME_COOKIE_SESSAO);
  if (!valor) return null;
  const envelope = abrirEnvelopeSessao(valor);
  if (!envelope) return null;
  if (!ignorarExpiracao && sessaoExpirada(envelope)) return null;
  return envelope.token;
}
async function autenticarSessao(req, validador = validadorPadrao) {
  const valorCookie = extrairCookie(req, NOME_COOKIE_SESSAO);
  if (!valorCookie || valorCookie.length < 10) {
    throw new ErroAplicacao(
      401,
      "NAO_AUTENTICADO",
      "Autentica\xE7\xE3o necess\xE1ria para acessar este recurso."
    );
  }
  const envelope = abrirEnvelopeSessao(valorCookie);
  if (!envelope) {
    throw new ErroAplicacao(
      401,
      "SESSAO_INVALIDA",
      "Sess\xE3o expirada ou inv\xE1lida. Fa\xE7a login novamente."
    );
  }
  if (sessaoExpirada(envelope)) {
    throw new ErroAplicacao(
      401,
      "SESSAO_EXPIRADA_INATIVIDADE",
      "Sess\xE3o expirada por inatividade. Fa\xE7a login novamente."
    );
  }
  const token = envelope.token;
  const authUserId = await validador.validarToken(token);
  if (!authUserId) {
    throw new ErroAplicacao(
      401,
      "SESSAO_INVALIDA",
      "Sess\xE3o expirada ou inv\xE1lida. Fa\xE7a login novamente."
    );
  }
  const funcionario = await validador.carregarFuncionario(authUserId);
  if (!funcionario) {
    throw new ErroAplicacao(
      403,
      "FUNCIONARIO_NAO_VINCULADO",
      "Usu\xE1rio sem v\xEDnculo ativo no hemocentro."
    );
  }
  if (!funcionario.ativo) {
    throw new ErroAplicacao(403, "FUNCIONARIO_INATIVO", "Conta de funcion\xE1rio inativa.");
  }
  return { funcionario, token };
}
async function autenticarRequisicao(req, validador = validadorPadrao) {
  return (await autenticarSessao(req, validador)).funcionario;
}
function exigirPerfis(funcionario, perfisPermitidos) {
  if (!funcionario.ativo || !perfisPermitidos.includes(funcionario.perfil)) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil n\xE3o tem permiss\xE3o para esta opera\xE7\xE3o."
    );
  }
}

// src/server/repositories/auditoria-repository.ts
function erroColunaResumoAusente(error) {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204" || (error.message ?? "").includes("resumo_mudancas");
}
async function registrarAuditoria(entrada) {
  const supabase = obterSupabaseAdmin();
  const payloadBase = {
    funcionario_id: entrada.funcionarioId,
    acao: entrada.acao,
    entidade: entrada.entidade,
    entidade_id: entrada.entidadeId
  };
  let { error } = await supabase.from("auditoria").insert({
    ...payloadBase,
    resumo_mudancas: entrada.resumoMudancas ?? null
  });
  if (erroColunaResumoAusente(error)) {
    ({ error } = await supabase.from("auditoria").insert(payloadBase));
  }
  if (error) {
    console.error("[AUDITORIA_ERRO]", error.code);
  }
}
async function listarAuditoriaDB(limite = 150) {
  const supabase = obterSupabaseAdmin();
  const teto = Math.max(1, Math.min(Math.floor(limite), 500));
  const consultarAuditoria = async () => {
    const comResumo = await supabase.from("auditoria").select("id, funcionario_id, acao, entidade, entidade_id, resumo_mudancas, criado_em").order("criado_em", { ascending: false }).limit(teto).overrideTypes();
    if (!erroColunaResumoAusente(comResumo.error)) {
      return comResumo;
    }
    return supabase.from("auditoria").select("id, funcionario_id, acao, entidade, entidade_id, criado_em").order("criado_em", { ascending: false }).limit(teto).overrideTypes();
  };
  const [auditoriaRes, funcsRes] = await Promise.all([
    consultarAuditoria(),
    supabase.from("funcionarios").select("id, nome, perfil").overrideTypes()
  ]);
  if (auditoriaRes.error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar trilha de auditoria.");
  }
  const mapaFunc = /* @__PURE__ */ new Map();
  if (!funcsRes.error) {
    for (const f of funcsRes.data) {
      mapaFunc.set(f.id, f);
    }
  }
  return auditoriaRes.data.map((r) => {
    const func = r.funcionario_id !== null ? mapaFunc.get(r.funcionario_id) : void 0;
    return {
      id: r.id,
      funcionarioId: r.funcionario_id,
      funcionarioNome: func ? func.nome : null,
      funcionarioPerfil: func ? func.perfil : null,
      acao: r.acao,
      entidade: r.entidade,
      entidadeId: r.entidade_id,
      resumoMudancas: r.resumo_mudancas ?? null,
      criadoEm: r.criado_em
    };
  });
}

// src/server/repositories/bolsa-repository.ts
async function listarBolsasDB() {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("bolsas_sangue").select(
    "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por"
  ).order("validade", { ascending: true }).overrideTypes();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar bolsas de sangue.");
  }
  return data;
}
async function buscarBolsaPorIdDB(id) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("bolsas_sangue").select(
    "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por"
  ).eq("id", id).maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao buscar bolsa de sangue.");
  }
  return data;
}
async function listarBolsasPorDoadorDB(doadorId) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("bolsas_sangue").select(
    "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por"
  ).eq("doador_id", doadorId).order("data_coleta", { ascending: false }).overrideTypes();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar bolsas do doador.");
  }
  return data;
}
async function inserirBolsaDB(nova) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("bolsas_sangue").insert(nova).select(
    "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por"
  ).single();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao registrar coleta/bolsa.");
  }
  return data;
}
async function atualizarBaixaBolsaSeDisponivelDB(id, dados) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("bolsas_sangue").update(dados).eq("id", id).eq("status", "disponivel").select(
    "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por"
  ).maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar baixa da bolsa.");
  }
  return data;
}

// src/server/repositories/configuracao-repository.ts
function normalizarMinimos(bruto) {
  const resultado = { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo };
  if (!bruto) return resultado;
  for (const tipo of TIPOS_SANGUINEOS) {
    const val = bruto[tipo];
    if (typeof val === "number" && Number.isInteger(val) && val >= 1 && val <= 500) {
      resultado[tipo] = val;
    }
  }
  return resultado;
}
function clonarPadrao() {
  return {
    ...LIMITES_ESTOQUE_PADRAO,
    minimosPorTipo: { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo }
  };
}
function mapearRow(row) {
  return {
    volumeMinimoMl: row.volume_minimo_ml,
    volumeMaximoMl: row.volume_maximo_ml,
    prazoValidadeDias: row.prazo_validade_dias,
    diasAlertaVencimento: row.dias_alerta_vencimento,
    minimosPorTipo: normalizarMinimos(row.minimos_por_tipo),
    atualizadoEm: row.atualizado_em,
    atualizadoPor: row.atualizado_por
  };
}
function ehTabelaAusente(codigo) {
  return codigo === "42P01" || codigo === "PGRST205";
}
async function obterLimitesEstoqueDB() {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("configuracoes_estoque").select(
    "id, volume_minimo_ml, volume_maximo_ml, prazo_validade_dias, dias_alerta_vencimento, minimos_por_tipo, atualizado_em, atualizado_por"
  ).eq("id", 1).maybeSingle();
  if (error) {
    if (ehTabelaAusente(error.code)) {
      return clonarPadrao();
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao carregar limites de estoque.");
  }
  return data ? mapearRow(data) : clonarPadrao();
}
async function salvarLimitesEstoqueDB(limites, funcionarioId) {
  const supabase = obterSupabaseAdmin();
  const agoraIso = (/* @__PURE__ */ new Date()).toISOString();
  const { data, error } = await supabase.from("configuracoes_estoque").upsert(
    {
      id: 1,
      volume_minimo_ml: limites.volumeMinimoMl,
      volume_maximo_ml: limites.volumeMaximoMl,
      prazo_validade_dias: limites.prazoValidadeDias,
      dias_alerta_vencimento: limites.diasAlertaVencimento,
      minimos_por_tipo: limites.minimosPorTipo,
      atualizado_em: agoraIso,
      atualizado_por: funcionarioId
    },
    { onConflict: "id" }
  ).select(
    "id, volume_minimo_ml, volume_maximo_ml, prazo_validade_dias, dias_alerta_vencimento, minimos_por_tipo, atualizado_em, atualizado_por"
  ).single();
  if (error) {
    if (ehTabelaAusente(error.code)) {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v2.sql no Supabase SQL Editor para persistir limites customizados."
      );
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao salvar limites de estoque.");
  }
  return mapearRow(data);
}

// src/server/repositories/doador-repository.ts
function mapearDoador(row) {
  const anonimizado = row.contato === "anonimizado" || row.nome.startsWith("Titular Anonimizado") || ehValorCpfAnonimizado(row.cpf);
  return {
    ...row,
    cpf: anonimizado ? "00000000000" : decifrarCpf(row.cpf),
    anonimizado
  };
}
async function listarDoadoresDB() {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("doadores").select(
    "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo"
  ).order("id", { ascending: false }).overrideTypes();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar doadores.");
  }
  return data.map(mapearDoador);
}
async function buscarDoadorPorIdDB(id) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("doadores").select(
    "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo"
  ).eq("id", id).maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar doador.");
  }
  return data ? mapearDoador(data) : null;
}
async function inserirDoadorDB(novo) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("doadores").insert({
    ...novo,
    cpf: cifrarCpf(novo.cpf),
    cpf_hash: novo.cpf_hash ?? gerarHashCpf(novo.cpf)
  }).select(
    "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo"
  ).single();
  if (error) {
    if (error.code === "23505") {
      throw new ErroAplicacao(409, "CPF_DUPLICADO", "J\xE1 existe um doador cadastrado com este CPF.");
    }
    if (error.code === "22001" || error.code === "PGRST204" || error.code === "42703") {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v4.sql no Supabase para habilitar criptografia de CPF."
      );
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao cadastrar doador.");
  }
  return mapearDoador(data);
}
async function atualizarDoadorDB(id, dados) {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.from("doadores").update({
    nome: dados.nome,
    contato: dados.contato,
    tipo_sanguineo: dados.tipo_sanguineo
  }).eq("id", id).select(
    "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo"
  ).maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar cadastro do doador.");
  }
  return data ? mapearDoador(data) : null;
}
async function anonimizarDoadorDB(id) {
  const supabase = obterSupabaseAdmin();
  const cpfAnonimo = marcadorCpfAnonimizado(id);
  const { data, error } = await supabase.from("doadores").update({
    nome: `Titular Anonimizado #${String(id)}`,
    cpf: cpfAnonimo,
    cpf_hash: null,
    contato: "anonimizado"
  }).eq("id", id).select("id").maybeSingle();
  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao anonimizar dados do titular.");
  }
  return Boolean(data);
}

// src/server/repositories/index.ts
var repositorioDoadoresSupabase = {
  listar: listarDoadoresDB,
  buscarPorId: buscarDoadorPorIdDB,
  inserir: inserirDoadorDB,
  atualizar: atualizarDoadorDB,
  anonimizar: anonimizarDoadorDB
};
var repositorioBolsasSupabase = {
  listar: listarBolsasDB,
  listarPorDoador: listarBolsasPorDoadorDB,
  buscarPorId: buscarBolsaPorIdDB,
  inserir: inserirBolsaDB,
  baixarSeDisponivel: atualizarBaixaBolsaSeDisponivelDB
};
var repositorioAuditoriaSupabase = {
  registrar: async (evento) => {
    await registrarAuditoria({
      funcionarioId: evento.funcionarioId,
      acao: evento.acao,
      entidade: evento.entidade,
      entidadeId: evento.entidadeId,
      resumoMudancas: evento.resumoMudancas ?? null
    });
  },
  listar: listarAuditoriaDB
};
var repositorioFuncionariosSupabase = {
  listar: listarFuncionariosDB,
  buscarPorId: buscarFuncionarioPorIdDB,
  inserir: inserirFuncionarioDB,
  atualizar: atualizarFuncionarioDB,
  atualizarAtivo: atualizarAtivoFuncionarioDB,
  criarUsuarioAuth: criarUsuarioAuthAdmin,
  removerUsuarioAuth: removerUsuarioAuthAdmin
};
var repositorioConfiguracoesSupabase = {
  obterLimites: obterLimitesEstoqueDB,
  salvarLimites: salvarLimitesEstoqueDB
};

// src/server/services/auditoria-service.ts
function criarAuditoriaService(deps) {
  return {
    async listarLogs(ator, filtros = {}) {
      if (!ator.podeExecutar("auditoria:listar")) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Seu perfil n\xE3o tem permiss\xE3o para consultar a auditoria."
        );
      }
      if (!deps.auditoria.listar) {
        return [];
      }
      const registros = await deps.auditoria.listar(filtros.limite ?? 200);
      const acaoFiltro = filtros.acao?.trim().toUpperCase() ?? "";
      const entidadeFiltro = filtros.entidade?.trim().toLowerCase() ?? "";
      const buscaFiltro = filtros.busca?.trim().toLowerCase() ?? "";
      return registros.filter((r) => {
        if (acaoFiltro && r.acao.toUpperCase() !== acaoFiltro) return false;
        if (entidadeFiltro && r.entidade.toLowerCase() !== entidadeFiltro) return false;
        if (buscaFiltro) {
          const alvo = [
            r.acao,
            r.entidade,
            r.funcionarioNome ?? "",
            r.funcionarioPerfil ?? "",
            r.entidadeId !== null ? String(r.entidadeId) : ""
          ].join(" ").toLowerCase();
          return alvo.includes(buscaFiltro);
        }
        return true;
      });
    }
  };
}

// src/server/handlers/auditoria.ts
var servicoPadraoDeps = {
  auditoria: repositorioAuditoriaSupabase
};
function criarHandlersAuditoria(deps = {}) {
  const service = deps.service ?? criarAuditoriaService(servicoPadraoDeps);
  const listar = async ({ req, url }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin", "gestor"]);
    const filtros = {};
    const acao = url.searchParams.get("acao");
    const entidade = url.searchParams.get("entidade");
    const busca = url.searchParams.get("busca");
    const limiteRaw = url.searchParams.get("limite");
    if (acao) filtros.acao = acao;
    if (entidade) filtros.entidade = entidade;
    if (busca) filtros.busca = busca;
    if (limiteRaw && /^\d+$/.test(limiteRaw)) {
      filtros.limite = Number(limiteRaw);
    }
    const registros = await service.listarLogs(ator, filtros);
    return json({ registros }, 200);
  };
  return { listar };
}
var handlersAuditoria = criarHandlersAuditoria();

// src/server/middleware/protecao-login.ts
import { createHash, createHmac as createHmac3 } from "node:crypto";
var MAX_TENTATIVAS_CONTA = 5;
var MAX_TENTATIVAS_IP = 15;
var JANELA_TENTATIVAS_MS = 15 * 60 * 1e3;
var DURACAO_BLOQUEIO_MS = 15 * 60 * 1e3;
var LIMITE_ENTRADAS_MEMORIA = 5e3;
function extrairIpCliente(req) {
  const direto = req.headers.get("x-nf-client-connection-ip") ?? req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip");
  if (direto && direto.trim().length > 0) {
    return normalizarIp(direto.trim());
  }
  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  const partes = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
  const ultimo = partes.at(-1);
  return ultimo ? normalizarIp(ultimo) : null;
}
function normalizarIp(ip) {
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}
function gerarChaveHash(escopo, valorBruto) {
  const segredo = process.env["SESSAO_SEGREDO"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const digest = segredo ? createHmac3("sha256", segredo).update(`${escopo}:${valorBruto}`).digest("hex") : createHash("sha256").update(`hemovida:${escopo}:${valorBruto}`).digest("hex");
  return `${escopo}:${digest}`;
}
function formatarMensagemBloqueio(retryAfterSegundos) {
  const segundos = Math.max(1, Math.ceil(retryAfterSegundos));
  if (segundos < 60) {
    return `Muitas tentativas de login inv\xE1lidas. Aguarde ${String(segundos)} segundo(s) e tente novamente.`;
  }
  const minutos = Math.ceil(segundos / 60);
  return `Muitas tentativas de login inv\xE1lidas. Aguarde ${String(minutos)} minuto(s) e tente novamente.`;
}
function registroExpirado(registro, janelaMs, agoraMs) {
  if (registro.bloqueadoAteMs !== null && registro.bloqueadoAteMs > agoraMs) {
    return false;
  }
  return agoraMs - registro.janelaInicioMs >= janelaMs;
}
function criarRepositorioTentativasMemoria(janelaMs = JANELA_TENTATIVAS_MS) {
  const mapa = /* @__PURE__ */ new Map();
  const podar = (agoraMs) => {
    if (mapa.size < LIMITE_ENTRADAS_MEMORIA) return;
    for (const [chave, reg] of mapa.entries()) {
      if (registroExpirado(reg, janelaMs, agoraMs)) {
        mapa.delete(chave);
      }
    }
    if (mapa.size >= LIMITE_ENTRADAS_MEMORIA) {
      const maisAntiga = mapa.keys().next().value;
      if (maisAntiga !== void 0) mapa.delete(maisAntiga);
    }
  };
  return {
    buscar(chave, agoraMs) {
      const reg = mapa.get(chave);
      if (!reg) return Promise.resolve(null);
      if (registroExpirado(reg, janelaMs, agoraMs)) {
        mapa.delete(chave);
        return Promise.resolve(null);
      }
      return Promise.resolve({ ...reg });
    },
    salvar(registro, agoraMs) {
      podar(agoraMs);
      mapa.set(registro.chave, { ...registro });
      return Promise.resolve();
    },
    remover(chave) {
      mapa.delete(chave);
      return Promise.resolve();
    }
  };
}
var avisoFallbackEmitido = false;
function criarRepositorioTentativasSupabase(fallback = criarRepositorioTentativasMemoria()) {
  const lidarErroDb = (erro2) => {
    if (!avisoFallbackEmitido) {
      avisoFallbackEmitido = true;
      console.warn(
        "Fallback para mem\xF3ria na prote\xE7\xE3o de login (verifique supabase/migration_v3.sql):",
        erro2.code ?? "ERRO_DB"
      );
    }
  };
  return {
    async buscar(chave, agoraMs) {
      try {
        const { data, error } = await obterSupabaseAdmin().from("tentativas_login").select("chave, tentativas, janela_inicio, bloqueado_ate").eq("chave", chave).maybeSingle();
        if (error) {
          lidarErroDb(error);
          return await fallback.buscar(chave, agoraMs);
        }
        if (!data) return null;
        return {
          chave: data.chave,
          tentativas: data.tentativas,
          janelaInicioMs: Date.parse(data.janela_inicio),
          bloqueadoAteMs: data.bloqueado_ate ? Date.parse(data.bloqueado_ate) : null
        };
      } catch {
        return fallback.buscar(chave, agoraMs);
      }
    },
    async salvar(registro, agoraMs) {
      try {
        const { error } = await obterSupabaseAdmin().from("tentativas_login").upsert(
          {
            chave: registro.chave,
            tentativas: registro.tentativas,
            janela_inicio: new Date(registro.janelaInicioMs).toISOString(),
            bloqueado_ate: registro.bloqueadoAteMs !== null ? new Date(registro.bloqueadoAteMs).toISOString() : null,
            atualizado_em: new Date(agoraMs).toISOString()
          },
          { onConflict: "chave" }
        );
        if (error) {
          lidarErroDb(error);
          await fallback.salvar(registro, agoraMs);
        }
      } catch {
        await fallback.salvar(registro, agoraMs);
      }
    },
    async remover(chave) {
      try {
        const { error } = await obterSupabaseAdmin().from("tentativas_login").delete().eq("chave", chave);
        if (error) {
          lidarErroDb(error);
          await fallback.remover(chave);
        }
      } catch {
        await fallback.remover(chave);
      }
    }
  };
}
function criarRepositorioPadrao(janelaMs) {
  const memoria = criarRepositorioTentativasMemoria(janelaMs);
  if (process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return criarRepositorioTentativasSupabase(memoria);
  }
  return memoria;
}
function criarProtecaoLogin(opcoes = {}) {
  const agora = opcoes.agora ?? (() => Date.now());
  const maxConta = opcoes.maxTentativasConta ?? MAX_TENTATIVAS_CONTA;
  const maxIp = opcoes.maxTentativasIp ?? MAX_TENTATIVAS_IP;
  const janelaMs = opcoes.janelaMs ?? JANELA_TENTATIVAS_MS;
  const bloqueioMs = opcoes.bloqueioMs ?? DURACAO_BLOQUEIO_MS;
  const repo = opcoes.repositorio ?? criarRepositorioPadrao(janelaMs);
  const lerEstado = async (chave, agoraMs) => {
    const reg = await repo.buscar(chave, agoraMs);
    if (!reg) return null;
    if (registroExpirado(reg, janelaMs, agoraMs)) {
      await repo.remover(chave);
      return null;
    }
    return reg;
  };
  const incrementar = async (chave, limite, agoraMs) => {
    const atual = await lerEstado(chave, agoraMs);
    const dentroDaJanela = atual !== null && agoraMs - atual.janelaInicioMs < janelaMs;
    const tentativas = dentroDaJanela ? atual.tentativas + 1 : 1;
    const janelaInicioMs = dentroDaJanela ? atual.janelaInicioMs : agoraMs;
    const bloqueadoAteAtual = atual?.bloqueadoAteMs ?? null;
    const jaBloqueado = bloqueadoAteAtual !== null && bloqueadoAteAtual > agoraMs;
    const atingiuLimite = tentativas >= limite;
    const bloqueadoAteMs = jaBloqueado ? bloqueadoAteAtual : atingiuLimite ? agoraMs + bloqueioMs : null;
    await repo.salvar({ chave, tentativas, janelaInicioMs, bloqueadoAteMs }, agoraMs);
    return {
      bloqueadoAgora: !jaBloqueado && atingiuLimite,
      retryAfterSegundos: bloqueadoAteMs !== null ? Math.max(1, Math.ceil((bloqueadoAteMs - agoraMs) / 1e3)) : 0,
      tentativas
    };
  };
  return {
    async verificarBloqueio(email, req) {
      const agoraMs = agora();
      const chaveConta = gerarChaveHash("conta", email.trim().toLowerCase());
      const regConta = await lerEstado(chaveConta, agoraMs);
      if (regConta && regConta.bloqueadoAteMs !== null && regConta.bloqueadoAteMs > agoraMs) {
        return {
          bloqueado: true,
          retryAfterSegundos: Math.max(1, Math.ceil((regConta.bloqueadoAteMs - agoraMs) / 1e3)),
          escopo: "conta"
        };
      }
      const ip = extrairIpCliente(req);
      if (ip) {
        const regIp = await lerEstado(gerarChaveHash("ip", ip), agoraMs);
        if (regIp && regIp.bloqueadoAteMs !== null && regIp.bloqueadoAteMs > agoraMs) {
          return {
            bloqueado: true,
            retryAfterSegundos: Math.max(1, Math.ceil((regIp.bloqueadoAteMs - agoraMs) / 1e3)),
            escopo: "ip"
          };
        }
      }
      return { bloqueado: false, retryAfterSegundos: 0 };
    },
    async registrarFalha(email, req) {
      const agoraMs = agora();
      const chaveConta = gerarChaveHash("conta", email.trim().toLowerCase());
      const resConta = await incrementar(chaveConta, maxConta, agoraMs);
      const ip = extrairIpCliente(req);
      let resIp = { bloqueadoAgora: false, retryAfterSegundos: 0, tentativas: 0 };
      if (ip) {
        resIp = await incrementar(gerarChaveHash("ip", ip), maxIp, agoraMs);
      }
      return {
        bloqueadoAgora: resConta.bloqueadoAgora || resIp.bloqueadoAgora,
        retryAfterSegundos: Math.max(resConta.retryAfterSegundos, resIp.retryAfterSegundos),
        tentativasRestantesConta: Math.max(0, maxConta - resConta.tentativas)
      };
    },
    async registrarSucesso(email) {
      const chaveConta = gerarChaveHash("conta", email.trim().toLowerCase());
      await repo.remover(chaveConta);
    }
  };
}

// src/server/middleware/validacao.ts
var LIMITE_PAYLOAD_BYTES = 16384;
async function lerObjetoJson(req) {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.length > 0 && !/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    throw new ErroAplicacao(
      415,
      "CONTENT_TYPE_INVALIDO",
      "O cabe\xE7alho Content-Type deve ser application/json."
    );
  }
  const contentLength = req.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new ErroAplicacao(
        400,
        "CONTENT_LENGTH_INVALIDO",
        "O cabe\xE7alho Content-Length \xE9 inv\xE1lido."
      );
    }
    if (Number(contentLength) > LIMITE_PAYLOAD_BYTES) {
      throw new ErroAplicacao(
        413,
        "PAYLOAD_MUITO_GRANDE",
        "O corpo da requisi\xE7\xE3o excede o limite permitido."
      );
    }
  }
  const reader = req.body?.getReader();
  if (!reader) {
    throw new ErroAplicacao(400, "JSON_INVALIDO", "O corpo da requisi\xE7\xE3o deve conter JSON v\xE1lido.");
  }
  const partes = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > LIMITE_PAYLOAD_BYTES) {
        await reader.cancel().catch(() => void 0);
        throw new ErroAplicacao(
          413,
          "PAYLOAD_MUITO_GRANDE",
          "O corpo da requisi\xE7\xE3o excede o limite permitido."
        );
      }
      partes.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const parte of partes) {
    bytes.set(parte, offset);
    offset += parte.byteLength;
  }
  let texto;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ErroAplicacao(400, "JSON_INVALIDO", "O corpo da requisi\xE7\xE3o deve conter UTF-8 v\xE1lido.");
  }
  let valor;
  try {
    valor = JSON.parse(texto);
  } catch {
    throw new ErroAplicacao(400, "JSON_INVALIDO", "O corpo da requisi\xE7\xE3o deve conter JSON v\xE1lido.");
  }
  if (valor === null || typeof valor !== "object" || Array.isArray(valor)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "O corpo da requisi\xE7\xE3o deve ser um objeto.");
  }
  return valor;
}
function validarIdPositivo(valor, campo = "id") {
  const numero = typeof valor === "number" ? valor : typeof valor === "string" && /^\d+$/.test(valor) ? Number(valor) : Number.NaN;
  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new ErroAplicacao(
      400,
      "ID_INVALIDO",
      "O campo " + campo + " deve ser um inteiro positivo."
    );
  }
  return numero;
}

// src/server/handlers/auth.ts
var REGEX_EMAIL_BASICO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
async function autenticarCredenciaisSupabase(email, senha) {
  const supabaseAuth = criarClienteSupabaseAuth();
  const { data, error } = await supabaseAuth.auth.signInWithPassword({
    email,
    password: senha
  });
  if (error) {
    return null;
  }
  return {
    accessToken: data.session.access_token,
    userId: data.user.id,
    expiresIn: data.session.expires_in
  };
}
async function buscarFuncionarioSupabase(authUserId) {
  const registro = await buscarFuncionarioPorAuthUserId(authUserId);
  if (!registro) return null;
  return comErroDeDominio(
    () => new Funcionario({
      id: registro.id,
      nome: registro.nome,
      cpf: registro.cpf,
      contato: registro.contato,
      perfil: registro.perfil,
      ativo: registro.ativo,
      authUserId: registro.auth_user_id
    })
  );
}
async function registrarEventoSupabase(funcionarioId, acao) {
  await registrarAuditoria({
    funcionarioId,
    acao,
    entidade: "funcionarios",
    entidadeId: funcionarioId
  });
}
async function revogarSessaoSupabase(token) {
  await obterSupabaseAdmin().auth.admin.signOut(token, "local");
}
async function registrarBloqueioSupabase() {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) return;
  try {
    await registrarAuditoria({
      funcionarioId: null,
      acao: "LOGIN_BLOQUEADO",
      entidade: "auth",
      entidadeId: null
    });
  } catch {
  }
}
function criarHandlersAuth(deps = {}) {
  const autenticarCredenciais = deps.autenticarCredenciais ?? autenticarCredenciaisSupabase;
  const buscarFuncionario = deps.buscarFuncionario ?? buscarFuncionarioSupabase;
  const registrarEvento = deps.registrarEvento ?? registrarEventoSupabase;
  const revogarSessao = deps.revogarSessao ?? revogarSessaoSupabase;
  const protecaoLogin = deps.protecaoLogin ?? criarProtecaoLogin();
  const registrarBloqueio = deps.registrarBloqueio ?? registrarBloqueioSupabase;
  const login = async ({ req }) => {
    const corpo = await lerObjetoJson(req);
    const emailBruto = typeof corpo["email"] === "string" ? corpo["email"].trim().toLowerCase() : "";
    const senha = typeof corpo["senha"] === "string" ? corpo["senha"] : "";
    if (!REGEX_EMAIL_BASICO.test(emailBruto) || senha.length < 1 || senha.length > 200) {
      throw new ErroAplicacao(
        400,
        "CREDENCIAIS_OBRIGATORIAS",
        "Informe e-mail institucional e senha v\xE1lidos."
      );
    }
    const bloqueio = await protecaoLogin.verificarBloqueio(emailBruto, req);
    if (bloqueio.bloqueado) {
      throw new ErroAplicacao(
        429,
        "MUITAS_TENTATIVAS",
        formatarMensagemBloqueio(bloqueio.retryAfterSegundos),
        { "Retry-After": String(bloqueio.retryAfterSegundos) }
      );
    }
    const sessao = await autenticarCredenciais(emailBruto, senha);
    if (!sessao) {
      const falha = await protecaoLogin.registrarFalha(emailBruto, req);
      if (falha.bloqueadoAgora) {
        await registrarBloqueio();
        throw new ErroAplicacao(
          401,
          "CREDENCIAIS_INVALIDAS",
          "E-mail ou senha inv\xE1lidos. Limite de tentativas atingido; aguarde antes de tentar novamente."
        );
      }
      if (falha.tentativasRestantesConta > 0 && falha.tentativasRestantesConta <= 2) {
        throw new ErroAplicacao(
          401,
          "CREDENCIAIS_INVALIDAS",
          `E-mail ou senha inv\xE1lidos. Restam ${String(falha.tentativasRestantesConta)} tentativa(s) antes do bloqueio tempor\xE1rio.`
        );
      }
      throw new ErroAplicacao(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inv\xE1lidos.");
    }
    await protecaoLogin.registrarSucesso(emailBruto);
    const funcionario = await buscarFuncionario(sessao.userId);
    if (!funcionario) {
      throw new ErroAplicacao(
        403,
        "FUNCIONARIO_NAO_VINCULADO",
        "Usu\xE1rio sem v\xEDnculo ativo no hemocentro."
      );
    }
    if (!funcionario.ativo) {
      throw new ErroAplicacao(403, "FUNCIONARIO_INATIVO", "Conta de funcion\xE1rio inativa.");
    }
    await registrarEvento(funcionario.id, "LOGIN");
    const resposta = {
      usuario: {
        id: funcionario.id,
        nome: funcionario.nome,
        perfil: funcionario.perfil
      }
    };
    const { cookie } = emitirSessao(
      sessao.accessToken,
      req,
      sessao.expiresIn ?? DURACAO_SESSAO_SEGUNDOS
    );
    return json(resposta, 200, { "Set-Cookie": cookie });
  };
  const refresh = async ({ req }) => {
    const { token } = await autenticarSessao(req, deps.validadorSessao);
    const { cookie, expiraEm } = emitirSessao(token, req);
    const resposta = { expiraEm: expiraEm.toISOString() };
    return json(resposta, 200, { "Set-Cookie": cookie });
  };
  const logout = async ({ req, url }) => {
    const porInatividade = url.searchParams.get("motivo") === "inatividade";
    try {
      const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
      await registrarEvento(funcionario.id, porInatividade ? "LOGOUT_INATIVIDADE" : "LOGOUT");
    } catch {
    }
    const token = lerTokenSessao(req, true);
    if (token) {
      try {
        await revogarSessao(token);
      } catch {
      }
    }
    return json({ mensagem: "Sess\xE3o encerrada com sucesso." }, 200, {
      "Set-Cookie": criarCookieLogout(req)
    });
  };
  const me = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    const resposta = {
      usuario: {
        id: funcionario.id,
        nome: funcionario.nome,
        perfil: funcionario.perfil
      }
    };
    return json(resposta, 200);
  };
  return { login, logout, me, refresh };
}
var handlersAuth = criarHandlersAuth();

// src/domain/bolsa-sangue.ts
var DIAS_ALERTA_VENCIMENTO = 5;
var MS_POR_DIA = 864e5;
var BolsaSangue = class {
  _id;
  _tipo;
  _volumeMl;
  _status;
  _doadorId;
  _dataColeta;
  _validade;
  _motivoBaixa;
  _baixadaEm;
  _baixadaPor;
  constructor(props) {
    if (!Number.isInteger(props.id) || props.id < 0) {
      throw new ErroDominio("ID_INVALIDO", "Identificador da bolsa inv\xE1lido.");
    }
    if (!ehTipoSanguineoValido(props.tipo)) {
      throw new ErroDominio("TIPO_SANGUINEO_INVALIDO", "Tipo sangu\xEDneo da bolsa inv\xE1lido.");
    }
    const limiteMaxVolume = props.volumeMaximoPermitido ?? 600;
    if (!Number.isInteger(props.volumeMl) || props.volumeMl <= 0 || props.volumeMl > limiteMaxVolume) {
      throw new ErroDominio(
        "VOLUME_INVALIDO",
        `O volume da bolsa deve ser um n\xFAmero inteiro entre 1 e ${String(limiteMaxVolume)} mL.`
      );
    }
    if (!Number.isInteger(props.doadorId) || props.doadorId <= 0) {
      throw new ErroDominio("DOADOR_INVALIDO", "Identificador do doador inv\xE1lido.");
    }
    if (!ehStatusBolsaValido(props.status)) {
      throw new ErroDominio("STATUS_BOLSA_INVALIDO", "Status da bolsa inv\xE1lido.");
    }
    if (!validarDataIso(props.dataColeta) || !validarDataIso(props.validade)) {
      throw new ErroDominio(
        "DATA_INVALIDA",
        "Datas de coleta e validade devem estar no formato YYYY-MM-DD."
      );
    }
    if (props.validade < props.dataColeta) {
      throw new ErroDominio(
        "VALIDADE_ANTERIOR_COLETA",
        "A data de validade n\xE3o pode ser anterior \xE0 data de coleta."
      );
    }
    const motivoBaixa = props.motivoBaixa ?? null;
    if (motivoBaixa !== null && !ehMotivoBaixaValido(motivoBaixa)) {
      throw new ErroDominio("MOTIVO_BAIXA_INVALIDO", "Motivo de baixa inv\xE1lido.");
    }
    this._id = props.id;
    this._tipo = props.tipo;
    this._volumeMl = props.volumeMl;
    this._status = props.status;
    this._doadorId = props.doadorId;
    this._dataColeta = props.dataColeta;
    this._validade = props.validade;
    this._motivoBaixa = motivoBaixa;
    this._baixadaEm = props.baixadaEm ?? null;
    this._baixadaPor = props.baixadaPor ?? null;
  }
  get id() {
    return this._id;
  }
  get tipo() {
    return this._tipo;
  }
  get volumeMl() {
    return this._volumeMl;
  }
  get status() {
    return this._status;
  }
  get doadorId() {
    return this._doadorId;
  }
  get dataColeta() {
    return this._dataColeta;
  }
  get validade() {
    return this._validade;
  }
  get motivoBaixa() {
    return this._motivoBaixa;
  }
  get baixadaEm() {
    return this._baixadaEm;
  }
  get baixadaPor() {
    return this._baixadaPor;
  }
  diasParaVencer(referencia = /* @__PURE__ */ new Date()) {
    if (Number.isNaN(referencia.getTime())) throw new RangeError("Data de refer\xEAncia inv\xE1lida.");
    const hojeUtc = Date.UTC(
      referencia.getUTCFullYear(),
      referencia.getUTCMonth(),
      referencia.getUTCDate()
    );
    const validadeUtc = Date.parse(this._validade + "T00:00:00Z");
    return Math.floor((validadeUtc - hojeUtc) / MS_POR_DIA);
  }
  estaVencida(referencia = /* @__PURE__ */ new Date()) {
    return this.diasParaVencer(referencia) < 0;
  }
  estaProximaVencimento(referencia = /* @__PURE__ */ new Date(), diasAlerta = DIAS_ALERTA_VENCIMENTO) {
    const dias = this.diasParaVencer(referencia);
    return this._status === "disponivel" && dias >= 0 && dias <= diasAlerta;
  }
  baixar(motivo, funcionarioId, referencia = /* @__PURE__ */ new Date()) {
    if (!ehMotivoBaixaValido(motivo)) {
      throw new ErroDominio("MOTIVO_BAIXA_INVALIDO", "Motivo de baixa inv\xE1lido.");
    }
    if (!Number.isInteger(funcionarioId) || funcionarioId <= 0) {
      throw new ErroDominio("FUNCIONARIO_INVALIDO", "Identificador do funcion\xE1rio inv\xE1lido.");
    }
    if (Number.isNaN(referencia.getTime())) throw new RangeError("Data de refer\xEAncia inv\xE1lida.");
    if (this._status !== "disponivel") {
      throw new ErroDominio(
        "BOLSA_JA_BAIXADA",
        "Esta bolsa j\xE1 foi baixada anteriormente e n\xE3o pode ser alterada."
      );
    }
    if (motivo === "cirurgia" && this.estaVencida(referencia)) {
      throw new ErroDominio(
        "BOLSA_VENCIDA_CIRURGIA",
        "Bolsa vencida n\xE3o pode ser baixada para cirurgia. Utilize descarte por vencimento."
      );
    }
    this._status = motivo === "cirurgia" ? "utilizada" : "descartada";
    this._motivoBaixa = motivo;
    this._baixadaEm = referencia.toISOString();
    this._baixadaPor = funcionarioId;
  }
  toDTO(referencia = /* @__PURE__ */ new Date(), diasAlerta = DIAS_ALERTA_VENCIMENTO) {
    return {
      id: this._id,
      tipo: this._tipo,
      volumeMl: this._volumeMl,
      status: this._status,
      doadorId: this._doadorId,
      dataColeta: this._dataColeta,
      validade: this._validade,
      diasParaVencer: this.diasParaVencer(referencia),
      vencida: this.estaVencida(referencia),
      proximaVencimento: this.estaProximaVencimento(referencia, diasAlerta),
      motivoBaixa: this._motivoBaixa,
      baixadaEm: this._baixadaEm,
      baixadaPor: this._baixadaPor
    };
  }
};

// src/server/services/auditoria-diff.ts
var MARCADOR_OMITIDO_LGPD = "[OMITIDO_LGPD]";
var CAMPOS_PESSOAIS_PADRAO = /* @__PURE__ */ new Set(["nome", "contato", "cpf", "email", "senha"]);
function valoresIguais(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => valoresIguais(item, b[idx]));
  }
  const regA = a;
  const regB = b;
  const chavesA = Object.keys(regA);
  const chavesB = Object.keys(regB);
  if (chavesA.length !== chavesB.length) return false;
  return chavesA.every(
    (k) => Object.prototype.hasOwnProperty.call(regB, k) && valoresIguais(regA[k], regB[k])
  );
}
function sanitizarValor(campo, valor, camposSensiveis) {
  if (camposSensiveis.has(campo)) {
    return valor === null || valor === void 0 ? null : MARCADOR_OMITIDO_LGPD;
  }
  if (valor !== null && typeof valor === "object" && !Array.isArray(valor)) {
    const copia = {};
    for (const [subChave, subValor] of Object.entries(valor)) {
      copia[subChave] = sanitizarValor(subChave, subValor, camposSensiveis);
    }
    return copia;
  }
  return valor;
}
function construirResumoMudancas(antes, depois, camposSensiveis = CAMPOS_PESSOAIS_PADRAO) {
  const chaves = /* @__PURE__ */ new Set([...Object.keys(antes), ...Object.keys(depois)]);
  const camposAlterados = [];
  const estadoAntes = {};
  const estadoDepois = {};
  for (const campo of chaves) {
    const valAntes = antes[campo];
    const valDepois = depois[campo];
    if (valoresIguais(valAntes, valDepois)) continue;
    camposAlterados.push(campo);
    estadoAntes[campo] = sanitizarValor(campo, valAntes, camposSensiveis);
    estadoDepois[campo] = sanitizarValor(campo, valDepois, camposSensiveis);
  }
  if (camposAlterados.length === 0) {
    return { camposAlterados: [] };
  }
  return { camposAlterados, antes: estadoAntes, depois: estadoDepois };
}
function construirResumoCriacao(dados, camposSensiveis = CAMPOS_PESSOAIS_PADRAO) {
  const camposAlterados = Object.keys(dados);
  const depois = {};
  for (const campo of camposAlterados) {
    depois[campo] = sanitizarValor(campo, dados[campo], camposSensiveis);
  }
  return { camposAlterados, depois };
}

// src/server/services/bolsa-service.ts
function hidratarBolsa(r, volumeMaximoPermitido = 1e3) {
  return comErroDeDominio(
    () => new BolsaSangue({
      id: r.id,
      tipo: r.tipo,
      volumeMl: r.volume_ml,
      status: r.status,
      doadorId: r.doador_id,
      dataColeta: r.data_coleta,
      validade: r.validade,
      motivoBaixa: r.motivo_baixa,
      baixadaEm: r.baixada_em,
      baixadaPor: r.baixada_por,
      volumeMaximoPermitido
    })
  );
}
function exigirPermissao(funcionario, acao) {
  if (!funcionario.podeExecutar(acao)) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil n\xE3o tem permiss\xE3o para esta opera\xE7\xE3o."
    );
  }
}
function validarRegistrarBolsaDTO(entrada) {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados da coleta s\xE3o obrigat\xF3rios.");
  }
  const obj = entrada;
  const dto = {
    doadorId: validarIdPositivo(obj.doadorId, "doadorId"),
    volumeMl: typeof obj.volumeMl === "number" ? obj.volumeMl : Number.NaN
  };
  if (obj.tipo !== void 0) dto.tipo = obj.tipo;
  if (obj.dataColeta !== void 0) {
    if (typeof obj.dataColeta !== "string") {
      throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de coleta inv\xE1lida.");
    }
    dto.dataColeta = obj.dataColeta;
  }
  if (obj.validade !== void 0) {
    if (typeof obj.validade !== "string") {
      throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de validade inv\xE1lida.");
    }
    dto.validade = obj.validade;
  }
  return dto;
}
function criarBolsaService(deps) {
  const agora = deps.agora ?? (() => /* @__PURE__ */ new Date());
  const obterLimites = async () => deps.configuracoes ? deps.configuracoes.obterLimites() : LIMITES_ESTOQUE_PADRAO;
  return {
    async listarBolsasAgrupadas(funcionario) {
      exigirPermissao(funcionario, "bolsas:listar");
      const [registros, limites] = await Promise.all([deps.bolsas.listar(), obterLimites()]);
      const referencia = agora();
      const bolsas = registros.map(
        (r) => hidratarBolsa(r).toDTO(referencia, limites.diasAlertaVencimento)
      );
      const porTipo = Object.fromEntries(
        TIPOS_SANGUINEOS.map((tipo) => [tipo, []])
      );
      for (const bolsa of bolsas) porTipo[bolsa.tipo].push(bolsa);
      return { total: bolsas.length, bolsas, porTipo };
    },
    async registrarBolsa(entrada, funcionario) {
      exigirPermissao(funcionario, "bolsas:registrar");
      const dto = validarRegistrarBolsaDTO(entrada);
      const [doador, limites] = await Promise.all([
        deps.doadores.buscarPorId(dto.doadorId),
        obterLimites()
      ]);
      if (!doador) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador informado n\xE3o existe.");
      }
      if (!doador.consentimento_lgpd || doador.anonimizado) {
        throw new ErroAplicacao(
          409,
          "DOADOR_SEM_CONSENTIMENTO",
          "N\xE3o \xE9 poss\xEDvel registrar coleta para doador sem consentimento ativo."
        );
      }
      if (dto.tipo !== void 0 && dto.tipo !== doador.tipo_sanguineo) {
        throw new ErroAplicacao(
          400,
          "TIPO_SANGUINEO_DIVERGENTE",
          "O tipo sangu\xEDneo da bolsa deve corresponder ao cadastro do doador."
        );
      }
      if (!Number.isInteger(dto.volumeMl) || dto.volumeMl < limites.volumeMinimoMl || dto.volumeMl > limites.volumeMaximoMl) {
        throw new ErroAplicacao(
          400,
          "VOLUME_INVALIDO",
          `O volume da bolsa deve ser um n\xFAmero inteiro entre ${String(limites.volumeMinimoMl)} e ${String(limites.volumeMaximoMl)} mL.`
        );
      }
      const dataColeta = dto.dataColeta ?? formatarDataIso(agora());
      if (!validarDataIso(dataColeta)) {
        throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de coleta inv\xE1lida.");
      }
      const validade = dto.validade ?? adicionarDiasIso(dataColeta, limites.prazoValidadeDias);
      if (!validarDataIso(validade)) {
        throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de validade inv\xE1lida.");
      }
      const bolsa = comErroDeDominio(
        () => new BolsaSangue({
          id: 0,
          tipo: doador.tipo_sanguineo,
          volumeMl: dto.volumeMl,
          status: "disponivel",
          doadorId: doador.id,
          dataColeta,
          validade,
          volumeMaximoPermitido: limites.volumeMaximoMl
        })
      );
      const salva = await deps.bolsas.inserir({
        tipo: bolsa.tipo,
        volume_ml: bolsa.volumeMl,
        status: bolsa.status,
        doador_id: bolsa.doadorId,
        data_coleta: bolsa.dataColeta,
        validade: bolsa.validade
      });
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "REGISTRO_BOLSA",
        entidade: "bolsas_sangue",
        entidadeId: salva.id,
        resumoMudancas: construirResumoCriacao({
          tipo: salva.tipo,
          volumeMl: salva.volume_ml,
          status: salva.status,
          validade: salva.validade
        })
      });
      return hidratarBolsa(salva).toDTO(agora(), limites.diasAlertaVencimento);
    },
    async baixarBolsa(bolsaId, entrada, funcionario) {
      exigirPermissao(funcionario, "bolsas:baixar");
      const id = validarIdPositivo(bolsaId, "bolsaId");
      if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
        throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Informe o motivo da baixa.");
      }
      const motivo = entrada.motivo;
      if (!ehMotivoBaixaValido(motivo)) {
        throw new ErroAplicacao(400, "MOTIVO_BAIXA_INVALIDO", "Motivo de baixa inv\xE1lido.");
      }
      const registro = await deps.bolsas.buscarPorId(id);
      if (!registro) {
        throw new ErroAplicacao(404, "BOLSA_NAO_ENCONTRADA", "Bolsa de sangue n\xE3o encontrada.");
      }
      const referencia = agora();
      const bolsa = hidratarBolsa(registro);
      comErroDeDominio(() => {
        bolsa.baixar(motivo, funcionario.id, referencia);
      });
      const atualizada = await deps.bolsas.baixarSeDisponivel(bolsa.id, {
        status: bolsa.status,
        motivo_baixa: bolsa.motivoBaixa,
        baixada_em: bolsa.baixadaEm,
        baixada_por: bolsa.baixadaPor
      });
      if (!atualizada) {
        throw new ErroAplicacao(
          409,
          "BOLSA_JA_BAIXADA",
          "A bolsa j\xE1 foi baixada por outra opera\xE7\xE3o."
        );
      }
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "BAIXA_BOLSA_" + motivo.toUpperCase(),
        entidade: "bolsas_sangue",
        entidadeId: bolsa.id,
        resumoMudancas: construirResumoMudancas(
          { status: registro.status, motivoBaixa: registro.motivo_baixa },
          { status: atualizada.status, motivoBaixa: atualizada.motivo_baixa }
        )
      });
      return hidratarBolsa(atualizada).toDTO(referencia);
    }
  };
}

// src/server/handlers/bolsas.ts
var servicoPadraoDeps2 = {
  bolsas: repositorioBolsasSupabase,
  doadores: repositorioDoadoresSupabase,
  auditoria: repositorioAuditoriaSupabase,
  configuracoes: repositorioConfiguracoesSupabase
};
function criarHandlersBolsas(deps = {}) {
  const service = deps.service ?? criarBolsaService(servicoPadraoDeps2);
  const listar = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    const resultado = await service.listarBolsasAgrupadas(funcionario);
    return json(resultado, 200);
  };
  const registrar = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "coletor", "gestor"]);
    const corpo = await lerObjetoJson(req);
    const bolsa = await service.registrarBolsa(corpo, funcionario);
    return json({ bolsa }, 201);
  };
  const baixar = async ({ req, params }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "estoquista", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const bolsa = await service.baixarBolsa(id, corpo, funcionario);
    return json({ bolsa }, 200);
  };
  return { listar, registrar, baixar };
}
var handlersBolsas = criarHandlersBolsas();

// src/server/services/configuracao-service.ts
function validarInteiroIntervalo(valor, min, max, campo) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < min || valor > max) {
    throw new ErroAplicacao(
      400,
      "LIMITE_INVALIDO",
      `O campo ${campo} deve ser um inteiro entre ${String(min)} e ${String(max)}.`
    );
  }
  return valor;
}
function validarLimitesPayload(entrada) {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Informe os limites operacionais.");
  }
  const obj = entrada;
  const volumeMinimoMl = validarInteiroIntervalo(obj["volumeMinimoMl"], 50, 300, "volumeMinimoMl");
  const volumeMaximoMl = validarInteiroIntervalo(
    obj["volumeMaximoMl"],
    300,
    1e3,
    "volumeMaximoMl"
  );
  if (volumeMinimoMl >= volumeMaximoMl) {
    throw new ErroAplicacao(
      400,
      "INTERVALO_VOLUME_INVALIDO",
      "O volume m\xEDnimo deve ser menor que o volume m\xE1ximo."
    );
  }
  const prazoValidadeDias = validarInteiroIntervalo(
    obj["prazoValidadeDias"],
    7,
    90,
    "prazoValidadeDias"
  );
  const diasAlertaVencimento = validarInteiroIntervalo(
    obj["diasAlertaVencimento"],
    1,
    30,
    "diasAlertaVencimento"
  );
  if (diasAlertaVencimento >= prazoValidadeDias) {
    throw new ErroAplicacao(
      400,
      "INTERVALO_VALIDADE_INVALIDO",
      "Os dias de alerta devem ser menores que o prazo de validade padr\xE3o."
    );
  }
  const minimosBruto = obj["minimosPorTipo"];
  const minimosPorTipo = { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo };
  if (minimosBruto !== void 0) {
    if (minimosBruto === null || typeof minimosBruto !== "object" || Array.isArray(minimosBruto)) {
      throw new ErroAplicacao(400, "MINIMOS_INVALIDOS", "Informe os m\xEDnimos por tipo sangu\xEDneo.");
    }
    const mapa = minimosBruto;
    for (const tipo of TIPOS_SANGUINEOS) {
      if (mapa[tipo] !== void 0) {
        minimosPorTipo[tipo] = validarInteiroIntervalo(
          mapa[tipo],
          1,
          500,
          `minimosPorTipo.${tipo}`
        );
      }
    }
  }
  return {
    volumeMinimoMl,
    volumeMaximoMl,
    prazoValidadeDias,
    diasAlertaVencimento,
    minimosPorTipo,
    atualizadoEm: null,
    atualizadoPor: null
  };
}
function criarConfiguracaoService(deps) {
  return {
    async obterLimites(ator) {
      if (!ator.podeExecutar("estoque:visualizar") && !ator.podeExecutar("configuracoes:gerenciar")) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Seu perfil n\xE3o tem permiss\xE3o para consultar limites de estoque."
        );
      }
      return deps.configuracoes.obterLimites();
    },
    async atualizarLimites(entrada, ator) {
      if (!ator.podeExecutar("configuracoes:gerenciar")) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Apenas administradores podem alterar limites das bolsas de sangue."
        );
      }
      const validado = validarLimitesPayload(entrada);
      const anterior = await deps.configuracoes.obterLimites();
      const salvo = await deps.configuracoes.salvarLimites(validado, ator.id);
      await deps.auditoria.registrar({
        funcionarioId: ator.id,
        acao: "ATUALIZACAO_LIMITES_ESTOQUE",
        entidade: "configuracoes_estoque",
        entidadeId: 1,
        resumoMudancas: construirResumoMudancas(
          {
            volumeMinimoMl: anterior.volumeMinimoMl,
            volumeMaximoMl: anterior.volumeMaximoMl,
            prazoValidadeDias: anterior.prazoValidadeDias,
            diasAlertaVencimento: anterior.diasAlertaVencimento,
            minimosPorTipo: anterior.minimosPorTipo
          },
          {
            volumeMinimoMl: salvo.volumeMinimoMl,
            volumeMaximoMl: salvo.volumeMaximoMl,
            prazoValidadeDias: salvo.prazoValidadeDias,
            diasAlertaVencimento: salvo.diasAlertaVencimento,
            minimosPorTipo: salvo.minimosPorTipo
          }
        )
      });
      return salvo;
    }
  };
}

// src/server/handlers/configuracoes.ts
var servicoPadraoDeps3 = {
  configuracoes: repositorioConfiguracoesSupabase,
  auditoria: repositorioAuditoriaSupabase
};
function criarHandlersConfiguracoes(deps = {}) {
  const service = deps.service ?? criarConfiguracaoService(servicoPadraoDeps3);
  const obterLimites = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin", "coletor", "estoquista", "gestor"]);
    const limites = await service.obterLimites(ator);
    return json({ limites }, 200);
  };
  const atualizarLimites = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const corpo = await lerObjetoJson(req);
    const limites = await service.atualizarLimites(corpo, ator);
    return json({ limites }, 200);
  };
  return { obterLimites, atualizarLimites };
}
var handlersConfiguracoes = criarHandlersConfiguracoes();

// src/domain/doador.ts
var Doador = class extends Pessoa {
  _tipoSanguineo;
  _consentimentoLgpd = true;
  _consentimentoEm;
  _versaoTermo;
  constructor(props) {
    super(props);
    if (!ehTipoSanguineoValido(props.tipoSanguineo)) {
      throw new ErroDominio("TIPO_SANGUINEO_INVALIDO", "Tipo sangu\xEDneo inv\xE1lido.");
    }
    if (!props.consentimentoLgpd) {
      throw new ErroDominio(
        "CONSENTIMENTO_LGPD_OBRIGATORIO",
        "O consentimento expresso para tratamento de dados sens\xEDveis (LGPD) \xE9 obrigat\xF3rio."
      );
    }
    const versaoTermo = (props.versaoTermo ?? VERSAO_TERMO_LGPD_ATUAL).trim();
    if (versaoTermo.length === 0) {
      throw new ErroDominio("VERSAO_TERMO_INVALIDA", "A vers\xE3o do termo LGPD \xE9 obrigat\xF3ria.");
    }
    this._tipoSanguineo = props.tipoSanguineo;
    this._consentimentoEm = props.consentimentoEm ?? (/* @__PURE__ */ new Date()).toISOString();
    this._versaoTermo = versaoTermo;
  }
  get tipoSanguineo() {
    return this._tipoSanguineo;
  }
  get consentimentoLgpd() {
    return this._consentimentoLgpd;
  }
  get consentimentoEm() {
    return this._consentimentoEm;
  }
  get versaoTermo() {
    return this._versaoTermo;
  }
  toPublicDTO() {
    return {
      id: this.id,
      nome: this.nome,
      tipoSanguineo: this._tipoSanguineo,
      cpfMascarado: this.cpfMascarado(),
      contato: this.contato,
      consentimentoLgpd: this._consentimentoLgpd,
      consentimentoEm: this._consentimentoEm,
      versaoTermo: this._versaoTermo
    };
  }
};

// src/server/services/doador-service.ts
function validarCriarDoadorDTO(entrada) {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados do doador s\xE3o obrigat\xF3rios.");
  }
  const obj = entrada;
  return {
    nome: typeof obj.nome === "string" ? obj.nome : "",
    cpf: typeof obj.cpf === "string" ? obj.cpf : "",
    contato: typeof obj.contato === "string" ? obj.contato : "",
    tipoSanguineo: obj.tipoSanguineo,
    consentimentoLgpd: obj.consentimentoLgpd === true,
    versaoTermo: typeof obj.versaoTermo === "string" && obj.versaoTermo.trim().length > 0 ? obj.versaoTermo.trim() : VERSAO_TERMO_LGPD_ATUAL
  };
}
function validarAtualizarDoadorDTO(entrada) {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados para atualiza\xE7\xE3o s\xE3o obrigat\xF3rios.");
  }
  const obj = entrada;
  const nome = typeof obj["nome"] === "string" ? obj["nome"].trim() : "";
  const contato = typeof obj["contato"] === "string" ? obj["contato"].trim() : "";
  const tipoRaw = obj["tipoSanguineo"];
  if (nome.length < 3 || nome.length > 120) {
    throw new ErroAplicacao(
      400,
      "NOME_INVALIDO",
      "O nome completo deve ter entre 3 e 120 caracteres."
    );
  }
  if (contato.length < 5 || contato.length > 120) {
    throw new ErroAplicacao(
      400,
      "CONTATO_INVALIDO",
      "O contato deve ter entre 5 e 120 caracteres."
    );
  }
  const dto = { nome, contato };
  if (tipoRaw !== void 0 && tipoRaw !== null && tipoRaw !== "") {
    if (!ehTipoSanguineoValido(tipoRaw)) {
      throw new ErroAplicacao(400, "TIPO_SANGUINEO_INVALIDO", "Tipo sangu\xEDneo inv\xE1lido.");
    }
    dto.tipoSanguineo = tipoRaw;
  }
  return dto;
}
function exigirPermissao2(funcionario, acao) {
  if (!funcionario.podeExecutar(acao)) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil n\xE3o tem permiss\xE3o para esta opera\xE7\xE3o."
    );
  }
}
function converterDoador(registro) {
  return comErroDeDominio(
    () => new Doador({
      id: registro.id,
      nome: registro.nome,
      cpf: registro.cpf,
      cpfAnonimizado: registro.anonimizado,
      ignorarValidacaoCpfLegado: true,
      contato: registro.anonimizado ? "anonimizado" : registro.contato,
      tipoSanguineo: registro.tipo_sanguineo,
      consentimentoLgpd: registro.consentimento_lgpd,
      consentimentoEm: registro.consentimento_em,
      versaoTermo: registro.versao_termo
    }).toPublicDTO()
  );
}
function converterBolsaParaExportacao(registro) {
  return {
    id: registro.id,
    tipo: registro.tipo,
    volumeMl: registro.volume_ml,
    status: registro.status,
    dataColeta: registro.data_coleta,
    validade: registro.validade,
    motivoBaixa: registro.motivo_baixa,
    baixadaEm: registro.baixada_em,
    baixadaPor: registro.baixada_por
  };
}
function criarDoadorService(deps) {
  return {
    async listarDoadores(funcionario) {
      exigirPermissao2(funcionario, "doadores:listar");
      const registros = await deps.doadores.listar();
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "LEITURA_DOADORES",
        entidade: "doadores",
        entidadeId: null
      });
      return registros.map(converterDoador);
    },
    async cadastrarDoador(entrada, funcionario) {
      exigirPermissao2(funcionario, "doadores:cadastrar");
      const dto = validarCriarDoadorDTO(entrada);
      const entidade = comErroDeDominio(
        () => new Doador({
          id: 0,
          nome: dto.nome,
          cpf: dto.cpf,
          contato: dto.contato,
          tipoSanguineo: dto.tipoSanguineo,
          consentimentoLgpd: dto.consentimentoLgpd,
          versaoTermo: dto.versaoTermo
        })
      );
      const salvo = await deps.doadores.inserir({
        nome: entidade.nome,
        cpf: entidade.cpf,
        contato: entidade.contato,
        tipo_sanguineo: entidade.tipoSanguineo,
        consentimento_lgpd: entidade.consentimentoLgpd,
        consentimento_em: entidade.consentimentoEm,
        versao_termo: entidade.versaoTermo
      });
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "CADASTRO_DOADOR",
        entidade: "doadores",
        entidadeId: salvo.id,
        resumoMudancas: construirResumoCriacao({
          tipoSanguineo: salvo.tipo_sanguineo,
          consentimentoLgpd: salvo.consentimento_lgpd,
          versaoTermo: salvo.versao_termo
        })
      });
      return converterDoador(salvo);
    },
    async atualizarDoador(doadorId, entrada, funcionario) {
      exigirPermissao2(funcionario, "doadores:editar");
      if (!Number.isSafeInteger(doadorId) || doadorId <= 0) {
        throw new ErroAplicacao(400, "ID_INVALIDO", "Identificador do doador inv\xE1lido.");
      }
      const existente = await deps.doadores.buscarPorId(doadorId);
      if (!existente) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador n\xE3o encontrado.");
      }
      if (existente.anonimizado) {
        throw new ErroAplicacao(
          409,
          "DOADOR_ANONIMIZADO",
          "N\xE3o \xE9 poss\xEDvel alterar dados pessoais de um titular j\xE1 anonimizado (LGPD Art. 18)."
        );
      }
      const dto = validarAtualizarDoadorDTO(entrada);
      const novoTipo = dto.tipoSanguineo ?? existente.tipo_sanguineo;
      if (novoTipo !== existente.tipo_sanguineo) {
        const bolsasVinculadas = await deps.bolsas.listarPorDoador(doadorId);
        if (bolsasVinculadas.length > 0) {
          throw new ErroAplicacao(
            409,
            "TIPO_SANGUINEO_BLOQUEADO_COM_BOLSAS",
            "N\xE3o \xE9 poss\xEDvel alterar o tipo sangu\xEDneo de um doador que j\xE1 possui bolsas registradas (rastreabilidade sanit\xE1ria)."
          );
        }
      }
      const entidade = comErroDeDominio(
        () => new Doador({
          id: existente.id,
          nome: dto.nome,
          cpf: existente.cpf,
          ignorarValidacaoCpfLegado: true,
          contato: dto.contato,
          tipoSanguineo: novoTipo,
          consentimentoLgpd: existente.consentimento_lgpd,
          consentimentoEm: existente.consentimento_em,
          versaoTermo: existente.versao_termo
        })
      );
      const atualizado = await deps.doadores.atualizar(doadorId, {
        nome: entidade.nome,
        contato: entidade.contato,
        tipo_sanguineo: entidade.tipoSanguineo
      });
      if (!atualizado) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador n\xE3o encontrado.");
      }
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "ATUALIZACAO_DOADOR",
        entidade: "doadores",
        entidadeId: doadorId,
        resumoMudancas: construirResumoMudancas(
          {
            nome: existente.nome,
            contato: existente.contato,
            tipoSanguineo: existente.tipo_sanguineo
          },
          {
            nome: atualizado.nome,
            contato: atualizado.contato,
            tipoSanguineo: atualizado.tipo_sanguineo
          }
        )
      });
      return converterDoador(atualizado);
    },
    async exportarDadosDoador(doadorId, funcionario, opcoes = {}) {
      exigirPermissao2(funcionario, "doadores:lgpd");
      const incluirCompletos = opcoes.completo === true;
      if (incluirCompletos && !funcionario.podeExecutar("doadores:exportar_completo")) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Apenas administradores podem consultar dados pessoais completos sem m\xE1scara."
        );
      }
      if (!Number.isSafeInteger(doadorId) || doadorId <= 0) {
        throw new ErroAplicacao(400, "ID_INVALIDO", "Identificador do doador inv\xE1lido.");
      }
      const doador = await deps.doadores.buscarPorId(doadorId);
      if (!doador) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador n\xE3o encontrado.");
      }
      const bolsas = await deps.bolsas.listarPorDoador(doadorId);
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "LGPD_EXPORTACAO_TITULAR",
        entidade: "doadores",
        entidadeId: doadorId,
        resumoMudancas: construirResumoCriacao({
          escopoExportacao: incluirCompletos ? "dados_completos" : "dados_mascarados"
        })
      });
      const cpfMascarado = converterDoador(doador).cpfMascarado;
      return {
        exportadoEm: (/* @__PURE__ */ new Date()).toISOString(),
        titular: {
          id: doador.id,
          nome: doador.nome,
          cpf: doador.anonimizado ? null : incluirCompletos ? doador.cpf : cpfMascarado,
          tipoSanguineo: doador.tipo_sanguineo,
          contato: doador.anonimizado ? null : doador.contato,
          consentimentoLgpd: doador.consentimento_lgpd,
          consentimentoEm: doador.consentimento_em,
          versaoTermo: doador.versao_termo,
          anonimizado: doador.anonimizado
        },
        coletas: bolsas.map(converterBolsaParaExportacao)
      };
    },
    async eliminarDadosDoador(doadorId, funcionario) {
      exigirPermissao2(funcionario, "doadores:lgpd");
      if (!Number.isSafeInteger(doadorId) || doadorId <= 0) {
        throw new ErroAplicacao(400, "ID_INVALIDO", "Identificador do doador inv\xE1lido.");
      }
      const anterior = await deps.doadores.buscarPorId(doadorId);
      const ok = await deps.doadores.anonimizar(doadorId);
      if (!ok) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador n\xE3o encontrado.");
      }
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "LGPD_ANONIMIZACAO_TITULAR",
        entidade: "doadores",
        entidadeId: doadorId,
        resumoMudancas: construirResumoMudancas(
          {
            anonimizado: anterior?.anonimizado ?? false,
            nome: "anterior",
            cpf: "anterior",
            contato: "anterior"
          },
          { anonimizado: true, nome: null, cpf: null, contato: null }
        )
      });
      return {
        mensagem: "Dados identific\xE1veis do titular anonimizados; a preserva\xE7\xE3o de registros depende das obriga\xE7\xF5es legais de hemoterapia."
      };
    }
  };
}

// src/server/handlers/doadores.ts
var servicoPadraoDeps4 = {
  doadores: repositorioDoadoresSupabase,
  bolsas: repositorioBolsasSupabase,
  auditoria: repositorioAuditoriaSupabase
};
function criarHandlersDoadores(deps = {}) {
  const service = deps.service ?? criarDoadorService(servicoPadraoDeps4);
  const listar = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "coletor", "gestor"]);
    const doadores = await service.listarDoadores(funcionario);
    return json({ doadores }, 200);
  };
  const cadastrar = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "coletor", "gestor"]);
    const corpo = await lerObjetoJson(req);
    const doador = await service.cadastrarDoador(corpo, funcionario);
    return json({ doador }, 201);
  };
  const atualizar = async ({ req, params }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const doador = await service.atualizarDoador(id, corpo, funcionario);
    return json({ doador }, 200);
  };
  const exportarDados = async ({ req, params, url }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const completo = url.searchParams.get("completo") === "1";
    const dados = await service.exportarDadosDoador(id, funcionario, { completo });
    return json(dados, 200);
  };
  const eliminarDados = async ({ req, params }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const resultado = await service.eliminarDadosDoador(id, funcionario);
    return json(resultado, 200);
  };
  return { listar, cadastrar, atualizar, exportarDados, eliminarDados };
}
var handlersDoadores = criarHandlersDoadores();

// src/server/services/estoque-service.ts
function exigirPermissao3(funcionario) {
  if (!funcionario.podeExecutar("estoque:visualizar")) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil n\xE3o tem permiss\xE3o para ver o estoque."
    );
  }
}
function criarEstoqueService(deps) {
  const agora = deps.agora ?? (() => /* @__PURE__ */ new Date());
  const obterLimites = async () => deps.configuracoes ? deps.configuracoes.obterLimites() : LIMITES_ESTOQUE_PADRAO;
  return {
    async obterPainelEstoque(funcionario) {
      exigirPermissao3(funcionario);
      const referencia = agora();
      const hojeIso = formatarDataIso(referencia);
      const [registros, limites] = await Promise.all([deps.bolsas.listar(), obterLimites()]);
      const bolsas = registros.map(
        (r) => comErroDeDominio(
          () => new BolsaSangue({
            id: r.id,
            tipo: r.tipo,
            volumeMl: r.volume_ml,
            status: r.status,
            doadorId: r.doador_id,
            dataColeta: r.data_coleta,
            validade: r.validade,
            motivoBaixa: r.motivo_baixa,
            baixadaEm: r.baixada_em,
            baixadaPor: r.baixada_por,
            volumeMaximoPermitido: 1e3
          })
        )
      );
      let totalBolsasDisponiveis = 0;
      let volumeTotalMl = 0;
      let vencidasDisponiveisTotal = 0;
      let vencemEm48h = 0;
      const doacoesHoje = bolsas.filter((b) => b.dataColeta === hojeIso).length;
      const totalUtilizadas = bolsas.filter((b) => b.status === "utilizada").length;
      const totalDescartadas = bolsas.filter((b) => b.status === "descartada").length;
      const itens = TIPOS_SANGUINEOS.map((tipo) => {
        const doTipo = bolsas.filter((b) => b.tipo === tipo && b.status === "disponivel");
        const validas = doTipo.filter((b) => !b.estaVencida(referencia));
        const vencidasDisponiveis = doTipo.length - validas.length;
        const proximasVencimento = validas.filter(
          (b) => b.estaProximaVencimento(referencia, limites.diasAlertaVencimento)
        ).length;
        vencemEm48h += validas.filter((b) => {
          const dias = b.diasParaVencer(referencia);
          return dias >= 0 && dias <= 2;
        }).length;
        const volumeTipo = validas.reduce((acc, b) => acc + b.volumeMl, 0);
        totalBolsasDisponiveis += validas.length;
        volumeTotalMl += volumeTipo;
        vencidasDisponiveisTotal += vencidasDisponiveis;
        const referenciaMinima = limites.minimosPorTipo[tipo];
        return {
          tipo,
          quantidadeDisponivel: validas.length,
          volumeTotalMl: volumeTipo,
          proximasVencimento,
          vencidasDisponiveis,
          nivelCritico: validas.length < referenciaMinima,
          referenciaMinima
        };
      });
      return {
        atualizadoEm: referencia.toISOString(),
        totalBolsasDisponiveis,
        volumeTotalMl,
        doacoesHoje,
        vencemEm48h,
        vencidasDisponiveis: vencidasDisponiveisTotal,
        totalUtilizadas,
        totalDescartadas,
        limites,
        itens
      };
    }
  };
}

// src/server/handlers/estoque.ts
var servicoPadraoDeps5 = {
  bolsas: repositorioBolsasSupabase,
  configuracoes: repositorioConfiguracoesSupabase
};
function criarHandlersEstoque(deps = {}) {
  const service = deps.service ?? criarEstoqueService(servicoPadraoDeps5);
  const obterEstoque = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    const painel = await service.obterPainelEstoque(funcionario);
    return json(painel, 200);
  };
  return { obterEstoque };
}
var handlersEstoque = criarHandlersEstoque();

// src/server/services/funcionario-service.ts
var REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function exigirAdmin(funcionario) {
  if (!funcionario.podeExecutar("funcionarios:gerenciar")) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Apenas administradores podem gerenciar funcion\xE1rios."
    );
  }
}
function validarCriarFuncionarioDTO(entrada) {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados do funcion\xE1rio s\xE3o obrigat\xF3rios.");
  }
  const obj = entrada;
  const nome = typeof obj["nome"] === "string" ? obj["nome"].trim() : "";
  const cpf = typeof obj["cpf"] === "string" ? limparCpf(obj["cpf"]) : "";
  const contato = typeof obj["contato"] === "string" ? obj["contato"].trim() : "";
  const email = typeof obj["email"] === "string" ? obj["email"].trim().toLowerCase() : "";
  const senha = typeof obj["senha"] === "string" ? obj["senha"] : "";
  const perfil = obj["perfil"];
  if (nome.length < 3 || nome.length > 120) {
    throw new ErroAplicacao(
      400,
      "NOME_INVALIDO",
      "O nome completo deve ter entre 3 e 120 caracteres."
    );
  }
  if (!validarCpf(cpf)) {
    throw new ErroAplicacao(400, "CPF_INVALIDO", "CPF inv\xE1lido.");
  }
  if (contato.length < 5 || contato.length > 120) {
    throw new ErroAplicacao(
      400,
      "CONTATO_INVALIDO",
      "O contato deve ter entre 5 e 120 caracteres."
    );
  }
  if (!REGEX_EMAIL.test(email)) {
    throw new ErroAplicacao(400, "EMAIL_INVALIDO", "Informe um e-mail institucional v\xE1lido.");
  }
  if (senha.length < 8 || senha.length > 128) {
    throw new ErroAplicacao(
      400,
      "SENHA_FRACA",
      "A senha inicial deve ter entre 8 e 128 caracteres."
    );
  }
  if (!ehPerfilValido(perfil)) {
    throw new ErroAplicacao(400, "PERFIL_INVALIDO", "Perfil de funcion\xE1rio inv\xE1lido.");
  }
  return { nome, cpf, contato, email, senha, perfil };
}
function validarAtualizarFuncionarioDTO(entrada) {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados para atualiza\xE7\xE3o s\xE3o obrigat\xF3rios.");
  }
  const obj = entrada;
  const nome = typeof obj["nome"] === "string" ? obj["nome"].trim() : "";
  const contato = typeof obj["contato"] === "string" ? obj["contato"].trim() : "";
  const perfil = obj["perfil"];
  if (nome.length < 3 || nome.length > 120) {
    throw new ErroAplicacao(
      400,
      "NOME_INVALIDO",
      "O nome completo deve ter entre 3 e 120 caracteres."
    );
  }
  if (contato.length < 5 || contato.length > 120) {
    throw new ErroAplicacao(
      400,
      "CONTATO_INVALIDO",
      "O contato deve ter entre 5 e 120 caracteres."
    );
  }
  if (!ehPerfilValido(perfil)) {
    throw new ErroAplicacao(400, "PERFIL_INVALIDO", "Perfil de funcion\xE1rio inv\xE1lido.");
  }
  return { nome, contato, perfil };
}
function paraPublicoDTO(reg) {
  const entidade = comErroDeDominio(
    () => new Funcionario({
      id: reg.id,
      nome: reg.nome,
      cpf: reg.cpf,
      contato: reg.contato,
      perfil: reg.perfil,
      ativo: reg.ativo,
      authUserId: reg.auth_user_id,
      ignorarValidacaoCpfLegado: true
    })
  );
  const dto = {
    id: entidade.id,
    nome: entidade.nome,
    cpfMascarado: entidade.cpfMascarado(),
    contato: entidade.contato,
    perfil: entidade.perfil,
    ativo: entidade.ativo
  };
  if (reg.email) dto.email = reg.email;
  if (reg.criado_em) dto.criadoEm = reg.criado_em;
  return dto;
}
function criarFuncionarioService(deps) {
  return {
    async listarFuncionarios(ator) {
      exigirAdmin(ator);
      const registros = await deps.funcionarios.listar();
      return registros.map(paraPublicoDTO);
    },
    async cadastrarFuncionario(entrada, ator) {
      exigirAdmin(ator);
      const dto = validarCriarFuncionarioDTO(entrada);
      comErroDeDominio(
        () => new Funcionario({
          id: 0,
          nome: dto.nome,
          cpf: dto.cpf,
          contato: dto.contato,
          perfil: dto.perfil,
          ativo: true,
          authUserId: "pendente"
        })
      );
      const authUserId = await deps.funcionarios.criarUsuarioAuth(dto.email, dto.senha);
      try {
        const salvo = await deps.funcionarios.inserir({
          auth_user_id: authUserId,
          nome: dto.nome,
          cpf: dto.cpf,
          contato: dto.contato,
          perfil: dto.perfil,
          ativo: true
        });
        await deps.auditoria.registrar({
          funcionarioId: ator.id,
          acao: "CADASTRO_FUNCIONARIO",
          entidade: "funcionarios",
          entidadeId: salvo.id,
          resumoMudancas: construirResumoCriacao({
            perfil: salvo.perfil,
            ativo: salvo.ativo
          })
        });
        return paraPublicoDTO({ ...salvo, email: salvo.email ?? dto.email });
      } catch (erro2) {
        await deps.funcionarios.removerUsuarioAuth(authUserId).catch(() => void 0);
        throw erro2;
      }
    },
    async atualizarFuncionario(funcionarioId, entrada, ator) {
      exigirAdmin(ator);
      const id = validarIdPositivo(funcionarioId, "id");
      const dto = validarAtualizarFuncionarioDTO(entrada);
      if (id === ator.id && dto.perfil !== "admin") {
        throw new ErroAplicacao(
          400,
          "AUTORREBAIXAMENTO_PROIBIDO",
          "Voc\xEA n\xE3o pode alterar o perfil da pr\xF3pria conta de administrador."
        );
      }
      const existente = await deps.funcionarios.buscarPorId(id);
      if (!existente) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcion\xE1rio n\xE3o encontrado.");
      }
      const entidade = comErroDeDominio(
        () => new Funcionario({
          id: existente.id,
          nome: dto.nome,
          cpf: existente.cpf,
          contato: dto.contato,
          perfil: dto.perfil,
          ativo: existente.ativo,
          authUserId: existente.auth_user_id,
          ignorarValidacaoCpfLegado: true
        })
      );
      const atualizado = await deps.funcionarios.atualizar(id, {
        nome: entidade.nome,
        contato: entidade.contato,
        perfil: entidade.perfil
      });
      if (!atualizado) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcion\xE1rio n\xE3o encontrado.");
      }
      await deps.auditoria.registrar({
        funcionarioId: ator.id,
        acao: "ATUALIZACAO_FUNCIONARIO",
        entidade: "funcionarios",
        entidadeId: id,
        resumoMudancas: construirResumoMudancas(
          {
            nome: existente.nome,
            contato: existente.contato,
            perfil: existente.perfil
          },
          {
            nome: atualizado.nome,
            contato: atualizado.contato,
            perfil: atualizado.perfil
          }
        )
      });
      return paraPublicoDTO(atualizado);
    },
    async alterarStatusAtivo(funcionarioId, entrada, ator) {
      exigirAdmin(ator);
      const id = validarIdPositivo(funcionarioId, "id");
      if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
        throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Informe o campo ativo (true/false).");
      }
      const ativo = entrada["ativo"];
      if (typeof ativo !== "boolean") {
        throw new ErroAplicacao(400, "STATUS_INVALIDO", "O campo ativo deve ser booleano.");
      }
      if (id === ator.id && !ativo) {
        throw new ErroAplicacao(
          400,
          "AUTODESATIVACAO_PROIBIDA",
          "Voc\xEA n\xE3o pode desativar a pr\xF3pria conta de administrador."
        );
      }
      const anterior = await deps.funcionarios.buscarPorId(id);
      if (!anterior) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcion\xE1rio n\xE3o encontrado.");
      }
      const atualizado = await deps.funcionarios.atualizarAtivo(id, ativo);
      if (!atualizado) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcion\xE1rio n\xE3o encontrado.");
      }
      await deps.auditoria.registrar({
        funcionarioId: ator.id,
        acao: "ALTERACAO_STATUS_FUNCIONARIO",
        entidade: "funcionarios",
        entidadeId: id,
        resumoMudancas: construirResumoMudancas(
          { ativo: anterior.ativo },
          { ativo: atualizado.ativo }
        )
      });
      return paraPublicoDTO(atualizado);
    }
  };
}

// src/server/handlers/funcionarios.ts
var servicoPadraoDeps6 = {
  funcionarios: repositorioFuncionariosSupabase,
  auditoria: repositorioAuditoriaSupabase
};
function criarHandlersFuncionarios(deps = {}) {
  const service = deps.service ?? criarFuncionarioService(servicoPadraoDeps6);
  const listar = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const funcionarios = await service.listarFuncionarios(ator);
    return json({ funcionarios }, 200);
  };
  const cadastrar = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const corpo = await lerObjetoJson(req);
    const funcionario = await service.cadastrarFuncionario(corpo, ator);
    return json({ funcionario }, 201);
  };
  const atualizar = async ({ req, params }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const funcionario = await service.atualizarFuncionario(id, corpo, ator);
    return json({ funcionario }, 200);
  };
  const alterarAtivo = async ({ req, params }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const funcionario = await service.alterarStatusAtivo(id, corpo, ator);
    return json({ funcionario }, 200);
  };
  return { listar, cadastrar, atualizar, alterarAtivo };
}
var handlersFuncionarios = criarHandlersFuncionarios();

// src/server/handlers/saude.ts
var saude = () => {
  const corpo = { status: "ok", hora: (/* @__PURE__ */ new Date()).toISOString() };
  return json(corpo);
};

// src/server/rotas.ts
var rotas = [
  { metodo: "GET", caminho: "/api/saude", handler: saude },
  { metodo: "POST", caminho: "/api/auth/login", handler: handlersAuth.login },
  { metodo: "POST", caminho: "/api/auth/logout", handler: handlersAuth.logout },
  { metodo: "POST", caminho: "/api/auth/refresh", handler: handlersAuth.refresh },
  { metodo: "GET", caminho: "/api/auth/me", handler: handlersAuth.me },
  { metodo: "GET", caminho: "/api/doadores", handler: handlersDoadores.listar },
  { metodo: "POST", caminho: "/api/doadores", handler: handlersDoadores.cadastrar },
  { metodo: "PATCH", caminho: "/api/doadores/:id", handler: handlersDoadores.atualizar },
  { metodo: "GET", caminho: "/api/doadores/:id/dados", handler: handlersDoadores.exportarDados },
  { metodo: "DELETE", caminho: "/api/doadores/:id/dados", handler: handlersDoadores.eliminarDados },
  { metodo: "GET", caminho: "/api/bolsas", handler: handlersBolsas.listar },
  { metodo: "POST", caminho: "/api/bolsas", handler: handlersBolsas.registrar },
  { metodo: "PATCH", caminho: "/api/bolsas/:id/baixar", handler: handlersBolsas.baixar },
  { metodo: "GET", caminho: "/api/estoque", handler: handlersEstoque.obterEstoque },
  { metodo: "GET", caminho: "/api/auditoria", handler: handlersAuditoria.listar },
  { metodo: "GET", caminho: "/api/funcionarios", handler: handlersFuncionarios.listar },
  { metodo: "POST", caminho: "/api/funcionarios", handler: handlersFuncionarios.cadastrar },
  { metodo: "PATCH", caminho: "/api/funcionarios/:id", handler: handlersFuncionarios.atualizar },
  {
    metodo: "PATCH",
    caminho: "/api/funcionarios/:id/ativo",
    handler: handlersFuncionarios.alterarAtivo
  },
  {
    metodo: "GET",
    caminho: "/api/configuracoes/limites",
    handler: handlersConfiguracoes.obterLimites
  },
  {
    metodo: "PUT",
    caminho: "/api/configuracoes/limites",
    handler: handlersConfiguracoes.atualizarLimites
  }
];

// src/server/node-server.ts
var LIMITE_CORPO_BYTES = 1048576;
var MIME_POR_EXTENSAO = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};
var CABECALHOS_SEGURANCA_ESTATICOS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};
function primeiroValorCabecalho(valor) {
  const bruto = Array.isArray(valor) ? valor[0] ?? "" : valor ?? "";
  return bruto.split(",")[0]?.trim() ?? "";
}
function construirUrlRequisicao(req) {
  const protoHeader = primeiroValorCabecalho(req.headers["x-forwarded-proto"]).toLowerCase();
  const proto = protoHeader === "https" || protoHeader === "http" ? protoHeader : "http";
  const host = primeiroValorCabecalho(req.headers["x-forwarded-host"]) || primeiroValorCabecalho(req.headers.host) || "localhost";
  const caminho = req.url ?? "/";
  return new URL(caminho, `${proto}://${host}`);
}
function converterHeaders(entrada) {
  const headers = new Headers();
  for (const [chave, valor] of Object.entries(entrada)) {
    if (valor === void 0) continue;
    if (Array.isArray(valor)) {
      for (const item of valor) {
        headers.append(chave, item);
      }
    } else {
      headers.set(chave, valor);
    }
  }
  return headers;
}
async function lerCorpoRequisicao(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > LIMITE_CORPO_BYTES) {
      throw new Error("CORPO_EXCEDE_LIMITE");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}
async function responderApi(req, res, url, rotear) {
  const metodo = (req.method ?? "GET").toUpperCase();
  let corpo;
  if (metodo !== "GET" && metodo !== "HEAD") {
    try {
      const buf = await lerCorpoRequisicao(req);
      if (buf.length > 0) {
        corpo = new Uint8Array(buf);
      }
    } catch (erro2) {
      if (erro2 instanceof Error && erro2.message === "CORPO_EXCEDE_LIMITE") {
        res.writeHead(413, {
          "Content-Type": "application/json; charset=utf-8",
          "X-Content-Type-Options": "nosniff"
        });
        res.end(
          JSON.stringify({
            erro: {
              codigo: "PAYLOAD_MUITO_GRANDE",
              mensagem: "Corpo da requisi\xE7\xE3o excede o limite."
            }
          })
        );
        return;
      }
      throw erro2;
    }
  }
  const headers = converterHeaders(req.headers);
  if (!headers.has("x-forwarded-for") && req.socket.remoteAddress) {
    headers.set("x-forwarded-for", req.socket.remoteAddress);
  }
  const init = {
    method: metodo,
    headers
  };
  if (corpo !== void 0) {
    init.body = new Blob([corpo]);
  }
  const webReq = new Request(url, init);
  const webRes = await rotear(webReq);
  res.statusCode = webRes.status;
  for (const [chave, valor] of webRes.headers.entries()) {
    if (chave.toLowerCase() === "set-cookie") continue;
    res.setHeader(chave, valor);
  }
  const cookies = webRes.headers.getSetCookie();
  if (cookies.length > 0) {
    res.setHeader("Set-Cookie", cookies);
  }
  if (metodo === "HEAD") {
    res.end();
    return;
  }
  const dados = Buffer.from(await webRes.arrayBuffer());
  res.end(dados);
}
function resolverCaminhoEstatico(diretorioPublico, pathname) {
  let decodificado;
  try {
    decodificado = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decodificado.includes("\0")) return null;
  const relativo = decodificado === "/" ? "/index.html" : decodificado;
  const raiz = path.resolve(diretorioPublico);
  const resolvido = path.resolve(raiz, `.${relativo}`);
  if (resolvido !== raiz && !resolvido.startsWith(`${raiz}${path.sep}`)) {
    return null;
  }
  return resolvido;
}
async function responderEstatico(req, res, url, diretorioPublico) {
  const metodo = (req.method ?? "GET").toUpperCase();
  if (metodo !== "GET" && metodo !== "HEAD") {
    res.writeHead(405, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": "text/plain; charset=utf-8",
      Allow: "GET, HEAD"
    });
    res.end("M\xE9todo n\xE3o permitido.");
    return;
  }
  const caminhoArquivo = resolverCaminhoEstatico(diretorioPublico, url.pathname);
  if (!caminhoArquivo) {
    res.writeHead(400, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": "text/plain; charset=utf-8"
    });
    res.end("Caminho inv\xE1lido.");
    return;
  }
  try {
    const info = await stat(caminhoArquivo);
    if (!info.isFile()) {
      res.writeHead(404, {
        ...CABECALHOS_SEGURANCA_ESTATICOS,
        "Content-Type": "text/plain; charset=utf-8"
      });
      res.end("Recurso n\xE3o encontrado.");
      return;
    }
    const ext = path.extname(caminhoArquivo).toLowerCase();
    const contentType = MIME_POR_EXTENSAO[ext] ?? "application/octet-stream";
    const cacheControl = url.pathname.startsWith("/fonts/") ? "public, max-age=31536000, immutable" : ext === ".html" ? "no-cache" : "public, max-age=300";
    const conteudo = await readFile(caminhoArquivo);
    res.writeHead(200, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": contentType,
      "Content-Length": String(conteudo.byteLength),
      "Cache-Control": cacheControl
    });
    if (metodo === "HEAD") {
      res.end();
      return;
    }
    res.end(conteudo);
  } catch {
    res.writeHead(404, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": "text/plain; charset=utf-8"
    });
    res.end("Recurso n\xE3o encontrado.");
  }
}
function criarServidorNode(opcoes = {}) {
  const diretorioPublico = opcoes.diretorioPublico ?? path.resolve(process.cwd(), "public");
  const rotear = opcoes.rotear ?? criarRoteador(rotas);
  return createServer((req, res) => {
    void (async () => {
      try {
        const url = construirUrlRequisicao(req);
        if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
          await responderApi(req, res, url, rotear);
        } else {
          await responderEstatico(req, res, url, diretorioPublico);
        }
      } catch (erro2) {
        console.error(
          "Erro inesperado no servidor HTTP:",
          erro2 instanceof Error ? erro2.name : "desconhecido"
        );
        if (!res.headersSent) {
          res.writeHead(500, {
            "Content-Type": "application/json; charset=utf-8",
            "X-Content-Type-Options": "nosniff"
          });
        }
        if (!res.writableEnded) {
          res.end(
            JSON.stringify({
              erro: { codigo: "erro_interno", mensagem: "N\xE3o foi poss\xEDvel concluir a opera\xE7\xE3o." }
            })
          );
        }
      }
    })();
  });
}
function ehExecucaoDireta() {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  return path.resolve(argv1) === path.resolve(fileURLToPath(import.meta.url));
}
if (ehExecucaoDireta()) {
  const host = process.env["HOST"] ?? "0.0.0.0";
  const portaEnv = Number(process.env["PORT"]);
  const porta = Number.isInteger(portaEnv) && portaEnv > 0 ? portaEnv : 3e3;
  const servidor = criarServidorNode();
  servidor.listen(porta, host, () => {
    console.log(`Hemovida ativo em http://${host}:${String(porta)}`);
  });
  const encerrar = () => {
    servidor.close(() => {
      process.exit(0);
    });
  };
  process.on("SIGTERM", encerrar);
  process.on("SIGINT", encerrar);
}
export {
  criarServidorNode
};
//# sourceMappingURL=server.mjs.map
