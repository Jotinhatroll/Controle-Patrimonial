import {
  Building2,
  Boxes,
  Drill,
  HardHat,
  Ruler,
  Hammer,
  Cog,
  Package,
  Wrench,
} from "lucide-react";
import { categories as categoryNames } from "../lib/inventory.js";
import boxes from "../art/boxes.svg";
import hat from "../art/hat.svg";
import warehouse from "../art/warehouse.svg";
import tools from "../art/tools.svg";
export const pictures = [boxes, warehouse, hat, tools];

const groups = [Wrench, Drill, Cog, HardHat, Building2, Ruler, Boxes];
export function GroupIcon({ group, site = false }) {
  const idx = categoryNames.indexOf(group);
  const Symbol = site ? Building2 : (groups[idx] ?? Package);
  return (
    <span className={"group-icon color-" + (site ? 0 : idx)}>
      <Symbol size={20} />
    </span>
  );
}

// Small inline tool drawings keep recognizable products easy to scan offline.
export function ArtworkDefs() {
  return (
    <svg className="defs" aria-hidden="true">
      <defs>
        <linearGradient id="iron">
          <stop stopColor="#273145" />
          <stop offset=".38" stopColor="#858d98" />
          <stop offset=".65" stopColor="#454e5a" />
          <stop offset="1" stopColor="#171e2c" />
        </linearGradient>
        <linearGradient id="steel">
          <stop stopColor="#45484b" />
          <stop offset=".45" stopColor="#d8d9d7" />
          <stop offset=".8" stopColor="#91979d" />
          <stop offset="1" stopColor="#484d56" />
        </linearGradient>
        <linearGradient id="red">
          <stop stopColor="#ae2500" />
          <stop offset=".4" stopColor="#ff853b" />
          <stop offset=".7" stopColor="#f75405" />
          <stop offset="1" stopColor="#c02f03" />
        </linearGradient>
        <linearGradient id="blue">
          <stop stopColor="#004284" />
          <stop offset=".48" stopColor="#1789e7" />
          <stop offset="1" stopColor="#003a74" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function ProductIcon({ name, group }) {
  const crowbar = name.startsWith("Alavanca") || name === "Pé de cabra";
  const pliers = name.startsWith("Alicate") || name === "Torquês";
  const light = name.includes("redonda");
  const crimp = name.includes("crimpador") || name.includes("hidráulico");
  const Generic = groups[categoryNames.indexOf(group)] ?? Hammer;
  if (name.startsWith("Passa fio"))
    return (
      <span className="thumb">
        <svg viewBox="0 0 44 44" width="36" height="36" aria-hidden="true">
          <g transform="rotate(-30 22 22)" fill="none">
            {[0, 2, 4, 6].map((offset) => (
              <g key={offset}>
                <ellipse
                  cx="21"
                  cy={19 + offset}
                  rx="16"
                  ry="12"
                  stroke="#a24606"
                  strokeWidth="3"
                />
                <ellipse
                  cx="21"
                  cy={18.5 + offset}
                  rx="16"
                  ry="12"
                  stroke="#ffaf21"
                  strokeWidth="1.7"
                />
              </g>
            ))}
            <path
              d="M9 33Q19 42 35 31L41 27"
              stroke="#e78c04"
              strokeWidth="2.5"
            />
            <path
              d="M7 11L11 20M32 24L36 33"
              stroke="#263a52"
              strokeWidth="5"
            />
            <path d="M36 31L42 26" stroke="url(#steel)" strokeWidth="3.5" />
          </g>
        </svg>
      </span>
    );
  if (/^Torno.morsa/.test(name))
    return (
      <span className="thumb">
        <svg viewBox="0 0 44 44" width="36" height="36" aria-hidden="true">
          <path d="M10 34l18-4 9 4-2 4-15 3-10-3Z" fill="#1d3048" />
          <path
            d="M12 32l6-3V17l-5-3v-4l13-4 5 5v14l4 6-13 5Z"
            fill="url(#blue)"
          />
          <path d="M20 20l11-7v12l-9 6Z" fill="#0a4481" />
          <path d="M4 16l12-5 6 4-1 8 9-4v5l-17 8-7-5Z" fill="url(#blue)" />
          <path
            d="M3 14l12-5 7 4-12 5ZM15 7l9-4 9 5-10 4Z"
            fill="url(#steel)"
            stroke="#374860"
            strokeWidth=".7"
          />
          <path d="M5 28l8-4" stroke="#384857" strokeWidth="6" />
          <path
            d="M3 21l6 15"
            stroke="url(#steel)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  if (!crowbar && !pliers)
    return (
      <span className="thumb generic">
        <Generic size={18} />
      </span>
    );
  return (
    <span className="thumb">
      <svg viewBox="0 0 44 44" width="36" height="36" aria-hidden="true">
        {crowbar ? (
          <g transform="rotate(45 22 22)">
            <path
              d="M19.5 1.5 21-2h2.5l1.3 3.5v36l1.2 5.7-7.9.1 1.4-5.8Z"
              fill="url(#iron)"
            />
            <path
              d="M19.5 3h5.3v32h-5.3z"
              fill={light ? "url(#steel)" : "url(#iron)"}
            />
            <path
              d="M19.5 5h5.3v7h-5.3Z"
              fill={light ? "#f86c20" : "#141925"}
            />
            <path d="M19.5 6.2h5.3v1h-5.3Z" fill="#eeb950" />
            <path d="M19.2 40h6.1l.8 3.7h-8Z" fill="url(#steel)" />
          </g>
        ) : (
          <g transform="rotate(37 22 22)">
            <path
              d="M12 42Q10 29 19 15h6q10 15 7 27"
              fill="none"
              stroke="#20242b"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M11.8 41Q10 32 16.5 21M32.5 41Q34 31 27 21"
              fill="none"
              stroke={crimp ? "#082441" : "#1f2325"}
              strokeWidth="6.5"
              strokeLinecap="round"
            />
            <path
              d="M11.8 41Q10 32 16.5 21M32.5 41Q34 31 27 21"
              fill="none"
              stroke={crimp ? "#1479cb" : "#f65a0b"}
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              d="M12 39q-1-6 2-11m19 11q0-7-2-11"
              fill="none"
              stroke="#292c32"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {crimp ? (
              <>
                <path d="M11 3h22v10l-5 6H16l-5-6Z" fill="#212933" />
                <path d="M14 4h16v5H14z" fill="#77818f" />
                <path d="M16 5h12v3H16z" fill="#0b1522" />
                <circle cx="17" cy="14" r="1.8" fill="#b6bdc5" />
                <circle cx="27" cy="14" r="1.8" fill="#b6bdc5" />
              </>
            ) : (
              <>
                <path
                  d="M18 0h3l1 10 1-10h3l2 13-2 5h-8l-2-5Z"
                  fill="url(#steel)"
                  stroke="#494e55"
                  strokeWidth=".9"
                />
                <circle
                  cx="22"
                  cy="14"
                  r="3.4"
                  fill="#7c838c"
                  stroke="#46494e"
                />
                <path d="M21 13h2v2h-2Z" fill="#d0d3d5" />
              </>
            )}
          </g>
        )}
      </svg>
    </span>
  );
}
