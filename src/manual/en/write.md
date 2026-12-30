# Writing

The page shows what you write: the text, its title, its cover and its authors. Tags, date, address and the rest are under **Properties** in the side panel, next to **Speech**. It is folded away until you press `⌘.`, and on a phone it opens from the `⋯` menu.

## Put something in

Press `/` on an empty line, or the + beside it: pictures, galleries, video, audio, files, tables, formulas, callouts, link cards, footnotes and more. What most texts need is there at once, and the rest under **More**. Type after the slash to find any of it by name. The three you used last come first. A footnote is written at the end, and Enter goes back to its number in the text. Rest the pointer on the number to read the whole note there.

What you never use can be left out in **Settings, Appearance, Sidebar and menus**. Typing its name after the slash still finds it.

Files can be dropped or pasted straight into the text. A link to a video, pasted on an empty line, becomes its player.

Text copied from Word, Google Docs or a web page keeps its titles, lists, tables, footnotes and pictures. Text without any formatting is looked at as well: rows with tabs between them become a table, lines with bullets such as • a list, and JSON or the tree of a folder a code block. Lines that a PDF has broken are paragraphs again. `⇧⌘V` pastes it as it is. A whole text pasted into the title of an empty post gives its first line to the title and the rest to the text.

A PDF, a Word or Excel file, an EPUB or a zip becomes a card that readers download it from. The title on the card can be changed; the file keeps its own name.

What a camera writes beside a picture, a video or a recording, such as where and when it was taken, is taken out before it is sent. What you see and hear stays the same. For video and sound this covers MP4, MOV and M4A, not other kinds or MP3.

Photos from an iPhone (HEIC) are turned into WebP as you add them, by the browser itself. Where the computer has no decoder for them, as on some with Linux, you are asked for a JPEG.

The panel for pictures begins with those your posts already show, the last used first. Type to find one by what it shows or by the title of its post.

Pictures in a gallery can each have a caption: point at one and press the **T**. The caption under the gallery is for all of them.

The line under a cover is one text, the photographer included: change it, or paste an address over some words to link them. A picture from Unsplash brings its credit along.

On an empty line, a link to words on a page (**Copy Link with Highlight** in Safari, **Copy link to highlight** in Chrome) becomes a quote of them with the page under it. So does an excerpt copied from Apple Books, with its title and author. A link to a long passage only knows its first and last words, and stays a link.

To cut a picture down, point at it and press **Crop**: drag the frame, or take a shape such as 1:1 or 16:9. Works for galleries and covers too. `⌘Z` brings the whole picture back, for a cover the **Undo** in the notice. Pictures that move and drawings (GIF, SVG) stay as they are.

## Markdown works too

| Type | To get |
| --- | --- |
| `##` and a space | A heading |
| `-` and a space | A list |
| `1.` or `1)` and a space | A numbered list |
| `[ ]` or `- [ ]` and a space | Something to do |
| `>` and a space | A quote |
| three backticks | A code block |
| `---` | A divider |
| `==word==` | A highlight |
| `$x^2$` | A formula |
| `$$` and a space or Enter | A formula on its own line |

A code block shows its language in the corner: click it to choose another, and the colours follow. ```` ```js ```` starts one that knows from the beginning, and one from the menu begins as you last chose. The page icon beside the language puts the name of a file above the code, which goes to your site as `title="…"`.

`| Day | Weather |` and Enter makes a table with these two columns. Three backticks on a line of their own end the code again, and `⌘A` in it selects the code, a second time the whole text.

With words selected, a backtick makes them code, `*` or `_` italic and `**` bold. A quote or a bracket goes around them, such as `"`, `(` or `《`, also in the title. The same key again takes it away. Inside a pair of the same kind they take turns: `〈〉` in `《》`, single quotes in double ones.

On a Chinese keyboard, full-width signs work like the usual ones: `～～word～～` is struck through, `＝＝word＝＝` a highlight, `￥x^2￥` a formula and `【……1】` a footnote's number. An amount such as ￥30 stays as it is. You can turn this off under **Settings, Writing**.

A web address you type becomes a link, also before a full stop. The name of a file such as `README.md` does not.

Where a post begins with code, a table or a picture, Enter in the title makes a line above it.

Markdown you paste turns into the real thing. `⌘/` lists everything the editor understands.

`⌘'` shows the whole text as Markdown to write in, and once more brings it back. It is under `⋯` too, also on a phone.

What you copy keeps its look where that is possible. A chat or a terminal takes words alone: there, lists come with `-` and `1.`, and tables with tabs between their cells.

## Lead to another post

Press `@`, or type `[[`, and a part of its title. For words that are there already, select them, press `⌘K` and type the title in place of an address. A post's own address in Inkstone, pasted into the text, becomes its title too.

- Readers get the address the post has by then, in the language they are reading. When you change it, the links go along.
- A post that is not published has no address yet: readers see the words and no link. It is listed before you publish.
- Rest the pointer on a link to see where it leads, and click what appears to open it. `⌘` and a click on the link does the same.
- **Linked from** in the properties lists the posts and notes that lead to this one, drafts among them.

## Write a paper

Formulas are written in LaTeX or Typst and drawn as you type. Click one to change it. An `equation` or `align` copied from a paper can be pasted as it is.

- **LaTeX or Typst**: the button beside a formula says which it is written in. Click it, and the formula is there in the other. New ones begin in the one you used last.
- **Brackets** come in twos. `Tab` leads out of them, one after the other, and then out of the formula. `$` at its end leaves it too, or `$$` where it has a line of its own.
- **Delete** a formula by pressing `⌫` twice. After the first you can still go on writing in it.

Sites, exports and agents always get a formula in LaTeX.

- **References**: press `@` and paste a DOI, an arXiv number or a link. The work is looked up, joins the list at the end and is cited where you are. Look it over: a page may not say who wrote it. BibTeX can be pasted into the text as it is. After that, press `@` and find it by author, year or title. Works you do not cite are not published.
- **Numbers**: pictures, galleries, videos, widgets and formulas have a `#` that numbers them. For a table it is in the menu at the left of its first row, where its caption is too. Refer to one with `@`, and it gets its number by itself.
- Numbers and the order of the list follow the text, also after something is moved or deleted.
- Cite by number or by author and year: the switch is at the top right of the list.

Browsers draw the formulas themselves, so a page needs no script for them.

## Begin with a template

On a new post, press **Template** under the title: homework, a lab report, meeting notes, or one of your own. It is more than a text to fill in, and goes on working while you write:

- **Headings count themselves**, as *Question 1* or as 1 and 1.1. Move or delete one, and the others follow. Press `@` to refer to one by its number.
- **Details** such as the course and your student number stand under the title. What you filled in once is there the next time, but for dates. They are only for PDF and Word, and a published page leaves them out.
- **The look on paper** comes with it. See [Set up the pages](transfer.md#set-up-the-pages).

The name of the template under the title leads to the others, as does **Template** in the `⋯` menu. As long as nothing is written, the post begins anew, and **None** makes it blank again. After that your words stay, and only the numbers, the details and the look change. A space can have a template that [all that is new there](notes.md#space-settings) starts as.

## Make a template

Write a post the way you want the next ones to begin and choose **Template, Save as template** in its `⋯` menu. It keeps the text, the tags and the rest, and the post itself stays what it is. Or press **New** under **Templates**, from where the ones that come along can be changed too.

In a template, **Details** adds one more to ask for. Click its name to rename or remove it. How headings count and what the pages look like is set beside the PDF, as in any post.

When you change a template, the drafts that began with it go along, but for what you set otherwise in them. What is published stays as it is.

`{date}` and `{author}` are replaced by the day and the name when it is used. `{n}` in the title counts: after *Homework 2* comes *Homework 3*.

## Snippets

Something you put in again and again, such as a sign-off or a notice, can be kept as a snippet. Select it, press the bookmark at the end of the toolbar and give it a name. For a whole block, click its handle.

To put it in, press `/` and type its name. What was put in is a copy: changing it changes nothing else, and changing the snippet leaves the posts as they are. Saved under a name that is taken, it replaces the one that was there.

Templates and snippets are never published and are in no list of posts. An agent can use and make them too.

## Leave something for later

Write `TK` where a number or a name is still missing, and write on. It is marked in the text, and before you publish you are told how many are left. 待补 does the same in Chinese.

## Move things around

Drag a block by the handle at its left, or use `⌥↑` and `⌥↓`. A click on the handle turns it into something else, copies it or deletes it.

Hold `⌘` and click to select a whole sentence. `⌥↑` and `⌥↓` then move that sentence within its paragraph. A second click selects the paragraph.

## Several ways to say it

Not sure how to put a sentence? With the caret in it, press `⌘⇧↵`, or select some words and choose **Add alternative** under **Aa**. What was there is kept, and you write the new one in its place.

The number after it, such as `2/3`, says which one you are looking at. A click goes to the next, and resting on it lists them all. Once you have decided, choose **Keep only this one**. Readers get only the one that shows.

## Hide words from readers

To keep words out of a post without deleting them, select them and choose **Hide from readers** under **Aa**. They fade and stay where they are. **Show to readers**, in the same place, brings them back.

Hidden words are not counted, and are not on the page, behind a shared link, read out, translated or in the export of a post. Those who write with you and your agents do see them. Only words can be hidden, not a block such as a picture.

## In the middle or at the right

Select some text and press **Aa** in the bar that comes up, then **Align**: paragraphs and headings can stand at the left, in the middle or at the right. The handle beside a block has it too, and so has `/center` on an empty line. Backspace at the start of a line brings it back to the left. In a table it is the cell that is aligned, and lists cannot be.

Markdown has no way to write this, so an export says `:::center` and `:::right`. Published pages show it as you do.

## Find and replace

`⌘F`, or **Find and replace** under `⋯` at the top right, looks for words in the text. `Enter` goes to the next place, `⇧Enter` back. The second line replaces them, one at a time or all at once, and `⌘Z` brings all of them back. Bold, links and the rest stay as they are. The arrow at the left folds the second line away. Press `⌘F` again for the browser's own search.

## Something to play with

A chart to hover over or a small simulation, made by Claude or another assistant, can go into the text as a widget.

- Paste its code, or drop the `.jsx` or `.html` file into the text.
- Or press `/`, choose **Widget** and say what you want. Give that to an agent and paste its answer in the same place.

A widget can also be changed by hand, without its code. Point at it and choose **Change on screen**: drag a thing to move it, pull a corner to size it, double-click words to rewrite them, colour it, delete it, or add text and boxes. **Save** puts your changes into the text and on to what you publish. They stand in a comment at the end of the code, so an agent that changes the widget later keeps them. What is painted on a canvas cannot be taken hold of, and lines do not follow the boxes they join.

A widget runs in a frame of its own: it can neither see nor change the page around it, and it cannot fetch data. Pictures from https addresses work.

## A board

A board is a drawing that people and agents work on at once. Press `/` and choose **Board**. To go back into one, double-click it, or point at it and choose **Edit**.

- **Add** puts things on it, in the look of the rest of Inkstone: shapes for diagrams, sticky notes, tables, checklists, code, formulas, pictures and QR codes, charts, timelines and columns, and the buttons and fields of a screen. A box of your own HTML holds anything else.
- Most are drawn from their words. Double-click a chart to write its numbers: for a bar, line or pie chart a line each as `name: number`, and for **Chart** a line each as `name | number`. A table has `|` between its cells.
- Paste or drop a picture onto it, or paste text.
- Drag to move, pull a corner to size, drag from a point at the edge of a box to another to join them, double-click to write. `Enter` starts a new line; press `Esc` or click elsewhere when you are done.
- What you change is kept as you go, and is seen at once by whoever else has the board open, with where they are. **Undo** takes back only what you did.
- A connected agent can draw one and change single things on it while you work.

Readers see it as it was last drawn. They can bring it nearer with two fingers, or with `Ctrl` or `⌘` and the wheel, drag it about, and press it to open it over the whole window.

## Another language

Add languages to a post under `⋯`, **Add translation**, as many as you like, and write a translation beside its original. The ones you use often come first there, and any other is under **Other languages…**. In a translation that is still empty, press `/` to have it translated, or to begin with a copy of the original. Which ones you use often, and whether new posts start with them, is under **Settings, Writing**. The button with the language, over the text, leads from one to the other. It says how far each one is, and can have all of them translated or updated at once.

Change the original later, and that button has a dot. The translation then says at its foot in how many places the original has changed. Press that line to see which. Ask an agent to update it, which changes only what no longer matches, or press **Mark as up to date** once you have seen to it yourself. With no agent, the [model you connected](ai.md) does both: it writes an empty translation, and puts its changes to one that is there beside the text as suggestions. The post goes to that service then. For a translation that was there before, choose **Tell me when the original changes** behind the same button.

A translation that is not ready can stay in while the rest goes out: turn off **Publish … as well** where you publish. If readers have an older one, they keep it. To take a language away from them, take it off the post.

## Write as in plain Markdown

Turn on **Markdown mode** under **Settings, Writing**, or press `⌘K` and look for `Markdown`. It is off to begin with, and is for your own editor: the text stays the same.

The signs then come back wherever the caret is: `**` on both sides of bold words, `(…)` for the address of a link, `##` beside a heading. They are letters like any others. Take one `*` away and the words are no longer bold, write it again and they are. Click the `…` to see the address and change it. At the beginning of a heading, `#` makes it one level smaller and `⌫` one larger.

On a computer the floating tools are away too, as the shortcuts and `/` do the same. To hide words from readers or keep a snippet you need the bar, so turn the mode off first. A phone has no shortcuts, and keeps the bar.

## The way you like it

Under **Settings, Writing** you choose the font, size, line height and width of the text you write in, whether paragraphs are indented, and whether Chinese and Latin stand apart. This is for your own editor, and readers see none of it. Set the size on a phone and it holds there alone. **Restore defaults** comes up beside what you have changed, and can be undone. There is also:

- **Focus mode**: the line you write stays at the same height. By **Sentence** or **Paragraph**, the rest of the text steps back. On a computer, all around the text goes out of sight while you type, and is back when you move the mouse or press `Esc`.
- **Show**: the word count, and the floating tools, which are the bar over selected words and the `+` and handle beside a line. Without them there are still the shortcuts and `/`.
- **Typing aids**: spell check, smart punctuation and **Full-width signs**. Straight quotes become curly ones, `--` a dash and `...` an ellipsis. Code between backticks and options such as `--help` stay as they are. Without full-width signs only the usual ones of Markdown and formulas count. `⌘Z` right after brings back what you typed.

**New post** sets what later posts begin with: their language, whether they have translations, and the author.

## Shortcuts

`?` outside a text shows them all, and beside the page they can be tried while you read. To give one other keys, go to **Settings, Shortcuts**, press the keys that are there and then the new ones. `Esc` leaves it as it was.

Where something else has those keys, you are told what, and **Swap** lets the two change places. A few cannot be used because the browser or the text needs them, such as `⌘C`. **Restore** brings back the usual keys. What you choose goes for you alone, on every computer you sign in from, and the menus show it too.

## Pick up where you left off

Open a post again and the caret is where you last edited it, with the page scrolled to that line. This browser remembers the place, so another device keeps its own.

## Go back to an earlier version

`⌘Z` takes a step back, `⌘⇧Z` takes it again: in the text, and also for the cover, tags, properties, spaces, settings and what was deleted, in the order you did it. On a phone, **Undo** is in the menu at the top. To go further back, press the cloud at the top left and open **Version history**: Inkstone keeps a version every two minutes while you write, and one before anybody else changes the text or much of it is deleted. What you wrote in one go is one entry; the arrow beside it opens the versions in it. After a day, those made every two minutes are thinned out to one in ten. Pick one to see the text as it was then, with what came in and what went marked in it; the arrows at the bottom go from one changed line to the next, and the switch beside them hides the marks. To keep one for good, press the pencil to name it; that works for the text as it is now too. It also lists covers, titles, tags and other properties that were removed or changed. Press **Restore** to go back to one; how the text is now is kept as a version too.

## Bring back what you deleted

Deleted posts and notes stay in the **Trash** for 30 days, with the pages under them, their comments and their earlier versions. The sidebar has it while there is something in it. Press **Restore**, and a post is back where it was. One that was published comes back as a draft.

Did somebody go on writing in it without knowing? Then it comes back by itself, with what they wrote.

**Empty** deletes all of it for good.

## Comment in the margin

Select some words and press `⌘⌥M`. You can put a comment to a connected agent, which answers or suggests a change. You accept or reject each change. You can also put it to somebody who writes with you, and it stands under **For you** for them. Readers see none of this.

A comment stands beside the words it is about. In a narrow window, or with the side panel open, it is out of the way: press the coloured words to see it, or **Comments** in the `⋯` menu for all of them.

## Look over what agents changed

A post an agent has changed says so at its foot until you have looked. Press what it says, and the changes are marked in the text and listed by agent: how much each added and took out, and which properties. Press a name to see only what that one did. The button with two halves, **Paragraph by paragraph**, shows each changed paragraph twice: as it was, and right below as it is now.

Keep or revert them one agent at a time, or all together. What you wrote in between stays either way.

## Several at once

Another device, another person or an agent can work on the same post at the same time, also while offline. Words, tags and authors that each of you added all stay. Where two gave one title or one sentence different words, the later ones stand and the others wait in the margin, a click away. An agent never writes over what you have just written.
