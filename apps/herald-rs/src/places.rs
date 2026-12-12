use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Arc;

use parking_lot::Mutex;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

use crate::tables::TABLES;

struct Held {
    streams: usize,
    turn: Arc<Semaphore>,
}

type Callers = Arc<Mutex<HashMap<IpAddr, Held>>>;

#[derive(Default)]
pub struct Places {
    callers: Callers,
}

pub struct Place {
    caller: IpAddr,
    callers: Callers,
    turn: Arc<Semaphore>,
}

pub struct Turn {
    _permit: OwnedSemaphorePermit,
    _place: Arc<Place>,
}

impl Places {
    pub fn take(&self, caller: IpAddr) -> Option<Arc<Place>> {
        let mut callers = self.callers.lock();
        let held = callers.entry(caller).or_insert_with(|| Held { streams: 0, turn: Arc::new(Semaphore::new(1)) });
        if held.streams >= TABLES.limits.streams {
            return None;
        }
        held.streams += 1;
        Some(Arc::new(Place { caller, callers: self.callers.clone(), turn: held.turn.clone() }))
    }
}

impl Place {
    pub async fn snapshot_turn(self: &Arc<Self>) -> Result<Turn, String> {
        let permit = self.turn.clone().acquire_owned().await.map_err(|error| error.to_string())?;
        Ok(Turn { _permit: permit, _place: self.clone() })
    }
}

impl Drop for Place {
    fn drop(&mut self) {
        let mut callers = self.callers.lock();
        if let Some(held) = callers.get_mut(&self.caller) {
            held.streams -= 1;
            if held.streams == 0 {
                callers.remove(&self.caller);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Places;
    use crate::tables::TABLES;

    const CALLER: std::net::IpAddr = std::net::IpAddr::V4(std::net::Ipv4Addr::LOCALHOST);

    #[test]
    fn a_caller_holds_at_most_its_places_and_gives_them_back() {
        let places = Places::default();
        let mut held: Vec<_> = (0..TABLES.limits.streams).map(|_| places.take(CALLER).unwrap()).collect();
        assert!(places.take(CALLER).is_none());
        assert!(places.take("10.0.0.1".parse().unwrap()).is_some());
        held.pop();
        assert!(places.take(CALLER).is_some());
        held.clear();
        assert!(places.callers.lock().is_empty());
    }

    #[tokio::test]
    async fn a_turn_outlives_the_stream_that_took_it() {
        let places = Places::default();
        let left = places.take(CALLER).unwrap();
        let building = left.snapshot_turn().await.unwrap();
        drop(left);
        let next = places.take(CALLER).unwrap();
        assert!(next.turn.try_acquire().is_err());
        drop(building);
        assert!(next.turn.try_acquire().is_ok());
    }
}
