# Actions engine (0.40.0)

Control Center owns one catalog per system that is wired on the desk: actions, variables, and feedbacks. The web app, Companion, cues, and surfaces call that list. The Companion module does not keep its own copy.

`lib/core/sdk.js` publishes the same ATEM action ids as the native button catalog. It is not a second, shorter list.

BUTTONS, PAGES, and SURFACES are unchanged. `cc_deck_key` and `cc_deck_dial` still exist in the module so old pages keep working. New Companion presets are these actions, not page-slot presses.

## Read the catalog

```
GET /api/core/catalog
```

```json
{
  "version": 1,
  "systems": [
    {
      "id": "atem",
      "name": "ATEM 1",
      "type": "atem",
      "group": "production switcher",
      "connected": true,
      "actions": [],
      "variables": [],
      "feedbacks": []
    }
  ]
}
```

`group` is one of `camera`, `high-res switcher`, `production switcher`, or `other`.

- `camera` is a PTZ.
- `high-res switcher` is RS6, E2, or PixelHue.
- `production switcher` is an ATEM.
- anything else is `other`.

An action has `id`, `label`, `description`, `options`, `encoder`, and `command`. An M/E option is a dropdown of the M/Es that switcher reports (`ME1`, `ME2`, and any further M/E).

A variable has `id`, `label`, and `value`. The value is read back from the switcher. ME1 on a wipe at 30 frames is `me1.transition` = `WIPE 30f`, not a number a page invented.

## Run an action

```
POST /api/core/catalog/:instanceId/:actionId
Content-Type: application/json

{ "me": 1, "rate": 30 }
```

`me` is 1-based, the same as `/api/sys/atem/cmd/:name`. The command goes through the existing driver. Unknown instance or action is 404.

`transitionRate` writes the rate of the transition type selected on that M/E (mix, dip, wipe, DVE, or sting). The next AUTO on that M/E uses it. `transitionRateUp` and `transitionRateDown` raise or lower it. `wipePattern` selects the wipe on that M/E. `style` sets the type (`MIX`, `DIP`, `WIPE`, `DVE`, `STING`, as the switcher allows).

## Subscribe

The existing core snapshot carries the catalog and a flat variable map. No new socket.

```
GET /api/core
GET /api/core?since=<rev>&timeout=<ms>
```

`catalog` is the same object as `GET /api/core/catalog`. `variables` is `{ "<instanceId>.<variableId>": value }`, for example `atem.me1.transition` = `WIPE 30f`.

`GET /api/version` lists the feature `actionsCatalog`. The API version stays 9.

These tests use the ATEM simulator. They do not claim a desk switcher was connected.
