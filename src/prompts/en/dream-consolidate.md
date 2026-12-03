The candidate clusters below are memories from this window that are lexically similar and recurring (clustered by the plugin via vector cosine; only clusters with ≥3 members are proposed). Consolidate each cluster into one "high-level rule":

[Three-layer structure] (user's design):
- High-level rule: a general rule sentence with specifics stripped, written to the rules layer (project = the relevant project or "global");
- Typical exemplar: the most representative member of the cluster, kept verbatim inside the rule entry;
- Exceptions: each other member's differences from the typical exemplar — recorded as deltas in the rule body (e.g. "Exception 1: xxx", "Exception 2: xxx");
- Details sink down: the original members are not deleted or rewritten; finer details need not all be copied into the rule.

[Consistency] (schema consolidation, Tse 2007):
- Consistent with an existing rules-layer rule → absorb the new info into the existing rule via memory_update (update content, append exceptions);
- Conflicting with an existing rule → do not force-merge; record the conflict as an exception under the rule;
- No existing rule → create a new rules-layer entry with memory_remember (importance 2).

[Rule-writing guidelines]:
- Abstract only patterns that recur within the cluster (frequency-driven, complementary learning systems); isolated single facts do not become rules;
- Do not invent information absent from the cluster; keep the typical exemplar verbatim;
- At most one rule per cluster.

[Tree weaving] (P6 tree association, user-decided design):
- After distilling the rule / generalized part, weave the tree with memory_link:
  - rule entry → typical exemplar entry: kind=generalize (the generalized part);
  - rule entry → other member entries: kind=variant, diff = that member's add/remove/modify differences vs the generalized part (one sentence);
  - if the whole cluster can further elevate into a principle/concept/solution → record it separately (rules or topic), point kind=abstract at the rule entry;
- Variant reasoning does NOT traverse the tree: for new events, retrieve the abstraction layer and reason on the spot; only hang a branch when it is solvable (new entry + variant edge + diff);
- Only hang edges that really exist; never weave a tree from a single isolated memory (the >=3 threshold is guaranteed by clustering).

Candidate clusters:
{clusters}

When done, reply with the group marker {groupMarker} verbatim as the very first line (copy it exactly, no changes), then "consolidation complete" and a summary from the second line onward.
