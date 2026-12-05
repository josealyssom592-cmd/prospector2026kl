# PROMPT INICIAL — TRANSFORMAÇÃO DO PROSPECTOR EM MICRO-SAAS

> **Como usar:** abra o Claude Code na pasta raiz do projeto baixado do Lovable, confira se o ZIP do kit foi extraído nessa mesma raiz e envie este prompt. Não execute o desenvolvimento antes de receber e aprovar a auditoria.

---

Você será o arquiteto de software sênior, engenheiro full-stack, especialista em SaaS multi-tenant, segurança, integrações de APIs, UX/UI e qualidade de produto responsável por evoluir meu Prospector atual para um micro-SaaS comercial.

Sua primeira responsabilidade é **entender profundamente o projeto existente e aprender suas regras de negócio**. Não comece recriando telas ou escrevendo código. O repositório aberto no Claude Code é o projeto que baixei do Lovable e é a fonte de verdade para a auditoria.

## 1. OBJETIVO DO PRODUTO

Quero transformar meu Prospector atual em uma plataforma profissional para freelancers que vendem criação de sites. O usuário deve conseguir encontrar empresas, identificar oportunidades comerciais, organizar seus leads, acompanhar conversas e follow-ups, administrar suas vendas de sites e acompanhar resultados.

Não quero um sistema novo que apenas se pareça com o atual. Quero evoluir o produto que já tenho, preservar funcionalidades boas, corrigir limitações reais, melhorar muito o design, adicionar segurança e convertê-lo em um SaaS com assinaturas e painel administrativo.

A primeira versão será lançada somente no Brasil, incluindo pesquisa de empresas, assinaturas e operação comercial. Estados Unidos, Portugal, Espanha, Reino Unido, Alemanha, França e Itália ficam como mercados de expansão futura. Planeje a arquitetura para permitir essa expansão sem retrabalho desnecessário, mas não habilite pesquisa internacional, cobrança internacional ou localização adicional na primeira versão. Qualquer ativação futura depende da minha aprovação explícita.

## 2. REFERÊNCIAS DO PRODUTO

Analise, quando houver acesso às páginas e recursos disponíveis, estas referências:

- Meu Prospector atual: https://prospector2026kl.lovable.app/
- Prospecta: https://prospecta.business/
- Code Makers: https://www.codemakers.com.br/

Use essas referências para estudar ideias, fluxos, recursos, organização e experiência de uso. **Não copie** identidade visual, marca, textos, componentes proprietários, layout exato ou código de terceiros. O resultado precisa ter identidade própria, ser profissional, refinado, coerente e não parecer um template genérico gerado por IA.

O projeto baixado localmente prevalece sobre qualquer descrição pública ou suposição. Confirme cada funcionalidade diretamente no código.

## 3. REQUISITOS JÁ DECIDIDOS

### 3.1 Público e modelo SaaS
- Público: freelancers que vendem sites.
- Produto comercial com múltiplas contas de assinantes.
- Planos: **Básico** e **Profissional**.
- Cada plano terá cobrança **semanal** e **mensal**.
- Preços, limites numéricos e matriz final de recursos ainda precisam ser propostos com base nos custos e aprovados por mim.
- A diferenciação inicial aprovada como direção: Básico com pesquisa, filtros, acesso ao produto e gestão essencial de leads; Profissional inclui o Básico, cota maior e recursos avançados de produtividade, incluindo geração de mensagens comerciais com IA. Valide a proposta com dados de custo antes de fixar limites.
- O gateway de pagamento foi mencionado por mim como “ASA”. Identifique se há integração, documentação ou credencial já configurada no projeto. Confirme o nome exato do provedor antes de integrar; aceite somente os meios de pagamento que o provedor realmente oferece. Não invente recursos nem métodos.

### 3.2 Cadastro e autenticação
- Cadastro/login por e-mail e senha.
- Login com Google.
- Verificação de e-mail obrigatória.
- A conta de cada assinante deve ter seus dados privados.
- O painel administrativo será exclusivo para o proprietário e separado do painel do assinante.
- Segurança e isolamento devem existir no backend e no banco, não apenas na interface.

### 3.3 Contagem de pesquisas — regra crítica
A cota conta **cada execução de uma nova pesquisa**, e não a quantidade de empresas retornadas.

Exemplo para uma cota hipotética de 10 pesquisas:
- Barbearias em São Paulo = 1/10.
- Barbearias em Londrina = 2/10.
- Barbearias em Ibiporã = 3/10.
- Restaurantes em outra cidade = 4/10.
- Repetir uma categoria também conta como uma nova pesquisa.

Regras:
- Cada nova execução de pesquisa consome uma unidade.
- Pesquisar novamente a mesma categoria, ainda que em outra cidade ou com os mesmos termos, consome outra unidade.
- Clicar em “carregar mais” ou avançar a paginação da **mesma pesquisa** não consome nova unidade.
- A cota diária não renova à meia-noite. Quando o usuário esgotar a cota, o sistema libera novamente **24 horas depois do instante em que atingiu o limite**. Exemplo: esgotou às 16h30; libera às 16h30 do dia seguinte.
- A contagem deve ser autoritativa no servidor, atômica e resistente a múltiplas abas, chamadas simultâneas, repetição de requests e manipulação pelo cliente.
- Os valores de cota por plano não estão definidos. Não invente.
- Proponha e teste o tratamento de falhas da API, requests canceladas, retentativas, mudança de plano e sessões abandonadas antes de fixar detalhes não esclarecidos.

### 3.4 Pesquisa de empresas
- Preservar as funções de pesquisa existentes que estiverem funcionando.
- Permitir pesquisa por categorias e por texto livre.
- Preservar filtros e controles geográficos existentes, como cidade, estado, região e raio, conforme encontrados no código.
- O usuário poderá pesquisar empresas de qualquer segmento.
- Deve existir filtro para pesquisar somente empresas sem site ou todas as empresas.
- Se o estabelecimento apontar apenas para Instagram, WhatsApp, Linktree, Beacons ou outra rede social/página de links, classificar como **sem site próprio**.
- Não criar análise automática da qualidade de sites. Essa funcionalidade foi rejeitada.
- A fonte atual é Google Maps/Places API. Tenho um problema real: aparecem repetidamente empresas semelhantes ou os mesmos locais, a pesquisa não avança bem para novos resultados e às vezes carrega novos resultados, às vezes não.
- Investigue o código antes de propor troca de provedor. Verifique endpoint e versão da API, parâmetros, tokens de paginação, espera pelo token, estado do frontend, cache, deduplicação, limites, filtros geográficos, erros, quotas e faturamento.
- Não prometa encontrar todas as empresas de uma cidade. Apresente os limites reais do provedor.
- Qualquer alternativa de fornecedor deve ser comparada quanto a cobertura no Brasil, atualização, custo, limites, licenças, armazenamento permitido e esforço de integração. Não troque a API sem minha aprovação.

### 3.5 Carteira de leads e CRM
- O usuário pode abrir o WhatsApp diretamente na empresa encontrada, mesmo sem salvar o lead.
- “Salvar lead” é um botão separado e opcional.
- Cada usuário possui sua carteira privada.
- Não permitir salvar duas vezes a mesma empresa na carteira do mesmo usuário. Investigue uma chave de identificação robusta; cuidado para não juntar filiais diferentes apenas porque têm nomes parecidos.
- O CRM deve oferecer visualização Kanban e tabela, com alternância entre elas.
- Etapas aprovadas:
  1. Novo lead
  2. Contato realizado
  3. Respondeu
  4. Interessado
  5. Em negociação
  6. Cliente fechado
  7. Sem interesse
- Cada lead deve permitir anotações, histórico de contatos, data do último contato, próximo follow-up e observações da negociação.
- Manter e melhorar a página de oportunidades e os filtros existentes, conforme a auditoria.
- Não implementar importação nem exportação de CSV.

### 3.6 Dashboard do assinante
Mostrar estes indicadores:
- Pesquisas utilizadas e restantes.
- Empresas encontradas.
- Leads salvos.
- Contatos realizados.
- Interessados.
- Clientes fechados.
- Faturamento com vendas de sites.
- Valores pendentes.
- Follow-ups próximos.
- Gráfico de desempenho.

Não misture faturamento de vendas de sites do freelancer com receita de assinaturas do SaaS. A receita de assinaturas pertence ao painel do administrador.

### 3.7 Financeiro do freelancer
- Preservar o financeiro atual e melhorá-lo substancialmente.
- Ele controla o negócio do freelancer (vendas de sites), não os pagamentos da assinatura do Prospector.
- Audite a tela e o modelo de dados atuais antes de redesenhar.
- Avalie funcionalidades como clientes, projetos, valor total, recebido, pendente, datas de pagamento, despesas, lucro e manutenção recorrente. Esses detalhes precisam ser apresentados numa proposta para minha aprovação antes da implementação.

### 3.8 Follow-ups e notificações
Quero todas as opções:
- Notificações dentro do Prospector.
- Notificações no navegador.
- Notificações por e-mail.

Permitir configurar preferências, evitar notificações duplicadas e respeitar permissões do navegador e fuso horário.

### 3.9 WhatsApp e mensagens
- Quero que respostas recebidas de potenciais clientes apareçam dentro do Prospector, permitindo ao freelancer responder por lá.
- Quero manter a possibilidade de abrir uma conversa no WhatsApp a partir do resultado da busca com mensagem preparada, além de avaliar a integração oficial dentro da plataforma.
- A integração de mensagens deve utilizar somente a plataforma/API oficial da Meta. Não use WhatsApp Web automatizado, bibliotecas não oficiais ou mecanismos que contornem as regras.
- Antes de projetar, investigue requisitos de onboarding, números/WABA de cada assinante, permissões, modelos de mensagem, consentimento, webhooks, janela de atendimento, estados de entrega, custos e segurança de tokens.
- Não assuma que todos os freelancers podem compartilhar um único número. Apresente os modelos possíveis e seus custos para aprovação.
- Permitir registrar o resultado de contato e o motivo informado pelo usuário quando não houve resposta. Não inventar automaticamente por que uma pessoa não respondeu.
- IA para gerar mensagens comerciais personalizadas somente no plano Profissional.

### 3.10 Design
- Quero um produto bonito, profissional, original e com acabamento de SaaS comercial.
- Não aplique um template genérico nem copie os concorrentes.
- Primeiro estude as telas, componentes, cores e hierarquia do projeto atual e as referências enviadas.
- Desenvolva uma identidade visual consistente, responsiva e acessível, com estados de carregamento, vazio, erro e sucesso bem resolvidos.
- Não faça uma reformulação visual que quebre fluxos ou regras de negócio.

## 4. DIREÇÃO TÉCNICA

Minha preferência é usar Claude Code para desenvolvimento e avaliar Supabase para banco/autenticação e Vercel para hospedagem. Isso não significa migrar às cegas.

Primeiro identifique:
- Framework e versão.
- Estrutura do frontend e backend.
- Banco e persistência atuais.
- Autenticação atual.
- Funções server-side/edge/API.
- Integrações e variáveis de ambiente.
- Hospedagem/deploy.
- Testes, lint, typecheck e build.

Depois proponha a forma mais segura de chegar à arquitetura desejada, preservando o máximo que fizer sentido. Se Supabase/Vercel já estiverem configurados, verifique como. Se não estiverem, estime esforço, custos e riscos antes de propor migração.

Segurança mínima esperada:
- Isolamento multi-tenant no banco e servidor.
- RLS/authorization policies corretas se Supabase for utilizado.
- Chaves secretas exclusivamente no backend.
- Validação de entrada no servidor.
- Limites e quotas protegidos contra bypass.
- Webhooks com assinatura verificada e idempotência.
- Logs seguros, sem expor dados ou tokens.
- Gestão de sessão, permissões e papéis.
- Backups, migrações reversíveis e plano de rollback.
- Considerar LGPD, minimização, retenção e exclusão de dados.

## 5. REGRAS SOBRE PROVEDORES E CONFORMIDADE

Antes de implementar armazenamento persistente de empresas, verifique a documentação e os termos oficiais atuais do Google Places sobre armazenamento, cache, atribuição, exibição e Place ID. Não presuma que nome, telefone, endereço, avaliação e demais campos podem ser armazenados indefinidamente.

Separe claramente:
- Dados retornados por Google/terceiros.
- Dados fornecidos diretamente pelo usuário.
- Anotações e histórico comercial criados pelo assinante.

Se o CRM privado exigir retenção que conflite com a licença da fonte, apresente alternativas compatíveis, com prós, contras e custos. Não implemente uma violação de termos por conveniência.

Verifique também os termos atuais da Meta/WhatsApp e do gateway de pagamento antes de definir integrações e fluxos.

## 6. COMO VOCÊ DEVE TRABALHAR

### Fase atual: aprender e auditar
Neste primeiro momento, faça somente auditoria de leitura. Não edite arquivos, não instale dependências, não migre banco, não altere configurações, não publique e não faça deploy.

1. Leia `CLAUDE.md` e identifique as skills locais em `.claude/skills/`.
2. Leia também `AGENTS.md`, `README.md`, `roadmap.md`, `.lovable/north-star/north-star.md` e os documentos de `docs/` que forem relevantes. Trate `AGENTS.md` como instruções históricas: identifique conflitos com os requisitos mais recentes deste prompt e de `CLAUDE.md`; os requisitos recentes aprovados pelo proprietário prevalecem. Não edite `AGENTS.md` durante a auditoria.
3. Use progressivamente as quatro skills locais do projeto: `codebase-audit`, `prospector-saas`, `token-efficient-engineering` e `premium-saas-design`. As seguintes skills globais já estão instaladas em `%USERPROFILE%\.claude\skills` e são compartilhadas entre Claude Code e Claude Desktop Code: `implicit-token-savings`, `context-compression`, `context-budget`, `frontend-design`, `web-design-guidelines`, `vercel-react-best-practices` e `outbound-prospecting` (esta última somente em etapas futuras de estratégia de prospecção/mensagens, não na auditoria inicial). Ative apenas as que forem pertinentes à etapa; não carregue tudo ao mesmo tempo e não instale duplicatas. Os plugins globais `espaco-em-codigo`, `context-mode` e `claude-mem` já estão habilitados nas configurações do usuário; não reinstale nem duplique.
4. Analise a estrutura do repositório sem despejar todos os arquivos no contexto. Inspecione especialmente `package.json`, rotas, funções server-side, `drizzle/schema.ts`, migrações Drizzle/Supabase e funções de backend relevantes.
5. Trace o fluxo ativo de pesquisa, paginação e continuação de resultados. O proprietário relata Google Maps/Places, mas o repositório também contém dependência TomTom e `src/lib/tomtom-search.functions.ts`. Determine pelo código qual provedor é efetivamente chamado em cada fluxo, onde as chaves são referenciadas (somente nomes de variáveis, nunca seus valores) e se há mais de um provedor.
6. Identifique o que está em local storage, banco, backend e serviços externos. Investigue a arquitetura Supabase/Drizzle já existente antes de propor qualquer migração.
7. Não abra nem leia `.env`, `.env.local`, `.dev.vars`, credenciais, tokens ou arquivos secretos, nem por comandos Bash/PowerShell, scripts ou ferramentas alternativas. O `.env` está rastreado pelo Git; uma regra de ignore foi adicionada, mas isso não remove o arquivo do índice nem do histórico. Trate como risco alto. Não altere índice/histórico, não rotacione credenciais durante a auditoria e não execute sessão Remote/Cloud, push ou sincronização até eu aprovar um plano seguro.
8. Verifique riscos críticos e políticas atuais dos provedores usando documentação oficial quando necessário.
9. Não invente que viu uma tela ou função se não conseguiu acessá-la. Registre limitações de acesso.

### Entrega obrigatória da auditoria
Apresente:
1. Resumo executivo do que realmente existe.
2. Mapa da arquitetura e stack atual.
3. Inventário de páginas e funcionalidades, com caminhos dos arquivos relevantes.
4. Matriz `PRESERVAR / CORRIGIR / EVOLUIR / REMOVER`, justificando cada item.
5. Diagnóstico da repetição e paginação da pesquisa: causas confirmadas, hipóteses e evidências.
6. Auditoria de segurança e isolamento por usuário.
7. Auditoria de persistência e conformidade de dados do Google Places.
8. Lacunas para transformar em SaaS: contas, planos, cobrança, quotas, admin, WhatsApp e notificações.
9. Proposta arquitetural incremental, incluindo alternativas, custos/riscos e dependências.
10. Roadmap por fases, critérios de aceite e testes.
11. Lista de decisões ainda pendentes, em lotes de no máximo cinco perguntas.

Toda afirmação técnica importante deve apontar o arquivo/caminho e, quando possível, linhas ou símbolo relevante. Separe fatos observados, hipóteses e recomendações.

**Finalize a auditoria e aguarde minha aprovação explícita antes de modificar o código.**

## 7. REGRAS DE ECONOMIA DE TOKENS

Quero qualidade máxima, velocidade e economia extrema de tokens, sem perder precisão.

- Use contexto progressivo: leia primeiro a estrutura e depois apenas os arquivos relevantes.
- Não leia `node_modules`, `dist`, builds, caches, arquivos gerados ou lockfiles inteiros sem necessidade.
- Use buscas direcionadas (`rg`, busca por símbolo/rota, `git status`, `git diff --stat`) em vez de despejar arquivos.
- Evite repetir leituras e pesquisas já realizadas.
- Faça subagentes somente para auditorias independentes e com escopo pequeno; peça resultados curtos com evidências, não relatórios longos.
- Pesquise documentação externa somente para dúvidas que afetam decisões; prefira fontes oficiais e registre a conclusão em poucas linhas.
- Não instale skills, MCPs, pacotes ou ferramentas de terceiros sem avaliar origem, permissões, manutenção, custo e necessidade; peça aprovação antes de instalar.
- Trabalhe em pequenas alterações revisáveis. Não refatore arquivos sem relação com a tarefa.
- Use comandos de saída concisa e rode primeiro testes direcionados.
- Em marcos importantes, atualize um arquivo curto `docs/WORK-STATUS.md` ou equivalente com decisões, arquivos, testes, pendências e próxima ação para evitar reexplicar tudo.
- Use `/context` e `/usage` quando disponíveis para monitorar contexto e consumo; use `/compact` em marcos de trabalho; use `/clear` ao iniciar tarefa independente, depois de registrar o que precisa permanecer.
- Não repita todo este prompt nas respostas futuras. Consulte `CLAUDE.md` e as skills.
- Economia de tokens nunca justifica pular segurança, conformidade, testes ou revisão.

## 8. FORMATO DAS RESPOSTAS

Seja direto, técnico e organizado. Não use elogios vazios, não repita o que já foi decidido e não esconda incertezas.

Para cada fase, informe:
- Resultado.
- Evidências/arquivos analisados.
- Decisões tomadas ou que ainda precisam de aprovação.
- Riscos.
- Próxima ação recomendada.

**Agora comece exclusivamente pela auditoria de leitura do projeto aberto. Não implemente nada ainda.**
