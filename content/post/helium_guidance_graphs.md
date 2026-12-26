+++
draft = true
thumbnail = "/src/helium_guidance_graphs/00_header.svg"
tags = ["simulation", "multi-agent", "llm", "opensimworks", "benchmarks", "reproducibility"]
categories = []
date = "2026-12-21T10:00:00Z"
title = "Scaling robot routing rules across grids and warehouses"
summary = "Two LLM-written traffic rules learnt on the same 64×64 random grid take very different routes through larger maps. The winner on every random grid loses in all five warehouses."
+++

You're halfway down a narrow aisle when someone comes the other way. Making the aisle one-way would prevent that standoff. It would also send you the long way round to pick up something two steps from the wrong entrance. What if going one way were simply cheaper?

In a simulated 93×91 warehouse with 2,950 robots, uniform movement costs average **8.15** completed trips per time step. Earlier learned cost-update methods raise that to **11.40**, and the [AutoGGO paper](https://arxiv.org/abs/2612.27881)'s own warehouse-trained method reaches **14.14**.

Following AutoGGO's idea, I asked two language models—Gemini Helium and Claude Opus 5.5—to write JavaScript functions that update movement costs from five rounds of traffic feedback, developing both on a much smaller 64×64 grid with randomly placed obstacles.

The Opus winner scored higher on the discovery grid and beat Helium on all eight new random grids. Then, in all five warehouses, their ranking flipped: Helium beat the Opus winner on every layout and reached **15.11** trips per step on the largest warehouse, while the Opus winner fell to **10.43**. Helium favoured alternating lanes. The Opus winner steered robots around obstacle clusters like meshing gears.

{{< figure src="/src/helium_guidance_graphs/warehouse-93x91.png" link="https://open-sim-works.pages.dev/?preset=warehouse-93x91" alt="Side-by-side warehouse simulations. Long queues of yellow and orange robots form on the left. The right pane shows fewer long waits." caption="The 93×91 warehouse at step 700 in one replay. With uniform costs (left), the fleet has completed 5,692 trips. With five rounds of traffic feedback from Helium (right), it has completed 10,450. Warmer colours mark longer waits." >}}

## How a cost becomes a lane

At each time step, a robot can move one square horizontally or vertically, or wait. The planner coordinates those moves to avoid collisions. As soon as a robot reaches its destination, it gets another one. In the warehouses, robots alternate between workstations and storage locations. Researchers call this *lifelong multi-agent path finding*. I measure *throughput* as the number of destinations reached by the whole fleet per time step.

Every allowed move and every wait has a cost. Together those costs form a *guidance graph*. Suppose moving east costs 0.5 and moving west along the same stretch costs 1.75. Both moves still take one time step. The costs give the planner a reason to prefer going east while leaving it free to take a short westbound route when that makes sense. Reverse the preference on the next row and you have alternating lanes.

The JavaScript function takes the map, the current costs and counts of how often robots made each move or waited. It returns a new set of costs. In the experiments below I started at uniform costs, simulated 50 workloads, and passed the resulting traffic counts into the function. I repeated that cycle five times—what the AutoGGO paper calls *Functional Iterative Update* (FIU)—then scored the final costs on 50 fresh workloads. A *seed* lets me repeat a workload so each method faces the same starting conditions and task assignments for that comparison.

## Two ways to organise traffic

The AutoGGO paper asks whether a language model can write a function that updates guidance costs. I tried a version of that search on one 64×64 random grid with 1,500 robots. Four Gemini Helium agents proposed functions, shared what they'd found, then tried again. I ran a second search with four Claude Opus 5.5 agents on the same map. Each search gave me one set of candidates. There was one search per model and their [search protocols differed](https://github.com/lbarasti/open-sim-works/tree/main/examples/autoggo/coral/results/random-64-64-20-cold-claude-opus-5-5#setup-and-differences-from-the-helium-run), so this compares the two resulting rules rather than the models in general.

**Helium lays out alternating lanes.** It favours opposite directions on adjacent rows and columns. Obstacles can leave a cell with every preferred move pointing inwards. Helium repairs those awkward spots, makes entering dead ends expensive and penalises waiting. It then uses traffic to adjust the costs. One robot waiting for a step contributes as much to the congestion signal as six arrivals. Helium spreads that signal to neighbouring cells and uses it to steer robots away from busy areas. [Helium's update function](https://github.com/lbarasti/open-sim-works/blob/main/examples/autoggo/coral/results/random-64-64-20-cold-gemini-helium/method.mjs)

**The Opus winner makes obstacle clusters into meshing gears.** Picture clockwise traffic around one cluster and anticlockwise traffic around its neighbour. In the corridor they share, both loops point the same way. The function uses that geometry to set its initial preferences. In later updates it strengthens directions that traffic already favours and raises costs on busy routes. [The Opus update function](https://github.com/lbarasti/open-sim-works/blob/main/examples/autoggo/coral/results/random-64-64-20-cold-claude-opus-5-5/method.mjs)

{{< osw-replay src="/src/helium_guidance_graphs/random-64-64-20-helium-vs-opus.recording.json" run="run-unweighted-seed-101" title="Replay of queues under uniform costs and the two learned rules on the discovery grid" caption="Starts on **uniform costs** (no guidance) so you can watch queues build on the 64×64 discovery grid. To compare the two learned rules, select **Split Compare**, pair Helium with the Opus winner, turn on **Highway field** and turn off **Agents** to see alternating lanes against meshing gears." >}}

## The winner depends on the map

Uniform costs are an easy bar to clear, so the AutoGGO paper's [published warehouse results](https://arxiv.org/html/2612.27881v1#S4.T4) give better context. The paper compares two baselines on five increasingly large warehouses: **PIU Transfer** (*Parameterized Iterative Update*, a neural cost-update rule trained with an evolutionary algorithm on a 33×36 warehouse and transferred to larger layouts) and **AutoGGO** (the paper's own LLM-discovered rule, also developed on that smaller 33×36 warehouse).

When I checked Helium's five warehouse graphs in WPPL—the paper's C++ simulator, not OpenSimWorks—Helium's averages beat PIU Transfer on all five warehouses (from 8.71 vs 8.31 on the smallest to 15.11 vs 11.40 on the largest), but beat AutoGGO's method on only three (45×47, 81×80 and 93×91), trailing it on 57×58 (10.84 vs 11.03) and 69×69 (12.01 vs 12.40). Those baselines are published means rather than runs matched on the same seeds, and the paper's method was developed on a smaller warehouse rather than a random grid.

Against that backdrop, the contrast between the two functions developed on the 64×64 random grid is stark. On fresh workloads on the original grid, the Opus winner averaged 15.62 trips per step against 13.31 for Helium (both above the paper's published 12.28). The Opus winner's lead carried over to all eight new random layouts, including grids four times the area of the original. Then I tried the five warehouse layouts from the paper. Helium beat the Opus winner on every one, across all 250 paired workloads.

| Map | Helium | Opus winner |
|---|---:|---:|
| 64×64 discovery grid | 13.31 | **15.62** |
| 128×128 random grids | 26.26 | **29.84** |
| 45×47 warehouse | **8.70** | 7.08 |
| 57×58 warehouse | **10.86** | 7.50 |
| 69×69 warehouse | **12.03** | 9.96 |
| 81×80 warehouse | **13.87** | 10.60 |
| 93×91 warehouse | **15.11** | 10.43 |

*Completed trips per time step in OpenSimWorks, averaged over 50 fresh workloads per layout. The 128×128 row averages three layouts with close to 6,000 robots each. Warehouse fleets range from 700 to 2,950 robots.*

Alternating lanes look well suited to long parallel aisles, while loops fit neatly around scattered obstacles. The replays make that explanation plausible. The map families also differ in how robots get their destinations, and the two functions adjust costs differently after their first update. The comparison measures how the whole methods transfer.

The Opus search also produced a useful near miss. **Another Opus candidate** (round 2, agent 4) scored below the winner during selection, then beat it at every new random-grid size and on every warehouse layout. It reached 31.07 on the 128×128 grids and 14.60 on the largest warehouse. A different Opus candidate (round 2, agent 3) beat Helium in the smallest warehouse, 9.31 to 8.70. You can find all candidates and their paired scores in the [transfer report](https://github.com/lbarasti/open-sim-works/tree/main/examples/autoggo/coral/results/random-64-64-20-cold-claude-opus-5-5#unseen-random-grids).

{{< osw-replay src="/src/helium_guidance_graphs/warehouse-45x47-helium-vs-opus.recording.json" run="run-helium-seed-101" tick="700" title="Replay of Helium and Opus in the 700-robot warehouse" caption="Queues in the 45×47 warehouse at step 700. Choose **Split Compare**, pair Helium with the Opus winner, and set **Color: Wait streak** to see where robots stall. The other two Opus candidates are also in the run picker." >}}

## What did the traffic feedback buy?

The same Helium code and parameters ran on every map. To see how much of its gain came from observing traffic on a new map, I ran it once with zero traffic counts. That gives **Fixed Helium**, with the alternating lanes, dead-end penalties and high wait costs supplied by its rules. **Full Helium** adds five rounds of traffic feedback from the target map, using 250 simulations to set the final costs.

| Largest warehouse, 2,950 robots | Trips per time step |
|---|---:|
| Uniform costs | 8.15 |
| Fixed Helium | 9.82 |
| Full Helium | 15.11 |

The fixed rules added about 1,676 trips per 1,000 time steps. Traffic feedback added another **5,288**. On the three largest random grids, feedback likewise accounted for about three quarters of the gain over uniform costs. See the [random-grid report](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-20-helium-transfer.md) and [warehouse report](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-20-helium-warehouse-benchmark.md) for per-layout results and uncertainty intervals.

{{< osw-replay src="/src/helium_guidance_graphs/helium-warehouse-93x91.recording.json" run="run-iter-5" tick="700" title="Replay of the 2,950-robot warehouse after five cost updates" caption="Explore the 93×91 warehouse from the opening screenshot. Switch to **FIU Evolution** (the five iterative update rounds), choose **vs Iter 0** to compare against uniform costs, and set **Color: Wait streak** to highlight queues." >}}

## Checking the results

I wrote OpenSimWorks and used it to select and evaluate the functions, so I checked Helium's five final warehouse graphs in WPPL, the C++ simulator from the AutoGGO paper. Across 500 paired runs, WPPL averaged 3.17 fewer trips per 1,000 steps than OpenSimWorks (95% CI: 11.53 fewer to 5.19 more).

The full cross-simulator comparison, the step-117 tie-breaking investigation behind individual run differences, and the reproduction steps and shell commands are in the [companion lab notes](/post/helium_guidance_graphs_notes/). You can also [try the 700-robot warehouse in OpenSimWorks](https://open-sim-works.pages.dev/?preset=warehouse-45x47) directly in your browser.

## What I'd test before picking a winner

On the discovery grid, I'd have picked the Opus winner. If my target were a warehouse, that choice would have left a lot of throughput on the table. Even within the Opus search, a candidate that finished behind the winner on the discovery grid transferred better across every new random-grid size and every warehouse. One experiment isn't a general law, but the lesson is sharp: choosing a solution on a single benchmark can pick the wrong one, and the same risk applies when we evaluate AI models on one benchmark or one family of tasks. Next time I'd bring a second kind of map into the selection process before choosing which function to ship.
