#[cfg(not(feature: "blitz"))]
pub mod achievements;
pub mod altars;
pub mod army_combat;
pub mod army_days;
pub mod army_discovery;
pub mod army_relics;
pub mod army_slot_storage;
pub mod army_slots;
pub mod arrivals;
pub mod aspect_activity;
pub mod aspects;
#[cfg(feature: "blitz")]
pub mod blitz;
#[cfg(not(feature: "blitz"))]
pub mod boon_effects;
pub mod boons;
#[cfg(not(feature: "blitz"))]
pub mod boss_powers;
pub mod bridge_domain;
pub mod buildings;
pub mod combat;
pub mod combat_domain;
#[cfg(not(feature: "blitz"))]
pub mod construction;
pub mod deep;
#[cfg(not(feature: "blitz"))]
pub mod deep_armies;
pub mod deep_garrisons;
#[cfg(not(feature: "blitz"))]
pub mod deep_rules;
pub mod deep_shadow;
pub mod deep_sites;
pub mod deep_ticks;
pub mod deposits;
#[cfg(not(feature: "blitz"))]
pub mod discovery;
pub mod economy;
pub mod entry;
#[cfg(not(feature: "blitz"))]
pub mod expedition_rules;
pub mod expeditions;
pub mod extraction;
#[cfg(not(feature: "blitz"))]
pub mod family_combat;
pub mod fragments;
pub mod game;
pub mod glory;
pub mod guards;
pub mod guilds;
pub mod land;
pub mod lords;
pub mod map;
pub mod mines;
pub mod movement;
pub mod oath_commands;
pub mod oaths;
pub mod placement;
#[cfg(not(feature: "blitz"))]
pub mod prizes;
pub mod production;
pub mod production_domain;
pub mod progression;
#[cfg(not(feature: "blitz"))]
pub mod quest_progress;
pub mod quests;
pub mod race;
pub mod realms;
pub mod registrar;
pub mod registry;
pub mod release;
pub mod relics;
pub mod relics_domain;
pub mod research;
pub mod resources;
pub mod resources_domain;
pub mod season;
pub mod settlement;
pub mod settlement_domain;
pub mod skins;
#[cfg(not(feature: "blitz"))]
pub mod slot_rows;
pub mod spires;
pub mod stamina_effects;
#[cfg(not(feature: "blitz"))]
pub mod stores;
pub mod stories;

pub mod structure_actions;
pub mod structures;

pub mod terrain;
pub mod transfer_loadout;
pub mod troop_transfers;
pub mod troops;
pub mod upgrades;
pub mod veil_boss;
pub mod village;
#[cfg(feature: "blitz")]
pub use blitz::{
    achievements, boon_effects, boss_powers, combat as family_combat, construction, deep_armies, deep_rules,
    expedition_rules, quest_progress, slot_rows, stores,
};
