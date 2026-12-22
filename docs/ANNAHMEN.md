# Annahmen-Liste und Code-Prüfung

Stand: 6. Dezember 2026 (Elementar ergänzt), Client 1.60.1 (Build 71139), geprüft an Mikes Troll-Schamane Level 52.

Diese Liste zeigt für jede Mechanik und jeden Zahlenwert der Sim, **woher er kommt** und **wie sicher er ist**.
Ganz unten steht, wie du die unsicheren Werte im Spiel prüfen kannst und wie oft sich ein Kampflog-Abgleich lohnt.

## Sicherheitsstufen

| Symbol | Bedeutung |
|---|---|
| ✅ **Ingame** | Von dir im Spiel bestätigt (Addon-Export, Tooltip, Charakterfenster oder deine Aussage) |
| 📊 **Kampflog** | Aus ausgewerteten Forever-Kampflogs belegt (wowsims/forever, Belege `EV-xxxx`) |
| 📜 **Blizzard** | Patchnotes, Hotfix-Liste oder Class Deep Dive von Blizzard, aber nicht in Logs nachgemessen |
| 🟡 **Classic** | Wert oder Formel aus Classic 1.12 übernommen; Forever hat ihn vermutlich nicht geändert |
| 🔴 **Annahme** | Geschätzt oder nur plausibel. **Hier liegen die größten Fehlerquellen.** |

---

## 1. Ergebnis der Code-Prüfung

Geprüft wurden Formeln, Ränge, Buff-Stapelung, Procs, Treffertabelle, Mana-Regeneration, der Maelstrom-Hotfix
und die Stat-Weight-Berechnung. Die Sim-Werte wurden außerdem gegen dein Charakterfenster aus dem Export gerechnet.

### Gefundene und behobene Fehler

| # | Fehler | Auswirkung | Behoben |
|---|---|---|---|
| 1 | **Eigene Totems nahmen den Rang nach Level statt nach Zauberbuch.** Auf Level 52 rechnete die Sim mit Strength of Earth **Rang 4 (+61 Stärke)**, obwohl du nur **Rang 3 (+25)** gelernt hast. | Bis zu +72 AP zu viel, wenn du im Web-Tool „Strength of Earth“ anhakst | Totems (Strength of Earth, Grace of Air, Mana Spring) nehmen jetzt höchstens den gelernten Rang aus dem Export. **Export einmal neu einfügen**, damit die Ränge drin sind. |
| 2 | **Strength of Earth Rang 4 und 5 hatten Classic-Werte (61/77).** Forever hat die Ränge 1 bis 3 um 30 % gesenkt (10/20/36 → 7/14/25). | Gruppen mit anderem Schamanen zu stark | Jetzt 43/54 (Classic × 0,7), als 🔴 markiert, bitte Tooltip prüfen, sobald du Rang 4 hast. |
| 3 | **Trueshot Aura gab immer +100 AP.** In Classic hat sie drei Ränge: 50 (Level 40), 75 (50), 100 (60). | Mit Jäger in der Gruppe 25 AP zu viel auf Level 52 | Ränge eingebaut |
| 4 | **Benutzen-Effekte mit Schaden (Schmuck) lösten pro Treffer aus**, mit 60/Abklingzeit Procs pro Minute. Bei vielen Treffern (Windfury, Stormstrike, Tempo) feuerten sie öfter, als die Abklingzeit erlaubt. | Schmuck mit Benutzen-Schaden überbewertet | Werden jetzt sofort und dann exakt bei jeder Abklingzeit benutzt |
| 5 | **Proc-Buffs (Tempo/AP/Stärke auf Zeit) wurden nur gemittelt**, und zwar mit „1 Proc pro Schwung“. Windfury-, Stormstrike- und Tempo-Treffer lösen aber auch aus, die echte Laufzeit war deutlich höher. Dein Wunsch war außerdem: Procs immer simulieren. | Proc-Items unterbewertet | Werden jetzt im Kampf gewürfelt (jeder Nahkampftreffer, Erneuern verlängert) |
| 6 | **Rüstungsformel auf Level 60 war die TBC-Formel** (Konstante 5882,5 statt Classic 5500). | Auf Level 60 rund 2,7 % zu wenig physischer Schaden gegen Raidbosse (3731 Rüstung). Auf Level 52 kein Effekt. | Classic-Formel bis einschließlich Level 60 |
| 7 | **Int wurde nach Ancestral Knowledge nicht gerundet** (161 × 1,04 = 167,44). | Mana 3555 statt 3548 wie im Spiel, AP minimal zu hoch | Werte werden nach Prozent-Boni gerundet, Mana passt jetzt exakt |
| 8 | **Zauberschaden zählte doppelt (gefunden 6. Dez.).** Die Zauberwerte stammten aus deinen Tooltips. Der Forever-Client zeigt dort aber den Schaden **inklusive** Zauberschaden (bei dir 76). Beispiel Earth Shock R6: Spieldaten 378–401, Tooltip 407–430 = +0,386 × 76. Die Sim hat die 76 dann noch einmal addiert. | Alle Zauber auf Level 52 zu stark (ES +7 %, LB +16 %, LS +13 %) | Alle Ränge kommen jetzt aus den Forever-Spieldaten (Grundwert + Steigerung je Level bis MaxLevel, Streuung, Kosten, Zauberzeit), Test rechnet deine Tooltips exakt nach. Questen −3,6 %, Raidboss −0,6 % |
| 9 | **Concussion wirkte auf Flame Shock.** Forever-Spieldaten: nur Lightning Bolt, Chain Lightning, Earth Shock. **Call of Flame** wirkt dafür auf Flame Shock (Treffer, DoT, +3 s je Punkt) und Fire Nova. | klein | korrigiert |
| 10 | **Flame-Shock-DoT-Koeffizient** war 0,10 für den ganzen DoT; die Spieldaten nennen 0,10 **je Tick** (wie wowsims). Ticks alle 3 s. | DoT mit viel Zauberschaden zu schwach | korrigiert |
| 11 | **Krit- und Trefferwertung auf Items zählte nur für Nahkampf.** In Forever ist es eine Wertung für alles (wowsims/forever). | erklärt die offene Zauberkrit-Abweichung (Sim jetzt 12,4 % statt 10,3 %, Spiel 12,64 %) | Item-Krit/-Hit gelten auch für Zauber; Grund-Zauberkrit 2,3 %, 59,17 Int je 1 % (Spieldaten) |
| 12 | **Searing Totem** schlug alle 2,5 s, erster Schlag nach 0,5 s, ohne Krit. Kampflogs: 2,2 s Zauber + 0,225 s Pause = 2,425 s, erster Schlag nach 2,2 s (EV-0010/0011). **Lightning Shield**: ICD 3,5 s statt 3 s (Spieldaten). **Fire Nova**: 5 Forever-Ränge, Koeffizient 0,143 (Spieldaten). | klein | korrigiert |

Dazu zwei Genauigkeits-Verbesserungen, die keine echten Fehler waren:

- **Tempo mitten im Schwung:** Wenn Flurry durch einen Stormstrike-Krit kommt oder Berserking/Rage of the Farseer
  gezündet wird, wird jetzt der laufende Schwung schneller (wie im Spiel), nicht erst der nächste.
- **5-Sekunden-Regel** beginnt bei Lightning Bolt mit Zauberzeit am Ende des Zaubers, nicht am Anfang.
- **Level-Resistenz (🟡 Classic):** Höhere Gegner widerstehen Zaubern im Mittel teilweise (8 Resistenz je Level,
  Boss +3 auf Level 60 = 6 % weniger Zauberschaden). Gegen gleichstufige Mobs ändert sich nichts.

**Auswirkung auf deine Werte (Level 52, Profil `mike-troll-52`, 6000 Durchläufe):**
Questen 166,1 → 164,7 DPS (−0,8 %), Elite 290,1 → 287,4 (−0,9 %), Boss gleiches Level 230,6 → 228,2 (−1,0 %),
Raidboss +3 193,1 → 185,6 (−3,9 %, fast nur durch die Level-Resistenz auf Zauber).

### Geprüft und korrekt

- **AP** = 2 × Level + 2 × Stärke − 20 + Int (Mental Dexterity 3/3): Sim 561, Charakterfenster 561 ✅
- **Waffenschaden** 245–304 = Waffe + AP/14 × 3,2, ohne Waffenbeherrschungs-Bonus ✅
- **Nahkampf-Krit** Sim 13,81 %, Spiel 13,79 % ✅
- **Zauberschaden** Sim 76, Spiel 76 ✅
- **Mana** Sim 3548, Spiel 3548 ✅ (nach Fix 7)
- **Mana-Regeneration** Spi/8 + 6,25 pro Sekunde, an zwei Punkten exakt ✅
- **Maelstrom-Hotfix**: +1/3/5/7/9 % Zauber-Hit und +3/6/9/12/15 % Lightning-Bolt-Schaden je Stapel, 6/7/8/9/10 Procs pro Minute,
  −20 % Zauberzeit und Mana je Stapel. Stimmt mit den Blizzard-Entwicklernotizen überein 📜 (im Spiel noch zu bestätigen, siehe unten)
- **Buff-Stapelung**: Gruppen (z. B. nur ein Elixier je Sorte, nur ein Essen) korrekt; Weltbuffs im Raid aus ✅
- **Buff-Ränge** aller Klassen-Buffs, Elixiere, Essen, Tränke, Steine und Öle gegen Classic-Werte geprüft 🟡
- **Stat Weights**: gleiche Zufallszahlen für Basis und Variante, Schrittweiten groß genug, Fehlerbalken korrekt; Expertise pro 1 %

### Offene Abweichung

- **Zauberkrit:** war Sim 10,33 % gegen Spiel 12,64 %. Mit Fix 11 (Item-Krit gilt auch für Zauber) rund 12,4 %; seit dem
  Export auf Level 55 (6. Dezember) sind Agi- und Int-Krit-Kurve an zwei Leveln gemessen. Jetzt stimmen Nahkampf- und
  Zauberkrit auf 52 und 55 exakt (±0,01 %). Das Verhältnis Int/Agi je 1 % ist auf beiden Leveln 2,764, das passt zu
  „Item-Krit zählt für alles“. Test A ist damit nicht mehr nötig.

---

## Elementar (neu, 6. Dezember 2026)

Der Sim kann jetzt Elementar rechnen (`"spec": "elemental"` im Profil, im Web-Tool umschaltbar). Grundlage sind die
Forever-Spieldaten (Talente, Zauber, Hotfix-Stand) und die Elementar-Kampflogs von wowsims/forever (EV-0137).

| Mechanik | Wert in der Sim | Stufe | Quelle / Bemerkung |
|---|---|---|---|
| Kein Nahkampf | Elementar steht auf Distanz und zaubert nur | 🔴 | wie wowsims |
| Lightning Bolt R10 | 361–401 Grundschaden auf 60 (353 + 2,1 je Level ab 56, Streuung 10,8 %), 220 Mana, 2,5 s | 📜 | Spieldaten 15208 |
| Chain Lightning R4 | 523 Grundschaden auf 60, 495 Mana, 2,5 s, 6 s CD; im Einzelzielkampf trifft er nur das Ziel | 📜 | Spieldaten 10605 |
| Convection 5/5 | LB, CL, Shocks, LS −10 % Mana | 📜 ✅ | |
| Concussion 5/5 | +5 % LB, CL, ES (nicht FS) | 📜 | Spieldaten 16035 |
| Elemental Alacrity 3/3 | Zauberzeit LB/CL −0,5 s (2,0 s) | 📜 | Spieldaten 16578 |
| Call of Flame 3/3 | Flame Shock +15 % (Treffer und DoT), +9 s Dauer; Searing/Fire Nova +15 % | 📜 | Spieldaten 16038 |
| Elemental Focus | 10 % je Zauber (auch bei Fehlschlag) **und je Überladung**, nächster Schadenszauber kostenlos, 15 s | 📊 | EV-0137 (12,2 % gemessen) |
| Trial by Fire 2/2 | Fire Nova +20 %, −4 s CD | 📜 | in der Einzelziel-Rotation ungenutzt |
| Call of Thunder | +5 % Krit LB/CL, **−50 % Mana LB/CL (Hotfix 5. Dez.)** | 📜 | Hotfix steht schon in den Spieldaten 16120 |
| Lightning Overload 3/3 | 30 % je gelandetem LB; CL je getroffenem Ziel 10 %; Überladung = halber Schaden, halber Koeffizient (0,357), eigener Treffer- und Kritwurf, kostenlos | 📊 📜 | EV-0137: 30,5 % gemessen |
| Elemental Fury 5/5 | Zauberkrit ×2,0 (auch Searing Totem) | 📜 | Spieldaten 16089 |
| Lightning Mastery | 15 s: LB/CL ohne Zauberzeit, CL ohne Abklingzeit; **2 min CD (Hotfix 5. Dez.)**, ohne GCD | 📜 📊 | Spieldaten 16166, EV-0137 |
| GCD | 1,5 s, Tempo verkürzt ihn nicht | 🟡 | Classic-Regel |
| Berserking (Troll) | +10 % Zaubertempo 15 s, 3 min | ✅ | Tooltip |
| Blood Fury (Orc) | für Elementar nicht simuliert | 🔴 | EV-0238: wirkt auf Zauberschaden, Höhe offen |
| Item-Procs bei Zaubern | Chance = PPM × Zauberzeit / 60, Sofortzauber wie 1,5 s | 🔴 | wowsims: „nach Zauberzeit“ |
| Mana | Tränke (Major Mana Potion) und Dämonische Rune je 2 min, sobald nichts überläuft | 🟡 | |
| Rotation | Lightning Mastery, Berserking, Searing Totem, Flame Shock (wenn aus), Chain Lightning (wenn bereit), Lightning Bolt | 🔴 | Varianten im Vergleichstool; die beste wird genommen |
| Talente Level 60 | wowsims-Vorgabe `5500331023001351-05500001-053` (51 Punkte) | 📜 | ohne Legacy-Bonuspunkte, Enh-Vergleich ebenso |

### Leveln 55 bis 60: Elementar gegen Verstärkung (Mikes Export vom 6. Dezember)

Werkzeug: `node tools/leveling-spec.ts <export.json>`. Gegner auf eigenem Level, Questen = 10 Mobs am Stück mit 4 s Laufweg
und Trinken am Ende, ohne Weltbuffs und Verbrauchsgüter. Verstärkung mit Mikes Talenten, Elementar mit dem 51-Punkte-Build.
„Bestes Gear“ = Gear-Optimierer über angelegte Items, Taschen und Bank. Ab Level 56 Lightning Bolt Rang 10 und Chain Lightning
Rang 4 vom Lehrer angenommen 🔴. Elementar: beste Rotationsvariante je Szenario (beim Questen nur Lightning Bolt, ohne Searing).

| Level | Questen Mobs/h Enh / Ele (bestes Gear) | Ele mit Enh-Gear | Elite DPS Enh / Ele | Dungeon-Boss 3 min Enh / Ele |
|---|---|---|---|---|
| 55 | 207 / 206 | 178 | 344 / 372 | 252 / 258 |
| 58 | 193 / 199 | 161 | 340 / 423 | 253 / 253 |
| 60 | 182 / 191 | 150 | 340 / 441 | 253 / 260 |

Nicht abgebildet 🔴: erlittener Schaden und Essenspausen (Elementar tötet viele Mobs auf Distanz), Zauberverzögerung durch
Treffer, mehrere Mobs gleichzeitig.

### Vergleich Elementar gegen Verstärkung auf Level 60

Werkzeug: `node tools/compare-ele-enh.ts` (mit `--vor-hotfix` für den Stand vor dem 5. Dezember).
Gear: Pre-Raid-BiS je Spec nach den Vorgaben von wowsims/forever, beide als **Troll**:
`profiles/lvl60-ele-prebis.json` (Five Thunders 6er, Headmaster's Charge, 462 Zauberschaden, 7,8 % Hit) und
`profiles/lvl60-enh-prebis.json` (Five Thunders 6er, Blackrock Slicer, Heart of Wyrmthalak, Blackhand's Breadth).
Buffs ohne Weltbuffs (Raid); jeder Spec mit seinen üblichen Raidbuffs und Verbrauchsgütern (Flask, Elixiere,
Major Mana Potion, Dämonische Rune). Ziel: Raidboss Level 63.

Ergebnis (2000 Durchläufe je Wert, Fehler unter ±0,5 %), DPS nach Kampfdauer:

| Szenario | 1 min | 2 min | 3 min | 5 min | 8 min |
|---|---|---|---|---|---|
| Ohne Rüstungs-Debuffs: Elementar | 727 | 703 | 717 | 718 | 709 |
| Ohne Rüstungs-Debuffs: Verstärkung | 702 | 666 | 638 | 614 | 592 |
| Raid-Debuffs (Sunder ×5, Faerie Fire, Curse of Recklessness, Curse of the Elements): Elementar | 848 | 819 | 836 | 837 | 826 |
| Raid-Debuffs: Verstärkung | 959 | 908 | 872 | 842 | 815 |
| Vorsprung Verstärkung mit Raid-Debuffs | +13,1 % | +10,9 % | +4,4 % | +0,6 % | −1,4 % |

Vor dem Hotfix vom 5. Dezember (Call of Thunder ohne Manarabatt, Lightning Mastery 3 min) ging Elementar ab etwa
2 Minuten das Mana aus (mit Debuffs 849 / 795 / 786 / 686 / 619 DPS). Nach dem Hotfix bleibt Elementar auch nach
8 Minuten über 0 Mana. Beste Elementar-Rotation: Chain Lightning, sobald bereit, in Lightning Mastery Chain Lightning
spammen; ab 5 Minuten Chain Lightning nur über 40 % Mana.

🔴 **Unsicher:** Set-Boni der Five-Thunders-Neuauflage (Spieldaten, nicht im Spiel geprüft), Weakness Analyzer (eine Ladung,
hier als +0,56 % Krit für 20 s), Enchant „Arcanum of Rapidity“ und „Minor Haste“ als +1 % Nahkampftempo.

## 2. Annahmen nach Bereich

### Charakterwerte

| Mechanik | Wert in der Sim | Stufe | Quelle / Bemerkung |
|---|---|---|---|
| Grundwerte Level 52 (Troll) | Str 77, Agi 48, Sta 82, Int 71, Spi 87 | ✅ | Dein Export |
| Grundwerte Level 60 | aus Zwergen-Log | 📊 | EV-0181 |
| Grundwerte andere Level | linear zwischen 1, 52 und 60 | 🔴 | Für andere Level/Twinks ungenau; dein Export überschreibt sie |
| Rassenboni | Classic | 🟡 | Skyborne geschätzt 🔴 |
| AP-Formel | 2·Level + 2·Str − 20 + Int | ✅ | Charakterfenster exakt |
| Agi pro 1 % Krit | 18,09 auf 52, 19,45 auf 55, 20 auf 60 | ✅ auf 52 und 55 | aus deinen Exporten; unter 52 skaliert 🔴 |
| Int pro 1 % Zauberkrit | 50,0 auf 52, 53,76 auf 55, 59,2 auf 60 | ✅ auf 52 und 55, 📜 auf 60 | aus deinen Exporten bzw. Spieldaten |
| Grund-Zauberkrit / Grund-Nahkampfkrit | 2,3 % / 1,7 % | 📜 / 🟡 | Zauberkrit aus den Forever-Spieldaten |
| Grund-Mana | 1323 auf 52, 1395 auf 55, 1520 auf 60 | ✅ / 📊 | übrige Level geschätzt 🔴 |
| Mana aus Int | 20 + 15 je Int über 20 | ✅ | |
| Mana-Regeneration | Spi/8 + 6,25 /s (über 50 Wille), Spi/4 darunter | ✅ 📊 | EV-0253 |
| Mindfulness 3/3, Improved Stormstrike | 50 % Regeneration beim Zaubern | ✅ | Tooltip |
| Hit aus Talenten | Tidal Focus 5 % (Nahkampf und Zauber) | ✅ | |
| Prozent-Boni (Kings, AK) | auf ganze Punkte gerundet | ✅ für AK | Kings 🟡 |

### Treffertabelle Nahkampf

| Mechanik | Wert | Stufe | Bemerkung |
|---|---|---|---|
| Verfehlen | 5 % + 0,1 % je Skillpunkt (+0,2 % ab 11) | 🟡 | +3-Boss: 8 % |
| Hit-Unterdrückung gegen +3 | erstes 1 % Hit zählt nicht | 🔴 | wowsims hat sie nicht. Erst im Raid wichtig |
| Ausweichen | 5 % + 0,1 % je Skillpunkt | 🟡 | |
| Parieren | nur von vorne; +3-Boss 14 % | 📊 | Beim Questen tankst du, Parry zählt |
| Streifschläge | 10 % + 2 % je Skillpunkt; Schaden 95 % (gleiches Level) bis 65 % (+3) | 🟡 | **Gegen gleichstufige Mobs prüfbar** |
| Krit-Unterdrückung | 0,2 % je Skillpunkt, gegen +3 zusätzlich 1,8 % Aura-Krit | 📊 | EV-0090 |
| Fähigkeiten (Stormstrike, Windfury) | eigener Krit-Wurf, keine Streifschläge | 🟡 | Windfury ohne Streifschläge ist 🔴, siehe Windfury |
| Expertise | 0,25 % weniger Dodge/Parry je Punkt | 🔴 | TBC-Logik. Du hast 0 Expertise, wirkt erst mit Expertise-Items |
| Rüstungsformel | Rüstung / (Rüstung + 400 + 85·Level) | ✅ | Kampflog 2026-12-20: Level 60 gegen 6 Rüstungswerte, Konstante 5500 exakt |
| **Rüstung der Mobs** | ab 56 gemessen: 3348 + 54,8 je Level (56/57/58/59/61 = 3348/3402/3457/3512/3622; Geraden-Wert auf 63 = 3732 ≈ Raidboss 3731). Unter 56 alte Kurve, an 56 angeschlossen. Elite ×1,1 | ✅ ab 56 / 🔴 darunter | Kampflog 2026-12-20. Caster-Mobs ~51 %, Totemic-Mobs ~81 % der Rüstung (noch nicht wählbar) |
| **Lebenspunkte der Mobs** | ab 56: 4694 + 200 je Level (gemessen 56 = 4694, 57 = 4886), darunter alte Kurve ×1,43 (Elite ×3, Boss ×15) | ✅ ab 56 / 🔴 darunter | Kampflog 2026-12-20. Forever-Mobs haben ~43 % mehr Leben als die alte Classic-Schätzung |
| HP je Ausdauer | 10 | 🟡 | Classic-Regel. Probe: ein Ausdauer-Item an- und ausziehen, HP vergleichen |
| Warchief's Blessing | +300 HP | ✅ | Export 52: 2300 → 2600 HP bei gleicher Ausdauer |
| **Mob-Schaden (für Rüstungs-Gewicht)** | 0,9 · Mob-Level DPS ungemindert (Level 55 ≈ 50) | 🔴 | Per Kampflog messbar (Schaden je Mob) |
| Essen | 72 HP/s auf 55–60 (2148 HP / 30 s), darunter Classic-Stufen | 🟡 | |
| Anteil physischer Gegner im PvP | 55 % | 🔴 | Annahme, Gegner unbekannt. Resilienz bewusst nicht berücksichtigt |

### Zauber

| Mechanik | Wert | Stufe | Bemerkung |
|---|---|---|---|
| **Abgleich mit deinen Tooltips Level 60** | LB, ES, FS, Fire Nova, Lightning Shield ergeben mit 120 Zauberschaden und deinen Talenten deine Tooltips auf ±1 | ✅ | Export 2026-12-20 (Test `test/kampflog.test.ts`) |
| Maelstrom-Schadensbonus | multiplikativ zu Concussion (3 Stapel: Tooltip genau ×1,45) | ✅ | Export 2026-12-20 mit/ohne Stapel |
| Searing Totem | Tooltips zeigen genau ×1,2 gegenüber den Grundwerten (Call of Flame sagt 15 %) | 🔴 | Ein Kampflog mit Searing Totem klärt das |
| Ränge ES, FS, FrS, LB, CL, LS, Searing, Fire Nova, Magma | Schaden (Grundwert + Steigerung je Level bis MaxLevel), Streuung, Mana, Zauberzeit, Lernlevel aus den **Forever-Spieldaten** | 📜 ✅ | Spieldaten Build 71139 über wowsims/forever (`src/data/spellDb.json`); stimmt mit deinen Tooltips überein, wenn man 76 Zauberschaden abzieht (Test) |
| Zauber-Trefferchance | 96 % gleiches Level, 83 % gegen +3, max. 99 % | 🟡 | |
| Zauberkrit-Schaden | 150 %, mit Elemental Fury 5/5 200 % | 🟡 / 📜 | Elemental Fury aus den Spieldaten |
| Level-Resistenz | 8 je Level über dir, Ø 0,75·R/(5·Level) | 🟡 | Curse of the Elements (−75 Resistenz) hebt sie auf |
| Curse of the Elements (Forever) | alle Magieschulen +10 %, Resistenz −75 | 📜 | Spieldaten 1311680, auch Natur (anders als Classic) |
| Zauberdurchschlag (Spell Pierce) | senkt die Level-Resistenz, darüber hinaus Bonus x/(x+8·Level+19), unter 1 % nichts | 📊 EV-0142 | wowsims, auf Level 60 belegt |
| Koeffizient Earth Shock / Frost Shock | 0,386 | 📜 | Spieldaten |
| Koeffizient Flame Shock | 0,214 direkt, 0,10 je Tick (4 Ticks, mit Call of Flame 3/3 sieben) | 📜 | Spieldaten |
| Koeffizient Lightning Bolt / Chain Lightning | 0,714, auch niedrige Ränge ohne Abzug | 📜 📊 | EV-0246 |
| Koeffizient Lightning Shield / Searing / Fire Nova / Flametongue | 0,267 / 0,017 / 0,143 / 0,10 | 📜 / 🔴 Flametongue | Spieldaten |
| Searing Totem | Schlag alle 2,425 s, erster nach 2,2 s, kann kritten | 📊 | EV-0010, EV-0011; Krit 🔴 |
| Flametongue | **kann nicht kritten**, Spanne gilt für Tempo 1,5 bis 4,0 | 🔴 | |
| Lightning Shield | 3 Ladungen, höchstens eine Kugel alle 3,5 s, kein Krit | 📜 📊 | ICD aus den Spieldaten; Kampflog 2026-12-20: nach 3,16 s keine Kugel, nach 3,47 s schon (Log-Zeitstempel der Kugel bis 0,1 s verzögert) |
| Krit-/Trefferwertung auf Items | gilt für Nahkampf **und** Zauber | 📊 🔴 | wowsims/forever, passt zu deinem Zauberkrit im Charakterfenster |
| Shock-Abklingzeit | 6 s − 0,2 s je Reverberation | ✅ | |
| GCD | 1,5 s, Totems 1,0 s | 📜 | Class Deep Dive |
| Zauber unterbrechen den Nahkampf | Schlag kommt direkt nach Zauberende | 🔴 | |
| Pull | Lightning Bolt, danach sofort Nahkampf | 🔴 | Laufzeit des Mobs fehlt |

### Stormstrike und Talente

| Mechanik | Wert | Stufe | Bemerkung |
|---|---|---|---|
| Stormstrike | 100 % Waffenschaden, 8 s CD, 8 % Grund-Mana | ✅ 📜 | Hotfix 10./12. Nov. |
| Stormstrike normalisiert | Tempo 3,3 (2H) | 📊 | |
| Stormstrike-Buff | +20 % auf nächsten LB/CL/ES, 12 s | ✅ | Verbraucht auch bei Verfehlen 🔴 |
| Improved Stormstrike 2/2 | immer Regen-Buff; CD-Reset, wenn **du** einem Mob-Schlag ausweichst oder ihn parierst | ✅ | Kampflog 2026-12-20: 30 von 135 Stormstrikes kamen vor Ablauf der 8 s, immer nach deinem Ausweichen/Parieren. Ausweichen/Parieren aus dem Export (Charakterbogen), sonst je 5 % |
| Flurry 5/5 | +30 % Tempo, 3 Ladungen; Schläge und Windfury-Weapon-Treffer verbrauchen (max. 1 je 0,5 s), auch bei Verfehlen | ✅ 📊 | EV-0010 |
| Maelstrom Weapon | 6 + 1 je Rang Procs/min (Rang 1: 6), −20 % Zauberzeit/Mana je Stapel, 5 Stapel, 30 s | ✅ 📜 📊 | EV-0009 für 5/5 |
| Maelstrom aus Windfury-Totem-Treffern | nein | 📊 | |
| Maelstrom-Hotfix (Zauber-Hit, LB-Schaden) | 1/3/5/7/9 %, 3–15 % je Stapel | ✅ Hit / 📜 Schaden | Zauber-Hit im Export vom 6.12. bestätigt (5 → 6 % mit 1/5); LB-Schaden noch per Log prüfen |
| Elemental Devastation 3/3 | +9 % Nahkampfkrit 10 s nach Zauberkrit | ✅ | |
| Elemental Focus | 10 % Clearcasting | ✅ | |
| Convection, Shamanistic Focus, Reverberation, Thundering Strikes, Mental Dexterity/Quickness, Ancestral Knowledge, Elemental Weapons, Tidal Focus, Mindfulness | Tooltip-Werte | ✅ | |
| Concussion, Call of Flame, Improved Lightning Shield | +1 % / +5 % / +5 % je Punkt | 🟡 | Hast du nicht geskillt |
| Rage of the Farseer | +30 % Nahkampftempo, 25 s, 3 min | 📜 | Ob auch Zaubertempo: 🔴 |
| Berserking (Troll) | +10 % Tempo, 15 s, 3 min | ✅ | |

### Waffen-Imbues und Windfury

| Mechanik | Wert | Stufe | Bemerkung |
|---|---|---|---|
| Rockbiter R1–R5 | wächst mit dem Level bis zum Höchstwert | ✅ | R6/R7 🔴 |
| Windfury Weapon | 20 %, 2 Extra-Angriffe, R1–R3 AP aus Tooltip | ✅ | R4 🟡 |
| Windfury Weapon interne Abklingzeit | 1,5 s | 📊 | Spieldaten |
| Windfury-Treffer setzen Schwungtimer nicht zurück | | 📊 | |
| Windfury Totem | 20 %, 1 Extra-Angriff, R3 +246 AP, R1/R2 **ohne** Extra-AP | ✅ 📊 | EV-0002 |
| Windfury Totem stapelt mit allen Imbues | | ✅ | deine Aussage |
| **Windfury Weapon und Totem auf demselben Treffer** | beide können auslösen (bis 3 Extra-Angriffe) | 🔴 | **Bitte prüfen**, siehe Test D |
| Windfury-Treffer streifen nie | wie Fähigkeiten | 🔴 | Erst gegen +3-Bosse spürbar |
| Flametongue | Spanne aus Tooltip, Tempo-Zuordnung 1,5–4,0 | ✅ / 🔴 | |
| Wetzsteine stapeln mit Imbues | | 📜 | Class Deep Dive; Öle 🔴 |

### Item-Effekte

| Mechanik | Wert | Stufe | Bemerkung |
|---|---|---|---|
| Proc-Raten bekannter Items | 204 Items aus wowsims/forever; eigene Kampflog-Messungen haben Vorrang | 📊 | Gatorbite Axe: wowsims 1,2/min, dein Kampflog 2026-12-20 **2,07/min** (58 Procs auf 525 Treffer) |
| Proc-Rate unbekannter Items | 1,0 pro Minute (einstellbar) | 🔴 | Classic-Faustregel |
| Procs lösen aus durch | jeden Nahkampftreffer (Schlag, Stormstrike, Windfury) | 🟡 | |
| „Chance on harmful spell cast“ | nur Schadenszauber lösen aus, auch kostenlose; ohne Rate im Tooltip nach Zauberzeit | 🔴 | |
| Fester Zusatzschaden („deal 3 Fire damage“) | bei jedem Nahkampftreffer | 🟡 | |
| Lebensentzug | zählt als Schattenschaden | 🔴 | |
| Mehrere DoTs | verschiedene Procs laufen nebeneinander, derselbe Proc erneuert seinen DoT | 🟡 | |
| „against Undead“ und ähnlich | nur wenn der Gegnertyp gewählt ist | ✅ | |
| Magie-Procs | können verfehlen, **kritten nie** | 🔴 | |
| Blutungen | ignorieren Rüstung, verfehlen nicht | 🟡 | |
| Benutzen-Buffs (Werte) | als Mittelwert über die Abklingzeit | 🟡 | Für AP/Stärke fast exakt |
| Benutzen-Schaden | sofort und bei jeder Abklingzeit | ✅ Logik | nach Fix 4 |
| „Verdreifacht in Wald und Grasland“ | nur wenn Gebiet „Wald“ gewählt | ✅ | |

### Set-Boni

Quelle: wowsims/forever (Set-Mitglieder, Boni je Teilezahl, Spell-Effekte und gemessene Proc-Raten), erzeugt mit
`tools/build-item-sets.ts` nach `src/data/itemSets.json`, übersetzt in `src/sets.ts`. Die Teile zählt die Sim aus den
Item-IDs des angelegten Gears; im Gear-Tab steht je aktivem Bonus, ob er eingerechnet ist (✓) oder warum nicht.

| Mechanik | Wert | Stufe | Bemerkung |
|---|---|---|---|
| Feste Werte (AP, Zaubermacht, Hit, Crit, Tempo, Mana/5, Attribute, Rating) | aus den Spieldaten | 📊 / Spieldaten | 73 Sets, die ein Schamane tragen kann |
| Krit und Hit aus Sets | gelten für Nahkampf und Zauber, jeweils einmal | 🔴 | Ob Set-Krit „mit Nahkampfangriffen“ in Forever auch für Zauber gilt, muss ein Tooltip zeigen |
| Elementar | dieselben Set-Procs und Sonderboni, Auslöser nur über Zauber | Spieldaten | |
| The Furious Storm (Five Thunders 4P, The Elements 5P) | 1 Proc/min, +65 Zaubermacht 10 s | 📊 EV-0144 | Auslöser: weißer Schlag (nach Waffentempo) und Zauber mit Manakosten (nach Zauberzeit, mind. 1,5 s); nie Stormstrike, Windfury oder kostenlose Zauber |
| Spiritcaller's Rage | 2P +1 % Nahkampf- und Zaubertempo, 4P +24 AP (+36 gegen Elementare), 5P Stormstrike −0,5 s | Spieldaten | |
| Bloodmail Regalia 3P | 10,7 % je weißem Schlag und Windfury-Weapon-Treffer, Blutung 70 über 10 s | 📊 EV-0167 | |
| The Gladiator 4P | 7,2 % je Nahkampftreffer, +5 % Tempo 10 s | 📊 beobachtet | |
| Shock-Krit (PvP-Sets) | +2 % Krit für Earth Shock und Flame Shock | Spieldaten | |
| Schaden gegen Gegnertyp (z. B. Untote +2 %) | nur wenn der Gegnertyp gewählt ist | Spieldaten | |
| Regeneration beim Zaubern (Green Dragon Mail 3P) | +15 % der Geist-Regeneration in der 5-Sekunden-Regel | Spieldaten | |
| Boni, die nur beim Getroffenwerden auslösen | nicht simuliert | – | im Bosskampf trifft dich der Boss nicht |
| Boni für Zauber außerhalb der Enhancement-Rotation (Chain Heal, Frost Shock, Chain Lightning …) | ohne Wirkung | – | |
| Sets ohne Boni in wowsims (z. B. Primal Batskin, Bloodvine Garb) | nicht simuliert, wird angezeigt | 🔴 | |

### Buffs und Verbrauchsgüter

| Mechanik | Wert | Stufe |
|---|---|---|
| Strength of Earth R1–R3 | 7 / 14 / 25 | ✅ |
| Strength of Earth R4 / R5 | 43 / 54 | 🔴 geschätzt (Classic × 0,7) |
| Grace of Air R1 | 49 | ✅ (Classic hätte 43) |
| Grace of Air R2 / R3 | 67 / 77 | 🔴 (Classic, aber R1 wurde in Forever geändert) |
| Mana Spring | 10/15/20/25 mp5 | 🟡 |
| Warchief's Blessing | +15 % Nahkampf- **und Zaubertempo**, +10 mp5 | ✅ / 🟡 | Zaubertempo abgeleitet: Export 6. Dez. zeigt Lightning Bolt 2,2 s statt 2,5 s, Rang 1 1,3 statt 1,5 s |
| Andere Klassen-Buffs, Weltbuffs, Elixiere, Essen, Tränke | Classic-Werte | 🟡 |

Forever hat viele Klassen überarbeitet. Bei Buffs anderer Klassen (Battle Shout, Blessing of Might, Mark of the Wild …)
lohnt ein Blick in den Buff-Tooltip, wenn du sie bekommst.

### Kampfablauf beim Questen

| Annahme | Stufe |
|---|---|
| 10 Mobs am Stück, 4 s Laufweg, am Ende auf volles Mana trinken | 🔴 |
| Restzeit eines Mobs (für Flame Shock, Searing Totem, Fire Nova) | aus seinem Leben und dem Schadenstempo beim Mob davor; beim ersten Mob erst nach 2 s bekannt | 🔴 |
| Stirbt der Mob während eines Zaubers (Elementar) | Zauber bricht ab, ohne Mana oder Abklingzeit zu kosten | 🟡 |
| Trinkrate nach Level (Classic-Getränke) | 🔴 |
| Mob schlägt alle 2,0 s und trifft zu 85 % (Lightning Shield, Stormstrike-Reset) | ✅ Kampflog 2026-12-20: 2,0 s, 82,5 % |
| DPS = Schaden ohne Overkill / Zeit bis zum Kill | ✅ Logik |

---

## 3. Was die Sim bewusst nicht abbildet

- Resistenzen einzelner Mobs gegen Natur/Feuer (nur die Level-Resistenz)
- Laufwege während des Kampfs, Mob flieht, Adds
- Zwei Waffen (Dual Wield)

---

## 4. Im Spiel prüfen: schnelle Tests ohne Kampflog

Diese Tests dauern je ein bis zwei Minuten und klären die wichtigsten 🔴-Punkte.

**Test A – Zauberkrit (erledigt am 6.12. durch den Export auf Level 55):** Charakterfenster, Reiter mit Zauberkrit öffnen, Wert notieren.
Dann die **Azurite Fists** (1 % Krit) ausziehen. Sinkt der Zauberkrit um 1 %, zählen Krit-Items in Forever auch für Zauber.
Sinkt er nicht, liegt es an Int. Schick mir beide Werte.

**Test B – Maelstrom-Hotfix (erledigt am 6.12.: spellHit 6 im Export, Hotfix ist live):** Neuer `/enhexport` (Buffs dürfen aktiv sein). Im Export steht dann `spellHit`. Mit Maelstrom 1/5 muss er von 5 auf 6 steigen,
wenn der Hotfix live ist. Zusätzlich den Talent-Tooltip ansehen.

**Test C – Totem-Ränge:** Sobald du Strength of Earth Rang 4 lernst (Trainer oder Tafel), Tooltip ansehen oder neu exportieren.

**Test D – Windfury Weapon und Totem zusammen:** Nur mit einem zweiten Schamanen in der Gruppe möglich. Mit Kampflog:
Gibt es nach einem einzigen Schlag sowohl zwei „Windfury Attack“ als auch einen Totem-Angriff? Wenn nie, rechnet die Sim zu viel.

---

## 5. Kampflog-Abgleich (am aussagekräftigsten)

### So nimmst du auf

1. **Frischen Export machen:** `/enhexport`, Text kopieren. Buffs, Elixiere und Imbue dürfen aktiv sein (ab Addon 0.6).
   So kennt die Sim genau dein Gear in diesem Log.
2. **Erweiterte Kampfaufzeichnung einschalten:** Optionen → System → Netzwerk → „Erweiterte Kampfaufzeichnung“ an
   (falls es die Option im Forever-Client gibt; sonst geht es auch ohne).
3. Im Chat **`/combatlog`** eingeben. Es kommt die Meldung, dass die Aufzeichnung läuft.
4. **Ganz normal spielen**, so wie du es simulieren willst:
   - **Questen:** gleichstufige normale Mobs, du tankst sie, deine übliche Rotation, Rockbiter wie in der Sim.
   - Wichtig ist nur: **kein Gear-Wechsel** während der Aufnahme. Buffs musst du nicht notieren und nicht wegklicken,
     sie stehen im Log (siehe „Wie die Analyse mit Buffs umgeht“).
5. **Dauer:** Mindestens **30 Minuten reiner Kampf** (etwa 600 Nahkampfschläge). Damit sind Krit- und Streifschlag-Raten auf etwa ±3 % genau.
   Für Proc-Raten (Maelstrom, Gatorbite) sind **60 Minuten** besser. Du kannst über mehrere Abende sammeln, solange das Gear gleich bleibt.
6. Zum Beenden wieder **`/combatlog`** eingeben (oder ausloggen).
7. Die Datei liegt unter `World of Warcraft\_classic_…\Logs\WoWCombatLog….txt`.

### Was du schickst

- Die Log-Datei (am besten gezippt, sie wird groß) und den Export-Text vom Anfang
- Gegen was du gekämpft hast (z. B. „Felwood, Level 52–53 Mobs“), falls es nicht nur Questen war

Da dein Rechner verbunden ist, kann ich die Datei auch direkt aus deinem WoW-Logs-Ordner holen, wenn du mir den Ordner freigibst.

### Was verglichen wird

| Messung aus dem Log | prüft in der Sim |
|---|---|
| Anteil Verfehlen, Ausweichen, Parieren, Streifschlag, Krit bei weißen Schlägen | Treffertabelle, Krit-Formel |
| Schaden normaler Treffer vs. Streifschläge | Streifschlag-Schaden |
| Schaden pro Treffer bei bekanntem AP | Rüstung der Mobs (die größte Unbekannte) |
| Abstand der Schläge | Flurry-Laufzeit, Tempo |
| Windfury-, Maelstrom-, Flurry- und Waffen-Procs pro Minute | Proc-Raten |
| Schaden und Krit von Zaubern, Searing Totem, Flametongue | Koeffizienten, ob Totem/Flametongue kritten können |
| Lebenspunkte und Kampfdauer der Mobs | Mob-HP-Schätzung |
| DPS gesamt und je Fähigkeit | Endergebnis |

Ein automatischer Kampflog-Import fehlt in der Sim noch. Vorschlag: Ich baue ihn, sobald dein erstes Log da ist, und zwar
direkt an deinem Log getestet. Dann zeigt das Web-Tool einen Reiter „Abgleich“ mit Sim vs. Spiel für jede Zeile oben.

### Wie die Analyse mit Buffs umgeht

Du spielst ganz normal mit Buffs, Elixieren, Weltbuffs und Imbue. Die Analyse muss damit klarkommen, nicht du.

- **Export:** Grundwerte kommen aus „Gesamt − grüner Bonus“, Gear-Werte aus den Item-Tooltips. Buffs ändern daran nichts.
  Die beim Export aktiven Buffs werden erkannt (Reiter Buffs → „Beim Export aktiv“) und können mit einem Klick zur Sim hinzugefügt werden.
  Gleichzeitig vergleicht der Import AP, Krit, Mana, Mana-Regeneration und Angriffstempo aus deinem Charakterfenster mit der Sim
  (mit denselben Buffs). Weicht etwas ab, wirkt ein Buff, den die Sim nicht kennt, und du bekommst einen Hinweis mit Namen.
- **Kampflog:** Das Log enthält für jeden Buff ein „aufgetragen“ und „entfernt“ (SPELL_AURA_APPLIED / SPELL_AURA_REMOVED),
  Imbues erkennt sie an den Treffern (Flametongue- und Windfury-Angriffe stehen einzeln im Log); Rockbiter steht nicht im Log,
  das kommt aus dem Export (Waffen-Verzauberung) und aus der Höhe des Schadens pro Treffer. Die Analyse baut daraus
  für jeden Kampf die Liste der aktiven Buffs. Buffs, die schon vor dem Einschalten des Logs liefen, nimmt sie vom ersten
  „entfernt“ rückwärts bzw. aus deinem Export.
- **Vergleich:**
  - Werte, die nicht von Buffs abhängen (Verfehlen-, Ausweichen-, Parieren-, Streifschlag-Anteil, Proc-Raten pro Schlag),
    werden direkt verglichen.
  - Werte, die von Buffs abhängen (Krit, Schaden pro Treffer, Tempo, DPS), werden je Kampf mit genau den Buffs simuliert,
    die in diesem Kampf aktiv waren, und dann gemittelt. Beispiel: 20 Kämpfe mit Warchief's Blessing, 10 ohne → die Sim rechnet
    20 Kämpfe mit und 10 ohne.
  - Kurzzeitige Effekte (Flurry, Elemental Devastation, Berserking, Proc-Buffs) gehören zur Sim selbst und werden nicht als Buff
    gesetzt; ihre Laufzeit aus dem Log wird mit der Laufzeit in der Sim verglichen.
  - Unbekannte Buffs im Log (z. B. ein neuer Forever-Weltbuff) werden aufgelistet; Kämpfe mit ihnen zählen für die
    buffunabhängigen Werte, aber nicht für DPS und Schaden pro Treffer, bis der Buff in der Sim eingetragen ist.

### Wie oft

| Anlass | Was tun |
|---|---|
| **Jetzt einmal** | 30–60 Minuten Questen-Log als Grundabgleich |
| **Hotfix oder Patch, der Schamanen betrifft** (z. B. Maelstrom am 4./7. Dezember) | Export neu, plus 15–30 Minuten Log |
| **Neuer Zauberrang oder neues Talent** | Nur Export neu, kein Log nötig |
| **Neues Gear nur mit Werten** | Nur Export neu |
| **Neue Waffe oder neues Item mit Proc** | 30 Minuten Log, um die Proc-Rate zu messen |
| **Level 60 / Raid-Start (ab 9. Dezember)** | Ein Boss-Log aus dem ersten Raid. Gegen +3-Bosse gelten andere Regeln (Streifschläge 40 %, Parry, Krit-Unterdrückung, Level-Resistenz), die man beim Questen nicht sehen kann |
| **Sim und Details/Recount weichen um mehr als 5 % ab** | Log schicken, dann suchen wir die Ursache |
