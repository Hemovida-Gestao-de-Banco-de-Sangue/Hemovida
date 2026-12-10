/**
 * DONO: P3 / P1 (auditoria estruturada com minimização LGPD).
 * Constrói resumos estruturados de antes/depois para a tabela `auditoria`,
 * omitindo valores literais de dados pessoais (nome, CPF, contato, e-mail).
 */
import type { ResumoMudancasAuditoria } from "../../shared/tipos.ts";

export const MARCADOR_OMITIDO_LGPD = "[OMITIDO_LGPD]";

const CAMPOS_PESSOAIS_PADRAO = new Set(["nome", "contato", "cpf", "email", "senha"]);

function valoresIguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => valoresIguais(item, b[idx]));
  }
  const regA = a as Record<string, unknown>;
  const regB = b as Record<string, unknown>;
  const chavesA = Object.keys(regA);
  const chavesB = Object.keys(regB);
  if (chavesA.length !== chavesB.length) return false;
  return chavesA.every(
    (k) => Object.prototype.hasOwnProperty.call(regB, k) && valoresIguais(regA[k], regB[k]),
  );
}

function sanitizarValor(
  campo: string,
  valor: unknown,
  camposSensiveis: ReadonlySet<string>,
): unknown {
  if (camposSensiveis.has(campo)) {
    return valor === null || valor === undefined ? null : MARCADOR_OMITIDO_LGPD;
  }
  if (valor !== null && typeof valor === "object" && !Array.isArray(valor)) {
    const copia: Record<string, unknown> = {};
    for (const [subChave, subValor] of Object.entries(valor as Record<string, unknown>)) {
      copia[subChave] = sanitizarValor(subChave, subValor, camposSensiveis);
    }
    return copia;
  }
  return valor;
}

/**
 * Compara `antes` e `depois` e retorna apenas os campos alterados com estado anterior e posterior.
 * Campos listados em `camposSensiveis` têm seu conteúdo substituído por `"[OMITIDO_LGPD]"`.
 */
export function construirResumoMudancas(
  antes: Record<string, unknown>,
  depois: Record<string, unknown>,
  camposSensiveis: ReadonlySet<string> = CAMPOS_PESSOAIS_PADRAO,
): ResumoMudancasAuditoria {
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  const camposAlterados: string[] = [];
  const estadoAntes: Record<string, unknown> = {};
  const estadoDepois: Record<string, unknown> = {};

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

/** Constrói resumo estruturado para eventos de criação (sem estado anterior). */
export function construirResumoCriacao(
  dados: Record<string, unknown>,
  camposSensiveis: ReadonlySet<string> = CAMPOS_PESSOAIS_PADRAO,
): ResumoMudancasAuditoria {
  const camposAlterados = Object.keys(dados);
  const depois: Record<string, unknown> = {};
  for (const campo of camposAlterados) {
    depois[campo] = sanitizarValor(campo, dados[campo], camposSensiveis);
  }
  return { camposAlterados, depois };
}
