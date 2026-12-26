# Cast

Every character as a **sheet**: race, body, look, stats, traits and relations, in one place. Open it with **Cast** in the sidebar.

## An example
*Mara Venn*, 34, human, lighthouse keeper. Look: grey coat, short dark hair, a burn on the left hand. Traits: stubborn, afraid of deep water. Relations: owes Teo her life. With this sheet, a chapter that calls her eyes blue in one place and brown in another is pointed out, and her portrait shows the coat and the burn.

## Make a character
Press **New character**, type the name and press Enter. Fill in the tabs, then **Save**. Nothing is written until you save; a sheet you changed shows **not saved**.

- **Identity**: name, other names (aliases), age, sex and role. A character under 18 never gets pictures, posed renders or turntables.
- **Ancestry**: one race, or a mix with a share for each (a half-elf is Human 0.5 and High elf 0.5). Overlays add something on top, such as Vampire or Reincarnated. See *Chimeras* below.
- **Body**: height, weight, build, muscle and body fat. Empty fields come from the race; **Use the … preset** fills them with the race's typical values for the character's sex.
- **Look**: a description of what others see, and the outfit. The base layer is always worn and can't be taken off.
- **Anatomy**: the skeleton. Organs and mana channels come with the chimera editor.
- **Skills**: what this character can do, and from which chapter. See *Skills* below.
- **Stats**, **Traits & handicaps**, **Relations** (to other saved characters, −5 to 5) and **Notes**.

## The figure
Next to the first four tabs stands a figure of the character. It follows the sheet while you type: sex, age, height, weight, muscle, body fat, proportions, skin, eyes and hair. Drag to turn it, use the wheel or **+** and **−** to come closer, and press **Face** for the head. It needs no other program.

- It is a stand-in, not a portrait: everyone of the same age and sex has the same face, and hair is none, short or long.
- Ears, horns, tails, wings and bodies like a snake's show in Inkwright Studio only.
- A character under 18, or without an age, has no figure.

## Skills
Pick ready-made skills of your [power system](powers.md), or press **New skill of your own…**. Your own skills, and your changes to ready-made ones, count for the whole novel.

- **Status and chapters**: known, learning, planned, locked or lost, with the first and last chapter in which the character has it. Empty means from the start, and with no end.
- **Rank now** and **Affinities**: Inkwright warns when a skill needs a higher rank or a skill they lack, or when two skills use opposed affinities.
- **What if…** (in the Tree) lets you try skills without changing anything. Click a skill, then **Try it** or **Try without it**. You see at once how many they would know and could learn next, what opens, what no longer fits and what it costs. You can try another rank too. **Suggest as change…** lists it for you to tick: what they would learn is planned for the next chapter, what you took out counts as lost. Close it, and all of it is gone.
- **Colour by use** (in the Tree) shows which of their skills your chapters name: lately, not for ten chapters or more, or never. It counts names, so a skill you only describe looks unused.
- **Tree** shows which skill leads to which. Rest the mouse on a skill (or reach it with Tab): the card says whether the character could learn it in the next chapter, what is still missing, what it costs and which skills it opens the way to. Click a skill to keep that open.
- **Timeline** shows the skills chapter by chapter against the arcs of your [story outline](outline.md).
- **Suggest skills…**: Claude or your local model picks up to eight, only from skills the character could learn now, and says why, when and what it risks. Plan the ones you like.
- **Used too early**: after each chapter, the Continuity box in [Write](write.md) says when someone seems to use a skill they don't have yet, or have lost.

## Compare
On the **Stats** tab, **Compare…** puts two characters side by side, or one character at two chapters: every stat with the difference, and the skills only one of them has. Race, traits and rank have no chapters, so they count as they are now. Nothing is changed.

## Talk to a character

On the **Talk** tab of a saved sheet you can ask a character anything, and a model on your PC answers in their voice. Pick the chapter first: they are as they were at the end of it. They know the chapters they are in up to there, and nothing later; **0** is before the book begins. Every chapter has its own talk.

- What they know comes from the chapter summaries. The page names chapters that have none yet.
- Nothing they say gets into your book. If an answer is worth keeping, press **Put in the notes**, then **Save**. The note says that it came from the AI.
- They can be wrong: it is a way to get to know them, not a source of facts.
- The talk stays on your PC and is never explicit.

## Import cast
**Import cast…** lists the characters your novel already knows and that have no sheet: from the codex, the plan, the Story Bible file (under a "Characters" or "Cast" heading) and the roadmap. Tick who you want, correct the race if needed, and press **Make draft sheets**.

- No AI is used. Name, age and look are copied, and what the Story Bible file says about them goes into the notes. The race is only read from the text ("a half-elf"); if none is named it says so and starts as Human.
- A sheet marked **draft** changes nothing else. Open it, check it and press **Save**: only then does it reach the codex. If the codex already has an age or a look, those win.

## Fill from a description
Press **Fill from a description…**, describe the character in your own words, and pick who reads it: Claude or a model on your PC. You get one line per field, with what is there now and what would be new. Untick what you don't want, press **Take all** (or **Take these**), look at the tabs, then **Save**.

- The AI only sorts what you wrote; it is told not to invent. What Inkwright doesn't know (a race that isn't on its list, for example) is left out and named.
- Traits and other lists only grow. The races of a chimera stay as they are, because its body parts depend on them.
- Explicit wording never goes to Claude. Together with signs of someone under 18 it is refused completely.

## Export to Story Bible
**Export to Story Bible…** (also under Power system and Plan) puts what you decided into your Story Bible, under its numbered headings: power system, races and skills under *World rules*, and each character under *Characters*. If there is no Story Bible yet, a new one is made.

- You see every new or changed line first. Untick what you don't want.
- Lines you changed in the Story Bible stay. If the sheet has something new for such a line, you see both, and yours is kept unless you tick the other.
- The AI reads the Story Bible when it plans and writes, so it will know what you export, including the power system.
- Drafts, and lines with sexual wording, are left out; the window names them.
- What is still missing, such as what a character wants, is marked **To fill:**. The [Plan](plan.md) page lists those lines, with a brainstorm for each.
- **Sections for your genre** adds questions that your kind of story needs. See [Plan](plan.md).
- The version before is in the Story Bible's History. An export doesn't count as words written today.

## Chimeras
With two or more races, tick **Chimera: body parts from different races**. Pick a race under **Paint body parts with**, then click parts on the body outline (or the parts inside the body, such as organs and mana channels). A faded, dashed part comes from the base body: the race with the largest share.

- Strength, agility, vitality, perception and mana come from the races of the parts that drive them (arms and legs for strength, eyes and ears for perception, and so on).
- Intelligence, wisdom and charisma come from the **soul**. Pick the soul's race; none means human.
- **Integration** is how far the body has accepted the soul. A fresh body of several races loses up to 30% of its body stats; at 100% nothing. The story can set it per chapter in the ledger, for example "Mara Integration → 0.4".

Turning Chimera off makes the character a hybrid again (mixed by share).

## Stats
Every stat starts at **10** (a human). The race adds or takes away; a mix is averaged by share; your own adjustment comes on top. **Hover a stat** to see where its value comes from.

**Stats at chapter** shows the numbers at that chapter. When the story set a number (the progression ledger, kept after each chapter), that number wins and the stat says *(story)*. **Now** shows the latest numbers. *Status window* shows the stats as a stat block for a chapter.

## Movement in Studio
Next to **Show in Studio** you can pick what the character does: stand still, breathe, walk, or show a mood (happy, angry, sad, afraid, surprised). Send the character again after changing it.

- Only characters aged 18 or older move. Without an age on the sheet the character stands still.
- The face keeps still until the character has a face rig. Epic makes it: open the character in Unreal, sign in, and press **Create Full Rig** in MetaHuman Creator.
- Characters pause while Unreal's window is in the background.
- Snake, fish, horse and spider bodies breathe instead of walking.

## Line-up in Studio
**Line-up…** shows two to six saved characters side by side at their true sizes, with their names. They stand from left to right in the order you tick them. The ticks for channels, organs and bones and the movement you picked count for everyone. New hair and faces take Unreal a few minutes the first time. A line-up ends the link to Studio's Choices panel; press **Show in Studio** to link one character again.

## Pictures from Studio
**Pictures…** photographs whoever stands in Studio: from the front, the side and the back, the face, or exactly as Studio shows it. The first four get studio light and a plain wall. They are saved in the novel's `Art/Characters/<name>` folder and shown on the **Images** page. A line-up is saved in `Art/Cast`.

- **Once around (video)** films one character from all sides: six seconds, saved in `Art/Clips` and shown on the Images page under **Clips**. Studio needs about a minute for it. A movement you picked goes on in the video.
- Only characters aged 18 or older, with the age on the sheet. In a line-up everybody has to be.
- No AI paints these pictures, so they don't count as AI pictures for Amazon KDP.
- **Paint it…** on the Images page paints such a picture in your novel's style, with clothes on. **Use as reference** there lets the AI see it for story moments, too. Epic allows that since its licence of October 2026: accept the new terms in the Epic Games Launcher first.

## A 3D file of the character
**3D file…** saves the character who stands in Studio as a `.glb`: a 3D model with skeleton, skin, clothes, hair and the solid parts (horns, tails, wings). Blender, most game engines and many 3D viewers open it. You find it in the novel's folder under `Art/Characters/<name>/3D`, with a note of how it was made.

- Tick **Also as .fbx** for programs that want that older kind of file. It needs Blender on this PC.
- Studio takes about a minute and stands still meanwhile.
- The character stands with the arms a little away from the body. That is the pose other programs start from when they move it.
- A 3D file can't hold everything: fur, scales, glowing marks, auras and lashes stay in Studio. Inkwright says what was left out. Hair goes along as flat strips.
- Only characters aged 18 or older, with the age on the sheet, and one at a time.
- The model is made with Epic's MetaHuman, so Epic's licence decides what you may do with it. Read it before you sell or share the file.

## A poster for your readers
**Poster…** at the top of a saved sheet makes a picture of 1600 × 2400 pixels with the character's name, stats, traits and skills, for example for Patreon or Royal Road.

- Pick one of the character's pictures from the Images page, painted or photographed in Studio, or none. Characters under 18, or without an age, have a poster without a picture.
- Pick a look: **Night**, **Parchment** or **System window**.
- **As of chapter** shows the stats and skills of that chapter, so readers don't learn too much. Role, rank, traits and handicaps are as they stand on the sheet: untick what would give something away.
- The poster is saved in `Art/Posters` and shown on the Images page. With a painted picture on it, it counts as an AI picture for Amazon KDP.

## Inside a character in Studio
**Mana channels**, **Organs** and **Bones** can each be ticked, alone or together. The first time you show bones or organs, Studio needs Blender for about a minute to make them.

Tick **Mana channels** next to **Show in Studio** and send the character again. The body gets a dark veil and its core, gates and channels glow through it. The layout comes from the **Anatomy** tab; without a choice there it comes from the character's power system, then from their race. Channels to a tail or wings only show when the character has them. 

**Organs** shows a human's organs and those the race, an overlay or the sheet adds, such as a mana core, a beast core or a second heart. **Bones** shows a skeleton as thick or fine as the one on the Anatomy tab. Slimes and other bodies without bones have none.

While the inside shows, scales, bark and an aura are hidden. Untick everything and send again to get the normal look back.

## Hair in Studio
Hair in Inkwright Studio follows the words on the sheet. Write the colour in the look's Hair field (red, platinum blond, blue …) and the style there or in the look's description: "long wavy hair", "a braid", "a short bob", "bald", "stubble", "a long grey beard". Hair and beard have one colour. Without a style, women get long hair and men short hair. The first time you use a style, Unreal prepares it, and the hair can take a few minutes to appear.

## Faces in Studio
Studio shapes the face from the look's description. It understands words about the jaw (square, strong, narrow), chin (pointed, long, weak), nose (hooked, snub, long, broad, thin), lips (full, thin), mouth (wide, small), cheekbones (high), cheeks (hollow, round), eyes (large, narrow, slanted, wide-set, close-set), brow (heavy), forehead (high, low) and the whole face (round, long, broad, gaunt, angular, delicate).

What the words leave open comes from the race and sex, with a small difference for every character. If you shape a face yourself in Unreal, Inkwright leaves it as it is and says so.

## Your own 3D models
**3D models…** (top right) adds a model you made or downloaded for Inkwright Studio, for example ears or a tail made in Blender. Pick the file (.fbx works best), say which body part it is for, where it is from and under which licence you may use it, and which bones it has. Inkwright keeps its own copy on this PC and uses it in place of its built-in model the next time you press **Show in Studio**.

**Open Studio** also puts Inkwright's newest files into the Studio project. If you changed one of them, your version is kept in the project's `Saved/inkwright-old-files` folder.

Horns, tails, wings and other parts are made by **Blender** (free, blender.org) the first time a character needs them. That takes a few seconds. Studio finds Blender by itself when it is installed in the usual place.

While a character is linked to Studio, the **body sliders** you move there (height, waist, muscle, …) are saved into the sheet as soon as they stand still. Skin, eyes and face stay as the sheet says. If horns or a tail no longer fit after a big change, press **Show in Studio** again.

For a **chimera** you can click the body parts in Studio. On the Choices panel, pick a race at **Click body parts to give them**. Tinted shapes appear over the character in Studio's main view: click an arm, and it comes from that race. Click it again to give it back to the base body. Horns, tails and wings can be clicked too.

**Pick textures…** gives the model its own look. Inkwright knows the files by their names (…_basecolor, …_normal, …_roughness, …) and says what it recognised. Without textures Studio paints the part in the character's colours. Pictures inside a .glb file are used too; the ones you pick win. Inside an .fbx they aren't. 

A **whole body** or a **creature** is for a race. Made on MetaHuman's body skeleton, it is worn: the character keeps their own head. With bones of its own, or none, it stands in for the whole character; a body is made as tall as the character, a creature keeps its own size. If you add several for one race, Studio uses the newest.

## The codex
Saving a sheet links it to the character's codex entry, or makes one. The entry gets the age and the appearance from the sheet. If you change the age or appearance in the codex, your codex change wins and comes back into the sheet; if you changed both, Inkwright keeps the codex's and tells you. The codex entry's own text stays yours. Deleting a sheet keeps the codex entry (and a copy of the sheet in the novel's backups).
