#![no_std]
//! A sponsor signs one fixed token transfer once the review is sealed.
#[path = "../../v3.rs"]
mod v3;
use soroban_sdk::{
    Address, BytesN, Env, contract, contractclient, contractimpl, contracttype, symbol_short, token,
};
pub use v3::{Error, ReviewState};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Grant {
    pub panel: Address,
    pub sponsor: Address,
    pub token: Address,
    pub recipient: Address,
    pub amount: i128,
    pub motion: BytesN<32>,
    pub paid: bool,
}

#[contractclient(name = "PanelClient")]
pub trait Panel {
    fn state(env: Env) -> ReviewState;
}

#[contract]
pub struct Sponsor;

#[contractimpl]
impl Sponsor {
    pub fn __constructor(
        env: Env,
        panel: Address,
        sponsor: Address,
        token: Address,
        recipient: Address,
        amount: i128,
        motion: BytesN<32>,
    ) -> Result<(), Error> {
        if amount <= 0 || sponsor == recipient {
            return Err(Error::BadSetup);
        }
        let grant = Grant {
            panel,
            sponsor,
            token,
            recipient,
            amount,
            motion,
            paid: false,
        };
        env.storage()
            .instance()
            .set(&symbol_short!("grant"), &grant);
        Ok(())
    }

    pub fn grant(env: Env) -> Grant {
        env.storage()
            .instance()
            .get(&symbol_short!("grant"))
            .unwrap()
    }

    pub fn release(env: Env, motion: BytesN<32>) -> Result<(), Error> {
        let mut g = Self::grant(env.clone());
        if g.motion != motion {
            return Err(Error::BadMotion);
        }
        if g.paid {
            return Err(Error::Paid);
        }
        let s = match PanelClient::new(&env, &g.panel).try_state() {
            Ok(Ok(state)) => state,
            _ => return Err(Error::PanelFailure),
        };
        if s.motion != motion {
            return Err(Error::BadMotion);
        }
        if s.result != 1
            || s.pending != 0
            || s.active.count_ones() != s.size
            || s.votes & !s.active != 0
            || s.votes.count_ones() < s.threshold
            || s.ready == 0
            || s.ready > env.ledger().sequence()
        {
            return Err(Error::NoDecision);
        }
        g.sponsor.require_auth();
        g.paid = true;
        env.storage().instance().set(&symbol_short!("grant"), &g);
        token::Client::new(&env, &g.token).transfer(&g.sponsor, &g.recipient, &g.amount);
        Ok(())
    }
}
