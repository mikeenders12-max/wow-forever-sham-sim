# Annahmen-Liste und Code-Prüfung

Stand: 6. Dezember 2026, Client 1.60.1 (Build 71139), geprüft an Mikes Troll-Schamane Level 52.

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

- **Zauberkrit:** Sim 10,33 %, dein Charakterfenster 12,64 %. Es fehlen 2,3 %. Zwei mögliche Ursachen:
  (a) In Forever zählt „Improves your chance to get a critical strike by X %“ von Items auch für Zauber (du trägst 2 %),
  oder (b) Int gibt auf Level 52 mehr Zauberkrit als angenommen. Auswirkung auf DPS klein (etwa 0,2–0,5 %),
  aber Elemental Devastation hängt daran. **Prüfung siehe Abschnitt 4, Test A.**

---

## 2. Annahmen nach Bereich

### Charakterwerte

| Mechanik | Wert in der Sim | Stufe | Quelle / Bemerkung |
|---|---|---|---|
| Grundwerte Level 52 (Troll) | Str 77, Agi 48, Sta 82, Int 71, Spi 87 | ✅ | Dein Export |
| Grundwerte Level 60 | aus Zwergen-Log | 📊 | EV-0181 |
| Grundwerte andere Level | linear zwischen 1, 52 und 60 | 🔴 | Für andere Level/Twinks ungenau; dein Export überschreibt sie |
| Rassenboni | Classic | 🟡 | Skyborne geschätzt 🔴 |
| AP-Formel | 2·Level + 2·Str − 20 + Int | ✅ | Charakterfenster exakt |
| Agi pro 1 % Krit | 20 auf 60, auf 52 = 18 | ✅ auf 52 | Andere Level: lineare Skalierung 🔴 |
| Int pro 1 % Zauberkrit | 59,5 auf 60, auf 52 = 53,6 | 🔴 | **Abweichung 2,3 %**, siehe oben |
| Grund-Zauberkrit / Grund-Nahkampfkrit | 2,2 % / 1,7 % | 🟡 | |
| Grund-Mana | 1323 auf 52, 1520 auf 60 | ✅ / 📊 | übrige Level geschätzt 🔴 |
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

### Zauber

| Mechanik | Wert | Stufe | Bemerkung |
|---|---|---|---|
| **Lightning Bolt / Earth Shock Ränge** | aus Tooltips Level 60 zurückgerechnet (ohne Concussion und Zauberschaden); LB R10 342–381, ES R7 517–545 | ✅ | Export 2026-12-20. Vorher enthielt die Tabelle den Zauberschaden von Level 52 (doppelt gezählt), LB R10 war Classic 428–477 |
| **Flame Shock / Fire Nova Ränge** | aus Tooltips Level 60 zurückgerechnet (Call of Flame 15 %, Trial by Fire 20 %, Zauberschaden 120) | ✅ | Flame Shock bekam vorher fälschlich Concussion statt Call of Flame; Call of Flame verlängert den DoT um 3 s je Punkt; Trial by Fire −2 s Abklingzeit und +10 % je Punkt |
| Searing Totem | Grundwerte Classic; Tooltips zeigen genau ×1,2 (Call of Flame sagt 15 %) | 🔴 | Ein Kampflog mit Searing Totem klärt das |
| Maelstrom-Schadensbonus | multiplikativ zu Concussion (3 Stapel: Tooltip genau ×1,45) | ✅ | Export 2026-12-20 mit/ohne Stapel |
| Ränge ES, FS, LB, LS, Searing, Fire Nova | Schaden und Mana aus deinen Tooltips | ✅ | Höchste Ränge (ES R7, FS R5, LB R10, LS R7, Searing R6) 🟡 |
| Zauber-Trefferchance | 96 % gleiches Level, 83 % gegen +3, max. 99 % | 🟡 | |
| Zauberkrit-Schaden | 150 % | 🟡 | |
| Level-Resistenz | 8 je Level über dir, Ø 0,75·R/(5·Level) | 🟡 | neu, nur gegen höhere Ziele |
| Koeffizient Earth Shock | 0,386 | 🟡 | |
| Koeffizient Flame Shock | 0,214 direkt, 0,10 DoT | 🔴 | |
| Koeffizient Lightning Bolt | Zauberzeit / 3,5 (0,714) | 🟡 | |
| Koeffizient Lightning Shield / Searing / Fire Nova / Flametongue | 0,1 / 0,08 / 0,214 / 0,10 | ✅ / 🔴 | Lightning Shield aus Tooltip Level 60 (R7 210 bei 120 Zauberschaden) und Kampflog, Rest geschätzt |
| Searing Totem | Schlag alle 2,5 s, erster nach 0,5 s, **kann nicht kritten** | 🔴 | per Log prüfbar |
| Flametongue | **kann nicht kritten**, Spanne gilt für Tempo 1,5 bis 4,0 | 🔴 | |
| Lightning Shield | 3 Ladungen, höchstens eine Kugel alle 3,3 s, kein Krit | ✅ | Kampflog 2026-12-20: Treffer 3,16 s nach einer Kugel löste nicht aus, nach 3,47 s schon |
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
| Maelstrom-Hotfix (Zauber-Hit, LB-Schaden) | 1/3/5/7/9 %, 3–15 % je Stapel | 📜 | Blizzard-Entwicklernotizen, im Spiel noch nicht bestätigt |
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
| Warchief's Blessing | +15 % Nahkampftempo, +10 mp5 | ✅ |
| Andere Klassen-Buffs, Weltbuffs, Elixiere, Essen, Tränke | Classic-Werte | 🟡 |

Forever hat viele Klassen überarbeitet. Bei Buffs anderer Klassen (Battle Shout, Blessing of Might, Mark of the Wild …)
lohnt ein Blick in den Buff-Tooltip, wenn du sie bekommst.

### Kampfablauf beim Questen

| Annahme | Stufe |
|---|---|
| 10 Mobs am Stück, 4 s Laufweg, am Ende auf volles Mana trinken | 🔴 |
| Trinkrate nach Level (Classic-Getränke) | 🔴 |
| Mob schlägt alle 2,0 s und trifft zu 85 % (Lightning Shield, Stormstrike-Reset) | ✅ Kampflog 2026-12-20: 2,0 s, 82,5 % |
| DPS = Schaden ohne Overkill / Zeit bis zum Kill | ✅ Logik |

---

## 3. Was die Sim bewusst nicht abbildet

- Stormstrike-Reset durch Improved Stormstrike bei eigenem Dodge/Parry (leicht zu deinen Ungunsten)
- Resistenzen einzelner Mobs gegen Natur/Feuer (nur die Level-Resistenz)
- Laufwege während des Kampfs, Mob flieht, Adds
- Zwei Waffen (Dual Wield)

---

## 4. Im Spiel prüfen: schnelle Tests ohne Kampflog

Diese Tests dauern je ein bis zwei Minuten und klären die wichtigsten 🔴-Punkte.

**Test A – Zauberkrit (offene Abweichung):** Charakterfenster, Reiter mit Zauberkrit öffnen, Wert notieren.
Dann die **Azurite Fists** (1 % Krit) ausziehen. Sinkt der Zauberkrit um 1 %, zählen Krit-Items in Forever auch für Zauber.
Sinkt er nicht, liegt es an Int. Schick mir beide Werte.

**Test B – Maelstrom-Hotfix:** Neuer `/enhexport` (Buffs dürfen aktiv sein). Im Export steht dann `spellHit`. Mit Maelstrom 1/5 muss er von 5 auf 6 steigen,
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
