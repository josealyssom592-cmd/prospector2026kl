# Prospector — mapa de arquitetura observado

**Inspeção local:** 03/12/2026  
**Estado desta nota:** leitura do código e documentação local; não é certificação de produção.

## 1. Stack identificada
- Aplicação: TanStack Start + React 19 + Vite 8.
- Runtime/gerenciador: Bun.
- Autenticação e backend: Supabase Auth, PostgREST e políticas RLS.
- Esquema/migrações: Drizzle.
- Busca de empresas: TomTom Search API v2 (POI Search e POI Details).
- Mapas: TomTom SDK; a chave pública do mapa é opcional e distinta da chave de servidor.
- Testes: Vitest; lint: ESLint; build: Vite.
- Deploy Vercel está previsto no futuro, mas o estado atual do trabalho é local.

## 2. Fluxo de busca observado
1. Telas em src/routes/prospeccao.tsx e src/routes/rapido.tsx iniciam o fluxo.
2. src/features/prospector/repository.ts encaminha a busca ao TomTomBusinessSearchRepository.
3. src/lib/tomtom-search.functions.ts executa a chamada no servidor para o endpoint TomTom POI Search v2.
4. O middleware requireSupabaseAuth valida o token da sessão usando supabase.auth.getClaims e fornece userId ao handler.
5. src/lib/operation-limit.server.ts aplica reserva de operação por usuário no banco. Nova busca usa o tipo search; continuação usa proteção separada details.
6. src/lib/search-cursor.server.ts assina/verifica o cursor de paginação, vinculado a usuário, critérios, offset e posição geográfica, com expiração.
7. src/features/prospector/establishment-identity.ts e continuation.ts participam da identidade/deduplicação e continuação no cliente.

**Regra de produto:** uma nova execução de pesquisa consome uma unidade; carregar páginas seguintes da mesma pesquisa não pode consumir outra unidade de busca. Não inventar cobertura total do provedor.

## 3. Autenticação e isolamento
- src/features/auth/AuthProvider.tsx controla o estado de sessão.
- src/integrations/supabase/client.ts é o cliente Supabase com chave pública e sessão do usuário.
- src/integrations/supabase/auth-middleware.ts valida a sessão no servidor para funções protegidas.
- src/integrations/supabase/client.server.ts contém cliente administrativo com service role, que ignora RLS. Deve permanecer restrito a operações confiáveis no servidor.
- src/features/auth/user-storage.ts delimita chaves privadas do navegador por ID do usuário; dados legados sem dono são tratados separadamente.
- RLS e auth.uid() são a barreira de isolamento no banco; filtros user_id na aplicação são defesa adicional, não substituto de RLS.

## 4. Persistência em nuvem — WIP local não validado
Na inspeção havia alterações não commitadas que introduzem:
- src/features/cloud/model.ts: formato agregado da carteira/CRM na nuvem.
- src/features/cloud/plan.ts: plano diferencial de upsert/delete e rebase das mudanças locais com dados remotos.
- src/features/cloud/repository.ts: leitura paginada e aplicação de alterações via Supabase/PostgREST.
- src/features/cloud/useCloudPersistence.ts: fila de sincronização, cache local, debounce, retentativas, atualização entre dispositivos e tratamento de offline/schema.
- src/features/cloud/local-import.ts: prévia e importação local opcional, mediante confirmação.
- src/components/cloud/CloudGate.tsx e outros componentes: estados da camada cloud.
- drizzle/migrations/0008_cloud_persistence.sql: proposta de tabelas de leads, histórico, follow-ups, vendas, pesquisas salvas, atividades e empresas abordadas, com políticas RLS e chaves por usuário.

**Atenção:** 0008_cloud_persistence.sql estava como arquivo não rastreado no Git e não há evidência nesta inspeção de que tenha sido aplicada ao Supabase. docs/WORK-STATUS.md ainda descreve persistência como etapa seguinte. Portanto, esta parte é trabalho local em andamento. Não executar migração, sincronização remota, importação, deploy ou alterações de dados até revisão, plano escrito e aprovação explícita do proprietário.

Pontos que exigem testes/revisão antes de produção:
- corrida entre múltiplas abas/dispositivos e conflito de gravações;
- atomicidade de operações compostas que atualmente podem consistir em várias chamadas PostgREST;
- reconexão/offline, repetição idempotente e recuperação após falha parcial;
- comportamento se a migração está ausente ou incompleta;
- isolamento real via testes RLS com usuários distintos;
- importação única, deduplicação de filiais e retenção do original local;
- integridade das preferências, templates e empresas abordadas;
- política de armazenamento de dados derivados de TomTom.

## 5. Dados e integrações
- Dados comerciais do freelancer (leads, notas, contato, follow-ups e vendas) são privados por usuário.
- A busca retorna dados do TomTom. O provedor pode oferecer detalhes adicionais, mas ratings, reviews, fotos e redes sociais não estão atualmente preenchidos pelo adaptador; TomTomPhotoProvider.photosFor retorna lista vazia.
- Não prometer fotos, avaliações, Instagram ou horários sem confirmar campo, plano, disponibilidade e termos do produto TomTom contratado.
- WhatsApp v1 está definido como link wa.me; não automatizar WhatsApp Web nem disparar mensagens em massa.
- Brasil é o único mercado da primeira versão.
- Não adicionar Mapbox, Google Places, exportação/importação CSV ou análise automática da qualidade do site sem nova decisão do proprietário.

## 6. Estado de Git observado em 03/12/2026
Na primeira inspeção, a branch era main, dois commits à frente de origin/main, com diversos arquivos modificados e não rastreados (autenticação, persistência cloud e documentação). Essa fotografia muda com o trabalho do usuário: sempre execute git status --short --branch antes de tocar em qualquer arquivo. Não fazer reset, clean, stash, amend, rebase, push ou deploy.

## 7. Referências locais de verdade
- CLAUDE.md: decisões mais recentes e limites de execução.
- docs/WORK-STATUS.md: status reportado pelo projeto, que precisa ser reconciliado com a camada cloud WIP.
- .claude/skills/prospector-saas/SKILL.md: regras de produto.
- .claude/skills/codebase-audit/SKILL.md: auditoria somente leitura.
- .claude/skills/token-efficient-engineering/SKILL.md: economia de contexto sem cortar validação.
- .claude/skills/premium-saas-design/SKILL.md: direção visual e UX.
- .agents/skills/prospector-orchestration/SKILL.md: protocolo compartilhado para Codex/OpenCode.

## 8. Próxima tarefa permitida
Realizar uma auditoria somente leitura da implementação cloud WIP e confrontá-la com docs/WORK-STATUS.md, CLAUDE.md, migrações e testes existentes. Entregar riscos, lacunas, testes necessários e plano em fases. Não editar código nem aplicar migrações.