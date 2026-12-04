# WORK-STATUS — Prospector SaaS

**Ambiente:** só local (Claude Code + Supabase; Vercel no futuro). Sem Lovable, sem deploy, sem push. Commit local da Fase 0 parte 1: `26cb436`. A parte 2 está registrada em commit local; o teste de login real continua pendente.

**Decisões vigentes:** somente Brasil (busca internacional desativada); TomTom segue como provedor (comparação com Google Places só com orçamento aprovado); gateway de pagamento NÃO escolhido; importação única localStorage → nuvem fica para a fase de persistência; WhatsApp v1 = `wa.me`; sem análise de site e sem CSV nas próximas fases; tradução Gemini desativada.

## Fase 0 — parte 1: contenção da busca (commit `26cb436`)
- Busca e detalhes TomTom exigem sessão Supabase verificada (`requireSupabaseAuth`) — `src/lib/tomtom-search.functions.ts`.
- Limite atômico por usuário no banco (`reserve_scoped_operation`): nova pesquisa = 1 unidade em `search`; páginas seguintes usam a janela `details` e não contam como pesquisa — `src/lib/operation-limit.server.ts`.
- Continuação com cursor HMAC assinado (usuário + critérios + offset + centro + expiração 6h) — `src/lib/search-cursor.server.ts`. Teto de offset 1900.
- Continuação automática limitada a 2 páginas; trava contra "carregar mais" duplicado.
- Deduplicação: ID da fonte OU nome + endereço completo; telefone/site não unem filiais — `establishment-identity.ts`.
- `.env` retirado do índice (`git rm --cached`; arquivo local preservado).
- Correção posterior (sem commit): variáveis de ambiente lidas por nome no cliente, sem objeto `env` exposto no bundle.

## Fase 0 — parte 2: autenticação independente (2026-12-03, commit local; login real pendente)
**Feito**
- Login próprio com Supabase Auth: `/entrar`, `/cadastro` (com tela "Confirme seu e-mail" e reenvio), `/recuperar-senha` (mesma resposta exista ou não a conta), `/redefinir-senha` (sessão de recuperação → `updateUser`). Arquivos em `src/routes/` e `src/features/auth/`, layout em `src/components/auth/AuthLayout.tsx`.
- `AuthProvider` com estado `loading | signed-in | signed-out`; sessão persistida e renovada pelo supabase-js (`persistSession`, `autoRefreshToken`, `detectSessionInUrl`). `previewAuthStorage` (armazenamento da prévia Lovable) removido.
- Toda rota fora das 4 públicas exige sessão: sem sessão → `/entrar?redirect=<destino>`; após login volta ao destino (`safeRedirect` bloqueia URLs externas, `//`, barras invertidas e caracteres de controle). Decisão de proteção pela rota efetivamente renderizada (evita flash de tela privada).
- Sair da conta: menu do usuário no cabeçalho e Configurações → Conta. Ao sair, cache do React Query é limpo.
- Mensagens de erro de autenticação em português, sem texto técnico; erro de sessão na busca mostra "Entrar novamente" (sem "Tentar novamente").
- Botão Lovable removido; Google só aparece com `VITE_AUTH_GOOGLE_ENABLED=true` e usa `supabase.auth.signInWithOAuth`. Removidos `src/integrations/lovable/index.ts` e `InternationalAccess.tsx`.
- Dados locais por conta: chaves privadas do localStorage ganham sufixo `:user:<id>`; dados antigos sem dono são assumidos uma vez pela primeira conta que entrar (cópia de segurança `:legacy` em conflito). Backup/restauração só da conta ativa.
- Deduplicação também entre páginas ao carregar mais (`mergeResultPage`), com contagem correta de duplicados/novos.
- Mapa sem chave pública: "Mapa desativado: chave pública do mapa não configurada."
- Servidor de desenvolvimento e preview ligados só em `127.0.0.1` (`vite.config.ts`).
- `.inputValidator` → `.validator` em preferences, site-audit, tomtom-search e translate.
- RLS revisada (`drizzle/migrations`, `docs/migrations`): todas as tabelas com RLS e políticas por `auth.uid()`; funções security definer com `search_path=''`. Nenhuma migração nova necessária.

**Testes (2026-12-03):** vitest 138 passaram, 4 ignorados (22 arquivos + 1 ignorado; base anterior 107+4). `tsc` (`--types vite/client`): 24 erros, idênticos à base pré-existente. ESLint: arquivos novos sem erros (1 aviso react-refresh); arquivos alterados sem piora. `vite build` OK. Varredura do bundle do cliente: sem segredos de servidor, sem JWT, sem auth Lovable. Porta 8080 só em 127.0.0.1 (IP da rede recusa). Navegador: redirecionamentos, validações, carregar mais/dedupe/mapa com dados simulados `[TESTE]` em origem isolada (repositório substituído no navegador, sem chamada TomTom), erro de sessão, saída da conta, desktop e mobile 375px sem overflow.

## Pendências
**Externas (proprietário, no painel do Supabase / contas):**
- Supabase Auth: ativar "Confirm email"; em URL Configuration, Site URL e Redirect URLs `http://127.0.0.1:8080/entrar`, `http://127.0.0.1:8080/redefinir-senha` e, depois, o domínio Vercel.
- Google: configurar o provedor no Supabase antes de definir `VITE_AUTH_GOOGLE_ENABLED=true`.
- Opcional: `VITE_TOMTOM_MAP_KEY` (chave pública restrita por domínio) para o mapa.
- Rotacionar chaves que estiveram no histórico do `.env` (TomTom, Gemini, Supabase, segredo de bootstrap). O histórico remoto ainda contém o arquivo.
- Teste de login com conta real (feito pelo proprietário; não validado nesta etapa).

**Técnicas:**
- Módulo CSV (`csv.ts`) e análise de site ainda presentes — remoção prevista.
- Dependências `@lovable.dev/*` e `lovable-error-reporting.ts` (no-op fora da Lovable) ainda instaladas; nome `LOVABLE_CRON_SECRET` em `cron-auth.ts`.
- 24 erros de TS e ~14 mil erros de formatação Prettier pré-existentes.
- 4 testes de PostgreSQL ignorados (precisam de banco local).
- Cota é consumida mesmo se o provedor falhar; decidir contagem de busca multicategoria. Limite global `search` = 60/min (migração 0005); cota diária 24h é Fase 3.
- `bun.lock` desatualizado (`@types/google.maps` removido do package.json).
- Dados do app ainda em localStorage (por conta); persistência no Supabase é fase seguinte.

**Próxima ação:** proprietário configura o Supabase Auth e testa login real. O checkpoint local foi criado; não houve push nem deploy.
