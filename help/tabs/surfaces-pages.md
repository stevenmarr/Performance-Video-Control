---
id: surfaces-pages
title: SURFACES · PAGES
tab: surfaces
keywords: page builder live apply zones library tourbox guide hud preset
since: 0.38.0
---

# Page Builder

SURFACES is the one place pages are made. It replaces the old BUTTONS, PAGES and Control Devices tabs.

## Do it

1. Drag a button from the shared library onto a slot. The builder refuses drops that break the four-zone grammar and tells you why.
2. Edits go live on the USB deck and in Companion right away. There is no SYNC step. Undo also goes live.
3. Control Center tags the Companion pages it owns, adds new ones after your last hand-built page, and only rewrites pages that still carry its tag.

## TourBox map

SURFACES → TOURBOX is a picture of the box. The small enable / port / CLAIM card stays on CAMERA CONTROL.

This page is built, waiting for Steven to check on the real TourBox.

### Do it

1. Quit TourBox Console before a show. If the page says "TourBox Console has the port; quit it, then CLAIM", that is the vendor app holding the USB port.
2. On CAMERA CONTROL, pick the port, click Use this port, then CLAIM. If the box shows up as a CP2104 UART, that is the same step.
3. Open SURFACES → TOURBOX. Click a control. The side panel is Turn, Press, and Hold (800 ms). A button has no Turn. Search "iris" to find iris.
4. Home is the normal map. +Side, +Top, +Tall, and +Short are what you get while holding that button. Holding one of those four selects the layer. The button can still have its own press on Home.
5. A grey "from Home" label means that layer has nothing of its own, so the box does the Home action. A dim "—" means nothing happens.
6. Learn mode lights the control you touch and does not move a camera. It turns itself off after 10 minutes. If the camera is LIVE, the page asks first.
7. Undo and Redo cover the last 20 edits. Reset this profile still asks. Reset this control puts only that control back to the factory assignment.
8. Guide opens a sheet of all five layers. Print / Save as PDF is on that sheet. HUD is the small second-screen view: preset, camera, layer, and the last three lines. It never fires a camera.
9. Presets: + Blank, + Copy, Duplicate, Rename, Delete, Export, Import. RCP and Pair/Gang are factory. They cannot be deleted. Reset restores them. Import skips an action it does not know and still loads the rest.
10. "Use this preset when" can follow a Stream Deck page, a selected camera, or MSU pair mode. Leave it on Manual only and nothing switches by itself. The box will not switch while your hand is on a control.
11. Check map lists holes, two controls doing the same thing, a missing camera, and anything that would ask before firing on air.
12. Table view is the old row list, still there for this release.

Clockwise on a turn raises the value. Counter-clockwise lowers it. The page does not send a test move to a camera.
