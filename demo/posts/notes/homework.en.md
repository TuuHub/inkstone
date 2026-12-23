---
title: Homework 1
facts:
  - { name: Course, value: Atmospheric physics }
  - { name: Student number, value: "20260618" }
  - { name: Due, value: 26 June }
---

## How fast a raindrop can fall {#sec:speed}

Take the drop as a ball with the diameter $d$. Once its weight and the drag are equal, it gets no faster: $mg = \tfrac{1}{2} \rho_a C_d A v^2$. With its mass and its cross-section this gives

$$
v = \sqrt{\frac{4 \rho_w g d}{3 \rho_a C_d}}
$$ {#eq:speed}

For $d = 2$ mm and $C_d = 0.5$ that is $v \approx 6.6$ metres per second.

## Twice the diameter, how much faster

### By the formula

By [@eq:speed], $v \propto \sqrt{d}$, so it is $\sqrt{2}$ times as fast, about 1.41.

### As measured

From 1 mm to 2 mm the speed goes from 4.03 to 6.49, which is about 1.61 times. The larger the drop, the smaller $C_d$, so it gains more than the formula says.

## How long it takes from the eaves to the ground

The eaves are 3 metres up. At the speed of [@sec:speed] throughout, about 0.45 seconds.
