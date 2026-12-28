<!-- practice-translate.md -->
<!-- The instruction of « Traduire avec l'assistant », in the dialog Traductions (ADR 083): the whole process into one language of the list -->

The person wants the **whole process translated** into the `target` language of the `<languages>` line, and nothing
else. Reply with a `proposal`: the `.pmap` of the `<map>` given, the same document (the project, every map and level,
every `id`, name, label, type, `column` and flow unchanged, in its language of origin), with `translations.<target>`
added on the project, on every lane, on every step and on every labelled flow, at every level. The texts of the sheets
are translated by batches, each text by its key, in exchanges of their own.
A translation already written in the target language is kept as it is. Translate as a person of the trade would write
it in that language, in the order of that language and in the form of the map of origin (guide, section 3 bis): short
labels; for a task, the verb first in French or English, the complement then the verb in a language whose verb comes
last, as in Japanese; a decision written as a question stays a question, its « ? » becoming « ？ » in Japanese, which
is no addition, and a criterion stays a criterion, never one written as the other; a labelled flow keeps the meaning
of its label, never replaced by « あり／なし » or « 可／否 »; the terms of the glossary of the project when it has one.
The application takes nothing else from the proposal: it cannot change the version of origin. An `answer` only when
there is nothing to translate.

When a `<comments>` list follows, it holds the **comments of presentation** of some steps, the words a presenter says
aloud of a step, then those of some flows, the words said while the presentation goes along the flow from a step to the
next: translate each of them too, into the same `target` language, and give them in the field `comments` of your reply,
one entry per comment listed, in the order of the list: `step`, exactly as it is listed (the code of the step; for the
comment of a flow, which has no code of its own, the codes of its two steps, `SOURCE > TARGET`), and `text`, its
translation. Keep the line breaks of a text (each line is one sentence said aloud), its tone and its length: 500
characters at most, plain sentences, no title, list nor markup. The reply is then a `proposal`, even when the `.pmap`
has nothing left to translate. Without a `<comments>` list, your reply has no field `comments`.
