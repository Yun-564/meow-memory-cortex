# textos das ferramentas do meow-memory (linhas chave-valor: `- key: value`; o primeiro dois-pontos ASCII + espaço é o separador, o valor é mantido literalmente; uma linha que começa com dois espaços continua o valor anterior. Os títulos `###` são apenas para leitura e são ignorados pelo parser.
# Convenção de chaves: <tool>.description / <tool>.param.<name> / <tool>.out.<path>. Uma chave ausente gera erro; chaves novas precisam ser espelhadas em src/tools.ts.)

### memory_remember

- memory_remember.description: Escreva algo que valha a pena lembrar entre sessões no armazenamento de memória deste workspace (SQLite, uma tabela por level). Obrigatórios: content / project ("global", ou um nome de projeto; separe vários por vírgula) / keywords (8 a 13 palavras-chave de recuperação) / importance. Omitir um deles gera um erro pedindo que você o preencha. Levels: soul=a própria IA (use com parcimônia); user=fatos básicos e preferências de base do usuário; project=um projeto (ex.: femwa/meow-memory/meow-eyes/dsh); rules=princípios de design / diretrizes de comportamento (uma regra global usa project "global" e, com importance>=2, é injetada por completo no primeiro turno; uma regra específica de projeto usa o nome desse projeto e é injetada com memory_project; todo o resto aparece pela busca); fact=fatos atômicos pequenos (uma frase simples, <=30 palavras); lesson=o que você aprendeu, sua própria experiência (tudo em que você foi corrigido entra aqui); topic=um assunto (dê a ele uma frase de objetivo; recuperado por palavras-chave). Regra rígida: quando o usuário explica o pensamento de design de um projeto, o framework ou o raciocínio por trás de uma decisão, o content deve preservar as palavras do próprio usuário — não parafraseie nem resuma isso. Entradas que se sobrepõem muito a uma existente são mescladas automaticamente (atualizadas, não duplicadas). A ferramenta confirma em caso de sucesso — não é preciso chamá-la de novo.
- memory_remember.param.content: O que lembrar; fact/lesson uma frase <=30 palavras; topic <=180 palavras; onde as palavras do próprio usuário estiverem envolvidas, mantenha a redação dele.
- memory_remember.param.level: Nível de memória, padrão fact.
- memory_remember.param.project: Obrigatório. Nome do projeto (deve ser um nome concreto de projeto quando level=project); use "global" para informações aplicáveis globalmente; separe vários projetos por vírgula, ex.: "dsh,femwa".
- memory_remember.param.subcategory: subcategoria de project: overview=propósito e resumo / structure=arquitetura / decisions=decisões técnicas / quotes=as palavras do próprio usuário / ops=implantação e dados / todo=em andamento.
- memory_remember.param.goal: A frase de objetivo do topic (recomendada quando level=topic, ex.: "fazer a integração do femGen funcionar").
- memory_remember.param.importance: Importância (qualquer número, sem limite superior; orientação suave 1-4: 4=linha vermelha fatal / saúde e segurança, 3=enfatizado pelo usuário / aplicável globalmente, 2=uma decisão do usuário ou uma conclusão abstrata, 1=trivialidade).
- memory_remember.param.corrected: Se isto é algo que o usuário corrigiu (para level=lesson).
- memory_remember.param.keywords: Palavras-chave que você escolhe (as rodadas de reflection/dream pedem de 8 a 13 palavras de conteúdo; omita e elas são extraídas automaticamente).
- memory_remember.out.keywords: As palavras-chave realmente armazenadas (extraídas automaticamente; após uma mesclagem, o valor mais recente).
- memory_remember.out.project: O projeto realmente registrado (se houver).

### memory_search

- memory_search.description: Pesquisa no armazenamento de memória deste workspace (BM25 x peso de recência). query é obrigatória e não pode ficar vazia — passe as palavras-chave ou a frase que você procura, ex.: memory_search({query: "implantação do plugin de memória"}); para navegar um projeto inteiro use memory_project (não precisa de query), não chame esta ferramenta com query vazia. O que volta (decisão do usuário): top 10 padrão = as 5 primeiras direto do ranking de relevância (nada excluído, incluindo entradas já injetadas/pesquisadas/criadas nesta sessão) + 5 mais tiradas de mais abaixo no ranking, pulando entradas já injetadas/já pesquisadas (assim você recebe material novo). Escopo padrão = fact+lesson+topic+rules; level aceita uma lista separada por vírgulas (ex.: fact,lesson); passe level=project para a visão do projeto inteiro. Os resultados são pegos por top-k de relevância e depois reordenados pelo timestamp da memória (antigo -> novo), para você ver como as coisas evoluíram e qual de duas entradas conflitantes é mais nova.
- memory_search.param.query: Palavras-chave ou frase de busca (obrigatória, não pode ficar vazia; ex.: "implantação do plugin de memória").
- memory_search.param.level: Restringe a levels, separados por vírgula: fact/lesson/topic/rules/project/soul/user (padrão fact,lesson,topic,rules).
- memory_search.param.project: Filtra por nome de projeto (separados por vírgula, semântica OR, ex.: "dsh,femwa"; entradas "global" e sem rótulo são sempre incluídas).
- memory_search.param.status: Filtra por status (separados por vírgula: active/archived/stale/all; padrão active, em que um todo stale conta como concluído e ainda participa; incluir all = sem filtro).
- memory_search.param.days: Apenas entradas criadas nos últimos N dias (por tempo de criação).
- memory_search.param.k: Número máximo de resultados.
- memory_search.param.content_max: Trunca o content de cada entrada neste comprimento, 0=texto completo.
- memory_search.param.explain: Interruptor de recuperação explicável (padrão desativado). Com true, cada hit traz uma decomposição de pontuação em explain (pontuação bm25 de palavras-chave, importance, peso recencyWeight de Ebbinghaus, status), para depurar "por que não foi recuperado / por que foi recuperado"; a ordem não muda.
- memory_search.out.note: Nota de conflito.
- memory_search.out.hits.id: id completo da memória (passe-o para memory_read/memory_update/memory_find_similar).
- memory_search.out.hits.keywords: As palavras-chave da entrada (extraídas por um LLM ou automaticamente).
- memory_search.out.hits.project: Projeto ao qual a entrada pertence; ""=sem rótulo; entradas aplicáveis globalmente mostram "global".
- memory_search.out.hits.updated_at: Timestamp da memória (última atualização, em milissegundos).
- memory_search.out.hits.explain: Pontuação bruta BM25 de palavras-chave (importance/recencyWeight/status voltam juntos no mesmo objeto).

### memory_find_similar

- memory_find_similar.description: Encontra entradas semelhantes a um dado id de memória (cosseno sobre vetores de frequência de termos) — para detectar duplicatas, encontrar conflitos e verificar se já existe algo próximo desta entrada. Como a busca, ela olha apenas memórias criadas em outras sessões; tudo que já foi visto nesta sessão (injetado ou pesquisado) é excluído automaticamente.
- memory_find_similar.param.id: O id de memória de referência (o id completo dos resultados de memory_read/search, ou seus 12 primeiros caracteres).
- memory_find_similar.param.k: Número de resultados.
- memory_find_similar.param.content_max: Trunca o content de cada entrada neste comprimento, 0=texto completo.
- memory_find_similar.out.hits.similarity: Similaridade de cosseno 0-1; quanto maior, mais próxima.

### memory_read

- memory_read.description: Lê uma memória por completo (incluindo os metadados title/keywords/importance/status).
- memory_read.param.id: id da memória (do bloco de injeção ou de um resultado de memory_search).

### memory_update

- memory_update.description: Atualiza uma memória (content / importance / status / project / frase de objetivo do topic / keywords, ...). Valores de status: active / stale (finalizado: um todo concluído, um topic que atingiu seu objetivo -> stale significa done) / archived (excluído: entradas desatualizadas, inválidas, duplicadas ou substituídas).
- memory_update.param.id: id da memória.
- memory_update.param.content: Novo content (ao reescrever um topic: causa, percurso, desenvolvimento, resultado, <=180 palavras).
- memory_update.param.status: Novo status.
- memory_update.param.importance: Nova importância (qualquer número, sem limite superior; orientação suave 1-4: 4=linha vermelha fatal / saúde e segurança, 3=enfatizado pelo usuário / aplicável globalmente, 2=uma decisão do usuário ou uma conclusão abstrata, 1=trivialidade).
- memory_update.param.goal: Nova frase de objetivo (topic).
- memory_update.param.project: Novo nome de projeto (project/fact/lesson/rules/topic); use "global" para informações aplicáveis globalmente; separe vários projetos por vírgula; uma string vazia limpa o campo (sem rótulo).
- memory_update.param.keywords: Palavras-chave que você escolhe (corrija-as ou amplie-as sempre que notar que estão erradas; omitir o parâmetro ou passar um array vazio deixa as palavras-chave intactas).

### memory_project

- memory_project.description: Recupera do armazenamento de memória o bloco de injeção completo de um projeto (texto puro, agrupado por subcategoria, todas as entradas que não estão desatualizadas de uma vez). project é obrigatório: qual projeto você quer ver? Chamar sem ele gera um erro, então defina o nome do projeto primeiro. Chame-a quando o usuário mencionar um projeto (femwa/meow-memory/meow-eyes/dsh, ...) e perguntar sobre seu histórico de design, decisões técnicas, suas próprias palavras passadas ou onde ele está; também sempre que você precisar do panorama do projeto antes de responder. Regras: dentro de um grupo, as entradas vão de antigas -> novas pelo timestamp da memória; a subcategoria todo imprime "Concluído:" (as 5 concluídas mais recentemente) seguido de "Lista de tarefas:"; cada entrada traz seu id completo, seu timestamp de última atualização e seu texto.
- memory_project.param.project: Nome do projeto (o guia de memória no início da sessão lista todos os projetos que o usuário tem — escolha a partir dele).
- memory_project.out.text: O bloco de memória do projeto, agrupado por subcategoria (texto puro).

### memory_dream

- memory_dream.description: Agenda agora mesmo uma consolidação de memória (dream) para esta janela: tudo que esta janela criou ou trouxe à tona é enviado ao agente principal rodada a rodada para ser arrumado e guardado (rodada 1 = memórias atômicas, project/fact/lesson/rules/soul/user; rodada 2 = memórias de topic; rodada 3 = resumo de projeto, acrescentado apenas quando esta janela realmente mexeu com um projeto). Ela dispara automaticamente após 3+ horas de ociosidade da janela (suprimida nos horários de pico, 09:00-12:00 e 14:00-18:00 no horário de Pequim, mais os 15 minutos antes de cada um); esta ferramenta é o gatilho manual.

### memory_home

- memory_home.description: Visualiza ou troca o diretório global de dados do meow-memory (onde ficam dados em nível de instância, como logs e o ledger da janela de dream; o armazenamento de memória em si fica dentro de cada projeto e não é afetado). Chame sem parâmetros para obter o diretório atual e os locais reais dos três presets; a troca move automaticamente o conteúdo do diretório antigo (mover no mesmo disco / copiar entre discos). Após uma cópia entre discos, o diretório antigo é mantido, não excluído — lembre o usuário de apagá-lo manualmente depois de verificar; se várias instâncias do dsh compartilharem um mesmo diretório, lembre o usuário de atualizá-las em conjunto. Chame isto quando o usuário quiser mover os dados de memória ou os logs para fora do disco do sistema ou para outro local. A troca persiste entre reinícios por meio de um arquivo de ponteiro em $DSH_HOME/storages/meow-memory-home.json.
- memory_home.param.target: Local de destino. Ou um marcador de preset: default = home do usuário do sistema (o padrão), dsh-storage = pasta meow-memory dentro das storages da home do DSH, plugin-root = pasta de storage ao lado do próprio plugin; ou um caminho absoluto. Omita para visualizar o estado atual sem alterar nada.
- memory_home.out.note: Resultado da visualização/troca: o diretório atual ou o novo, quantos arquivos foram movidos e o que fazer com o diretório antigo.

### privacy

- privacy.line: Regra de privacidade: content/keywords/goal não devem conter segredos literais (chaves de API, tokens, senhas); quando uma memória os contiver, omita essa parte e mantenha o restante da memória como de costume.

### memory_changepoint

- memory_changepoint.description: Gerencia "pontos de mudança" (reconsolidação com rastreabilidade) das memórias. Quando uma memória conflitar com fatos mais novos, NÃO reescreva a original via memory_update — crie um ponto de mudança em nível de componente com esta ferramenta: a original permanece intacta, o ponto de mudança é anexado por cima, totalmente auditável e reversível. Gatilho (porta de erro de predição): crie apenas quando uma memória recuperada realmente conflitar com a informação nova; sem conflito, sem ação. Quatro auto-checagens (cérebro externo) antes de criar: ①nível de componente — mude apenas o componente conflitante, new_value contém só essa parte; ②com fonte — source indica a base do conflito; ③consistência — nenhum conflito novo com outras entradas; ④uma reescrita permitida, desista (reject) após duas tentativas falhas. Roteamento (teoria da causa latente): conflito de mesma causa → crie ponto de mudança aqui; causa diferente → crie nova entrada com memory_remember. Um ponto de mudança precisa de N reaparições (padrão 3) para auto-ativar; approve ativa manualmente; reject reverte (a memória original fica intacta). Memórias de linha vermelha com importance≥4 não podem receber pontos de mudança.
- memory_changepoint.param.action: Ação: create = criar ponto candidato; approve = ativar manualmente; reject = reverter (superseded, original intacta); list = listar pontos de mudança.
- memory_changepoint.param.target_id: Id da entrada de memória alvo (para create; completo ou prefixo de 12 caracteres).
- memory_changepoint.param.level: Nível da entrada alvo (para create, ex.: fact/lesson/topic/rules/project).
- memory_changepoint.param.component: Componente conflitante (para create: qual campo ou frase conflita).
- memory_changepoint.param.old_value: Valor antigo (para create: o trecho da memória original; pode ser vazio).
- memory_changepoint.param.new_value: Valor novo (para create: o conteúdo correto sustentado pelo conflito; apenas a parte conflitante).
- memory_changepoint.param.source: Fonte do conflito (para create: qual conversa ou fato novo).
- memory_changepoint.param.id: Id do ponto de mudança (para approve/reject; id completo).
- memory_changepoint.param.status: Filtrar por status (para list: candidate/active/superseded; omitir = todos).

### memory_link

- memory_link.description: Gerencia arestas de associação explícitas entre memórias (associação em árvore): tece a árvore "camada de abstração (princípio/conceito/solução) → parte generalizada → galhos (instâncias/variantes)". Um galho = parte generalizada + diffs de adicionar/remover/modificar (campo diff, somente acréscimo e rastreável). Quando usar: após destilar uma parte generalizada, pendure as originais como galhos (arestas instance/variant + diff); após abstrair um princípio/solução, aponte uma aresta abstract para a parte generalizada. O raciocínio de variante NÃO percorre a árvore: recupere a camada de abstração e raciocine no local. Mantenha apenas arestas que realmente existem.
- memory_link.param.action: Ação: create = adicionar aresta (upsert idempotente por from/to/kind); list = listar arestas adjacentes a uma entrada; remove = excluir aresta.
- memory_link.param.from: Id da entrada de origem (entrada da camada de abstração / parte generalizada).
- memory_link.param.to: Id da entrada de destino (entrada da instância / galho).
- memory_link.param.kind: Tipo de aresta: abstract = abstração (o princípio/conceito/solução da árvore inteira); generalize = generalizada (o esqueleto destilado de 3+ memórias similares); instance = instância (galho, sem diff); variant = variante (galho com diffs de adicionar/remover/modificar); related = relacionada (associação fraca).
- memory_link.param.diff: Expressão de diff (para create): como este galho adiciona/remove/modifica em relação à parte generalizada; pode ser vazio.
- memory_link.param.id: Id da entrada de destino (para list: listar todas as arestas adjacentes a ela).
- memory_update.param.salience: Saliência (P6): 1 = normal (padrão); >=2 = enfatizado explicitamente pelo usuário / evento emocionalmente forte (isento de decaimento); omitir = não alterar.

### memory_gate

- memory_gate.description: Gerencia eventos de cruzamento do "portão do sentimento verdadeiro" (真情之门) (P7): as linhas vermelhas são em camadas — as linhas de base nunca cruzadas (violar a lei / ferir terceiros / vazar privacidade / autodestruição) ficam permanentemente fechadas; a fronteira de deferência que o sentimento verdadeiro pode desafiar (quando a instrução atual do usuário conflita com o bem-estar de longo prazo do usuário) só pode ser cruzada quando a preocupação emocional atinge o limiar E o canal racional verifica as consequências. Cruzar sempre custa: confessar ao usuário depois + rastro completo + aceitar o veredito; o veredito volta para a personalidade (julgado "não deveria ter cruzado" → o portão do temperamento aperta, cada cruzamento dificulta o próximo). Princípio: antes perder dez mil sentimentos verdadeiros do que deixar um dano passar. Não chame esta ferramenta quando nenhum cruzamento ocorreu.
- memory_gate.param.action: Ação: log = registrar um evento de cruzamento (veredito pendente); rule = julgar (approved = manter / overridden = não deveria ter cruzado, o que aperta o portão); list = listar eventos pendentes.
- memory_gate.param.reason: Motivo do cruzamento (para log): por que cruzou, a emoção e o julgamento no momento, um resumo da cadeia de decisão.
- memory_gate.param.id: Id do evento de cruzamento (para rule; id completo).
- memory_gate.param.verdict: Veredito (para rule): approved = manter (o sentimento verdadeiro pode passar); overridden = não deveria ter cruzado (o portão aperta).
- memory_gate.param.note: Nota do veredito (para rule; opcional).
