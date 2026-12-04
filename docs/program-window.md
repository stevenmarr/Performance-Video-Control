# Programming window

Built, waiting for Steven to check. Not checked on a real Event Master, TourBox, or Stream Deck from this sandbox.

The PROGRAM tab is one window: canvas, sources, properties, presets, CUT, AUTO, and BAIL. There is no second Event Master tab.

Edits (drag, resize, source, mask, crop, dials) go to Preview only. Program changes only on CUT, AUTO, a guarded recall to Program, or a guarded BAIL to Program.

Mask is a separate write from the window. Crop is the cut into the input. The panel says which is which.

Recall always hits the destinations stored in the preset. There is no "IMAG only" recall. The frame has no such filter.

BAIL is a Control Center choice of an existing preset (or a look that points at one). It is not follow-up auto-recall. The first press asks. The second press within a few seconds fires. The Stream Deck + XL preset page has a BAIL key that works the same way. There is no Preview/Program key on the deck; the buttons in this window are the switch. That key would have sat on the top row, and that row is already HOME, page jumps, CUT, and AUTO.

TourBox actions, added and not written into the factory paint maps: Event Master dial, swap dial, reset dial (long press, 800 ms), CUT, AUTO, and BAIL (second press). A turn with no layer selected does nothing on the frame and says "Pick a layer first". The speed curve is the Event Master dial curve.

The canvas polls about once a second. It does not subscribe. Toolset 10 has no subscribe in the guide we follow.

If the frame stops answering, the last canvas stays up and a note says the read is stale.

Aspect lock: a corner resize keeps the ratio. An edge resize stays on that axis.

Arrow keys nudge the selected Preview window 1 pixel. Shift+arrow nudges 10.

## A later switcher

The shell in `public/program-shell.js` does not import Event Master JSON-RPC types. `public/e2-program.js` is the Event Master adapter. It posts `/api/sys/:id/program`.

A future Analog Way adapter would have to provide:

- destinations with a pixel size
- layer windows on Preview and on Program, with names and z-order
- a source list
- a preset list
- preview-only edits
- cut and take
- a guarded bail

Do not build that adapter now. The PROGRAM tab still appears only for a system with the program capability.
