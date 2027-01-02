// Run at the root of the unpacked four-way archive after reproduce-neon.sh.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import {
	buildIsolatedSimulatorCopy,
	assertLegalJointMoves,
} from "./astra-hook.mjs";
import { createAstraStrategy } from "./frozen.mjs";
import { createNeonStrategy } from "./neon.mjs";
const source = readFileSync(
	"examples/evr-pibt/helium-pipe-experiment.mjs",
	"utf8",
);
// Import just the archived Helium planner, omitting the CLI entry point.
const planner = source.slice(
	source.indexOf("function search("),
	source.indexOf("function buildIsolatedSimulatorCopy("),
);
const { createPipeStrategy } = await import(
	"data:text/javascript," +
		encodeURIComponent(planner + "\nexport {createPipeStrategy}")
);
const work = buildIsolatedSimulatorCopy();
try {
	const { buildGridMap, gridEdgeCount, simulateLmapfPlayback } = await import(
		work + "/dist/index.js"
	);
	const results = [];
	function trial(id, layout, missions, seed, ref) {
		const map = buildGridMap(layout),
			n = missions.length;

		const row = { id, n, seed };
		for (const [key, make] of Object.entries({
			stock: null,
			helium: createPipeStrategy,
			astra: createAstraStrategy,
			neon: createNeonStrategy,
		})) {
			const strategy = make?.();
			let rounds = 0,
				active = 0;
			if (strategy) {
				const step = strategy.stepEvr;
				strategy.stepEvr = (ctx, prev) => {
					const r = step(ctx, prev);
					if (!prev && r.round) rounds++;
					if (r.claims) active++;
					return r;
				};
			}
			const f = simulateLmapfPlayback({
				layout,
				planner: "evr-pibt",
				plannerStrategy: strategy,
				numAgents: n,
				seed,
				missions,
				timesteps: 5000,
				reportProgress: true,
				recordGoals: true,
				weights: Array(map.freeCells.length + gridEdgeCount(map)).fill(1),
			});
			assertLegalJointMoves(map, f, id);
			if (ref) assert.equal(f.goalsCompleted, ref[key].goalsCompleted);
			row[key] = {
				goals: f.goalsCompleted,
				...f.progress,
				...(strategy ? { rounds, active } : {}),
			};
			if (ref) {
				let away = 0,
					crossings = 0;
				for (let i = 0; i < 5000 * n; i++) {
					const a = f.positions[i],
						b = f.positions[i + n];
					if (!((a === 20 && b === 21) || (a === 21 && b === 20))) continue;
					crossings++;
					assert.ok([16, 25].includes(f.goals[i]));
					if ((b - a) * (f.goals[i] - a) < 0) away++;
				}
				Object.assign(row[key], { crossings, away });
			}
		}
		results.push(row);
		console.log(
			id,
			seed,
			...Object.values(row)
				.slice(3)
				.map((x) => x.goals),
		);
	}
	const inputs = readFileSync("test.jsonl", "utf8")
		.trim()
		.split("\n")
		.map(JSON.parse)
		.filter((x) => x.offset >= 0);
	const refs = JSON.parse(readFileSync("four-way.json"));
	for (const [i, x] of inputs.entries()) {
		if (
			x.name === "two_rooms_corridor" &&
			x.offset === 2 &&
			x.stream === "adversarial"
		)
			trial("shuttle", x.layout, x.missions, x.seed, refs[i]);
	}
	for (const [side, len, count] of [
		[4, 10, 16],
		[4, 30, 16],
		[8, 10, 16],
		[8, 10, 64],
		[12, 10, 144],
		[8, 0, 48],
	]) {
		const layout = Array.from(
			{ length: side },
			(_, i) => ".".repeat(side) + (i === side / 2 ? "." : "@").repeat(len),
		);
		const cells = Array.from(layout.join(""), (c, i) =>
			c === "." ? i : -1,
		).filter((x) => x >= 0);
		for (let seed = 20; seed < 30; seed++) {
			let state = seed;
			function pick(k) {
				state = (Math.imul(1664525, state) + 1013904223) >>> 0;
				return Math.floor((state / 4294967296) * k);
			}
			const pool = [...cells];
			const missions = Array.from({ length: count }, () => {
				const m = pool.splice(pick(pool.length), 1);
				while (m.length <= 200) {
					const c = cells[pick(cells.length)];
					if (c !== m.at(-1) && !(m.length === 200 && c === m[1])) m.push(c);
				}
				return m;
			});
			trial(`room-${side}-${len}-${count}`, layout, missions, seed);
		}
	}
	writeFileSync("scale-results.json", JSON.stringify(results));
} finally {
	rmSync(work, { recursive: true, force: true });
}
