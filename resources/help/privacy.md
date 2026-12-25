# Privacy and explicit chapters

- Your novel stays in your folder on your PC. Inkwright has no account and no server.
- Text goes to Claude only when you use a Claude feature, and only through your own Claude sign-in.
- Ollama runs on your PC; nothing leaves it.
- **Look up ratings online** (Reference books) sends the titles and authors of your books to Claude, which searches the web for them. It only runs when you press it.

## Explicit chapters
Claude's rules don't allow sexually explicit content, and it is your own Claude account at risk. So Inkwright has a firewall:

- Mark a chapter as explicit with the 🔒 button in the chapter list.
- From then on, no text from that chapter (or its older versions in History) is sent to Claude, not even a copied passage. The step stops with a message instead.
- The mark follows the text: a chapter you bring back from “Deleted”, or rename in the Explorer, stays explicit, and the check before an export looks at it. Inkwright knows it by its text, if at least half of it is still the same. If you take the mark off yourself, it stays off.
- Explicit chapters only go to Ollama running on this PC, with a model you downloaded (never a cloud model).

## Minors are never in sexual scenes
Changes by the Claude agent get the same check when you accept them, if their text is sexual; a blocked change stays in the review.

Before and after a sexual scene is written, Inkwright checks three ways that no character in it is, or could be, under 18: the ages in your Story Bible, the words in the scene card and the text, and a check by the local helper model. If anything is unclear (a missing age, for example) it stops and tells you what to fix. The same check runs again before an export. This check cannot be turned off, and it also runs when you let sexual scenes [fade to black](write.md).

See also: [Setting up the AI](ai-setup.md).

## Crash reports
Crash reports stay on this PC and never contain your book's text, folder names or your user name. Nothing is sent
unless you copy a report and send it yourself. See [Settings](settings.md#crash-reports).
