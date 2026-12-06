/** Erro de regra de negócio sem dependência de HTTP, Netlify ou banco de dados. */
export class ErroDominio extends Error {
  public constructor(
    public readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ErroDominio";
  }
}
