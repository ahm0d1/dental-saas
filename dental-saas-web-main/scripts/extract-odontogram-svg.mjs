import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const svgPath = path.join(__dirname, "../public/images/free-dental-chart.svg");
const outPath = path.join(__dirname, "../src/features/odontogram/config/extractedTeeth.json");

const svg = fs.readFileSync(svgPath, "utf8");

const MARKERS = [
  {
    transform: "",
    start: '<title>Odontogram</title><g transform="">',
    end: '<g transform="scale(-1, 1) translate(-409, 0)">',
  },
  {
    transform: "scale(-1, 1) translate(-409, 0)",
    start: '<g transform="scale(-1, 1) translate(-409, 0)">',
    end: '<g transform="scale(1, -1) translate(0, -694)">',
  },
  {
    transform: "scale(1, -1) translate(0, -694)",
    start: '<g transform="scale(1, -1) translate(0, -694)">',
    end: '<g transform="scale(-1, -1) translate(-409, -694)">',
  },
  {
    transform: "scale(-1, -1) translate(-409, -694)",
    start: '<g transform="scale(-1, -1) translate(-409, -694)">',
    end: "</svg>",
  },
];

function sliceQuadrant(start, end) {
  const i = svg.indexOf(start);
  const j = svg.indexOf(end, i + start.length);
  if (i === -1 || j === -1) return "";
  return svg.slice(i + start.length, j);
}

function parsePaths(inner) {
  const teeth = [];
  const re = /<g class="teeth-(\d{2})[^"]*"[^>]*>([\s\S]*?)<\/g>/g;
  let m;
  while ((m = re.exec(inner))) {
    const num = m[1];
    const chunk = m[2];
    const paths = [];
    const pre = /<path([^>]*)\/>|<path([^>]*)><\/path>/g;
    let pm;
    while ((pm = pre.exec(chunk))) {
      const attrs = pm[1] || pm[2];
      const get = (k) => {
        const mm = attrs.match(new RegExp(`${k}="([^"]*)"`));
        return mm ? mm[1] : undefined;
      };
      const d = get("d");
      if (!d) continue;
      paths.push({
        d,
        fill: get("fill"),
        stroke: get("stroke"),
        strokeWidth: get("stroke-width"),
        strokeLinecap: get("stroke-linecap"),
        strokeLinejoin: get("stroke-linejoin"),
      });
    }
    teeth.push({ number: num, paths });
  }
  return teeth;
}

function pathBBox(d) {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  let i = 0;
  let cmd = "M";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const add = (px, py) => {
    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  };

  const read = () => {
    const v = parseFloat(tokens[i++]);
    return Number.isFinite(v) ? v : 0;
  };

  const nextCmd = () => {
    if (i < tokens.length && /[a-zA-Z]/.test(tokens[i])) {
      cmd = tokens[i++];
    }
  };

  while (i < tokens.length) {
    nextCmd();
    switch (cmd) {
      case "M":
      case "m": {
        do {
          const nx = read();
          const ny = read();
          if (cmd === "m") {
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
          }
          startX = x;
          startY = y;
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "L":
      case "l": {
        do {
          const nx = read();
          const ny = read();
          if (cmd === "l") {
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
          }
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "H":
      case "h": {
        do {
          const nx = read();
          x = cmd === "h" ? x + nx : nx;
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "V":
      case "v": {
        do {
          const ny = read();
          y = cmd === "v" ? y + ny : ny;
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "C":
      case "c": {
        do {
          const x1 = read();
          const y1 = read();
          const x2 = read();
          const y2 = read();
          const nx = read();
          const ny = read();
          if (cmd === "c") {
            add(x + x1, y + y1);
            add(x + x2, y + y2);
            x += nx;
            y += ny;
          } else {
            add(x1, y1);
            add(x2, y2);
            x = nx;
            y = ny;
          }
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "S":
      case "s": {
        do {
          const x2 = read();
          const y2 = read();
          const nx = read();
          const ny = read();
          if (cmd === "s") {
            add(x + x2, y + y2);
            x += nx;
            y += ny;
          } else {
            add(x2, y2);
            x = nx;
            y = ny;
          }
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "Q":
      case "q": {
        do {
          const x1 = read();
          const y1 = read();
          const nx = read();
          const ny = read();
          if (cmd === "q") {
            add(x + x1, y + y1);
            x += nx;
            y += ny;
          } else {
            add(x1, y1);
            x = nx;
            y = ny;
          }
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "T":
      case "t": {
        do {
          const nx = read();
          const ny = read();
          if (cmd === "t") {
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
          }
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "A":
      case "a": {
        do {
          read();
          read();
          read();
          read();
          read();
          const nx = read();
          const ny = read();
          if (cmd === "a") {
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
          }
          add(x, y);
          nextCmd();
        } while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i]));
        break;
      }
      case "Z":
      case "z":
        x = startX;
        y = startY;
        break;
      default:
        i = tokens.length;
        break;
    }
  }

  if (!Number.isFinite(minX)) return { cx: 0, cy: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    minX,
    minY,
    maxX,
    maxY,
  };
}

function bboxFromPaths(paths) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of paths) {
    if (!p.d) continue;
    const b = pathBBox(p.d);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  if (!Number.isFinite(minX)) return { cx: 0, cy: 0 };
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function applyTransform(x, y, t) {
  if (!t) return { x, y };
  if (t.includes("scale(-1, 1)")) return { x: -x + 409, y };
  if (t.includes("scale(1, -1)")) return { x, y: -y + 694 };
  if (t.includes("scale(-1, -1)")) return { x: -x + 409, y: -y + 694 };
  return { x, y };
}

const VIEW_CX = 204.5;
const VIEW_CY = 347;
const all = [];

for (const q of MARKERS) {
  const inner = sliceQuadrant(q.start, q.end);
  const teeth = parsePaths(inner);
  for (const t of teeth) {
    const b = bboxFromPaths(t.paths);
    const global = applyTransform(b.cx, b.cy, q.transform);
    const dx = global.x - VIEW_CX;
    const dy = global.y - VIEW_CY;
    const len = Math.hypot(dx, dy) || 1;
    // Slight pull toward chart center so FDI numbers sit on the crown, not outside the arch.
    const labelPull = -5;
    all.push({
      number: t.number,
      quadrantTransform: q.transform,
      paths: t.paths,
      labelX: Math.round((global.x + (dx / len) * labelPull) * 10) / 10,
      labelY: Math.round((global.y + (dy / len) * labelPull) * 10) / 10,
    });
  }
}

all.sort((a, b) => Number(a.number) - Number(b.number));

if (all.length !== 32) {
  console.error("Expected 32 teeth, got", all.length);
  process.exit(1);
}

fs.writeFileSync(
  outPath,
  JSON.stringify({ viewBox: { width: 409, height: 694 }, teeth: all })
);
console.log("Wrote", outPath, "teeth:", all.map((t) => t.number).join(","));

// Primary teeth (FDI 51–85) reuse permanent shapes. 51–53 copy 11–13.
// 54 and 55 copy the first permanent molar (16); 54 is slightly smaller.
// Paths stay in the unmirrored source space and use the same quadrant mirrors.
const primaryOutPath = path.join(__dirname, "../src/features/odontogram/config/extractedPrimaryTeeth.json");
const PRIMARY_SCALE = 0.78;
const PRIMARY_FIRST_MOLAR_EXTRA = 0.88;
const DONOR_BY_POSITION = { 1: "11", 2: "12", 3: "13", 4: "16", 5: "16" };

function formatCoord(n) {
  const rounded = Math.round(n * 1000) / 1000;
  if (Object.is(rounded, -0)) return "0";
  return String(rounded);
}

function pathTokens(d) {
  return d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
}

/** Uniform scale about the donor center, then move that center onto the target. */
function mapPoint(x, y, donor, target, scale) {
  return {
    x: target.x + (x - donor.x) * scale,
    y: target.y + (y - donor.y) * scale,
  };
}

function transformPathData(d, donor, target, scale) {
  const tokens = pathTokens(d);
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  const parts = [];
  const read = () => {
    const value = parseFloat(tokens[i++]);
    if (!Number.isFinite(value)) throw new Error("Bad path number");
    return value;
  };
  const hasNum = () => i < tokens.length && !/[a-zA-Z]/.test(tokens[i]);
  const emit = (letter, nums) => parts.push(letter + nums.map(formatCoord).join(" "));
  const abs = (px, py) => mapPoint(px, py, donor, target, scale);

  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd) {
      case "M":
      case "m": {
        let first = true;
        while (hasNum()) {
          const nx = read();
          const ny = read();
          if (rel) {
            x += nx;
            y += ny;
            emit(first ? "m" : "l", [nx * scale, ny * scale]);
          } else {
            x = nx;
            y = ny;
            const point = abs(x, y);
            emit(first ? "M" : "L", [point.x, point.y]);
          }
          if (first) {
            startX = x;
            startY = y;
          }
          first = false;
        }
        break;
      }
      case "L":
      case "l": {
        while (hasNum()) {
          const nx = read();
          const ny = read();
          if (rel) {
            emit("l", [nx * scale, ny * scale]);
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
            const point = abs(x, y);
            emit("L", [point.x, point.y]);
          }
        }
        break;
      }
      case "H":
      case "h": {
        while (hasNum()) {
          const nx = read();
          if (rel) {
            emit("h", [nx * scale]);
            x += nx;
          } else {
            x = nx;
            const point = abs(x, y);
            emit("L", [point.x, point.y]);
          }
        }
        break;
      }
      case "V":
      case "v": {
        while (hasNum()) {
          const ny = read();
          if (rel) {
            emit("v", [ny * scale]);
            y += ny;
          } else {
            y = ny;
            const point = abs(x, y);
            emit("L", [point.x, point.y]);
          }
        }
        break;
      }
      case "C":
      case "c": {
        while (hasNum()) {
          const x1 = read();
          const y1 = read();
          const x2 = read();
          const y2 = read();
          const nx = read();
          const ny = read();
          if (rel) {
            emit("c", [x1 * scale, y1 * scale, x2 * scale, y2 * scale, nx * scale, ny * scale]);
            x += nx;
            y += ny;
          } else {
            const p1 = abs(x1, y1);
            const p2 = abs(x2, y2);
            const point = abs(nx, ny);
            emit("C", [p1.x, p1.y, p2.x, p2.y, point.x, point.y]);
            x = nx;
            y = ny;
          }
        }
        break;
      }
      case "S":
      case "s": {
        while (hasNum()) {
          const x2 = read();
          const y2 = read();
          const nx = read();
          const ny = read();
          if (rel) {
            emit("s", [x2 * scale, y2 * scale, nx * scale, ny * scale]);
            x += nx;
            y += ny;
          } else {
            const p2 = abs(x2, y2);
            const point = abs(nx, ny);
            emit("S", [p2.x, p2.y, point.x, point.y]);
            x = nx;
            y = ny;
          }
        }
        break;
      }
      case "Q":
      case "q": {
        while (hasNum()) {
          const x1 = read();
          const y1 = read();
          const nx = read();
          const ny = read();
          if (rel) {
            emit("q", [x1 * scale, y1 * scale, nx * scale, ny * scale]);
            x += nx;
            y += ny;
          } else {
            const p1 = abs(x1, y1);
            const point = abs(nx, ny);
            emit("Q", [p1.x, p1.y, point.x, point.y]);
            x = nx;
            y = ny;
          }
        }
        break;
      }
      case "T":
      case "t": {
        while (hasNum()) {
          const nx = read();
          const ny = read();
          if (rel) {
            emit("t", [nx * scale, ny * scale]);
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
            const point = abs(x, y);
            emit("T", [point.x, point.y]);
          }
        }
        break;
      }
      case "A":
      case "a": {
        while (hasNum()) {
          const rx = read();
          const ry = read();
          const rotation = read();
          const large = read();
          const sweep = read();
          const nx = read();
          const ny = read();
          if (rel) {
            emit("a", [Math.abs(rx * scale), Math.abs(ry * scale), rotation, large, sweep, nx * scale, ny * scale]);
            x += nx;
            y += ny;
          } else {
            const point = abs(nx, ny);
            emit("A", [Math.abs(rx * scale), Math.abs(ry * scale), rotation, large, sweep, point.x, point.y]);
            x = nx;
            y = ny;
          }
        }
        break;
      }
      case "Z":
      case "z":
        parts.push("Z");
        x = startX;
        y = startY;
        break;
      default:
        throw new Error(`Unsupported path command ${cmd}`);
    }
  }
  return parts.join("");
}

function pathBounds(d) {
  const tokens = pathTokens(d);
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (px, py) => {
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  };
  const read = () => parseFloat(tokens[i++]);
  const hasNum = () => i < tokens.length && !/[a-zA-Z]/.test(tokens[i]);

  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd) {
      case "M":
      case "m":
      case "L":
      case "l":
      case "T":
      case "t": {
        while (hasNum()) {
          const nx = read();
          const ny = read();
          if (rel) {
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
          }
          if (cmd === "M" || cmd === "m") {
            startX = x;
            startY = y;
            cmd = rel ? "l" : "L";
          }
          add(x, y);
        }
        break;
      }
      case "H":
      case "h": {
        while (hasNum()) {
          const nx = read();
          x = rel ? x + nx : nx;
          add(x, y);
        }
        break;
      }
      case "V":
      case "v": {
        while (hasNum()) {
          const ny = read();
          y = rel ? y + ny : ny;
          add(x, y);
        }
        break;
      }
      case "C":
      case "c": {
        while (hasNum()) {
          const x1 = read();
          const y1 = read();
          const x2 = read();
          const y2 = read();
          const nx = read();
          const ny = read();
          if (rel) {
            add(x + x1, y + y1);
            add(x + x2, y + y2);
            x += nx;
            y += ny;
          } else {
            add(x1, y1);
            add(x2, y2);
            x = nx;
            y = ny;
          }
          add(x, y);
        }
        break;
      }
      case "S":
      case "s":
      case "Q":
      case "q": {
        while (hasNum()) {
          const x1 = read();
          const y1 = read();
          const nx = read();
          const ny = read();
          if (rel) {
            add(x + x1, y + y1);
            x += nx;
            y += ny;
          } else {
            add(x1, y1);
            x = nx;
            y = ny;
          }
          add(x, y);
        }
        break;
      }
      case "A":
      case "a": {
        while (hasNum()) {
          read();
          read();
          read();
          read();
          read();
          const nx = read();
          const ny = read();
          if (rel) {
            x += nx;
            y += ny;
          } else {
            x = nx;
            y = ny;
          }
          add(x, y);
        }
        break;
      }
      case "Z":
      case "z":
        x = startX;
        y = startY;
        break;
      default:
        throw new Error(`Unsupported path command ${cmd}`);
    }
  }
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function boundsFromPaths(paths) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const path of paths) {
    const bounds = pathBounds(path.d);
    minX = Math.min(minX, bounds.minX);
    minY = Math.min(minY, bounds.minY);
    maxX = Math.max(maxX, bounds.maxX);
    maxY = Math.max(maxY, bounds.maxY);
  }
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function globalAabb(bounds, transform) {
  const corners = [
    [bounds.minX, bounds.minY],
    [bounds.maxX, bounds.minY],
    [bounds.minX, bounds.maxY],
    [bounds.maxX, bounds.maxY],
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of corners) {
    const global = applyTransform(px, py, transform);
    minX = Math.min(minX, global.x);
    maxX = Math.max(maxX, global.x);
    minY = Math.min(minY, global.y);
    maxY = Math.max(maxY, global.y);
  }
  return { minX, minY, maxX, maxY };
}

function boxesOverlap(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

/** Five centers spread along the permanent quadrant, then pulled inward. */
function smallerArchSlots(points) {
  const lengths = [];
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const length = Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
    lengths.push(length);
    total += length;
  }
  const slots = [];
  for (let tooth = 0; tooth < 5; tooth += 1) {
    const distance = ((tooth + 0.5) / 5) * total;
    let walked = 0;
    let point = points[0];
    for (let segment = 0; segment < lengths.length; segment += 1) {
      if (walked + lengths[segment] >= distance || segment === lengths.length - 1) {
        const t = lengths[segment] === 0 ? 0 : (distance - walked) / lengths[segment];
        const clamped = Math.min(1, Math.max(0, t));
        point = {
          x: points[segment].x + (points[segment + 1].x - points[segment].x) * clamped,
          y: points[segment].y + (points[segment + 1].y - points[segment].y) * clamped,
        };
        break;
      }
      walked += lengths[segment];
    }
    slots.push({
      x: VIEW_CX + (point.x - VIEW_CX) * 0.9,
      y: VIEW_CY + (point.y - VIEW_CY) * 0.9,
    });
  }
  return slots;
}

const permanentByNumber = Object.fromEntries(all.map((tooth) => [tooth.number, tooth]));

function permanentGlobalCenter(number) {
  const tooth = permanentByNumber[number];
  const bounds = boundsFromPaths(tooth.paths);
  return applyTransform(bounds.cx, bounds.cy, tooth.quadrantTransform);
}

const upperRightSlots = smallerArchSlots(
  ["11", "12", "13", "14", "15", "16", "17", "18"].map(permanentGlobalCenter)
);
const mirrorX = (point) => ({ x: 409 - point.x, y: point.y });
const mirrorY = (point) => ({ x: point.x, y: 694 - point.y });

const primaryLayout = [
  [["51", "52", "53", "54", "55"], upperRightSlots, permanentByNumber["11"].quadrantTransform],
  [["61", "62", "63", "64", "65"], upperRightSlots.map(mirrorX), permanentByNumber["21"].quadrantTransform],
  [["81", "82", "83", "84", "85"], upperRightSlots.map(mirrorY), permanentByNumber["41"].quadrantTransform],
  [["71", "72", "73", "74", "75"], upperRightSlots.map((point) => mirrorX(mirrorY(point))), permanentByNumber["31"].quadrantTransform],
];

const primaryTeeth = [];
for (const [numbers, slots, transform] of primaryLayout) {
  numbers.forEach((number, index) => {
    const position = index + 1;
    const donor = permanentByNumber[DONOR_BY_POSITION[position]];
    const donorBounds = boundsFromPaths(donor.paths);
    const scale = position === 4 ? PRIMARY_SCALE * PRIMARY_FIRST_MOLAR_EXTRA : PRIMARY_SCALE;
    const globalTarget = slots[index];
    const sourceTarget = applyTransform(globalTarget.x, globalTarget.y, transform);
    const donorCenter = { x: donorBounds.cx, y: donorBounds.cy };
    const paths = donor.paths.map((path) => ({
      ...path,
      d: transformPathData(path.d, donorCenter, sourceTarget, scale),
    }));
    const placed = boundsFromPaths(paths);
    const drift = Math.hypot(placed.cx - sourceTarget.x, placed.cy - sourceTarget.y);
    if (drift > 1.5) {
      console.error(number, "center drift", drift);
      process.exit(1);
    }
    const dx = globalTarget.x - VIEW_CX;
    const dy = globalTarget.y - VIEW_CY;
    const len = Math.hypot(dx, dy) || 1;
    const labelPull = -5;
    primaryTeeth.push({
      number,
      quadrantTransform: transform,
      paths,
      labelX: Math.round((globalTarget.x + (dx / len) * labelPull) * 10) / 10,
      labelY: Math.round((globalTarget.y + (dy / len) * labelPull) * 10) / 10,
    });
  });
}

primaryTeeth.sort((a, b) => Number(a.number) - Number(b.number));
if (primaryTeeth.length !== 20) {
  console.error("Expected 20 primary teeth, got", primaryTeeth.length);
  process.exit(1);
}

const placedBoxes = primaryTeeth.map((tooth) => ({
  number: tooth.number,
  box: globalAabb(boundsFromPaths(tooth.paths), tooth.quadrantTransform),
}));
let overlapCount = 0;
for (let i = 0; i < placedBoxes.length; i += 1) {
  for (let j = i + 1; j < placedBoxes.length; j += 1) {
    if (boxesOverlap(placedBoxes[i].box, placedBoxes[j].box)) {
      const a = placedBoxes[i].box;
      const b = placedBoxes[j].box;
      const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const overlapY = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
      console.error(
        "Primary teeth overlap",
        placedBoxes[i].number,
        placedBoxes[j].number,
        "x",
        overlapX.toFixed(1),
        "y",
        overlapY.toFixed(1),
        "aw",
        (a.maxX - a.minX).toFixed(1),
        "ah",
        (a.maxY - a.minY).toFixed(1)
      );
      overlapCount += 1;
    }
  }
}
if (overlapCount > 0) process.exit(1);

fs.writeFileSync(
  primaryOutPath,
  JSON.stringify({ viewBox: { width: 409, height: 694 }, teeth: primaryTeeth })
);
console.log("Wrote", primaryOutPath, "teeth:", primaryTeeth.map((tooth) => tooth.number).join(","));
