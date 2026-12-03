-- EnhSim Export: /enhexport öffnet ein Fenster mit JSON zum Kopieren (Strg+A, Strg+C).
-- Bitte ohne Buffs, Elixiere und Weapon-Imbue exportieren, dann stimmen Grund- und Gear-Werte.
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
  s = s:gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n"):gsub("\r", ""):gsub("\t", " ")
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

-- Datensammlung ----------------------------------------------------------------
local STAT_NAMES = { "str", "agi", "sta", "int", "spi" }
local SLOTS = {
  [1] = "head", [2] = "neck", [3] = "shoulder", [5] = "chest", [6] = "waist", [7] = "legs",
  [8] = "feet", [9] = "wrist", [10] = "hands", [11] = "finger1", [12] = "finger2",
  [13] = "trinket1", [14] = "trinket2", [15] = "back", [16] = "mainHand", [17] = "offHand", [18] = "ranged",
}

local function collect()
  local d = { exporter = ADDON, version = "0.1.0" }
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

  d.talents = {}
  local tabs = safe(GetNumTalentTabs) or 0
  for tab = 1, tabs do
    local tabInfo = safeAll(GetTalentTabInfo, tab)
    local t = { name = tabInfo[1], talents = {} }
    local n = safe(GetNumTalents, tab) or 0
    for i = 1, n do
      local info = safeAll(GetTalentInfo, tab, i)
      t.talents[#t.talents + 1] = {
        name = info[1], tier = info[3], column = info[4], rank = info[5], maxRank = info[6],
        tooltip = tooltipLines(scan.SetTalent, tab, i),
      }
    end
    d.talents[#d.talents + 1] = t
  end

  d.spells = {}
  local numTabs = safe(GetNumSpellTabs) or 0
  for tab = 1, numTabs do
    local info = safeAll(GetSpellTabInfo, tab)
    local offset, count = info[3] or 0, info[4] or 0
    for i = offset + 1, offset + count do
      local name, rank
      if GetSpellBookItemName then name, rank = GetSpellBookItemName(i, BOOKTYPE_SPELL or "spell") end
      if not name and GetSpellName then name, rank = GetSpellName(i, BOOKTYPE_SPELL or "spell") end
      if name then
        local setter = scan.SetSpellBookItem or scan.SetSpell
        d.spells[#d.spells + 1] = {
          name = name, rank = rank, tab = info[1],
          tooltip = tooltipLines(setter, i, BOOKTYPE_SPELL or "spell"),
        }
      end
    end
  end

  d.auras = {}
  for i = 1, 40 do
    local name = safe(UnitBuff, "player", i)
    if not name then break end
    d.auras[#d.auras + 1] = name
  end
  local mh = safeAll(GetWeaponEnchantInfo)
  d.weaponEnchant = { hasMain = mh[1], mainId = mh[4], hasOff = mh[5], offId = mh[8] }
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
  EnhSimExportDB = { last = json, time = time and time() }
  show(json)
end
