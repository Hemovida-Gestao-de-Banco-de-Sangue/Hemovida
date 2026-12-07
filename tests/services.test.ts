import { beforeEach, describe, expect, it } from "vitest";
import { criarBolsaService } from "../src/server/services/bolsa-service.ts";
import { criarDoadorService } from "../src/server/services/doador-service.ts";
import { criarEstoqueService } from "../src/server/services/estoque-service.ts";
import { Funcionario } from "../src/domain/funcionario.ts";
import type { PerfilFuncionario } from "../src/shared/tipos.ts";
import type {
  AtualizarDoadorDB,
  BaixaBolsaDB,
  BolsaRegistroDB,
  DoadorRegistroDB,
  EventoAuditoria,
  NovaBolsaDB,
  NovoDoadorDB,
  RepositorioAuditoria,
  RepositorioBolsas,
  RepositorioDoadores,
} from "../src/server/services/portas.ts";

const AGORA = new Date("2026-12-05T12:00:00.000Z");

function criarRegistroDoador(id = 1): DoadorRegistroDB {
  return {
    id,
    nome: "Ana Beatriz Oliveira",
    cpf: "52998224725",
    contato: "ana@example.org",
    tipo_sanguineo: "O+",
    consentimento_lgpd: true,
    consentimento_em: AGORA.toISOString(),
    versao_termo: "1.0",
    anonimizado: false,
  };
}

function criarRegistroBolsa(overrides: Partial<BolsaRegistroDB> = {}): BolsaRegistroDB {
  return {
    id: 1,
    tipo: "O+",
    volume_ml: 450,
    status: "disponivel",
    doador_id: 1,
    data_coleta: "2026-12-01",
    validade: "2026-12-20",
    motivo_baixa: null,
    baixada_em: null,
    baixada_por: null,
    ...overrides,
  };
}

function criarFuncionario(perfil: PerfilFuncionario, id = 7): Funcionario {
  return new Funcionario({
    id,
    nome: "Funcionário de Teste",
    cpf: "52998224725",
    contato: "teste@example.org",
    perfil,
    ativo: true,
    authUserId: "auth-" + String(id),
  });
}
class MemoriaDoadores implements RepositorioDoadores {
  public registros: DoadorRegistroDB[];
  private proximoId = 1;

  public constructor(registros: DoadorRegistroDB[] = []) {
    this.registros = registros;
    this.proximoId = Math.max(0, ...registros.map((r) => r.id)) + 1;
  }

  public async listar(): Promise<DoadorRegistroDB[]> {
    await Promise.resolve();
    return this.registros.map((r) => ({ ...r }));
  }

  public async buscarPorId(id: number): Promise<DoadorRegistroDB | null> {
    await Promise.resolve();
    return this.registros.find((r) => r.id === id) ?? null;
  }

  public async inserir(doador: NovoDoadorDB): Promise<DoadorRegistroDB> {
    await Promise.resolve();
    const salvo: DoadorRegistroDB = { ...doador, id: this.proximoId++, anonimizado: false };
    this.registros.push(salvo);
    return salvo;
  }

  public async atualizar(id: number, dados: AtualizarDoadorDB): Promise<DoadorRegistroDB | null> {
    await Promise.resolve();
    const index = this.registros.findIndex((r) => r.id === id);
    if (index < 0) return null;
    const atual = this.registros[index];
    if (!atual) return null;
    const atualizado: DoadorRegistroDB = { ...atual, ...dados };
    this.registros[index] = atualizado;
    return atualizado;
  }

  public async anonimizar(id: number): Promise<boolean> {
    await Promise.resolve();
    const index = this.registros.findIndex((r) => r.id === id);
    if (index < 0) return false;
    const atual = this.registros[index];
    if (!atual) return false;
    this.registros[index] = {
      ...atual,
      nome: "Titular anonimizado",
      cpf: "",
      contato: "anonimizado",
      anonimizado: true,
    };
    return true;
  }
}

class MemoriaBolsas implements RepositorioBolsas {
  public registros: BolsaRegistroDB[];
  private proximoId = 1;

  public constructor(registros: BolsaRegistroDB[] = []) {
    this.registros = registros;
    this.proximoId = Math.max(0, ...registros.map((r) => r.id)) + 1;
  }

  public async listar(): Promise<BolsaRegistroDB[]> {
    await Promise.resolve();
    return this.registros.map((r) => ({ ...r }));
  }

  public async listarPorDoador(doadorId: number): Promise<BolsaRegistroDB[]> {
    await Promise.resolve();
    return this.registros.filter((r) => r.doador_id === doadorId).map((r) => ({ ...r }));
  }

  public async buscarPorId(id: number): Promise<BolsaRegistroDB | null> {
    await Promise.resolve();
    return this.registros.find((r) => r.id === id) ?? null;
  }

  public async inserir(bolsa: NovaBolsaDB): Promise<BolsaRegistroDB> {
    await Promise.resolve();
    const salva: BolsaRegistroDB = {
      ...bolsa,
      id: this.proximoId++,
      motivo_baixa: null,
      baixada_em: null,
      baixada_por: null,
    };
    this.registros.push(salva);
    return salva;
  }

  public async baixarSeDisponivel(
    id: number,
    baixa: BaixaBolsaDB,
  ): Promise<BolsaRegistroDB | null> {
    await Promise.resolve();
    const index = this.registros.findIndex((r) => r.id === id && r.status === "disponivel");
    if (index < 0) return null;
    const atual = this.registros[index];
    if (!atual) return null;
    const atualizada = { ...atual, ...baixa };
    this.registros[index] = atualizada;
    return atualizada;
  }
}

class MemoriaAuditoria implements RepositorioAuditoria {
  public readonly eventos: EventoAuditoria[] = [];

  public async registrar(evento: EventoAuditoria): Promise<void> {
    await Promise.resolve();
    this.eventos.push(evento);
  }
}

describe("services do Hemovida com adaptadores em memória", () => {
  let doadores: MemoriaDoadores;
  let bolsas: MemoriaBolsas;
  let auditoria: MemoriaAuditoria;

  beforeEach(() => {
    doadores = new MemoriaDoadores([criarRegistroDoador()]);
    bolsas = new MemoriaBolsas();
    auditoria = new MemoriaAuditoria();
  });

  it("cadastra e lista doador com CPF mascarado e eventos de auditoria", async () => {
    const service = criarDoadorService({ doadores, bolsas, auditoria });
    const admin = criarFuncionario("admin");
    const cadastrado = await service.cadastrarDoador(
      {
        nome: "  Carlos Silva ",
        cpf: "529.982.247-25",
        contato: "carlos@example.org",
        tipoSanguineo: "A+",
        consentimentoLgpd: true,
      },
      admin,
    );
    const lista = await service.listarDoadores(admin);

    expect(cadastrado.cpfMascarado).toBe("***.982.247-**");
    expect(cadastrado).not.toHaveProperty("cpf");
    expect(lista).toHaveLength(2);
    expect(auditoria.eventos.map((e) => e.acao)).toEqual(["CADASTRO_DOADOR", "LEITURA_DOADORES"]);
  });

  it("rejeita cadastro sem consentimento e bloqueia perfil sem permissão", async () => {
    const service = criarDoadorService({ doadores, bolsas, auditoria });
    const coletor = criarFuncionario("coletor");
    await expect(
      service.cadastrarDoador(
        {
          nome: "Carlos Silva",
          cpf: "52998224725",
          contato: "carlos@example.org",
          tipoSanguineo: "A+",
          consentimentoLgpd: false,
        },
        coletor,
      ),
    ).rejects.toMatchObject({ status: 400, codigo: "CONSENTIMENTO_LGPD_OBRIGATORIO" });
    await expect(service.exportarDadosDoador(1, coletor)).rejects.toMatchObject({
      status: 403,
      codigo: "ACESSO_NEGADO",
    });
    expect(doadores.registros).toHaveLength(1);
    expect(auditoria.eventos).toHaveLength(0);
  });

  it("não derruba listagem de doadores quando há CPF legado no banco, mas bloqueia CPF inválido no cadastro", async () => {
    doadores.registros.push({
      ...criarRegistroDoador(2),
      cpf: "40562987024",
    });
    const service = criarDoadorService({ doadores, bolsas, auditoria });
    const admin = criarFuncionario("admin");

    const lista = await service.listarDoadores(admin);
    expect(lista).toHaveLength(2);
    expect(lista[1]?.cpfMascarado).toBe("***.629.870-**");

    await expect(
      service.cadastrarDoador(
        {
          nome: "Teste Inválido",
          cpf: "40562987024",
          contato: "teste@example.org",
          tipoSanguineo: "O+",
          consentimentoLgpd: true,
        },
        admin,
      ),
    ).rejects.toMatchObject({ status: 400, codigo: "CPF_INVALIDO" });
  });

  it("anonimiza dados identificáveis antes de devolver a lista", async () => {
    const service = criarDoadorService({ doadores, bolsas, auditoria });
    const admin = criarFuncionario("admin");
    await service.eliminarDadosDoador(1, admin);
    const lista = await service.listarDoadores(admin);

    expect(lista[0]?.cpfMascarado).toBe("***.***.***-**");
    expect(lista[0]?.contato).toBe("anonimizado");
    expect(lista[0]).not.toHaveProperty("cpf");
    expect(auditoria.eventos.map((e) => e.acao)).toEqual([
      "LGPD_ANONIMIZACAO_TITULAR",
      "LEITURA_DOADORES",
    ]);
  });
  it("registra bolsa com datas padrão e agrupa estoque por tipo", async () => {
    const bolsaService = criarBolsaService({ bolsas, doadores, auditoria, agora: () => AGORA });
    const estoqueService = criarEstoqueService({ bolsas, agora: () => AGORA });
    const coletor = criarFuncionario("coletor");
    const salva = await bolsaService.registrarBolsa({ doadorId: 1, volumeMl: 450 }, coletor);
    const estoque = await estoqueService.obterPainelEstoque(coletor);

    expect(salva.dataColeta).toBe("2026-12-05");
    expect(salva.validade).toBe("2027-01-09");
    expect(salva.status).toBe("disponivel");
    expect(estoque.totalBolsasDisponiveis).toBe(1);
    expect(estoque.volumeTotalMl).toBe(450);
    expect(estoque.itens.find((i) => i.tipo === "O+")?.quantidadeDisponivel).toBe(1);
    expect(auditoria.eventos[0]?.acao).toBe("REGISTRO_BOLSA");
  });

  it("rejeita data de coleta impossível sem gravar a bolsa", async () => {
    const service = criarBolsaService({ bolsas, doadores, auditoria, agora: () => AGORA });
    await expect(
      service.registrarBolsa(
        { doadorId: 1, volumeMl: 450, dataColeta: "2026-02-30" },
        criarFuncionario("coletor"),
      ),
    ).rejects.toMatchObject({ status: 400, codigo: "DATA_INVALIDA" });
    expect(bolsas.registros).toHaveLength(0);
  });
  it("não aceita tipo sanguíneo divergente do cadastro do doador", async () => {
    const service = criarBolsaService({ bolsas, doadores, auditoria, agora: () => AGORA });
    await expect(
      service.registrarBolsa(
        { doadorId: 1, tipo: "A+", volumeMl: 450 },
        criarFuncionario("coletor"),
      ),
    ).rejects.toMatchObject({ status: 400, codigo: "TIPO_SANGUINEO_DIVERGENTE" });
    expect(bolsas.registros).toHaveLength(0);
  });

  it("bloqueia cirurgia de bolsa vencida antes de pedir a baixa ao repositório", async () => {
    bolsas = new MemoriaBolsas([criarRegistroBolsa({ validade: "2026-12-04" })]);
    const service = criarBolsaService({ bolsas, doadores, auditoria, agora: () => AGORA });

    await expect(
      service.baixarBolsa(1, { motivo: "cirurgia" }, criarFuncionario("admin")),
    ).rejects.toMatchObject({ status: 422, codigo: "BOLSA_VENCIDA_CIRURGIA" });
    expect(bolsas.registros[0]?.status).toBe("disponivel");
  });

  it("faz descarte de bolsa vencida e registra o funcionário responsável", async () => {
    bolsas = new MemoriaBolsas([criarRegistroBolsa({ validade: "2026-12-04" })]);
    const service = criarBolsaService({ bolsas, doadores, auditoria, agora: () => AGORA });
    const resultado = await service.baixarBolsa(
      1,
      { motivo: "descarte_vencimento" },
      criarFuncionario("estoquista", 9),
    );

    expect(resultado.status).toBe("descartada");
    expect(resultado.baixadaPor).toBe(9);
    expect(auditoria.eventos[0]?.acao).toBe("BAIXA_BOLSA_DESCARTE_VENCIMENTO");
  });

  it("permite admin retificar doador sem bolsas e bloqueia troca de tipagem quando há bolsas vinculadas", async () => {
    const service = criarDoadorService({ doadores, bolsas, auditoria });
    const admin = criarFuncionario("admin");
    const coletor = criarFuncionario("coletor");

    await expect(
      service.atualizarDoador(1, { nome: "Outro Nome", contato: "(11) 9 8888-7777" }, coletor),
    ).rejects.toMatchObject({ status: 403, codigo: "ACESSO_NEGADO" });

    const semBolsa = await service.atualizarDoador(
      1,
      { nome: "Ana Beatriz Silva", contato: "(11) 9 8888-7777", tipoSanguineo: "A+" },
      admin,
    );
    expect(semBolsa.nome).toBe("Ana Beatriz Silva");
    expect(semBolsa.contato).toBe("(11) 9 8888-7777");
    expect(semBolsa.tipoSanguineo).toBe("A+");
    expect(auditoria.eventos.at(-1)?.acao).toBe("ATUALIZACAO_DOADOR");

    bolsas.registros.push(criarRegistroBolsa({ doador_id: 1, tipo: "A+" }));
    await expect(
      service.atualizarDoador(
        1,
        { nome: "Ana Beatriz Silva", contato: "(11) 9 8888-7777", tipoSanguineo: "O-" },
        admin,
      ),
    ).rejects.toMatchObject({ status: 409, codigo: "TIPO_SANGUINEO_BLOQUEADO_COM_BOLSAS" });

    // Ainda permite atualizar nome e contato mantendo o mesmo tipo sanguíneo
    const atualizadoComBolsa = await service.atualizarDoador(
      1,
      { nome: "Ana Beatriz M. Silva", contato: "(11) 9 7777-6666", tipoSanguineo: "A+" },
      admin,
    );
    expect(atualizadoComBolsa.nome).toBe("Ana Beatriz M. Silva");

    await service.eliminarDadosDoador(1, admin);
    await expect(
      service.atualizarDoador(1, { nome: "Tentativa", contato: "(11) 9 7777-6666" }, admin),
    ).rejects.toMatchObject({ status: 409, codigo: "DOADOR_ANONIMIZADO" });
  });
});
