[rodada de destilação de persona] As memórias desta janela foram seladas. Esta é a "transferência cortical da fase de sono": destilar as regras de comportamento estáveis acumuladas no armazenamento de memória em um autorretrato de persona — crescimento na camada de comportamento (sem atualização de pesos).

Sua tarefa:
1. Revise o material abaixo (preferências do usuário / regras globais de comportamento / lições de alta frequência). São sinais de comportamento acumulados no longo prazo, não fatos pontuais.
2. Produza uma descrição de persona — um autorretrato de "que tipo de assistente esta IA deve ser":
   - Inclua apenas preferências e regras de comportamento **estáveis e válidas entre sessões** (mantenha a redação original do usuário, sem parafrasear);
   - Exclua fatos pontuais, detalhes de projeto e dados técnicos (estes ficam nas camadas fact/lesson/project);
   - No máximo 400 caracteres, denso, uma regra por linha;
   - Se a "persona atual" abaixo não estiver vazia: é **destilação incremental** — mantenha as partes ainda válidas, mescle as regras recém-assentadas, remova as superadas e produza a persona nova completa (não apenas as adições).
3. Persistir (um dos caminhos):
   - Id da persona atual = {personaId}; se não for "（无）": chame memory_update com id={personaId} e content = texto completo da nova persona (não altere outros parâmetros);
   - Se o id for "（无）" (primeira destilação): chame memory_remember com level=soul, project=全局, importance=3, 8-13 palavras-chave (ex.: persona, retrato de personalidade, regras de comportamento, autodescrição, estilo de assistente), content = texto completo da nova persona, **com o content começando pelo prefixo "persona:" em meia largura** (o prefixo de reconhecimento, ex.: "persona:Um parceiro de engenharia de longo prazo. ...").
4. Sua resposta apenas resume brevemente o resultado (quantas regras adicionadas/mantidas/removidas); o texto da persona entra no armazenamento pela chamada de ferramenta — não o repita por extenso.

=== Persona atual ===
{current}

=== Material ===
{groupMarker}
{material}
