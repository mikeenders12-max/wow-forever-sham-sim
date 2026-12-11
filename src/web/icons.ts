/**
 * Icons aus dem Sprite web/icons.jpg (erzeugt von tools/build-icons.py, Bilder aus dem WoW-Client-UI-Archiv).
 * Das Sprite wird beim Build als CSS-Variable --icons in die Seite eingebettet.
 */
import data from '../data/icons.json' with { type: 'json' };

const D = data as { size: number; cols: number; icons: Record<string, number>; items: Record<string, number> };
const ROWS = Math.ceil(Object.keys(D.icons).length / D.cols);

function sprite(idx: number | undefined, px: number, title = ''): string {
  const t = title ? ` title="${title.replace(/"/g, '&quot;')}"` : '';
  if (idx === undefined) return `<i class="ic none" style="width:${px}px;height:${px}px"${t}></i>`;
  const col = idx % D.cols;
  const row = Math.floor(idx / D.cols);
  return `<i class="ic" style="width:${px}px;height:${px}px;background-size:${D.cols * px}px ${ROWS * px}px;background-position:-${col * px}px -${row * px}px"${t}></i>`;
}

/** Icon nach Dateiname (z. B. ability_shaman_stormstrike). */
export function iconByName(name: string, px = 36, title = ''): string {
  return sprite(D.icons[name.toLowerCase()], px, title);
}

/** Icon eines Items (nur Items aus der Lootdatenbank). */
export function iconByItem(itemId: number | string | undefined, px = 24, title = ''): string {
  return sprite(itemId === undefined ? undefined : D.items[String(itemId)], px, title);
}

export const wowheadItem = (id: number | string) => `https://www.wowhead.com/forever/item=${id}`;
