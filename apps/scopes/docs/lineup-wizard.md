# Camera lineup wizard

Built, waiting for Steven to check. This is a mode inside Scopes only. It is not a Control Center tab.
Control Center does not grow a SCOPES page for this.

Open Scopes (http://127.0.0.1:8092) and press **LINEUP**. Cancel leaves the dock where it was.
Closing the wizard puts the dock, the input and the scope settings back. It does not overwrite the
numbered layouts.

The **H.264 preview** chip stays on. Pass and fail numbers are a lineup aid, not a legal-gamut certificate.

## The two lineups

**Quick:** paint extras off, black, white, match the other cameras, finish on talent.

**Full:** white shading (you can skip it), light and frame the chart, then the same steps as Quick,
plus gray tracking and the matrix.

Each step puts the scopes where that step needs them. The picture stays open as well, so you can
drop a sample box even when the step's scopes are the parade, the Diamond, or the vectorscope.
**RESET STEP LAYOUT** puts that layout back
if you moved a tile. You can change the reference camera, the crossing (50% to 60%) and the
tolerances while a session is open. The tolerances are starting points, not a factory limit.
**SAVE AS MY STARTING POINTS** keeps them for the next lineup on this Mac.

The step panel shows which camera you are on (`1 of 2`) and, on the match and talent steps, which
cameras are still open. Ticks stay put while the numbers update. On a person, the numbers are hints.
Pass or fail there is your tick, not a skin percentage.

## Charts and targets

- 11-step grayscale
- ChromaDuMonde or CamAlign with CaviBlack. The vectorscope uses ×1.875 when that gain is in the menu, so the mid-sat chips can sit in the 75% boxes. The boxes stay put.
- ColorChecker. The sheet says it is a poor fit. You tick the box before the session starts. Macbeth patches are not treated as DSC boxes.

White is either HD legal (100% = 700 mV) or 90% so the camera stays out of auto knee.
The match step freezes the reference traces and lays them on the live traces (black in the freeze
drops out, so you see both). **SPLIT** shows the reference on the right half. That freeze is a
stand-in until STORE REFERENCE / COMPARE is in. The panel says so. **Do not copy scene files.** The
wizard will not send a scene-file, LUT or paint-preset copy, even if Control Center has one.

## Keys

When you are not typing in a box:

| Keys | Action |
|---|---|
| Alt + Right arrow | Next |
| Alt + Left arrow | Back |
| Alt + Shift + Right arrow | Skip |

They do nothing when no lineup is open.

## Reports

**SAVE REPORT** writes JSON and a PDF into the Scopes data folder, under `lineups`:

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/PVLLC Scopes/lineups` |

The file name is the date, the time, and the show name if you typed one.
**SHOW THE FOLDER** opens that folder on a Mac. Timestamps are the Mac's local time, and the JSON
also keeps an ISO time with the offset. **OPEN A SAVED REPORT** on the start sheet shows a past
lineup as a summary. It does not restart a live session. Passwords, keys and addresses are left out.

## Control Center

In **INPUTS**, set the Control Center URL (for example `http://127.0.0.1:8080`). If that app asks
for a key, type it once. The docs example is `CHANGE_ME`. The key is not shown again, and it is not
written into a report or a log line.

The wizard only calls the camera controls Control Center already has: knee, detail, gain, iris mode,
pedestal, auto white and auto black. White clip is a tick you set on the camera. **APPLY** lists
each change as current → proposed. Nothing is written until you confirm. Cancel leaves the camera
as it was. If Control Center is not connected, tick the boxes yourself and keep going.

## Next, Back and Skip from another machine

These three addresses do nothing unless a lineup is open. They do not move cameras.
From this Mac they need no key:

```bash
curl -X POST http://127.0.0.1:8092/api/scopes/lineup/next
curl -X POST http://127.0.0.1:8092/api/scopes/lineup/back
curl -X POST http://127.0.0.1:8092/api/scopes/lineup/skip
```

To allow another machine on the network, tick the box in **INPUTS** and set the lineup key
(`CHANGE_ME` in these docs). Send the key as `X-Scopes-Key`. Leave the box off if you do not need it.

**Stream Deck.** Only the Stream Deck + XL. Point three keys at those three addresses.
Do not add a page for the Mini, the original 15-key, or the Neo.

**TourBox.** Not mapped in this build. The three addresses above are the hook for a later mapping
on the TourBox page. This build does not add a second TourBox driver.

## What it costs

The wizard does not open a second video path. It uses the picture the scopes are already drawing.

| Work | Cost |
|---|---|
| Step panel, ticks, target line, sample boxes | Drawn on the overlay that is already there |
| Freeze | One still of the current scope picture, drawn on that same overlay |
| Live numbers | One read of the analysis picture, about twice a second, only while a lineup is open and a sample box is down |
| Report | Written when you press SAVE REPORT, not on every frame |
| Control Center | Only when you press READ or confirm APPLY |

## What this does not do

- It does not take the switcher. Punch the next camera into the DeckLink input yourself.
- It does not find the chart for you. Place the white, black, gray and colour boxes on the picture.
- It does not copy a scene file from the reference camera.
- A DeckLink input can be open in one program. Stop Replay, Playout or Media Express if capture fails.
