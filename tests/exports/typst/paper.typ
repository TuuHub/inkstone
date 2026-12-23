#set document(title: [On Rain], author: ("Ada Lovelace", "Bo"))
#set page(paper: "us-letter", margin: 1in, numbering: "1 / 1", columns: 2)
#set text(font: "New Computer Modern", size: 11pt, lang: "en")
#set par(justify: true, leading: 0.65em, first-line-indent: 1em)
#set heading(numbering: "1.")
#show heading: set text(blue)
#show link: it => underline(it)
#let note(body, title: "Note") = block(fill: luma(240), inset: 8pt)[*#title:* #body]
#let course = "CS 101"
#let c = $sigma^2$

#align(center)[
  #text(17pt)[*On Rain*] \
  Ada Lovelace, Bo
]

= Introduction <intro>
Rain falls on *#course* and it's "wet". See @fig:cup, @eq1, @tab:t and @intro,
as others say @ada1843[p. 5]. A #link("https://typst.app")[link], https://example.com/a_b. Cost \$5 -- or ---
more... `code` and #emph[slant] H#sub[2]O. #footnote[A _small_ note.]

$ E = m c^2 $ <eq1>

Inline $c + a/b$ here.
// gone
/* gone
 too */
== Deeper
- One
  goes on
  - Inner *bold*
    + deep one
    + deep two
- Two

  A second paragraph.
+ First
+ Second
1. x

/ Term: What it means
/ Other: again

#figure(
  image("img/cup.png", width: 80%),
  caption: [A cup, _full_ of "tea"],
) <fig:cup>

#figure(caption: [Costs], table(
  columns: (auto, 1fr, 1fr), align: (left, center, right),
  table.header([*A*], [B], [C]),
  [1], [2 | 3], $x^2$,
  [4], [5], [6],
)) <tab:t>

#note[Bring an *umbrella*.]
#note(title: "Mind")[Second]

```py
def f(x):
    return x
```

#quote(block: true, attribution: [Bo])[It rained.]

#for i in ("a", "b") [- item #i
]
#if true [yes] else [no]
#pagebreak()
#include "more.typ"
#unknown(3pt)[Kept words]
#grid(columns: 2, [Left], [Right])
#bibliography("refs.bib")
