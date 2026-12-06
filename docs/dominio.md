# Domínio, regras e services

## Modelo de domínio

```mermaid
classDiagram
    Pessoa <|-- Doador
    Pessoa <|-- Funcionario
    Doador "1" --> "0..*" BolsaSangue : origina
    class Pessoa {
      -id
      -nome
      -cpf
      -contato
    }
    class Doador {
      -tipoSanguineo
      -consentimentoLgpd
      -consentimentoEm
      -versaoTermo
      +toPublicDTO()
    }
    class Funcionario {
      -perfil
      -ativo
      -authUserId
      +podeExecutar(acao)
    }
    class BolsaSangue {
      -status
      -volumeMl
      -validade
      -motivoBaixa
      -baixadaEm
      -baixadaPor
      +diasParaVencer()
      +estaVencida()
      +estaProximaVencimento()
      +baixar(motivo, funcionarioId)
    }
```

`Pessoa` concentra os campos e a validação de CPF. `Doador` e `Funcionario` herdam seus dados; os campos são privados e acessados por getters. O DTO público do doador contém apenas o CPF mascarado.

`Doador` só pode ser criado com consentimento LGPD expresso. `Funcionario.podeExecutar` consulta a matriz de permissões e nega qualquer ação de funcionário inativo.

`BolsaSangue` mantém o estado em atributos privados. A baixa só ocorre pelo método `baixar`: uma bolsa que já saiu do estado disponível não pode ser baixada novamente, e uma bolsa vencida não pode ser usada em cirurgia. Descartes por vencimento e inaptidão deixam a bolsa no estado descartada.

## Services e persistência

Os services verificam permissões, validam payloads, aplicam as entidades, registram auditoria e devolvem DTOs. Eles recebem repositórios por interfaces em `src/server/services/portas.ts`, sem importar o cliente Supabase.

A base recebida ainda tem `src/server/repositories/index.ts` como stub do P2. Portanto, os contratos dos repositórios estão prontos e cobertos com adaptadores em memória; o P2 ainda precisa ligar esses contratos ao Supabase. A baixa exige atualização atômica condicionada a `status = disponivel`, para impedir duas baixas concorrentes.

A leitura de um cadastro anonimizado não devolve CPF nem contato identificável. A operação de exportação LGPD exige perfil administrador e gera evento de auditoria.

## Parâmetros do guia

O volume máximo de 600 mL, prazo padrão de 35 dias e alerta de vencimento em 5 dias foram transcritos do guia fornecido para este projeto. São valores demonstrativos e precisam de validação clínica antes de uso operacional.

## Verificações

Executadas em 5 de dezembro de 2026:

- npm test passou: 4 arquivos, 25 testes.
- `npm run typecheck`: passou.

Os testes dos services usam repositórios em memória e verificam o contrato entre service, domínio, permissões e auditoria; não exercitam uma conexão Supabase real.
