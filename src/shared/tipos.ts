/**
 * DONO: P1 (fundação) — alterações por pull request com revisão do dono.
 * Tipos, enums e DTOs usados por frontend E backend. Sem dependências de DOM ou Node.
 */

export const TIPOS_SANGUINEOS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type TipoSanguineo = (typeof TIPOS_SANGUINEOS)[number];

export const PERFIS_FUNCIONARIO = ["admin", "coletor", "estoquista"] as const;
export type PerfilFuncionario = (typeof PERFIS_FUNCIONARIO)[number];

export const STATUS_BOLSA = ["disponivel", "utilizada", "descartada"] as const;
export type StatusBolsa = (typeof STATUS_BOLSA)[number];

export const MOTIVOS_BAIXA = ["cirurgia", "descarte_vencimento", "descarte_inaptidao"] as const;
export type MotivoBaixa = (typeof MOTIVOS_BAIXA)[number];

/** Formato único de erro da API: código, mensagem curta, sem detalhes internos. */
export interface ErroApi {
  erro: { codigo: string; mensagem: string };
}

export interface RespostaSaude {
  status: "ok";
  hora: string;
}
