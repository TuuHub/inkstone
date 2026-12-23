---
title: "The Rains Come Back"
summary: "One rain, from start to finish: out of the cloud, onto glass and eaves, and at last beside a pair of drying shoes."
date: 2026-06-18T21:40:00+08:00
lang: en
cover: /example/cloud.webp
coverAlt: The sea under heavy clouds, light in the distance
tags: [{ slug: rain, name: Rain, names: { zh: 雨, en: Rain } }, { slug: field-notes, name: Field notes, names: { zh: 手记, en: Field notes } }]
authors: [{ name: Yan }]
translated: true
---

The Taiwanese writer Sanmao has a book whose title says that the rainy season will not come again.[^1] When you are young you would like to believe it: some rains fall once and are done. Then I lived in a few wet cities and came to think the opposite. **The rains come back.** It is the person under the eave who has changed.

So this is about *one* rain only. It sets out from a cloud, lands on a window and on a roof, and ends beside a pair of drying shoes.

## In the cloud

A cloud is not vapour. It is water already, in pieces too small to fall: a cloud droplet is about a fiftieth of a millimetre wide, and the least breath of rising air keeps it up.

To become rain they have to meet. It takes about a million of them to make one drop two millimetres wide.

> Every raindrop is a million appointments kept.

## Falling

Raindrops never look like tears. A small one is round. A larger one is pressed flat from below, like the top half of a bun. Larger still, and it breaks into several and starts again.

A rain for your own screen takes a few lines:

```js
requestAnimationFrame(function rain() {
  brush.clearRect(0, 0, sky.width, sky.height);
  for (const drop of drops) {
    drop.y = (drop.y + drop.speed) % sky.height; // at the bottom it begins again
    brush.fillRect(drop.x, drop.y, 1, drop.speed);
  }
  requestAnimationFrame(rain);
});
```

## On the window

Rain on glass is a thing you can watch for a long time. A small drop holds on until another comes to rest beside it. The two become one, all at once it is heavy enough, and down it goes, faster and faster.

<div><style>.kg-gallery-row{display:flex}.kg-gallery-image img{display:block;width:100%;height:100%;object-fit:cover}</style></div>

<figure class="kg-card kg-gallery-card kg-card-hascaption"><div class="kg-gallery-container"><div class="kg-gallery-row"><div class="kg-gallery-image" style="flex:1.333 1 0"><img src="/example/window.webp" alt="Raindrops on a window under a grey sky" width="1400" height="1050" loading="lazy"></div><div class="kg-gallery-image" style="flex:1.777 1 0"><img src="/example/bokeh.webp" alt="A wet window with the lights outside out of focus" width="1400" height="788" loading="lazy"></div><div class="kg-gallery-image" style="flex:0.666 1 0"><img src="/example/street.webp" alt="A street at night in the rain" width="733" height="1100" loading="lazy"></div></div></div><figcaption>The same rain: afternoon, evening, night</figcaption></figure>

## Under the eave

<figure class="kg-card kg-image-card kg-width-wide kg-card-hascaption"><img src="/example/eaves.webp" alt="The tiled eaves of an old house" width="1400" height="935" loading="lazy"><figcaption>The tiles comb the rain into threads. Photo: <a href="https://unsplash.com/@seelean">一只猫的橘</a></figcaption></figure>

The good thing about taking shelter is who else does.

<div><style>.ink-block.ink-conversation{position:relative;margin:var(--ink-space,1.75em) 0;font-family:var(--ink-font,inherit)}.ink-block.ink-conversation,.ink-block.ink-conversation *{box-sizing:border-box}.ink-block.ink-conversation .conversation-thread{display:flex;flex-direction:column;gap:.25em;line-height:1.55}.ink-block.ink-conversation .conversation-turn{display:flex;flex-direction:column;align-items:flex-start;margin-top:.6em}.ink-block.ink-conversation .conversation-turn.conversation-own{align-items:flex-end}.ink-block.ink-conversation .conversation-turn.conversation-same{margin-top:0}.ink-block.ink-conversation .conversation-name{display:flex;align-items:center;gap:.4em;margin:0 0 .25em .2em;font-size:.8em;color:var(--ink-soft,color-mix(in srgb,currentColor 65%,transparent))}.ink-block.ink-conversation .conversation-name img{width:1.6em;height:1.6em;border-radius:50%;object-fit:cover;margin:0}.ink-block.ink-conversation .conversation-bubble{position:relative;max-width:78%;padding:.5em .95em;border-radius:var(--ink-radius, 1.15em);background:var(--ink-fill, color-mix(in srgb, currentColor 8%, transparent));overflow-wrap:anywhere}.ink-block.ink-conversation .conversation-own .conversation-bubble{background:color-mix(in srgb, currentColor 17%, transparent)}.ink-block.ink-conversation .conversation-plus{position:absolute;right:-.5em;bottom:-.75em;display:flex;gap:.3em;font-size:.85em;line-height:1}.ink-block.ink-conversation .conversation-turn:has(.conversation-plus){margin-bottom:.7em}.ink-block.ink-conversation .conversation-rule{margin:.9em 0 .3em;text-align:center;font-size:.8em;color:var(--ink-soft, color-mix(in srgb, currentColor 55%, transparent))}.ink-block.ink-conversation .conversation-rule:empty{height:1px;background:var(--ink-line,color-mix(in srgb,currentColor 14%,transparent))}@supports (color: oklch(from red l c h)){.ink-block.ink-conversation .conversation-own .conversation-bubble{background:var(--ink-accent,currentColor)}.ink-block.ink-conversation .conversation-own .conversation-bubble > span{color:var(--ink-on-accent,oklch(from var(--ink-accent,currentColor) clamp(0,(.62 - l)*1000,1) 0 0))}}</style><div class="ink-block ink-conversation" data-block="conversation"><div class="conversation-thread"><div class="conversation-turn conversation-own"><div class="conversation-bubble"><span>No umbrella either?</span></div></div><div class="conversation-turn"><p class="conversation-name"><img src="/example/cat-face.webp" alt="">The cat under the eave</p><div class="conversation-bubble"><span>Never carry one</span></div></div><div class="conversation-turn conversation-own"><div class="conversation-bubble"><span>What do you do when it rains</span></div></div><div class="conversation-turn"><p class="conversation-name"><img src="/example/cat-face.webp" alt="">The cat under the eave</p><div class="conversation-bubble"><span>Wait</span></div></div><div class="conversation-turn conversation-same"><div class="conversation-bubble"><span>You people always think it is raining at you</span></div></div><p class="conversation-rule">ten minutes later</p><div class="conversation-turn conversation-own"><div class="conversation-bubble"><span>It seems to be letting up</span><small class="conversation-plus"><span>👀</span></small></div></div><div class="conversation-turn"><p class="conversation-name"><img src="/example/cat-face.webp" alt="">The cat under the eave</p><div class="conversation-bubble"><span>You have stopped hurrying</span><small class="conversation-plus"><span>❤️</span><span>🌧️ 2</span></small></div></div></div></div></div>

It had a point. So I stood and listened a while, too. Stand long enough, and you want to write something down.

<div><style>.ink-block.ink-poem{position:relative;margin:var(--ink-space,1.75em) 0;font-family:var(--ink-font,inherit)}.ink-block.ink-poem,.ink-block.ink-poem *{box-sizing:border-box}.ink-block.ink-poem .poem-poem{line-height:2;font-family:var(--ink-serif,'Songti SC','Noto Serif CJK SC','Source Han Serif SC',STSong,Georgia,serif)}.ink-block.ink-poem .poem-poem.poem-plain{font-family:inherit}.ink-block.ink-poem .poem-poem.poem-center{text-align:center}.ink-block.ink-poem .poem-title{margin:0 0 .6em;font-weight:600}.ink-block.ink-poem .poem-verse p{margin:0 0 1em}.ink-block.ink-poem .poem-verse p:last-child{margin-bottom:0}.ink-block.ink-poem .poem-by{margin:.6em 0 0;font-size:.9em;color:var(--ink-soft,color-mix(in srgb,currentColor 65%,transparent))}</style><div class="ink-block ink-poem" data-block="poem"><div class="poem-poem"><p class="poem-title">On loan</p><div class="poem-verse"><p>Lend me a foot of roof<br/>I will return an afternoon of rain</p><p>The shoes got wet first<br/>The talk took longer to dry</p><p>When it was time to go<br/>the sky did not ask anyone to stay</p></div><p class="poem-by">— Yan</p></div></div></div>

## How big an umbrella

Rain in a forecast comes in sizes. They say how much falls in a day and a night.

| Called | Millimetres | In other words |
| --- | ---: | --- |
| Light | 0.1–9.9 | You can pretend it is not there |
| Moderate | 10–24.9 | Time for an umbrella |
| Heavy | 25–49.9 | The umbrella is for your hair only |
| Torrential | 50–99.9 | Wait a little |

## It stops

Nobody announces the end of a rain. The threads under the eave break into dots, the dots thin out, and all at once you notice that you have not been listening for some time.

One shoe on the sill is dry, the other will take longer. See you next time. Bring an umbrella. Bring *two*.

[^1]: Sanmao, *Yuji bu zai lai*, Crown, Taipei, 1976. She wrote it between the ages of seventeen and twenty-two.
