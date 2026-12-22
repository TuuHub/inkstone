---
title: The Rains Come Back
excerpt: "One rain, from start to finish: out of the cloud, onto water, glass and eaves, and at last beside a pair of drying shoes."
---

The Taiwanese writer Sanmao has a book whose title says that the rainy season will not come again.[^1] When you are young you would like to believe it: some rains fall once and are done. Then I lived in a few wet cities and came to think the opposite. **The rains come back.** It is the person under the eave who has changed.

So this is about *one* rain only. It sets out from a cloud, lands on water, on a window and on a roof, and ends beside a pair of drying shoes. There are a few places on the way where you can touch things.

## In the cloud

A cloud is not vapour. It is water already, in pieces too small to fall: a cloud droplet is about a fiftieth of a millimetre wide, and the least breath of rising air keeps it up.

To become rain they have to meet. It takes about a million of them to make one drop two millimetres wide.

> Every raindrop is a million appointments kept.

![A path through a foggy wood between tall trees](../media/forest.jpg "Inside the cloud, on a hill. The rain has not made up its mind. {link=https://unsplash.com/photos/a-foggy-forest-path-with-tall-trees-and-stones-a2H3497tbpY}")

## Falling

Raindrops never look like tears. A small one is round. A larger one is pressed flat from below, like the top half of a bun. Larger still, and it breaks into several and starts again.

The larger, the faster. Move the slider, and the drop on the right falls ten metres at its real speed:

:::widget {src="../widgets/drop.jsx" title="The larger a drop, the faster it falls"}
Speeds as measured by Gunn and Kinzer in 1949
:::

Drizzle is on its way for twenty minutes, which may be why it lands so lightly, like something said after long thought.

A rain for your own screen takes a dozen lines. Paste it into the browser's console, and reload to make it stop:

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
    drop.y = (drop.y + drop.speed) % sky.height; // at the bottom it begins again
    brush.moveTo(drop.x, drop.y);
    brush.lineTo(drop.x, drop.y + drop.speed);
  }
  brush.stroke();
  requestAnimationFrame(rain);
});
```

## On water

Rain that lands on water leaves a circle.

:::video {src="../media/puddle.mp4" poster="../media/puddle.jpg" wide loop}
A puddle by the road. Filmed by [Relaxing Guru](https://www.pexels.com/video/rain-water-ripples-in-a-puddle-4757483/)
:::

When two rings meet, neither stops the other. For a moment they add up, then each walks on through, no different than before. Tap the water and watch them say hello:

:::widget {src="../widgets/rings.html" title="Tap the water and watch the rings meet" wide}
:::

## On glass

On a window, rain is something to look at for a long time.

:::gallery
![Raindrops on a window in front of a grey sky](../media/window.jpg)
![A wet window, with the lights outside as soft dots](../media/bokeh.jpg)
![A street at night in the rain, its signs mirrored in the road](../media/street.jpg)

The same rain in the afternoon, at dusk and at night. Photos: [Bernd Dittrich](https://unsplash.com/@hdbernd), [Surya Krishna](https://unsplash.com/@designedbysurya), [Tobias Reich](https://unsplash.com/@electerious)
:::

:::toggle Why do drops on a window stop and start?
A small one sticks. Glass is less smooth than it looks, and the edge of the water catches on dust and scratches; its weight is not enough to pull it free.

Then a second one lands beside it. Two become one, **all at once heavy enough**, and it runs, swallowing others and gaining speed. The trail it leaves breaks into beads that wait for the next.
:::

This window is yours. When the wind blows left, so does the rain:

:::widget {src="../widgets/window.html" title="A window at night, with rain and wind to set" wide}
:::

## Under the eave

![An old tiled roof with rain running off it in strings](../media/eaves.jpg "Tiles comb the rain into a row of threads. Photo: [一只猫的橘](https://unsplash.com/@seelean) {wide}")

The good thing about sheltering is who else is sheltering.

```conversation
@cat [The cat under the eave] avatar=../media/cat-face.jpg
me: No umbrella either?
cat: Never carry one
me: What do you do when it rains
cat: Wait
cat: You people always think it is raining at you
--- ten minutes later
me: It seems to be letting up
+ 👀
cat: You have stopped hurrying
+ ❤️ 🌧️×2
```

It had a point. I stood and listened too.

:::audio {src="../media/rain.mp3" cover="../media/eaves.jpg"}
Half a minute under the eave
:::

For days without any rain, mix your own. All of this sound is worked out as you listen; none of it is a recording:

:::widget {src="../widgets/mixer.jsx" title="Mix a rain: rain, drops, wind and far thunder"}
:::

Stand there long enough and you will want to write something down.

> [!poem] On loan
> Lend me a foot of roof
> I will return an afternoon of rain
>
> The shoes got wet first
> The talk took longer to dry
>
> When it was time to go
> the sky did not ask anyone to stay
> — Yan

Somebody made it into a piece for piano. The note the left hand keeps repeating is said to be the rain:

[!music id=1481992568]

## How large an umbrella

Forecasts mean something exact by “heavy”. These are the steps used in China, by how much comes down in a day and a night:

| Called | In 24 hours (mm) | In practice |
| :--- | ---: | :--- |
| Light rain | 0.1–9.9 | You can pretend it is not |
| Moderate rain | 10–24.9 | Umbrella |
| Heavy rain | 25–49.9 | The umbrella saves your hair |
| Rainstorm | 50–99.9 | Wait a little |
| Heavy rainstorm | 100–249.9 | Stay |
| Torrential | ≥ 250 | Do as the radio says, and go uphill |

The day below comes to more than sixty millimetres, a rainstorm by that table. Yet it only came down hard for a few hours in the morning:

:::widget {src="../widgets/day.jsx" title="How much it rained in each hour of a day"}
This day is made up. No city has claimed it
:::

There is a village that gets nearly *twelve metres* of rain in an average year. It is called Mawsynram, on a hillside in the north-east of India. The wind comes in from the Bay of Bengal, runs into the hills, and has to put everything down.

:::embed {src="https://www.openstreetmap.org/export/embed.html?bbox=91.48,25.22,91.68,25.38&layer=mapnik&marker=25.299,91.581" title="Mawsynram on the map" height="320"}
:::

:::bookmark {url="https://en.wikipedia.org/wiki/Mawsynram" title="Mawsynram" description="A village in the East Khasi Hills of Meghalaya, reportedly the wettest place on Earth." site="Wikipedia"}
:::

Before you go out:

- [x] Umbrellas, two. Somebody never has one
- [x] Shoes that may get wet
- [ ] Another pair, waiting at home
- [ ] Tissues
  - [x] for glasses
  - [ ] for the cat

:::callout ⛈️ {color="yellow"}
Go indoors when you hear thunder. Trees and open shelters do not count. Wait **thirty minutes** after the last of it.
:::

## After

Nobody announces the end of a rain. The threads off the eave turn into dots, the dots thin out, and then you notice that you stopped listening a while ago.

```hours
06:40 The first drop, on the clothes line
09:10 The gutter is full and the road is a shallow river
12:30 Only the trees are still raining
17:50 A gap in the cloud
18:20 A bird has something to say
```

![A wet road mirroring the clouds, with mountains far off](../media/road.jpg "The road gives the sky back. Photo: [Gabriele Girelli](https://unsplash.com/@ggirelli) {full}")

:::audio {src="../media/birds.mp3"}
The first birds after it
:::

One of the shoes on the sill is dry. The other needs a while. The light comes in low and lands on the dry one.

As for the rain, it has not gone far. It is rising from the road, from the leaves, out of the other shoe, back to where it began. The year goes round once and it falls again from the top.

See you then. Bring an umbrella. Bring *two*.

---

[!book title="The Rainy Season Will Not Come Again" by="Sanmao" year=1976 tags="essays, rain" note="The title is a wish. Not every wish has to come true."]

:::button {href="../posts/one-of-everything.md"}
See every kind of content once more
:::

[^1]: Sanmao, 《雨季不再来》, Crown, 1976. It gathers what she wrote between seventeen and twenty-two.
