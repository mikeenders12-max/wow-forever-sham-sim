-- EnhSim Advisor: Stat Weights aus dem Sim importieren, Upgrades im Item-Tooltip anzeigen,
-- Dungeon-/Boss-Fenster mit Upgrade-Prozenten gegenüber der angelegten Ausrüstung.
--   /enhsim          Fenster mit Dungeons und Bossen
--   /enhsim import   Weights-String aus dem Sim einfügen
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

-- ENHSIM1;lvl=52;dps=210.5;dpsap=0.0712;ppm=1;scen=Questen;agi=1.4;ap=1;...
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
    else w.w[k] = tonumber(v) end
  end
  if not w.w.ap or not w.dpsap or w.dpsap <= 0 then return nil, "Werte fehlen (ap, dpsap)" end
  return w
end

local function weights() return db().weights end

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

local WORDS = { strength = "str", agility = "agi", stamina = "sta", intellect = "int", spirit = "spi" }

local function clean(s)
  s = s:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", ""):gsub("|4([^:;]+):[^;]*;", "%1")
  return (s:match("^%s*(.-)%s*$"))
end

local function equipStats(low, add)
  local n = low:match("%+(%d+) attack power")
  if n and not (low:find("when fighting") or low:find("in cat") or low:find("bear") or low:find("against") or low:find("ranged")) then add("ap", tonumber(n)) end
  n = low:match("critical strike by ([%d%.]+)%%")
  if n and not low:find("spells") then add("crit", tonumber(n)) end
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
  local n, u = low:match("%((%d+) (%a+)%.? cooldown%)")
  if not n then n, u = low:match("(%d+) (%a+)%.? cooldown") end
  if not n then return nil end
  n = tonumber(n)
  if u:find("^min") then return n * 60 elseif u:find("^hour") then return n * 3600 end
  return n
end

local function directDamage(low)
  local a, b = low:match("(%d+) to (%d+) %a* ?damage")
  if a then return (tonumber(a) + tonumber(b)) / 2 end
  a = low:match("(%d+) %a* ?damage")
  return a and tonumber(a)
end

-- Ergebnis: { s = Werte, forest = Zusatzwerte in Wald/Grasland, procs = {{Ø Schaden, PPM oder 0}}, wdps = Waffen-DPS }
local function parseItem(lines)
  local r = { s = {}, forest = {}, procs = {} }
  local function adder(t) return function(k, v) t[k] = (t[k] or 0) + v end end
  local add = adder(r.s)
  for i, raw in ipairs(lines or {}) do
    local line = clean(raw)
    local low = line:lower()
    local sign, n, word = line:match("^([%+%-])(%d+) (%a+)$")
    if sign and WORDS[word:lower()] then
      add(WORDS[word:lower()], tonumber(n) * (sign == "-" and -1 or 1))
    else
      local d = low:match("%(([%d%.,]+) damage per second%)")
      if d then r.wdps = tonumber((d:gsub(",", "."))) end
      local mp = low:match("^restores %+?(%d+) mana per 5 sec")
      if mp then add("mp5", tonumber(mp)) end
      local onHit = low:match("^chance on hit:%s*(.*)$") or low:match("^equip: chance on m?e?l?e?e? ?hit:?%s*(.*)$")
      if onHit then
        if not (onHit:find("heal") or onHit:find("restores") or onHit:find("reduces") or onHit:find("increas")) then
          local bleed = onHit:match("bleed for (%d+) damage")
          local per, iv, dur = onHit:match("(%d+) %a* ?damage every (%d+) sec for (%d+) sec")
          if bleed then r.procs[#r.procs + 1] = { tonumber(bleed), 0 }
          elseif per then r.procs[#r.procs + 1] = { tonumber(per) * math.floor(tonumber(dur) / tonumber(iv)), 0 }
          else
            local dmg = directDamage(onHit)
            if dmg then r.procs[#r.procs + 1] = { dmg, 0 } end
          end
        end
      elseif low:find("^equip:") then
        equipStats(low, add)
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
          for pat, k in pairs({ ["attack power by (%d+)"] = "ap", ["strength by (%d+)"] = "str", ["agility by (%d+)"] = "agi", ["intellect by (%d+)"] = "int", ["spirit by (%d+)"] = "spi", ["attack speed by (%d+)%%"] = "haste" }) do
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
              local a, b = low:match("causing (%d+) to (%d+)")
              local c = low:match("causing (%d+) %a* ?damage")
              if a then r.procs[#r.procs + 1] = { (tonumber(a) + tonumber(b)) / 2, 60 / cd }
              elseif c then r.procs[#r.procs + 1] = { tonumber(c), 60 / cd } end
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
  tt:AddLine("EnhSim: " .. gainText(c))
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
local rows, instButtons = {}, {}

local function lootItem(id)
  local d = EnhSimLoot and EnhSimLoot.items[id]
  if not d then return nil end
  local procs = {}
  for _, p in ipairs(d[7] or {}) do procs[#procs + 1] = { p[1], p[2] } end
  local wdps = d[6] and ((d[6][1] + d[6][2]) / 2 / d[6][3]) or nil
  return { name = d[1], q = d[2], slot = d[3], req = d[4], sub = d[8], item = { s = d[5] or {}, forest = d[9] or {}, procs = procs, wdps = wdps } }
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

local function row(i)
  local r = rows[i]
  if r then return r end
  r = CreateFrame("Button", nil, win.content)
  r:SetSize(470, 22)
  r.icon = r:CreateTexture(nil, "ARTWORK")
  r.icon:SetSize(18, 18)
  r.icon:SetPoint("LEFT", 4, 0)
  r.name = r:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  r.name:SetPoint("LEFT", r.icon, "RIGHT", 6, 0)
  r.name:SetWidth(270)
  r.name:SetJustifyH("LEFT")
  r.gain = r:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  r.gain:SetPoint("RIGHT", -4, 0)
  r.gain:SetJustifyH("RIGHT")
  r:SetScript("OnEnter", function(self)
    if not self.itemId then return end
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    GameTooltip:SetHyperlink("item:" .. self.itemId)
    GameTooltip:Show()
  end)
  r:SetScript("OnLeave", function() GameTooltip:Hide() end)
  r:SetScript("OnClick", function(self)
    if self.itemId and IsModifiedClick and IsModifiedClick("CHATLINK") then
      local _, link = GetItemInfo(self.itemId)
      if link and ChatEdit_InsertLink then ChatEdit_InsertLink(link) end
    end
  end)
  rows[i] = r
  return r
end

local function renderItems()
  local W = weights()
  for _, r in ipairs(rows) do r:Hide() end
  if not W then
    win.info:SetText("Noch keine Stat Weights. Im Sim „Stat Weights berechnen“, den Addon-String kopieren und /enhsim import.")
    return
  end
  local inst = EnhSimLoot.instances[selected or 1]
  local level = UnitLevel("player") or 60
  local data = evalInstance(inst, W, level)
  local onlyUp = db().onlyUpgrades
  local n, y = 0, 0
  for _, b in ipairs(data) do
    local shown = {}
    for _, e in ipairs(b.list) do
      if not onlyUp or (e.c.dps > 0.05 and not e.c.same and not e.c.blocked) then shown[#shown + 1] = e end
    end
    if #shown > 0 then
      n = n + 1
      local h = row(n)
      h.itemId = nil
      h.icon:SetTexture(nil)
      h.name:SetText("|cffffd100" .. b.name .. "|r")
      h.gain:SetText("")
      h:SetPoint("TOPLEFT", 0, -y)
      h:Show()
      y = y + 22
      for _, e in ipairs(shown) do
        n = n + 1
        local r = row(n)
        r.itemId = e.id
        r.icon:SetTexture(itemIcon(e.id))
        local req = e.it.req > level and string.format(" |cffff8080(ab %d)|r", e.it.req) or ""
        r.name:SetText(qualityHex(e.it.q) .. e.it.name .. "|r" .. req)
        r.gain:SetText(gainText(e.c))
        r:SetPoint("TOPLEFT", 0, -y)
        r:Show()
        y = y + 22
      end
    end
  end
  win.content:SetHeight(math.max(y, 1))
  win.info:SetText(string.format("%s · Level %d · Stat Weights: %s (Level %s)%s", inst[1], level, W.scen or "?", tostring(W.lvl or "?"), db().forest and " · Wald/Grasland an" or ""))
  if n == 0 then win.info:SetText(win.info:GetText() .. "\nKeine Upgrades in diesem Dungeon.") end
end

local function renderInstances()
  local W = weights()
  local level = UnitLevel("player") or 60
  local y = 0
  for i, inst in ipairs(EnhSimLoot.instances) do
    local b = instButtons[i]
    if not b then
      b = CreateFrame("Button", nil, win.list)
      b:SetSize(220, 20)
      b.text = b:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
      b.text:SetPoint("LEFT", 4, 0)
      b.text:SetWidth(212)
      b.text:SetJustifyH("LEFT")
      b:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
      b:SetScript("OnClick", function() selected = i; renderInstances(); renderItems() end)
      instButtons[i] = b
    end
    local best = ""
    if W then
      local _, bp = evalInstance(inst, W, level)
      if bp and bp > 0.05 then best = string.format(" |cff33ff33+%s %%|r", fmt(bp)) end
    end
    local col = (level >= inst[3] and level <= inst[4] + 5) and "|cffffffff" or "|cff999999"
    local sel = (selected == i) and "|cffffd100> |r" or ""
    b.text:SetText(string.format("%s%s%s|r |cff888888%d-%d%s|r%s", sel, col, inst[1], inst[3], inst[4], inst[2] == "raid" and " Raid" or "", best))
    b:SetPoint("TOPLEFT", 0, -y)
    b:Show()
    y = y + 20
  end
  win.list:SetHeight(y)
end

local function buildWindow()
  win = CreateFrame("Frame", ADDON .. "Frame", UIParent, "BasicFrameTemplateWithInset")
  win:SetSize(760, 500)
  win:SetPoint("CENTER")
  win:SetFrameStrata("HIGH")
  win:EnableMouse(true)
  win:SetMovable(true)
  win:RegisterForDrag("LeftButton")
  win:SetScript("OnDragStart", win.StartMoving)
  win:SetScript("OnDragStop", win.StopMovingOrSizing)
  tinsert(UISpecialFrames, ADDON .. "Frame")
  local title = win.TitleText or win:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
  if not win.TitleText then title:SetPoint("TOP", 0, -5) end
  title:SetText("EnhSim – Upgrades aus Dungeons")

  local ls = CreateFrame("ScrollFrame", ADDON .. "ListScroll", win, "UIPanelScrollFrameTemplate")
  ls:SetPoint("TOPLEFT", 12, -32)
  ls:SetPoint("BOTTOMLEFT", 12, 40)
  ls:SetWidth(222)
  win.list = CreateFrame("Frame", nil, ls)
  win.list:SetSize(220, 1)
  ls:SetScrollChild(win.list)

  win.info = win:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  win.info:SetPoint("TOPLEFT", 266, -32)
  win.info:SetWidth(470)
  win.info:SetJustifyH("LEFT")

  local is = CreateFrame("ScrollFrame", ADDON .. "ItemScroll", win, "UIPanelScrollFrameTemplate")
  is:SetPoint("TOPLEFT", 262, -62)
  is:SetPoint("BOTTOMRIGHT", -32, 40)
  win.content = CreateFrame("Frame", nil, is)
  win.content:SetSize(470, 1)
  is:SetScrollChild(win.content)

  local cb = CreateFrame("CheckButton", nil, win, "UICheckButtonTemplate")
  cb:SetPoint("BOTTOMLEFT", 262, 8)
  cb:SetChecked(db().onlyUpgrades and true or false)
  local cbt = cb.Text or cb.text or cb:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  if not (cb.Text or cb.text) then cbt:SetPoint("LEFT", cb, "RIGHT", 2, 0) end
  cbt:SetText("Nur Upgrades")
  cb:SetScript("OnClick", function(self) db().onlyUpgrades = self:GetChecked() and true or false; renderItems() end)

  local fb = CreateFrame("CheckButton", nil, win, "UICheckButtonTemplate")
  fb:SetPoint("BOTTOMLEFT", 400, 8)
  fb:SetChecked(db().forest and true or false)
  local fbt = fb.Text or fb.text or fb:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  if not (fb.Text or fb.text) then fbt:SetPoint("LEFT", fb, "RIGHT", 2, 0) end
  fbt:SetText("Wald/Grasland (dreifache Effekte)")
  fb:SetScript("OnClick", function(self) db().forest = self:GetChecked() and true or false; renderInstances(); renderItems() end)

  local hint = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  hint:SetPoint("BOTTOMLEFT", 16, 16)
  hint:SetText("Grün = Upgrade, % = mehr DPS")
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
  renderInstances()
  renderItems()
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
      local W, err = parseWeights(imp.edit:GetText())
      if not W then print("|cffff5555EnhSim:|r " .. err) return end
      db().weights = W
      itemCache, equippedCache = {}, {}
      print(string.format("|cff33ff33EnhSim:|r Stat Weights übernommen (%s, Level %s, %s DPS).", W.scen or "?", tostring(W.lvl or "?"), fmt(W.dps or 0)))
      imp:Hide()
      if win and win:IsShown() then renderInstances(); renderItems() end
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
  elseif msg == "status" then
    local W = weights()
    if not W then print("EnhSim: keine Stat Weights importiert (/enhsim import)") return end
    local parts = {}
    for k, v in pairs(W.w) do parts[#parts + 1] = k .. "=" .. fmt(v, 2) end
    table.sort(parts)
    print(string.format("EnhSim: %s, Level %s, %s DPS, %s DPS je AP", W.scen or "?", tostring(W.lvl or "?"), fmt(W.dps or 0), fmt(W.dpsap or 0, 4)))
    print("  " .. table.concat(parts, ", "))
  elseif msg == "help" or msg == "?" then
    print("EnhSim: /enhsim (Dungeon-Fenster), /enhsim import, /enhsim wald, /enhsim status, /enhexport (Export)")
  else toggleWindow() end
end

-- Für Tests außerhalb des Spiels
EnhSimAdvisor = { parseItem = parseItem, parseWeights = parseWeights, score = score, compare = compare, lootItem = lootItem, LOOT_KIND = LOOT_KIND, LOOT_SLOTS = LOOT_SLOTS }
