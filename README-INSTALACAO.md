# Kit do Prospector para Claude Code

Este pacote contém instruções de projeto e quatro skills personalizadas para orientar o Claude Code com foco em qualidade, velocidade, consistência e economia de tokens.

## Conteúdo

- `CLAUDE.md` — instruções curtas e persistentes do projeto.
- `PROMPT-INICIAL-CLAUDE.md` — prompt completo para iniciar a auditoria do projeto baixado do Lovable.
- `.claude/skills/prospector-saas/SKILL.md` — requisitos e decisões específicas do Prospector.
- `.claude/skills/token-efficient-engineering/SKILL.md` — fluxo para reduzir contexto, chamadas redundantes e saídas desnecessárias sem reduzir qualidade.
- `.claude/skills/codebase-audit/SKILL.md` — auditoria de código somente leitura.
- `.claude/skills/premium-saas-design/SKILL.md` — padrões para UX/UI profissional e original.

## Instalação no projeto (recomendado)

1. Faça uma cópia de segurança da pasta original do projeto.
2. Extraia o ZIP do kit **na raiz do projeto**, na mesma pasta onde está `package.json`.
3. Confirme que a estrutura ficou assim:

```text
seu-prospector/
├── package.json
├── src/
├── public/
├── CLAUDE.md
└── .claude/
    └── skills/
        ├── prospector-saas/SKILL.md
        ├── token-efficient-engineering/SKILL.md
        ├── codebase-audit/SKILL.md
        └── premium-saas-design/SKILL.md
```

4. Se já existir um `CLAUDE.md`, **não o sobrescreva**. Compare e incorpore manualmente as instruções deste kit, preservando as orientações anteriores.
5. Se já existir `.claude/skills`, mescle as pastas; não substitua skills que você já utiliza.
6. Abra o Claude Code na raiz do projeto.
7. Envie o conteúdo de `PROMPT-INICIAL-CLAUDE.md` como primeira mensagem.
8. O primeiro trabalho deve ser somente leitura: auditoria, inventário e plano. Não autorize alterações até revisar o relatório.

## Instalar apenas a skill de economia em todos os projetos

A skill `token-efficient-engineering` pode ser instalada no nível pessoal do Claude Code para ser reconhecida em outros projetos:

- Pasta pessoal no Windows: `%USERPROFILE%\.claude\skills\token-efficient-engineering\SKILL.md`
- Pasta do projeto atual: `<raiz-do-projeto>\.claude\skills\token-efficient-engineering\SKILL.md`

Para uso apenas neste Prospector, prefira a pasta do projeto.

## Como ativar

As skills podem ser descobertas automaticamente pelo Claude Code quando a tarefa combinar com sua descrição. Também podem ser chamadas pelo nome da skill quando necessário:

- `/prospector-saas`
- `/token-efficient-engineering`
- `/codebase-audit`
- `/premium-saas-design`

O comportamento exato de descoberta/comandos pode variar conforme a versão do Claude Code; confirme as skills reconhecidas na sessão.

## Segurança

- Este pacote não contém credenciais nem acessa suas contas.
- Não copie arquivos `.env`, tokens ou chaves para o chat.
- Revise skills de terceiros antes de instalar. Não instale MCPs ou ferramentas desconhecidas apenas por promessa de economia de tokens.
- O kit não altera seu projeto automaticamente; você precisa extrair os arquivos e iniciar a sessão.

## Uso no Claude Desktop

1. Abra Claude Desktop e entre na aba Code.
2. Crie uma sess�o Local (n�o Remote/Cloud).
3. Selecione a pasta deste projeto.
4. Mantenha Plan mode para a primeira tarefa.
5. Envie o conte�do completo de PROMPT-PRONTO-PARA-ENVIAR.txt.

Skills e configura��es: as skills locais ficam em .claude/skills; skills globais ficam em %USERPROFILE%\.claude\skills e s�o compartilhadas com Claude Desktop Code. N�o instale duplicatas.

Seguran�a: existe um .env rastreado pelo Git. N�o use Remote/Cloud nem sincronize/push o projeto at� aprovar um plano para remov�-lo do versionamento e tratar eventuais credenciais.
