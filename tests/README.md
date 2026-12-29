# Lantern Lake smoke tests

A quick check to run before pushing an update. It starts a local copy of the game and server
(`harness.mjs`, with an empty in-memory database, so it never touches the real site or players),
then plays through the main features in a headless browser at desktop and phone sizes.

## Run it

Needs Node 22 or newer. One-time setup from the repo root:

```
npm i -D playwright
npx playwright install chromium
```

Then:

```
node tests/smoke.mjs
```

It prints a ✔ or ✘ line per check and ends with `N/N passed`. The exit code is 1 if anything failed.

Checks run two at a time (set `CONC=1` to run them one by one, or higher on a bigger machine). Checks that play real-time
minigames, walk characters around or use the shared push log run one at a time after the others, so they don't get flaky.

To run only some checks while working on a feature, pass words from their names:

```
node tests/smoke.mjs harvest save     # only checks with "harvest" or "save" in the name
```

Run the whole suite before every push.

Some checks cover contests that close on a set date on the server (the Harvest Basket, the Prize Turkey Show). After that date they check
the opposite: that the server takes nothing more. Two weeks later the server stops answering for them at all, and the checks accept that too. The harness can open Santa's Sack before its start (`LL_TEST_WINTER`); the live server keeps it shut until then.

## What it covers

- Yard: old decor converts into place, dragging in Decorate yard, buying land, fishing off the dock
- Paths, fences and house paint, and that the visitor snapshot packs and unpacks them correctly
- Fruit trees, garden plots and the pantry, including fruit prices coming from your long-term income and capping at $30,000
- Cabin: old wall spots carry over, crafting and arranging furniture, themes
- Basement: its own colors and themes, furniture shared with upstairs, visitors can go downstairs
- Smokehouse: meals use the cheapest unlocked fish, give hunger and a boost, then cool down
- The “While you were away” summary fits on screen
- Photo mode hides the UI
- After Halloween: keepsakes only for owners, costumes in Settings
- Visiting a friend with broken data doesn’t crash
- Server: likes, the Yard of the Week board, random yard visits
- The yard button row: tucks away while you walk, camera views behind View
- Open House: three players at once (host, guest, phone guest) see each other walk and chat, invites, the phone More menu, remove, block, report, close
- Slots: cash prizes follow steady income and stop at the daily limit
- Basketball league: every playoff season finishes, so long-time saves still load
- Owner gifts: only the owner can send; coins scale with the player's steady income
- Deep Sea crate: Series 2 items of every kind open, equip and survive a reload
- Workbench: trade-up rules and daily legendary cap; decor upgrades and the visitor copy
- Moon: air runs out while away (unless you have the Moon Base)
- Casefile: case encounters aren't blocked by an old tournament card; next-weather forecast
- Case 5 (The 3:33 Broadcast): full play-through to the rewards
- Casefile shelf: folders open cases, back button, new-lead tags
- Crate Expectations landing page: four crates, your look, locker and odds from the main page
- Homestead: greenhouse, beehive, chicken coop and drying rack produce; bait gives a boost
- Hangouts: sit and roast at the fire pit, log a constellation, treehouse lookout, movie screen film
- Yard batch 3: horseshoes, putting, koi pond, statue, snowman
- Owner's Game Warden boat: draws, light bar toggles, shared with the live lake
- Supporter kit: the Mythic Lantern Keeper set is granted once, hung in the cabin, and can't be mailed
- Lantern Harbor town: two anglers see each other on the street and inside shops, Marge’s Counter sales, a round of darts, a Lake 7 song request, a Post Office parcel, the wishing fountain, the daily paper, trivia night, Leave returns home
- New menus: Map is the first tab with the lake map, Catch shows Cooler/Logbook/Collection, quick Sell, Hide phone, and the phone-size bottom bar opens and closes its sheet
- Harvest Festival: the season switch, the flannel gift, fall scenery at every water and the Harvest decor in the Shop
- Harvest Basket: the festival fish bite, giving fish from the cooler, the lake-wide total on the server and the tier rewards
- Winterlight Festival: the season switch (`?season=wn`), the sweater gift (a costume you chose stays on, last season's flannel is swapped), snow at all ten waters by day and night without the weather changing, the Winterlight section of the Shop and every decor piece drawing; and that on its own the festival runs from December 1 to its end date, never alongside the Harvest Festival
- Santa's Sack: the five winter fish bite, giving fish from the cooler, the lake-wide total on the server, the tier rewards paid once, the Giving Tree in town lighting up, and main street's decorations drawing by day and night
- Santa's Workshop: the server opens it once the sack is full and sets its goal once (8x the sack or more), the five rewards paid once to anyone who has given 10 points, the workshop card in the app, and the Golden Sleigh paint job drawing
- Case 11, The Missing Star: sealed outside the festival but finishable once started, opens at 30 fish, the bare Giving Tree, five glass points, three town statements and the Museum, the Yuletide scene only from your boat at night, a wrong answer costing a day, rewards and replay
- Festival apps on the phone: shown during the festival and for two weeks after (for players who took part, or with an unopened Secret Santa gift), then gone; a forced `?season=` never counts as just ended
- Winterlight part 3: Secret Santa on the server (a gift waits for a partner of the same size, one a day by the player's own date, the swap, only the owner opens a gift and only once, Santa answering a gift that waited a day; the harness's `/__ssage?pid=` ages a waiting gift), the mailbag in the Post Office, everything staying wrapped on Christmas Eve (`&wnday=24`), the three presents and the Secret Santa gift opening on Christmas morning (`&wnday=25`), the Glass Ornament bobber, the tree in the cabin, and the reindeer: one feed and one brush a day, growth stages, and becoming a pet after five fed days
- Christmas Market: the stall and the Giving Tree on Harbor Green, the snowball toss (snowman, gold star, cardinal, tickets), the once-a-day gingerbread house contest, ribbons and the trophy; and no market out of season
- Winterlight moments: the sleigh only after dark, carolers only at your own dock in the evening, both drawing without errors, and snow settling on the boat
- Advent calendar: doors open by the date (`?season=wn&wnday=12` pretends it is December 12), a door opens once and never early, missed doors wait, the three costumes, the yard gift and door 25
- Save safety: a much smaller game can't replace a cloud save without confirming, earlier saves are kept and can be restored, and the owner can make a restore code
- Harvest Fair: the festival stall in town, apple bobbing tickets and the once-a-day pie contest
- Town jobs and the Fish Market: Notice Board jobs pay and build reputation, the market pays double for wanted fish up to a daily cap
- Town projects: the bandstand and cannery rebuilds, builder trophies, the evening concert and canning fish
- Ferry and Pine Island: the third town project, boarding for the fare, the crossing, walking the island, the islanders and the free ride home
- Phone controls: the thumbstick walks, the action button enters places, Go to walks you there, and it turns off in Settings
- Case 6, The Night Shift: the tin, statements only after dark, ledger pages, the cipher, the lamp, a wrong accusation locking the board and the right one closing the case, plus texting without an angler name
- Case 7, The Town Under the Lake: the steeple, keepsakes, the bell code, the letters, the diving bell and the sonar dive, with its rewards and the steeple in your yard
- Prestige and realm gates: a gate you built before prestiging needs the right boat again
- The dive on phones: holding an arrow moves the diving bell without selecting text
- Realms on reopen: you stay on the Moon (with the Moon Base or air left) and in the other realms, unless your air, gate or boat says otherwise
- Moon landings: the boat floats straight down on thrusters and straight up when you leave or your air runs out
- Big games move: transfer codes take big saves, and a failed Move my game offers the save code instead
- Big yards: visitors get every placed thing and the ground, even when the shared snapshot is past the old size limit
- The Phoenix Collection: the Mythic set in Crate Expectations, the two-tap buy, the unveil, equipping, and the set-bonus firebird
- Prestige: the preview, the reset keeps your house and pets, your income starts fresh (so slots can’t pay out the old income), the Legacy rod, costume and trophy, the next cost doubles, and old retirees convert
- Harvest shop 2: the new festival decor draws, dock pieces slide in the Dock tab and stop at the dock end, and friends get your dock layout
- Decorate picking: tapping the item itself selects it, tapping the same spot again reaches the item behind, the nudge buttons, To front / To back (shared with friends), and tapping the ground lets go
- Big harvest yard pieces: they stand on their base so they can go right up to the house, and ones placed before the fix stay where they were
- Pine Island part 2: fishing the Cove, digging once a day for relics and the town sign, the campfire story and stamina, and Nils’s key for Case 7
- Time away in a realm: realm prices for the first hour only, then the water you came from, and you wake up still in the realm
- Greenhouse and farm prices: they follow your steady income, a short spike doesn’t lift them, and each has a cap
- The Great Gobble: the server sets the Thanksgiving Feast goal and keeps each turkey’s best show score, the Gobbler’s Ledger pays out by points given, feast rewards unlock the Great Gobbler, feeding and grooming once a day, show-day trophies and the pardoned turkey pet, the baker’s apron, and the Golden Gobbler set bonus
- Museum list: every species in the game is on the server’s museum list, so none get turned away
- The Fleet and Species Mastery: one ship of each type, voyages limited by ship and by real time, unloading a haul into the cooler and logbook, upgrades, the fleet surviving a prestige, mastery stars raising sale value, the first mastery reward, and the server’s mastery board
- Chickens: they keep the same destination while walking instead of picking a new one every frame (the shaking bug)
- The Farm Update: care makes Gold or Prize harvests, crows eat crops left alone, neighbouring crops give hybrid seeds, harvesting keeps a plot’s layer, cooking and eating a dish, compost from junk, filling a market order once, the Blue Ribbon Farmer prizes, and Prize crops selling for 5×
- Case 8, The Marigold: opens with a ship; the log, the sea chart, the wreck voyage, Old Pete, the night lantern and the fog game (lose and win)
- Case 9, The Weigh-In Scandal: Marge, weighing the fish, the five interviews and what they say, the records, the dawn stakeout (wrong boat and right boat), a wrong accusation costing a day, the rewards and a replay
- App install (manifest, icons, service worker) and alerts: they arrive encrypted, never while you play, and respect each alert type's on/off switch

Everything in this folder is for testing only. It isn’t part of the website and isn’t deployed.
