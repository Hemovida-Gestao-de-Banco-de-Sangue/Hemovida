import { describe, expect, it } from "vitest";
import { formatarContatoInput, validarContato } from "../src/web/a11y/index.ts";

describe("formatarContatoInput e validarContato", () => {
  it("formata telefone celular no padrão (DD) 9 XXXX-XXXX", () => {
    expect(formatarContatoInput("11")).toBe("11");
    expect(formatarContatoInput("119")).toBe("(11) 9");
    expect(formatarContatoInput("1198765")).toBe("(11) 9 8765");
    expect(formatarContatoInput("11987654321")).toBe("(11) 9 8765-4321");
    expect(formatarContatoInput("11987654321999")).toBe("(11) 9 8765-4321");
  });

  it("formata telefone fixo no padrão (DD) XXXX-XXXX", () => {
    expect(formatarContatoInput("1132224444")).toBe("(11) 3222-4444");
  });

  it("preserva e-mail livremente e limpa máscara ao transitar de números para e-mail", () => {
    expect(formatarContatoInput("ana.silva@hemovida.org")).toBe("ana.silva@hemovida.org");
    expect(formatarContatoInput("(12) 9 a")).toBe("129a");
    expect(formatarContatoInput("(12) 3@gmail.com")).toBe("123@gmail.com");
  });

  it("valida telefones (10 ou 11 dígitos) e e-mails corretamente", () => {
    expect(validarContato("(11) 9 8765-4321")).toBe(true);
    expect(validarContato("(11) 3222-4444")).toBe(true);
    expect(validarContato("doador@exemplo.org")).toBe(true);

    expect(validarContato("(11) 9 8765")).toBe(false);
    expect(validarContato("texto-invalido")).toBe(false);
    expect(validarContato("sem-dominio@")).toBe(false);
  });
});
