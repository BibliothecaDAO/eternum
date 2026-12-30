#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct RaceGoal {
    pub season_days: u64,
    pub height: u32,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct AspectKey {
    pub game_id: u32,
    pub aspect: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct AspectHyperstructure {
    pub height: u32,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, Default)]
pub struct RaceMember {
    pub glory: u128,
    pub contribution: u128,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct RaceResult {
    pub winner: Option<u8>,
    pub ended_at: u64,
    pub scheduled_end_at: u64,
}

#[starknet::interface]
pub trait IRace<T> {
    fn initialize_race(ref self: T, game_id: u32);
    fn race_member(self: @T, key: crate::resources::ResourceKey) -> RaceMember;
    fn aspect_hyperstructure(self: @T, key: AspectKey) -> AspectHyperstructure;
    fn race_result(self: @T, game_id: u32) -> Option<RaceResult>;
}


pub fn split_payment(amount: u128, shares: Span<crate::deep::DeepShare>) -> Span<u128> {
    assert!(!shares.is_empty() && shares.len() <= crate::rules::DEEP_GUARD_SLOTS.into(), "invalid reward guard count");
    let mut total = 0_u128;
    for share in shares {
        assert!(*share.home != 0 && *share.troops != 0, "empty reward guard");
        total += *share.troops;
    }
    let mut allocated = 0_u128;
    let mut bases = array![];
    let mut remainders = array![];
    for share in shares {
        let weighted = amount * *share.troops;
        let base = weighted / total;
        allocated += base;
        bases.append(base);
        remainders.append(weighted % total);
    }
    let remaining = amount - allocated;
    let mut result = array![];
    for index in 0..shares.len() {
        let remainder = *remainders.at(index);
        let home = *shares.at(index).home;
        let mut ahead = 0_u128;
        for other in 0..shares.len() {
            let other_remainder = *remainders.at(other);
            let other_home = *shares.at(other).home;
            let wins_tie = other_home < home || (other_home == home && other < index);
            if other_remainder > remainder || (other_remainder == remainder && wins_tie) {
                ahead += 1;
            }
        }
        result.append(*bases.at(index) + if ahead < remaining {
            1
        } else {
            0
        });
    }
    result.span()
}
