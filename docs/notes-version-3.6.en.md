<!-- notes-version-3.6.en.md -->
<!-- Release notes of Topogenia 3.6, in English: what the version changes, the new features, what to know before updating and the known limits; same outline as notes-version-3.6.fr.md and notes-version-3.6.ja.md -->

# Release notes - Topogenia 3.6

December 29, 2026

## What 3.6 changes for you

3.6 helps you run a workshop, then share it with teams that do not speak the same language. You put notes on the map and
attach the photo of the board to it, or you start from that photo to create the project. You then translate the sheets as
you do the map: the presentation, the video and the exports come out in the language shown. And you have the
presentation read aloud, with no connection.

The help and the manual now exist in Japanese, and the Japanese texts of the interface have been revised. The interface
still speaks **18 languages**. Three local voices ship with Desktop mode: French, English and Japanese.

A computer still on 3.5 goes on opening a file written by 3.6, as long as that file carries nothing specific to 3.6.
Otherwise, 3.5 refuses it without damaging it; it opens a copy exported with **Compatible with 3.5**.

## New features

### Workshop notes

A note keeps a question or a remark before anyone knows where to file it. It sits on a step, on an arrow or on the whole
map (`Alt+N`, or **Add a note…**). A note holds 2,000 characters at most; a map takes 500 of them, a project 2,000.

- **The facilitator** creates, edits, moves and deletes every note, attaches it elsewhere (**Attach to…**) and files it
  into the sheet of its step (**File into the sheet**). **Ctrl+Z** undoes these actions. In the sheet,
  **Sort into sections (AI)…** then asks the assistant how to share out that text.
- **The contributor** creates, edits and deletes their own notes. These actions do not go through **Ctrl+Z**: deleting a
  note is final, after confirmation.
- If the facilitator undoes the creation of a step, an arrow or a detailed map on which a contributor has since put a
  note, the note is not lost. It moves to the top of the map with the **To check** mark.
- **When you copy the project, every note follows**: when you duplicate it, or when you open a proposal of the assistant
  as a new project. The note of an item that is not kept then moves to the top of the map, with the **To check** mark.
- **When you apply a proposal to the open map**, the notes of a step or an arrow that it deletes go with that item, and
  **Ctrl+Z** brings them back. The others stay.
- **In documents**: the notes follow the map into images, the poster, the PDF, the slides and the video. They have their
  own tab in Excel and their section in Markdown, for the open map only, and become annotations in BPMN 2.0. The **Hide
  the notes** box takes them out of the exported file. They are never read aloud, nor written in the subtitles of the
  video. The small maps of the improvement summary sheet do not show them.
- **On screen**, the **Notes** button hides them for you alone.

### The “To check” mark

It tells everyone that a lane, a step, an arrow or a note needs a second look, and the top of the map gives the count.
Correcting the text removes it. If the text is right, **Mark as checked** clears it: everywhere for the facilitator, on
their own notes for a contributor. **Mark everything as checked**, for the facilitator only, clears at once those that
remain. It is drawn in no exported document: when exporting, the facilitator only reads how many items remain to check.

### Attached images

An attached image keeps with the map the photo of the board or the diagram it comes from. The facilitator attaches it
through **File > Project > Attached images…**, as PNG, JPEG or WebP; every member can see it.

- Before sending, the page redraws the image to remove its place, date and device. Your original file does not change.
- An image weighs 10 MB at most once attached. Above 16,384 pixels on a side, it is scaled down to that size; above
  32,768 pixels, 100 million pixels or 40 MB, it is refused.
- A project carries 20 attached images and 60 MB in all, milestones included. A removed image still counts in the 60 MB
  until the retention period of deletions ends, and longer if a milestone keeps it.
- A `.topogenia` package (accepted up to 120 MB), a shared file, a milestone and a target state keep the images. A
  `.pmap` file and the copy made by **Duplicate the project…** do not carry them.

### A project from the photo of a whiteboard

After a workshop, the whiteboard already carries the process. On the home page, **Whiteboard photo…** draws a project
from it, with 1 to 4 sharp photos of the same board (also through **Open a file… > From the photo of a whiteboard…**).
In Server mode, only the administrator creates a project, so only the administrator sees this button.

- **With a configured AI that reads images**: you choose the photos (JPEG, PNG or WebP). The page reduces them to 2,048
  pixels at most and rewrites them without file name, place, date or device. Nothing leaves before **Send**.
- **By copy and paste**: you copy the prompt, give it with your photos to the AI approved in your organization, then
  paste its reply. Topogenia then sends nothing.
- Take the photo from the front, sharp and well lit: blurred words are read badly or not at all.
- A photo taken as HEIC is refused: export it as JPEG, or take a screenshot of it.
- A board that does not describe a process becomes notes, with no invented step.

The AI can misread handwriting. Reread the texts before **Create the project**, even if no point is flagged.

### Sheets can be translated

Until now, only the map could be translated. The description of the project, the sheets and their operations, the
documents, the pain points and their actions, the notes and the names of tools can now be translated too. Change the
**Language of the process**: the map, the sheets, the notes and the action plan follow, as do the business rules when
their file gives that language. A text not translated yet stays in its language; in a sheet, on a note or in the action
plan, the code of that language goes with it.

- **The presentation and the video** show, subtitle and say the contents in the language shown, “Before and after”
  included. The voice alone follows the real language of each sentence.
- **The exports** follow the language shown too: PowerPoint slides, PDF, improvement summary sheet, Excel, Markdown and
  BPMN 2.0. The **To review** mark of a translation and the code of a language are not written there.
- **Nothing to type twice**: as long as the actor of a sheet is the name of its lane, it follows its changes and its
  translations. The name of a tool is translated once for the whole project.
- **When the original changes**, its automatic translation is removed. A translation typed by hand is kept, with the
  **To review** mark. If it still fits, **Confirm the translation** clears the mark.
- **The Excel workbook** of the **Translate the project** box (**Translations** button) carries the maps, the sheets and
  the notes. A translation to review, brought back as it is, is confirmed.
- **A translation can be longer than its original**: one and a half times the length allowed, for these new texts.
- **A `.pmap` file written in another language** is inserted with its sheets. Its texts keep their language; its tools
  take their name in the language of the project when the file gives it.

### Translating in batches with the assistant

A whole project is too long for a single request. The **Translate the project** box splits it into batches, and each
finished batch is saved at once.

- **Stop** lets the batch under way finish and keeps everything already saved. **Resume** goes on with what remains, as
  long as the tab is open. If you closed it, start the translation again: the saved batches are kept.
- Only one batch translation runs at a time on a project, whatever the language.
- A translation typed by hand is not replaced, as long as it is not marked **To review**.
- A very long translation stops by itself after 500 calls to the AI or two hours. Start it again to go on.
- With no AI configured, the same translation is done by copy and paste, batch after batch.

### A local voice, with no connection

In Desktop mode, the presentation and the video are read aloud with the voices shipped, in French, English or Japanese.
There is nothing to download, and no text read leaves the computer. It takes a processor with AVX2.

- The speed is set without changing the pitch of the voice.
- The voice follows the language of each sentence. If the computer has no voice for that language, the subtitle stays on
  screen with “This sentence is not read aloud.” A sentence that mixes two languages is not read either.
- For a video with the voice, the window tells how far the preparation has got: “Preparing the voice: 12 of 40”.
- **VOICEVOX Nemo, for videos in Japanese**: this voice pack is optional and does not ship with the product. You put it
  in place yourself. It serves the video only, which then ends with three seconds of credits. Keep the “VOICEVOX Nemo”
  mention if you trim the end or reuse the sound alone.

### Also in 3.6

- **The presentation as PowerPoint slides** (**File > Export the map > PowerPoint slides…**): one slide per stop of the
  story, the picture of the step on the left, its sentences on the right and in the speaker notes. “Before and after” is
  added for a target state, and a summary ends the file. The texts and the table can be edited in PowerPoint.
- **The improvement summary sheet** (**File > Project > Improvement summary…**) sums up an improvement on a one-page PDF,
  in A3 or A4 landscape: current situation, causes, countermeasures, effect and next steps. It compares the map with the
  original state of a target state, with a milestone or with a snapshot of the indicators. With no before state, it stops
  at the countermeasures and presents an improvement proposal. The effect in money and the sign-off box are optional. A
  new chapter of the help and the manual, “Leading an improvement”, gives the method.
- **The Excel workbook of the map** has a “Map” tab, with the picture of the map.
- **Working in Japanese**: PDFs write Japanese as text, which can be searched and copied. With **Conversion input**, in
  the ribbon, the name of the chosen step is typed from its first letter through an input method. A spreadsheet is also
  recognized by the usual names of its columns in Japanese. A text file in Shift_JIS is read by itself when the
  interface is in Japanese; otherwise, choose its encoding.
- **The three sample projects** of Desktop mode, `CONGES`, `LEAVE` and the new `KYUKA`, in Japanese, are fully translated
  into a second language, their “Before the workshop” milestone included.
- **Fixed: copying a project while it is being edited.** In 3.5, in Server mode, duplicating a project, creating a target
  state, refreshing its reference or opening a proposal from its map while someone else was editing the original project
  could give an incomplete result, with no error message: a missing arrow, for instance. A milestone deleted while it was
  being opened could be wrongly reported as unreadable. In both modes, a `.pmap` copy could carry presentation comments
  more recent than its map. 3.6 reads the project in a single state, without making the people working on it wait. Copies
  already made do not change: if in doubt, make them again.
- **Fixed: applying a proposal of the assistant to the open map.** In 3.5, the RACI roles of the proposal were not taken,
  and the preview did not say so. An installation set to A, C and I, the default setting, even refused a proposal that
  carried an S. Lastly, a proposal that took two linked steps down into a new level, removing or replacing the arrow
  between them, was wrongly refused: “The map has changed in the meantime”. A step taken down a level could also lose
  its roles. 3.6 accepts the letters A, S, C and I, sets the roles with the rest, in one operation that **Ctrl+Z**
  undoes, and applies these level changes. The preview marks with “RACI” the steps kept whose roles change, says when a
  deleted step takes its sheet or its notes with it, and announces a refusal before **Apply**. A role that the proposal
  does not replace stays in place.
- **Fixed: opening a proposal of the assistant as a new project.** In 3.5, what the reply of the AI did not repeat could
  be missing from the new project: the detailed map of a step kept (when the proposal does not change the levels), its
  RACI roles, the status of its pain points, the rules it cites, the glossary, the presentation comments. 3.6 takes them
  from the original map. Projects already opened this way do not change; their original project has lost nothing.
- **Fixed: translations, undo and copy.** In 3.5, when a text had been translated again after an action, **Ctrl+Z**
  refused to undo that action and cleared the undo history. In 3.6, the action is undone; a translation typed by hand
  stays, marked **To review**. A step copied or duplicated in its project keeps the translations of its name, which it
  lost in 3.5.
- **Fixed: languages of a package.** In 3.5, importing a package, or replacing a project with one, left out without
  saying so the translations in a language not configured in the installation. In 3.6, the preview names these languages
  before you click.
- **Fixed: closing the window while a file is being sent.** In 3.5, closing **Open a file…** or **Insert a file…**
  during the sending did not stop it, and a refusal then passed without a message. In 3.6, the window stays open until
  the reply.

## What goes to the AI

The assistant is off until the administrator configures it, and nothing leaves without a click. The administrator also
chooses which classifications of project are allowed: for a project of another classification, the assistant refuses
every request, copy and paste included.

| You ask for | What leaves |
|---|---|
| A reply from the assistant | Your request, the files you attach to it, the content of the project and the open map, without the workshop notes or the “To check” marks |
| A translation in batches | The texts to translate, workshop notes included, and the glossary of the project |
| The reading of a photo of a whiteboard | The prompt and the reduced photos, which Topogenia does not keep |

The images attached to a map, the milestones and the accounts of the members never leave. The workshop notes leave only
to be translated. The names written in the project do leave with the rest: the panel says so before sending.

Only one other function can send text out: in a presentation, an online voice of the browser. It is off by default,
chosen by the person presenting, and kept to the projects whose classification allows it.

## Before you update

- **Your projects stay.** On the first launch, 3.6 makes a backup of your data, then updates them. Only the **Ctrl+Z**
  history is emptied. In Server mode, the administrator runs the update with `--migrate`.
- **3.5 no longer opens these data afterwards.** It says so without touching your projects. A backup tool may still see
  the file as modified.
- **The Desktop mode download is larger**: it contains the voices.

### Exchanging with a computer still on 3.5

The new formats are `.pmap` **1.7** and `.topogenia` **2.6**. 3.6 uses them only if the file really carries something
new. For instance, an attached image raises the package to 2.6, but not the `.pmap`, which carries no image. Otherwise,
it writes formats 1.6 and 2.5, which 3.5 opens.

Faced with a newer file, 3.5 refuses it and changes nothing:

- for a `.pmap`, it says that version 1.7 is not supported;
- for a package with no note or image, it asks you to update the application;
- for a package with notes or images, it says that the package does not hold the files expected. **The package is not
  damaged.**

To give a project to that computer, tick **Compatible with 3.5** when exporting. The window lists what will not be in
the file.

## Known limits

- **Voice**: no local voice in Server mode, nor without AVX2. In a presentation, a very long text can take up to two
  minutes before the first sound. For a video with VOICEVOX Nemo, a very long sentence can take several minutes, ten at
  most, and about 1.9 GB of memory. For a language other than French, English or Japanese, you need a voice installed in
  Windows or, in a presentation, an online voice that you choose. Adding a keyboard installs no voice. The voice may
  read some codes, symbols and abbreviations approximately, or skip them. The written sentence can be read in the
  subtitles; during the presentation, the **C** key shows them.
- **Notes and the “To check” mark**: a map of 100 steps becomes hard to read at around 100 to 150 notes. File them into
  the sheets, or hide them. **Group into a sub-process** and **Ungroup the sub-process** take the **To check** mark off
  the arrows that link that sub-process to the rest of the map: review them first.
- **SVG image**: with **Include an editable copy**, the file keeps every note in that copy, even if the image hides
  them. The copy does not carry the **To review** marks of the translations.
- **PDF**: Japanese is written there as text, which can be searched and copied. Chinese, and a line that carries a
  character the shipped fonts do not have (some kanji added in 2010, the signs ≒ and ㋿, a circled number above 20, an
  emoji), are drawn as an image: they can be read and printed, but not searched. A Chinese name typed in a French or
  Japanese text takes the Japanese forms of its characters, when the font has them.
- **Size of a Japanese PDF**: the font, reduced to the characters used, adds 0.1 to 1.3 MB in most cases. It goes above
  1 MB at about 2,870 different characters, regular and bold added up, and can reach 4.8 MB.
- **Attached images**: an image above 16,384 pixels on a side is scaled down without a message. A proposal of the
  assistant opened as a new project does not take the images: they stay in the original project. The editable copy
  inside an SVG image does not keep them either.
- **Names of tools**: the translation in batches does not take them. Translate them in a sheet, or through the Excel
  workbook. A sheet written in a language other than that of the project does not let you translate them. In Server
  mode, if a 3.5 project wrote the same tool with two rare spelling variants (such as `ß` and `ẞ`, or full-width and
  half-width katakana prolonged sound marks), the tool may appear twice after updating. Unifying its spelling is not
  enough: remove the tool from every sheet that cites it, wait for “Saved” at the top of the sheet, then type it again
  with a single spelling (if a deleted step still cited it, wait until the retention period of deletions ends). Its
  translations have to be entered again.
- **Texts that stay in their language**: the clarification request of a sheet; the description of a project on the home
  page; the name of a step of another map in the tooltip of its code, and that of a step of a detailed map in **Value
  stream**; the documents and the pain points of a “Leftovers” frame; a pain point detached from every step, in the
  improvement summary sheet and the narrated report. In the tooltip of the documents of an arrow, a name not translated
  is shown without telling its language.
- **Translate the project**: the number of texts to translate written above a map counts only the lanes, the steps, the
  arrows and the notes of that map; the count for the whole project is in **Translate the project**. A tool cited only
  by the sheet of a deleted step still counts there, until the retention period of deletions ends, and can prevent a
  change of the language of origin: translate it through the Excel workbook. If the language of origin changes during a
  translation in batches, the remaining texts are not written: start it again. If **Ctrl+Z** undoes the first
  translation of a lane into a language, a sheet filled in meanwhile with that lane as its actor keeps that translation,
  until the lane is translated again.
- **Translations of a copy**: in a project that was duplicated, or opened from a `.pmap` or a proposal, every
  translation counts as typed by hand; **Also redo the automatic translations and those marked to review** therefore no
  longer redoes them. A target state, a copy or a milestone opened under another name does not keep the translations of
  the former name. When you insert a `.pmap`, a tool already translated in the project keeps its translation.
- **Translation by copy and paste**: a batch holds 60 texts and 8,000 characters at most. A large project therefore
  takes many batches, and time.
- **Presentation comments**: a comment with no text in the language shown is not read; the step then says its ordinary
  sentences. A comment stays with its arrow when you reverse the arrow or reconnect it elsewhere: read it again. It is
  lost when a step is inserted on the arrow, or when a proposal of the assistant cuts the arrow.
- **Proposals of the assistant**: applied to the open map, a proposal does not replace a sheet already filled in and
  clears no entry (RACI role, headcount, incoming volume, share of the cases, value for the customer). Make these
  changes by hand.
- **Comparison**: the notes, the attached images and the marks take part neither in **Compare** nor in “Before and
  after”. The **Differences** panel names the items in their language of origin. Between two states with different
  languages of origin, the translated texts are not compared, and the panel tells how many.
- **Narrated report of the assistant**: the diagrams, the tables of the steps and the table of the pain points follow
  the language shown. The paragraphs written by the AI keep the language in which the report was asked for.
- **Notes sorted into the sections of a sheet**: the assistant handles one step at a time. The documents and the pain
  points cited in a note are entered by hand in the sheet.
- **Improvement summary sheet**: a pain point deleted or rewritten since the milestone stays there in its language of
  origin, as do those of a milestone set before a change of the language of origin. A pain point no longer attached to
  any step, and left open, can no longer be closed; the sheet marks it “detached”. If the working day of the project has
  changed since the milestone, the lead times in days of both columns are written with the current working day: a lead
  time may look changed when it was not. The slides do the same.
- **PowerPoint slides**: a sentence written by Topogenia is declared in the language shown, even when it cites a name
  not translated. From a detailed map, “Before and after” covers the whole project. A pain point of more than 240
  characters is shortened there. The display has not been checked in LibreOffice Impress.
- **SVG image in Japanese**: it was checked in Word and PowerPoint of Microsoft 365, with Japanese as the editing
  language. For Office 2016 or 2019, or another editing language, prefer the PNG image.
- **Line breaks**: they can differ slightly between the screen and an exported file, for example after the hyphen of a
  code or before “…”. In the BPMN view, a vertical title that mixes Japanese and Latin letters reads in two directions.
- **Opening a spreadsheet**: the usual names of columns are recognized only in French, English and Japanese. In another
  language, Chinese included, only the column names of the application are. Opened from the **File** menu of a map, a
  spreadsheet keeps only the RACI letters set in the installation, A, C and I by default; each S role set aside is
  reported after the creation. Opened from the home page, it keeps A, S, C and I.
- **Validated versions**: only the latest validated version of a sheet can be viewed.
- **Older files**: in a `.pmap` 1.6 or a 2.5 package, two operations with the same text and the same tool can swap their
  translations if they were moved.
- **Japanese texts**: the interface, the help and the manual in Japanese were written and checked by AIs, without review
  by a native speaker. Report an awkward phrase on the public repository:
  https://github.com/PeterBarcauti/topogenia/issues
- **Typing Japanese**: it was measured with the Windows input method, in Edge. Another input method, Firefox, macOS,
  Linux, Chinese, Korean and touch screens were checked by simulation only.
- **Help and manual**: the search of the help does not split Japanese words; search for a word as it is written on the
  page. The screenshots show Desktop mode.
