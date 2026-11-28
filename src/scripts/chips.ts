// Skill chips on touch screens: a tap lights one chip in its brand colours
// (a mouse gets the same on hover, in CSS). Tapping another chip moves the
// light; tapping anywhere else clears it. Chips stay plain list items: no
// role, no focus, no change to what screen readers announce.
const touch = window.matchMedia('(hover: none)');
let lit: HTMLElement | null = null;

const light = (chip: HTMLElement | null) => {
  if (lit && lit !== chip) delete lit.dataset.lit;
  lit = chip;
  if (chip) chip.dataset.lit = '';
};

// Listener on each chip list (not on document): iOS only sends taps on plain
// elements to an ancestor that listens for them.
document.querySelectorAll<HTMLElement>('[data-chips]').forEach((list) =>
  list.addEventListener('click', (e) => {
    if (!touch.matches) return;
    light((e.target as Element).closest<HTMLElement>('.tech-chip[data-brand]'));
  }),
);

document.addEventListener('pointerdown', (e) => {
  if (lit && !(e.target as Element).closest('.tech-chip')) light(null);
});
