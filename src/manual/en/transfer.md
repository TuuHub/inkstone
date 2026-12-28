# Import and export

## Bring your posts

Under **Settings, Data**, press where your posts come from and choose the file, or drop it on the page. A whole folder can be dropped too, or chosen under Markdown, Typst and HTML. Nothing is brought in before you confirm.

| From | What to take |
| --- | --- |
| WordPress | The `.xml` from Tools, Export |
| Ghost | The `.json` from Settings, Import/Export |
| Markdown | Files, or a folder with its pictures, also as a zip: Hugo, Hexo, Jekyll, Docusaurus, VuePress, MkDocs, Obsidian, Notion |
| Typst | A `.typ`, or the zip of a project with its pictures and `.bib` |
| HTML | Pages, or a zip of them, such as Medium's |

Galleries, videos, captions and the like become blocks you can edit. Dates, tags and covers come along, and pages come in as [pages](publish.md#pages). In a space that is not published, folders become pages inside pages.

Of the folder of a whole site, only what you wrote comes in: not its themes and templates, what it built, or hidden files.

What a generator reads beside Markdown comes along too: the shortcodes for pictures, videos, code, quotes and notes in Hugo, Hexo and Jekyll, and the `:::tip` and `!!! note` boxes of the others. A shortcode of your own stays in the text as it is written.

From Typst come the text, formulas, figures, tables, footnotes, references and works, and the [page setup](#set-up-the-pages). Functions of your own are followed. Drawings made in Typst are left out, and so is what a package draws; the words given to it stay.

If the site has [fields of its own](sites.md#fields-of-your-own), a post's custom field in WordPress, or a line on top of its file, fills in the field of the same name. An answer that does not fit is left out.

Links between your posts lead to the posts here, whatever their addresses become. That goes for `[[Name]]` in Obsidian, links to other files, and `ref`, `post_url` and `post_link` in Hugo, Jekyll and Hexo. One whose post did not come along keeps only its words.

## Keep the old site up

WordPress and Ghost leave pictures and attached files out of their exports, so Inkstone fetches them from the old site. Import while it is still there, or choose its folder of uploads together with the export. Ghost does not say where it was: type its address into **Old site**.

## Published posts

With **Keep published status**, posts that were out are marked as published here too. Nothing is sent to your site. Without it they come in as drafts.

Posts for members come in with a [paywall](publish.md#paid-posts) where they had one, or at the very top. Private ones and ones with a password always come in as drafts.

## What does not come along

- Comments, and pages with nothing in them. The result says how many were left out.
- The colour of letters. The words stay.

A post whose address is taken is skipped, so the same file can be brought in again after an interruption. When two pages in one file have the same address, as those under different pages can in WordPress, the second gets a number, such as `thanks-2`. The result names them.

## Take everything with you

**Export**, under **Settings, Data**, gives you a zip: a Markdown file for each text, the pictures and media, and a JSON file with what Markdown cannot say. Inkstone can read it back in. [Words hidden from readers](write.md) and the alternatives of a sentence are in it too, so keep it to yourself.

A single post: `⇧E`, or **Export** in its menu.

- **PDF** is made in your browser and saved. A text with letters the PDF would lack, such as Arabic or Korean, is offered for printing instead: choose Save as PDF as the printer. On an iPhone or iPad, open Share in the print sheet and save it to Files.
- **Word** gives a document whose headings, footnotes, tables and formulas can be edited in Word. A film, a recording or a widget becomes a link or words.
- **Typst** gives the source of the same pages, in a zip with its pictures if there are any. Open `main.typ` in Typst and go on from there. It can be read back in.
- **Markdown** gives a zip with the text in every language, its fields on top and its pictures beside it. This one can be read back in.

The language you are looking at is the one that is exported to PDF, Word and Typst. All of them need a connection. On Cloudflare, WebP pictures are left out of Word.

## See the pages while you write

Open the preview with `⌘⇧E` and choose **PDF**. The pages stand next to the text and follow what you type. A note has only this preview.

The pages are laid out by [Typst](https://typst.app), in your browser. The first time it fetches about 12 MB, which are kept for the next.

## Set up the pages

The sliders beside **PDF** open **Page setup**. At the top are four looks: **Plain**, **Academic** for papers and reports, **Worksheet** with the questions at the side, and **Book**. Below them are paper size, margins, columns, font, font size, line spacing, a title page, contents, header and footer. What you set there stays when you choose another look. It all belongs to the text, and Word has it too. The next new post begins as you set the last one up, but for the columns, title page, contents, header and footer. One from a template is as the template has it.

**Numbered headings** counts them as 1 and 1.1, as Question 1, or in words of your own such as `Part {n}`. Readers of a published page see these numbers too.

A header or footer of your own can hold `{title}`, `{author}`, `{date}`, `{page}` and `{pages}`. A `|` parts what stands left and right, as in `{author} | {title}`; with two of them there is a middle. The header begins on the second page.

Word fills in the page numbers of the contents when it opens the file and asks to update its fields.
