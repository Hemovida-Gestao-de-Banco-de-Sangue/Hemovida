import { describe, expect, it } from "vitest";
import { BolsaSangue } from "../src/domain/bolsa-sangue.ts";
import { Doador } from "../src/domain/doador.ts";
import { Funcionario } from "../src/domain/funcionario.ts";
import { limparCpf, validarCpf, validarDataIso } from "../src/domain/validadores.ts";

describe("validadores de domínio", () => {
  it("limpa e valida CPF com dígitos verificadores", () => {
    expect(limparCpf("529.982.247-25")).toBe("52998224725");
    expect(validarCpf("529.982.247-25")).toBe(true);
    expect(validarCpf("111.111.111-11")).toBe(false);
    expect(validarCpf("123.456.789-09")).toBe(true);
  });

  it("rejeita datas impossíveis e aceita datas ISO reais", () => {
    expect(validarDataIso("2026-02-29")).toBe(false);
    expect(validarDataIso("2026-12-05")).toBe(true);
  });
});

describe("Pessoa, Doador e Funcionario", () => {
  it("cria doador válido, normaliza nome e mascara CPF no DTO público", () => {
    const doador = new Doador({
      id: 1,
      nome: " Ana Beatriz Oliveira ",
      cpf: "529.982.247-25",
      contato: "(11) 99999-0001",
      tipoSanguineo: "O-",
      consentimentoLgpd: true,
    });
    const dto = doador.toPublicDTO();

    expect(doador.nome).toBe("Ana Beatriz Oliveira");
    expect(doador.cpf).toBe("52998224725");
    expect(dto.cpfMascarado).toBe("***.982.247-**");
    expect(dto.consentimentoLgpd).toBe(true);
    expect(dto).not.toHaveProperty("cpf");
  });

  it("não cria doador sem consentimento LGPD", () => {
    expect(
      () =>
        new Doador({
          id: 2,
          nome: "Carlos Silva",
          cpf: "52998224725",
          contato: "carlos@example.org",
          tipoSanguineo: "A+",
          consentimentoLgpd: false,
        }),
    ).toThrow(/consentimento/i);
  });

  it("valida permissões por perfil e bloqueia funcionário inativo", () => {
    const coletor = new Funcionario({
      id: 3,
      nome: "Carlos Coletor",
      cpf: "52998224725",
      contato: "coletor@example.org",
      perfil: "coletor",
      ativo: true,
      authUserId: "auth-coletor",
    });
    const inativo = new Funcionario({
      id: 4,
      nome: "Ana Estoquista",
      cpf: "52998224725",
      contato: "estoque@example.org",
      perfil: "estoquista",
      ativo: false,
      authUserId: "auth-estoquista",
    });

    expect(coletor.podeExecutar("doadores:cadastrar")).toBe(true);
    expect(coletor.podeExecutar("bolsas:baixar")).toBe(false);
    expect(coletor.podeExecutar("auditoria:listar")).toBe(false);
    expect(inativo.podeExecutar("estoque:visualizar")).toBe(false);

    const gestor = new Funcionario({
      id: 5,
      nome: "Helena Gestora",
      cpf: "52998224725",
      contato: "gestor@example.org",
      perfil: "gestor",
      ativo: true,
      authUserId: "auth-gestor",
    });
    expect(gestor.podeExecutar("doadores:listar")).toBe(true);
    expect(gestor.podeExecutar("doadores:cadastrar")).toBe(true);
    expect(gestor.podeExecutar("doadores:editar")).toBe(true);
    expect(gestor.podeExecutar("doadores:lgpd")).toBe(true);
    expect(gestor.podeExecutar("bolsas:listar")).toBe(true);
    expect(gestor.podeExecutar("bolsas:registrar")).toBe(true);
    expect(gestor.podeExecutar("bolsas:baixar")).toBe(true);
    expect(gestor.podeExecutar("estoque:visualizar")).toBe(true);
    expect(gestor.podeExecutar("auditoria:listar")).toBe(true);
    expect(gestor.podeExecutar("funcionarios:gerenciar")).toBe(false);
    expect(gestor.podeExecutar("configuracoes:gerenciar")).toBe(false);

    const admin = new Funcionario({
      id: 6,
      nome: "Marina Admin",
      cpf: "52998224725",
      contato: "admin@example.org",
      perfil: "admin",
      ativo: true,
      authUserId: "auth-admin",
    });
    expect(admin.podeExecutar("auditoria:listar")).toBe(true);
    expect(admin.podeExecutar("funcionarios:gerenciar")).toBe(true);
    expect(admin.podeExecutar("configuracoes:gerenciar")).toBe(true);
  });
});

describe("BolsaSangue", () => {
  const referencia = new Date("2026-12-05T12:00:00.000Z");

  function criarBolsa(overrides: Partial<ConstructorParameters<typeof BolsaSangue>[0]> = {}) {
    return new BolsaSangue({
      id: 10,
      tipo: "O+",
      volumeMl: 450,
      status: "disponivel",
      doadorId: 1,
      dataColeta: "2026-12-01",
      validade: "2026-12-20",
      ...overrides,
    });
  }

  it("permite baixa para cirurgia enquanto a bolsa está válida", () => {
    const bolsa = criarBolsa();
    bolsa.baixar("cirurgia", 3, referencia);
    expect(bolsa.status).toBe("utilizada");
    expect(bolsa.motivoBaixa).toBe("cirurgia");
    expect(bolsa.baixadaPor).toBe(3);
    expect(bolsa.baixadaEm).toBe(referencia.toISOString());
  });

  it("impede baixa cirúrgica de bolsa vencida", () => {
    const bolsa = criarBolsa({ validade: "2026-12-04" });
    expect(bolsa.estaVencida(referencia)).toBe(true);
    expect(() => {
      bolsa.baixar("cirurgia", 3, referencia);
    }).toThrow(/vencida/i);
  });

  it("permite descarte de bolsa vencida e impede segunda baixa", () => {
    const bolsa = criarBolsa({ validade: "2026-12-04" });
    bolsa.baixar("descarte_vencimento", 3, referencia);
    expect(bolsa.status).toBe("descartada");
    expect(bolsa.motivoBaixa).toBe("descarte_vencimento");
    expect(() => {
      bolsa.baixar("descarte_inaptidao", 3, referencia);
    }).toThrow(/já foi baixada/i);
  });

  it("marca bolsa disponível que vence em até cinco dias", () => {
    const bolsa = criarBolsa({ validade: "2026-12-10" });
    expect(bolsa.diasParaVencer(referencia)).toBe(5);
    expect(bolsa.estaProximaVencimento(referencia)).toBe(true);
    expect(bolsa.toDTO(referencia).proximaVencimento).toBe(true);
  });

  it("rejeita volume e validade inválidos e respeita limite configurável de volume e alerta", () => {
    expect(() => criarBolsa({ volumeMl: 0 })).toThrow(/volume/i);
    expect(() => criarBolsa({ validade: "2026-02-30" })).toThrow(/data/i);
    expect(() => criarBolsa({ dataColeta: "2026-12-20", validade: "2026-12-19" })).toThrow(
      /anterior/i,
    );
    const bolsaAmpliada = criarBolsa({
      volumeMl: 750,
      volumeMaximoPermitido: 800,
      validade: "2026-12-15",
    });
    expect(bolsaAmpliada.volumeMl).toBe(750);
    expect(bolsaAmpliada.estaProximaVencimento(referencia, 5)).toBe(false);
    expect(bolsaAmpliada.estaProximaVencimento(referencia, 10)).toBe(true);
  });
});
