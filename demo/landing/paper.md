---
id: demo-mist
lang: zh
title: 山谷里的雾什么时候散
authors: [yan, wren]
stage: writing
at: 2026-07-03T10:00:00+08:00
sheet: { look: academic }
---

## 摘要

雾是浮在空气里的小水滴。空气越暖，装得下的水汽越多，水滴就会蒸发。我们算出，一百米厚的雾，在太阳照进山谷大约四十五分钟以后散去。

## 1 空气里装得下多少水

气温为 $t$ 时，空气里最多能有多少水汽，由饱和水汽压 $e_s$ 决定 [@bolton1980]：

$$
e_s(t) = 6.112 \exp\left(\frac{17.67\,t}{t + 243.5}\right)
$$ {#eq:bolton}

由[@eq:bolton]可以得到每立方米空气装得下的水汽 $\rho_s$，见[@tbl:holds]。清晨的山谷大约 10 °C，气温每升高一度，能多装 $\rho_s' \approx 0.6$ 克水。

| 气温 $t$ | 饱和水汽压 $e_s$ | 装得下的水汽 $\rho_s$ |
| --- | --- | --- |
| 6 °C | 9.35 hPa | 7.26 g/m³ |
| 10 °C | 12.27 hPa | 9.39 g/m³ |
| 14 °C | 15.97 hPa | 12.05 g/m³ |

: 气温和装得下的水汽 {#tbl:holds}

## 2 要多少热

每立方米雾里大约浮着 $w = 0.3$ 克水。要让它们全部蒸发，气温得升高 $\Delta t = w / \rho_s'$，也就是半度。太阳送来的热，大约一半用来加热空气，另一半用来蒸发水滴：

$$
Q = \rho c_p \, \Delta t + L w
$$ {#eq:heat}

其中 $\rho$ 是空气的密度，$c_p$ 是它的比热，$L$ 是水的汽化热。由[@eq:heat]算出，每立方米雾需要 $Q \approx 1360$ 焦耳。

## 3 要多久

雾厚 $h$，地面每平方米每秒送来的热是 $F$，那么雾散去的时间是

$$
T = \frac{h\,Q}{F}
$$ {#eq:time}

取 $h = 100$ 米，$F = 50$ 瓦每平方米，得到 $T \approx 2700$ 秒，约四十五分钟。

## 参考文献

```bibtex references
@article{bolton1980,
  title = {The Computation of Equivalent Potential Temperature},
  author = {Bolton, David},
  journal = {Monthly Weather Review},
  volume = {108},
  number = {7},
  pages = {1046--1053},
  year = {1980}
}
```
