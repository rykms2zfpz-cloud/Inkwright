# What's new

## 1.25.4
- **Fixed: Make an Ollama version** of a voice you trained stopped with an error soon after it began. It now runs through and shows how far it is.
- **Fixed: two versions of a chapter.** When a sync program lost the stored text of one of them, the merge treated it as if you had deleted everything. The merge now waits until the text is back. **Restore** tells you when a version's text is missing and changes nothing.
- **Fixed: novels that Margin made.** Margin's list of voices no longer stops Inkwright from writing a chapter, and Inkwright no longer touches that list.
- **The story setup saves again by itself** when Windows holds the file for a moment.

## 1.25.3
- **Newer engine inside.** Inkwright now runs on the current version of Electron, the program part that shows its window. It brings its current security fixes.
- **Calmer movement.** Panels, buttons and cards all move at the same two speeds.

## 1.25.2
- **Fixed: missing letters after saving.** When a heading, a quote, a list item or a table cell ended with **bold** or *italic* words, its first letters could go missing in the file: "The **lamp**" became "e **lamp**". You saw it only when you opened the page again. Pressing Enter in a table cell could lose the whole table. Both keep every word now. Normal paragraphs were never affected. Letters that are already missing don't come back by themselves: please look over such lines in your Story Bible and notes. **History**, beside the text, may still have an older copy.
- **Fixed: words in the wrong place while changing chapters.** A key pressed in just the instant when another chapter opened could get lost, or put one chapter's text into the other's file. It was rare. Words now always stay in the chapter you typed them in. If a chapter ever looked wrong to you, **History** has its older text.
- **Fixed:** a click on the chapter that is already open no longer takes your cursor away.
- **Ideas appear one by one.** With Claude, the first of eight ideas is there after about 4 seconds; before, you waited until all were finished. In the story cards you can keep one at once, and **Stop** keeps what came.
- **Smoother writing in long chapters:** typing, the chapter list, the style checks and saving no longer get in each other's way.

## 1.24.0
- **Start your story setup anywhere.** Begin with a character, a feel, a genre or whatever you already have, and open the pages in any order. **Change the order** moves them around.
- **Suggestions follow your story.** They build on what you already chose and say why. Change something big, and Inkwright asks: **Your story changed. New suggestions?** What you kept or wrote yourself stays.
- **A hero who changes.** Choose who your hero is at the start and at the end, what changes them and when. The arcs page then offers the turn, such as a bubbly heroine who becomes a villain.
- **Romance that runs through the story.** In a romance, every arc has a step between the two. Other bonds can have their own steps too.
- **Power doesn't have to cost anything.** The power page asks once: no, only effort, sometimes or always. With "No", no later question asks about a price.
- **One clear question about the feel:** pick one or two of 28, such as *Cozy slow burn*, *Underdog* or *Clever schemer*. Simple bars fine-tune it: slow or fast, dark or light, safe or dangerous, serious or funny. The planner and the writer follow it.
- **Clearer cards:** about 60 cards that read like riddles are gone, others are reworded, and 160 new ones are in.

## 1.23.0
- **A shelf for story bibles** (Reference books › Story bibles): add a folder with story bibles of books you own, search all of them at once, and copy what gives you an idea. The shelf stays on this PC, and no AI gets anything from it.
- **About 500 new ideas in the story setup:** places, questions, events, opponents, climaxes, gains, bonds and last lines for every kind of arc, and more wants, secrets and ties for your people and names, costs and signs for your power ladder.

## 1.22.0
- **A Story Bible that fits your genre.** A villainess needs the routes of her game, a cultivator the price of a pill, a mystery its clues. The last page of the story setup shows such extra sections for 17 kinds of stories and marks what fits yours. You tick what you want; **Export to Story Bible…** adds them as questions, and the Plan page lists what is still open. For a novel you already have, open **Cast › Export to Story Bible… › Sections for your genre**.
- **Your own sections:** give one a name, write the lines it should ask for, and say whether they are secret or change during the story.
- **Secrets stay secret.** A line that begins with **Secret:** is for planning only. The AI that writes your text never gets it.
- **Untick a kind of section and it rests:** the text stays in your Story Bible, but no AI reads it. Tick it again and everything is back.
- **The writer knows how things stand.** For each scene it gets the few lines that matter, as they were before that chapter. **Context** in Write shows which, and why.
- **After each chapter** the AI looks at what your sections follow, such as a death flag, a realm, or who knows the secret. What has changed waits in **Write next › Continuity** for your yes. It also points out typical mistakes. Claude does this best; small local models miss things.
- **How things stood after chapter 12?** The same box shows it, and **Change** lets you set a line yourself.

## 1.21.0
- **Revise open chapter asks you about every change.** Your chapter stays as it is until you accept. A window shows the old words beside the new ones; leave out what you don't like with a click, or with the keys J, K, A and R. Close it whenever you want: the revision waits under **Write next** and on **Today**. Where you wrote something yourself meanwhile, your words stay.
- **Better revisions with a model on your PC.** It gets small parts now. Before, it often left out a third of a scene, and Inkwright said that there was nothing to change. If a part can't be used, Inkwright tells you.
- **Whisper in a rehearsal** (Story outline › Rehearse a scene): choose *Only Teo* beside the direction, and Teo alone learns the secret. The others know nothing until somebody says it aloud. **Make beats…** also succeeds more often.
- **An explicit chapter keeps its mark** when you bring it back from Deleted or rename it outside Inkwright. So the age check no longer skips it.
- **Star systems keep their places in a galaxy** when you add or remove others, and so do distances and travel times.
- **Fixed:** when the AI had rewritten several paragraphs in a row, the list of changes could put the wrong ones side by side. Leaving one out could then lose text or double it. This was also so for the Claude agent and Rewrite selection.
- **Fixed:** a chapter title with an invisible line break in it (from a copied text) made a broken heading.
- **Fixed:** a revision by your local model was counted as Claude's in the record of who wrote what.

## 1.20.0
- **A calmer menu:** new icons that all look alike, and groups that fold when you click their name. The star beside a page keeps it at the top, under Favourites. Ctrl+K still finds every page.
- **Every page looks the same way:** one size for the titles, the same small icons, space between a name and its field, and one main button that shows the next step. The scroll bar of Story outline and Help is at the edge of the window now.
- **Settings has a search.** Type a word like *font*, *dark* or *backup*, and only what fits stays on the page. Ctrl+K finds settings too.
- **Long forms are easier to get around:** a list at the side of Settings, a character's Psychology and the laws of a place takes you to a section. Sections fold with a click on their title, also in Skills and in Levels and loot, and Inkwright remembers which.
- **Today:** your novel now opens with one page that says where you stopped and what is waiting: drafts, contradictions, last night's run, the next release, and one suggested next step. Every line is a button. Do you want the chapter at once? Choose Settings › Editor › A novel opens with › Write.
- **Who is where** (Roadmap): a table of every scene against your people, places and groups, filled in from your chapters. Click a square to correct it, or a name to see only its scenes.
- **Universe:** hide groups of towns on a region map, or show only those where a scene plays. Every place now lists its scenes.
- **What if…** (Cast › Skills › Tree): try skills in a copy and see what opens, what breaks and what it costs. Nothing is saved until you take it over. **Colour by use** shows the skills your chapters have forgotten.
- **Publish** suggests a time for each coming chapter, another one every day. The status bar shows how many chapters you have in the buffer.
- **Roadmap › Timeline** can show one lane per faction or region, as told or as it happens.
- **Drafts:** all versions of a part in one list, and “Keep only the accepted versions” to tidy up. **Bring back** returns the others.
- **Revise** shows for each chapter which setups are still open for the reader at that point, and where they come back.
- **Only point out, never rewrite** (Settings › Editor): the checks stay, but no AI changes the text of a chapter you have.
- **Write › Style** shows repeated words and heavy sentences first; the rest is folded.
- **Story moment** in Write › Notes puts a sentence of yours on the Roadmap as an event, and Images can paint it.
- **Wide banner** in the Cover studio (Book) cuts a banner for your Patreon page from the cover picture, with or without the title.
- **Fixed:** a damaged data file could leave a white window. Inkwright now sets such a file aside and takes the last good copy; and if a page fails all the same, only that page says so.
- **Fixed:** Story outline: what you changed while the AI outlined an arc was lost, an open form could save over another scene or arc, and a scene without a title was thrown away.
- **Fixed:** the Notes desk could change the text of a chapter. It now changes planning files only; for a chapter it leaves a note on the passage.
- **Fixed:** two pages side by side: keys typed in the chapter no longer vote in a comparison on the other page, and the Roadmap and Revise follow what changes beside them.
- **Fixed:** with the keyboard alone, tick boxes and sliders did not show that they were chosen.
- **Fixed:** “Colour by use” now finds skills of two words or more in small letters too, and release times no longer go past midnight.
- **Fixed:** the review of a finished draft opened again each time you came back to Write.
- **Fixed: numbers of the story.** Approving changes from several chapters no longer takes back what the later ones added. Starting values such as “1,000” or “40%” are no longer lost at the first change.
- **Fixed:** the check for dead characters who act finds names such as Élodie or Zoë, and Plot lines no longer counts “Ash” inside “washed”.
- **Fixed: people and places of one name.** Two characters called John, or a valley and a man called Vale, no longer share one codex entry. A renamed character keeps the old name as an alias, and the codex entry follows.
- **Fixed:** aliases can be typed with spaces and commas. On the Roadmap, Accept, Ignore and Snooze no longer lose what was typed or dragged just before. Ties to a deleted character no longer show another person.
- **Fixed: map for readers.** A place that stands only in a hidden comment typed into the editor no longer shows on the map for readers.
- **Fixed: covers.** Long titles stay on the spine and no word is cut in two. The back cover text gets smaller before it reaches the white box for the barcode, and a warning says when it is still too long. Letters typed quickly in a long novel are no longer lost, and the e-book no longer gets a flat title when the 3D one is not made yet.
- **Fixed: files from Word and Obsidian.** Word files with Track Changes no longer lose chapters, and moved text comes over once. Obsidian's properties stay out of the story. In a Story Bible, headings such as “Appearance” no longer become characters.
- **Fixed: text for readers.** Numbered lists keep their numbers, an emptied heading no longer prints “#”, and an empty stat block no longer swallows text when read aloud.
- **Fixed: statistics.** Day and month are no longer mixed up in one file, empty cells don't count as 0, and Release says when dates can't be read.
- **Fixed:** renaming a chapter from “Wait” to “Wait.” left the old heading, and in a chapter with Obsidian properties the new heading came before them.
- **Fixed:** style checks and numbers took the text in system windows and stat blocks for prose, also for repeated words, dashes and class names.
- **Two pages side by side** on a wide 21:9 monitor (status bar › Two pages): the outline beside the text, the roadmap beside the map, a character beside a chapter. What you choose on one side opens on the other.
- **Move a scene to another chapter** in the Story outline: drag it by its dots, or pick the chapter under the pencil.
- **Rehearse a scene** (Story outline › The scenes): two to four of your characters play it on your PC, turn by turn, and you steer. You get a list of beats for a planned chapter, never text for the book.
- **Back and Forward:** the arrows at the top left, Alt+← and Alt+→, or the side buttons of your mouse. A page comes back as you left it, with the same chapter or sheet open and at the same place.
- **Every name is a door:** the names of characters, places, factions and chapters can be clicked on most pages, also inside longer texts such as the outline. Rest the mouse on a name to see its card. Click it to open its page, and press Alt+← to come back.
- **Locked cards:** in the Roadmap and the Story graph a drag now moves the picture, never a card by accident. Press E, or click the lock, when you want to move cards or connect them.
- **What the writer saw:** in the review of a draft, a thin bar over each part shows what filled its prompt: your rules, the scene, the codex, the text so far. Click it for the numbers and the entries it was given. Handy when a part forgets something.
- **Undo outside the editor:** Ctrl+Z now takes back what you deleted, moved or changed on the Roadmap, Story outline, Cast, Power system, Universe, Story graph, Revise and Notes desk, and also what the AI worked out. After a deletion the message has an **Undo** button, so Inkwright asks “Are you sure?” less often.
- **Easier to read on a wide screen:** lines of text stop at about 75 characters, and Cast opens at the sheet you looked at last instead of half empty.
- **Empty pages help you start:** they say what the page is for, with one button to begin and an example.
- **The Roadmap opens where you are writing:** at the newest chapters, large enough to read. The fit button still shows the whole map.
- **Images** says once why people can't have a portrait yet, instead of the same sentence for everybody.
- **Fixed:** changes on a character sheet that you had not saved were lost when you went to another page. Now they wait for you.
- **Fixed:** Write opened the last chapter each time, instead of the one you were working on.
- **Fixed:** on a few planets the capital was missing from the map of its own region.
- **Fixed:** in Ctrl+K, a mouse that only lay there could pick another line just before you pressed Enter.
- **Fixed:** the small model for the search by meaning was offered as a writer, for example in Story outline. It can't write, so it is no longer in those lists.
- **Names sound right** (the speaker above the page › Say names right…): write an invented name the way it should sound, listen to it, and keep it. The voice then says it that way every time, in this novel. Your text stays as it is.
- **Take only the changes you like** (Write › Rewrite selection, and the Claude agent): every changed sentence is marked. Click it to keep your own words there, and use the rest. In a rewritten passage the keys J, K, A and R do the same.
- **Fixed:** italics and bold words in a passage got lost when the AI rewrote it.
- **Ctrl+K finds names however you type them:** “cafe” finds “café”, and “Xaelith” finds “Xae’lith”.
- **Search by meaning keeps up by itself:** once your novel has been read, new chapters are read in a quiet moment, when nobody is at the PC and no task runs. It uses the processor only, never the graphics card. A renamed novel no longer has to be read again.
- **Fixed:** chapters from Notepad and some other programs (with Windows line endings) were left out of the search by meaning and could be cut wrongly elsewhere.
- **Your text is safer:**
  - What you wrote in another program while Inkwright was closed is always kept in History.
  - History starts a new step when many words go, and before the AI rewrites a passage. Before, ten minutes were one step, and what you deleted in them was gone.
  - **Revise open chapter** no longer overwrites what you type meanwhile. Your text stays, and the revision joins it where it can.
  - A chapter deleted right after typing no longer comes back. Changes to the plan stay when the AI is still thinking.
  - Renaming keeps the number of files like “Chapter 1” or “01 Dawn”, and no longer eats the first paragraph under an empty heading.
  - Stat blocks and boxes with heavy lines keep their numbers when a chapter is revised.
- **Readers get exactly what you wrote,** in the e-book, the PDF and every copy:
  - Comments (`<!-- … -->`) are for you only. They no longer appear in any copy or export, and their words don't count.
  - Square brackets, stars and signs like < look as you typed them, also in chapter titles.
  - Quotation marks after a dash and at the start of italics curl the right way, in the book and while you type.
  - Tables and links in the text are no longer printed as code, and boxes with heavy lines stay in one piece. You are told when a picture in the text is left out.
  - Bold and italics that overlap no longer break the e-book, plain text has no formatting signs left, and a missing cover file is reported.
  - Author's notes are pasted as proper paragraphs with a line, also on AO3.
- **Faster with a long book:** with 500 chapters, Images opens at once instead of after a second, and Roadmap, Story graph and Revise come back in a fraction of the time. Very long lists show their first entries, with a button for the rest.
- **Drafts in the order of the story:** after a night with several chapters, the last one stood on top, and taking them from the top mixed up your chapters. Now the first one is first.
- **Fixed:** style checks and revision passes skipped the scenes between two `---` lines, and a chapter posted around midnight counted for the wrong day.
- **Deleting and renaming chapters is tidy now:**
  - **Forget the deleted chapters** also works for a chapter from the middle. The later ones move up, and the ledger, the continuity check and the summaries move with them. It asks whether your own chapter numbers in the cast, factions, the path and the outline should move too.
  - A talk with a character stays with its chapter, also when you rename it or delete another one.
  - A renamed chapter keeps its pictures, its waiting merge, the agent's review and the cards of the notes desk. No clip can be made from an explicit chapter's picture after a rename.
- **Safer with explicit chapters:** a novel can't be closed or changed while a task still works on it, because its list of explicit chapters protects only the open novel.
  “Write next chapter” no longer sees notes from an explicit chapter further back. The end of an explicit chapter no longer goes to a writer on another computer.
- **Map for readers:** names in link targets and in the top lines of a file no longer count. A place in doubt starts without a tick, for example when two places have the same name.
- **Fixed: results in the wrong place:**
  - In the planning room, the AI's answer no longer replaces a field while you type in it.
  - Ideas, story cards and the “Fits your rules” mark of one novel no longer show up after you open another.
  - An old AI error no longer comes back at every question of the story cards.
  - Notes and revision findings always belong to the chapter that is open, also when you change chapters quickly.
  - The results of search by meaning arrive, also when the reading was already running.
- **Error messages stay until you close them,** and several messages can show at once.
- **Fixed in the local writer:**
  - If a file was locked while a draft became a chapter, pressing the button again no longer makes a second chapter.
  - A draft can become a chapter while another task runs. Its private summary is made afterwards.
  - Asking for another word late in a long part no longer cuts the text before it.
  - History and the AI record name the model that really wrote each part.
  - **Stop** also works while a local model is still loading, and a busy KoboldCpp is no longer started a second time.
- **Fixed:** reading aloud could start after you had closed the bar, and pressing **Listen** twice showed an error.
- **Fixed:** the top lines of writing samples with Windows line endings no longer count as your prose.
- **Fixed:** closing the window during an overnight run pauses it. It used to end it.
- **Safer:** Inkwright's window can no longer use the microphone, camera or your location. Inkwright never did, but nothing stopped it.
- **A check after every e-book:** Inkwright opens the saved EPUB and looks for missing pictures, links that lead nowhere, empty chapters and damaged pages. The Book page shows what it found. Click a chapter's name to open it.
- **More looks for your book** (Book › Layout): choose the sign between scenes or type your own, a large first letter for each chapter, and for print either fewer lonely lines or even page ends. Your books stay as they are until you change something.

## 1.19.0
- **Find by meaning** (Ctrl+K): you remember what happened, but not the words? Type “somebody breaks a promise”, choose “Find passages about …”, and a small model on your PC lists the nearest passages. It asks before it downloads anything, and nothing leaves your PC.
- **A more natural voice for reading aloud** (🔊 above the page › A more natural voice…): Kokoro, with 28 American and British voices. It is a free download of 198 MB, runs in KoboldCpp on your PC, and leaves the graphics card to the writer.
- **Fixed:** when you closed Inkwright, KoboldCpp sometimes stayed open and kept its memory. Now it always closes too.

## 1.18.0
- **Only what you accept becomes true** (Plan): the planning AI sometimes added facts of its own, and they went straight into your Story Bible. Now only your own words are saved at once. Anything the AI adds waits for you to accept, change or reject it, and a rejected idea is not proposed again. Merged cards show sentences that were in none of your cards.
- **Less drift while planning and outlining:** a model on your PC can only read so much at once, and a long plan used to lose its end without a word. Now the AI gets what matters for the question, a list of everything else by name, and looks up the rest itself. The planner knows your whole plan in every step, and the outline knows how the story ends.
- **Less drift while writing:** the writer now also knows your places, groups, terms and the rules of your world, not only the people. The scene planner gets the full notes on everyone in the chapter, and finds the old chapters that matter for it, also in chapter 200.
- **Faster planning on your PC:** a thinking model such as qwen3 answers a planning question in about a quarter of the time.
- **Find text in the whole novel** (Ctrl+K): type a few words and see every place in your chapters and notes, with the text around it. A click takes you there. It works on your PC only, also for a book of a million words.
- **Style checks know your names** (Write › Style, Revise): characters, places and skills from your codex no longer count as repeated words or AI words. And everything you set to "Never here" is now listed under Style & voice, where you can take it back.
- **The tour shows what it talks about:** some steps pointed at something below the edge of the window, so you saw only a dark page. The tour now scrolls there.
- **Skills with foresight** (Cast › Skills › Tree): rest the mouse on a skill and see whether the character could learn it now, what is still missing, and which skills it opens the way to.
- **Compare characters** (Cast › Stats › Compare…): two people side by side, or one at two chapters, with the difference in every stat and in the skills.
- **Chapter by chapter, and “what if”** (Write › Progression ledger › Stat history): go through the book with everyone's numbers before and after each chapter. Try a change, such as five more levels in chapter 3, and see what it does later. It is never saved.
- **Flashbacks in the right place** (Roadmap › Timeline › As it happens): say that an event happens before, after or together with another one, and see your story in the order in which it happens. The checks no longer complain about the dead in a flashback.
- **A map for your readers** (Universe › Map for readers…): one web page with only the places they know by a chapter. You see the list before the file is made, and none of your notes go in.
- **How far have they come?** The map of a region and the offline map show the path of your main character, with a slider for the chapter.
- **Story graph for long books**: chapters are folded into their arcs, and the map moves smoothly even with a thousand points. Double-click an arc to open it.
- **Texts for your patrons** (Publish › Patreon & buffer): how far ahead patrons are, and the announcement of the next chapter for each tier, ready to copy.
- **See a chapter as a phone, an e-reader or a printed page**: E-book view › Show as. The printed page breaks exactly where your PDF will.
- **Read aloud** (🔊 above the page): a voice of your PC reads the chapter, and the sentence it is at is marked. You hear what the eye skips, and can correct it meanwhile. It works without internet.
- **Ask for a person or a chapter** (Ctrl+K): type “Kael at chapter 300” and open their stats, a talk or their relationships as of that chapter. “Chapter 212” goes straight there.
- **Talk to a character** (Cast › Talk): pick a chapter and ask them anything. They answer as they are at that point, and know nothing that happens later. Nothing they say gets into your book unless you put it there.
- **Other words** (Write next › Review): one word sends a draft the wrong way? Double-click it to see which other words the local writer considered. Choose one, and the part goes on from there. The version you had stays.
- **Another version of a part** (Write next › Review): a part of a draft doesn't convince you? Let the local writer write just that part again. Every version stays, and you switch between them until one fits. The whole review now works with the keyboard.
- **AI disclosure is exact for small amounts** (Publish): in a long novel, a little AI text was rounded down to "No AI text is recorded". Now even a few words count, the page lists the chapters that have some, and there is a note for your readers to copy. Royal Road's rules of December 2026 are in.

## 1.17.0
- **Fly through your universe** (Universe): with Inkwright Studio, press **Show in Studio** and see every place in 3D, from the realms and galaxies down to a planet and its towns. **Fly to …** takes you there without a loading screen, or steer yourself. Clouds, magic and states can be switched on and off.
- **3D models from words** (Images): describe a thing or a creature, and Inkwright paints it and builds a 3D model with colours from it, in one to two minutes. Turn it around in the app, or use the file in Blender, for 3D printing, or as the body of a race in Studio. Needs the free model TRELLIS.2 (9 GB) in ComfyUI.

## 1.16.0
- **The story setup is new** (Plan › Set up my story): the guided way now goes through the whole Story Bible, and every page opens with suggestions that fit your story. Keep them, swap them, change them, or write your own. It works without any AI, from a library of thousands of ideas. In a hurry? **Suggest the whole story** fills every page at once.
- **The cast in the setup:** friends, rivals, teachers and enemies who fit, each with a name, a habit, a wish, a secret and a tie to your hero.
- **Arcs in detail:** first where an arc happens, then what happens in it step by step, who presses, how it comes to a head and what leads on. Inkwright can suggest all arcs of your story, sized to its length.
- **A new power ladder page:** choose what the steps are named after, what they are about, how high they go and how many there are. Every step says what it can do, what others notice, what it costs and how many people get there.
- **Eleven new genres:** superheroes, time loops, villain leads, steampunk, fairy tales retold, historical fantasy, pirates, comic fantasy, first contact, sports, and being reborn in another life.
- **No more limits:** pick as many genres, heroes, villains, themes and cards as you like.
- **Pictures from Studio** (Cast): press **Pictures…** and Inkwright photographs the character in Studio from the front, the side, the back and close up, with studio light. You find them on the Images page. Works for a line-up too. Only for characters aged 18 or older.
- **A 3D file of your character** (Cast): press **3D file…** and Inkwright saves the character in Studio as a `.glb`, and with Blender as an `.fbx`, for other 3D programs.
- **Scenes in the Story outline**: let the AI work out the scenes of your next chapters in full detail (who, where, what turns, every step), or write them yourself. The new tab **Scenes** next to the editor shows them while you write, and the local writer and Claude follow them scene by scene.
- **Write several chapters** (Write next): a button next to **Write chapter**, with the number you like. The local writer drafts them for your review; Claude writes and saves them.
- **Reference files** stay in sight below the chapters, however long the book is, and stay open once you opened them.
- **Character posters** (Cast): press **Poster…** and get a page for your readers with the picture, stats, traits and skills of a character, in three looks. Pick a chapter, and it shows only the stats and skills of that moment.
- **Paint a picture from Studio** (Images): press **Paint it…**, say what the character wears, and get the same person in the same pose, painted in your novel's style. Needs the free model FLUX.2 [klein].
- **Turntable video** (Cast): tick **Once around (video)** there, and Inkwright films the character from all sides: a six-second MP4 for your readers, walking or breathing if you like.

## 1.15.0
- **Story cards** (Plan): build the broad strokes of a story by picking cards. 54 questions, over 800 cards, about your hero, the world, enemies, secrets, turning points and the voice. Deal new hands, write your own cards, or ask your AI for more. The story grows beside them, and everything goes into the Story Bible. It works without any AI.
- **Cards for one line of your plan:** press **Pick from cards…** under a field or list to add to it or replace it.
- **More to choose from in the story setup:** 9 more Systems, 9 power ladders, 10 kinds of universe, 7 story structures, 12 heroes, 12 villains, 16 themes and 32 tropes.
- **Better first suggestions:** space stories start with a galaxy and kingdom stories with a kingdom System, for example. Before, some genres got a card that did not fit.
- **3D titles for your cover** (Book › Cover studio): your title in gold, steel, old bronze, stone, ice or glowing embers, with real light and shadow. Made by Blender, a free program, on your PC. The title is also saved as a picture with a transparent background, for your own banners and ads.
- **Stat history** (Write › Progression ledger): every number of a character, chapter by chapter, with a small line that shows how it grew. Save it as a table for Excel, or copy the status window of any chapter.
- **Revise** (new page): go through the finished book with one question at a time: threads, openings, endings, pace, dialogue, showing, repeats, names, last polish, or your own. Inkwright shows what stands out, and you tick the chapters off. No AI reads along.
- **Plot lines** (Roadmap): every setup as a row, with the chapters across. See at a glance where one went quiet, and plan where to come back to it. The same view shows who appears when.
- **Levels and loot** (Power system): set once how much experience each level costs, and see every level as a table, with the chapter in which it is reached. The writer gets the right number, and the check after a chapter says when a level-up was missed. Loot tables show how often something really drops, and roll for you.
- **AI pictures count too** (Publish): Amazon KDP wants to know about AI covers and pictures, not only text. The AI disclosure page now says so when your novel has some.
- **How long your buffer lasts** (Publish): the day your last finished chapter goes out.

## 1.14.0
- **See your character while you fill in the sheet:** the Cast page now shows a figure next to the tabs. Height, weight, muscle, age, skin, eyes and hair change it at once. You don't need Unreal Engine. Only for characters aged 18 or older.
- **Mana channels in 3D** (Studio): tick **Mana channels** next to **Show in Studio**, and a character's core, gates and channels glow through the body, with light running along them. Pick the layout on the **Anatomy** tab.
- **Organs and bones in 3D** (Studio): two more ticks show the skeleton and the organs inside the body, with a dragon's heart, a mana core or a second heart where the race or the sheet has one.
- **Characters that move** (Studio): pick **Breathing**, **Walking** or a mood such as **Angry** next to **Show in Studio**. Horns, tails and hair move along. Only for characters aged 18 or older.
- **The cast side by side** (Studio): press **Line-up…** on the Cast page, tick two to six characters, and see them next to each other at their true sizes.
- **Look back at earlier brainstorms** (Plan), **delete a series preset** (Cover studio), and **summarize one chapter again** (Roadmap › Story so far…).
- **Fixed:** planning with a local model often stopped without a next question and forgot your answer. Now every answer is saved, and the next question follows.
- **Fixed:** the Images page did not know the characters from your Cast page. They can have portraits now (adults only, as always).
- **Fixed:** "+ New note" and "Your own instruction…" on the Write page did nothing. Both ask in a window now.
- **Fixed:** Esc closes every window now.
- **Fixed:** when Ollama, ComfyUI or Claude Code is missing or damaged, Inkwright now says so. Before, a start could fail without a word.
- **Fixed:** every time you sent a character to Studio, the one before stayed on the stage behind it.
- **Fixed:** with a snake, fish, horse or spider body, scales and an aura also showed the hidden human legs.

## 1.13.0
- **Green, blue, grey and other skin** (Studio): goblins are green now, and every skin colour Inkwright knows shows as it is, with pores and shading.
- **A face of their own** (Studio): a square jaw, a hooked nose, full lips or wide-set eyes in a character's description now show in the face. Races and sexes have their usual features, and no two characters share a face. A face you shape by hand in Unreal is left alone.
- **Real hair** (Studio): characters get hair, brows, lashes and beards in the style and colour of their sheet, for example "long wavy red" or "a bald head and a full beard". They are no longer bald.
- **Animal ears without human ears** (Studio): a character with cat, wolf, rabbit or other animal ears no longer has human ears below them. Scales and bark cover the place too.
- **Animal heads** (Studio): lizardfolk and kobolds get a reptile's head, minotaurs a bull's head, and other mixes with a muzzle a wolf's head, instead of a snout on a human face.
- **Things that move** (Studio): flame hair licks and flickers, the light of an elemental aura wanders over the body, and the extra arms of insectkin move a little.
- **Better goat legs, snake, fish, horse and spider bodies** (Studio): goat legs start at the thigh and have real tufts of fur, and lower bodies fit the hips of your character, slim or wide.
- **Studio makes its own models**: horns, tails, wings and the rest are built the first time a character needs them, and again when Inkwright has better ones. This needs Blender (free).
- **Fixed:** scales and stone skin could cover the shoulder straps and had white gleams on dark skin.
- **Fixed:** partial scales ended in a straight line across the chest. They fade out now.
- **Fixed:** with a snake, fish, horse or spider body the fingertips were cut off.
- **Fixed:** when Studio could not make a part of a character, Inkwright did not say so. Now it tells you which one and why.

## 1.12.0
- **Your 3D models keep their own look** (Cast › 3D models…): pick the textures with the model, and Inkwright says what it recognised.
- **Whole bodies and creatures** you add for a race are now shown in Studio.
- **Click body parts in Studio**: pick a race on the Choices panel and click an arm, the head or a tail to give it that race.
- **Body sliders come back from Studio**: height, waist, muscle and the others are saved into the character sheet when you move them.
- **.glb models work in Studio**: all their pieces come in as one model, with the pictures and the motion inside the file.
- **Studio updates itself**: when Inkwright opens Studio, it puts its newest files into the Studio project. Files you changed yourself are kept in a folder next to it.
- **Fixed:** a 3D model with textures came out grey in Studio.
- **Fixed:** a choice made in Studio could undo what you had saved in the Cast view since you pressed Show in Studio.

## 1.11.0
- **Pictures in your book** (Book › Pictures in the chapters): put portraits and story moments from the Images page under a chapter title, with a caption if you like. They go into the EPUB and the PDF.
- **Cover studio cover for the e-book**: one click on the Book page, and the EPUB gets the cover you made.
- **Who was that again?** Rest the mouse on a name in the Write view, or press F2: a small card shows the portrait and what is known by that chapter.
- **Typewriter** (Settings): the line you write stays in the middle of the screen. In focus mode the other paragraphs can be dimmed.
- **Drop files onto the window**: Word, Markdown and text files become new chapters (a whole manuscript is cut at its chapter headings), EPUB books go to your reference books, and a folder opens as a novel. Inkwright asks first.
- **Brief for a cover designer** (Book › Cover studio › Hire a designer instead): a PDF with your idea, the people on the cover, colours and the exact sizes.
- **Recent novels in the taskbar**: right-click the Inkwright button in the Windows taskbar and pick a novel. Settings › Files turns it off, so nobody sees your titles there.
- **Fixed:** in a long chapter the toolbar and the side panel scrolled out of sight with the text. Now only the text scrolls.

## 1.10.0
- **Relationships and factions** (Story graph): add the realms, guilds and clans of your story, say who belongs to them and how they stand with each other, and from which chapter on. **Relationships only** shows just people and factions, and a slider shows how things stand in a chapter. States of your planets can join with one click. Factions also go into the Story Bible with **Export to Story Bible**.
- **Path of the main character** (Universe › Path): note where your story goes, in which chapters and what for. Inkwright works out how far it is from stop to stop and how long the way takes on foot, by ship or through the stars, and warns when a trip can’t be that quick.
- **Ideas for a place** (Universe › Ideas): eight things that could happen there, picked to fit the place, its laws, its states and your power system. Claude or a local model can word them for your world. Keep what you like and put it on the roadmap.
- **Places in the story**: tick “This place is in the story” and the codex knows it, so the writer does too. It also gets a page in Reference Material › World.
- **Offline map** (Universe › Offline map…): one file with your whole universe. Open it in any browser, without internet, and zoom from the planes down to a single town. It shows states, magic, roads, your character’s path and what you noted about each place.
- **Maps for the book** (Universe › Map › Map for the book): a region or planet as a page in the size of your book or e-book, in colour or black and white. Save it as PNG or SVG, or put it in front of the first chapter.
- **Fixed:** if you had picked the chapters of your book by hand, a chapter you renamed was left out of the EPUB and PDF. It stays in now.
- **Fixed:** a note in Story Notes with your own words in it could be deleted when its entry left the story. Notes you wrote in now always stay.

## 1.9.0
- **Universe** (new, in the menu): build the world of your story as a tree of places, from the whole universe down to a single tower. Start from one of 10 kinds of universe and 8 sets of laws. Laws such as gravity, magic or what happens after death come down the tree, and any place can have its own. A picture shows the planes and the ways between them.
- **Planets from a seed**: every planet gets continents, mountains, climate, rivers and landscapes that fit its type and laws. Change water, plates, warmth and rain with sliders, and click the map to see what is where.
- **Globe, star systems and galaxies**: turn your planet, see it on its orbit with other planets you can keep, and find your star systems in a galaxy. Distances are shortened, with a switch to real ones.
- **Region maps**: click a planet to get a closer map with rivers, roads and towns, and keep the towns you like. Or import a map from Azgaar's Fantasy Map Generator.
- **Peoples, states and towns**: pick who lives on a planet, and they spread, found states, build towns and get along with their neighbours, or not. Rename and change what you like. Galaxies and star systems get realms.
- **Fixed:** "Show" in the list "To fill in your Story Bible" now always marks the line in the editor.

## 1.8.0
- **The outline remembers the whole book**: in a book of more than 40 chapters, working out the story, the arcs or the chapters now also uses the story memory of the early chapters. The outline chat knows what is already written, too.
- **Stat blocks are checked**: a sum that is wrong in a status window (such as “Gold: 120 + 30 = 160”) is flagged in the Continuity box, and a block with a “Name:” row is compared with that character instead of your main character.
- **Fade to black**: Settings › AI › **Sexual scenes** lets the local writer close such scenes before they become explicit. Writing them out stays the default, and the checks for minors run either way.
- **Story setup:** the 27 genres can be shown by group, and the last step asks how the story should end. Grimdark starts as ambiguous; for other genres it stays open until you choose.
- **Edit story setup:** genre, size, System or arcs can now be changed after planning has started. You see which lines of your plan would change and tick the ones you want. Novels that already have chapters can use the story setup as well.
- **ComfyUI add-ons:** a painting model that needs an add-on now says so, with a link, instead of offering a download that could not be used. Inkwright never installs add-ons for you.
- **Fill a character from a description** (Cast): write what you know about someone in your own words, and Claude or your local model sorts it into the sheet. You tick the changes you want.
- **Import your cast** (Cast): characters from the codex, the plan, the Story Bible and the roadmap become draft sheets that you check and save.
- **Power system** (new, in the menu): describe how power works in your world: energy, ranks, affinities, rules, costs. Start from one of 12 templates or combine several, such as a LitRPG System on top of cultivation, and change everything. A picture shows the whole system at once, and a check points out what doesn't fit.
- **Skills** (Cast): give each character skills with the chapters in which they have them. Hundreds of ready-made ones come with your power system; add your own or change them. A tree shows what leads to what, and a timeline shows how a character grows from arc to arc. Claude or your local model can suggest skills that fit, and the Continuity box notices a skill used too early.
- **Export to Story Bible** (Cast, Power system and Plan): your characters, races, power system and skills go into the Story Bible under its usual headings. You see every line first and tick what you want; lines you wrote yourself stay. What is still missing is marked “To fill” and listed on the Plan page, where you can write it or brainstorm it.
- **Fixed:** opening a chapter or note from another page, such as the search or the story graph, could show the last chapter instead.

## 1.7.1
- **Blind comparison** (Settings › AI): find out by reading whether a setting really helps: Fresh or Classic word choice, ideas with or without scene notes, and how passages from your books are found. You see two texts, pick the better one, and learn at the end which was which and whether it could be luck.
- **Fixed: the last words you typed could get lost.** Closing the window or the novel, or "Restart and update", right after typing now saves the page first. If Inkwright crashes or a save fails, it offers the unsaved text when you open that page again; you decide whether it goes back in.
- **Claude’s usage limit no longer ends a night.** When it is reached, the overnight run and the chapters Claude writes wait until it resets and then go on by themselves. For the overnight run you can also let your local model plan the rest: click it in the task panel, or choose it under **Write several chapters**.
- **Better examples from your books:** words that say nothing about a scene, such as “first” or “whether”, are no longer searched for.
- **Safety:** when you accept a change by the Claude agent, sexual text now passes the check for minors before it is written, not only at export.
- **Fixed: History after a sync copy**: if a sync program left a second copy of the history log, a chapter renamed twice at the same moment could show up under the wrong name.
- **Safer inside:** only Inkwright's own page can use its functions, it can only open novels it knows and files you picked, and nobody can start the installed program in a debug mode. After this update, panel widths and folded panels start fresh once. Electron is updated with the newest security fixes.

## 1.7.0
- **Find scenes** (Reference books): search the passages of your own books yourself, for example first-person duels from the best-rated books. Filter by genre, lead and who tells it, read a whole passage, and bring back passages you hid before.
- **Why this example?** (when you review a draft): under each scene, see the passages from your books the local writer saw and which words matched, and hide one that doesn't fit so later scenes don't get it.
- **Cleaner passages from your books**: lines that copy sites hide in the text ("Find the original chapter at …") are cut out before the writer sees a passage, also in books you added before. A draft now prefers a different book for each scene, and your characters' names are no longer searched for in other books.

## 1.6.0
- **Reference books** (new, in the menu): add the EPUB books you own, and your local writer sees one or two short passages of the same kind for every scene, so it can learn how a published scene moves. You set how much it may read. The text of your books stays on this PC and is never sent to Claude, and every draft is checked for copied sentences. In our test the drafts were not measurably better with it, so try it and switch it off if you don't like the result.
- **Scene notes**: your local model studies good passages and notes how each scene works, step by step, with the one trick worth borrowing. The brainstorm and the chapter plan get the notes that fit your question. Claude may see these notes, but a note with a name or a sentence from a book is thrown away.
- **Ratings from the web**: Claude can look up what readers think of your reference books, from title and author only, so well-liked books count more. A rating from many readers counts more than one from a few, and your own ratings always win.
- **A tidier menu**: the pages of a novel are grouped into Planning, Writing and Publishing. In a low window, Help and Settings now stay visible.
- **Inkwright Studio** (experimental, in the Cast): shape a character from its sheet in Unreal Engine 5 with MetaHuman, with ears, horns, tails, wings, fur, scales and other race parts, and make choices there that are saved in the sheet. You need Unreal Engine, MetaHuman and a Studio project folder; Inkwright doesn't install them.
- **3D models…** in the Cast: add ears, tails or other parts you made or downloaded, for use in Studio.

## 1.5.0
- **Set up my story** (new, on Home and in the Planner): a step-by-step wizard before planning. Pick your genres and how long the story should be, then the System, power ladder, universe, structure and arcs, and your hero, opposition, themes and tropes, from 27 genres and hundreds of cards, with the ones that fit marked as recommended. Drag arcs into order, rename the tiers of a power ladder, and read short advice when choices clash (you can keep them anyway). **Start planning** fills the Story Bible's facts and gives the planner and the brainstorm your choices. Your own Systems, ladders and universes can be saved as templates for every novel.
- **Character psychology** (Cast › *Psychology*): build how a character thinks and acts from real personality traits, attachment styles, defences and conditions (marked as rough descriptions, not diagnoses) and from fiction types like tsundere or the smiling villain. Sliders, a profile in ten parts, and realism checks that point out combinations real people rarely show (keep them anyway, or give a supernatural reason). The writer gets a short portrayal card for every character in a scene, and empty parts can be brainstormed.
- **Voice Lab** (Style & voice › *Learn a voice from books*): import EPUBs of one author, see how their style measures up, and train your local writer model on it on your own PC. Compare its scenes with the originals side by side, keep the voice as a preset, and pick it for a novel in Plan › Voice. Everything stays on your PC; for your private use, with a check that the writer doesn't copy the books word for word.
- **Cast** (new, in the sidebar): every character as a sheet with race (or a mix of races), body, look, stats, traits and handicaps, relations and notes. Stats start at 10 for a human and follow the race; hover one to see where it comes from, and pick a chapter to see the numbers your story set by then. Saving fills the character's codex entry with age and appearance; your own codex edits win. The first part of the character builder: pictures and 3D come later.
- **Chimeras** in the Cast: paint body parts on an outline with the race they come from, pick the soul's race, and set how far the body has accepted the soul. The stats follow the parts, the soul and the integration. The Body tab can fill in a race's typical height, weight and build.
- **Talk the outline through**: a 💬 button on the whole story, on every arc and on every arc's chapters opens a chat with the AI you picked under *Who works it out* (Claude or a local model). Tell it where you want that part to go ("the arc is too slow", "Teo should betray her at the midpoint"); it answers, asks when it is unsure, keeps your Story Bible, and proposes a change. Press **Apply this change** to use it; the parts below are marked as possibly out of date, as with your own edits. Each part keeps its own conversation.
- **Fixed: chapter outlines that drift from the Story Bible and the arcs**: the chapter outlines now get your Story Bible (and Series Planning) as canon, not only the plan. With a local model, the prompt is fitted to the model's memory, so the plan and story at its start are no longer cut off in long books, and the arc summary comes right before the request. After each batch a check compares the chapters with the Story Bible, the story and the arc and redoes the ones that contradict them; what it can't fix gets a **check** mark with the reason.

## 1.4.1
- **Fixed: long books in the Story outline**: the outline stopped at 400 chapters without saying so; a book of 1,500 chapters got arcs for 400. It now goes up to 5,000 chapters, the story summary and the number of arcs grow with the book, and the outline says when it covers fewer chapters than the book has.

## 1.4.0
- **Story outline**: a new step between Plan and Write. Work the story out from big to small: first the whole story, then each arc, then each chapter with what must happen in it, by Claude or a local model, and everything editable. When a part above changes, the parts below are marked, never overwritten. Turn on **Writers follow this outline**, and every chapter is written to its outline, with the previous and next chapter, its arc and the whole story in view, so the book doesn't drift. It replaces *Outline the whole book* in Roadmap.
- **Fixed: Write next after deleting chapters**: it could say "Chapter 1" next to the card for chapter 3. It now says when the chapter log or the plan cards don't match the book, and **Forget the deleted chapters…** (in Write next and Roadmap) removes what Inkwright still kept from deleted chapters: their log entries, the roadmap entries made from them, ledger lines, continuity changes and story summaries. The plan cards they used up come back.

## 1.3.0
- **Chapters stick to your Story Bible**: the scene planner and the writers now see your own edits to the Story Bible and Series Planning (before, they only saw the brief from the last planning session), and the next cards of your plan. A short canon check reads the scene cards before any prose is written and sends a card that contradicts the Story Bible back to be fixed. New ideas are still welcome: the planner is told to invent freely where the Story Bible leaves room. The draft review lists what was fixed and what was invented.
- **Less AI-sounding prose with KoboldCpp**: it now bans about 450 overused phrases instead of 46 (from the antislop research list), learns the phrases your own writer model keeps repeating and bans those too (never anything you write yourself), and on KoboldCpp 1.105.2 or later picks words with Adaptive-P, which avoids stock phrases. Settings › AI › KoboldCpp › *Word choice* switches back to the classic settings.
- **Fixed: editing the Story Bible**: typing in the Write view could break its tables into one line and add `>` marks to quotes; what you saw no longer matched the file. Tables now stay tables, quotes stay quotes, and a file the Write view can't keep exactly opens in the Markdown view. Headings in the editor are real headings again.
- **Fixed: your Story Bible edits stay**: the planning session used to rewrite the Story Bible, Style Guide and Series Planning from its own notes. It now merges its changes into your file and keeps your lines; the Planner shows the real file.

## 1.2.0
- **Story so far**: once an arc is finished, your local model sums it up in one paragraph, and the whole book in a longer one (Roadmap › *Story so far…*). The director reads these instead of one line per chapter, so long serials stay small enough for it. They update by themselves after a chapter lands, and only what changed is redone.
- **Compare versions side by side**: in History, click a saved step and press **Compare with the version before** or **Compare with the text now**. The older text is on the left, the newer on the right, with the changed words marked and unchanged paragraphs folded.
- **Merge outside changes**: when a chapter is changed in Margin, by sync or by the agent while you type, edits to different paragraphs now merge by themselves. A paragraph changed on both sides waits in History › **Merge…**, where you pick which text to keep.
- **LitRPG stat blocks**: the ▤ button in the editor inserts a Status window, Skill, Item, Quest or Notice box. It is copied as a table for Royal Road, as bold lines for Patreon (new in Copy for) and Wattpad, as a box in the e-book and PDF, and read aloud in the new **Narration script** export.

## 1.1.0
- **Outline the whole book**: Roadmap › *Outline the whole book…* plans every chapter to the end, each with the important things that must happen in it, without writing scenes. Claude or one of your local models makes it; you check and edit it, then use it as your chapter plan, which **Write chapter** follows one chapter at a time.
- **Full-length chapters from the local writer**: the local model often stopped after one token when the text before it ended with a finished sentence, so many parts of a draft came back empty and chapters were a third of their length. Now it writes on, a part that stops early is continued, a part that runs far over is cut at a paragraph break, and the parts are scaled so the chapter adds up to your chapter length, even when the scene planner asks for more. In a test on a 12 GB card a chapter went from 1,159 to 2,622 words (target 2,500–3,500).
- **Pick who writes, once**: at the top of **Write next**, choose Claude or your local writer; **Write chapter** does the rest, and a local draft opens for review as soon as it is ready. KoboldCpp now writes everything the local writer writes, not just the overnight run.
- **A local model can plan the scenes too**: with the local writer, the scene cards can come from Claude, the same local model, another Ollama model or KoboldCpp's model. Different models are swapped on the graphics card by themselves.
- **The local writer follows your chapter plan**: its drafts (and the overnight run) now take the next card of your chapter plan, one card per chapter. Before, they ignored the plan.
- **Overnight fix**: a chapter of the night you already put into the book was counted twice when the run went on.
- **KoboldCpp without the fiddling**: Settings › AI › *Write with KoboldCpp instead* now explains every step, downloads KoboldCpp for you (after asking), lets you pick one of the models you already have in Ollama, and starts and stops KoboldCpp by itself, so it and Ollama never fight over the graphics card. A KoboldCpp you already have (for example in `E:\KoboldCpp`, Downloads or on the Desktop) is found by itself, and so are the `.gguf` models in its folder.
- **Rename a novel any time**: the ✎ button on a novel in the Library gives it a new title, also when you started without one ("Untitled novel"). A folder named after the old title gets the new name too.
- **Steer the brainstorm**: when the ideas are not what you want, type where they should go (for example "more political, less magic") and press **8 more this way**. Both AIs get your direction for the next eight ideas, and the cards remember which direction they came from. You can also give a direction before the first eight.

## 1.0.1
- **Downloads no longer block your work**: while a model downloads you can plan, write and paint. Before, the planner's **Answer** button stayed grey until the download finished. When the planner does have to wait for another task, it now says which one.
- **Downloads ask first**: the model **Download** and **Get** buttons in the AI setup ask before a big download starts, like the first setup step already did.
- **Its own taskbar button**: a copy of Inkwright started from the project folder (for development) no longer shares the installed app's taskbar button, which made Inkwright show up as "Electron" with an atom icon.
- **The tour comes first**: the last setup step recommends the tour, and the Library offers it until you take it or press **Not now**.

## 1.0.0
Inkwright 1.0: everything from planning to publishing, now with a map of your story and a check of the programs on your PC.
- **Story graph**: a new view with every chapter, character, place, event and thread of your story as one map, like Obsidian’s graph view. **Save as Obsidian notes** writes it as linked notes into the Story Notes folder, so you can open your novel in Obsidian. New tour steps in **Keep the story straight**.
- **Programs on this PC**: the first step of the setup (and Settings › Programs) shows which programs Inkwright works best with are installed (Ollama and a writer model, Claude Code, ComfyUI and an image model) and installs the missing ones with one click. New tour step: **Programs on this PC**.
- **Shared model folders**: the setup check also finds image models ComfyUI reads from another folder through `extra_model_paths.yaml` (for example a Forge or A1111 models folder).
- **A calmer look**: style warnings in the editor are a soft wavy underline instead of a yellow box, Images has the same cards as the other pages, the sidebar stays readable on Windows 11 in dark mode, and an empty Library shows a proper welcome.
- **Reference pictures in story moments**: when a character has a reference picture and FLUX.2 [klein] 4B is installed (Images › Models), a story moment keeps their face. Without it, people are described as before.

## 0.12.0
- **Series look** in Book › Cover studio: save one look for a whole series (series name, title colour, position and size, art style) and give it to every book, each with its own accent colour. Inkwright tells you when a cover drifts from the series, and the **Series overview** shows all the covers side by side.
- **A+ content** in Book: your pictures cut to the A+ module sizes KDP gives (wide banner, single and three images), under 2 MB at 300 DPI, and a check of your A+ text against KDP's rules (no prices, "free", "#1", links …).
- **Image bake-off** in Images: your image models paint the same picture, you pick the better one in blind pairs, and the winner becomes the model for that style. Shows how many seconds each model needs per picture.

## 0.11.0
- Better for screen reader users: the writing page, the panel edge and the buttons in the chapter list and library are now named and easy to reach. See [Keyboard shortcuts](keyboard.md).
- Stronger contrast for grey text, links and the green, amber and red notes, in light, sepia and dark mode.
- Every view is now checked automatically for the WCAG 2.2 AA accessibility rules.
- Checked with a 1-million-word novel: Inkwright starts in under half a second, switches chapters in about 12 ms and keeps up with fast typing.
- **Crash reports** in Settings: when something goes wrong, a short report is kept on this PC only, without your folders, user name or book text. Look at it, copy it for a bug report, or delete it.

## 0.10.0
- **Draft overnight** in Write: draft several chapters in a row while you sleep. Each one waits for your review in the morning.
- The run survives a crash or restart: every finished beat is saved, and Inkwright carries on by itself when it starts again.
- It pauses while the graphics card is too hot and goes on when it has cooled down.
- After 3 failures in a row the run stops with a plain message; finished chapters are kept.
- New tour step: **Draft overnight**.
- **Patreon & buffer** in Publish: tiers that read ahead, what to post to each on release day, and a buffer health warning before you run dry.
- **Stub Planner** for KDP Select (Kindle+): which chapters to take down elsewhere, a notice for your readers, and when each 90-day term renews.
- **Platform rules:** your share of explicit chapters and what Royal Road, Scribble Hub, KDP and AO3 say about it, each rule with a link to check it.
- **Import stats (CSV)** to compare the days you post with the other days.
- Fixed: a System window written between ``` marks no longer shows the marks when you paste the chapter.
- New tour chapter: **Plan your releases**.
- **Clips** in Images: a few seconds of movement from one of your pictures, made on your PC with Wan 2.2. Make one now, or queue several and let the overnight run make them after the chapters.
- Picture and clip descriptions about undressing are refused too, not only nudity words.

## 0.9.0
- **Cover studio** in Book: paint cover art without text on your PC, or use your own picture. Inkwright sets the title, series, tagline and author with fonts that are free for commercial use.
- **Covers for KDP:** the Kindle cover (1600 × 2560 JPEG) and the paperback full wrap (PDF) with spine and bleed from KDP's own formulas. Both files are measured after export.
- Warnings when the title is hard to read at Amazon's thumbnail size, or the picture would print soft.
- Cover art is enlarged 4× when ComfyUI has an upscale model.
- Art from a model that doesn't allow commercial use can't go on a cover you sell.
- Images › **Show ComfyUI log**, and a job stops with a clear message if ComfyUI stops answering.
- New tour chapter: **Make a cover**.

## 0.8.0
- **Images:** pictures of your story, painted by ComfyUI on your own PC. Inkwright finds it, starts it, and picks a model for your style (Painterly fantasy, Anime, Realistic).
- **Portraits of your cast** from the Story Bible: adults only, safe for work, never a real person. Keep one as the character's reference picture.
- **Story moments:** events from your Roadmap as pictures; people are described, not named.
- **Models for your style:** one-click downloads, each file checked (SHA-256) before it is used; size and license shown first.
- Your writer model and ComfyUI take turns on the graphics card.
- New tour chapter: **Make pictures of your story**.

## 0.7.0
- **Continuity:** after each chapter, checks for numbers that don't add up, dead characters who act, near-miss names and days out of order. Ledger changes wait for your Approve, with the sentence that shows them.
- **Codex** tab: aliases, when an entry is used, priority, size and changes from a chapter on.
- **Context Inspector:** see exactly what the local writer was told for each beat, and why.
- **Private chapter summaries:** your local model writes a short summary of each chapter on this PC; explicit chapters reach Claude only through it.
- New tour chapter: **Keep the story straight**.

## 0.6.0
- **Recommend models for my PC:** a writer and a helper that fit your graphics card, one-click download with the right settings, licenses shown.
- **Voice bake-off:** 2–4 models write the same scene; you pick blind, the winner becomes your writer.
- **Prose check** in Write › Style: slop score and repeats for the open chapter.
- **KoboldCpp** as an optional writer, with repeat and AI-phrase bans while it writes.
- New tour chapter: **Pick and compare models**.

## 0.5.0
- **Brainstorm 8 ideas** in Plan: four from Claude, four from your local model, with Wildness and a Blind mode.
- Pick with the number keys, merge with Enter: names are kept, left-out details can be restored, contradictions are listed.
- **8 more** skips the ideas you passed over; **You decide** picks for you.
- **Check against my rules:** two fixes for every conflict, or keep it as an exception. Nothing changes until you pick.
- New tour chapter: **Brainstorm with 8 cards**.

## 0.4.0
- **Draft with the local writer:** Claude plans the scenes, the model on your PC writes the prose. Explicit scenes never leave your PC.
- **Review drafts** part by part: accept or reject, then put the accepted parts into a new chapter.
- **Helper model:** a second local model for the safety and continuity checks, with the switch time shown.
- **AI disclosure** in Publish: how much of each chapter came from AI, with hints for Royal Road, KDP and Scribble Hub.
- **Safety:** sexual scenes are checked for any hint of a minor before and after writing and before every export.
- New tour chapter: **Write with your local model**.

## 0.3.0
- **Dark mode** that follows Windows, with a quick switch in the menu.
- **Works at every window size:** an icon menu for narrow windows, a slide-out chapter list, and **Ultrawide mode** with four columns on 21:9 monitors.
- **Search everything** with Ctrl+K.
- **New title bar, status bar, job dock** with taskbar progress and a notification when a job ends.
- **Focus mode** (F11), **resizable side panel**, full **keyboard** use (F6 between areas).
- **First-run setup** and a **tour** on a sample novel that works offline.
- **Help** for every view (F1).
- **Explicit chapters** never go to Claude (🔒 in the chapter list). See [Privacy](privacy.md).
- Safer saving: changes made in Margin or by sync are never overwritten.

## 0.2.0
- First public version.
