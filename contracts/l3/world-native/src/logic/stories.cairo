use starknet::Event;
use crate::ownership::{Story, StoryEvent};
use crate::resources::ResourceKey;

pub fn emit_entity_story(key: ResourceKey, actor: starknet::ContractAddress, story: Story, timestamp: u64) {
    emit_story(key.game_id, actor, Some(key.entity_id), story, timestamp);
}

pub fn emit_account_story(game_id: u32, actor: starknet::ContractAddress, story: Story, timestamp: u64) {
    emit_story(game_id, actor, None, story, timestamp);
}

fn emit_story(game_id: u32, actor: starknet::ContractAddress, entity_id: Option<u64>, story: Story, timestamp: u64) {
    let event = StoryEvent {
        version: 2,
        game_id,
        owner: Some(actor),
        entity_id,
        tx_hash: starknet::get_tx_info().unbox().transaction_hash,
        story,
        timestamp,
    };
    let mut keys = array![selector!("StoryEvent")];
    let mut data = array![];
    event.append_keys_and_data(ref keys, ref data);
    starknet::syscalls::emit_event_syscall(keys.span(), data.span()).unwrap();
}
