# ADR 129: Every prompt fits the model's window

- Date: 2026-12-24
- Status: accepted (the author: "ensure that there is a sufficient token and memory limit")

## Problem
A model on this PC reads only as much as its window holds (Context size, 16,384 tokens by default). When a prompt was longer, Ollama dropped the start of it without a word: the rules and the plan.
On a made-up novel with 200 chapters the planner sent 32,800 tokens, the whole-chapter writer 45,400 and the director 16,700, each plus the answer. The brainstorm helper had a fixed window of 8,192 whatever the author set.
An answer that ran out of room was cut off, could not be read, and was asked for again in exactly the same way. Thinking models (qwen3) also spend the answer's tokens on thoughts: 480 tokens and 18 seconds for a one-word answer, against 12 tokens and 0.6 seconds without.

## Decision
1. `ai/fitWindow.cjs` counts every local prompt before it is sent, with room for the answer. Too long: the oldest messages of the conversation go first, then the middle of the message, with a mark the model can see. The rules, the start and the task at the end stay. The author is told how many words were left out.
2. This is the safety net. What a prompt should carry is chosen before that, by meaning (ADR 130).
3. An answer that ended because it ran out of room gets twice the room on the second try.
4. The brainstorm helper uses the author's Context size and has 2,000 tokens for a merged entry (900 before). Short jobs switch thinking off.
5. The window is never raised by itself: a larger one can push the model out of the graphics card's memory and make it many times slower. That stays the author's choice in Settings.

Tokens are estimated at 3.6 characters each. The minor check (a safety gate) is not changed.
