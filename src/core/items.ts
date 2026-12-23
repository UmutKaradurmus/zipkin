/** The catalogue of things lost in the bay. Names and museum notes live with the UI strings. */
export type Group = 'amphora' | 'ancient' | 'sponger' | 'steamer' | 'plane' | 'legend';

export interface Kind {
  id: string;
  group: Group;
  value: number;
  /** Slots it takes in the net, and how much it slows the diver. */
  weight: 1 | 2 | 3;
}

const k = (id: string, group: Group, value: number, weight: 1 | 2 | 3): Kind => ({ id, group, value, weight });

export const KINDS: readonly Kind[] = [
  k('rhodian', 'amphora', 70, 2),
  k('knidian', 'amphora', 75, 2),
  k('koan', 'amphora', 80, 2),
  k('chian', 'amphora', 85, 2),
  k('thasian', 'amphora', 85, 2),
  k('samian', 'amphora', 90, 2),
  k('lamp', 'ancient', 45, 1),
  k('cup', 'ancient', 55, 1),
  k('coins', 'ancient', 120, 1),
  k('glass', 'ancient', 95, 1),
  k('stock', 'ancient', 150, 3),
  k('arm', 'ancient', 170, 2),
  k('marble', 'ancient', 190, 3),
  k('stone', 'sponger', 40, 2),
  k('sponge', 'sponger', 35, 1),
  k('knife', 'sponger', 50, 1),
  k('helmet', 'sponger', 160, 3),
  k('bell', 'steamer', 180, 3),
  k('porthole', 'steamer', 110, 2),
  k('plate', 'steamer', 65, 1),
  k('watch', 'steamer', 130, 1),
  k('spyglass', 'steamer', 115, 1),
  k('compass', 'steamer', 140, 1),
  k('propeller', 'plane', 200, 3),
  k('goggles', 'plane', 100, 1),
  k('radio', 'plane', 150, 2),
  k('youth', 'legend', 700, 3),
  k('wreath', 'legend', 650, 1),
  k('gear', 'legend', 750, 2),
  k('ram', 'legend', 720, 3),
];

export const kindIndex = (id: string): number => KINDS.findIndex((x) => x.id === id);

export type SetId = 'amphorae' | 'sponger' | 'steamer' | 'plane';
/** Bonus once a day for bringing up `need` different kinds of one group. */
export const SETS: readonly { id: SetId; group: Group; need: number; bonus: number }[] = [
  { id: 'amphorae', group: 'amphora', need: 5, bonus: 500 },
  { id: 'sponger', group: 'sponger', need: 3, bonus: 250 },
  { id: 'steamer', group: 'steamer', need: 4, bonus: 400 },
  { id: 'plane', group: 'plane', need: 3, bonus: 450 },
];
