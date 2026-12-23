---
id: demo-note-homework
lang: zh
title: 作业 1
order: 3
at: 2026-06-18T16:40:00+08:00
follows: homework
numbering: questions
sheet: { look: worksheet }
facts:
  - { name: 课程, value: 大气物理 }
  - { name: 学号, value: "20260618" }
  - { name: 截止, value: 6 月 26 日 }
---

## 雨滴最快能落多快 {#sec:speed}

把雨滴看作直径为 $d$ 的球。重力与阻力相等时速度不再变化，即 $mg = \tfrac{1}{2} \rho_a C_d A v^2$。代入质量和截面积，得

$$
v = \sqrt{\frac{4 \rho_w g d}{3 \rho_a C_d}}
$$ {#eq:speed}

取 $d = 2$ 毫米，$C_d = 0.5$，得 $v \approx 6.6$ 米每秒。

## 直径加倍，速度变为多少

### 按公式

由 [@eq:speed]，$v \propto \sqrt{d}$，所以是原来的 $\sqrt{2}$ 倍，约 1.41。

### 按实测

从 1 毫米到 2 毫米，速度由 4.03 增至 6.49，约 1.61 倍。雨滴越大，$C_d$ 越小，所以比公式快。

## 从屋檐落到地面要多久

屋檐高 3 米。按 [@sec:speed] 的速度匀速下落，约 0.45 秒。
