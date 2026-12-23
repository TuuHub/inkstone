---
title: "雨季总会再来"
summary: "只写一场雨：从云里出发，落到水面、窗上和屋檐，最后停在一双晾着的鞋旁边。"
date: 2026-06-18T21:40:00+08:00
lang: zh
cover: /example/cloud.webp
coverAlt: 云层下的海，远处有光
tags: [{ slug: rain, name: 雨, names: { zh: 雨, en: Rain } }, { slug: field-notes, name: 手记, names: { zh: 手记, en: Field notes } }]
authors: [{ name: 阿檐 }]
---

三毛有本书叫《雨季不再来》[^1]。年轻的时候愿意相信这句话：有些雨下完，就不会再下了。后来我在几座多雨的城市里住过，得出的结论正好相反。**雨季总会再来**，变的是躲雨的人。

所以这一篇只写*一场*雨。它从云里出发，落到水面、窗上和屋檐，最后停在一双晾着的鞋旁边。

## 云里

云不是水汽，是已经成形的水，只是太小了。一粒云滴大约只有百分之二毫米宽，落得极慢，稍有一点上升的风，就能一直浮着。

要变成雨，它们得先相遇。一颗两毫米的雨滴，差不多要一百万粒云滴才凑得齐。

> 每一滴雨，都是一百万次没有错过。

## 落下

雨滴从来不是画里那种泪滴的形状。小的时候它是圆的；大一些，底下被空气顶平，像半个馒头；再大就碎成几颗，从头来过。

想在自己的屏幕上下一场，几行就够了：

```js
requestAnimationFrame(function rain() {
  brush.clearRect(0, 0, sky.width, sky.height);
  for (const drop of drops) {
    drop.y = (drop.y + drop.speed) % sky.height; // 落到底，就从头再来
    brush.fillRect(drop.x, drop.y, 1, drop.speed);
  }
  requestAnimationFrame(rain);
});
```

## 窗上

雨落在玻璃上，就成了一件可以看很久的事。小雨滴粘得住，直到旁边又来了一滴。两滴并成一滴，忽然就够重了，于是一路往下，越走越快。

<div><style>.kg-gallery-row{display:flex}.kg-gallery-image img{display:block;width:100%;height:100%;object-fit:cover}</style></div>

<figure class="kg-card kg-gallery-card kg-card-hascaption"><div class="kg-gallery-container"><div class="kg-gallery-row"><div class="kg-gallery-image" style="flex:1.333 1 0"><img src="/example/window.webp" alt="窗玻璃上的雨滴，后面是阴天" width="1400" height="1050" loading="lazy"></div><div class="kg-gallery-image" style="flex:1.777 1 0"><img src="/example/bokeh.webp" alt="沾着雨滴的窗，外面的灯成了模糊的光点" width="1400" height="788" loading="lazy"></div><div class="kg-gallery-image" style="flex:0.666 1 0"><img src="/example/street.webp" alt="夜里下雨的街，招牌的光映在湿路面上" width="733" height="1100" loading="lazy"></div></div></div><figcaption>同一场雨：下午、傍晚、夜里</figcaption></figure>

## 檐下

<figure class="kg-card kg-image-card kg-width-wide kg-card-hascaption"><img src="/example/eaves.webp" alt="老屋的瓦檐" width="1400" height="935" loading="lazy"><figcaption>瓦檐把一场雨理成一排线。照片：<a href="https://unsplash.com/@seelean">一只猫的橘</a></figcaption></figure>

躲雨的好处，是会遇见别的躲雨的。

<div><style>.ink-block.ink-conversation{position:relative;margin:var(--ink-space,1.75em) 0;font-family:var(--ink-font,inherit)}.ink-block.ink-conversation,.ink-block.ink-conversation *{box-sizing:border-box}.ink-block.ink-conversation .conversation-thread{display:flex;flex-direction:column;gap:.25em;line-height:1.55}.ink-block.ink-conversation .conversation-turn{display:flex;flex-direction:column;align-items:flex-start;margin-top:.6em}.ink-block.ink-conversation .conversation-turn.conversation-own{align-items:flex-end}.ink-block.ink-conversation .conversation-turn.conversation-same{margin-top:0}.ink-block.ink-conversation .conversation-name{display:flex;align-items:center;gap:.4em;margin:0 0 .25em .2em;font-size:.8em;color:var(--ink-soft,color-mix(in srgb,currentColor 65%,transparent))}.ink-block.ink-conversation .conversation-name img{width:1.6em;height:1.6em;border-radius:50%;object-fit:cover;margin:0}.ink-block.ink-conversation .conversation-bubble{position:relative;max-width:78%;padding:.5em .95em;border-radius:var(--ink-radius, 1.15em);background:var(--ink-fill, color-mix(in srgb, currentColor 8%, transparent));overflow-wrap:anywhere}.ink-block.ink-conversation .conversation-own .conversation-bubble{background:color-mix(in srgb, currentColor 17%, transparent)}.ink-block.ink-conversation .conversation-plus{position:absolute;right:-.5em;bottom:-.75em;display:flex;gap:.3em;font-size:.85em;line-height:1}.ink-block.ink-conversation .conversation-turn:has(.conversation-plus){margin-bottom:.7em}.ink-block.ink-conversation .conversation-rule{margin:.9em 0 .3em;text-align:center;font-size:.8em;color:var(--ink-soft, color-mix(in srgb, currentColor 55%, transparent))}.ink-block.ink-conversation .conversation-rule:empty{height:1px;background:var(--ink-line,color-mix(in srgb,currentColor 14%,transparent))}@supports (color: oklch(from red l c h)){.ink-block.ink-conversation .conversation-own .conversation-bubble{background:var(--ink-accent,currentColor)}.ink-block.ink-conversation .conversation-own .conversation-bubble > span{color:var(--ink-on-accent,oklch(from var(--ink-accent,currentColor) clamp(0,(.62 - l)*1000,1) 0 0))}}</style><div class="ink-block ink-conversation" data-block="conversation"><div class="conversation-thread"><div class="conversation-turn conversation-own"><div class="conversation-bubble"><span>你也没带伞？</span></div></div><div class="conversation-turn"><p class="conversation-name"><img src="/example/cat-face.webp" alt="">檐下的猫</p><div class="conversation-bubble"><span>我从来不带</span></div></div><div class="conversation-turn conversation-own"><div class="conversation-bubble"><span>那下雨了怎么办</span></div></div><div class="conversation-turn"><p class="conversation-name"><img src="/example/cat-face.webp" alt="">檐下的猫</p><div class="conversation-bubble"><span>等</span></div></div><div class="conversation-turn conversation-same"><div class="conversation-bubble"><span>你们人总觉得雨是冲着自己来的</span></div></div><p class="conversation-rule">十分钟后</p><div class="conversation-turn conversation-own"><div class="conversation-bubble"><span>好像小一点了</span><small class="conversation-plus"><span>👀</span></small></div></div><div class="conversation-turn"><p class="conversation-name"><img src="/example/cat-face.webp" alt="">檐下的猫</p><div class="conversation-bubble"><span>是你不着急了</span><small class="conversation-plus"><span>❤️</span><span>🌧️ 2</span></small></div></div></div></div></div>

它说得对。于是我也站着听了一会儿。站久了，就会想写几句。

<div><style>.ink-block.ink-poem{position:relative;margin:var(--ink-space,1.75em) 0;font-family:var(--ink-font,inherit)}.ink-block.ink-poem,.ink-block.ink-poem *{box-sizing:border-box}.ink-block.ink-poem .poem-poem{line-height:2;font-family:var(--ink-serif,'Songti SC','Noto Serif CJK SC','Source Han Serif SC',STSong,Georgia,serif)}.ink-block.ink-poem .poem-poem.poem-plain{font-family:inherit}.ink-block.ink-poem .poem-poem.poem-center{text-align:center}.ink-block.ink-poem .poem-title{margin:0 0 .6em;font-weight:600}.ink-block.ink-poem .poem-verse p{margin:0 0 1em}.ink-block.ink-poem .poem-verse p:last-child{margin-bottom:0}.ink-block.ink-poem .poem-by{margin:.6em 0 0;font-size:.9em;color:var(--ink-soft,color-mix(in srgb,currentColor 65%,transparent))}</style><div class="ink-block ink-poem" data-block="poem"><div class="poem-poem"><p class="poem-title">借檐</p><div class="poem-verse"><p>借你一尺屋檐<br/>还你半日雨声</p><p>鞋先湿了<br/>话才慢慢干</p><p>要走的时候<br/>天也没有留人</p></div><p class="poem-by">— 阿檐</p></div></div></div>

## 要带多大的伞

天气预报里说的雨是有尺寸的，量的是一天一夜落下多少。

| 叫法 | 毫米 | 大概是 |
| --- | ---: | --- |
| 小雨 | 0.1–9.9 | 可以装作没下 |
| 中雨 | 10–24.9 | 该打伞了 |
| 大雨 | 25–49.9 | 伞只管得住头发 |
| 暴雨 | 50–99.9 | 等一等再走 |

## 雨停

雨停的时候没有人宣布。先是檐下的线断成了点，点又稀下去，然后你忽然发觉，自己已经有一会儿没在听它了。

窗台上的鞋干了一只，另一只还要等等。下次见。记得带伞，*两把*。

[^1]: 三毛，《雨季不再来》，皇冠出版社，1976 年。收的是她十七岁到二十二岁之间写的文字。
