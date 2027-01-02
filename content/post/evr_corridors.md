+++
draft = true
tags = ["simulation", "multi-agent", "llm", "opensimworks", "benchmarks"]
categories = []
date = "2027-01-02T00:00:00Z"
title = "How many robots does it take to empty a corridor?"
summary = "Three language models took turns improving a robot planner. The last version completed 32% more trips. In one particularly awkward corridor it moved more robots across the middle and delivered fewer of them."
+++

Twenty steps into the simulation below, one fleet has completed 27 trips and the other has managed eight. Which one would you keep?

Select **Split Compare** to see them side by side. The counter to watch is **Goals**.

{{< osw-replay src="/src/evr_corridors/dead-end.recording.json" tick="20" title="Sixteen robots sharing a room and a dead end: PIBT and EVR-PIBT" caption="Try stepping forward to 27, then drag the slider to 100. Watch the trip counters and the mouth of the corridor. Both fleets start with the same 16 robots and seed 42." >}}

The fleet that was ahead completes four more trips. That's it. It reaches 31 at step 27 and stays there for the remaining 4,973 steps. The other fleet catches up, passes it and finishes on **1,598**.

I find it quite hard to tell, just by looking at a robot backing out of a corridor, whether it's wasting time or doing the one thing that will get everybody moving again. So I gave three language models a planner that already knows how to back out, and asked them to find the wasted steps.

## When there's only one way out

In an earlier experiment I asked models to steer warehouse traffic by making some moves cheaper than others. You can get remarkably far with that trick when there's another aisle to take. Here there's a wall at the end of the aisle.

The rules are simple. Each robot can wait or move one square horizontally or vertically per step. Two robots can't occupy the same square or swap places. They *can* follow one another into squares vacated on the same step. As soon as a robot arrives, it gets another destination. This is called *lifelong multi-agent path finding* (LMAPF). I'll count a trip every time a robot reaches its current destination.

The first planner, PIBT, lets a high-priority robot ask a neighbour to move out of its way. The neighbour can pass the request on. Now imagine you're three robots deep in a dead end and the one at the entrance wants to get past you. Who can you pass the request on to?

[Manit Agarwal's paper](https://github.com/manitistaken/evr-pibt/blob/11ae65001b9d30068162a7efb67ab4b5b35c61bf/paper.pdf) describes a way to route empty squares to where they're needed. The algorithm, EVR-PIBT, gives the robot that's waited longest for its destination a way to step aside. It reserves a route back to a junction, parks the leader off to one side and lets enough robots out for the leader to make progress. The leader can then return. Meanwhile, other robots can carry on using the rest of the map.

Count the empty squares in the first replay. There are ten, exactly the length of the dead end. If a robot at the entrance needs to reach the far wall, every robot ahead of it has to come out first. Even a single empty square in the wrong place can mean quite a bit of manoeuvring.

## Three ways to waste a step

I started with the [OpenSimWorks implementation](https://github.com/lbarasti/open-sim-works/tree/0288d7eb36f4b2075a698a3612e7dcace94011ab/examples/evr-pibt) of EVR-PIBT. Each model could build on the previous solution. They all kept the oldest request first. Here's what changed.

**Gemini Helium: why move one robot at a time?** Suppose three robots are queuing to get out, with the exit on the left. A dot is an empty square.

```text
              now       one step later
one moves     . A B C   A . B C
all follow    . A B C   A B C .
```

In both cases A gets out. In the second, the gap travels the whole length of the queue in one step. Helium also let robots fill gaps while the route to the junction was still clearing. On the five test maps that bought **1.73%** more trips. On 88 of the 300 runs it actually finished behind the original planner.

**GPT-6.3 Astra: why wait for a queue to form?** Say I need to travel six squares down a dead end. The next square is free, but there are only four empty squares ahead altogether. I can already tell that two robots need to come out. Astra starts making room now. It also lets the leader enter a parking spot on the step its occupant leaves, and return through a junction as the last robot clears it.

**Gemini 4 Neon: why finish the walk to the parking spot?** This is my favourite. The evacuation can succeed while the leader is still on its way to park. If enough robots have come out and the route back is clear, the leader can turn round. Neon also moves robots ahead of the leader while others close gaps behind it, prefers vacant parking spots when the alternatives can let the same number out, and gives back reserved squares as it goes.

There's a nice dependency here. The better you get at moving a whole queue in one go, the more interesting it becomes to check whether you still need to park.

## What did that buy us?

I ran each planner for 5,000 steps on each of 300 workloads. That's five maps (a dead end, two rooms, a chain of junctions, a comb and a T), three fleet sizes per map, two ways of assigning destinations and ten seeds. For any one workload the four planners got identical starts and lists of destinations.

| Planner | Trips per run | Change from EVR-PIBT | Steps per completed trip |
| --- | ---: | ---: | ---: |
| EVR-PIBT | 588.91 | — | 162.23 |
| Helium | 599.11 | +1.73% | 159.66 |
| Astra | 649.09 | +10.22% | 148.31 |
| Neon | 777.97 | +32.10% | 124.56 |

Neon finished 19.86% more trips than Astra overall. The gain was 23.53% with random destinations and 9.00% when the destinations were chosen to force traffic through bottlenecks. Every robot finished at least one trip. Every fleet finished a trip in the last 1,000 steps. That leaves room for a pretty long wait: even with Neon the longest outstanding request reached 1,702 steps.

Astra and Neon each had 12 minutes and up to 600 development simulations, including playbacks, on seeds 10–19. I froze each solution before running seeds 0–9. The maps were familiar and the earlier results were public. I'd read the table as a comparison of four successive versions of a program. It tells me very little about which model I'd pick if they all had to start from scratch.

## The corridor where more traffic meant fewer deliveries

Neon beat the original EVR-PIBT on 295 workloads. **All five losses came from the same group of ten.** Here's the layout.

{{< osw-replay src="/src/evr_corridors/shuttle.recording.json" tick="50" title="Fifteen robots sharing the single passage between two rooms" caption="Select Split Compare and watch EVR-PIBT. Pick a square halfway along the passage and count how often robots cross it in each direction. This replay uses ordinary destinations. For the stress test below I gave every robot the same two stops." >}}

The interactive examples use the two planners shipped with OpenSimWorks and its built-in task generator. The experimental planners and custom destination lists run separately in the [research code](https://github.com/lbarasti/open-sim-works/pull/226).

For the awkward case, put a stop at each end of the passage and have all 15 robots shuttle between them. There are two more empty squares than the minimum required for this map. With seed 0, EVR-PIBT completed **751** trips. Neon completed **608**.

I went back through the positions, drew an imaginary line across the middle of the passage and counted every crossing. I also checked where each robot was trying to go as it crossed.

| Seed 0 | Towards its stop | Away from its stop | Trips completed |
| --- | ---: | ---: | ---: |
| EVR-PIBT | 1,565 | 816 | 751 |
| Neon | 1,758 | 1,153 | 608 |

Neon squeezed in 193 extra crossings in the right direction. It also made **337 extra crossings in the wrong direction**. Subtract one from the other and you're within one trip of explaining the entire gap. A few robots start or finish partway through a trip.

Across all ten seeds in this group, Astra finished 7,726 trips, the original and Helium both finished 6,757, and Neon finished 6,534. Astra beat Neon nine times. Even Helium's exact tie with the original hides a difference: on seed 0 it took 2,609 crossings to deliver the same 751 trips that the original managed in 2,381.

Backing out can be essential, as we saw in the first replay. Here the same robots have to come straight back through the same bottleneck. The counts tell us where the extra travel went. To pin it on any one of Neon's changes I'd need to switch them off one at a time.

## What if we make the room bigger?

I kept the four planners fixed and tried six more setups. This time I picked distinct starting squares and sampled destinations uniformly from the walkable squares, excluding the robot's previous destination. I used ten new seeds (20–29), 200 cyclic destinations per robot and 5,000 steps per run. Each entry is the mean number of trips completed by the fleet.

| Room | Dead end | Robots | EVR-PIBT | Helium | Astra | Neon |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4×4 | 10 | 16 | 1,657 | 1,664 | 1,790 | 2,388 |
| 4×4 | 30 | 16 | 824 | 873 | 895 | 1,314 |
| 8×8 | 10 | 16 | 4,805 | 4,838 | 5,232 | 6,720 |
| 8×8 | 10 | 64 | 4,236 | 4,342 | 4,624 | 6,073 |
| 12×12 | 10 | 144 | 8,560 | 8,757 | 9,472 | 12,066 |
| 8×8 | None | 48 | 20,588 | 20,588 | 20,588 | 20,588 |

Three comparisons stood out to me.

* **A longer queue gives the planners more to work with.** Stretching the dead end from ten to thirty squares took Neon's advantage from 44% to 59%. Absolute throughput fell for everyone. Trips got longer and a much bigger share of the destinations ended up in the corridor.
* **Adding robots can cost you trips.** In the same 8×8 room with the same ten-square dead end, 16 robots beat 64 with every planner. With 64 robots we're back down to ten vacancies. The 144-robot result shows the improvement survives a larger fleet, though the room grew too. I haven't measured how much processor time it costs to plan a step.
* **Take away the corridor and the entire advantage disappears.** All four versions got exactly the same score on each of the ten open-room runs. Every edge in the room has a way round it. The evacuation code never has to take over.

{{< osw-replay src="/src/evr_corridors/square.recording.json" tick="100" title="An open eight-by-eight room with 48 robots" caption="Try following a robot that meets another head on. Here it can go round. The two built-in planners can still differ because they break priority ties differently. The four versions in the table all use EVR-PIBT's priority rules." >}}

If I had another 12 minutes to spend on this, I'd go back to the two rooms. I'd like to know how many crossings in the wrong direction I could save by letting one more robot through before reversing the flow. And I'd keep an eye on the robot waiting longest on the other side.

## Reproducing the numbers

The [experiment report](https://github.com/lbarasti/open-sim-works/blob/a4d5dd2a48cd390620ad6e9568256e5d426ed3b5/rfc/27-01-01-helium-evr.md#reproduce-all-four-planners) links to the original maps, the four planners and the paired results. The five hand-built grids and the EVR algorithm come from [Manit Agarwal's reference implementation](https://github.com/manitistaken/evr-pibt/tree/11ae65001b9d30068162a7efb67ab4b5b35c61bf). The grid layouts are available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

After running the four-way reproduction, save [this script](/src/evr_corridors/scale.mjs) alongside `four-way.json` and run `node scale.mjs` for the crossing counts and larger rooms. Here are [my per-run results](/src/evr_corridors/scale-results.json). The replay checks reject collisions, swaps, jumps and moves into walls. No finite set of replays can tell us whether every robot will eventually arrive on every map.
