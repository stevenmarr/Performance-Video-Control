'use strict';
// Generic surface description for the TourBox front view.
// A later surface (Stream Deck+, BMD panel) would be another description with the same shape:
//   { id, name, controls: [{ id, title, gestures, modifier, shape, box }] }
// box is percentages of the picture: circle [cx, cy, r], rect [x, y, w, h].
// This is our own flat layout. It is not TourBox artwork.

const TOURBOX = Object.freeze({
  id: 'tourbox',
  name: 'TourBox',
  controls: Object.freeze([
    { id: 'side', title: 'Side', gestures: ['press', 'long'], modifier: true, shape: 'pill', box: [3.2, 30, 8.2, 34] },
    { id: 'knob', title: 'Knob', gestures: ['turn', 'press', 'long'], modifier: false, shape: 'circle', box: [22, 28, 11.5] },
    { id: 'dial', title: 'Dial', gestures: ['turn', 'press', 'long'], modifier: false, shape: 'circle', box: [46, 24, 7.2] },
    { id: 'scroll', title: 'Scroll', gestures: ['turn', 'press', 'long'], modifier: false, shape: 'pill', box: [54, 14, 6.4, 28] },
    { id: 'top', title: 'Top', gestures: ['press', 'long'], modifier: true, shape: 'circle', box: [40, 10, 4.6] },
    { id: 'tall', title: 'Tall', gestures: ['press', 'long'], modifier: true, shape: 'pill', box: [66, 16, 6.2, 30] },
    { id: 'short', title: 'Short', gestures: ['press', 'long'], modifier: true, shape: 'pill', box: [76, 24, 6.2, 20] },
    { id: 'up', title: 'Up', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [22, 62, 5.2] },
    { id: 'down', title: 'Down', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [22, 84, 5.2] },
    { id: 'left', title: 'Left', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [12.5, 73, 5.2] },
    { id: 'right', title: 'Right', gestures: ['press', 'long'], modifier: false, shape: 'round', box: [31.5, 73, 5.2] },
    { id: 'tour', title: 'Tour', gestures: ['press', 'long'], modifier: false, shape: 'circle', box: [48, 74, 6.4] },
    { id: 'c1', title: 'C1', gestures: ['press', 'long'], modifier: false, shape: 'circle', box: [64, 76, 5.6] },
    { id: 'c2', title: 'C2', gestures: ['press', 'long'], modifier: false, shape: 'circle', box: [78, 76, 5.6] },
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
