import { describe, expect, it } from "vitest";
import {
  cifrarCpf,
  decifrarCpf,
  ehValorCpfAnonimizado,
  gerarHashCpf,
  marcadorCpfAnonimizado,
} from "../../src/server/lib/criptografia-cpf.ts";

describe("Criptografia de campo (AES-256-GCM) e hash determinístico (HMAC-SHA256) de CPF", () => {
  it("cifra o CPF sem expor dígitos em claro, com IV aleatório, e decifra exatamente", () => {
    const cpf = "529.982.247-25";
    const c1 = cifrarCpf(cpf);
    const c2 = cifrarCpf(cpf);

    expect(c1).toMatch(/^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(c1).not.toBe(c2); // IV aleatório por gravação
    expect(c1).not.toContain("52998224725");

    expect(decifrarCpf(c1)).toBe("52998224725");
    expect(decifrarCpf(c2)).toBe("52998224725");
  });

  it("detecta adulteração do ciphertext ou da tag de autenticação (GCM)", () => {
    const cifrado = cifrarCpf("12345678909");
    const ultimoChar = cifrado.at(-1) === "A" ? "B" : "A";
    const adulterado = `${cifrado.slice(0, -1)}${ultimoChar}`;

    expect(() => decifrarCpf(adulterado)).toThrow();
  });

  it("lê registros legados em texto claro e marcadores de anonimização retrocompatíveis", () => {
    expect(decifrarCpf("52998224725")).toBe("52998224725");
    expect(ehValorCpfAnonimizado(marcadorCpfAnonimizado(42))).toBe(true);
    expect(ehValorCpfAnonimizado("00000000042")).toBe(true);
    expect(decifrarCpf(marcadorCpfAnonimizado(42))).toBe("00000000000");
  });

  it("gera hash determinístico de 64 hexadecimais independente da máscara", () => {
    const h1 = gerarHashCpf("52998224725");
    const h2 = gerarHashCpf("529.982.247-25");
    const hOutro = gerarHashCpf("12345678909");

    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(hOutro);
    expect(h1).not.toContain("52998224725");
  });
});
