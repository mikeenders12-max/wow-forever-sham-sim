/**
 * Lage der Talente im Baum (Reihe 1-7, Spalte 1-4) und Icon-Namen.
 * Die genaue Forever-Anordnung ist öffentlich nicht bekannt; die Lage folgt Classic/TBC und den
 * Forever-Meilensteinen (11/16/21/31 Punkte). Der Sim kennt nur Talente mit Kampfwirkung.
 */
export const TALENT_LAYOUT: Record<string, { row: number; col: number; icon: string }> = {
  // Verstärkung
  ancestralKnowledge: { row: 1, col: 2, icon: 'spell_shadow_grimward' },
  thunderingStrikes: { row: 2, col: 2, icon: 'ability_thunderbolt' },
  improvedGhostWolf: { row: 2, col: 3, icon: 'spell_nature_spiritwolf' },
  improvedLightningShield: { row: 2, col: 4, icon: 'spell_nature_lightningshield' },
  shamanisticFocus: { row: 3, col: 3, icon: 'spell_nature_elementalabsorption' },
  anticipation: { row: 3, col: 4, icon: 'spell_nature_mirrorimage' },
  stormstrike: { row: 4, col: 1, icon: 'ability_shaman_stormstrike' },
  flurry: { row: 4, col: 2, icon: 'ability_ghoulfrenzy' },
  toughness: { row: 4, col: 3, icon: 'spell_holy_devotion' },
  improvedStormstrike: { row: 5, col: 1, icon: 'spell_shaman_improvedstormstrike' },
  spiritWeapons: { row: 5, col: 2, icon: 'ability_parry' },
  elementalWeapons: { row: 5, col: 3, icon: 'spell_fire_flametounge' },
  mentalQuickness: { row: 6, col: 1, icon: 'spell_nature_mentalquickness' },
  maelstromWeapon: { row: 6, col: 2, icon: 'spell_shaman_maelstromweapon' },
  mentalDexterity: { row: 6, col: 3, icon: 'ability_mage_studentofthemind' },
  rageOfTheFarseer: { row: 7, col: 2, icon: 'spell_nature_unleashedrage' },
  // Elementar
  convection: { row: 1, col: 2, icon: 'spell_nature_wispsplode' },
  concussion: { row: 1, col: 3, icon: 'spell_fire_fireball' },
  callOfFlame: { row: 2, col: 3, icon: 'spell_fire_immolation' },
  elementalDevastation: { row: 2, col: 4, icon: 'spell_fire_elementaldevastation' },
  elementalFocus: { row: 3, col: 1, icon: 'spell_shadow_manaburn' },
  reverberation: { row: 3, col: 2, icon: 'spell_frost_frostward' },
  elementalWarding: { row: 2, col: 1, icon: 'spell_nature_spiritarmor' },
  elementalAlacrity: { row: 2, col: 2, icon: 'spell_nature_stormreach' },
  trialByFire: { row: 3, col: 3, icon: 'spell_fire_sealoffire' },
  eyeOfTheStorm: { row: 4, col: 1, icon: 'spell_shadow_soulleech_2' },
  earthbound: { row: 4, col: 2, icon: 'spell_nature_strengthofearthtotem02' },
  elementalReach: { row: 4, col: 3, icon: 'spell_nature_stormreach' },
  callOfThunder: { row: 5, col: 2, icon: 'spell_nature_callstorm' },
  elementalFury: { row: 5, col: 3, icon: 'spell_fire_volcano' },
  lightningOverload: { row: 6, col: 2, icon: 'spell_nature_lightningoverload' },
  lightningMastery: { row: 7, col: 2, icon: 'spell_lightning_lightningbolt01' },
  // Wiederherstellung
  tidalFocus: { row: 1, col: 3, icon: 'spell_frost_manarecharge' },
  mindfulness: { row: 2, col: 2, icon: 'spell_nature_manaregentotem' },
};
