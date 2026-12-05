'use strict';
// Generic surface description for the TourBox front view.
// A later surface (Stream Deck+, BMD panel) would be another description with the same shape:
//   { id, name, controls: [{ id, title, gestures, modifier, shape, box }] }
// box is percentages of the 100×100 picture: circle [cx, cy, r], rect [x, y, w, h].
// label is [x, y] of the name, outside the body. This is our own drawing, not TourBox artwork.
//
// Proportions follow the Elite in the hand: a rounded body about 1.14:1, a short
// scroll wheel, a modest knob, a sunburst dial, a small cross, and two right-side pills.
// The picture leaves a margin so the names sit on leader lines and never on the body.

const PICTURE = Object.freeze({
  viewBox: '0 0 100 100',
  // x, y, w, h — width/height ≈ 1.14
  body: Object.freeze([26, 22, 48, 42]),
});

const TOURBOX = Object.freeze({
  id: 'tourbox',
  name: 'TourBox',
  picture: PICTURE,
  controls: Object.freeze([
    { id: 'scroll', title: 'Scroll', gestures: ['turn', 'press', 'long'], modifier: false, shape: 'pill', box: [30, 24.6, 5.2, 8.4], label: [30, 8] },
    { id: 'top', title: 'Top', gestures: ['press', 'long'], modifier: true, shape: 'pill', box: [40, 24.8, 14, 3.8], label: [48, 8] },
    { id: 'c1', title: 'C1', gestures: ['press', 'long'], modifier: false, shape: 'circle', box: [60, 29, 2.1], label: [68, 8] },
    { id: 'c2', title: 'C2', gestures: ['press', 'long'], modifier: false, shape: 'circle', box: [67.2, 29, 2.1], label: [84, 12] },
    { id: 'side', title: 'Side', gestures: ['press', 'long'], modifier: true, shape: 'pill', box: [22.2, 31, 6.2, 11], label: [10, 36] },
    { id: 'knob', title: 'Knob', gestures: ['turn', 'press', 'long'], modifier: false, shape: 'circle', box: [42, 39, 5], label: [90, 36] },
    { id: 'tour', title: 'Tour', gestures: ['press', 'long'], modifier: false, shape: 'circle', box: [44.5, 47.2, 1.7], label: [10, 50] },
    { id: 'tall', title: 'Tall', gestures: ['press', 'long'], modifier: true, shape: 'pill', box: [62, 37.5, 6.2, 13], label: [90, 50] },
    { id: 'short', title: 'Short', gestures: ['press', 'long'], modifier: true, shape: 'pill', box: [69.2, 42, 5.2, 8], label: [90, 66] },
    { id: 'dial', title: 'Dial', gestures: ['turn', 'press', 'long'], modifier: false, shape: 'circle', box: [35.5, 55, 4.8], label: [10, 64] },
    { id: 'up', title: 'Up', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [49.6, 48.6, 5.2, 4.2], label: [42, 78] },
    { id: 'left', title: 'Left', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [44.2, 53.2, 5.2, 4.2], label: [54, 88] },
    { id: 'down', title: 'Down', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [49.6, 57.6, 5.2, 4.2], label: [66, 78] },
    { id: 'right', title: 'Right', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [55.2, 53.2, 5.2, 4.2], label: [78, 88] },
  ]),
});

function surfaceById(id) {
  if (!id || id === 'tourbox') return TOURBOX;
  return null;
}

function controlById(surface, id) {
  const s = surface && surface.controls ? surface : TOURBOX;
  return s.controls.find((c) => c.id === id) || null;
}

module.exports = { TOURBOX, surfaceById, controlById };
