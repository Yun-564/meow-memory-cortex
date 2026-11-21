A rodada anterior (consolidação) transformou os grupos candidatos em regras de alto nível. Agora atue como o "cérebro externo" e verifique cada entrada da camada rules recém-escrita/atualizada nesta janela com três checagens:

1. Cobertura: todo membro do grupo pode ser recuperado de "regra + exemplo típico + exceções"? Se não, a regra perdeu informação;
2. Consistência: a nova regra conflita com outras entradas da memória? Conflitos não podem ser sobrescritos em silêncio;
3. Reversibilidade: o exemplo típico pode ser reconstruído só a partir da regra? Se não, a regra está superabstrata.

Decisão:
- As três passam → não altere nada, apenas responda;
- Há problemas → corrija a regra com memory_update (acrescente exceções / reduza a abstração / registre o conflito); se ainda assim não der para salvar → defina o status da regra como archived (melhor sem regra do que com regra errada).

Como localizar os alvos: use memory_search com level=rules para achar regras recém-escritas/atualizadas nesta janela.

Grupos de origem (para conferência):
{clusters}

Ao terminar, responda com o marcador de grupo {groupMarker} copiado exatamente como primeira linha (sem alterações), depois "verificação aprovada / N entradas corrigidas" a partir da segunda linha.
