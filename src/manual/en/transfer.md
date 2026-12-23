# Import and export

## Bring your posts

Under **Settings, Data**, press where your posts come from and choose the file, or drop it on the page. A whole folder can be dropped too, or chosen under Markdown and HTML. Nothing is brought in before you confirm.

| From | What to take |
| --- | --- |
| WordPress | The `.xml` from Tools, Export |
| Ghost | The `.json` from Settings, Import/Export |
| Markdown | Files, or a folder with its pictures, also as a zip: Hugo, Hexo, Jekyll, Docusaurus, VuePress, MkDocs, Obsidian, Notion |
| HTML | Pages, or a zip of them, such as Medium's |

Galleries, videos, captions and the like become blocks you can edit. Dates, tags and covers come along, and pages come in as [pages](publish.md#pages). In a space that is not published, folders become pages inside pages.

Of the folder of a whole site, only what you wrote comes in: not its themes and templates, what it built, or hidden files.

What a generator reads beside Markdown comes along too: the shortcodes for pictures, videos, code, quotes and notes in Hugo, Hexo and Jekyll, and the `:::tip` and `!!! note` boxes of the others. A shortcode of your own stays in the text as it is written.

If the site has [fields of its own](sites.md#fields-of-your-own), a post's custom field in WordPress, or a line on top of its file, fills in the field of the same name. An answer that does not fit is left out.

Links between your posts lead to the posts here, whatever their addresses become. That goes for `[[Name]]` in Obsidian, links to other files, and `ref`, `post_url` and `post_link` in Hugo, Jekyll and Hexo. One whose post did not come along keeps only its words.

## Keep the old site up

WordPress and Ghost leave pictures and attached files out of their exports, so Inkstone fetches them from the old site. Import while it is still there, or choose its folder of uploads together with the export. Ghost does not say where it was: type its address into **Old site**.

## Published posts

With **Keep published ones published**, posts that were out are marked as published here too. Nothing is sent to your site. Without it they come in as drafts.

Posts for members, private ones and ones with a password always come in as drafts.

## What does not come along

- Comments, and pages with nothing in them. The result says how many were left out.
- The colour of letters. The words stay.

A post whose address is taken is skipped, so the same file can be brought in again after an interruption. When two pages in one file have the same address, as those under different pages can in WordPress, the second gets a number, such as `thanks-2`. The result names them.

## Take everything with you

**Export**, under **Settings, Data**, gives you a zip: a Markdown file for each text, the pictures and media, and a JSON file with what Markdown cannot say. Inkstone can read it back in.

A single post: `⇧E`, or **Export** in its menu.

- **PDF** opens the pages in a new tab and asks to print them. Choose Save as PDF as the printer. On an iPhone or iPad, open Share in the print sheet and save it to Files.
- **Word** gives a document whose headings, footnotes, tables and formulas can be edited in Word. A film, a recording or a widget becomes a link or words.
- **Markdown** gives a zip with the text in every language, its fields on top and its pictures beside it. This one can be read back in.

The language you are looking at is the one that is exported to PDF and Word. All three need a connection. On Cloudflare, WebP pictures are left out of Word.
