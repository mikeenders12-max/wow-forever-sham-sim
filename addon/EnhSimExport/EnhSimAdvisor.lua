-- EnhSim Advisor: Stat Weights aus dem Sim importieren, Upgrades im Item-Tooltip anzeigen,
-- Dungeon-/Boss-Fenster mit Upgrade-Prozenten gegenüber der angelegten Ausrüstung.
--   /enhsim          Fenster mit Dungeons und Bossen
--   /enhsim import   Weights-String aus dem Sim einfügen (eine oder mehrere ENHSIM1-Zeilen = Profile)
--   /enhsim profil   zum nächsten Gewichte-Profil wechseln (oder /enhsim profil <Name>)
--   /enhsim wald     Wald-/Grasland-Bonus (dreifache Item-Effekte) an/aus
--   /enhsim status   aktuelle Weights anzeigen

local ADDON = "EnhSimAdvisor"
local EXPERTISE_PER_POINT = 0.25

local function db()
  EnhSimExportDB = EnhSimExportDB or {}
  return EnhSimExportDB
end

local function call(fn, ...)
  if type(fn) ~= "function" then return nil end
  local ok, a, b, c, d, e, f, g, h, i, j = pcall(fn, ...)
  if ok then return a, b, c, d, e, f, g, h, i, j end
  return nil
end

local function fmt(x, d)
  return (string.format("%." .. (d or 1) .. "f", x):gsub("%.", ","))
end

-- Weights ---------------------------------------------------------------------

-- ENHSIM1;lvl=52;dps=210.5;dpsap=0.0712;ppm=1;scen=Questen;prof=PvE;agi=1.4;ap=1;...
local function parseWeights(str)
  str = (str or ""):gsub("%s+", "")
  if not str:find("^ENHSIM1;") then return nil, "Kein EnhSim-String (beginnt mit ENHSIM1;)" end
  local w = { w = {} }
  for k, v in str:gmatch("([%w]+)=([^;]*)") do
    if k == "lvl" then w.lvl = tonumber(v)
    elseif k == "dps" then w.dps = tonumber(v)
    elseif k == "dpsap" then w.dpsap = tonumber(v)
    elseif k == "ppm" then w.ppm = tonumber(v)
    elseif k == "scen" then w.scen = v
    elseif k == "prof" then w.prof = v
    else w.w[k] = tonumber(v) end
  end
  if not w.w.ap or not w.dpsap or w.dpsap <= 0 then return nil, "Werte fehlen (ap, dpsap)" end
  return w
end

-- Mehrere Profile (z. B. PvE, PvP-Leveln, PvP-Set): jede ENHSIM1-Zeile ist ein Profil
local function parseWeightSet(str)
  str = (str or ""):gsub("%s+", "")
  local list, pos = {}, 1
  while true do
    local a = str:find("ENHSIM1;", pos, true)
    if not a then break end
    local b = str:find("ENHSIM1;", a + 8, true)
    local W, err = parseWeights(str:sub(a, (b or 0) - 1))
    if not W then return nil, err end
    W.prof = W.prof or W.scen or "Standard"
    list[#list + 1] = W
    if not b then break end
    pos = b
  end
  if #list == 0 then return nil, "Kein EnhSim-String (beginnt mit ENHSIM1;)" end
  return list
end

-- Gespeichert: db().profiles[Name] = Weights, db().profileOrder = { Namen }, db().active = Name
local function profiles()
  local d = db()
  if not d.profiles then
    d.profiles, d.profileOrder = {}, {}
    if d.weights then
      local name = d.weights.prof or d.weights.scen or "Standard"
      d.weights.prof = name
      d.profiles[name] = d.weights
      d.profileOrder[1] = name
      d.active = name
    end
    d.weights = nil
  end
  return d.profiles, d.profileOrder
end

local function weights()
  local p, order = profiles()
  local d = db()
  if d.active and p[d.active] then return p[d.active] end
  d.active = order[1]
  return d.active and p[d.active] or nil
end

local function setProfile(name)
  local p, order = profiles()
  if not name then
    -- nächstes Profil
    local i = 0
    for j, n in ipairs(order) do if n == db().active then i = j end end
    name = order[(i % math.max(1, #order)) + 1]
  else
    local low = name:lower()
    for _, n in ipairs(order) do if n:lower() == low or n:lower():find(low, 1, true) == 1 then name = n break end end
  end
  if not name or not p[name] then return nil end
  db().active = name
  return p[name]
end

local function storeProfiles(list)
  local p, order = profiles()
  for _, W in ipairs(list) do
    if not p[W.prof] then order[#order + 1] = W.prof end
    p[W.prof] = W
  end
  -- aktives Profil behalten, falls es im Import vorkommt, sonst das erste importierte
  local keep = false
  for _, W in ipairs(list) do if W.prof == db().active then keep = true end end
  if not keep then db().active = list[1].prof end
end

-- Tooltip-Zeilen lesen ----------------------------------------------------------

local scan = CreateFrame("GameTooltip", ADDON .. "Scan", nil, "GameTooltipTemplate")

local function linesFromInfo(info)
  if type(info) ~= "table" or not info.lines then return nil end
  local out = {}
  for _, l in ipairs(info.lines) do
    if l.leftText and l.leftText ~= "" then out[#out + 1] = l.leftText end
  end
  return out
end

local function linesFromScan(setter, ...)
  scan:SetOwner(WorldFrame, "ANCHOR_NONE")
  scan:ClearLines()
  if not pcall(setter, scan, ...) then return nil end
  local out = {}
  for i = 1, scan:NumLines() do
    local fs = _G[ADDON .. "ScanTextLeft" .. i]
    local t = fs and fs:GetText()
    if t and t ~= "" then out[#out + 1] = t end
  end
  return out
end

local function linesForLink(link)
  local lines
  if C_TooltipInfo and C_TooltipInfo.GetHyperlink then lines = linesFromInfo(call(C_TooltipInfo.GetHyperlink, link)) end
  return lines or linesFromScan(scan.SetHyperlink, link)
end

local function linesForSlot(slot)
  local lines
  if C_TooltipInfo and C_TooltipInfo.GetInventoryItem then lines = linesFromInfo(call(C_TooltipInfo.GetInventoryItem, "player", slot)) end
  return lines or linesFromScan(scan.SetInventoryItem, "player", slot)
end

-- Werte aus dem Tooltip (dieselben Regeln wie im Sim, src/import.ts und src/effects.ts) ----

local WORDS = { strength = "str", agility = "agi", stamina = "sta", intellect = "int", spirit = "spi", armor = "armor" }

local function clean(s)
  s = s:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("|4([^:;]+):[^;]*;", "%1")
  return (s:match("^%s*(.-)%s*$"))
end

local function equipStats(low, add)
  local n = low:match("%+(%d+) attack power")
  if n and (low:find("attack power, %a+ against") or not (low:find("when fighting") or low:find("in cat") or low:find("bear") or low:find("against") or low:find("ranged"))) then add("ap", tonumber(n)) end
  n = low:match("critical strike by ([%d%.]+)%%")
  if n and not low:find("spells") then add("crit", tonumber(n)) end
  -- nur Nahkampf und Distanz: Krit zählt sonst auch für Zauber, der negative Zauberteil hebt das auf
  n = low:match("critical strike with melee and ranged attacks by ([%d%.]+)%%")
  if n then add("crit", tonumber(n)); add("spellCrit", -tonumber(n)) end
  n = low:match("increases your attack speed and casting speed by ([%d%.]+)%%")
  if n then add("haste", tonumber(n)) end
  n = low:match("your spells pierce (%d+) magical resistance") or low:match("decreases the magical resistances of your spell targets by (%d+)")
  if n then add("spellPen", tonumber(n)) end
  n = low:match("damage and healing done by up to (%d+) for all magical spells")
  if n then add("spellPower", tonumber(n)) end
  n = low:match("critical strike with spells by ([%d%.]+)%%")
  if n then add("spellCrit", tonumber(n)) end
  n = low:match("chance to hit by ([%d%.]+)%%")
  if n and not (low:find("ranged") or low:find("spells")) then add("hit", tonumber(n)) end
  n = low:match("chance to hit with spells by ([%d%.]+)%%")
  if n then add("spellHit", tonumber(n)) end
  n = low:match("to be dodged or parried by ([%d%.]+)%%")
  if n then add("expertise", tonumber(n) / EXPERTISE_PER_POINT) end
  n = low:match("magical spells and effects by up to (%d+)")
  if n and not (low:find("humanoids") or low:find("undead") or low:find("demons") or low:find("beasts") or low:find("elementals") or low:find("dragonkin") or low:find("increases healing done by")) then add("spellPower", tonumber(n)) end
  n = low:match("healing done by up to %d+ and damage done by up to (%d+)")
  if n then add("spellPower", tonumber(n)) end
  n = low:match("increases spell damage and healing by up to (%d+)")
  if n then add("spellPower", tonumber(n)) end
  n = low:match("nature spells and effects by up to (%d+)")
  if n then add("natureSpellPower", tonumber(n)) end
  n = low:match("fire spells and effects by up to (%d+)")
  if n then add("fireSpellPower", tonumber(n)) end
  n = low:match("restores (%d+) mana per 5 sec")
  if n then add("mp5", tonumber(n)) end
end

local function cooldown(low)
  local mi, se = low:match("(%d+) min, (%d+) sec cooldown")
  if mi then return tonumber(mi) * 60 + tonumber(se) end
  local n, u = low:match("%((%d+) (%a+)%.? cooldown%)")
  if not n then n, u = low:match("(%d+) (%a+)%.? cooldown") end
  if not n then return nil end
  n = tonumber(n)
  if u:find("^min") then return n * 60 elseif u:find("^hour") then return n * 3600 end
  return n
end

-- Schaden aus dem Wirkungstext (nur der erste Satz, danach folgen Boni gegen einzelne Gegner)
local function procDamage(body)
  local t = body:gsub("%s*%([^()]*cooldown%)", ""):gsub("%s*%(proc chance[^()]*%)", "")
  local stop = t:find("%.%s+%a")
  if stop then t = t:sub(1, stop - 1) end
  if t:find("%f[%a]heals?%f[%A]") or t:find("restores") or t:find("reduces") or t:find("absorb") or t:find("^increas") then return nil end
  local n = t:match("bleed for (%d+) damage")
  if n then return tonumber(n) end
  local per, iv, dur = t:match("(%d+) %a* ?damage every (%d+) sec.- for (%d+) sec")
  if not per then per, iv, dur = t:match("(%d+) health every (%d+) sec.- for (%d+) sec") end
  if not per then per, iv, dur = t:match("(%d+) health and mana every (%d+) sec.- for (%d+) sec") end
  if per then return tonumber(per) * math.floor(tonumber(dur) / tonumber(iv)) end
  local a, b = t:match("steals? (%d+) to (%d+) life")
  if a then return (tonumber(a) + tonumber(b)) / 2 end
  a = t:match("steals? (%d+) life")
  if a then return tonumber(a) end
  local extra = tonumber(t:match("additional (%d+) %a* ?damage over %d+ sec") or "") or 0
  t = t:gsub(" or %a+ damage", " damage")
  a, b = t:match("(%d+) to (%d+) %a* ?damage")
  if a then return (tonumber(a) + tonumber(b)) / 2 + extra end
  a = t:match("(%d+) %a* ?damage")
  return a and tonumber(a) + extra
end

-- Auslöser: { Muster, jeder Treffer? } (wie PROC_TRIGGERS in src/import.ts)
local PROC_TRIGGERS = {
  { "^chance on hit:%s*(.*)$" }, { "^chance on melee hit:%s*(.*)$" }, { "^equip: chance on hit:?%s*(.*)$" }, { "^equip: chance on melee hit:?%s*(.*)$" },
  { "^equip: attacks have a chance to (.*)$" }, { "^equip: your attacks have a chance to (.*)$" },
  { "^equip: melee attacks have a chance to (.*)$" }, { "^equip: melee and ranged attacks have a chance to (.*)$" },
  { "^equip: chance to (discharge .*)$" }, { "^equip: chance to (decapitate .*)$" },
  { "^equip: chance on harmful spell ?cast to (.*)$" }, { "^equip: chance on landing a damaging spell to (.*)$" }, { "^equip: harmful spell casts have a chance to (.*)$" },
  { "^equip: melee attacks with this weapon (deal %d.*)$", true }, { "^equip: your melee weapon attacks (deal %d.*)$", true },
  { "^equip: (adds %d+ %a+ damage) to your melee attacks", true }, { "^equip: harmful spell casts (sear the target for %d.*)$", true },
  { "^equip: spells and attacks (deal %d.*)$", true },
}

-- { Ø Schaden, Procs pro Minute oder 0 } aus einer Tooltip-Zeile
local function damageProc(low, speed)
  for _, p in ipairs(PROC_TRIGGERS) do
    local body = low:match(p[1])
    if body then
      local dmg = procDamage(body)
      if not dmg then return nil end
      local chance = p[2] and 100 or tonumber(low:match("proc chance: ([%d%.]+)%%") or "")
      return { dmg, chance and chance / 100 * 60 / speed or 0 }
    end
  end
end

-- Ergebnis: { s = Werte, forest = Zusatzwerte in Wald/Grasland, procs = {{Ø Schaden, PPM oder 0}}, wdps = Waffen-DPS }
local function parseItem(lines)
  local r = { s = {}, forest = {}, procs = {} }
  local function adder(t) return function(k, v) t[k] = (t[k] or 0) + v end end
  local add = adder(r.s)
  local speed = 3
  for _, raw in ipairs(lines or {}) do
    local sp = clean(raw):lower():match("speed (%d+[%.,]%d+)")
    if sp then speed = tonumber((sp:gsub(",", "."))) end
  end
  for i, raw in ipairs(lines or {}) do
    local line = clean(raw)
    local low = line:lower()
    local sign, n, word = line:match("^([%+%-])(%d+) (%a+)$")
    if sign and WORDS[word:lower()] then
      add(WORDS[word:lower()], tonumber(n) * (sign == "-" and -1 or 1))
    else
      local arm = low:match("^(%d+) armor$")
      if arm then add("armor", tonumber(arm)) end
      local d = low:match("%(([%d%.,]+) damage per second%)")
      if d then r.wdps = tonumber((d:gsub(",", "."))) end
      local mp = low:match("^restores %+?(%d+) mana per 5 sec")
      if mp then add("mp5", tonumber(mp)) end
      local onHit = low:match("^chance on hit:%s*(.*)$") or low:match("^equip: chance on m?e?l?e?e? ?hit:?%s*(.*)$")
      if onHit then
        -- Buffs auf Zeit (Tempo, AP): Mittelwert kommt beim Bewerten mit der Proc-Rate
        local bdur = tonumber(onHit:match("for (%d+) sec") or "")
        if bdur and not (onHit:find("enemy's") or onHit:find("target's") or onHit:find("reduc") or onHit:find("slow")) then
          local bs = {}
          local h = onHit:match("attack speed by (%d+)%%"); if h then bs.haste = tonumber(h) end
          local ap = onHit:match("attack power by (%d+)"); if ap then bs.ap = tonumber(ap) end
          local st = onHit:match("strength by (%d+)"); if st then bs.str = tonumber(st) end
          local ag = onHit:match("agility by (%d+)"); if ag then bs.agi = tonumber(ag) end
          if next(bs) then r.buffs = r.buffs or {}; r.buffs[#r.buffs + 1] = { bdur, bs } end
        end
        r.procs[#r.procs + 1] = damageProc(low, speed)
      elseif low:find("^equip:") then
        equipStats(low, add)
        r.procs[#r.procs + 1] = damageProc(low, speed)
        if low:find("tripled in forest and grassland") then
          local f = adder(r.forest)
          equipStats(low:gsub("this effect is tripled.*$", ""), function(k, v) f(k, 2 * v) end)
        end
      elseif low:find("^use:") then
        local cd = cooldown(low) or cooldown(clean(lines[i + 1] or ""):lower())
        local dur = tonumber(low:match("for (%d+) sec") or "")
        if cd and cd > 0 then
          local up = dur and math.min(1, dur / cd) or 0
          local any = false
          for pat, k in pairs({ ["attack power by (%d+)"] = "ap", ["strength by (%d+)"] = "str", ["agility by (%d+)"] = "agi", ["intellect by (%d+)"] = "int", ["spirit by (%d+)"] = "spi", ["attack speed by (%d+)%%"] = "haste", ["spell hit chance by (%d+)%%"] = "spellHit", ["damage and healing done by magical spells and effects by up to (%d+)"] = "spellPower", ["damage done by magical spells and effects by up to (%d+)"] = "spellPower", ["critical strike chance against them by (%d+)%%"] = "crit" }) do
            local v = low:match(pat)
            if v and up > 0 then add(k, tonumber(v) * up); any = true end
          end
          local mana, every = low:match("restoring (%d+) mana every (%d+) sec")
          if mana and up > 0 then add("mp5", tonumber(mana) / tonumber(every) * 5 * up); any = true end
          if not any and not (low:find("heal") or low:find("restor")) then
            local per2, iv2 = low:match("(%d+) %a* ?damage every (%d+) sec")
            local lasts = tonumber(low:match("lasts for (%d+) sec") or "")
            if per2 and lasts then
              r.procs[#r.procs + 1] = { tonumber(per2) * math.floor(lasts / tonumber(iv2)), 60 / cd }
            else
              local extra = tonumber(low:match("additional (%d+) %a* ?damage over %d+ sec") or "") or 0
              for _, verb in ipairs({ "causing", "dealing", "inflicts?", "burning .- for" }) do
                local a, b = low:match(verb .. " (%d+) to (%d+) t?o?t?a?l? ?%a* ?damage")
                local c = low:match(verb .. " (%d+) %a* ?damage")
                if a or c then
                  r.procs[#r.procs + 1] = { (a and (tonumber(a) + tonumber(b)) / 2 or tonumber(c)) + extra, 60 / cd }
                  break
                end
              end
            end
          end
        end
      end
    end
  end
  return r
end

-- Bewertung in AP-Äquivalent
local function score(item, W)
  local w = W.w
  local sum = 0
  local function stats(t)
    for k, v in pairs(t) do
      local val = (k == "expertise") and v * EXPERTISE_PER_POINT or v
      sum = sum + val * (w[k] or 0)
    end
  end
  stats(item.s)
  if db().forest then stats(item.forest or {}) end
  if item.wdps then sum = sum + item.wdps * (w.weaponDps or 0) end
  for _, b in ipairs(item.buffs or {}) do
    local bppm = (b[3] and b[3] > 0) and b[3] or (W.ppm or 1)
    local up = 1 - math.exp(-bppm * b[1] / 60)
    for k, v in pairs(b[2]) do sum = sum + v * up * (w[k] or 0) end
  end
  for _, p in ipairs(item.procs or {}) do
    local ppm = (p[2] and p[2] > 0) and p[2] or (W.ppm or 1)
    sum = sum + (ppm / 60) * p[1] / W.dpsap
  end
  return sum
end

-- Slots ------------------------------------------------------------------------

local LOC_SLOTS = {
  INVTYPE_HEAD = { 1 }, INVTYPE_NECK = { 2 }, INVTYPE_SHOULDER = { 3 }, INVTYPE_CLOAK = { 15 }, INVTYPE_CHEST = { 5 }, INVTYPE_ROBE = { 5 },
  INVTYPE_WRIST = { 9 }, INVTYPE_HAND = { 10 }, INVTYPE_WAIST = { 6 }, INVTYPE_LEGS = { 7 }, INVTYPE_FEET = { 8 },
  INVTYPE_FINGER = { 11, 12 }, INVTYPE_TRINKET = { 13, 14 }, INVTYPE_2HWEAPON = { 16 }, INVTYPE_WEAPON = { 16 },
  INVTYPE_WEAPONMAINHAND = { 16 }, INVTYPE_SHIELD = { 17 }, INVTYPE_HOLDABLE = { 17 }, INVTYPE_WEAPONOFFHAND = { 17 },
  INVTYPE_RELIC = { 18 },
}
local LOOT_SLOTS = {
  head = { 1 }, neck = { 2 }, shoulder = { 3 }, back = { 15 }, chest = { 5 }, wrist = { 9 }, hands = { 10 }, waist = { 6 },
  legs = { 7 }, feet = { 8 }, finger = { 11, 12 }, trinket = { 13, 14 }, twoHand = { 16 }, mainHand = { 16 }, oneHand = { 16 },
  offHand = { 17 }, shield = { 17 }, heldInOffHand = { 17 }, relic = { 18 },
}

local equippedCache = {}
local function equipped(slot)
  local link = GetInventoryItemLink("player", slot)
  if not link then return nil end
  local c = equippedCache[slot]
  if c and c.link == link then return c end
  local id = tonumber(link:match("item:(%d+)"))
  -- Verzauberungen bleiben beim Wechsel nicht erhalten, deshalb ohne „Enchanted:“ bewerten
  local lines = {}
  for _, l in ipairs(linesForSlot(slot) or {}) do if not l:find("^Enchanted:") then lines[#lines + 1] = l end end
  c = { link = link, id = id, item = parseItem(lines) }
  equippedCache[slot] = c
  return c
end

local ev = CreateFrame("Frame")
ev:RegisterEvent("PLAYER_EQUIPMENT_CHANGED")
ev:SetScript("OnEvent", function() equippedCache = {} end)

-- Waffenart: "2h", "1h" (Waffenhand), "oh" (Schild/Nebenhand-Gegenstand), "ohw" (Nebenhand-Waffe)
local LOC_KIND = {
  INVTYPE_2HWEAPON = "2h", INVTYPE_WEAPON = "1h", INVTYPE_WEAPONMAINHAND = "1h",
  INVTYPE_SHIELD = "oh", INVTYPE_HOLDABLE = "oh", INVTYPE_WEAPONOFFHAND = "ohw",
}
local LOOT_KIND = { twoHand = "2h", oneHand = "1h", mainHand = "1h", shield = "oh", heldInOffHand = "oh", offHand = "ohw" }

local function wearingTwoHand()
  local link = GetInventoryItemLink("player", 16)
  if not link then return false end
  local getInfo = (C_Item and C_Item.GetItemInfoInstant) or GetItemInfoInstant
  local _, _, _, loc = call(getInfo, link)
  return loc == "INVTYPE_2HWEAPON"
end

local function slotScore(slot, W)
  local e = equipped(slot)
  return e and score(e.item, W) or 0, e
end

-- Gewinn gegenüber dem angelegten Item: AP-Äquivalent, DPS, % der DPS.
-- Ringe/Schmuck: gegen das schwächere. Waffen: Zweihand ersetzt Waffen- und Schildhand;
-- Schildhand-Items gehen nur mit Einhandwaffe; Nebenhand-Waffen kann ein Schamane nicht führen.
local function compare(slots, item, itemId, W, kind)
  local c = { gainAp = 0, dps = 0, pct = 0 }
  for _, s in ipairs(slots) do
    local e = equipped(s)
    if e and itemId and e.id == itemId then c.same = true end
  end
  local base
  if kind == "ohw" then
    c.blocked = "Nebenhand-Waffe, Schamanen können nicht beidhändig kämpfen"
  elseif kind == "oh" and wearingTwoHand() then
    c.blocked = "nur mit Einhandwaffe (du trägst eine Zweihandwaffe)"
  elseif kind == "2h" then
    base = slotScore(16, W) + slotScore(17, W)
  else
    for _, s in ipairs(slots) do
      local sc = slotScore(s, W)
      if base == nil or sc < base then base = sc end
    end
  end
  if c.blocked then return c end
  c.gainAp = score(item, W) - (base or 0)
  c.dps = c.gainAp * W.dpsap
  c.pct = (W.dps and W.dps > 0) and c.dps / W.dps * 100 or 0
  if kind == "1h" and wearingTwoHand() then c.note = "ohne Schild/Nebenhand gerechnet" end
  return c
end

local function gainText(c)
  if c.same then return "|cffaaaaaaangelegt|r" end
  if c.blocked then return "|cff999999" .. c.blocked .. "|r" end
  local col = c.dps > 0.05 and "|cff33ff33" or (c.dps < -0.05 and "|cffff5555" or "|cffaaaaaa")
  return string.format("%s%s%s DPS (%s%s %%)|r", col, c.dps >= 0 and "+" or "", fmt(c.dps), c.pct >= 0 and "+" or "", fmt(c.pct))
end

-- Tooltip ----------------------------------------------------------------------

local itemCache = {}
local function itemFromLink(link)
  local c = itemCache[link]
  if not c then
    c = parseItem(linesForLink(link) or {})
    itemCache[link] = c
  end
  return c
end

local function onTooltip(tt)
  local W = weights()
  if not W or not tt or not tt.GetItem then return end
  local _, link = tt:GetItem()
  if not link then return end
  local getInfo = (C_Item and C_Item.GetItemInfoInstant) or GetItemInfoInstant
  local _, _, _, loc = call(getInfo, link)
  local slots = loc and LOC_SLOTS[loc]
  if not slots then return end
  local id = tonumber(link:match("item:(%d+)"))
  local c = compare(slots, itemFromLink(link), id, W, LOC_KIND[loc])
  tt:AddLine("EnhSim" .. (W.prof and (" (" .. W.prof .. ")") or "") .. ": " .. gainText(c))
  if c.note then tt:AddLine("|cff999999EnhSim: " .. c.note .. "|r") end
  if tt.Show then tt:Show() end
end

if TooltipDataProcessor and TooltipDataProcessor.AddTooltipPostCall and Enum and Enum.TooltipDataType then
  TooltipDataProcessor.AddTooltipPostCall(Enum.TooltipDataType.Item, function(tt) pcall(onTooltip, tt) end)
else
  for _, tt in ipairs({ GameTooltip, ItemRefTooltip, ShoppingTooltip1, ShoppingTooltip2 }) do
    if tt then pcall(tt.HookScript, tt, "OnTooltipSetItem", function(self) pcall(onTooltip, self) end) end
  end
end

-- Dungeon-Fenster ----------------------------------------------------------------

local win, selected

local function lootItem(id)
  local d = EnhSimLoot and EnhSimLoot.items[id]
  if not d then return nil end
  local procs = {}
  for _, p in ipairs(d[7] or {}) do procs[#procs + 1] = { p[1], p[2] } end
  local wdps = d[6] and ((d[6][1] + d[6][2]) / 2 / d[6][3]) or nil
  return { name = d[1], q = d[2], slot = d[3], req = d[4], sub = d[8], item = { s = d[5] or {}, forest = d[9] or {}, procs = procs, wdps = wdps, buffs = d[10] } }
end

local function wearable(it, level)
  if it.sub == "mail" and level < 40 then return false end
  return true
end

-- Alle Items eines Dungeons bewerten: { boss = { {id, data, cmp} } }, bestes % (nur benutzbare)
local function evalInstance(inst, W, level)
  local out, best = {}, nil
  for _, b in ipairs(inst[5]) do
    local list = {}
    for _, id in ipairs(b[2]) do
      local it = lootItem(id)
      if it and wearable(it, level) then
        local c = compare(LOOT_SLOTS[it.slot] or {}, it.item, id, W, LOOT_KIND[it.slot])
        list[#list + 1] = { id = id, it = it, c = c }
        if it.req <= level and not c.same and not c.blocked and (best == nil or c.pct > best) then best = c.pct end
      end
    end
    table.sort(list, function(a, b2)
      if (a.c.blocked ~= nil) ~= (b2.c.blocked ~= nil) then return b2.c.blocked ~= nil end
      return a.c.dps > b2.c.dps
    end)
    out[#out + 1] = { name = b[1], list = list }
  end
  return out, best
end

local function itemIcon(id)
  if C_Item and C_Item.GetItemIconByID then local t = call(C_Item.GetItemIconByID, id); if t then return t end end
  if GetItemIcon then local t = call(GetItemIcon, id); if t then return t end end
  return "Interface\\Icons\\INV_Misc_QuestionMark"
end

local function qualityHex(q)
  local c = ITEM_QUALITY_COLORS and ITEM_QUALITY_COLORS[q]
  return (c and c.hex) or "|cffffffff"
end

local function qualityRGB(q)
  local c = ITEM_QUALITY_COLORS and ITEM_QUALITY_COLORS[q]
  if c then return c.r, c.g, c.b end
  return 0.6, 0.6, 0.6
end

local SLOT_LABEL = {
  head = "Kopf", neck = "Hals", shoulder = "Schultern", back = "Rücken", chest = "Brust", wrist = "Handgelenke", hands = "Hände",
  waist = "Taille", legs = "Beine", feet = "Füße", finger = "Ring", trinket = "Schmuck", twoHand = "Zweihand", oneHand = "Einhand",
  mainHand = "Waffenhand", offHand = "Nebenhand", shield = "Schild", heldInOffHand = "Schildhand", relic = "Totem",
}
-- Gruppen für die Übersicht „Beste Upgrades je Slot“
local SLOT_GROUP = {
  head = "Kopf", neck = "Hals", shoulder = "Schultern", back = "Rücken", chest = "Brust", wrist = "Handgelenke", hands = "Hände",
  waist = "Taille", legs = "Beine", feet = "Füße", finger = "Ringe", trinket = "Schmuck", twoHand = "Waffe", oneHand = "Waffe",
  mainHand = "Waffe", shield = "Schildhand", heldInOffHand = "Schildhand", relic = "Totem",
}
local GROUP_ORDER = { "Waffe", "Kopf", "Hals", "Schultern", "Rücken", "Brust", "Handgelenke", "Hände", "Taille", "Beine", "Füße", "Ringe", "Schmuck", "Schildhand", "Totem" }
local GROUP_SLOTS = { Waffe = { 16 }, Kopf = { 1 }, Hals = { 2 }, Schultern = { 3 }, ["Rücken"] = { 15 }, Brust = { 5 }, Handgelenke = { 9 }, ["Hände"] = { 10 }, Taille = { 6 }, Beine = { 7 }, ["Füße"] = { 8 }, Ringe = { 11, 12 }, Schmuck = { 13, 14 }, Schildhand = { 17 }, Totem = { 18 } }

local STAT_SHORT = { armor = "Rüstung", str = "Stä", agi = "Bew", sta = "Aus", int = "Int", spi = "Wil", ap = "AP", crit = "% Krit", hit = "% Hit", spellPower = "ZM", natureSpellPower = "Natur", fireSpellPower = "Feuer", mp5 = "mp5", haste = "% Tempo", expertise = "Exp", spellCrit = "% ZKrit", spellHit = "% ZHit", spellPen = "ZDurchschlag" }
local STAT_ORDER = { "str", "agi", "int", "spi", "sta", "armor", "ap", "crit", "hit", "haste", "expertise", "spellPower", "natureSpellPower", "fireSpellPower", "spellCrit", "spellHit", "spellPen", "mp5" }

local function statSummary(it)
  local parts = {}
  if it.item.wdps then parts[#parts + 1] = fmt(it.item.wdps) .. " DPS" end
  for _, k in ipairs(STAT_ORDER) do
    local v = it.item.s[k]
    if v and math.abs(v) >= 0.05 then
      local n = (k == "expertise") and v * EXPERTISE_PER_POINT or v
      local d = (math.floor(n) == n) and 0 or 1
      parts[#parts + 1] = (n > 0 and "+" or "") .. fmt(n, d) .. " " .. STAT_SHORT[k]
    end
  end
  for _, b in ipairs(it.item.buffs or {}) do
    if b[2].haste then parts[#parts + 1] = "Proc +" .. b[2].haste .. " % Tempo" end
  end
  if #it.item.procs > 0 or (it.item.buffs and #it.item.buffs > 0 and not it.item.buffs[1][2].haste) then parts[#parts + 1] = "Effekt" end
  return table.concat(parts, ", ")
end

-- Fensteraufbau -------------------------------------------------------------------

local C = { bg = { 0.06, 0.06, 0.08, 0.85 }, card = { 1, 1, 1, 0.04 }, cardHover = { 1, 1, 1, 0.09 }, sel = { 1, 0.82, 0, 0.16 }, gold = { 1, 0.82, 0 }, green = { 0.25, 0.85, 0.3 }, grey = { 0.45, 0.45, 0.5 } }

local function tex(parent, layer, r, g, b, a)
  local t = parent:CreateTexture(nil, layer or "BACKGROUND")
  t:SetColorTexture(r, g, b, a)
  return t
end

local function text(parent, font, justify)
  local f = parent:CreateFontString(nil, "OVERLAY", font or "GameFontHighlightSmall")
  f:SetJustifyH(justify or "LEFT")
  f:SetWordWrap(false)
  return f
end

local function scrollArea(name, parent, width)
  local sf = CreateFrame("ScrollFrame", name, parent, "UIPanelScrollFrameTemplate")
  local child = CreateFrame("Frame", nil, sf)
  child:SetSize(width, 1)
  sf:SetScrollChild(child)
  return sf, child
end

-- Item-Zeile (Karte): Icon mit Qualitätsrahmen, Name, Werte/Quelle, Gewinn mit Balken
local itemRows, headRows, instRows = {}, {}, {}

local function itemRow(i, parent)
  local r = itemRows[i]
  if r then r:SetParent(parent) return r end
  r = CreateFrame("Button", nil, parent)
  r:SetHeight(44)
  r.bg = tex(r, "BACKGROUND", unpack(C.card))
  r.bg:SetAllPoints()
  r.border = tex(r, "BORDER", 0.6, 0.6, 0.6, 1)
  r.border:SetSize(36, 36)
  r.border:SetPoint("LEFT", 6, 0)
  r.icon = r:CreateTexture(nil, "ARTWORK")
  r.icon:SetSize(34, 34)
  r.icon:SetPoint("CENTER", r.border, "CENTER")
  r.icon:SetTexCoord(0.07, 0.93, 0.07, 0.93)
  r.name = text(r, "GameFontNormal")
  r.name:SetPoint("TOPLEFT", r.border, "TOPRIGHT", 8, -2)
  r.name:SetPoint("RIGHT", r, "RIGHT", -120, 0)
  r.sub = text(r, "GameFontDisableSmall")
  r.sub:SetPoint("BOTTOMLEFT", r.border, "BOTTOMRIGHT", 8, 2)
  r.sub:SetPoint("RIGHT", r, "RIGHT", -120, 0)
  r.gain = text(r, "GameFontNormal", "RIGHT")
  r.gain:SetPoint("TOPRIGHT", -8, -6)
  r.pct = text(r, "GameFontHighlightSmall", "RIGHT")
  r.pct:SetPoint("TOPRIGHT", r.gain, "BOTTOMRIGHT", 0, -2)
  r.barBg = tex(r, "ARTWORK", 1, 1, 1, 0.06)
  r.barBg:SetPoint("BOTTOMRIGHT", -8, 5)
  r.barBg:SetSize(100, 3)
  r.bar = tex(r, "OVERLAY", C.green[1], C.green[2], C.green[3], 0.9)
  r.bar:SetPoint("LEFT", r.barBg, "LEFT")
  r.bar:SetHeight(3)
  r:SetScript("OnEnter", function(self)
    self.bg:SetColorTexture(unpack(C.cardHover))
    if not self.itemId then return end
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    GameTooltip:SetHyperlink("item:" .. self.itemId)
    GameTooltip:Show()
  end)
  r:SetScript("OnLeave", function(self) self.bg:SetColorTexture(unpack(C.card)) GameTooltip:Hide() end)
  r:SetScript("OnClick", function(self)
    if self.itemId and IsModifiedClick and IsModifiedClick("CHATLINK") then
      local _, link = GetItemInfo(self.itemId)
      if link and ChatEdit_InsertLink then ChatEdit_InsertLink(link) end
    elseif self.onClick then self.onClick() end
  end)
  itemRows[i] = r
  return r
end

local function fillItem(r, e, subText, maxPct, level)
  r.itemId = e.id
  r.icon:SetTexture(itemIcon(e.id))
  r.border:SetColorTexture(qualityRGB(e.it.q))
  local req = e.it.req > level and string.format("  |cffff8080ab Level %d|r", e.it.req) or ""
  r.name:SetText(qualityHex(e.it.q) .. e.it.name .. "|r" .. req)
  r.sub:SetText(subText)
  local c = e.c
  r:SetAlpha((c.blocked or c.same) and 0.45 or 1)
  r.bar:Hide()
  r.barBg:Hide()
  if c.same then
    r.gain:SetText("|cffaaaaaaangelegt|r"); r.pct:SetText("")
  elseif c.blocked then
    r.gain:SetText("|cff999999nicht tragbar|r"); r.pct:SetText("|cff999999" .. (c.blocked:find("Einhand") and "nur mit Einhandwaffe" or "nicht beidhändig") .. "|r")
  else
    local up = c.dps > 0.05
    local col = up and "|cff40d84a" or (c.dps < -0.05 and "|cffff6060" or "|cffaaaaaa")
    r.gain:SetText(string.format("%s%s%s DPS|r", col, c.dps >= 0 and "+" or "", fmt(c.dps)))
    r.pct:SetText(string.format("%s%s%s %%|r", col, c.pct >= 0 and "+" or "", fmt(c.pct)))
    if up and maxPct and maxPct > 0 then
      r.barBg:Show(); r.bar:Show()
      r.bar:SetWidth(math.max(2, 100 * math.min(1, c.pct / maxPct)))
    end
  end
  r.onClick = nil
end

local function headRow(i, parent)
  local h = headRows[i]
  if h then h:SetParent(parent) return h end
  h = CreateFrame("Frame", nil, parent)
  h:SetHeight(26)
  h.bg = tex(h, "BACKGROUND", 0.35, 0.27, 0.05, 0.45)
  h.bg:SetAllPoints()
  h.line = tex(h, "BORDER", C.gold[1], C.gold[2], C.gold[3], 0.6)
  h.line:SetPoint("BOTTOMLEFT"); h.line:SetPoint("BOTTOMRIGHT"); h.line:SetHeight(1)
  h.title = text(h, "GameFontNormal")
  h.title:SetPoint("LEFT", 10, 0)
  h.right = text(h, "GameFontHighlightSmall", "RIGHT")
  h.right:SetPoint("RIGHT", -10, 0)
  headRows[i] = h
  return h
end

local function hideRows()
  for _, r in ipairs(itemRows) do r:Hide() end
  for _, h in ipairs(headRows) do h:Hide() end
end

-- Inhalt: Ansicht „Dungeon“ -------------------------------------------------------------

local function upgradeCount(data, level)
  local n = 0
  for _, b in ipairs(data) do
    for _, e in ipairs(b.list) do
      if e.c.dps > 0.05 and not e.c.same and not e.c.blocked and e.it.req <= level then n = n + 1 end
    end
  end
  return n
end

local function renderDungeon(W, level)
  local inst = EnhSimLoot.instances[selected or 1]
  local data, best = evalInstance(inst, W, level)
  local onlyUp = db().onlyUpgrades
  local parent = win.content
  local width = win.contentWidth
  local ni, nh, y = 0, 0, 0
  -- größtes % für die Balken
  local maxPct = 0
  for _, b in ipairs(data) do for _, e in ipairs(b.list) do if not e.c.blocked and not e.c.same and e.c.pct > maxPct then maxPct = e.c.pct end end end
  for _, b in ipairs(data) do
    local shown, ups = {}, 0
    for _, e in ipairs(b.list) do
      local isUp = e.c.dps > 0.05 and not e.c.same and not e.c.blocked
      if isUp then ups = ups + 1 end
      if not onlyUp or isUp then shown[#shown + 1] = e end
    end
    if #shown > 0 then
      nh = nh + 1
      local h = headRow(nh, parent)
      h:SetWidth(width)
      h:SetPoint("TOPLEFT", 0, -y)
      h.title:SetText(b.name)
      h.right:SetText(ups > 0 and string.format("|cff40d84a%d Upgrade%s|r", ups, ups == 1 and "" or "s") or "|cff888888keine Upgrades|r")
      h:Show()
      y = y + 30
      for _, e in ipairs(shown) do
        ni = ni + 1
        local r = itemRow(ni, parent)
        r:SetWidth(width)
        r:SetPoint("TOPLEFT", 0, -y)
        fillItem(r, e, (SLOT_LABEL[e.it.slot] or e.it.slot) .. "  ·  " .. statSummary(e.it), maxPct, level)
        r:Show()
        y = y + 48
      end
      y = y + 6
    end
  end
  parent:SetHeight(math.max(y, 1))
  win.title2:SetText(inst[1])
  local ups = upgradeCount(data, level)
  win.sub2:SetText(string.format("%s Level %d–%d  ·  %s", inst[2] == "raid" and "Raid ·" or "Dungeon ·", inst[3], inst[4],
    ups > 0 and string.format("|cff40d84a%d Upgrade%s, bestes +%s %%|r", ups, ups == 1 and "" or "s", fmt(best or 0)) or "|cff999999keine Upgrades für dich|r"))
  win.empty:SetShown(y == 0)
end

-- Inhalt: Übersicht „Beste Upgrades je Slot“ über alle Dungeons ---------------------------

local function renderOverview(W, level)
  local includeRaids = db().includeRaids
  local groups = {}
  for _, inst in ipairs(EnhSimLoot.instances) do
    if inst[2] == "dungeon" or includeRaids then
      local data = evalInstance(inst, W, level)
      for _, b in ipairs(data) do
        for _, e in ipairs(b.list) do
          local g = SLOT_GROUP[e.it.slot]
          if g and e.it.req <= level and e.c.dps > 0.05 and not e.c.same and not e.c.blocked then
            groups[g] = groups[g] or {}
            local seen
            for _, x in ipairs(groups[g]) do if x.id == e.id then seen = x end end
            if seen then seen.where = seen.where .. ", " .. inst[1]
            else
              local idx
              for k, x in ipairs(EnhSimLoot.instances) do if x == inst then idx = k end end
              groups[g][#groups[g] + 1] = { id = e.id, it = e.it, c = e.c, where = inst[1] .. " · " .. b.name, inst = idx }
            end
          end
        end
      end
    end
  end
  local parent = win.content
  local width = win.contentWidth
  local maxPct = 0
  for _, list in pairs(groups) do for _, e in ipairs(list) do if e.c.pct > maxPct then maxPct = e.c.pct end end end
  local ni, nh, y, total = 0, 0, 0, 0
  for _, g in ipairs(GROUP_ORDER) do
    local list = groups[g]
    if list then
      table.sort(list, function(a, b) return a.c.dps > b.c.dps end)
      nh = nh + 1
      local h = headRow(nh, parent)
      h:SetWidth(width)
      h:SetPoint("TOPLEFT", 0, -y)
      h.title:SetText(g)
      -- angelegt (schwächeres bei Ringen/Schmuck)
      local cur = {}
      for _, s in ipairs(GROUP_SLOTS[g]) do
        local e = equipped(s)
        if e then local n = GetItemInfo(e.link) cur[#cur + 1] = n or "?" end
      end
      h.right:SetText("|cff999999jetzt: " .. (#cur > 0 and table.concat(cur, ", ") or "leer") .. "|r")
      h:Show()
      y = y + 30
      for k = 1, math.min(3, #list) do
        local e = list[k]
        ni = ni + 1
        total = total + 1
        local r = itemRow(ni, parent)
        r:SetWidth(width)
        r:SetPoint("TOPLEFT", 0, -y)
        fillItem(r, e, "|cffd0b060" .. e.where .. "|r  ·  " .. statSummary(e.it), maxPct, level)
        local target = e.inst
        r.onClick = function() win.mode = "dungeon"; selected = target; win.refresh() end
        r:Show()
        y = y + 48
      end
      y = y + 6
    end
  end
  parent:SetHeight(math.max(y, 1))
  win.title2:SetText("Beste Upgrades je Slot")
  win.sub2:SetText(string.format("Alle Dungeons%s bis Level %d  ·  Klick auf ein Item öffnet den Dungeon", includeRaids and " und Raids" or "", level))
  win.empty:SetShown(total == 0)
end

-- Linke Liste: Übersicht + Dungeons als Karten -----------------------------------------------

local function instRow(i)
  local b = instRows[i]
  if b then return b end
  b = CreateFrame("Button", nil, win.list)
  b:SetSize(win.listWidth, 40)
  b.bg = tex(b, "BACKGROUND", unpack(C.card))
  b.bg:SetAllPoints()
  b.stripe = tex(b, "BORDER", 0.3, 0.3, 0.3, 1)
  b.stripe:SetPoint("TOPLEFT"); b.stripe:SetPoint("BOTTOMLEFT"); b.stripe:SetWidth(3)
  b.name = text(b, "GameFontNormal")
  b.name:SetPoint("TOPLEFT", 10, -5)
  b.name:SetPoint("RIGHT", -62, 0)
  b.sub = text(b, "GameFontDisableSmall")
  b.sub:SetPoint("BOTTOMLEFT", 10, 5)
  b.sub:SetPoint("RIGHT", -62, 0)
  b.pill = tex(b, "ARTWORK", C.green[1], C.green[2], C.green[3], 0.18)
  b.pill:SetSize(54, 18)
  b.pill:SetPoint("RIGHT", -6, 0)
  b.pillText = text(b, "GameFontHighlightSmall", "CENTER")
  b.pillText:SetPoint("CENTER", b.pill, "CENTER")
  b:SetScript("OnEnter", function(self) if not self.selected then self.bg:SetColorTexture(unpack(C.cardHover)) end end)
  b:SetScript("OnLeave", function(self) if not self.selected then self.bg:SetColorTexture(unpack(C.card)) end end)
  instRows[i] = b
  return b
end

local function renderList(W, level)
  local y = 0
  local rowsUsed = 0
  local function add(setup)
    rowsUsed = rowsUsed + 1
    local b = instRow(rowsUsed)
    b:SetPoint("TOPLEFT", 0, -y)
    setup(b)
    b.bg:SetColorTexture(unpack(b.selected and C.sel or C.card))
    b:Show()
    y = y + 44
  end
  add(function(b)
    b.selected = win.mode == "overview"
    b.stripe:SetColorTexture(C.gold[1], C.gold[2], C.gold[3], 1)
    b.name:SetText("|cffffd100Beste Upgrades|r")
    b.sub:SetText("je Slot, alle Dungeons")
    b.pill:Hide(); b.pillText:SetText("")
    b:SetScript("OnClick", function() win.mode = "overview"; win.refresh() end)
  end)
  y = y + 6
  -- nach Level sortiert, Raids ans Ende
  local order = {}
  for i in ipairs(EnhSimLoot.instances) do order[#order + 1] = i end
  table.sort(order, function(a, b)
    local x, z = EnhSimLoot.instances[a], EnhSimLoot.instances[b]
    if x[2] ~= z[2] then return x[2] == "dungeon" end
    if x[3] ~= z[3] then return x[3] < z[3] end
    return x[1] < z[1]
  end)
  for _, i in ipairs(order) do
    local inst = EnhSimLoot.instances[i]
    if inst[2] == "dungeon" or db().includeRaids then
      local data, best = evalInstance(inst, W, level)
      local ups = upgradeCount(data, level)
      local fits = level >= inst[3] - 2 and level <= inst[4] + 4
      add(function(b)
        b.selected = win.mode == "dungeon" and selected == i
        if fits then b.stripe:SetColorTexture(C.green[1], C.green[2], C.green[3], 1) else b.stripe:SetColorTexture(C.grey[1], C.grey[2], C.grey[3], 1) end
        b.name:SetText((fits and "|cffffffff" or "|cff9a9aa0") .. inst[1] .. "|r")
        b.sub:SetText(string.format("Level %d–%d%s  ·  %s", inst[3], inst[4], inst[2] == "raid" and " · Raid" or "", ups > 0 and (ups .. " Upgrade" .. (ups == 1 and "" or "s")) or "keine Upgrades"))
        if ups > 0 and best and best > 0.05 then
          b.pill:Show(); b.pillText:SetText(string.format("|cff40d84a+%s %%|r", fmt(best)))
        else b.pill:Hide(); b.pillText:SetText("") end
        b:SetScript("OnClick", function() win.mode = "dungeon"; selected = i; win.refresh() end)
      end)
    end
  end
  for k = rowsUsed + 1, #instRows do instRows[k]:Hide() end
  win.list:SetHeight(y)
end

local function refresh()
  local W = weights()
  local level = UnitLevel("player") or 60
  hideRows()
  if not W then
    for _, b in ipairs(instRows) do b:Hide() end
    win.title2:SetText("Noch keine Stat Weights")
    win.sub2:SetText("Im Sim „Stat Weights berechnen“, den Addon-String kopieren, dann /enhsim import.")
    win.empty:Hide()
    return
  end
  renderList(W, level)
  if win.mode == "overview" then renderOverview(W, level) else renderDungeon(W, level) end
  win.footer:SetText(string.format("Weights: %s · Level %s · %s DPS%s", W.scen or "?", tostring(W.lvl or "?"), fmt(W.dps or 0), db().forest and " · Wald/Grasland" or ""))
  if win.profileBtn then
    local _, order = profiles()
    win.profileBtn:SetText("Profil: " .. (W.prof or "?") .. (#order > 1 and "  ›" or ""))
  end
end

local function checkbox(parent, label, key, x)
  local cb = CreateFrame("CheckButton", nil, parent, "UICheckButtonTemplate")
  cb:SetSize(24, 24)
  cb:SetPoint("BOTTOMLEFT", x, 8)
  cb:SetChecked(db()[key] and true or false)
  local t = cb.Text or cb.text
  if not t then t = text(cb, "GameFontHighlightSmall"); t:SetPoint("LEFT", cb, "RIGHT", 2, 0) end
  t:SetText(label)
  cb:SetScript("OnClick", function(self) db()[key] = self:GetChecked() and true or false; refresh() end)
  return cb
end

local function buildWindow()
  win = CreateFrame("Frame", ADDON .. "Frame", UIParent, "BasicFrameTemplateWithInset")
  win:SetSize(900, 580)
  win:SetPoint("CENTER")
  win:SetFrameStrata("HIGH")
  win:EnableMouse(true)
  win:SetMovable(true)
  win:SetClampedToScreen(true)
  win:RegisterForDrag("LeftButton")
  win:SetScript("OnDragStart", win.StartMoving)
  win:SetScript("OnDragStop", win.StopMovingOrSizing)
  tinsert(UISpecialFrames, ADDON .. "Frame")
  local title = win.TitleText or text(win, "GameFontHighlight", "CENTER")
  if not win.TitleText then title:SetPoint("TOP", 0, -5) end
  title:SetText("EnhSim – Upgrades aus Dungeons")
  win.mode = "overview"
  win.refresh = refresh

  -- links: Liste
  win.listWidth = 250
  local panelL = tex(win, "BACKGROUND", unpack(C.bg))
  panelL:SetPoint("TOPLEFT", 10, -28)
  panelL:SetPoint("BOTTOMLEFT", 10, 38)
  panelL:SetWidth(win.listWidth + 26)
  local ls
  ls, win.list = scrollArea(ADDON .. "ListScroll", win, win.listWidth)
  ls:SetPoint("TOPLEFT", 14, -32)
  ls:SetPoint("BOTTOMLEFT", 14, 42)
  ls:SetWidth(win.listWidth)

  -- rechts: Kopf + Inhalt
  local left = 14 + win.listWidth + 30
  win.contentWidth = 900 - left - 40
  win.title2 = text(win, "GameFontNormalLarge")
  win.title2:SetPoint("TOPLEFT", left, -34)
  win.sub2 = text(win, "GameFontHighlightSmall")
  win.sub2:SetPoint("TOPLEFT", win.title2, "BOTTOMLEFT", 0, -4)
  local sep = tex(win, "ARTWORK", C.gold[1], C.gold[2], C.gold[3], 0.35)
  sep:SetPoint("TOPLEFT", left, -72)
  sep:SetSize(win.contentWidth + 18, 1)
  local is
  is, win.content = scrollArea(ADDON .. "ItemScroll", win, win.contentWidth)
  is:SetPoint("TOPLEFT", left, -80)
  is:SetPoint("BOTTOMRIGHT", -32, 42)
  win.empty = text(win, "GameFontDisable", "CENTER")
  win.empty:SetPoint("CENTER", is, "CENTER")
  win.empty:SetText("Hier gibt es gerade keine Upgrades für dich.")
  win.empty:Hide()

  -- unten: Optionen
  checkbox(win, "Nur Upgrades", "onlyUpgrades", 14)
  checkbox(win, "Raids einbeziehen", "includeRaids", 130)
  checkbox(win, "Wald/Grasland (dreifache Effekte)", "forest", 280)
  -- Gewichte-Profil umschalten (PvE, PvP-Leveln, PvP-Set ...)
  local pb = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
  pb:SetSize(160, 22)
  pb:SetPoint("BOTTOMLEFT", 505, 9)
  pb:SetScript("OnClick", function()
    if setProfile() then refresh() end
  end)
  win.profileBtn = pb
  win.footer = text(win, "GameFontDisableSmall", "RIGHT")
  win.footer:SetPoint("BOTTOMRIGHT", -14, 14)
end

local function pickDefault()
  local level = UnitLevel("player") or 60
  local best, bestI
  for i, inst in ipairs(EnhSimLoot.instances) do
    if inst[2] == "dungeon" and level >= inst[3] and level <= inst[4] + 3 then
      if not best or inst[3] > best then best, bestI = inst[3], i end
    end
  end
  return bestI or 1
end

local function toggleWindow()
  if not EnhSimLoot then print("|cffff5555EnhSim:|r LootData.lua fehlt.") return end
  if not win then buildWindow() end
  if win:IsShown() then win:Hide() return end
  selected = selected or pickDefault()
  equippedCache = {}
  refresh()
  win:Show()
end

-- Import-Dialog -------------------------------------------------------------------

local imp
local function importDialog()
  if not imp then
    imp = CreateFrame("Frame", ADDON .. "Import", UIParent, "BasicFrameTemplateWithInset")
    imp:SetSize(520, 200)
    imp:SetPoint("CENTER")
    imp:SetFrameStrata("DIALOG")
    imp:EnableMouse(true)
    tinsert(UISpecialFrames, ADDON .. "Import")
    local title = imp.TitleText or imp:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
    if not imp.TitleText then title:SetPoint("TOP", 0, -5) end
    title:SetText("EnhSim – Stat Weights einfügen (Strg+V)")
    local sf = CreateFrame("ScrollFrame", ADDON .. "ImportScroll", imp, "UIPanelScrollFrameTemplate")
    sf:SetPoint("TOPLEFT", 14, -32)
    sf:SetPoint("BOTTOMRIGHT", -34, 44)
    local eb = CreateFrame("EditBox", nil, sf)
    eb:SetMultiLine(true)
    eb:SetFontObject(ChatFontNormal)
    eb:SetWidth(460)
    eb:SetAutoFocus(true)
    eb:SetScript("OnEscapePressed", function() imp:Hide() end)
    sf:SetScrollChild(eb)
    imp.edit = eb
    local ok = CreateFrame("Button", nil, imp, "UIPanelButtonTemplate")
    ok:SetSize(120, 22)
    ok:SetPoint("BOTTOM", 0, 12)
    ok:SetText("Übernehmen")
    ok:SetScript("OnClick", function()
      local list, err = parseWeightSet(imp.edit:GetText())
      if not list then print("|cffff5555EnhSim:|r " .. err) return end
      storeProfiles(list)
      itemCache, equippedCache = {}, {}
      local names = {}
      for _, W in ipairs(list) do names[#names + 1] = W.prof end
      local W = weights()
      print(string.format("|cff33ff33EnhSim:|r Stat Weights übernommen (%s, Level %s, %s DPS): %s. Aktiv: %s (/enhsim profil zum Wechseln).", W.scen or "?", tostring(W.lvl or "?"), fmt(W.dps or 0), table.concat(names, ", "), W.prof or "?"))
      imp:Hide()
      if win and win:IsShown() then refresh() end
    end)
  end
  imp.edit:SetText("")
  imp:Show()
  imp.edit:SetFocus()
end

SLASH_ENHSIM1 = "/enhsim"
SlashCmdList["ENHSIM"] = function(msg)
  msg = (msg or ""):lower():match("^%s*(.-)%s*$")
  if msg == "import" then importDialog()
  elseif msg == "wald" then
    db().forest = not db().forest
    print("|cff33ff33EnhSim:|r Wald/Grasland-Bonus " .. (db().forest and "an" or "aus"))
  elseif msg == "profil" or msg:find("^profil ") or msg == "profile" or msg:find("^profile ") then
    local name = msg:match("^profile?%s+(.+)$")
    local W = setProfile(name)
    if not W then
      local _, order = profiles()
      print("EnhSim: Profil nicht gefunden. Vorhanden: " .. (#order > 0 and table.concat(order, ", ") or "keine (/enhsim import)"))
      return
    end
    print(string.format("|cff33ff33EnhSim:|r Profil %s aktiv (Ausdauer %s AP, Rüstung %s AP).", W.prof or "?", fmt(W.w.sta or 0, 2), fmt(W.w.armor or 0, 2)))
    if win and win:IsShown() then refresh() end
  elseif msg == "status" then
    local W = weights()
    if not W then print("EnhSim: keine Stat Weights importiert (/enhsim import)") return end
    local parts = {}
    for k, v in pairs(W.w) do parts[#parts + 1] = k .. "=" .. fmt(v, 2) end
    table.sort(parts)
    local _, order = profiles()
    print(string.format("EnhSim: Profil %s (vorhanden: %s)", W.prof or "?", table.concat(order, ", ")))
    print(string.format("EnhSim: %s, Level %s, %s DPS, %s DPS je AP", W.scen or "?", tostring(W.lvl or "?"), fmt(W.dps or 0), fmt(W.dpsap or 0, 4)))
    print("  " .. table.concat(parts, ", "))
  elseif msg == "help" or msg == "?" then
    print("EnhSim: /enhsim (Dungeon-Fenster), /enhsim import, /enhsim profil [Name], /enhsim wald, /enhsim status, /enhexport (Export)")
  else toggleWindow() end
end

-- Für Tests außerhalb des Spiels
EnhSimAdvisor = { parseItem = parseItem, parseWeights = parseWeights, parseWeightSet = parseWeightSet, setProfile = setProfile, storeProfiles = storeProfiles, weights = weights, score = score, compare = compare, lootItem = lootItem, LOOT_KIND = LOOT_KIND, LOOT_SLOTS = LOOT_SLOTS }
