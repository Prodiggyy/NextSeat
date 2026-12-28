#![no_std]
//! An award is a decision record. This registry never transfers any assets.
#[path = "../../shared.rs"]
mod shared;
pub use shared::{Case, Error};
use soroban_sdk::{Address, BytesN, Env, contract, contractclient, contractimpl, symbol_short};

#[contractclient(name = "SealClient")]
pub trait Seal {
    fn seal(env: Env, i: u32, rev: u32, motion: BytesN<32>) -> Result<Case, Error>;
}

#[contract]
pub struct Registry;

#[contractimpl]
impl Registry {
    pub fn __constructor(env: Env, panel: Address) {
        env.storage()
            .instance()
            .set(&symbol_short!("panel"), &panel);
    }

    pub fn panel(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&symbol_short!("panel"))
            .unwrap()
    }

    pub fn award(env: Env, i: u32) -> Result<Option<Case>, Error> {
        if i >= 3 {
            return Err(Error::BadCase);
        }
        Ok(env.storage().instance().get(&i))
    }

    /// Any relayer can submit the current decision. The contract reads its
    /// evidence directly from the one panel fixed at construction.
    pub fn record(env: Env, i: u32, rev: u32, motion: BytesN<32>) -> Result<Case, Error> {
        if Self::award(env.clone(), i)?.is_some() {
            return Err(Error::Recorded);
        }
        let panel = Self::panel(env.clone());
        let sealed = match SealClient::new(&env, &panel).try_seal(&i, &rev, &motion) {
            Ok(Ok(case)) => case,
            Err(Ok(code)) => return Err(code),
            _ => return Err(Error::PanelFailure),
        };
        if !sealed.finalized
            || sealed.motion != motion
            || sealed.rev != rev
            || sealed.pending
            || !matches!(sealed.rank, 0 | 3..=5)
            || sealed.votes > 7
            || sealed.votes.count_ones() < 2
            || sealed.ready == 0
            || env.ledger().sequence() < sealed.ready
        {
            return Err(Error::PanelFailure);
        }
        env.storage().instance().set(&i, &sealed);
        Ok(sealed)
    }
}
