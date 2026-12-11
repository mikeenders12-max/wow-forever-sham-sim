-- Test des Addons außerhalb des Spiels (WoW-API als Attrappe): Profile importieren, umschalten, Ausdauer/Rüstung werten.
-- Aufruf: lua5.1 test/lua/profiles.lua addon/EnhSimExport <datei mit ENHSIM1-Zeilen>
local stub; stub = setmetatable({}, { __index = function() return function() return stub end end, __call = function() return stub end })
CreateFrame = function() return stub end
UIParent = stub; UISpecialFrames = {}; SlashCmdList = {}; tinsert = table.insert
UnitLevel = function() return 55 end
GetInventoryItemLink = function() return nil end
dofile(arg[1] .. "/LootData.lua"); dofile(arg[1] .. "/EnhSimAdvisor.lua")
local A = EnhSimAdvisor
-- Migration: altes Einzel-Set
EnhSimExportDB = { weights = A.parseWeights("ENHSIM1;lvl=52;dps=100;dpsap=0.05;ppm=1;scen=Questen;ap=1;str=2") }
assert(A.weights().prof == "Questen" and A.weights().scen == "Questen")
assert(EnhSimExportDB.active == "Questen" and EnhSimExportDB.weights == nil)
local f = io.open(arg[2]); local s = f:read("*a"); f:close()
local list = assert(A.parseWeightSet(s))
assert(#list == 3, #list)
A.storeProfiles(list)
assert(EnhSimExportDB.active == "PvE", EnhSimExportDB.active)
local item = A.parseItem({ "Undying Headdress", "Head | Mail", "235 Armor", "+17 Stamina", "+8 Intellect" })
assert(item.s.armor == 235 and item.s.sta == 17)
local str = A.parseItem({ "X", "+10 Strength" }); local sta = A.parseItem({ "Y", "+10 Stamina" })
for _, n in ipairs({ "PvE", "PvP-Leveln", "PvP-Set" }) do -- Ausgabe zur Kontrolle
  local W = A.setProfile(n:lower():sub(1, 5) == "pvp-l" and "pvp-l" or n)
  print(W.prof, string.format("10 Str=%.1f  10 Sta=%.1f  Helm=%.1f", A.score(str, W), A.score(sta, W), A.score(item, W)))
end
-- Durchschalten
A.setProfile("PvE"); assert(A.setProfile().prof == "PvP-Leveln"); assert(A.setProfile().prof == "PvP-Set"); assert(A.setProfile().prof == "Questen"); assert(A.setProfile().prof == "PvE")
SlashCmdList.ENHSIM("profil pvp-set"); SlashCmdList.ENHSIM("status")
print("ok")
