import {
  MOTIVOS_BAIXA,
  PERFIS_FUNCIONARIO,
  STATUS_BOLSA,
  TIPOS_SANGUINEOS,
  type MotivoBaixa,
  type PerfilFuncionario,
  type StatusBolsa,
  type TipoSanguineo,
} from "../shared/tipos.ts";

export function limparCpf(cpf: string): string {
  return cpf.replace(/\D/g, "");
}

export function validarCpf(cpfBruto: string): boolean {
  const cpf = limparCpf(cpfBruto);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digitos = cpf.split("").map(Number);
  let soma1 = 0;
  for (let i = 0; i < 9; i += 1) soma1 += (digitos[i] ?? 0) * (10 - i);
  const resto1 = (soma1 * 10) % 11;
  const dv1 = resto1 === 10 ? 0 : resto1;
  if (dv1 !== digitos[9]) return false;
  let soma2 = 0;
  for (let i = 0; i < 10; i += 1) soma2 += (digitos[i] ?? 0) * (11 - i);
  const resto2 = (soma2 * 10) % 11;
  const dv2 = resto2 === 10 ? 0 : resto2;
  return dv2 === digitos[10];
}

export function mascararCpf(cpfBruto: string): string {
  const cpf = limparCpf(cpfBruto);
  if (cpf.length !== 11) return "***.***.***-**";
  return "***." + cpf.slice(3, 6) + "." + cpf.slice(6, 9) + "-**";
}
export function ehTipoSanguineoValido(valor: unknown): valor is TipoSanguineo {
  return typeof valor === "string" && (TIPOS_SANGUINEOS as readonly string[]).includes(valor);
}
export function ehMotivoBaixaValido(valor: unknown): valor is MotivoBaixa {
  return typeof valor === "string" && (MOTIVOS_BAIXA as readonly string[]).includes(valor);
}
export function ehPerfilValido(valor: unknown): valor is PerfilFuncionario {
  return typeof valor === "string" && (PERFIS_FUNCIONARIO as readonly string[]).includes(valor);
}
export function ehStatusBolsaValido(valor: unknown): valor is StatusBolsa {
  return typeof valor === "string" && (STATUS_BOLSA as readonly string[]).includes(valor);
}
export function validarDataIso(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(valor + "T00:00:00Z");
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(valor);
}
export function formatarDataIso(data: Date): string {
  if (Number.isNaN(data.getTime()))
    throw new RangeError("Não é possível formatar uma data inválida.");
  return data.toISOString().slice(0, 10);
}
export function adicionarDiasIso(dataIso: string, dias: number): string {
  if (!validarDataIso(dataIso) || !Number.isInteger(dias)) {
    throw new RangeError("Data ou quantidade de dias inválida.");
  }
  const data = new Date(dataIso + "T00:00:00Z");
  data.setUTCDate(data.getUTCDate() + dias);
  return formatarDataIso(data);
}
