# WORK-STATUS — Prospector SaaS

## Fase 0 — Contenção (2026-12-03) — implementada localmente, sem commit/push/deploy

**Decisões vigentes:** gateway de pagamento NÃO escolhido; teste TomTom × Google só como planejamento (sem chamadas pagas sem orçamento aprovado); remover apenas análise de site e CSV nas próximas fases; WhatsApp v1 = wa.me.

**Feito**
- Busca e detalhes TomTom exigem sessão Supabase verificada (`requireSupabaseAuth`) — `src/lib/tomtom-search.functions.ts`.
- Limite atômico por usuário no banco (`reserve_scoped_operation`, já existente): nova pesquisa = 1 unidade em `search`; páginas seguintes usam a janela `details` (antiabuso) e não contam como pesquisa — `src/lib/operation-limit.server.ts`.
- Continuação com cursor HMAC assinado pelo servidor (usuário + critérios + offset + centro + expiração 6h) — `src/lib/search-cursor.server.ts`. Geocodificação só na 1ª página. Teto de offset 1900.
- Continuação automática limitada a 2 páginas e só quando a página não traz nada novo; trava contra "carregar mais" duplicado — `src/features/prospector/store.tsx`, `continuation.ts`.
- Deduplicação: regex de `store.tsx:60` corrigida; identidade = ID da fonte OU nome + endereço completo; telefone/site não unem filiais — `establishment-identity.ts`.
- Login exibido também na busca Brasil (`InternationalAccess` com `international={false}`).
- `.env` retirado do índice (`git rm --cached`, arquivo local preservado; `.gitignore` já cobre).

**Testes:** 107 passaram, 4 ignorados (19 arquivos); `tsc --noEmit` sem erros; `vite build` OK; nenhum segredo de servidor no bundle do cliente.

**Pendências**
- Rotacionar chaves que possam estar no histórico do `.env` (TomTom, Gemini, Supabase, segredo de bootstrap) — ação do proprietário. Histórico remoto continua contendo o arquivo.
- Mudanças não commitadas; nada enviado ao GitHub/Lovable.
- Não verificado em navegador nem contra TomTom real (custo). Login por e-mail depende da configuração do Supabase Auth; Google OAuth depende do Lovable.
- Limite global `search` = 60/min para todo o app (migração 0005) — gargalo para SaaS; cota diária 24h é Fase 3.
- `bun.lock` desatualizado (`@types/google.maps` removido do package.json); instalado com `--no-save`.

**Próxima ação:** aprovação do proprietário para commit local da Fase 0 e definição da Fase 1.
