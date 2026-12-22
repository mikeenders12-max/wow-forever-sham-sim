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
Stand 2026-12-11, mit Item-Rüstung). Jedes Item trägt seine Herkunft: `forever`, `forever-neu` (von Forever hinzugefügt),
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
Procs, Use-Effekte und Werte gegen den gewählten Gegnertyp zählen mit, ebenso gewonnene und verlorene Set-Boni
(per Sim). Zeilen, die nicht eingerechnet werden, stehen als Hinweis darunter.

### Web-Oberfläche

```bash
npm install
npm run build:web   # erzeugt dist/enhsim.html (eine Datei, im Browser öffnen)
```

Export einfügen, Kampf, Talente, Gear und Buffs einstellen; DPS wird bei jeder Änderung neu
gerechnet (Web Worker). Dazu Stat Weights, Caps gegen den gewählten Gegner, Rotationssuche und
„Bestes Gear aus Taschen“ (Addon 0.4 exportiert Taschen und, nach einmal Bank öffnen, die Bank).

## Ausdauer und Rüstung (Gewichte-Profile)

Die DPS-Sim kennt kein Sterben, deshalb werden Ausdauer und Rüstung hergeleitet (`src/survival.ts`) und in AP angegeben.
Die Stat Weights gibt es in drei Profilen, das Addon speichert alle und schaltet mit `/enhsim profil` oder dem
Profil-Knopf im Fenster um; die Tooltips nutzen das aktive Profil.

| Profil | Ausdauer | Rüstung |
|---|---|---|
| PvE | 0 | kürzere Esspause beim Questen (Boss/Raid: 0) |
| PvP-Leveln | 20 % des Duellwerts | Esspause + 20 % des Duellwerts |
| PvP-Set | Duellwert | Duellwert |

- **Esspause:** pro Mob vergeht `t · (1 + m·(1−DR)/h)` (Kampfzeit t, Mob-DPS m, Essen h HP/s). AP verkürzt t, Rüstung senkt 1−DR.
  Ausdauer ändert den Durchsatz nicht, ein größerer Lebensbalken muss genauso lange aufgefüllt werden.
- **Duellwert:** wer zuerst stirbt, verliert, also sind 1 % mehr effektive HP so viel wert wie 1 % mehr DPS.
  Rüstung wirkt dabei nur auf den physischen Anteil der Gegner (Annahme 55 %). Resilienz bleibt außen vor.
- HP und Rüstung kommen aus dem Export (HP-Buffs wie Warchief's Blessing herausgerechnet), Item-Rüstung aus den Tooltips.

Mike, Level 55 (2625 HP, 1693 Rüstung, Questen): PvE 0 / 0,17 AP, PvP-Leveln 2,4 / 0,21 AP, PvP-Set 12 / 0,23 AP
(Ausdauer / Rüstung je Punkt).

## Daten aus dem Spiel holen

1. Ordner `addon/EnhSimExport` nach `World of Warcraft/_classic_.../Interface/AddOns/` kopieren
   (falls das Addon als „veraltet“ gilt: Interface-Nummer in der `.toc` anpassen).
2. Im Spiel `/enhexport` eingeben (Buffs, Elixiere und Imbue dürfen aktiv sein, sie werden erkannt und herausgerechnet), Text mit Strg+A, Strg+C kopieren, in `export.txt` speichern.
3. `node src/cli.ts --import export.txt > profiles/mein-schamane.json`

Optional zum Kalibrieren der Formeln: `/combatlog` einschalten, ein paar Kämpfe machen, `Logs/WoWCombatLog.txt` bereitstellen.

## Datenqualität

Welche Werte im Spiel bestätigt, aus Kampflogs belegt oder nur angenommen sind und wie du sie prüfen kannst:
[docs/ANNAHMEN.md](docs/ANNAHMEN.md).

Alle Spielwerte stehen in `src/data/`. Jeder Eintrag hat einen Status:

| Status | Bedeutung |
|---|---|
| `bestätigt` | im Forever-Spiel geprüft |
| `forever-quelle` | von Blizzard/Guides für Forever genannt |
| `classic` | Classic-1.12-Wert, für Forever unbestätigt |
| `geschätzt` | Annahme, bitte prüfen |

Viele Zahlen sind noch `classic` oder `geschätzt`. Mit dem Addon-Export (Spell-Tooltips) werden sie Stück für Stück ersetzt.

### Abgleich mit wowsims/forever

[wowsims/forever](https://github.com/wowsims/forever) (MIT-Lizenz, Copyright (c) 2022 wowsims team) simuliert
Forever auf Level 60 mit den Spieldaten von Build 1.60.1.71139 und belegt Mechaniken mit Kampflog-Auswertungen
(`docs/evidence/EV-*.md`). Übernommen (jeweils mit Quelle im Code):

- Proc-Raten je Item (`src/data/procRates.json`, erzeugt mit `tools/build-proc-rates.ts`), z. B. Gatorbite Axe
  2,07/min (eigene Kampflog-Messung, wowsims 1,2/min)
- Set-Boni aller Sets, die ein Schamane tragen kann (`src/data/itemSets.json`, erzeugt mit
  `node tools/build-item-sets.ts <pfad/zu/wowsims-forever>`, übersetzt in `src/sets.ts`): feste Werte, Procs mit
  gemessenen Raten und Auslösern (z. B. The Furious Storm 1/min auf weiße Schläge und Zauber mit Manakosten,
  EV-0144), Stormstrike-Abklingzeit, Shock-Krit, Schaden gegen Gegnertypen
- Windfury Weapon: 1,5 s interne Abklingzeit; Windfury-Treffer setzen den Schwungtimer nicht zurück
- Windfury Totem Rang 1 und 2 geben im Spiel keine Extra-AP (EV-0002)
- Flurry: Schläge (auch verfehlte) und Windfury-Weapon-Treffer verbrauchen Ladungen, höchstens eine pro 0,5 s (EV-0010)
- Maelstrom Weapon: keine Stapel durch Windfury-Totem-Treffer (EV-0009); 5/5 ≈ 10 Procs/min
- Stormstrike mit normalisiertem Waffentempo (2H 3,3)
- Mana-Regeneration bis 50 Willenskraft Spi/4 pro Sekunde, Grundwert 6,25 levelunabhängig (EV-0253)
- Grundwerte Level 60 (EV-0181), Grund-Mana 1520 auf 60
- Treffertabelle gegen +3: 14 % Parry von vorne, zusätzlich bis 1,8 % Unterdrückung von Aura-Krit

## Struktur

```
src/data/      Spells, Talente, Imbues, Buffs, Consumables, Mob-Schätzungen
src/combat.ts  Treffertabelle, Rüstung, Zaubertreffer
src/stats.ts   Charakterwerte aus Level, Rasse, Gear, Buffs, Talenten
src/sim.ts     Kampfsimulation und Rotation
src/weights.ts Stat Weights
src/upgrades.ts Gear-Upgrades aus Dungeon-Loot
src/sets.ts    Set-Boni (Teile zählen, Effekte in Werte/Procs/Modifikatoren übersetzen)
tools/         build-loot.ts: Lootdatenbank erzeugen; build-item-sets.ts: Set-Boni aus wowsims
src/optimize.ts Rotationsoptimierer
src/import.ts  Addon-Export -> Profil
addon/         WoW-Addon EnhSimExport
```

## Nächste Schritte

Web-Oberfläche (Web Worker), Maelstrom Weapon / Lightning-Bolt-Weaving, Upgrades aus normalen Quests und Berufen (wie GearQuest), Kalibrierung mit Kampflogs.
