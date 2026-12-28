//! Shared Soroban ABI for the panel and its consuming registry.
use soroban_sdk::{BytesN, contracterror, contracttype};

#[contracterror]
#[derive(Debug, Clone, Copy, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadSetup = 1,
    BadCase = 2,
    Stale = 3,
    WrongRank = 4,
    NotPending = 5,
    Expired = 6,
    TooEarly = 7,
    Pending = 8,
    Vacant = 9,
    BadMotion = 10,
    AlreadyVoted = 11,
    NoQuorum = 12,
    Challenge = 13,
    Finalized = 14,
    Recorded = 15,
    PanelFailure = 16,
    Overflow = 17,
}

/// Votes use seat positions. Rank 3, 4 or 5, when seated, votes in position 0.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Case {
    pub rank: u32,
    pub pending: bool,
    pub deadline: u32,
    pub rev: u32,
    pub votes: u32,
    pub ready: u32,
    pub motion: BytesN<32>,
    pub finalized: bool,
}
