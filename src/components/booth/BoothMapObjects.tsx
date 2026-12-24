import type { CSSProperties } from "react";
import { LAYOUT_ITEM_TYPES, type BoothLayoutItem } from "@/lib/booth-layout";

/** Placement and colours of a stage, LED, column, door or table on a 2D booth map. */
export function mapObjectStyle(item: BoothLayoutItem): CSSProperties {
  const type = LAYOUT_ITEM_TYPES[item.type];
  return {
    left: `${item.x}%`,
    top: `${item.y}%`,
    width: `${item.width}%`,
    height: `${item.height}%`,
    transform: `rotate(${item.rotation}deg)`,
    background: type.background,
    border: `1px solid ${type.border}`,
    // The LED's bright edge is the side the audience sees.
    ...(item.type === "led" ? { borderBottomWidth: 3 } : {}),
    color: type.color,
  };
}

export function mapObjectText(item: BoothLayoutItem) {
  return item.label || (item.type === "column" ? "" : LAYOUT_ITEM_TYPES[item.type].name);
}

/** Read-only objects under the booths (shared map, result overlay). */
export function BoothMapObjects({ items }: { items: BoothLayoutItem[] }) {
  return items.map((item) => (
    <div key={item.id} className="pointer-events-none absolute z-[5] grid select-none place-items-center text-[clamp(6px,.75vw,11px)] font-bold leading-none" style={mapObjectStyle(item)}>
      <span className="whitespace-nowrap">{mapObjectText(item)}</span>
    </div>
  ));
}
