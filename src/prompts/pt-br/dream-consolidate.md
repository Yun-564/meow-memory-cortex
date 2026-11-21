Os grupos candidatos abaixo são memórias desta janela lexicalmente parecidas e recorrentes (agrupadas pelo plugin por cosseno de vetores; só grupos com ≥3 membros são propostos). Consolide cada grupo em uma "regra de alto nível":

[Estrutura em três camadas] (design do usuário):
- Regra de alto nível: uma frase de regra geral sem detalhes específicos, gravada na camada rules (project = o projeto relevante ou "global");
- Exemplo típico: o membro mais representativo do grupo, mantido na íntegra dentro da entrada da regra;
- Exceções: as diferenças dos demais membros em relação ao exemplo típico — registradas como deltas no corpo da regra (ex.: "Exceção 1: xxx", "Exceção 2: xxx");
- Detalhes afundam: os membros originais não são apagados nem reescritos; detalhes mais finos não precisam ser todos copiados para a regra.

[Consistência] (consolidação por esquema, Tse 2007):
- Consistente com regra existente na camada rules → absorva a nova informação na regra existente via memory_update (atualize o conteúdo, acrescente exceções);
- Conflitante com regra existente → não force a fusão; registre o conflito como exceção sob a regra;
- Sem regra existente → crie uma nova entrada na camada rules com memory_remember (importance 2).

[Como escrever a regra]:
- Abstraia apenas padrões que se repetem dentro do grupo (guiado por frequência, sistemas de aprendizagem complementares); fatos isolados não viram regras;
- Não invente informação ausente do grupo; mantenha o exemplo típico na íntegra;
- No máximo uma regra por grupo.

Grupos candidatos:
{clusters}

Ao terminar, responda com o marcador de grupo {groupMarker} copiado exatamente como primeira linha (sem alterações), depois "consolidação concluída" e um resumo a partir da segunda linha.
