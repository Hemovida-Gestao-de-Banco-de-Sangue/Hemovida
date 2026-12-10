import { describe, expect, it } from "vitest";
import {
  construirResumoCriacao,
  construirResumoMudancas,
  MARCADOR_OMITIDO_LGPD,
} from "../../src/server/services/auditoria-diff.ts";

describe("Auditoria estruturada (resumo de mudanças sem dados pessoais)", () => {
  it("registra antes/depois para campos operacionais e omite dados pessoais (LGPD)", () => {
    const resumo = construirResumoMudancas(
      {
        nome: "Maria Clara Silva",
        contato: "(11) 99999-0000",
        tipoSanguineo: "A+",
      },
      {
        nome: "Maria Clara Oliveira",
        contato: "(11) 99999-0000", // não mudou
        tipoSanguineo: "O+",
      },
    );

    expect(resumo.camposAlterados).toEqual(["nome", "tipoSanguineo"]);
    expect(resumo.antes).toEqual({
      nome: MARCADOR_OMITIDO_LGPD,
      tipoSanguineo: "A+",
    });
    expect(resumo.depois).toEqual({
      nome: MARCADOR_OMITIDO_LGPD,
      tipoSanguineo: "O+",
    });
    const serializado = JSON.stringify(resumo);
    expect(serializado).not.toContain("Maria");
    expect(serializado).not.toContain("99999");
  });

  it("compara objetos aninhados (como minimosPorTipo) e retorna vazio quando nada mudou", () => {
    const igual = construirResumoMudancas(
      { volumeMinimoMl: 100, minimosPorTipo: { "A+": 2, "O-": 5 } },
      { volumeMinimoMl: 100, minimosPorTipo: { "A+": 2, "O-": 5 } },
    );
    expect(igual).toEqual({ camposAlterados: [] });

    const alterado = construirResumoMudancas(
      { volumeMinimoMl: 100, minimosPorTipo: { "A+": 2, "O-": 5 } },
      { volumeMinimoMl: 150, minimosPorTipo: { "A+": 2, "O-": 10 } },
    );
    expect(alterado.camposAlterados).toEqual(["volumeMinimoMl", "minimosPorTipo"]);
    expect(alterado.antes).toEqual({
      volumeMinimoMl: 100,
      minimosPorTipo: { "A+": 2, "O-": 5 },
    });
    expect(alterado.depois).toEqual({
      volumeMinimoMl: 150,
      minimosPorTipo: { "A+": 2, "O-": 10 },
    });
  });

  it("sanitiza dados pessoais em resumos de criação", () => {
    const resumo = construirResumoCriacao({
      cpf: "52998224725",
      perfil: "coletor",
      ativo: true,
    });
    expect(resumo).toEqual({
      camposAlterados: ["cpf", "perfil", "ativo"],
      depois: {
        cpf: MARCADOR_OMITIDO_LGPD,
        perfil: "coletor",
        ativo: true,
      },
    });
  });
});
