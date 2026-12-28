// Fighter stats, shared by server and browser.
// To add a fighter: add an entry here, a painter in art.js, and (if the signature
// is a new kind) a handler in SPECIALS in src/index.js.
export const ROSTER = {
  tavi: { name: 'Tavi', title: 'the Kite Sage', color: '#f2b134', speed: 290, jump: 680,
    attack: { damage: 7, range: 82, cooldown: 0.38 },
    special: { kind: 'disc', name: 'Sunwheel', blurb: 'spinning disc across the arena', damage: 18, cooldown: 4 } },
  morrow: { name: 'Morrow', title: 'the Moth King', color: '#5ec98f', speed: 255, jump: 650,
    attack: { damage: 9, range: 98, cooldown: 0.5 },
    special: { kind: 'bloom', name: 'Grave Bloom', blurb: 'thorns erupt under your rival. Jump!', damage: 20, cooldown: 4.5 } },
};
export const ARENA = { w: 960, h: 540, floor: 450 };
