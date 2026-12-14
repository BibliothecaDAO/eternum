pub fn set(model: felt252, keys: Span<felt252>, values: Span<felt252>) {
    let row = crate::events::RowSet { version: 1, model, keys, values };
    let mut event_keys = array![selector!("RowSet")];
    let mut event_data = array![];
    starknet::Event::append_keys_and_data(@row, ref event_keys, ref event_data);
    starknet::syscalls::emit_event_syscall(event_keys.span(), event_data.span()).unwrap();
}
