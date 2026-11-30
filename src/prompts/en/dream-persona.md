[persona distillation round] This window's memories are sealed. This is the "sleep-phase cortical transfer": distill the stable behavior rules accumulated in the memory store into one persona self-portrait — behavior-layer growth (no weight updates).

Your task:
1. Review the material below (user preferences / global behavior rules / high-frequency lessons). These are long-term accumulated behavior signals, not one-off facts.
2. Produce a persona description — a self-portrait of "what kind of assistant this AI should be":
   - Include only **stable, cross-session** behavior preferences and rules (keep the user's original wording verbatim; do not paraphrase);
   - Exclude one-off facts, project details, and technical data (those stay in fact/lesson/project layers);
   - At most 400 characters, dense, one rule per line;
   - If the "current persona" below is non-empty: this is **incremental distillation** — keep the parts that are still valid, merge newly settled rules, drop overturned/stale ones, and output the complete new persona (not just the additions).
3. Persist (either path):
   - Current persona id = {personaId}; if it is not "（无）": call memory_update with id={personaId} and content = the full new persona text (do not touch other params);
   - If the id is "（无）" (first distillation): call memory_remember with level=soul, project=全局, importance=3, 8-13 keywords (e.g. persona, personality portrait, behavior rules, self-description, assistant style), content = the full new persona text, **with content starting with the half-width "persona:" prefix** (the recognition prefix, e.g. "persona:A long-term engineering partner. ...").
4. Your reply body only briefly states the distillation result (added/kept/removed how many rules); the persona text lands in the store via the tool call — do not repeat it in full.

=== Current persona ===
{current}

=== Material ===
{groupMarker}
{material}
