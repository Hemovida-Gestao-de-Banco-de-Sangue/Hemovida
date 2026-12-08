import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function luminanciaRelativa(hex: string): number {
  const limpo = hex.replace("#", "");
  const r = parseInt(limpo.slice(0, 2), 16) / 255;
  const g = parseInt(limpo.slice(2, 4), 16) / 255;
  const b = parseInt(limpo.slice(4, 6), 16) / 255;
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function razaoContraste(corA: string, corB: string): number {
  const l1 = luminanciaRelativa(corA);
  const l2 = luminanciaRelativa(corB);
  const clara = Math.max(l1, l2);
  const escura = Math.min(l1, l2);
  return (clara + 0.05) / (escura + 0.05);
}

function extrairTokens(blocoCss: string): Record<string, string> {
  const mapa: Record<string, string> = {};
  for (const match of blocoCss.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    const chave = match[1];
    const valor = match[2];
    if (chave && valor) mapa[chave] = valor.toLowerCase();
  }
  return mapa;
}

describe("conformidade WCAG 2.2 AA — contraste de tokens (public/css/tokens.css)", () => {
  const css = readFileSync(path.resolve(process.cwd(), "public/css/tokens.css"), "utf8");
  const [blocoClaro = "", blocoEscuro = ""] = css.split(':root[data-theme="dark"]');
  const claro = extrairTokens(blocoClaro);
  const escuro = extrairTokens(blocoEscuro);

  it("garante contraste >= 4.5:1 para todos os pares de texto no tema claro", () => {
    const pares: Array<[string, string]> = [
      [claro["--text-primary"] ?? "", claro["--surface-card"] ?? ""],
      [claro["--text-secondary"] ?? "", claro["--surface-card"] ?? ""],
      [claro["--text-secondary"] ?? "", claro["--surface-page"] ?? ""],
      [claro["--text-accent"] ?? "", claro["--surface-card"] ?? ""],
      [claro["--text-accent"] ?? "", claro["--surface-selected"] ?? ""],
      [claro["--action-primary-text"] ?? "", claro["--action-primary"] ?? ""],
      [claro["--action-primary-text"] ?? "", claro["--action-primary-hover"] ?? ""],
      [claro["--status-critical"] ?? "", claro["--status-critical-bg"] ?? ""],
      [claro["--status-warning"] ?? "", claro["--status-warning-bg"] ?? ""],
      [claro["--status-success"] ?? "", claro["--status-success-bg"] ?? ""],
      [claro["--status-info"] ?? "", claro["--status-info-bg"] ?? ""],
    ];

    for (const [fg, bg] of pares) {
      expect(razaoContraste(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      razaoContraste(claro["--action-focus"] ?? "", claro["--surface-card"] ?? ""),
    ).toBeGreaterThanOrEqual(3);
  });

  it("garante contraste >= 4.5:1 para todos os pares de texto no tema escuro", () => {
    const pares: Array<[string, string]> = [
      [escuro["--text-primary"] ?? "", escuro["--surface-card"] ?? ""],
      [escuro["--text-secondary"] ?? "", escuro["--surface-card"] ?? ""],
      [escuro["--text-secondary"] ?? "", escuro["--surface-page"] ?? ""],
      [escuro["--text-accent"] ?? "", escuro["--surface-card"] ?? ""],
      [escuro["--text-accent"] ?? "", escuro["--surface-selected"] ?? ""],
      [escuro["--action-primary-text"] ?? "", escuro["--action-primary"] ?? ""],
      [escuro["--action-primary-text"] ?? "", escuro["--action-primary-hover"] ?? ""],
      [escuro["--status-critical"] ?? "", escuro["--status-critical-bg"] ?? ""],
      [escuro["--status-warning"] ?? "", escuro["--status-warning-bg"] ?? ""],
      [escuro["--status-success"] ?? "", escuro["--status-success-bg"] ?? ""],
      [escuro["--status-info"] ?? "", escuro["--status-info-bg"] ?? ""],
    ];

    for (const [fg, bg] of pares) {
      expect(razaoContraste(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      razaoContraste(escuro["--action-focus"] ?? "", escuro["--surface-card"] ?? ""),
    ).toBeGreaterThanOrEqual(3);
  });
});
