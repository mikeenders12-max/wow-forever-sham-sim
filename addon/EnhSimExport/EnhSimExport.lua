-- EnhSim Export: /enhexport öffnet ein Fenster mit JSON zum Kopieren (Strg+A, Strg+C).
-- Buffs, Elixiere und Imbue dürfen aktiv sein: die Sim nimmt Grundwerte ohne grüne Boni und Gear aus den Tooltips;
-- aktive Auren werden mitgeschickt, erkannt und gegen das Charakterfenster geprüft.
-- Jede API wird mit pcall abgefragt, damit eine fehlende Funktion den Export nicht abbricht.

local ADDON = "EnhSimExport"

local function safe(fn, ...)
  if type(fn) ~= "function" then return nil end
  local res = { pcall(fn, ...) }
  if not res[1] then return nil end
  return select(2, unpack(res))
end

local function safeAll(fn, ...)
  if type(fn) ~= "function" then return {} end
  local res = { pcall(fn, ...) }
  if not res[1] then return {} end
  table.remove(res, 1)
  return res
end

-- Minimaler JSON-Encoder ------------------------------------------------------
local function esc(s)
  s = tostring(s)
  s = s:gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("\r", ""):gsub("%c", " ")
  s = s:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")
  return s
end

local function isArray(t)
  local n = 0
  for k in pairs(t) do
    if type(k) ~= "number" then return false end
    n = n + 1
  end
  return n == #t
end

local function encode(v)
  local tv = type(v)
  if tv == "nil" then return "null"
  elseif tv == "boolean" then return v and "true" or "false"
  elseif tv == "number" then
    if v ~= v or v == math.huge or v == -math.huge then return "null" end
    return (string.format("%.4f", v):gsub("%.?0+$", ""))
  elseif tv == "string" then return '"' .. esc(v) .. '"'
  elseif tv == "table" then
    local parts = {}
    if isArray(v) then
      for _, x in ipairs(v) do parts[#parts + 1] = encode(x) end
      return "[" .. table.concat(parts, ",") .. "]"
    end
    local keys = {}
    for k in pairs(v) do keys[#keys + 1] = tostring(k) end
    table.sort(keys)
    for _, k in ipairs(keys) do
      local x = v[k]
      if x == nil then x = v[tonumber(k)] end
      parts[#parts + 1] = '"' .. esc(k) .. '":' .. encode(x)
    end
    return "{" .. table.concat(parts, ",") .. "}"
  end
  return "null"
end

-- Tooltip-Scanner --------------------------------------------------------------
local scan = CreateFrame("GameTooltip", ADDON .. "Scan", nil, "GameTooltipTemplate")
scan:SetOwner(WorldFrame, "ANCHOR_NONE")

local function tooltipLines(setter, ...)
  scan:ClearLines()
  scan:SetOwner(WorldFrame, "ANCHOR_NONE")
  local ok = pcall(setter, scan, ...)
  if not ok then return nil end
  local lines = {}
  for i = 1, scan:NumLines() do
    local l = _G[ADDON .. "ScanTextLeft" .. i]
    local r = _G[ADDON .. "ScanTextRight" .. i]
    local lt = l and l:GetText()
    local rt = r and r:GetText()
    if lt and lt ~= "" then
      lines[#lines + 1] = (rt and rt ~= "") and (lt .. " | " .. rt) or lt
    end
  end
  return lines
end

local function spellTooltip(spellID, bookIndex, bank)
  if spellID and C_TooltipInfo and C_TooltipInfo.GetSpellByID then
    local ok, info = pcall(C_TooltipInfo.GetSpellByID, spellID)
    if ok and info and info.lines then
      local lines = {}
      for _, l in ipairs(info.lines) do
        local lt, rt = l.leftText, l.rightText
        if lt and lt ~= "" then lines[#lines + 1] = (rt and rt ~= "") and (lt .. " | " .. rt) or lt end
      end
      if #lines > 0 then return lines end
    end
  end
  if spellID and scan.SetSpellByID then
    local lines = tooltipLines(scan.SetSpellByID, spellID)
    if lines and #lines > 0 then return lines end
  end
  if bookIndex and scan.SetSpellBookItem then
    return tooltipLines(scan.SetSpellBookItem, bookIndex, bank)
  end
  return nil
end

local function spellCosts(spellID)
  if not spellID then return nil end
  local fn = (C_Spell and C_Spell.GetSpellPowerCost) or GetSpellPowerCost
  local costs = safe(fn, spellID)
  if type(costs) ~= "table" then return nil end
  local out = {}
  for _, c in ipairs(costs) do
    out[#out + 1] = { type = c.type or c.name, cost = c.cost, pct = c.costPercent, minCost = c.minCost }
  end
  return out
end

-- Spellbuch: moderne API (C_SpellBook) zuerst, dann klassische
local function collectSpells(d)
  local spells = {}
  if C_SpellBook and C_SpellBook.GetNumSpellBookSkillLines then
    local bank = (Enum and Enum.SpellBookSpellBank and Enum.SpellBookSpellBank.Player) or 0
    local n = safe(C_SpellBook.GetNumSpellBookSkillLines) or 0
    d.debug.spellApi = "C_SpellBook (" .. n .. " Reiter)"
    for line = 1, n do
      local info = safe(C_SpellBook.GetSpellBookSkillLineInfo, line)
      if type(info) == "table" then
        local offset, count = info.itemIndexOffset or 0, info.numSpellBookItems or 0
        for i = offset + 1, offset + count do
          local item = safe(C_SpellBook.GetSpellBookItemInfo, i, bank)
          local spellID = type(item) == "table" and (item.spellID or item.actionID) or nil
          local name, sub
          if C_SpellBook.GetSpellBookItemName then name, sub = C_SpellBook.GetSpellBookItemName(i, bank) end
          if type(item) == "table" and item.name then name = name or item.name end
          if type(item) == "table" and item.subName then sub = sub or item.subName end
          local isPassive = type(item) == "table" and item.isPassive or nil
          if name then
            spells[#spells + 1] = {
              name = name, rank = sub, tab = info.name, spellID = spellID, passive = isPassive,
              costs = spellCosts(spellID), tooltip = spellTooltip(spellID, i, bank),
            }
          end
        end
      end
    end
    if #spells > 0 then return spells end
  end
  local numTabs = safe(GetNumSpellTabs) or 0
  d.debug.spellApi = "GetSpellTabInfo (" .. numTabs .. " Reiter)"
  for tab = 1, numTabs do
    local info = safeAll(GetSpellTabInfo, tab)
    local offset, count = info[3] or 0, info[4] or 0
    for i = offset + 1, offset + count do
      local name, rank
      if GetSpellBookItemName then name, rank = GetSpellBookItemName(i, BOOKTYPE_SPELL or "spell") end
      if not name and GetSpellName then name, rank = GetSpellName(i, BOOKTYPE_SPELL or "spell") end
      if name then
        local spellID
        if GetSpellBookItemInfo then spellID = select(2, GetSpellBookItemInfo(i, BOOKTYPE_SPELL or "spell")) end
        spells[#spells + 1] = {
          name = name, rank = rank, tab = info[1], spellID = spellID,
          costs = spellCosts(spellID), tooltip = spellTooltip(spellID, i, BOOKTYPE_SPELL or "spell"),
        }
      end
    end
  end
  return spells
end

-- Talente: klassische API, notfalls nach Laden der Talent-UI, dann C_Traits
local function collectTalents(d)
  local talents = {}
  local function classic()
    local tabs = safe(GetNumTalentTabs) or 0
    for tab = 1, tabs do
      local tabInfo = safeAll(GetTalentTabInfo, tab)
      local t = { name = tabInfo[1], talents = {} }
      local n = safe(GetNumTalents, tab) or 0
      for i = 1, n do
        local info = safeAll(GetTalentInfo, tab, i)
        if info[1] == nil then info = safeAll(GetTalentInfo, tab, i, false, false, 1) end
        if info[1] then
          t.talents[#t.talents + 1] = {
            name = info[1], tier = info[3], column = info[4], rank = info[5], maxRank = info[6],
            tooltip = tooltipLines(scan.SetTalent, tab, i),
          }
        end
      end
      if #t.talents > 0 then talents[#talents + 1] = t end
    end
    return tabs
  end
  local tabs = classic()
  d.debug.talentTabs = tabs
  if #talents == 0 then
    local load = (C_AddOns and C_AddOns.LoadAddOn) or LoadAddOn
    for _, ui in ipairs({ "Blizzard_TalentUI", "Blizzard_ClassTalentUI", "Blizzard_PlayerSpells" }) do safe(load, ui) end
    d.debug.talentTabsAfterLoad = classic()
  end
  if #talents == 0 and C_ClassTalents and C_Traits then
    local configID = safe(C_ClassTalents.GetActiveConfigID)
    d.debug.traitConfig = configID
    local config = configID and safe(C_Traits.GetConfigInfo, configID)
    if type(config) == "table" and config.treeIDs then
      local t = { name = "Traits", talents = {} }
      for _, treeID in ipairs(config.treeIDs) do
        for _, nodeID in ipairs(safe(C_Traits.GetTreeNodes, treeID) or {}) do
          local node = safe(C_Traits.GetNodeInfo, configID, nodeID)
          -- Alle Knoten mit Position merken (für die Baum-Ansicht im Sim)
          if type(node) == "table" and node.posX then
            local eid = node.activeEntry and node.activeEntry.entryID or (node.entryIDs and node.entryIDs[1])
            local en = eid and safe(C_Traits.GetEntryInfo, configID, eid)
            local df = type(en) == "table" and en.definitionID and safe(C_Traits.GetDefinitionInfo, en.definitionID)
            local sid = type(df) == "table" and (df.spellID or df.overriddenSpellID) or nil
            local nm = sid and ((C_Spell and C_Spell.GetSpellName and safe(C_Spell.GetSpellName, sid)) or safe(GetSpellInfo, sid))
            d.talentNodes = d.talentNodes or {}
            d.talentNodes[#d.talentNodes + 1] = { tree = treeID, name = nm, rank = node.activeRank or 0, maxRank = node.maxRanks, x = node.posX, y = node.posY, spellID = sid }
          end
          if type(node) == "table" and (node.activeRank or 0) > 0 then
            local entryID = node.activeEntry and node.activeEntry.entryID or (node.entryIDs and node.entryIDs[1])
            local entry = entryID and safe(C_Traits.GetEntryInfo, configID, entryID)
            local def = type(entry) == "table" and entry.definitionID and safe(C_Traits.GetDefinitionInfo, entry.definitionID)
            local spellID = type(def) == "table" and (def.spellID or def.overriddenSpellID) or nil
            local name = spellID and ((C_Spell and C_Spell.GetSpellName and safe(C_Spell.GetSpellName, spellID)) or safe(GetSpellInfo, spellID))
            t.talents[#t.talents + 1] = { name = name, rank = node.activeRank, maxRank = node.maxRanks, spellID = spellID, tooltip = spellTooltip(spellID) }
          end
        end
      end
      if #t.talents > 0 then talents[#talents + 1] = t end
    end
  end
  -- Für die Fehlersuche: welche APIs gibt es überhaupt?
  d.debug.api = {
    GetNumTalentTabs = type(GetNumTalentTabs), GetTalentInfo = type(GetTalentInfo),
    C_ClassTalents = type(C_ClassTalents), C_Traits = type(C_Traits), C_SpecializationInfo = type(C_SpecializationInfo),
    C_SpellBook = type(C_SpellBook), GetSpellTabInfo = type(GetSpellTabInfo), C_TooltipInfo = type(C_TooltipInfo),
  }
  return talents
end


-- Taschen und Bank: nur anlegbare Items (für den Gear-Optimierer) ------------------
local function infoLines(info)
  if type(info) ~= "table" or not info.lines then return nil end
  local lines = {}
  for _, l in ipairs(info.lines) do
    local lt, rt = l.leftText, l.rightText
    if lt and lt ~= "" then lines[#lines + 1] = (rt and rt ~= "") and (lt .. " | " .. rt) or lt end
  end
  return #lines > 0 and lines or nil
end

local function equipLoc(link)
  local fn = (C_Item and C_Item.GetItemInfoInstant) or GetItemInfoInstant
  local r = safeAll(fn, link)
  return r[4]
end

local function isEquippable(link)
  local fn = (C_Item and C_Item.IsEquippableItem) or IsEquippableItem
  local ok = safe(fn, link)
  if ok == nil then
    local loc = equipLoc(link)
    return loc ~= nil and loc ~= "" and loc ~= "INVTYPE_BAG" and loc ~= "INVTYPE_NON_EQUIP_IGNORE"
  end
  return ok
end

local SKIP_LOC = { INVTYPE_BAG = true, INVTYPE_QUIVER = true, INVTYPE_TABARD = true, INVTYPE_BODY = true, INVTYPE_AMMO = true, INVTYPE_NON_EQUIP_IGNORE = true }

local function scanBag(bag, out, where)
  local numFn = (C_Container and C_Container.GetContainerNumSlots) or GetContainerNumSlots
  local n = safe(numFn, bag) or 0
  for slot = 1, n do
    local link = safe((C_Container and C_Container.GetContainerItemLink) or GetContainerItemLink, bag, slot)
    if link and isEquippable(link) then
      local loc = equipLoc(link)
      if loc and not SKIP_LOC[loc] then
        local tip
        if C_TooltipInfo and C_TooltipInfo.GetBagItem then tip = infoLines(safe(C_TooltipInfo.GetBagItem, bag, slot)) end
        if not tip and scan.SetBagItem then tip = tooltipLines(scan.SetBagItem, bag, slot) end
        out[#out + 1] = { link = link:match("item:([%-?%d:]+)"), equipLoc = loc, where = where, tooltip = tip }
      end
    end
  end
end

local function collectBags()
  local items = {}
  for bag = 0, 4 do scanBag(bag, items, "bag") end
  return items
end

local function collectBank()
  local items = {}
  scanBag(BANK_CONTAINER or -1, items, "bank")
  local first = (NUM_BAG_SLOTS or 4) + 1
  local last = first + (NUM_BANKBAGSLOTS or 6) - 1
  for bag = first, last do scanBag(bag, items, "bank") end
  return items
end

-- Bankinhalt merken, wenn die Bank offen ist (die Bank ist sonst nicht lesbar)
local bankWatcher = CreateFrame("Frame")
bankWatcher:RegisterEvent("BANKFRAME_OPENED")
bankWatcher:RegisterEvent("PLAYERBANKSLOTS_CHANGED")
bankWatcher:SetScript("OnEvent", function()
  local ok, items = pcall(collectBank)
  if ok and #items > 0 then
    EnhSimExportDB = EnhSimExportDB or {}
    EnhSimExportDB.bank = items
  end
end)

-- Datensammlung ----------------------------------------------------------------
local STAT_NAMES = { "str", "agi", "sta", "int", "spi" }
local SLOTS = {
  [1] = "head", [2] = "neck", [3] = "shoulder", [5] = "chest", [6] = "waist", [7] = "legs",
  [8] = "feet", [9] = "wrist", [10] = "hands", [11] = "finger1", [12] = "finger2",
  [13] = "trinket1", [14] = "trinket2", [15] = "back", [16] = "mainHand", [17] = "offHand", [18] = "ranged",
}

local function collect()
  local d = { exporter = ADDON, version = "0.6.1", debug = {} }
  local build = safeAll(GetBuildInfo)
  d.client = { version = build[1], build = build[2], date = build[3], interface = build[4] }
  d.level = safe(UnitLevel, "player")
  local _, raceFile = UnitRace("player")
  d.race = raceFile
  local _, classFile = UnitClass("player")
  d.class = classFile

  d.stats = {}
  for i, name in ipairs(STAT_NAMES) do
    local r = safeAll(UnitStat, "player", i)
    d.stats[name] = { base = r[1], total = r[2], pos = r[3], neg = r[4] }
  end
  local ap = safeAll(UnitAttackPower, "player")
  d.attackPower = { base = ap[1], pos = ap[2], neg = ap[3] }
  d.meleeCrit = safe(GetCritChance)
  d.meleeHit = safe(GetHitModifier)
  d.spellCritNature = safe(GetSpellCritChance, 4)
  d.spellHit = safe(GetSpellHitModifier)
  d.spellPowerNature = safe(GetSpellBonusDamage, 4)
  d.expertise = safeAll(GetExpertise)
  d.mana = safe(UnitPowerMax, "player", 0)
  -- Mana pro Sekunde: außerhalb der 5-Sekunden-Regel und beim Zaubern (inkl. Mindfulness)
  local regen = safeAll(GetManaRegen)
  d.manaRegen = { base = regen[1], casting = regen[2] }
  -- Buffs über die moderne API (UnitBuff fehlt im Forever-Client)
  if C_UnitAuras and C_UnitAuras.GetAuraDataByIndex then
    d.auras = {}
    for i = 1, 40 do
      local a = safe(C_UnitAuras.GetAuraDataByIndex, "player", i, "HELPFUL")
      if type(a) ~= "table" then break end
      local left = (a.expirationTime and a.expirationTime > 0 and GetTime) and (a.expirationTime - GetTime()) or nil
      d.auras[#d.auras + 1] = {
        name = a.name, spellID = a.spellId, stacks = a.applications,
        source = a.sourceUnit, duration = a.duration, left = left and math.floor(left + 0.5) or nil,
        -- Tooltip-Text, damit die Sim auch neue Forever-Buffs einordnen kann
        tip = tooltipLines(scan.SetUnitAura, "player", i, "HELPFUL"),
      }
    end
  end
  d.health = safe(UnitHealthMax, "player")
  local dmg = safeAll(UnitDamage, "player")
  d.damage = { min = dmg[1], max = dmg[2], offMin = dmg[3], offMax = dmg[4], physPos = dmg[5], physNeg = dmg[6], percent = dmg[7] }
  local spd = safeAll(UnitAttackSpeed, "player")
  d.attackSpeed = { main = spd[1], off = spd[2] }
  d.armor = safeAll(UnitArmor, "player")[2]
  d.dodge = safe(GetDodgeChance)
  d.parry = safe(GetParryChance)
  d.block = safe(GetBlockChance)

  d.gear = {}
  for slot, name in pairs(SLOTS) do
    local link = safe(GetInventoryItemLink, "player", slot)
    if link then
      local itemString = link:match("item:([%-?%d:]+)")
      d.gear[name] = {
        link = itemString,
        tooltip = tooltipLines(scan.SetInventoryItem, "player", slot),
      }
    end
  end

  d.bags = collectBags()
  d.bank = (EnhSimExportDB and EnhSimExportDB.bank) or {}

  d.talents = collectTalents(d)
  d.spells = collectSpells(d)

  if not d.auras then
    d.auras = {}
    for i = 1, 40 do
      local name = safe(UnitBuff, "player", i)
      if not name then break end
      d.auras[#d.auras + 1] = name
    end
  end
  local mh = safeAll(GetWeaponEnchantInfo)
  d.weaponEnchant = { hasMain = mh[1], mainLeft = mh[2] and math.floor(mh[2] / 1000) or nil, mainId = mh[4], hasOff = mh[5], offId = mh[8] }
  return d
end

-- Fenster ------------------------------------------------------------------------
local frame
local function show(text)
  if not frame then
    frame = CreateFrame("Frame", ADDON .. "Frame", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    frame:SetSize(600, 420)
    frame:SetPoint("CENTER")
    frame:SetFrameStrata("DIALOG")
    if frame.SetBackdrop then
      frame:SetBackdrop({ bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border", tile = true, tileSize = 32, edgeSize = 32, insets = { left = 8, right = 8, top = 8, bottom = 8 } })
    end
    frame:EnableMouse(true)
    frame:SetMovable(true)
    frame:RegisterForDrag("LeftButton")
    frame:SetScript("OnDragStart", frame.StartMoving)
    frame:SetScript("OnDragStop", frame.StopMovingOrSizing)
    local title = frame:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    title:SetPoint("TOP", 0, -14)
    title:SetText("EnhSim Export – Strg+A, Strg+C, dann in den Sim einfügen")
    local scroll = CreateFrame("ScrollFrame", ADDON .. "Scroll", frame, "UIPanelScrollFrameTemplate")
    scroll:SetPoint("TOPLEFT", 16, -36)
    scroll:SetPoint("BOTTOMRIGHT", -34, 44)
    local edit = CreateFrame("EditBox", nil, scroll)
    edit:SetMultiLine(true)
    edit:SetFontObject(ChatFontNormal)
    edit:SetWidth(540)
    edit:SetAutoFocus(true)
    edit:SetScript("OnEscapePressed", function() frame:Hide() end)
    scroll:SetScrollChild(edit)
    frame.edit = edit
    local close = CreateFrame("Button", nil, frame, "UIPanelButtonTemplate")
    close:SetSize(100, 22)
    close:SetPoint("BOTTOM", 0, 14)
    close:SetText(CLOSE or "Schließen")
    close:SetScript("OnClick", function() frame:Hide() end)
  end
  frame.edit:SetText(text)
  frame.edit:HighlightText()
  frame.edit:SetFocus()
  frame:Show()
end

SLASH_ENHSIMEXPORT1 = "/enhexport"
SlashCmdList["ENHSIMEXPORT"] = function()
  local ok, result = pcall(collect)
  if not ok then
    print("|cffff5555EnhSim Export Fehler:|r " .. tostring(result))
    return
  end
  local json = encode(result)
  EnhSimExportDB = EnhSimExportDB or {}
  EnhSimExportDB.last = json
  EnhSimExportDB.time = time and time()
  show(json)
end
