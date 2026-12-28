#![no_std]
//! Three motions with two fixed seats and one replaceable seat each.
#[path = "../../shared.rs"]
mod shared;
pub use shared::{Case, Error};
use soroban_sdk::{Address, BytesN, Env, Vec, contract, contractimpl, contracttype, symbol_short};

const VACANT: u32 = 6;
const FIRST_ALT: u32 = 3;

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Config {
    pub order: Vec<Address>,
    pub motions: Vec<BytesN<32>>,
    pub masks: Vec<u32>,
    pub window: u32,
    pub delay: u32,
}

#[contracttype]
#[derive(Clone)]
struct Round {
    config: Config,
    cases: Vec<Case>,
    excluded: Vec<u32>,
}

/// Consider at most 4^3 assignments, lexicographic by motion then A/B/C/empty.
/// A new plan displaces the current best only for strictly higher coverage.
fn solve(rows: [u32; 3]) -> [u32; 3] {
    let mut best = [3; 3];
    let mut coverage = 0;
    'plan: for code in 0_u32..64 {
        let ids = [code >> 4, (code >> 2) & 3, code & 3];
        let mut used = 0_u32;
        for i in 0..3 {
            if ids[i] == 3 {
                continue;
            }
            let bit = 1 << ids[i];
            if (rows[i] & bit) == 0 || (used & bit) != 0 {
                continue 'plan;
            }
            used |= bit;
        }
        if used.count_ones() > coverage {
            best = ids;
            coverage = used.count_ones();
            if coverage == 3 {
                break;
            }
        }
    }
    best
}

impl Case {
    fn open(&self, rev: u32) -> Result<(), Error> {
        if self.finalized {
            return Err(Error::Finalized);
        }
        if self.rev != rev {
            return Err(Error::Stale);
        }
        Ok(())
    }

    fn check_holder(&self, rank: u32) -> Result<(), Error> {
        if self.rank == VACANT {
            return Err(Error::Vacant);
        }
        if self.rank != rank {
            return Err(Error::WrongRank);
        }
        Ok(())
    }

    fn start_challenge(&mut self, now: u32, delay: u32) -> Result<(), Error> {
        if self.ready == 0 && !self.pending && self.rank != VACANT && self.votes.count_ones() >= 2 {
            self.ready = now.checked_add(delay).ok_or(Error::Overflow)?;
        }
        Ok(())
    }

    fn bump(&mut self) -> Result<(), Error> {
        self.rev = self.rev.checked_add(1).ok_or(Error::Overflow)?;
        Ok(())
    }
}

impl Round {
    fn load(env: &Env) -> Self {
        env.storage()
            .instance()
            .get(&symbol_short!("round"))
            .unwrap()
    }

    fn save(&self, env: &Env) {
        env.storage().instance().set(&symbol_short!("round"), self);
    }

    fn get(&self, i: u32) -> Result<Case, Error> {
        self.cases.get(i).ok_or(Error::BadCase)
    }

    fn exclude(&mut self, i: u32, rank: u32) {
        let old = self.excluded.get(i).unwrap();
        self.excluded.set(i, old | (1 << (rank - FIRST_ALT)));
    }

    /// A departure or expired offer triggers a single atomic rematch.
    /// Record all expired edges before optimizing so a stale offer cannot
    /// silently acquire a fresh deadline. Seated alternates retain capacity.
    fn rematch(&mut self, departing: u32, now: u32) -> Result<(), Error> {
        let mut held = 0_u32;
        let mut rows = [0_u32; 3];
        for i in 0..3 {
            let c = self.get(i)?;
            if i != departing && !c.pending && c.rank != VACANT {
                if c.rank >= FIRST_ALT {
                    held |= 1 << (c.rank - FIRST_ALT);
                }
                continue;
            }
            if c.rank >= FIRST_ALT
                && c.rank != VACANT
                && (i == departing || (c.pending && now >= c.deadline))
            {
                self.exclude(i, c.rank);
            }
            rows[i as usize] = self.config.masks.get(i).unwrap() & !self.excluded.get(i).unwrap();
        }
        let plan = solve(rows.map(|mask| mask & !held));
        for i in 0..3 {
            let mut c = self.get(i)?;
            let rank = FIRST_ALT + plan[i as usize];
            if i != departing && ((!c.pending && c.rank != VACANT) || c.rank == rank) {
                continue;
            }
            c.rank = rank;
            c.pending = rank != VACANT;
            c.deadline = if c.pending {
                now.checked_add(self.config.window).ok_or(Error::Overflow)?
            } else {
                0
            };
            c.votes &= !1;
            c.ready = 0;
            c.bump()?;
            self.cases.set(i, c);
        }
        Ok(())
    }
}

#[contract]
pub struct Panel;

#[contractimpl]
impl Panel {
    pub fn __constructor(
        env: Env,
        order: Vec<Address>,
        motions: Vec<BytesN<32>>,
        masks: Vec<u32>,
        window: u32,
        delay: u32,
    ) -> Result<(), Error> {
        if order.len() != 6 || motions.len() != 3 || masks.len() != 3 || window == 0 || delay == 0 {
            return Err(Error::BadSetup);
        }
        for i in 0..6 {
            for j in 0..i {
                if order.get(i) == order.get(j) || (i < 3 && motions.get(i) == motions.get(j)) {
                    return Err(Error::BadSetup);
                }
            }
        }
        let mut cases = Vec::new(&env);
        for i in 0..3 {
            if masks.get(i).unwrap() > 7 {
                return Err(Error::BadSetup);
            }
            cases.push_back(Case {
                rank: 0,
                pending: false,
                deadline: 0,
                rev: 0,
                votes: 0,
                ready: 0,
                motion: motions.get(i).unwrap(),
                finalized: false,
            });
        }
        Round {
            config: Config {
                order,
                motions,
                masks,
                window,
                delay,
            },
            cases,
            excluded: soroban_sdk::vec![&env, 0, 0, 0],
        }
        .save(&env);
        Ok(())
    }

    pub fn config(env: Env) -> Config {
        Round::load(&env).config
    }
    pub fn state(env: Env, i: u32) -> Result<Case, Error> {
        Round::load(&env).get(i)
    }
    pub fn excluded(env: Env, i: u32) -> Result<u32, Error> {
        Round::load(&env).excluded.get(i).ok_or(Error::BadCase)
    }

    /// Pure preview with the same function used to plan outstanding offers.
    /// Outputs local alternate indices 0,1,2 or 3 for vacant, not roster ranks.
    pub fn plan(masks: Vec<u32>) -> Result<(u32, u32, u32), Error> {
        if masks.len() != 3 || masks.iter().any(|row| row > 7) {
            return Err(Error::BadSetup);
        }
        let [a, b, c] = solve([
            masks.get(0).unwrap(),
            masks.get(1).unwrap(),
            masks.get(2).unwrap(),
        ]);
        Ok((a, b, c))
    }

    /// Rank zero can recuse separately on each motion. An alternate can
    /// decline a pending offer or resign after accepting.
    pub fn leave(env: Env, i: u32, rank: u32, rev: u32) -> Result<(), Error> {
        let mut r = Round::load(&env);
        let c = r.get(i)?;
        c.open(rev)?;
        c.check_holder(rank)?;
        let now = env.ledger().sequence();
        if c.pending && now >= c.deadline {
            return Err(Error::Expired);
        }
        r.config.order.get(rank).unwrap().require_auth();
        r.rematch(i, now)?;
        r.save(&env);
        Ok(())
    }

    pub fn timeout(env: Env, i: u32, rank: u32, rev: u32) -> Result<(), Error> {
        let mut r = Round::load(&env);
        let c = r.get(i)?;
        c.open(rev)?;
        c.check_holder(rank)?;
        if !c.pending {
            return Err(Error::NotPending);
        }
        let now = env.ledger().sequence();
        if now < c.deadline {
            return Err(Error::TooEarly);
        }
        r.rematch(i, now)?;
        r.save(&env);
        Ok(())
    }

    pub fn accept(env: Env, i: u32, rank: u32, rev: u32) -> Result<(), Error> {
        let mut r = Round::load(&env);
        let mut c = r.get(i)?;
        c.open(rev)?;
        c.check_holder(rank)?;
        if !c.pending {
            return Err(Error::NotPending);
        }
        let now = env.ledger().sequence();
        if now >= c.deadline {
            return Err(Error::Expired);
        }
        r.config.order.get(rank).unwrap().require_auth();
        c.pending = false;
        c.deadline = 0;
        c.bump()?;
        c.start_challenge(now, r.config.delay)?;
        r.cases.set(i, c);
        r.save(&env);
        Ok(())
    }

    pub fn approve(env: Env, i: u32, rank: u32, rev: u32, motion: BytesN<32>) -> Result<(), Error> {
        let mut r = Round::load(&env);
        let mut c = r.get(i)?;
        c.open(rev)?;
        if motion != c.motion {
            return Err(Error::BadMotion);
        }
        let slot = if rank == 1 || rank == 2 {
            rank
        } else {
            c.check_holder(rank)?;
            if c.pending {
                return Err(Error::Pending);
            }
            0
        };
        let bit = 1 << slot;
        if c.votes & bit != 0 {
            return Err(Error::AlreadyVoted);
        }
        r.config.order.get(rank).unwrap().require_auth();
        c.votes |= bit;
        c.start_challenge(env.ledger().sequence(), r.config.delay)?;
        r.cases.set(i, c);
        r.save(&env);
        Ok(())
    }

    /// Permissionless and idempotent for this exact revision and digest.
    /// Pre-sealing cannot consume the registry's right to read the receipt.
    pub fn seal(env: Env, i: u32, rev: u32, motion: BytesN<32>) -> Result<Case, Error> {
        let mut r = Round::load(&env);
        let mut c = r.get(i)?;
        if rev != c.rev {
            return Err(Error::Stale);
        }
        if motion != c.motion {
            return Err(Error::BadMotion);
        }
        if c.finalized {
            return Ok(c);
        }
        if c.rank == VACANT {
            return Err(Error::Vacant);
        }
        if c.pending {
            return Err(Error::Pending);
        }
        if c.votes.count_ones() < 2 || c.ready == 0 {
            return Err(Error::NoQuorum);
        }
        if env.ledger().sequence() < c.ready {
            return Err(Error::Challenge);
        }
        c.finalized = true;
        r.cases.set(i, c.clone());
        r.save(&env);
        Ok(c)
    }
}
