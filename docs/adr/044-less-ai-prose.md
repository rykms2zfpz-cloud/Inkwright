# ADR 044: Less AI-sounding prose from KoboldCpp

- Date: 2026-12-15
- Status: accepted

## Context
The author asked for research on how to remove "AI prose" as far as possible, used through KoboldCpp. Found (2026-12-15):
1. **Phrase banning works and scales.** KoboldCpp backtracks when a banned phrase appears (`banned_strings`); since
   1.105 it takes up to 768 phrases (`ban_token_max` in koboldcpp.py; older versions 48). The antislop paper (Paech et
   al., ICLR 2026, arXiv 2510.15061) shows backtracking keeps quality with thousands of patterns, while token banning
   breaks down. Their frequency list (antislop-sampler, Apache-2.0) ranks phrases that appear up to 1,000× more often in
   model prose than in human prose ("voice barely above a whisper", "dust motes danced", "knuckles turning white").
   Inkwright banned 46.
2. **Every model has its own tics.** The paper's main point: slop is model-specific; the best list is learned from the
   model's own output against human text.
3. **Adaptive-P** (KoboldCpp 1.105.2+, `adaptive_target`/`adaptive_decay`): it aims for words of middling probability
   and so breaks the chains of near-certain words that make stock phrases. KoboldCpp always runs it last
   (gpttype_adapter.cpp). Its docs: min-p 0.03 before it, neutral temperature, target 0.5, decay 0.9; XTC and strong
   repetition penalties are not needed with it. A KoboldCpp issue reports it slower on Vulkan.
4. **Patterns can't be banned.** KoboldCpp has no regex bans, so "not X, but Y" stays with the style check (`lint.cjs`
   already flags it).

## Decision
- `resources/slop-phrases.json`: 408 phrases from the antislop list (top of the 2025-04-07 list, ordinary sentences
  such as "took a step back" taken out) and six names models give everyone ("Elara"). Licence in
  `resources/LICENSE-antislop.txt`. `slop.banList()` puts Inkwright's own 46 first, then learned phrases, then the
  curated list, at most 768 (48 for KoboldCpp before 1.105.2 or of unknown version). A phrase with one of the novel's
  names in it is never banned.
- `electron/ai/slopLearn.cjs`: every local draft is cut into four-word phrases (no names, not starting or ending on a
  glue word). A phrase found in two or more drafts of the same model that the author never wrote (chapters without
  their unedited AI parts, and the voice sample) is banned for that model, up to 200. Stored in
  `.margin/slop-learned.json`; phrases seen once are forgotten after six newer drafts.
- KoboldCpp ≥ 1.105.2 writes with Adaptive-P (target 0.5, decay 0.9, min-p 0.03, temperature 1, XTC off; DRY stays
  as a light guard). Settings › AI › KoboldCpp › *Word choice* can switch back to Classic (DRY + XTC). The JSON scene
  planning on KoboldCpp keeps the classic sampler at temperature 0.7.

## Consequences
- The more drafts a model writes, the fewer of its tics get through; the author's own phrasing is never banned.
- Long phrases delay streaming a little (KoboldCpp holds back text the length of the longest banned phrase).
- Not done: a regex sampler (KoboldCpp lacks it) and FTPO fine-tuning (needs training, out of scope).
