---
id: demo-everything
lang: en
title: One of Everything
excerpt: Every kind of content in every form it can take, one after the other. Dull to read, handy to test with.
publishedAt: 2026-06-10T09:00:00+08:00
tags: [work]
authors: [moss]
cover: rings.jpg
coverAlt: Rings on dark water
coverCaption: A cover may have a caption as well
---

What [a trip](../posts/two-days-in-the-hills.md) uses once, this page has in every variant. A change to how something looks can be checked here from top to bottom.

## Words

Plain, **bold**, *italic*, ***both***, ~~struck~~, <u>underlined</u>, <mark>highlighted, with **weight** in it</mark>, `code`, [a link](https://example.com/), [**a bold link**](https://example.com/), [`code in a link`](https://example.com/) and a bare one, https://example.com/rain?drops=1&size=2. A line can break
without a new paragraph.

This much readers get. <span hidden>This is hidden from them, with **weight** in it.</span> <span data-alternatives><span data-alternative hidden>This was said first.</span>This is one of three ways to say it.<span data-alternative hidden>This would be the third.</span></span>

中文和 English 混排，数字 24 小时，标点：「引号」、——破折号——、……省略号，《书名》。**加粗**后面不空格，*斜体*也是。

Characters that Markdown would like to have: \* \_ \` \# 1\. < > & \[ \] | ~ 5 < 6 && 7 > 6, and an emoji made of several: 👩‍👩‍👧‍👦 🏳️‍🌈 👍🏽.

:::center
A line in the middle,
and one under it
:::

:::right
— and one at the right
:::

### A third level

Text under it.

#### A fourth level

Text under that, with a note.[^one] And another that is more than a word.[^two]

---

## Lists

- One
- Two, long enough to run over the end of the line on a phone and most likely on a larger screen as well, to see where the second line begins
  - Two and a bit
    - Deeper
      - Deeper still
- Three

  With a paragraph of its own.

1. First
2. Second
   1. Second, first
   2. Second, second
3. Third

And one that goes on from elsewhere:

7. A list that begins at seven
8. Eight

- [ ] To do
- [x] Done
- [ ] With things under it
  - [x] A small thing
  - [ ] Another

## Quotes

> A quote.

> A longer quote, in two paragraphs, with **weight** in it.
>
> - and a list
> - of two
>
> > and a quote inside.

## Code

```ts title="src/rain.ts"
interface Drop { size: number; falls: (seconds: number) => number }
const drizzle: Drop = { size: 0.4, falls: (seconds) => seconds * 1.7 }; // a line that is long enough to need scrolling on almost any screen, or so one would hope
```

```python
def rain(days: int) -> list[str]:
    return ["drip"] * days
```

```css
.eave { filter: drop-shadow(0 1rem 0 lightblue); }
```

```html
<p class="wet">Shown as code, <b>not</b> as a page.</p>
```

```sh
curl --silent https://example.com/forecast | grep --count rain
```

```
No language at all
  	with a tab
```

## Tables

| Left | Middle | Right |
| :--- | :---: | ---: |
| Drizzle | 🌦️ | 0.2 |
| **Rain** | 🌧️ | 12.75 |
| A pipe \| in a cell | `a \| b` | [link](https://example.com/) |

| Mon | Tue | Wed | Thu | Fri | Sat | Sun | Mon | Tue | Wed | Thu | Fri | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Rain | Rain | Showers | Dry | Rain | Rain | Fog | Rain | Rain | Showers | Dry | Rain | Rain | Fog |

| One column |
| --- |
| One row |

## Pictures

As wide as the text, without a caption:

![A cup being filled with tea](../media/tea.jpg)

![Thatch dripping with rain](../media/gutter.jpg "Wide, with a caption and [a link](https://example.com/) {wide}")

![Rain cloud over the sea](../media/cloud.jpg "The whole width of the page {full}")

![Wet leaves](../media/leaves.jpg "Taller than it is wide")

![The face of a sleepy cat](../media/cat-face.jpg "Smaller than the text")

![A waterfall](../media/waterfall.jpg "Leads somewhere when pressed {wide link=https://example.com/}")

## Galleries

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)

One picture
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg "Before")
![Rings on dark water](../media/rings.jpg "After")

2 pictures, each with its own caption
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)

3 pictures
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)
![Lights behind a wet window](../media/bokeh.jpg)

4 pictures
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)
![Lights behind a wet window](../media/bokeh.jpg)
![A tiled roof in the rain](../media/eaves.jpg)

5 pictures
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)
![Lights behind a wet window](../media/bokeh.jpg)
![A tiled roof in the rain](../media/eaves.jpg)
![Water dripping from thatch](../media/gutter.jpg)

6 pictures
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)
![Lights behind a wet window](../media/bokeh.jpg)
![A tiled roof in the rain](../media/eaves.jpg)
![Water dripping from thatch](../media/gutter.jpg)
![A street at night](../media/street.jpg)

7 pictures
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)
![Lights behind a wet window](../media/bokeh.jpg)
![A tiled roof in the rain](../media/eaves.jpg)
![Water dripping from thatch](../media/gutter.jpg)
![A street at night](../media/street.jpg)
![Wet leaves](../media/leaves.jpg)

8 pictures
:::

:::gallery
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)
![Lights behind a wet window](../media/bokeh.jpg)
![A tiled roof in the rain](../media/eaves.jpg)
![Water dripping from thatch](../media/gutter.jpg)
![A street at night](../media/street.jpg)
![Wet leaves](../media/leaves.jpg)
![A wet road](../media/road.jpg)

9 pictures
:::

:::gallery {regular}
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
![Raindrops on glass](../media/window.jpg)

As wide as the text
:::

:::gallery {full}
![Rain cloud over the sea](../media/cloud.jpg)
![Rings on dark water](../media/rings.jpg)
:::

## Film and sound

:::video {src="../media/puddle.mp4" poster="../media/puddle.jpg"}
With a picture before it plays
:::

:::video {src="../media/puddle.mp4" wide loop}
Wide, and round and round
:::

:::video {src="../media/puddle.mp4" full}
:::

:::audio {src="../media/birds.mp3" cover="../media/leaves.jpg"}
Birds after the rain
:::

:::audio {src="../media/rain.mp3"}
:::

## Files

:::file {src="../media/rain-diary.pdf" name="rain-diary.pdf" size="2082"}
A rain diary to print
:::

:::file {src="../media/rain-diary.pdf" name="rain-diary.pdf"}
:::

[!music id=1481992568]

## From elsewhere

:::embed {src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ" title="Big Buck Bunny"}
A film, which keeps its shape
:::

:::embed {src="https://www.openstreetmap.org/export/embed.html?bbox=-9.6,51.4,-9.3,51.6&layer=mapnik" title="A wet corner of Ireland" height="260" wide}
Something with a height
:::

:::embed {src="https://example.com/" title="A small page" maxwidth="360" height="200"}
No wider than it has to be
:::

:::bookmark {url="https://en.wikipedia.org/wiki/Rain" title="Rain" description="Rain is a form of precipitation where water droplets that have condensed from atmospheric water vapor fall under gravity." site="Wikipedia" author="Many hands" image="../media/window.jpg"}
With everything there is
:::

:::bookmark {url="https://example.com/a/very/long/address/that/goes/on/and/on?and=has&many=parts"}
:::

## Boxes

:::callout 💡
A grey one, with **weight**, `code` and [a link](https://example.com/).
:::

:::callout 🌧️ {color="blue"}
A blue one, with **weight**, `code` and [a link](https://example.com/).
:::

:::callout 💡 {color="green"}
A green one, with **weight**, `code` and [a link](https://example.com/).
:::

:::callout 🌧️ {color="yellow"}
A yellow one, with **weight**, `code` and [a link](https://example.com/).
:::

:::callout 💡 {color="red"}
A red one, with **weight**, `code` and [a link](https://example.com/).
:::

:::callout 🌧️ {color="pink"}
A pink one, with **weight**, `code` and [a link](https://example.com/).
:::

:::callout 💡 {color="purple"}
A purple one, with **weight**, `code` and [a link](https://example.com/).
:::

:::callout {color="blue"}
Without a mark in front.
:::

:::toggle Something folded away
A paragraph.

- a list

:::callout 📌
A box inside the fold.
:::

![A cup being filled with tea](../media/tea.jpg "And a picture")
:::

:::button {href="https://example.com/"}
In the middle
:::

:::button {href="https://example.com/" left}
On the left
:::

## Widgets

:::widget {src="../widgets/day.jsx" title="A chart in a component"}
As wide as the text
:::

:::widget {src="../widgets/window.html" title="Plain HTML with a canvas" wide}
Wide
:::

:::widget {src="../widgets/rings.html" title="As high as it is told to be" height="200" full}
The whole width, and 200 pixels high
:::

## Blocks

```conversation
@conversation names=off
Ada: Two people, without their names
me: Rain?
Ada: Rain
```

```conversation
@conversation avatars=off
@ada accent=#4e7a5e
Ada: Names, but no faces
Ben: Three of us now
Ben: I say a lot. So much that it does not fit on one line and has to go on over the next one, and perhaps the one after it
me: 👍
---
me: https://example.com/ and **bold**
+ ❤️ 👍×2
```

> [!poem]
> Without a title
> or a name

> [!poem center=on] In the middle
> short
> then a little longer
> short

> [!poem plain=on] In plain letters
> as the text around it
> — Nobody

[!book title="With a title only"]

[!book title="With everything" by="Moss Keller" year=2025 score=5 status="Reading" tags="rain, tin roofs, tea" link="https://example.com/books/1" note="Two lines of what it is about.
Or more."]

```hours
now One line
```

> [!letter place="Under the bridge" wet=on] To whoever has my umbrella
> Keep it. It is only a dry spell between us.
>
> - It sticks a little
> - The handle is cold
>
> — Moss

[!map box="91.48,25.22,91.68,25.38"]

## Formulas, numbers and references

A drop of radius $r$ falls at $v \approx \sqrt{r}$ or so, more exactly as [@eq:fall] has it, and [@tbl:drops] says how that turns out. The measuring was done by others [@gunn1949; @marshall1948], and [@marshall1948] counted how many there are of each size:

$$
N(D) = N_0\, e^{-\Lambda D}, \qquad \Lambda = 4.1\, R^{-0.21}
$$

$$
v_t = \sqrt{\frac{8}{3}\,\frac{\rho_w}{\rho_a}\,\frac{g\,r}{C_d}}
$$ {#eq:fall}

| Drop | $D$ in mm | $v_t$ in m/s |
| --- | --- | --- |
| Drizzle | 0.5 | 2.1 |
| Rain | 2 | 6.5 |
| Large, $\vert D \vert > 5$ | 5 | 9.1 |

: How fast drops fall {#tbl:drops}

```bibtex references
@article{gunn1949,
  title = {The Terminal Velocity of Fall for Water Droplets in Stagnant Air},
  author = {Gunn, Ross and Kinzer, Gilbert D.},
  journal = {Journal of Meteorology},
  volume = {6},
  number = {4},
  pages = {243--248},
  year = {1949},
  doi = {10.1175/1520-0469(1949)006<0243:TTVOFF>2.0.CO;2}
}

@article{marshall1948,
  title = {The Distribution of Raindrops with Size},
  author = {Marshall, J. S. and Palmer, W. McK.},
  journal = {Journal of Meteorology},
  volume = {5},
  number = {4},
  pages = {165--166},
  year = {1948}
}
```

## Raw HTML

```html raw
<svg viewBox="0 0 320 80" width="320" height="80" role="img" aria-label="Five drops"><g fill="#378add"><circle cx="30" cy="40" r="4"/><circle cx="90" cy="40" r="8"/><circle cx="150" cy="40" r="12"/><circle cx="210" cy="40" r="16"/><circle cx="280" cy="40" r="22"/></g></svg>
```

## Paywall

<!--members-only-->

This is for paying readers.

[^one]: Short.

[^two]: Longer, with *a slant*, [a link](https://example.com/) and enough words that it goes on over the end of the line on most screens, as notes like to do.
