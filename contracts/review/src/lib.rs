#![no_std]
//! One independent Testnet grant. Every occupied seat can change hands.
#[path = "../../v3.rs"]
mod v3;
use soroban_sdk::{Address, BytesN, Env, Vec, contract, contractimpl, symbol_short};
pub use v3::{Error, ReviewState};

#[contract]
pub struct Review;

impl ReviewState {
    fn save(&self, env: &Env) {
        env.storage().instance().set(&symbol_short!("review"), self);
    }

    fn open(&self, rev: u32) -> Result<(), Error> {
        if self.result != 0 {
            return Err(Error::Finalized);
        }
        if self.rev != rev {
            return Err(Error::Stale);
        }
        Ok(())
    }

    fn member(&self, rank: u32, allowed: u32) -> Result<Address, Error> {
        if rank >= 6 || (allowed & (1 << rank)) == 0 {
            return Err(Error::WrongRank);
        }
        Ok(self.order.get(rank).unwrap())
    }

    fn outcome(&self) -> u32 {
        if self.active.count_ones() != self.size {
            return 0;
        }
        if self.votes.count_ones() >= self.threshold {
            return 1;
        }
        if self.no.count_ones() > self.size - self.threshold {
            return 2;
        }
        0
    }

    fn start_wait(&mut self, now: u32) -> Result<(), Error> {
        if self.ready == 0 && self.outcome() != 0 {
            self.ready = now.checked_add(self.delay).ok_or(Error::Overflow)?;
        }
        Ok(())
    }

    // Vacancies share an offer deadline. Preserve the deadline of an
    // outstanding offer and retire expired offers before making new ones.
    fn refill(&mut self, now: u32) -> Result<(), Error> {
        if self.pending != 0 && now >= self.deadline {
            self.excluded |= self.pending;
            self.pending = 0;
        }
        if self.pending == 0 {
            self.deadline = 0;
        }
        let eligible = (self.mask << 3) & !(self.active | self.pending | self.excluded);
        for rank in 3..6 {
            if (self.active | self.pending).count_ones() == self.size {
                break;
            }
            self.pending |= eligible & (1 << rank);
        }
        if self.pending != 0 && self.deadline == 0 {
            self.deadline = now.checked_add(self.window).ok_or(Error::Overflow)?;
        }
        self.rev = self.rev.checked_add(1).ok_or(Error::Overflow)?;
        self.ready = 0;
        self.start_wait(now)
    }
}

fn cast(env: Env, rank: u32, rev: u32, motion: BytesN<32>, yes: bool) -> Result<(), Error> {
    let mut s = Review::state(env.clone());
    s.open(rev)?;
    if s.motion != motion {
        return Err(Error::BadMotion);
    }
    let who = s.member(rank, s.active)?;
    let bit = 1 << rank;
    if (s.votes | s.no) & bit != 0 {
        return Err(Error::AlreadyVoted);
    }
    who.require_auth();
    if yes {
        s.votes |= bit;
    } else {
        s.no |= bit;
    }
    s.start_wait(env.ledger().sequence())?;
    s.save(&env);
    Ok(())
}

#[contractimpl]
impl Review {
    pub fn __constructor(
        env: Env,
        order: Vec<Address>,
        motion: BytesN<32>,
        size: u32,
        threshold: u32,
        mask: u32,
        delay: u32,
        window: u32,
    ) -> Result<(), Error> {
        if order.len() != 6
            || !(2..=3).contains(&size)
            || !(1..=size).contains(&threshold)
            || mask > 7
            || delay == 0
            || window == 0
        {
            return Err(Error::BadSetup);
        }
        for i in 0..6 {
            for j in 0..i {
                if order.get(i) == order.get(j) {
                    return Err(Error::BadSetup);
                }
            }
        }
        ReviewState {
            order,
            motion,
            size,
            threshold,
            mask,
            delay,
            window,
            rev: 0,
            active: (1 << size) - 1,
            pending: 0,
            excluded: 0,
            deadline: 0,
            votes: 0,
            no: 0,
            ready: 0,
            result: 0,
        }
        .save(&env);
        Ok(())
    }

    pub fn state(env: Env) -> ReviewState {
        env.storage()
            .instance()
            .get(&symbol_short!("review"))
            .unwrap()
    }

    pub fn approve(env: Env, rank: u32, rev: u32, motion: BytesN<32>) -> Result<(), Error> {
        cast(env, rank, rev, motion, true)
    }

    pub fn reject(env: Env, rank: u32, rev: u32, motion: BytesN<32>) -> Result<(), Error> {
        cast(env, rank, rev, motion, false)
    }

    pub fn leave(env: Env, rank: u32, rev: u32) -> Result<(), Error> {
        let mut s = Self::state(env.clone());
        s.open(rev)?;
        let who = s.member(rank, s.active | s.pending)?;
        let bit = 1 << rank;
        let now = env.ledger().sequence();
        if s.pending & bit != 0 && now >= s.deadline {
            return Err(Error::Expired);
        }
        who.require_auth();
        s.active &= !bit;
        s.pending &= !bit;
        s.votes &= !bit;
        s.no &= !bit;
        s.excluded |= bit;
        s.refill(now)?;
        s.save(&env);
        Ok(())
    }

    pub fn accept(env: Env, rank: u32, rev: u32) -> Result<(), Error> {
        let mut s = Self::state(env.clone());
        s.open(rev)?;
        if s.pending == 0 {
            return Err(Error::NotPending);
        }
        let who = s.member(rank, s.pending)?;
        let now = env.ledger().sequence();
        if now >= s.deadline {
            return Err(Error::Expired);
        }
        who.require_auth();
        s.pending &= !(1 << rank);
        s.active |= 1 << rank;
        s.refill(now)?;
        s.save(&env);
        Ok(())
    }

    pub fn timeout(env: Env, rev: u32) -> Result<(), Error> {
        let mut s = Self::state(env.clone());
        s.open(rev)?;
        if s.pending == 0 {
            return Err(Error::NotPending);
        }
        let now = env.ledger().sequence();
        if now < s.deadline {
            return Err(Error::TooEarly);
        }
        s.refill(now)?;
        s.save(&env);
        Ok(())
    }

    pub fn seal(env: Env, rev: u32, motion: BytesN<32>) -> Result<ReviewState, Error> {
        let mut s = Self::state(env.clone());
        if s.motion != motion {
            return Err(Error::BadMotion);
        }
        if s.rev != rev {
            return Err(Error::Stale);
        }
        if s.result != 0 {
            return Ok(s);
        }
        if s.pending != 0 {
            return Err(Error::Pending);
        }
        if s.active.count_ones() != s.size {
            return Err(Error::Vacant);
        }
        let outcome = s.outcome();
        if outcome == 0 || s.ready == 0 {
            return Err(Error::NoDecision);
        }
        if env.ledger().sequence() < s.ready {
            return Err(Error::Challenge);
        }
        s.result = outcome;
        s.save(&env);
        Ok(s)
    }
}
