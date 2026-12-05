# Prospector — Prontidão para produção (documentação, nada foi implantado)

Data: 2026-12-04. Este documento descreve **o que o proprietário precisa configurar** para colocar o Prospector em produção. Nenhum deploy, domínio, cobrança ou alteração no Supabase de produção anterior (`dnsfzeqyvunmfuvzygsk`) foi feito.

## 1. Ambientes
| Ambiente | Supabase | Hospedagem | Observação |
|---|---|---|---|
| Desenvolvimento/QA | `prospecotr` (`uwsnyfmzgjbbgizhimcd`) | local (`127.0.0.1:8080`) | onde as migrações 0009–0012 e os testes multiusuário foram executados |
| Produção nova | **projeto Supabase novo e independente** (criar) | Vercel | não reutilizar o projeto de desenvolvimento nem o `dnsfzeqyvunmfuvzygsk` |

## 2. Variáveis de ambiente (por ambiente, nunca no Git)
| Variável | Onde | Uso |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | navegador (pública) | cliente Supabase com RLS |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | servidor | validação de sessão |
| `SUPABASE_SERVICE_ROLE_KEY` | **somente servidor** | cota (`reserve_search`), guarda do provedor, exclusão de conta |
| `TOMTOM_API_KEY` | **somente servidor** | Search/Geocode API. Chave **nova** (a antiga está comprometida pelo histórico do Git) |
| `VITE_TOMTOM_MAP_KEY` | navegador (opcional) | só tiles do mapa; usar uma chave **separada**, restrita por domínio no MyTomTom, sem Search API |
| `LOVABLE_CRON_SECRET` (+ `_PREVIOUS` na rotação) | servidor | autenticação das rotas de cron |
| `GEMINI_API_KEY`, `GEMINI_FREE_TIER_CONFIRMED` | — | **não necessárias**: as mensagens agora são templates locais; o código Gemini do servidor ficou sem uso |
| `TOMTOM_MAX_QPS`, `TOMTOM_DAILY_CAP`, `TOMTOM_MAX_QUEUE_MS` | servidor | ritmo da guarda do provedor; `TOMTOM_MAX_QUEUE_MS` = espera máxima na fila (padrão 12000, teto 30000). A função serverless precisa de duração máxima ≥ fila + tempo do provedor (~20 s) |
| `VITE_AUTH_GOOGLE_ENABLED`, `VITE_SEARCH_DEMO` | navegador | flags; `VITE_SEARCH_DEMO` deve ficar desligada em produção |

Regras: nada com prefixo `VITE_` pode conter segredo; conferir após o build com a varredura do item 8.

## 3. Banco (Supabase de produção novo)
1. Criar o projeto (plano gratuito; não contratar Pro sem decisão do proprietário).
2. Aplicar as migrações versionadas em ordem, de `drizzle/migrations/` (journal em `drizzle/migrations/meta`), incluindo:
   - `0009_search_quota_and_provider_guard.sql` — lote de 10 pesquisas, bloqueio de 24h a partir de `limit_reached_at`, guarda de chamadas ao provedor;
   - `0010_search_replay_guard.sql` — retries com o mesmo `request_id` descontam 1;
   - `0011_followup_optional_time_and_app_state.sql` — horário opcional no follow-up, `prospector_user_state` (onboarding e metas) com RLS própria;
   - `0012_preferences_countries_and_account_cascade.sql` — preferências aceitam os 7 países; FK com `ON DELETE CASCADE` em `prospecting_preferences`;
   - `0013_provider_slot_scheduler.sql` — agendador FIFO global de chamadas ao provedor (`reserve_provider_slots`, só `service_role`), compartilhado por todas as instâncias, sem Redis.
3. Rodar o Security Advisor do Supabase e confirmar RLS habilitada em todas as tabelas `public`.
4. Auth: confirmação de e-mail ligada, URL do site e redirects apontando só para o domínio de produção; SMTP próprio antes de escalar (o SMTP padrão do Supabase tem limite baixo).

## 4. Vercel, domínio e HTTPS
- Projeto Vercel ligado ao repositório **depois** de remover o `.env` rastreado do índice Git (risco registrado no CLAUDE.md).
- Variáveis do item 2 cadastradas por ambiente (Production / Preview separados; Preview aponta para o Supabase de desenvolvimento).
- Domínio próprio com HTTPS automático da Vercel. O servidor já envia HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `COOP`, `Permissions-Policy` (`src/server.ts`).
- CSP **aplicada em modo de bloqueio** (`Content-Security-Policy`, diretivas em `CSP_DIRECTIVES`, teste `src/server-csp.test.ts`). `script-src 'self' 'nonce-…'` com **nonce novo por requisição** (sem `unsafe-inline`; atualizado em 2026-12-05). Exceções documentadas: `style-src 'unsafe-inline'` (atributos `style` de React/Radix/mapa), `img-src https:` (fotos externas variáveis). Sem `unsafe-eval` e sem `*` solto. Origens externas liberadas: Supabase, `*.tomtom.com`, Google Fonts. Verificado no navegador (dev) em /, /prospeccao, /leads, /configuracoes sem bloqueios; **mapa não verificado** (chave pública do mapa ausente no dev).

## 5. Capacidade e limites (medido com TomTom simulado, 120–400 ms, 2% de erro 5xx)
Cada pesquisa = até 2 chamadas ao provedor (geocode + busca). A guarda usa 4 QPS (margem sob o limite de 5 QPS da TomTom).

| VUs simultâneos | Antes (fila 2,5s) | Fila 6s | Agendador FIFO 0013 (fila 12s, 4 QPS) | Sem teto (100 QPS, só app+banco) |
|---|---|---|---|---|
| 1 | 0%, p50 1,8s | 0% | 0%, p95 1,9s | 0%, p95 1,5s |
| 5 | 0%, p95 3,8s | 0% | 0%, p95 3,7s | 0%, p95 1,8s |
| 10 | 30% | 0%, p95 6,4s | **0%**, p95 6,1s | 0%, p95 2,0s |
| 25 | 68% | 36%, p95 9,9s | **0%**, p95 13,4s | 0%, p95 3,2s |
| 50 | 82% | 66% | 48% recusadas na hora (`busy`, cota devolvida) | 0%, p95 3,1s |
| 100 | 91% | 82% | 74% recusadas na hora | 0%, p95 3,7s |

Causa dos 36% com 25 VUs: a guarda antiga usava janela fixa de 1 s com sondagem aleatória, sem ordem de chegada; cada pesquisa precisa de 2 chamadas (geocode + busca) e a segunda perdia a disputa e expirava depois de já gastar a primeira. Correção: `reserve_provider_slots` (Postgres, global entre instâncias) entrega horários FIFO para a pesquisa inteira de uma vez (`admit(2)`), ou recusa na hora sem gastar nada.

Teto físico com 4 QPS: ~2 pesquisas/s (~120/min) quando o geocode não está em cache. Acima disso, a espera passa de 12 s e o pedido é recusado com mensagem clara e cota devolvida. **Medido apenas com TomTom simulada** (latência 120–400 ms, 2% de 5xx); não comprova capacidade comercial nem comportamento da API real. Para escalar: pedir aumento de QPS à TomTom e só então subir `perSecond`.

Cache em memória de 6h do centro geocodificado (`país|cidade|estado`) com deduplicação: pesquisas repetidas na mesma cidade gastam 1 chamada. Não guarda resultados de POI. **Confirmar nos termos da TomTom** se esse cache curto é permitido.

Cotas TomTom: as fontes oficiais divergem (2.500 req/dia gratuitas vs. referência mensal); o proprietário deve confirmar o valor no painel MyTomTom e ajustar `perDay` na guarda.
Fontes: https://docs.tomtom.com/platform/documentation/api-best-practices/qps-limits · https://developer.tomtom.com/platform/documentation/status-and-support/faqs · https://docs.tomtom.com/pricing · https://developer.tomtom.com/platform/documentation/dashboard/qps-management

## 6. Backups
- Plano gratuito do Supabase não tem backup diário recuperável pelo painel: agendar `pg_dump` semanal (fora do repositório, criptografado) ou ativar backups quando houver plano pago (decisão do proprietário).
- Usuários podem exportar o próprio backup JSON pela tela de Configurações.

## 7. Logs, monitoramento e alertas
- Vercel: Runtime Logs + alertas de erro 5xx. Supabase: Logs & Analytics (API, Auth, Postgres).
- Alertas mínimos: taxa de `guard_busy`/`provider_unavailable`; consumo diário TomTom > 80% de `perDay`; falhas de login em massa; erros 5xx > 1%.
- Os pontos revisados (`deleteMyAccount`, guarda do provedor e busca) não registram chaves, tokens, e-mails ou conteúdo de leads. Não houve auditoria completa de todos os logs.

## 8. Verificações antes de cada deploy
```
npx vitest run
./node_modules/.bin/tsc --noEmit --types vite/client
npm run build
# varredura do bundle: procurar nomes/padrões de segredo em dist/ (mostrar só encontrado/não encontrado)
```

## 9. Rotação de chaves
1. Gerar nova chave no provedor; cadastrar na Vercel (Production) e redeploy.
2. Para o cron, usar `LOVABLE_CRON_SECRET_PREVIOUS` durante a troca e removê-la depois.
3. Revogar a chave antiga no provedor. A chave TomTom antiga do histórico Git **deve ser revogada** no MyTomTom.
4. `SUPABASE_SERVICE_ROLE_KEY`: gerar nova em API Keys, atualizar, revogar a anterior.

## 10. Plano de incidentes (resumo)
1. **Detectar** (alerta/relato) → 2. **Conter** (revogar chave exposta; desligar a busca com `TOMTOM_API_KEY` vazia — o app mostra "não configurada"; pausar cron) → 3. **Avaliar** dados afetados (tabelas, contas, período) → 4. **Corrigir** e redeploy → 5. **Comunicar**: se houver dados pessoais com risco relevante, avaliar comunicação à ANPD e aos titulares (ver `docs/LGPD-DRAFTS.md`) → 6. **Registrar** causa, linha do tempo e ação preventiva.

## 11. Fora do escopo (não implementado por decisão)
Landing page, planos, preços, assinaturas, checkout, gateway e webhooks de pagamento.

## 12. Pendências bloqueantes antes de considerar o Prospector pronto para produção
Nada abaixo está resolvido. Capacidade e segurança só valem para o que foi medido/testado e está descrito neste documento.

1. **Capacidade:** com o agendador FIFO (0013) 25 VUs simulados passaram com 0% de erro (p95 13,4 s); 50+ VUs excedem o teto de 4 QPS e são recusados na hora. Falta: aplicar 0013 no Supabase de produção novo, confirmar duração máxima da função serverless ≥ 20 s, pedir aumento de QPS se a demanda exigir, e um smoke controlado com a API real. Não anunciar capacidade comercial com base no mock.
2. **CSP:** em bloqueio e com nonce por requisição (ver §15). Pendente só validar o mapa com a chave pública configurada.
3. **TomTom:** confirmar no MyTomTom a cota diária real (fontes oficiais divergem) e ajustar `perDay`; cache do centro geocodificado agora **desligado por padrão** (só liga com `TOMTOM_GEOCODE_CACHE_MS`, teto 6h, se os termos permitirem); revogar a chave antiga exposta no histórico Git.
4. **Dependências:** resolvido em 2026-12-05 — `bun audit --prod` sem vulnerabilidades (ver §15).
5. **Sincronização das marcas de "já abordada": causa corrigida** — `rebase` em `src/features/cloud/plan.ts` fazia união de `contacted` (exclusão ressuscitava com aba antiga ou atualização atrasada); agora usa mescla de três vias. 4 testes de regressão com dados sintéticos (2 falham com o código antigo). Pendente só validar em produção.
6. Itens já registrados: Supabase de produção novo, remoção do `.env` do índice Git, aceite de termos/política no cadastro, SMTP próprio, backups.

Resolvidos nesta etapa (2026-12-04): erro de lint `contacted.ts:92` corrigido (sem mudança de comportamento; testes passam); 3 marcas de teste da Pomet Milano (criadas pelo teste de navegador em 2026-12-04 22:16 UTC) removidas do banco e dos caches locais — as outras 12 marcas da conta não foram tocadas.

## 13. Dependências — auditoria `bun audit --prod` (2026-12-04)
Antes: 16 vulnerabilidades (8 high, 7 moderate, 1 low) com o lockfile sincronizado ao `package.json` (o relatório anterior de 13 usava um lockfile desatualizado que não incluía o SDK de mapas TomTom). Depois: **4 (2 high, 2 moderate)**. Árvore completa (inclui dev): 35 → 23.

Atualizado só por patch compatível, editando entradas específicas do `bun.lock` e validando com `bun install --frozen-lockfile` (integridade conferida pelo bun; nenhuma outra versão mudou):
| Pacote | Antes → depois | Caminho | Produção? |
|---|---|---|---|
| seroval | 1.6.9 → 1.6.12 | @tanstack/router-core (serialização SSR) | sim |
| ws | 8.21.1 → 8.23.1 | @lovable.dev/ai-gateway (servidor, sem uso ativo) e devtools | servidor |
| vite | 8.1.5 → 8.1.7 (package.json) | dev/build | não (dev server) |
| nanoid, source-map-js | 3.3.16 → 3.3.20, 1.2.1 → 1.2.2 | postcss / tailwind (build) | não |
| zod (aninhado) | 4.6.5 → 4.6.7 | @tanstack/router-generator (build) | não |
| js-yaml | 4.3.0 → 4.3.2 | eslint | não |
| cross-spawn, shell-quote, launch-editor, brace-expansion | patches | eslint / devtools (dev, Windows) | não |

Não corrigido (exigiria mudança incompatível):
- **zod 3.25.76 (direto, servidor):** a correção só existe no zod 4.6.6+ (major). Alternativa segura até a migração: limitar tamanho do corpo das requisições e de arrays/strings nos schemas (`.max()`); migrar para `zod@4` numa tarefa própria com testes.
- **lodash 4.17.21 e uuid 3.3.3 via `@tomtom-international/web-sdk-maps` 6.25.0 (navegador, só o mapa):** o SDK fixa essas versões e está descontinuado. Alternativa: migrar o mapa para `@tomtom-org/maps-sdk` (tarefa própria) ou remover o mapa; o app não usa `_.template`, `_.unset/_.omit/_.pullAt` nem uuid v3/v5/v6 diretamente.
- Dev: `minimatch@10` (exige 11), `esbuild@0.18/0.25` (dev server do esbuild, não usado), `brace-expansion@2` sem patch — sem impacto em produção.

### Reauditoria e mitigações (2026-12-04, etapa de estabilização)
- `bun audit --prod`: **4 (2 high, 2 moderate)** — sem mudança; `bun audit` completo: 7 (2 high, 5 moderate) pela contagem atual do bun. `bun install --frozen-lockfile`: sem alterações.
- zod 3 (mitigação compensatória, não corrige a biblioteca): todos os validadores de entrada do servidor já têm `.max()` em strings/arrays (busca, detalhes, preferências, tradução, auditoria de site ≤ 2048). Acrescentados limites aos schemas que leem respostas de provedores (`translate.functions.ts`: ≤ 40 itens de ≤ 8000; `gemini-translation.server.ts`: ≤ 100 passos/conteúdos).
- `auditWebsite` passou a exigir sessão (`requireSupabaseAuth`): antes buscava URLs externas para chamadores anônimos (havia proteção SSRF, mas ficava aberto a abuso).
- SDK de mapa: `@tomtom-org/maps-sdk` é o sucessor (baseado em MapLibre, API diferente). Migração afeta `ResultsMap` e o carregamento de tiles/estilos; fica como tarefa própria com teste visual. Exposição atual: lodash/uuid só no bundle do mapa no navegador, sem entrada do usuário nas funções vulneráveis.

## 14. Missão final (2026-12-05)
### Capacidade (fórmula, com o cache de geocodificação desligado)
- Pesquisa nova = 2 chamadas (geocodificação + busca); próxima página na mesma área = 1; nova cidade na busca por estado = 2.
- Teto TomTom atual de 4 QPS → 2 pesquisas novas/s = **120/min teóricas**; medido ~110/min (mock com o agendador FIFO 0013). Rolagem dos resultados consome do mesmo teto, então a capacidade real de pesquisas novas cai quando muitos usuários carregam páginas ao mesmo tempo.
- Para mais capacidade: pedir aumento de QPS à TomTom (ajustar `perSecond` do guard) ou ligar o cache de centro se os termos permitirem (pesquisa nova passa a 1 chamada quando o centro já é conhecido).

### Mapa — instruções para o proprietário (chave separada; nunca reutilizar a chave da Search API)
1. No portal de desenvolvedores TomTom (MyTomTom), criar uma **chave nova** só para o mapa, com acesso apenas ao produto de exibição de mapas (Map Display / Maps SDK for Web) — sem Search API.
2. Restringir a chave por domínio: `http://127.0.0.1:8080` (desenvolvimento) e o domínio da Vercel/produção.
3. Definir `VITE_TOMTOM_MAP_KEY` no `.env.local` local e nas variáveis de ambiente da Vercel (Production e Preview) e gerar novo build (variável `VITE_` entra no bundle público — por isso a chave precisa ser restrita).
4. Validar: abrir Prospecção com resultados, conferir mapa, marcadores e console sem bloqueio de CSP.

### CSP com nonce (investigação)
Implementado em 2026-12-05 (ver §15).

### Dependências
- `zod@3` (alerta high: arrays enormes com restrições): todos os schemas de entrada já têm `.max()`. Migrar para zod 4 é tarefa própria (API de erros e `z.string().email()` mudaram), com testes.
- Mapa: `@tomtom-international/web-sdk-maps` (descontinuado, traz lodash/uuid vulneráveis) → avaliar `@tomtom-org/maps-sdk` (MapLibre) em tarefa própria após a chave do mapa existir.

### Limitações conhecidas
- Busca por estado: filtro de estado só no Brasil; até 10 cidades por pesquisa; não validada com a API real.
- Categoria localizada da TomTom (`poiCategory`) não verificada com respostas reais.

## 15. Finalização técnica (2026-12-05)
- **CSP com nonce:** `src/server.ts` gera 128 bits aleatórios por requisição (`src/lib/csp-nonce.ts`), roda o SSR dentro de um `AsyncLocalStorage` e o router (`src/router.tsx`) passa o nonce ao TanStack (`ssr.nonce`), que o aplica aos scripts inline e publica a meta `csp-nonce`. `script-src 'self' 'nonce-…'`, sem `unsafe-inline`. Verificado no dev e no build de produção (preset node-server, porta 8091): 3/3 scripts inline com nonce, app hidratado, nenhum bloqueio no console. Testes em `src/server-csp.test.ts`.
- **Zod 4.6.7:** migrado. Mudança de comportamento tratada: `z.record(z.enum(...))` passou a exigir todas as chaves → trocado por `z.partialRecord` em preferências e backup (o teste de backup pegou a regressão).
- **Mapa:** SDK descontinuado `@tomtom-international/web-sdk-maps` removido; agora `maplibre-gl` 5 com blocos raster da Map Display API da TomTom (`tomtomRasterStyle` em `map-config.ts`, testes em `map-config.test.ts`). Chave recusada (401/403) mostra aviso em vez de quebrar. Sem chave pública configurada, a renderização real não foi validada.
- **Dependências:** `bun audit --prod` → **0 vulnerabilidades**. Árvore completa: 3 moderadas só de desenvolvimento (esbuild do drizzle-kit, minimatch do eslint) — não vão para produção.
- **TypeScript:** 0 erros (eram 8).
- **Smoke real TomTom** (`.claude/smoke-tomtom.mjs`, ~10 chamadas, sem Supabase e sem cota de usuário): busca por estado SP (30 na 1ª cidade, continuação com empresas novas, 30 na 2ª cidade, todas de SP), termo livre em Campinas (20), Portugal/Lisboa (20). Achado real corrigido: a TomTom devolve categorias só em inglês → `translateCategory` traduz as comuns para português.
- **Vercel:** `NITRO_PRESET=vercel npx vite build` gera `.vercel/output` (função Node 24, streaming). Na Vercel o preset é detectado automaticamente; o padrão local continua `cloudflare-module` (herdado da config Lovable).

## 16. Segredos no histórico do Git (verificado em 2026-12-05, sem imprimir valores)
- `.env` **não é mais rastreado** (removido no commit local `26cb436`); `.gitignore` cobre `.env`, `.env.*` (exceto `.env.example`), `.dev.vars`, `*.pem`, `*.key`, `*.p12`, `secrets/`. Um hook local `.git/hooks/pre-commit` bloqueia arquivos de ambiente e padrões de chave no stage (hooks não vão para o repositório: recriar em outras máquinas).
- Varredura de todo o histórico (todos os branches) por chaves Google, Supabase secret/service role, NVIDIA, chaves `sk-`, chaves privadas e atribuições de segredo: **achados só no `.env` dos commits `bb7e343` (2026-09-06) e `31f8864` (2026-10-06), que já estão no GitHub (`origin/main`)**.
- Conteúdo desses commits (só nomes): `VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY`, `VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID` e URL/ID/chave **publicável** do Supabase **antigo de produção** (`dnsfzeqyvunmfuvzygsk`).
- O que revogar/substituir:
  1. **Chave Google Maps do conector Lovable** — revogar no Google Cloud (Credenciais) ou pedir à Lovable; o app não usa mais Google.
  2. **Chave publicável do Supabase antigo** — é pública por design (protegida por RLS), mas expõe o projeto antigo: ao desativar o projeto antigo, rotacionar ou excluir as chaves dele.
  3. **Chaves atuais fora do Git** (TomTom, Supabase de desenvolvimento, Gemini, segredo de bootstrap) não aparecem no histórico; por precaução, gerar chaves novas para a produção em vez de reutilizar as de desenvolvimento.
- Limpar o histórico do GitHub (reescrever com `git filter-repo`) é opcional depois da revogação e exige autorização expressa (reescreve histórico e força push).
