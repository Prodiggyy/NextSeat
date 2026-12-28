use nextseat_review::{Error as R, Review, ReviewClient};
use nextseat_sponsor::{Error as S, Sponsor, SponsorClient};
use soroban_sdk::{
    Address, BytesN, Env, Vec,
    testutils::{Address as _, EnvTestConfig, Ledger},
    token,
};
use std::{fs, path::PathBuf};

struct GrantTest {
    env: Env,
    review: Address,
    sponsor: Address,
    payer: Address,
    recipient: Address,
    token: Address,
    motion: BytesN<32>,
}

fn module(name: &str) -> Option<std::vec::Vec<u8>> {
    std::env::var_os("NEXTSEAT_WASM_DIR")
        .map(|dir| fs::read(PathBuf::from(dir).join(name)).expect("NextSeat Wasm"))
}

impl GrantTest {
    fn new(size: u32, threshold: u32, mask: u32) -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.ledger().set_sequence_number(100);
        env.mock_all_auths();
        let mut people = Vec::new(&env);
        for _ in 0..6 {
            people.push_back(Address::generate(&env));
        }
        let motion = BytesN::<32>::from_array(&env, &[42; 32]);
        let args = (&people, &motion, size, threshold, mask, 6_u32, 10_u32);
        let review = match module("nextseat_review.wasm") {
            Some(wasm) => env.register(wasm.as_slice(), args),
            None => env.register(Review, args),
        };
        let payer = Address::generate(&env);
        let recipient = Address::generate(&env);
        let token = env
            .register_stellar_asset_contract_v2(Address::generate(&env))
            .address();
        token::StellarAssetClient::new(&env, &token).mint(&payer, &1_000);
        let args = (&review, &payer, &token, &recipient, 125_i128, &motion);
        let sponsor = match module("nextseat_sponsor.wasm") {
            Some(wasm) => env.register(wasm.as_slice(), args),
            None => env.register(Sponsor, args),
        };
        Self {
            env,
            review,
            sponsor,
            payer,
            recipient,
            token,
            motion,
        }
    }

    fn r(&self) -> ReviewClient<'_> {
        ReviewClient::new(&self.env, &self.review)
    }
    fn s(&self) -> SponsorClient<'_> {
        SponsorClient::new(&self.env, &self.sponsor)
    }
    fn at(&self, n: u32) {
        self.env.ledger().set_sequence_number(n);
    }
    fn balances(&self) -> (i128, i128) {
        let t = token::Client::new(&self.env, &self.token);
        (t.balance(&self.payer), t.balance(&self.recipient))
    }
}

#[test]
fn approved_grant_pays_exactly_once_after_a_separate_seal() {
    let f = GrantTest::new(3, 2, 7);
    let (r, s, m) = (f.r(), f.s(), &f.motion);
    let changed = BytesN::<32>::from_array(&f.env, &[43; 32]);
    assert_eq!(r.try_approve(&0, &0, &changed), Err(Ok(R::BadMotion)));
    r.approve(&0, &0, m);
    assert_eq!(r.try_reject(&0, &0, m), Err(Ok(R::AlreadyVoted)));
    r.approve(&1, &0, m);
    assert_eq!(r.state().ready, 106);
    assert_eq!(r.try_seal(&0, m), Err(Ok(R::Challenge)));
    assert_eq!(s.try_release(&changed), Err(Ok(S::BadMotion)));
    f.at(106);
    assert_eq!(s.try_release(m), Err(Ok(S::NoDecision)));
    assert_eq!(f.balances(), (1000, 0));
    assert_eq!(r.try_seal(&0, &changed), Err(Ok(R::BadMotion)));
    let final_state = r.seal(&0, m);
    assert_eq!(final_state.result, 1);
    assert_eq!(r.seal(&0, m), final_state);
    assert_eq!(r.try_leave(&1, &0), Err(Ok(R::Finalized)));
    assert_eq!(r.try_reject(&2, &0, m), Err(Ok(R::Finalized)));
    s.release(m);
    assert_eq!(f.balances(), (875, 125));
    assert!(s.grant().paid);
    assert_eq!(s.try_release(&changed), Err(Ok(S::BadMotion)));
    assert_eq!(s.try_release(m), Err(Ok(S::Paid)));
    assert_eq!(f.balances(), (875, 125));
}

#[test]
fn every_original_can_leave_and_replacements_start_without_votes() {
    for original in 0_u32..3 {
        let f = GrantTest::new(3, 2, 7);
        let (r, m) = (f.r(), &f.motion);
        let other = (original + 1) % 3;
        r.approve(&original, &0, m);
        r.approve(&other, &0, m);
        r.leave(&original, &0);
        let a = r.state();
        assert_eq!(
            (a.ready, a.rev, a.excluded, a.votes, a.pending),
            (0, 1, 1 << original, 1 << other, 8)
        );
        assert_eq!(r.try_accept(&4, &1), Err(Ok(R::WrongRank)));
        assert_eq!(r.try_accept(&3, &0), Err(Ok(R::Stale)));
        assert_eq!(r.try_approve(&3, &1, m), Err(Ok(R::WrongRank)));
        assert_eq!(r.try_seal(&1, m), Err(Ok(R::Pending)));
        r.accept(&3, &1);
        assert_eq!(r.state().votes, 1 << other);
        assert_eq!(r.try_approve(&original, &2, m), Err(Ok(R::WrongRank)));
        assert_eq!(r.try_seal(&2, m), Err(Ok(R::NoDecision)));
        r.approve(&3, &2, m);
        f.at(106);
        assert_eq!(r.seal(&2, m).result, 1);
    }
}

#[test]
fn two_seats_rejection_blocks_transfer_even_after_the_wait() {
    let f = GrantTest::new(2, 2, 7);
    let (r, s, m) = (f.r(), f.s(), &f.motion);
    assert_eq!(r.state().active, 3);
    assert_eq!(r.try_approve(&2, &0, m), Err(Ok(R::WrongRank)));
    r.reject(&1, &0, m);
    assert_eq!(r.state().no, 2);
    assert_eq!(r.try_seal(&0, m), Err(Ok(R::Challenge)));
    f.at(106);
    assert_eq!(r.seal(&0, m).result, 2);
    assert_eq!(s.try_release(m), Err(Ok(S::NoDecision)));
    assert_eq!(f.balances(), (1000, 0));
    assert!(!s.grant().paid);
}

#[test]
fn two_concurrent_offers_decline_then_timeout_do_not_recycle_ranks() {
    let f = GrantTest::new(3, 2, 7);
    let r = f.r();
    r.leave(&1, &0);
    f.at(102);
    r.leave(&2, &1);
    assert_eq!((r.state().pending, r.state().deadline), (24, 110));
    r.leave(&3, &2);
    assert_eq!((r.state().pending, r.state().deadline), (48, 110));
    r.accept(&5, &3);
    assert_eq!(r.try_timeout(&4), Err(Ok(R::TooEarly)));
    f.at(110);
    assert_eq!(r.try_accept(&4, &4), Err(Ok(R::Expired)));
    assert_eq!(r.try_leave(&4, &4), Err(Ok(R::Expired)));
    r.timeout(&4);
    let a = r.state();
    assert_eq!(
        (a.active, a.excluded, a.pending, a.rev, a.deadline),
        (33, 30, 0, 5, 0)
    );
    assert_eq!(r.try_seal(&5, &f.motion), Err(Ok(R::Vacant)));
}

#[test]
fn timeout_reoffers_with_new_deadline_and_a_changed_no_vote_is_removed() {
    let f = GrantTest::new(3, 3, 6);
    let r = f.r();
    r.reject(&2, &0, &f.motion);
    assert_eq!(r.state().ready, 106);
    r.leave(&2, &0);
    let a = r.state();
    assert_eq!((a.pending, a.ready, a.no), (16, 0, 0));
    f.at(110);
    r.timeout(&1);
    assert_eq!((r.state().pending, r.state().deadline), (32, 120));
    r.accept(&5, &2);
    assert_eq!(r.state().active, 35);
    assert_eq!(r.state().ready, 0);
}

#[test]
fn full_panel_is_required_even_when_two_approvals_survive() {
    let f = GrantTest::new(3, 2, 1);
    let r = f.r();
    r.approve(&0, &0, &f.motion);
    r.approve(&1, &0, &f.motion);
    r.leave(&2, &0);
    assert_eq!((r.state().votes, r.state().ready), (3, 0));
    f.at(108);
    r.accept(&3, &1);
    assert_eq!((r.state().votes, r.state().ready), (3, 114));
    assert_eq!(r.try_seal(&2, &f.motion), Err(Ok(R::Challenge)));
    f.at(114);
    assert_eq!(r.seal(&2, &f.motion).result, 1);
}

#[test]
fn an_empty_backup_list_cannot_finalize_a_vacancy() {
    let f = GrantTest::new(2, 1, 0);
    let r = f.r();
    r.leave(&1, &0);
    r.approve(&0, &1, &f.motion);
    assert_eq!(r.state().ready, 0);
    assert_eq!(r.try_seal(&1, &f.motion), Err(Ok(R::Vacant)));
}
