// Unit checks for the hike seed fill. A mock sheet counts writes so a fill
// cannot go back to saving one cell at a time. The live sheet is not used.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const seed = require(join(root, "scripts/seed-hikes.cjs"));

const ORIGINAL = seed.ORIGINAL;
const FILL = seed.FILL;

function makeSheet({ header, rows }) {
  const state = {
    header: [...header],
    rows: rows.map((row) => [...row]),
    writes: { setHeaderRow: 0, saveUpdatedCells: 0, rowSave: 0, loadHeaderRow: 0, getRows: 0 },
    loadedHeader: null,
  };
  const sheet = {
    state,
    get headerValues() {
      return state.loadedHeader || state.header;
    },
    async loadHeaderRow() {
      state.writes.loadHeaderRow += 1;
      state.loadedHeader = [...state.header];
    },
    async setHeaderRow(next) {
      state.writes.setHeaderRow += 1;
      state.header = [...next];
      // Leave loadedHeader stale until loadHeaderRow, like a sheet read before the change.
    },
    async getRows() {
      state.writes.getRows += 1;
      const headerNow = state.loadedHeader || state.header;
      return state.rows.map((values, index) => ({
        rowNumber: index + 2,
        get(column) {
          const at = headerNow.indexOf(column);
          return at < 0 ? "" : values[at] || "";
        },
        set() {
          throw new Error("fill must not save one row at a time");
        },
        async save() {
          state.writes.rowSave += 1;
        },
      }));
    },
    async loadCells() {
      state.cells = state.rows.map((values) => {
        const copy = [...values];
        while (copy.length < state.header.length) copy.push("");
        return copy;
      });
    },
    getCell(rowIndex, columnIndex) {
      const dataIndex = rowIndex - 1;
      return {
        get value() {
          return state.cells[dataIndex][columnIndex] || "";
        },
        set value(next) {
          state.cells[dataIndex][columnIndex] = next;
          state.rows[dataIndex][columnIndex] = next;
        },
      };
    },
    async saveUpdatedCells() {
      state.writes.saveUpdatedCells += 1;
    },
  };
  return sheet;
}

function records() {
  return [
    { id: "hurricane-taylor-creek", driveMinutes: "35", lengthMiles: "5", trailheadLat: "37.46190", trailheadLon: "-113.19950" },
    { id: "slc-ensign", driveMinutes: "10", lengthMiles: "1.8", trailheadLat: "40.78000", trailheadLon: "-111.89000" },
  ];
}

let passed = 0;
function check(name, fn) {
  return Promise.resolve().then(fn).then(() => {
    passed += 1;
    console.log(`ok  ${name}`);
  });
}

await check("dry run writes nothing", async () => {
  const sheet = makeSheet({
    header: [...ORIGINAL, "permitType", "permitIds"],
    rows: [
      ["hurricane-taylor-creek", ...Array(20).fill("")],
      ["slc-ensign", ...Array(20).fill("")],
    ],
  });
  await seed.fillCells({ sheetsByTitle: { Hikes: sheet } }, records(), false);
  assert.equal(sheet.state.writes.setHeaderRow, 0);
  assert.equal(sheet.state.writes.saveUpdatedCells, 0);
  assert.equal(sheet.state.writes.rowSave, 0);
});

await check("fill writes the changed cells in one batch after reloading the header", async () => {
  const sheet = makeSheet({
    header: [...ORIGINAL, "permitType", "permitIds"],
    rows: [
      ["hurricane-taylor-creek", ...Array(20).fill("")],
      ["slc-ensign", ...Array(20).fill("")],
    ],
  });
  sheet.state.rows[1][0] = "slc-ensign";
  await seed.fillCells({ sheetsByTitle: { Hikes: sheet } }, records(), true);
  assert.equal(sheet.state.writes.setHeaderRow, 1);
  assert.equal(sheet.state.writes.saveUpdatedCells, 1);
  assert.equal(sheet.state.writes.rowSave, 0);
  assert.ok(sheet.state.writes.loadHeaderRow >= 2);
  assert.ok(sheet.state.writes.getRows >= 2);
  const drive = sheet.state.header.indexOf("driveMinutes");
  assert.equal(sheet.state.rows[0][drive], "35");
  assert.equal(sheet.state.rows[1][drive], "10");
  assert.equal(sheet.state.rows[0][sheet.state.header.indexOf("trailheadLat")], "37.46190");
});

await check("fill leaves a non-empty cell alone", async () => {
  const header = [...ORIGINAL, "permitType", "permitIds", ...FILL];
  const row = ["hurricane-taylor-creek", ...Array(header.length - 1).fill("")];
  row[header.indexOf("driveMinutes")] = "99";
  const sheet = makeSheet({ header, rows: [row] });
  await seed.fillCells({ sheetsByTitle: { Hikes: sheet } }, records(), true);
  assert.equal(sheet.state.rows[0][header.indexOf("driveMinutes")], "99");
  assert.equal(sheet.state.rows[0][header.indexOf("lengthMiles")], "5");
  assert.equal(sheet.state.writes.saveUpdatedCells, 1);
  assert.equal(sheet.state.writes.rowSave, 0);
});

await check("a wrong original header is refused before any write", async () => {
  const sheet = makeSheet({
    header: ["name", ...ORIGINAL.slice(1)],
    rows: [["hurricane-taylor-creek"]],
  });
  await assert.rejects(
    () => seed.fillCells({ sheetsByTitle: { Hikes: sheet } }, records(), true),
    /original columns/,
  );
  assert.equal(sheet.state.writes.setHeaderRow, 0);
  assert.equal(sheet.state.writes.saveUpdatedCells, 0);
});

console.log(`${passed} passed`);
