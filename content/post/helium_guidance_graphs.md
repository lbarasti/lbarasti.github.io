+++
draft = true
thumbnail = "/src/helium_guidance_graphs/00_header.svg"
tags = ["simulation", "multi-agent", "llm", "opensimworks", "benchmarks", "reproducibility"]
categories = []
date = "2026-12-21T10:00:00Z"
title = "Routing 2,950 warehouse robots with a JavaScript function"
summary = "Can we use the same function to route traffic on a random grid and in a warehouse? Let's run a few simulations in the browser and find out."
+++

## Introduction
Say you're moving along a narrow aisle and, halfway through, you meet someone coming the other way. One of you will have to walk back to the end of the aisle to let the other through.

If this happens often enough, you might want to make the aisle one-way. But what if you need to pick something up just two steps from the wrong end of an empty aisle? Would you walk all the way round?

In this article, we'll look at how we can make it _slightly more expensive_ to go one way than the other, and let a route planner work out when it's worth taking a detour.

Here's what this looks like with 2,950 robots. Have a look at the queues on either side of the left-hand grid. Can you spot them on the right?

{{< figure src="/src/helium_guidance_graphs/warehouse-93x91.png" link="https://open-sim-works.pages.dev/?preset=warehouse-93x91" alt="OpenSimWorks at tick 700. Long queues of yellow and orange robots form on the left. Most robots on the right are moving." caption="Figure 1. Same warehouse, same seed, 700 time steps in. With uniform costs we've completed 5,692 trips. After five updates we've completed 10,450." >}}

You can [play the recording in OpenSimWorks](https://open-sim-works.pages.dev/?preset=warehouse-93x91). Select **vs Iter 0** to put the original graph on the left and press play. To get the picture above, turn off **Weight diff** and select **Color: Wait streak**. The longer a robot waits, the warmer its colour gets.

Let's see if we can reproduce the effect ourselves, starting with a slightly smaller warehouse.

## Running our first simulation
Each robot moves one cell at a time, horizontally or vertically, or waits where it is. As soon as it reaches its destination, we give it another one. In our warehouse, robots alternate between workstations and storage locations.

This is an instance of _lifelong multi-agent path finding_. We'd like to know how many destinations our robots manage to reach, collectively, in a given amount of time.

1. Open [the 700-robot warehouse](https://open-sim-works.pages.dev/?preset=warehouse-45x47).
1. Expand **Update guidance graph** and choose **Full Helium** under **Method preset**. This loads the JavaScript function we'll be playing with.
1. Set **Updates**, **Feedback seeds** and **Held-out seeds** to `1` each. Leave **Held-out start** at `101` and click **Run updates**.

Here's what I get.

| Iteration | Feedback (1) | Held out (101) |
|---|---:|---:|
| 0 | 6.1080 | 6.2170 |
| 1 | 6.9990 | 7.0800 |

Let's read the last column. We ran the simulation for 1,000 time steps and completed 6,217 trips. We then changed the cost of moving around the warehouse and ran the same simulation again. This time we completed 7,080 trips. That's 863 extra trips, with the same 700 robots.

The number of trips per time step is our _throughput_.

Click **Open FIU Evolution** and press play. Try the same colour scheme as before.

{{< figure src="/src/helium_guidance_graphs/warehouse-45x47.png" alt="Two 700-robot simulations at tick 700. The right pane shows the preferred directions as arrows along the aisles." caption="Figure 2. Before and after a single update. At tick 700 we've completed 4,282 and 4,902 trips respectively." >}}

Notice that the replay shows seed `1`, i.e. the simulation we used to decide how to change the costs. If you skip to the end, you should find the totals corresponding to the _Feedback_ column, 6,108 and 6,999 trips. We kept seed `101` aside to see how well our changes worked with a different set of trips.

The paper gives the number of rows first, so our 45×47 warehouse appears as 47×45 in the Workbench.

Click on a cell in the middle of an aisle and compare the cost of moving east with that of moving west. Now try the aisle next to it.

## Defining a guidance graph
Let's take a closer look at what we've just run. For each cell we can visit, we assign a cost to waiting and one to each of the available moves. The resulting graph is called a _guidance graph_.

Initially, every action costs `1`. We can leave things as they are by choosing **Uniform** in the editor. Here's the whole function.

```javascript
export function update(weights, usage, context) {
  return weights;
}
```

Run it with the same settings and both rows should now be identical. As soon as you start editing the function, the picker switches to **Custom**.

The Workbench runs our JavaScript in QuickJS. After a batch of simulations it calls `update` with

- `weights`, the current cost of each action
- `usage`, the average number of times each action was taken per simulation
- `context`, which tells us, amongst other things, which cells each move connects.

For example, here is how we can make it cheaper to travel east on even rows and west on odd ones.

```javascript
export function update(weights, usage, context) {
  const result = weights.slice();

  for (const edge of context.edges) {
    const row = Math.floor(edge.from / context.cols);
    const east = edge.directionName === "east";
    const west = edge.directionName === "west";
    if (!east && !west) continue;

    const preferred = row % 2 === 0 ? east : west;
    result[edge.index] = preferred ? 0.5 : 1.75;
  }

  return result;
}
```

Notice that we haven't used `usage` at all. We could have drawn the arrows on a piece of paper before seeing a single robot move.

## Where did method.mjs come from?
I came across [AutoGGO](https://arxiv.org/abs/2612.27881), a paper in which the authors ask a language model to come up with an algorithm to generate guidance graphs. What I liked about this approach is that, once we have a function such as the one above, we can try it on a completely different map.

I ran [a similar experiment](https://github.com/lbarasti/open-sim-works/tree/main/examples/autoggo/coral/results/random-64-64-20-cold-gemini-helium) with four Gemini Helium agents. Each had a go at writing an update function, then got a second go after sharing their findings. Throughout the experiment we used a single 64×64 grid with randomly placed obstacles and 1,500 robots.

The [function we picked](https://github.com/lbarasti/open-sim-works/blob/main/examples/autoggo/coral/results/random-64-64-20-cold-gemini-helium/method.mjs) is the one you ran in the first example. I'll refer to it as _Helium_.

It alternates directions along columns as well as rows, makes waiting expensive and discourages robots from entering dead ends. It also tries to fix a little problem with our alternating directions. Place a couple of obstacles next to a cell and you may find that all the remaining arrows point _into_ it!

The bit I was curious about, though, was how much we gained by looking at the traffic. Here's a line from `method.mjs`.

```javascript
raw[i] = inFlow[i] + (1.0 + WAIT_BOOST) * waitLoad[i];
```

`WAIT_BOOST` is `5`, so a robot waiting for one time step counts as much as six robots entering the cell. We average this value with those of neighbouring cells, repeating the operation six times. We then make it more expensive to enter areas with above-average traffic and cheaper to enter quieter ones.

## How much does the traffic tell us?
We can answer this question by making a one-line change at the beginning of Helium's `update` function.

```javascript
usage = usage.map(() => 0);
```

As far as the function is concerned, no robot has moved or waited anywhere. This gives us a way of measuring the contribution of the layout alone.

You can try this by choosing **Fixed Helium** in the editor. To reproduce the comparisons below, click on the scenario name and choose **Helium transfer**. You'll find all eight random grids and five warehouses there. Pick any one and run the following two experiments. Each starts with all costs set to `1`.

| Setting | Fixed Helium | Full Helium |
|---|---:|---:|
| Updates | 1 | 5 |
| Feedback seeds | 50 | 50 |
| Held-out seeds | 50 | 50 |
| Held-out start | 101 | 101 |

Read the **Held out** column at iteration 0 for the unweighted graph, iteration 1 of the first experiment for the fixed graph and iteration 5 of the second for the full graph. The first update of the second experiment already uses traffic, so it won't give you the fixed graph.

For example, on the 45×47 warehouse you should see `6.0828`, `7.1889` and `8.6962` respectively.

The Workbench evaluates both sets of 50 seeds at every iteration, including iteration 0. That's 600 simulations for the full run, so you may want to start with the smaller warehouse. Only 250 of those simulations supply traffic to the five updates. The fixed version ignores the traffic the Workbench collects.

You can also try the original grid by selecting [AutoGGO: random-64-64-20](https://open-sim-works.pages.dev/?preset=autoggo-random-64-64-20) from the scenario menu. The [Workbench walkthrough](https://github.com/lbarasti/open-sim-works/blob/main/examples/autoggo/workbench-tutorial.md) shows how to compare the recorded runs.

## Comparing two graphs
Say we've changed the function and we'd like to know whether we've made things any better. We could run the whole thing again on a different set of seeds, but we've already got the two graphs we're interested in.

1. In **FIU Evolution**, click **Iter 0**, open the scenario menu and choose **Save configuration as…**. Call it `uniform`.
1. Click the last iteration and save it as `updated`. Check the iteration in the prompt. It's the active graph that gets saved.
1. Under **Run → Experiments… → Saved configurations**, choose `uniform` as your reference and tick `updated`.
1. Enter `301–320` under **Shared seeds** and click **Run comparison**.

That's 40 simulations. For each seed we get a pair of scores, so we can look at the difference in throughput for the same workload. If a particular seed catches your eye, try **Review replication → Inspect pair**.

## Trying a different grid
I first tried eight new grids, keeping the proportion of obstacles and the density of robots roughly constant. Here and in the following section, each figure is a mean over seeds 101 to 150. Where we have several layouts of the same size, I've averaged their results.

{{< figure src="/src/helium_guidance_graphs/04_random_grid_transfer.svg" alt="Throughput with uniform costs, the fixed rules and five traffic updates on eight random grids." caption="Figure 3. On the three 128×128 grids, throughput goes from 14.870 to 17.711 with the fixed rules, then to 26.263 with traffic feedback." >}}

On the largest grids, with close to 6,000 robots each, the fixed rules gave us an extra `2.841` goals per time step. Looking at the traffic gave us another `8.552`, or about three quarters of the overall improvement.

Full Helium did better than both alternatives on [all 400 combinations of layout and seed](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-20-helium-transfer.md). That's still only eight layouts. What happens if we arrange the obstacles in a more orderly fashion?

## Back to the warehouse
I used the five warehouse layouts from [Table 4 of the paper](https://arxiv.org/html/2612.27881v1#S4.T4), keeping the JavaScript function unchanged. We can now read across the rows of the following table, just as we did in our first example.

| Warehouse | Robots | Unweighted | Fixed | Full |
|---|---:|---:|---:|---:|
| 45×47 | 700 | 6.083 | 7.189 | 8.696 |
| 57×58 | 1,200 | 6.607 | 8.203 | 10.857 |
| 69×69 | 1,750 | 7.062 | 8.847 | 12.025 |
| 81×80 | 2,300 | 7.614 | 9.367 | 13.871 |
| 93×91 | 2,950 | 8.148 | 9.824 | 15.112 |

On the largest warehouse, taking the traffic into account gave us an extra **5,288 trips** per 1,000 time steps over the fixed rules.

{{< figure src="/src/helium_guidance_graphs/02_adaptation_trajectory.svg" alt="Throughput on feedback seeds 1 to 50 for the initial graph and after each of five updates." caption="Figure 4. The Feedback column in the Workbench, plotted for each warehouse. Notice the dip at the third update on the 69×69 map." >}}

Would we have been better off stopping at the second update on the 69×69 map? We went from 11.14 to 10.96, then up to 12.01 by the fifth update. I'm glad we decided how many times to call `update` ahead of time.

Across the five warehouses, the largest difference between the final means on the feedback and held-out seeds was 0.042 goals per time step. You can find the individual results and confidence intervals in the [warehouse report](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-20-helium-warehouse-benchmark.md).

## Checking our results
**Full disclosure** — I'm the author of OpenSimWorks. Having used it both to pick the function and to evaluate it, I was keen to see what would happen if we handed the resulting graphs to somebody else's simulator.

I took the five final graphs and ran each of them in WPPL, the C++ simulator used in the paper, on both sets of 50 seeds. We only ran the five updates in OpenSimWorks.

{{< figure src="/src/helium_guidance_graphs/01_warehouse_throughput.svg" alt="Held-out throughput in OpenSimWorks and WPPL alongside the two published warehouse benchmarks." caption="Figure 5. The two bars on the right of each group show the same guidance graph evaluated by the two simulators." >}}

| Warehouse | PIU Transfer | AutoGGO | Helium in WPPL |
|---|---:|---:|---:|
| 45×47 | 8.306 | 8.522 | 8.712 |
| 57×58 | 9.250 | 11.033 | 10.841 |
| 69×69 | 9.997 | 12.397 | 12.011 |
| 81×80 | 10.615 | 13.156 | 13.874 |
| 93×91 | 11.398 | 14.135 | 15.112 |

The first two columns of scores come from Table 4. The WPPL column uses seeds 101 to 150. The authors discovered their warehouse method on a smaller warehouse. Ours had only seen a random grid during discovery. I didn't have their warehouse method or the exact seeds they used, so we can only compare the published averages with ours.

On this basis, Helium came out ahead of PIU Transfer on all five warehouses and ahead of AutoGGO on three. On the 57×58 and 69×69 maps I'd have been better off with AutoGGO. The fixed rules alone fell short of PIU Transfer on every map.

## A closer look at seed 121
There's something quite satisfying about seeing `15.112` in the bottom right corner of both tables. How often do you reckon the two simulators agreed on the number of trips completed in a single run?

[37 times out of 500](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-21-helium-wppl-all-warehouses.md).

{{< figure src="/src/helium_guidance_graphs/03_wppl_vs_osw_parity.svg" alt="Paired throughput measurements cluster around the diagonal. All ten batch confidence intervals include zero." caption="Figure 6. Over 500 runs WPPL completed, on average, 3.17 fewer trips per 1,000 time steps. The paired 95% confidence interval for the difference was −11.53 to +5.19 trips." >}}

Take the 81×80 warehouse and seed `121`. OpenSimWorks counted 14,093 trips and WPPL counted 13,812.

One of the first things I learnt while investigating this was that WPPL draws a few random numbers it ends up discarding. This still advances the random number generator it uses to break ties between robots. Accounting for those draws in a separate test program brought us to 14,092. One down, 280 to go!

At time step 117, two robots had been travelling for the same amount of time. To decide which one took precedence, the planner compared their estimated costs to destination.

| Robot | OpenSimWorks | WPPL |
|---|---:|---:|
| 1315 | 39.535469 | 39.535469 |
| 1997 | 39.535473 | 39.535465 |

Notice how the second value goes from being slightly larger than the first to being slightly smaller.

WPPL adds up the costs starting at the robot and working its way towards the destination. OpenSimWorks works backwards from the destination. With single precision floating point numbers, changing the order of the additions can change the result. In this instance it changed the order of the robots.

Once we accounted for this too, we could reproduce the position of each of the 2,300 robots at every one of the 1,000 time steps. We [checked four runs in this much detail](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-20-helium-wppl-validation.md). The figures above are from the original, unmodified simulators.

## Reproducing the results
You can [watch all five updates](https://open-sim-works.pages.dev/?preset=warehouse-93x91) or [try your own function](https://open-sim-works.pages.dev/?preset=warehouse-45x47) in your browser. Once we have the JavaScript, we can repeat the OpenSimWorks experiments without making another call to a language model.

If you'd like to check the numbers behind the plots, you can do so with Node.js and `unzip` from a checkout of [OpenSimWorks](https://github.com/lbarasti/open-sim-works).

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

These commands read the archived results. To repeat the [language model search](https://github.com/lbarasti/open-sim-works/tree/main/examples/autoggo/coral) or [run WPPL in Docker](https://github.com/lbarasti/open-sim-works/blob/main/rfc/26-12-21-helium-wppl-all-warehouses.md#evidence-and-reproduction), you'll need to leave the browser.

##

Thanks for reading, I hope you found this useful. If you try writing your own `update` function, I'd love to hear how you get on in the comments below.
