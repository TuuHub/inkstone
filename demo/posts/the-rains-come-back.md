---
id: demo-rain
lang: zh
title: 雨季总会再来
excerpt: 只写一场雨：从云里出发，落到水面、窗上和屋檐，最后停在一双晾着的鞋旁边。
publishedAt: 2026-06-18T21:40:00+08:00
featured: true
tags: [rain, field-notes]
authors: [yan, moss]
cover: cloud.jpg
coverAlt: 海面上一大片雨云，光从云缝里斜着照下来
credits:
  - { ai: example/raincloud-1, note: 画了文中能动的几处 }
---

三毛有本书叫《雨季不再来》。[^1] 年轻的时候愿意相信这句话：有些雨下完，就不会再下了。后来我在几座多雨的城市里住过，得出的结论正好相反。**雨季总会再来**，变的是躲雨的人。

所以这一篇只写*一场*雨。它从云里出发，落到水面、窗上和屋檐，最后停在一双晾着的鞋旁边。路上有几处能动手，不妨停下来玩一会儿。

## 云里

云不是水汽，是已经成形的水，只是太小了。一粒云滴大约只有百分之二毫米宽，落得极慢，稍有一点上升的风，就能一直浮着。

要变成雨，它们得先相遇。一颗两毫米的雨滴，差不多要一百万粒云滴才凑得齐。

> 每一滴雨，都是一百万次没有错过。

![雾里的林间小路，两旁是高大的树](../media/forest.jpg "站在山里的云中，雨还没有决定要不要下。{link=https://unsplash.com/photos/a-foggy-forest-path-with-tall-trees-and-stones-a2H3497tbpY}")

## 落下

雨滴从来不是画里那种泪滴的形状。小的时候它是圆的；大一些，底下被空气顶平，像半个馒头；再大就碎成几颗，从头来过。

越大的雨滴落得越快。拖动下面的滑块，右边那颗会按真实的速度落过十米：

:::widget {src="../widgets/drop.jsx" title="雨滴有多大，落得就有多快"}
速度取自 Gunn 与 Kinzer 1949 年的测量
:::

毛毛雨要在路上走二十分钟，所以它落到脸上时总是很轻，像一句想了很久才说出口的话。

想在自己的屏幕上下一场，十几行就够了。把它贴进浏览器的控制台，刷新一下就停：

```js
const sky = Object.assign(document.createElement('canvas'), { width: innerWidth, height: innerHeight });
sky.style = 'position:fixed;inset:0;pointer-events:none;z-index:9';
document.body.append(sky);

const brush = sky.getContext('2d');
brush.strokeStyle = '#7aa7c7';
const drops = Array.from({ length: 160 }, () => ({ x: Math.random() * sky.width, y: Math.random() * sky.height, speed: 9 + Math.random() * 9 }));

requestAnimationFrame(function rain() {
  brush.clearRect(0, 0, sky.width, sky.height);
  brush.beginPath();
  for (const drop of drops) {
    drop.y = (drop.y + drop.speed) % sky.height; // 落到底，就从头再来
    brush.moveTo(drop.x, drop.y);
    brush.lineTo(drop.x, drop.y + drop.speed);
  }
  brush.stroke();
  requestAnimationFrame(rain);
});
```

## 到水面

落到水上的雨，会留下一个圆。

:::video {src="../media/puddle.mp4" poster="../media/puddle.jpg" wide loop}
路边的一洼水。[Relaxing Guru](https://www.pexels.com/video/rain-water-ripples-in-a-puddle-4757483/) 拍摄
:::

两圈涟漪碰上了，谁也不会挡住谁：相遇的那一刻叠在一起，然后穿过对方，各走各的，形状一点没变。点一点水面，看它们怎么打招呼：

:::widget {src="../widgets/rings.html" title="点一下水面，看涟漪相遇" wide}
:::

## 窗上

雨落在玻璃上，就成了一件可以看很久的事。

:::gallery
![窗玻璃上的雨滴，后面是阴天](../media/window.jpg)
![沾着雨滴的窗，外面的灯成了模糊的光点](../media/bokeh.jpg)
![夜里下雨的街，招牌的光映在湿路面上](../media/street.jpg)

同一场雨：下午、傍晚、夜里。照片：[Bernd Dittrich](https://unsplash.com/@hdbernd)、[Surya Krishna](https://unsplash.com/@designedbysurya)、[Tobias Reich](https://unsplash.com/@electerious)
:::

:::toggle 为什么雨滴在玻璃上走走停停？
小雨滴粘得住：玻璃并不像看上去那么光滑，水的边缘会被细小的灰尘和划痕拽住，重力还拉不动它。

直到旁边又来了一滴。两滴并成一滴，**忽然就够重了**，于是一路往下，沿途吃掉更多的雨滴，越走越快。留下的那道水痕断成一串小珠子，等着下一滴。
:::

夜里的窗也可以自己调。风往左吹，雨就往左走：

:::widget {src="../widgets/window.html" title="夜里的窗，雨和风都可以调" wide}
:::

## 檐下

![老屋的瓦檐，雨水一串串落下](../media/eaves.jpg "瓦檐把一场雨理成一排线。照片：[一只猫的橘](https://unsplash.com/@seelean) {wide}")

躲雨的好处，是会遇见别的躲雨的。

```conversation
@cat [檐下的猫] avatar=../media/cat-face.jpg
我: 你也没带伞？
cat: 我从来不带
我: 那下雨了怎么办
cat: 等
cat: 你们人总觉得雨是冲着自己来的
--- 十分钟后
我: 好像小一点了
+ 👀
cat: 是你不着急了
+ ❤️ 🌧️×2
```

它说得对。于是我也站着听了一会儿。

:::audio {src="../media/rain.mp3" cover="../media/eaves.jpg"}
檐下听雨，三十秒
:::

手边没有雨的日子，也可以自己调一场。下面的声音全是现算出来的，没有一段录音：

:::widget {src="../widgets/mixer.jsx" title="调一场雨：雨、水滴、风、远雷"}
:::

站久了，就会想写几句。

> [!poem] 借檐
> 借你一尺屋檐
> 还你半日雨声
>
> 鞋先湿了
> 话才慢慢干
>
> 要走的时候
> 天也没有留人
> — 阿檐

也有人把它写成了钢琴。左手那个反复敲着的音，据说就是雨：

[!music id=1481992568]

## 要带多大的伞

天气预报里的“大雨”是有尺寸的，量的是一天一夜落下多少：

| 叫法 | 24 小时雨量（毫米） | 大概是 |
| :--- | ---: | :--- |
| 小雨 | 0.1–9.9 | 可以装作没下 |
| 中雨 | 10–24.9 | 该打伞了 |
| 大雨 | 25–49.9 | 伞只管得住头发 |
| 暴雨 | 50–99.9 | 等一等再走 |
| 大暴雨 | 100–249.9 | 别走了 |
| 特大暴雨 | ≥ 250 | 听广播的，往高处去 |

拿下面这一天来说，全天加起来有六十多毫米，已经算暴雨。可是真正下得凶的，只有上午那几个小时：

:::widget {src="../widgets/day.jsx" title="一天里每小时下了多少雨"}
这一天是编的，没有哪座城市认领它
:::

地球上有个村子，平均一年要下将近*十二米*的雨。它叫 Mawsynram，在印度东北部的山坡上，风从孟加拉湾来，一头撞上山，只好把水全放下。

:::embed {src="https://www.openstreetmap.org/export/embed.html?bbox=91.48,25.22,91.68,25.38&layer=mapnik&marker=25.299,91.581" title="Mawsynram 在地图上的位置" height="320"}
:::

:::bookmark {url="https://en.wikipedia.org/wiki/Mawsynram" title="Mawsynram" description="A village in the East Khasi Hills of Meghalaya, reportedly the wettest place on Earth." site="Wikipedia"}
:::

出门之前，对一遍：

- [x] 伞，两把。总有人没带
- [x] 一双能湿的鞋
- [ ] 另一双，留在家里等着
- [ ] 纸巾
  - [x] 擦眼镜的
  - [ ] 擦猫的

:::callout ⛈️ {color="yellow"}
听见雷声就进屋，树下和亭子里都不算。最后一声雷过去**三十分钟**，再出门。
:::

## 雨停

雨停的时候没有人宣布。先是檐下的线断成了点，点又稀下去，然后你忽然发觉，自己已经有一会儿没在听它了。

```hours
06:40 第一滴，落在晾衣杆上
09:10 水沟满了，路成了一条浅浅的河
12:30 只剩树还在下
17:50 云开了一条缝
18:20 有鸟说话
```

![雨后的路映着云，远处是山](../media/road.jpg "路把天空还了回来。照片：[Gabriele Girelli](https://unsplash.com/@ggirelli) {full}")

:::audio {src="../media/birds.mp3"}
雨后的第一阵鸟叫
:::

窗台上的鞋干了一只，另一只还要等等。光斜着照进来，正好落在干的那只上。

至于雨，它没有走远。它从路面上、叶子上、另一只鞋里慢慢升起来，回到云里去了。季节转一圈，还会从头落一遍。

下次见。记得带伞，*两把*。

---

[!book title="雨季不再来" by="三毛" year=1976 tags="散文, 雨" note="书名是一句愿望。愿望不必都成真。"]

:::button {href="../posts/one-of-everything.md"}
把每一种内容再看一遍
:::

[^1]: 三毛，《雨季不再来》，皇冠出版社，1976 年。收的是她十七岁到二十二岁之间写的文字。
