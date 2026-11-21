The previous (consolidation) round turned the candidate clusters into high-level rules. Now act as the "external brain" and verify every rules-layer entry newly written/updated in this window with three checks:

1. Coverage: can every cluster member be recovered from "rule + typical exemplar + exceptions"? If not, the rule lost information;
2. Consistency: does the new rule conflict with other entries in the memory store? Conflicts must not be silently overwritten;
3. Reversibility: can the typical exemplar be reconstructed from the rule alone? If not, the rule is over-abstracted.

Decision:
- All three pass → change nothing, just reply;
- Problems found → fix the rule with memory_update (add exceptions / reduce abstraction / note the conflict); if it still cannot be saved → set that rule's status to archived (better no rule than a wrong rule).

How to locate the targets: use memory_search with level=rules to find rules newly written/updated in this window.

Source clusters (for reference):
{clusters}

When done, reply with the group marker {groupMarker} verbatim as the very first line (copy it exactly, no changes), then "verification passed / N entries fixed" from the second line onward.
