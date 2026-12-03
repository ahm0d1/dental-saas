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
