# Abrir o Prospector no Claude Desktop

Este projeto foi preparado para uso no **Claude Desktop, aba Code**, com uma sessão **Local**.

## Abrir

1. Abra o aplicativo Claude Desktop.
2. Clique na aba **Code** (não na aba Chat nem Cowork).
3. Crie uma nova sessão.
4. Em Environment, escolha **Local**.
5. Em Project folder, selecione:

   `C:\Users\Peixoto\Desktop\Prospecotr\prospector2026kl`

6. No modo de permissão, mantenha **Plan mode** na primeira sessão.
7. Selecione o modelo que deseja usar.
8. Abra `PROMPT-INICIAL-CLAUDE.md`, copie o conteúdo completo e envie como primeira mensagem na sessão Code.

## O que a sessão vai encontrar automaticamente

- `CLAUDE.md`: instruções permanentes deste projeto.
- `.claude/skills/prospector-saas/`: contexto do produto e regras de negócio.
- `.claude/skills/codebase-audit/`: auditoria somente leitura.
- `.claude/skills/token-efficient-engineering/`: economia de contexto e tokens.
- `.claude/skills/premium-saas-design/`: critérios de interface e experiência.
- `.claude/settings.json`: Plan mode inicial e bloqueios de leitura/edição de arquivos secretos.
- `AGENTS.md`: instruções históricas do projeto Lovable; durante a auditoria, compare-as com as decisões mais recentes deste projeto.

## Regra da primeira sessão

A primeira tarefa é exclusivamente auditar e planejar. Não autorize alterações, migrações, instalação de dependências ou publicação antes de revisar o diagnóstico.

## Ambiente Remote/Cloud

Não escolha Remote/Cloud nesta primeira sessão. O projeto de trabalho está no computador e contém alterações locais ainda não enviadas ao GitHub. Além disso, o repositório rastreia atualmente um arquivo `.env`. Antes de preparar uma sessão remota, é necessário sanear esse risco, verificar e remover o segredo do versionamento de forma segura e preparar uma branch/repositório sem credenciais. A opção Local permite auditar o projeto completo sem publicar arquivos ou credenciais.
