---
title: When the Fog Lifts from a Valley
---

## Abstract

Fog is made of small drops of water that hang in the air. The warmer the air, the more vapour it holds, and the drops evaporate. We find that fog a hundred metres deep is gone about forty-five minutes after the sun reaches the valley.

## 1 How much water air can hold

At a temperature $t$, the most vapour that air can hold follows from the saturation vapour pressure $e_s$ [@bolton1980]:

$$
e_s(t) = 6.112 \exp\left(\frac{17.67\,t}{t + 243.5}\right)
$$ {#eq:bolton}

[@eq:bolton] gives the vapour $\rho_s$ that a cubic metre of air can hold, as in [@tbl:holds]. A valley in the morning is at about 10 °C. There, each degree makes room for another $\rho_s' \approx 0.6$ grams.

| Temperature $t$ | Vapour pressure $e_s$ | Vapour it holds $\rho_s$ |
| --- | --- | --- |
| 6 °C | 9.35 hPa | 7.26 g/m³ |
| 10 °C | 12.27 hPa | 9.39 g/m³ |
| 14 °C | 15.97 hPa | 12.05 g/m³ |

: What air holds as it warms {#tbl:holds}

## 2 How much heat that takes

About $w = 0.3$ grams of water hang in each cubic metre of fog. For all of it to evaporate, the air has to warm by $\Delta t = w / \rho_s'$, which is half a degree. About half of the heat warms the air, and the rest evaporates the drops:

$$
Q = \rho c_p \, \Delta t + L w
$$ {#eq:heat}

Here $\rho$ is the density of air, $c_p$ its specific heat and $L$ the latent heat of water. By [@eq:heat], a cubic metre of fog needs $Q \approx 1360$ joules.

## 3 How long that takes

With fog of depth $h$ and heat $F$ from each square metre of ground in a second, the fog is gone after

$$
T = \frac{h\,Q}{F}
$$ {#eq:time}

For $h = 100$ metres and $F = 50$ watts per square metre, $T \approx 2700$ seconds, or about forty-five minutes.

## References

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
