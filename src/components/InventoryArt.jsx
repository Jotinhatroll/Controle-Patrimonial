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

export function Logo() {
  return (
    <svg
      width="35"
      height="37"
      viewBox="0 0 36 38"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M16.4 1.4a3.3 3.3 0 0 1 3.2 0l14.7 8.2L18 18.7 1.7 9.6z"
        fill="#4285ff"
      />
      <path
        d="M1.7 12.9 16.5 21v15.9L3.3 29.5a3.1 3.1 0 0 1-1.6-2.8Z"
        fill="#155ae6"
      />
      <path d="M34.3 12.9 19.5 21v6.6l14.8-8.3Z" fill="#123ba5" />
      <path
        d="M34.3 22.3 19.5 30.6v6.3l13.2-7.4a3.1 3.1 0 0 0 1.6-2.8Z"
        fill="#2368f3"
      />
    </svg>
  );
}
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
