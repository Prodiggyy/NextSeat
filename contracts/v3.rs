//! Shared ABI for one grant and its sponsor.
use soroban_sdk::{Address, BytesN, Vec, contracterror, contracttype};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadSetup = 1,
    Stale = 3,
    WrongRank = 4,
    NotPending = 5,
    Expired = 6,
    TooEarly = 7,
    Pending = 8,
    Vacant = 9,
    BadMotion = 10,
    AlreadyVoted = 11,
    NoDecision = 12,
    Challenge = 13,
    Finalized = 14,
    Paid = 15,
    PanelFailure = 16,
    Overflow = 17,
}

/// active, pending, excluded, votes and no each use one bit per roster rank.
/// Only mask uses local alternate positions 0 through 2.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReviewState {
    pub order: Vec<Address>,
    pub motion: BytesN<32>,
    pub size: u32,
    pub threshold: u32,
    pub mask: u32,
    pub delay: u32,
    pub window: u32,
    pub rev: u32,
    pub active: u32,
    pub pending: u32,
    pub excluded: u32,
    pub deadline: u32,
    pub votes: u32,
    pub no: u32,
    pub ready: u32,
    pub result: u32,
}
