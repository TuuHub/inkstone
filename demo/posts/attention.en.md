---
title: Attention Is All You Need
excerpt: The draft of a paper, written with a colleague and an agent.
---

:::callout 📄
A draft for this demo. Its structure, formulas and figures come from [Attention Is All You Need](https://arxiv.org/abs/1706.03762) [@vaswani2017]. The words are our own. Wren, the co-author, is played by a program.
:::

## Abstract

Machine translation has long relied on recurrent networks, which read one word after another. The Transformer drops recurrence and convolution and keeps only attention. It translates better and trains faster.

## 1 Background

A recurrent network [@hochreiter1997; @sutskever2014] works in order: step $t$ has to wait for step $t-1$, so long sentences are slow. Attention [@bahdanau2015] lets a model look at every input word directly, but it had always been used along with recurrence. Convolutional models [@gehring2017] run in parallel, yet the further apart two words are, the more layers lie between them.

[@tbl:cost] compares the three. Here $n$ is the length of the sentence, $d$ the size of a vector and $k$ the width of the kernel.

| Layer | Work per layer | Steps in order | Longest path |
| --- | --- | --- | --- |
| Self-attention | $O(n^2 d)$ | $O(1)$ | $O(1)$ |
| Recurrent | $O(n d^2)$ | $O(n)$ | $O(n)$ |
| Convolutional | $O(k n d^2)$ | $O(1)$ | $O(\log_k n)$ |

: What each kind of layer costs {#tbl:cost}

## 2 Model

### 2.1 Scaled dot-product attention

Every word has a query, a key and a value, stacked into the matrices $Q$, $K$ and $V$. The larger the dot product of a query and a key, the more weight that word gets:

$$
\operatorname{Attention}(Q, K, V) = \operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
$$ {#eq:attention}

With a large $d_k$ the products grow too, the softmax picks almost a single word, and the gradients vanish. That is why [@eq:attention] divides by $\sqrt{d_k}$. Switch it off in [@fig:weights] to see the difference.

:::widget {src="../widgets/attention.html" title="Attention between words" label="fig:weights"}
Choose a word to see what it attends to. The weights come from a small example made by hand.
:::

### 2.2 Multi-head attention

One set of weights can only express one kind of relation.

$$
\begin{aligned}
\operatorname{MultiHead}(Q, K, V) &= \operatorname{Concat}(\mathrm{head}_1, \ldots, \mathrm{head}_h)\,W^O \\
\mathrm{head}_i &= \operatorname{Attention}(QW_i^Q,\; KW_i^K,\; VW_i^V)
\end{aligned}
$$ {#eq:heads}

### 2.3 Positional encoding

Attention knows nothing of order, so the model has to be told. Each position gets sines and cosines of different frequencies, added straight to the input:

$$
\begin{aligned}
PE_{(pos,\,2i)} &= \sin\left(pos / 10000^{2i/d_{\text{model}}}\right) \\
PE_{(pos,\,2i+1)} &= \cos\left(pos / 10000^{2i/d_{\text{model}}}\right)
\end{aligned}
$$ {#eq:position}

## 3 Training

The optimizer is Adam [@kingma2015]. The learning rate rises linearly for 4,000 steps, then falls with the square root of the step:

$$
lrate = d_{\text{model}}^{-0.5} \cdot \min\left(step^{-0.5},\; step \cdot warmup^{-1.5}\right)
$$ {#eq:rate}

The base model trained for 100,000 steps, or 12 hours. The big one took 300,000 steps, or 3.5 days. Both ran on a single machine with eight P100 GPUs.

## 4 Results

| Model | English to German | English to French |
| --- | ---: | ---: |
| GNMT + RL [@wu2016] | 24.6 | 39.92 |
| ConvS2S [@gehring2017] | 25.16 | 40.46 |
| Transformer (base) | 27.3 | 38.1 |
| Transformer (big) | **28.4** | **41.8** |

: BLEU on WMT 2014, higher is better {#tbl:bleu}

As [@tbl:bleu] shows, the big model beats every earlier single model on both tasks.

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
