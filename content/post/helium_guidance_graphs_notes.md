+++
draft = true
tags = ["simulation", "multi-agent", "llm", "opensimworks", "benchmarks", "reproducibility"]
categories = []
date = "2026-12-21T10:00:00Z"
title = "Lab notes: checking Helium's warehouse results across two simulators"
summary = "Cross-simulator validation in WPPL, the step-117 floating-point tie-break investigation, and full reproduction steps for the guidance-graph experiments."
+++

These notes accompany [the main post](/post/helium_guidance_graphs/). They cover the cross-simulator check in WPPL, why individual runs diverged at step 117 despite matching averages, and how to reproduce the benchmarks in the browser or from the command line.

## OpenSimWorks vs WPPL on the five warehouses

I wrote OpenSimWorks and used it to select and evaluate the update functions. To check whether the warehouse results held up outside my own simulator, I took Helium's five final warehouse guidance graphs and replayed them in WPPL, the C++ simulator used in the [AutoGGO paper](https://arxiv.org/abs/2612.27881). The five rounds of traffic updates ran in OpenSimWorks; WPPL evaluated the resulting frozen costs on both sets of 50 seeds (500 paired runs in total).

{{< figure src="/src/helium_guidance_graphs/01_warehouse_throughput.svg" alt="Held-out throughput in OpenSimWorks and WPPL alongside the two published warehouse benchmarks." caption="Held-out throughput (seeds 101–150) for the same Helium guidance graphs evaluated in OpenSimWorks and WPPL, alongside the paper's published warehouse means." >}}

| Warehouse | Robots | PIU Transfer (paper) | AutoGGO (paper) | Helium in OpenSimWorks | Helium in WPPL |
|---|---:|---:|---:|---:|---:|
| 45×47 | 700 | 8.306 | 8.522 | 8.696 | 8.712 |
| 57×58 | 1,200 | 9.250 | 11.033 | 10.857 | 10.841 |
| 69×69 | 1,750 | 9.997 | 12.397 | 12.025 | 12.011 |
| 81×80 | 2,300 | 10.615 | 13.156 | 13.871 | 13.874 |
| 93×91 | 2,950 | 11.398 | 14.135 | 15.112 | 15.112 |

*Completed trips per time step. PIU Transfer (Parameterized Iterative Update) and AutoGGO values are published means from Table 4 of the AutoGGO paper, not paired runs on the same seeds. OpenSimWorks and WPPL columns show held-out seeds 101–150.*

In WPPL, Helium's held-out averages beat PIU Transfer on all five warehouses and AutoGGO's method on three (45×47, 81×80 and 93×91), while trailing AutoGGO on 57×58 and 69×69. The paper's method was developed on a smaller 33×36 warehouse, whereas Helium was developed on a 64×64 random grid.

Across all 500 paired runs (seeds 1–50 and 101–150 across the five layouts), WPPL averaged **3.17 fewer trips per 1,000 steps** than OpenSimWorks, with a paired 95% confidence interval from 11.53 fewer to 5.19 more. Every batch confidence interval straddled zero. Only **37 of the 500** pairs ended with the exact same integer trip count. See the [cross-simulator report](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-21-helium-wppl-all-warehouses.md) for per-layout intervals.

{{< figure src="/src/helium_guidance_graphs/03_wppl_vs_osw_parity.svg" alt="Paired throughput measurements cluster around the diagonal. All ten batch confidence intervals include zero." caption="Paired throughput across all 500 runs. WPPL averaged 3.17 fewer trips per 1,000 steps than OpenSimWorks (95% CI: −11.53 to +5.19)." >}}

## A closer look at step 117 on seed 121

Take the 81×80 warehouse with seed `121`. OpenSimWorks completed 14,093 trips and WPPL completed 13,812. I traced that 281-trip gap to two small implementation details.

First, WPPL makes a few random draws that it later discards. Even though the values are unused, drawing them advances the random number generator that breaks ties between robots. Accounting for those draws in a separate test program moved the count from 14,093 to 14,092.

Second, at time step 117, two robots had been travelling for the same amount of time, so the planner compared their estimated costs to destination to decide which moved first:

| Robot | OpenSimWorks | WPPL |
|---|---:|---:|
| 1315 | 39.535469 | 39.535469 |
| 1997 | 39.535473 | 39.535465 |

In OpenSimWorks, robot 1997's estimated cost was slightly higher than robot 1315's; in WPPL it was slightly lower. The difference was less than one hundred-thousandth of a cost unit. WPPL adds up route costs starting at the robot and working towards the destination, while OpenSimWorks sums them backwards from the destination. In single-precision floating point, reversing the order of additions can flip the least-significant bits—and here it flipped which robot went first.

Accounting for both details in a test program reproduced the exact position of every one of the 2,300 robots across all 1,000 steps of that run. All throughput figures in the main post come from the original, unmodified simulators. Full details are in the [replay investigation](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-20-helium-wppl-validation.md).

## Reproducing the results

### In the browser

To run a quick single-update check in OpenSimWorks:

1. Open the [700-robot warehouse in OpenSimWorks](https://open-sim-works.pages.dev/?preset=warehouse-45x47).
2. Expand **Update guidance graph** and choose **Full Helium**.
3. Set **Updates**, **Feedback seeds** and **Held-out seeds** to `1`. Leave **Held-out start** at `101` and click **Run updates**.
4. In the **Held out** column, throughput should rise from `6.217` to `7.080`—an extra 863 trips in 1,000 time steps on seed 101. Clicking **Open FIU Evolution** shows the Functional Iterative Update replay for seed 1, the workload that supplied the traffic counts for the update.

To reproduce the full Helium benchmark on any layout, select **Helium transfer** from the scenario menu. Run **Fixed Helium** for one update and **Full Helium** for five, using 50 feedback seeds and 50 held-out seeds starting at `101` for both. Read iteration 0 for uniform costs, Fixed Helium at iteration 1 and Full Helium at iteration 5. The [Workbench walkthrough](https://github.com/lbarasti/open-sim-works/blob/main/examples/autoggo/workbench-tutorial.md) also shows how to compare saved graphs on shared seeds.

### From the command line

To inspect the archived evidence behind the tables and plots from a checkout of [OpenSimWorks](https://github.com/lbarasti/open-sim-works) (using Node.js and `unzip`):

```sh
study=$(mktemp -d)
unzip -q rfc/26-12-20-helium-transfer-evidence.zip -d "$study"
node "$study/helium-summary.mjs" 64 80
node "$study/helium-group.mjs" 96 128

unzip -q rfc/26-12-20-helium-warehouse-evidence.zip -d "$study"
node "$study/warehouse-summary.mjs" 45x47 57x58 69x69 81x80 93x91

check=$(mktemp -d)
unzip -q rfc/26-12-21-helium-wppl-all-warehouses-evidence.zip -d "$check"
node "$check/compare.mjs" --per-seed
```

To inspect the Opus discovery and transfer results:

```sh
R=examples/autoggo/coral/results/random-64-64-20-cold-claude-opus-5-5
study=$(mktemp -d)
unzip -q "$R/transfer-evidence.zip" -d "$study/opus"
unzip -q rfc/26-12-20-helium-transfer-evidence.zip -d "$study/helium-random"
unzip -q rfc/26-12-20-helium-warehouse-evidence.zip -d "$study/helium-warehouse"
node "$R/scripts/summarize.mjs" "$study"
```

These commands read the archived results. To repeat the [language-model search](https://github.com/lbarasti/open-sim-works/tree/main/examples/autoggo/coral) or [run WPPL in Docker](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-21-helium-wppl-all-warehouses.md#evidence-and-reproduction), see the linked repository guides.
