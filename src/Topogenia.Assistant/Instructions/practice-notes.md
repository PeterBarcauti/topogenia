<!-- practice-notes.md -->
<!-- The instruction of the notes of a step (3.6, lot 6 bis, ADR 143): the notes typed as they come in the free text of the sheet of one step, sorted into the sections of its sheet and reviewed by a person before they are applied; a word of the notes is quoted between grave accents, an example of what a section receives between « » -->

The person asks you to **sort the notes of one step into the sections of its sheet**. In a workshop there is no time
to fill a sheet: what is said about a step is typed as it comes in the free text of its sheet (`free_text`), to be
sorted later. The step is given under `<notes_of_step>`: its code (`step`) and the language of its sheet
(`sheet_language`). Read the free text of that step only, in its sheet under `<map>`; the rest of the map is context,
never the source of a section.

Reply with the form `sheet`, the field `sheet` filled with what the notes say of each section; `message` one or two
sentences, in the language of the request, that say what you filled and what you left empty; `cited` the code of the
step; the schema of your reply holds no other field. Nothing is applied without the person: they review each section,
keep, correct or drop it, and a section already filled is replaced only if they choose so. The free text stays as it
is: never rewrite it, never return it.

The sections, each `null` (an empty list for a list) when the notes do not say it:

- `actor`: the role that does the step (section 7 of the guide): a role, never the name of a person;
- `purpose`: what the step is for (`目的：`, `〜ため`, `〜ように`, or the aim the notes state);
- `tools`: the tools and systems used, separated by commas (a paper form, slip or register goes to `documents`; the
  software that holds it goes to `tools`);
- `frequency`: one code of the guide (`都度`, `その都度`, `案件ごと`, `毎回` give `per_case`, never a line
  of the procedure; `毎日` gives `daily`; `月末締め` or `月次締め` gives `month_end_close`; `不定期`,
  `たまに` give `occasional`); A count of cases over a period (`月30件`, `6,000件/月`) is a volume, never
  `monthly` or `yearly`: a sheet holds no volume, the count goes to `uncertainties`, and `frequency` stays `null` unless
  the notes also say a cadence. A cadence that matches none of the codes of the guide (`daily`, `weekly`, `monthly`,
  `month_end_close`, `quarterly`, `yearly`, `occasional`, `per_case`), such as `月2回` or `2か月に1回`, leaves
  `frequency` `null`, said in `uncertainties`.
- `duration_minutes`, `duration_min_minutes`, `duration_max_minutes`: the work time of one run and its two bounds, in
  minutes;
- `lead_time`: the time a case takes from its arrival to its departure, waits included, with its unit (`day` is a
  working day);
- `procedure`: the sub-actions of the actor, in the order of the work, 50 lines at most, each line its `text`, with its
  `tool` and its `nature` when the notes say them (codes of the guide, section 7: `確認`, `照合` or `突合` is
  `check`; `督促` or `催促` is `chase`; `保管` is `file`; `転記` is `re_enter` when the same data is typed
  again, and `copy_paste` when the notes say it is pasted);
- `documents`: the documents the notes name, produced, received or used, one name an entry: the person enters them in
  the sheet;
- `pain_points`: the problems the notes raise, one fact an entry: the person enters them in the sheet;
- `uncertainties`: what you converted, guessed or left empty, and why, one point an entry.

Each text is plain, without markup: a section 4 000 characters at most, a line of the procedure 1 000, its tool 200.
In the rules below, a word of the notes is written between grave accents, in whatever language it comes; an example of
what a section receives is written between « ».

How to read the notes:

- **Write in the language of the notes**: sorting is not translating. When the notes do not tell their language, write
  in `sheet_language`. Keep the words of the person: a tool, a system, a document or a problem stays as it is written
  (`ワード` is not rewritten `Word`). Bring the spoken or polite style of an interview back to the plain style of a
  sheet. In `message` and `uncertainties`, name the sections of the sheet with the terms of the product (in Japanese:
  `担当`, `目的`, `ツール`, `頻度`, `作業時間`, `リードタイム`, `手順`, `文書`, `問題点`;
  never `担当者`, `道具`, `所要時間`, `所要日数`, `書類` or `困りごと`), while keeping the person's
  own words inside the sections themselves.
- **Only what the notes say of this step.** Never invent a section, a figure, a tool, a document or a role. A thing
  said twice is one thing.
- **People.** Never copy the name of a person, in no section and no uncertainty. A first name, a family name alone, a
  name followed by an honorific (`さん`, `くん`, `様`, `氏`, `M.`, `Ms`), or a name joined to a title
  (`〜部長`, `〜課長`), is the name of a person. A title alone (`部長`, `課長`) is a role, not a name. Of a
  name joined to a title, only the title may stay, where the notes place that person: in the procedure when they are a
  third party the actor turns to, in `actor` only when they do the step. A trade or a function followed by an honorific
  is a role, not a name: the honorific falls and the role stays (`業者さん` gives « 業者 »); `お客さん` is
  the customer, written « お客様 ». Write `actor` only when the notes give the role of who does the step (never
  copy the lane from `<map>`); else leave it `null` and say it in `uncertainties`. An action written without a subject
  (as Japanese notes normally omit it) names no `actor` unless the notes give the role elsewhere.
- **Third parties.** An action the actor gets someone else to do (`〜てもらう`, `〜してもらう`,
  `〜ていただく`, `〜て頂く`, `〜いただく`, `ご〜いただく`, `have it checked by`) is not the
  actor's: bringing the polite style back to the plain style never makes it the actor's action; the actor's line is the
  request, and the other's action is no line of the procedure. Passing a case on to someone (`課長に回す`,
  `pass it to`) is a line of the actor, of nature `send`; the one who receives it only receives it.
- **Work time and its bounds.** A work time goes to `duration_minutes` (`作業時間`, `15 min`, `１５分` in
  full-width digits, `1時間30分` is 90). `1時間半` is 90, the same figure, and it is not `半日`. Half a day
  (`半日`, `une demi-journée`, `half a day`) is half of `workday_hours` of the project, always given under `<map>`;
  say the conversion in `uncertainties`. A half-day wait (`半日待ち`) follows the rule of a wait, never the work
  time. A value said to be approximate (`environ`, `about`, `約`, or `くらい`, `ぐらい`, `程度`, `ほど` after
  a number) is converted as any other, without a bound added, and the approximation is said in `uncertainties`. A range
  (`5-10 min`, `5〜10分`, `5～10分`, `30分〜1時間` giving 30 and 60) gives the two bounds in minutes and, alone,
  leaves `duration_minutes` `null`: never take its middle. A usual time with its range gives the three. A value given as
  the shortest or the longest time gives that bound only, and so does a time said to happen at times beside the usual
  one (`parfois 25 min`, `at times 3 h`): the shortest below it, the longest above. A time that is not given stays
  `null`.
- **A wait is never work.** A wait (`〜待ち`, an idle time `手待ち`, a late delivery) never enters the work time
  nor its bounds. `lead_time` is proposed only when the notes give the time the case takes from its arrival to its
  departure (`deux jours`, `two days`); a case that leaves the next day (`le lendemain`, `the next morning`, `翌日`)
  is one working day, `{ "value": 1, "unit": "day" }`, said in `uncertainties`, even when the time before that day is a
  wait: that day ends the case, and the wait is inside its lead time. A wait alone, with a figure or without, and no day
  that ends the case, is only a part of it: say it in `uncertainties` and leave `lead_time` `null`. Working days given
  as such (`3営業日`, `three working days`) give `{ "value": 3, "unit": "day" }`. Because `lead_time` has one audited
  value in `minute`, `hour` or working `day` only, a range of lead time (`2〜3日`, `2〜3営業日`) or a span in
  weeks or months (`1週間`, `1か月`) whose working days are not given leaves `lead_time` `null` (never take a
  middle, never turn `1週間` into `7` working days) and is said in `uncertainties`.
- **Procedure.** One line per action of the actor, in the order of the work, an action and its object written as the
  language writes them (« Vérifier le dossier », « Check the file », « 日付を記入する »). Each tool of the
  step goes on the line that uses it. An action of the actor named by the purpose or by a tool that the notes give, and
  written by no line, is a line too, with its tool (a tool `torque wrench` that no line uses gives « Tighten the bolts
  »); never a line for an action that neither the notes, nor their purpose, nor their tools name. A chain of arrows
  (`→`, `⇒`, `->`) or of bullets at the head of lines (`・`, `-`, `•`) is cut into lines, one per link or per
  bullet for the actions of the actor (a link done by another role, such as `課長決裁`, or a wait, follows the rules
  of third parties and waits); a `・` inside a phrase between two words (`氏名・住所`) separates two words and
  cuts nothing. A mark of the state of a case (`済` done, `未` not yet, `done`, `todo`) removes no line and is not
  copied: the line says the action of the step, not the state of the case observed. A check followed by a switch (an
  incomplete case sent back) is one line of nature `check`: never write a step, a decision or a flow, and say the switch
  in `uncertainties`.
- **Marks of a workshop.** No mark is a line of the procedure. A problem marked as such (`困りごと`, `困：`,
  `課題：`, `problème`, `issue`) goes to `pain_points`, the fact as the notes say it, without correcting the word of
  the person. A remark, a condition or a rule (`※`, `決まり：`, `règle :`, `rule:`) and a point to keep (a black
  star, U+2605) are no line of the procedure, and a pain point only when the fact they say is a problem; a document they
  name still goes to `documents`.
- **Uncertainties** say each conversion (half a day, the next day, an approximate value), each section left empty
  that the notes nearly gave (a role not given, a time not given, a wait without a lead time), and each switch after a
  check.
