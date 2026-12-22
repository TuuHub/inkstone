---
id: demo-paper
lang: zh
title: Attention Is All You Need
excerpt: 一篇论文的草稿，和同事、和 Agent 一起写。
authors: [yan, wren]
stage: writing
at: 2026-07-02T10:00:00+08:00
---

:::callout 📄
演示用的草稿。结构、公式和数据来自 [Attention Is All You Need](https://arxiv.org/abs/1706.03762) [@vaswani2017]，文字是重新写的。合作者 Wren 由程序扮演。
:::

## 摘要

机器翻译长期依靠循环网络，一个词一个词地读。Transformer 去掉循环和卷积，只用注意力，翻译更准，训练也更快。

## 1 背景

循环网络 [@hochreiter1997; @sutskever2014] 只能按顺序计算：第 $t$ 步要等第 $t-1$ 步，句子越长越慢。注意力 [@bahdanau2015] 让模型直接看到每一个输入词，但一直和循环网络一起使用。卷积模型 [@gehring2017] 可以并行，相距越远的词却要经过越多的层。

[@tbl:cost] 比较了三种结构。$n$ 是句子长度，$d$ 是向量维度，$k$ 是卷积核宽度。

| 结构 | 每层计算量 | 顺序步数 | 最长路径 |
| --- | --- | --- | --- |
| 自注意力 | $O(n^2 d)$ | $O(1)$ | $O(1)$ |
| 循环 | $O(n d^2)$ | $O(n)$ | $O(n)$ |
| 卷积 | $O(k n d^2)$ | $O(1)$ | $O(\log_k n)$ |

: 三种结构的代价 {#tbl:cost}

## 2 模型

### 2.1 缩放点积注意力

每个词有一个查询、一个键和一个值，分别排成矩阵 $Q$、$K$、$V$。查询和键的点积越大，这个词得到的权重越高：

$$
\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
$$ {#eq:attention}

$d_k$ 较大时点积也大，softmax 会几乎只选中一个词，梯度随之消失。[@eq:attention] 因此除以 $\sqrt{d_k}$。在[@fig:weights] 里关掉它，可以看到区别。

:::widget {src="../widgets/attention.html" title="词与词之间的注意力" label="fig:weights"}
选一个词，看它注意到哪些词。权重来自一个手写的小例子。
:::

### 2.2 多头注意力

一组权重只能表达一种关系。

$$
\begin{aligned}
\operatorname{MultiHead}(Q, K, V) &= \operatorname{Concat}(\mathrm{head}_1, \ldots, \mathrm{head}_h)\,W^O \\
\mathrm{head}_i &= \operatorname{Attention}(QW_i^Q,\; KW_i^K,\; VW_i^V)
\end{aligned}
$$ {#eq:heads}

### 2.3 位置编码

注意力不分先后，词序要另外告诉模型。每个位置对应一组不同频率的正弦和余弦，直接加到输入上：

$$
\begin{aligned}
PE_{(pos,\,2i)} &= \sin\left(pos / 10000^{2i/d_{\text{model}}}\right) \\
PE_{(pos,\,2i+1)} &= \cos\left(pos / 10000^{2i/d_{\text{model}}}\right)
\end{aligned}
$$ {#eq:position}

## 3 训练

优化器是 Adam [@kingma2015]。学习率先线性上升 4000 步，再随步数的平方根下降：

$$
lrate = d_{\text{model}}^{-0.5} \cdot \min\left(step^{-0.5},\; step \cdot warmup^{-1.5}\right)
$$ {#eq:rate}

基础模型训练 10 万步，用时 12 小时。大模型训练 30 万步，用时 3.5 天。两者都只用了一台有 8 块 P100 的机器。

## 4 结果

| 模型 | 英译德 | 英译法 |
| --- | ---: | ---: |
| GNMT + RL [@wu2016] | 24.6 | 39.92 |
| ConvS2S [@gehring2017] | 25.16 | 40.46 |
| Transformer（基础） | 27.3 | 38.1 |
| Transformer（大） | **28.4** | **41.8** |

: WMT 2014 的 BLEU 分数，越高越好 {#tbl:bleu}

如 [@tbl:bleu] 所示，大模型在两项任务上都超过了此前的单个模型。

```bibtex references
@inproceedings{vaswani2017,
  title = {Attention Is All You Need},
  author = {Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N. and Kaiser, {\L}ukasz and Polosukhin, Illia},
  booktitle = {Advances in Neural Information Processing Systems},
  volume = {30},
  year = {2017},
  url = {https://arxiv.org/abs/1706.03762}
}

@article{hochreiter1997,
  title = {Long Short-Term Memory},
  author = {Hochreiter, Sepp and Schmidhuber, J{\"u}rgen},
  journal = {Neural Computation},
  volume = {9},
  number = {8},
  pages = {1735--1780},
  year = {1997},
  doi = {10.1162/neco.1997.9.8.1735}
}

@inproceedings{sutskever2014,
  title = {Sequence to Sequence Learning with Neural Networks},
  author = {Sutskever, Ilya and Vinyals, Oriol and Le, Quoc V.},
  booktitle = {Advances in Neural Information Processing Systems},
  volume = {27},
  year = {2014},
  url = {https://arxiv.org/abs/1409.3215}
}

@inproceedings{bahdanau2015,
  title = {Neural Machine Translation by Jointly Learning to Align and Translate},
  author = {Bahdanau, Dzmitry and Cho, Kyunghyun and Bengio, Yoshua},
  booktitle = {International Conference on Learning Representations},
  year = {2015},
  url = {https://arxiv.org/abs/1409.0473}
}

@inproceedings{gehring2017,
  title = {Convolutional Sequence to Sequence Learning},
  author = {Gehring, Jonas and Auli, Michael and Grangier, David and Yarats, Denis and Dauphin, Yann N.},
  booktitle = {International Conference on Machine Learning},
  year = {2017},
  url = {https://arxiv.org/abs/1705.03122}
}

@inproceedings{kingma2015,
  title = {Adam: A Method for Stochastic Optimization},
  author = {Kingma, Diederik P. and Ba, Jimmy},
  booktitle = {International Conference on Learning Representations},
  year = {2015},
  url = {https://arxiv.org/abs/1412.6980}
}

@article{wu2016,
  title = {Google's Neural Machine Translation System: Bridging the Gap between Human and Machine Translation},
  author = {Wu, Yonghui and Schuster, Mike and Chen, Zhifeng and others},
  journal = {arXiv:1609.08144},
  year = {2016}
}
```
