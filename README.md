# WoW: Forever – Enhancement-Schamane Sim

DPS- und Stat-Weight-Simulator für Enhancement-Schamanen in **World of Warcraft: Forever**,
für **jedes Level von 1 bis 60** und gegen **normale Mobs, Elites, Dungeon- und Raidbosse**.

Plan und Fahrplan: siehe Projekt-Dokument „Enhancement-Sim für WoW: Forever – Plan“.

## Stand (MVP)

- Ereignisbasierte Simulation: Schwungtimer, GCD (Totems 1,0 s), Shared Shock Cooldown, Procs, DoTs, Mana inkl. 5-Sekunden-Regel
- Forever-Änderungen: Stormstrike (8 s CD, +20 % auf nächsten Earth Shock), Mental Dexterity (AP aus Int),
  Rage of the Farseer, Fire Nova am Feuertotem, Windfury Totem als Gruppenbuff, Imbues stapeln mit Wetzsteinen
- Level-Skalierung: Grundwerte, Spellränge, Rockbiter-Skalierung, Talentpunkte und Meilensteine (11/16/21/31)
- Gegner: Level, Rüstung und Lebenspunkte frei oder geschätzt; Kampf endet beim Tod des Mobs (DPS = Zeit bis zum Kill)
- Leveln-Realismus: Pull mit Lightning Bolt, du tankst den Mob (Parry von vorne, Lightning Shield wird ausgelöst)
- Stat Weights mit gemeinsamen Zufallszahlen (wenig Rauschen)
- Rotationsoptimierer über alle sinnvollen Prioritätslisten der gelernten Fähigkeiten
- Addon `EnhSimExport` + Import: Level, Rasse, Grundwerte, Gear-Werte, Waffe, Talente und alle Spell-Tooltips

## Benutzung

Benötigt Node.js ≥ 22.18 (führt TypeScript direkt aus, keine Abhängigkeiten zur Laufzeit).

```bash
node src/cli.ts profiles/orc-lvl25-2h.json                       # DPS gegen gleichstufigen Mob
node src/cli.ts profiles/orc-lvl40-2h.json --gegner elite --diff 2 --weights
node src/cli.ts profiles/orc-lvl60-raid.json --gegner raidboss --weights --optimize
node src/cli.ts --import export.txt > profiles/mein-schamane.json  # Addon-Export übernehmen
npm test
```

## Gear-Upgrades aus Dungeon-Loot

`src/data/loot.json` enthält alle Dungeons (und Raids) von WoW: Forever mit Bossen, Flügeln, Dungeon-Quests und
2.787 ausrüstbaren Items (Slot, Typ, Werte, Level-Voraussetzung). Quelle ist die Datenbank des Addons
[Forever Loot](https://github.com/eelliott4517/forever-loot) (Wowhead-Forever-Datenbank, wowtbc.gg, warcraft.wiki.gg,
Stand 2026-11-21). Jedes Item trägt seine Herkunft: `forever`, `forever-neu` (von Forever hinzugefügt),
`classic` (nur Classic-Daten, in Forever evtl. ersetzt) oder `forever-unbestätigt`.

```bash
node src/cli.ts --upgrades export.txt                     # Questen-Weights, Level aus dem Export
node src/cli.ts --upgrades export.txt --gewichte boss     # Hit zählt (gegen Bosse)
node src/cli.ts --upgrades export.txt --vorlauf 4 --top 5 # auch Items bis 4 Level über dir
node src/cli.ts --upgrades export.txt --profil profiles/mike-troll-52.json --gegner questen  # Weights frisch aus der Sim
node tools/build-loot.ts                                  # Lootdatenbank neu erzeugen
```

Jedes Item bekommt einen Wert in AP-Äquivalent (Stat × Weight) und wird je Slot mit dem angelegten verglichen
(Ringe und Schmuck gegen das schwächere Teil, Verzauberungen zählen nicht). Gefiltert wird nach Level (Item und
Instanz/Quest), Fraktion, Klassenquests und für Schamanen nutzbaren Rüstungs- und Waffentypen. Waffen werden
zusätzlich mit der Sim verglichen, weil Tempo, Stormstrike und Windfury nicht in den Weights stecken.
Procs, Use-Effekte und Resistenzen gehen nicht in die Bewertung ein und stehen als Hinweis darunter.

### Web-Oberfläche

```bash
npm install
npm run build:web   # erzeugt dist/enhsim.html (eine Datei, im Browser öffnen)
```

Export einfügen, Kampf, Talente, Gear und Buffs einstellen; DPS wird bei jeder Änderung neu
gerechnet (Web Worker). Dazu Stat Weights, Caps gegen den gewählten Gegner, Rotationssuche und
„Bestes Gear aus Taschen“ (Addon 0.4 exportiert Taschen und, nach einmal Bank öffnen, die Bank).

## Daten aus dem Spiel holen

1. Ordner `addon/EnhSimExport` nach `World of Warcraft/_classic_.../Interface/AddOns/` kopieren
   (falls das Addon als „veraltet“ gilt: Interface-Nummer in der `.toc` anpassen).
2. Im Spiel **ohne Buffs, Elixiere und Imbue** `/enhexport` eingeben, Text mit Strg+A, Strg+C kopieren, in `export.txt` speichern.
3. `node src/cli.ts --import export.txt > profiles/mein-schamane.json`

Optional zum Kalibrieren der Formeln: `/combatlog` einschalten, ein paar Kämpfe machen, `Logs/WoWCombatLog.txt` bereitstellen.

## Datenqualität

Alle Spielwerte stehen in `src/data/`. Jeder Eintrag hat einen Status:

| Status | Bedeutung |
|---|---|
| `bestätigt` | im Forever-Spiel geprüft |
| `forever-quelle` | von Blizzard/Guides für Forever genannt |
| `classic` | Classic-1.12-Wert, für Forever unbestätigt |
| `geschätzt` | Annahme, bitte prüfen |

Viele Zahlen sind noch `classic` oder `geschätzt`. Mit dem Addon-Export (Spell-Tooltips) werden sie Stück für Stück ersetzt.

## Struktur

```
src/data/      Spells, Talente, Imbues, Buffs, Consumables, Mob-Schätzungen
src/combat.ts  Treffertabelle, Rüstung, Zaubertreffer
src/stats.ts   Charakterwerte aus Level, Rasse, Gear, Buffs, Talenten
src/sim.ts     Kampfsimulation und Rotation
src/weights.ts Stat Weights
src/upgrades.ts Gear-Upgrades aus Dungeon-Loot
tools/         build-loot.ts: Lootdatenbank erzeugen
src/optimize.ts Rotationsoptimierer
src/import.ts  Addon-Export -> Profil
addon/         WoW-Addon EnhSimExport
```

## Nächste Schritte

Web-Oberfläche (Web Worker), Maelstrom Weapon / Lightning-Bolt-Weaving, Upgrades aus normalen Quests und Berufen (wie GearQuest), Kalibrierung mit Kampflogs.
