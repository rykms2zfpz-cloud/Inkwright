# ADR 128: Only accepted facts go into the plan

- Date: 2026-12-24
- Status: accepted (the author: "weird facts added to it which I never accepted which somehow change the whole story")

## Problem
Every answer of the planning AI was written into the plan and the Story Bible at once, and its instructions told it to "fill obvious consequences yourself". So its inventions became canon, and every later prompt built on them.
"You decide", "Fill" and the final check worked the same way, and values the author had decided could be replaced without a word. The merge of brainstorm cards was checked for lost names, never for added ones.

## Decision
1. **A check in code, not in a prompt** (`core/accepted.cjs`). Each sentence the AI wants to save is compared with what the author wrote or picked in this step. All its content words must come from there (word endings and irregular verbs are evened out),
   or be a name the plan already has, or an ordinary word of the question. The AI's own question does not make a name true. No model is asked: one that invents a fact also claims that the author said it.
2. **The rest waits** in `.margin/inkwright/plan-proposals.json`, not in `setup.json`, because everything there is canon for all prompts, and Margin reads that file too. The Plan page shows it with Accept, Change and Reject.
3. **Replacing or shortening a decided value always waits**, and so does everything from "You decide", "Fill" and the reviews. A problem from the final check is settled only when its fix is accepted.
4. **The AI is told**: `[WAITING]` is not decided, `[REJECTED]` is false in this story. A rejected proposal that comes back in the same words is dropped.
5. **Merging cards:** sentences that no card and no comment says are sent back once; what stays is shown under "Not in your cards".

## Consequences
The check is strict: a retelling with other words sometimes waits although it means the same. One click too many is better than one false fact.
A sentence made only of the author's words can still twist their meaning; the check can't see that. Facts saved before this version are not marked, because nothing recorded where they came from.
