use nextseat_panel::{Error as PanelError, Panel, PanelClient};
use nextseat_registry::{Error as RegistryError, Registry, RegistryClient};
use soroban_sdk::{
    Address, BytesN, Env, IntoVal, Vec,
    testutils::{Address as _, EnvTestConfig, Ledger, MockAuth, MockAuthInvoke},
};
use std::{fs, path::PathBuf};

const WINDOW: u32 = 8;
const DELAY: u32 = 3;

struct Fixture {
    env: Env,
    panel_id: Address,
    registry_id: Address,
    people: Vec<Address>,
    motions: Vec<BytesN<32>>,
}

fn module(file: &str) -> Option<std::vec::Vec<u8>> {
    std::env::var_os("NEXTSEAT_WASM_DIR")
        .map(|dir| fs::read(PathBuf::from(dir).join(file)).expect("built NextSeat Wasm"))
}

impl Fixture {
    fn new(masks: [u32; 3]) -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.ledger().set_sequence_number(100);
        let mut people = Vec::new(&env);
        let mut motions = Vec::new(&env);
        for _ in 0..6 {
            people.push_back(Address::generate(&env));
        }
        for n in 1..=3 {
            motions.push_back(BytesN::<32>::from_array(&env, &[n; 32]));
        }
        let rows = Vec::from_array(&env, masks);
        let args = (&people, &motions, &rows, WINDOW, DELAY);
        let panel_id = match module("nextseat_panel.wasm") {
            Some(wasm) => env.register(wasm.as_slice(), args),
            None => env.register(Panel, args),
        };
        let registry_id = match module("nextseat_registry.wasm") {
            Some(wasm) => env.register(wasm.as_slice(), (&panel_id,)),
            None => env.register(Registry, (&panel_id,)),
        };
        Self {
            env,
            panel_id,
            registry_id,
            people,
            motions,
        }
    }

    fn panel(&self) -> PanelClient<'_> {
        PanelClient::new(&self.env, &self.panel_id)
    }
    fn registry(&self) -> RegistryClient<'_> {
        RegistryClient::new(&self.env, &self.registry_id)
    }
    fn ledger(&self, n: u32) {
        self.env.ledger().set_sequence_number(n);
    }
    fn motion(&self, i: u32) -> BytesN<32> {
        self.motions.get(i).unwrap()
    }
}

#[test]
fn all_512_matching_previews_agree_with_the_frozen_vectors() {
    let f = Fixture::new([3, 5, 5]);
    let panel = f.panel();
    let plans: &[u8; 512] = include_bytes!("plans.bin");
    for (idx, packed) in plans.iter().enumerate() {
        let n = idx as u32;
        let rows = Vec::from_array(&f.env, [n >> 6, (n >> 3) & 7, n & 7]);
        let code = *packed as u32;
        let expected = (code >> 4, (code >> 2) & 3, code & 3);
        assert_eq!(panel.plan(&rows), expected, "matrix {idx}");
    }
    assert_eq!(panel.config().masks, Vec::from_array(&f.env, [3, 5, 5]));
    assert_eq!(
        panel.try_plan(&Vec::from_array(&f.env, [0, 8, 0])),
        Err(Ok(PanelError::BadSetup))
    );
}

#[test]
fn registry_consumes_three_scoped_decisions_without_inheriting_a_vote() {
    let f = Fixture::new([3, 5, 5]);
    f.env.mock_all_auths();
    let p = f.panel();
    let r = f.registry();
    assert_eq!(r.panel(), f.panel_id);
    let (m0, m1, m2) = (f.motion(0), f.motion(1), f.motion(2));
    p.approve(&0, &0, &0, &m0);
    p.approve(&0, &1, &0, &m0);
    p.approve(&1, &0, &0, &m1);
    assert_eq!(p.state(&0).ready, 103);
    p.leave(&0, &0, &0);
    let pending = p.state(&0);
    assert_eq!(
        (pending.rank, pending.rev, pending.votes, pending.ready),
        (3, 1, 2, 0)
    );
    assert_eq!(p.state(&1).votes, 1);
    assert_eq!(r.try_record(&0, &1, &m0), Err(Ok(RegistryError::Pending)));
    assert_eq!(p.try_accept(&0, &5, &1), Err(Ok(PanelError::WrongRank)));
    assert_eq!(p.state(&0), pending);
    assert!(r.award(&0).is_none());
    p.leave(&1, &0, &0);
    p.leave(&2, &0, &0);
    for (i, rank, rev) in [(0, 4, 2), (1, 3, 2), (2, 5, 1)] {
        let c = p.state(&i);
        assert!(c.pending);
        assert_eq!((c.rank, c.rev), (rank, rev));
    }
    assert_eq!(p.try_approve(&0, &0, &0, &m0), Err(Ok(PanelError::Stale)));
    assert_eq!(p.try_accept(&0, &3, &2), Err(Ok(PanelError::WrongRank)));
    assert_eq!(p.try_approve(&0, &4, &2, &m0), Err(Ok(PanelError::Pending)));
    p.accept(&0, &4, &2);
    assert_eq!(r.try_record(&0, &3, &m0), Err(Ok(RegistryError::NoQuorum)));
    assert_eq!(
        p.try_approve(&0, &4, &3, &m1),
        Err(Ok(PanelError::BadMotion))
    );
    assert_eq!(
        p.try_approve(&0, &0, &3, &m0),
        Err(Ok(PanelError::WrongRank))
    );
    assert_eq!(
        p.try_approve(&1, &4, &2, &m1),
        Err(Ok(PanelError::WrongRank))
    );
    p.approve(&0, &4, &3, &m0);
    assert_eq!(
        p.try_approve(&0, &4, &3, &m0),
        Err(Ok(PanelError::AlreadyVoted))
    );
    f.ledger(102);
    let before = p.state(&0);
    assert_eq!(r.try_record(&0, &3, &m0), Err(Ok(RegistryError::Challenge)));
    assert_eq!(p.state(&0), before);
    assert!(r.award(&0).is_none());
    p.accept(&1, &3, &2);
    p.accept(&2, &5, &1);
    f.ledger(103);
    assert_eq!(r.try_record(&0, &3, &m1), Err(Ok(RegistryError::BadMotion)));
    assert_eq!(r.try_record(&0, &2, &m0), Err(Ok(RegistryError::Stale)));
    assert_eq!(p.state(&0), before);
    let receipt = r.record(&0, &3, &m0);
    assert_eq!(
        (receipt.rank, receipt.rev, receipt.votes, receipt.ready),
        (4, 3, 3, 103)
    );
    assert!(receipt.finalized && p.state(&0).finalized);
    assert_eq!(r.try_record(&0, &3, &m0), Err(Ok(RegistryError::Recorded)));
    assert_eq!(p.try_leave(&0, &4, &3), Err(Ok(PanelError::Finalized)));
    assert_eq!(
        p.try_approve(&0, &2, &3, &m0),
        Err(Ok(PanelError::Finalized))
    );
    assert_eq!(r.award(&0), Some(receipt));
    p.approve(&1, &1, &3, &m1);
    p.approve(&1, &3, &3, &m1);
    p.approve(&2, &2, &2, &m2);
    p.approve(&2, &5, &2, &m2);
    f.ledger(106);
    assert_eq!(r.record(&1, &3, &m1).votes, 3);
    assert_eq!(r.record(&2, &2, &m2).votes, 5);
    for i in 0..3 {
        let award = r.award(&i).unwrap();
        assert!(award.finalized);
        assert_eq!(award.motion, f.motion(i));
        assert_eq!(award.rank, p.state(&i).rank);
    }
}

#[test]
fn prior_public_sealing_cannot_deny_the_canonical_registry_its_receipt() {
    let f = Fixture::new([7, 7, 7]);
    f.env.mock_all_auths();
    let p = f.panel();
    let r = f.registry();
    let m = f.motion(0);
    p.approve(&0, &1, &0, &m);
    p.approve(&0, &2, &0, &m);
    f.ledger(103);
    let sealed = p.seal(&0, &0, &m);
    assert_eq!(p.seal(&0, &0, &m), sealed);
    assert_eq!(
        p.try_seal(&0, &0, &f.motion(1)),
        Err(Ok(PanelError::BadMotion))
    );
    assert!(r.award(&0).is_none());
    assert_eq!(r.record(&0, &0, &m).votes, 6);
    assert_eq!(r.try_record(&0, &0, &m), Err(Ok(RegistryError::Recorded)));
}
#[test]
fn preservation_decline_and_returning_offer_have_distinct_lifetimes() {
    let f = Fixture::new([3, 5, 5]);
    f.env.mock_all_auths();
    let p = f.panel();
    p.leave(&0, &0, &0);
    let first = p.state(&0);
    assert_eq!((first.rank, first.rev, first.deadline), (3, 1, 108));
    f.ledger(101);
    p.leave(&1, &0, &0);
    assert_eq!(p.state(&0), first);
    assert_eq!(p.state(&1).rank, 5);
    f.ledger(102);
    p.leave(&2, &0, &0);
    assert_eq!(p.state(&0).rank, 4);
    assert_eq!(p.state(&0).deadline, 110);
    assert_eq!(p.state(&0).rev, 2);
    f.ledger(103);
    p.leave(&0, &4, &2);
    assert_eq!(p.excluded(&0), 2);
    assert_eq!(p.excluded(&1), 0);
    let returned = p.state(&0);
    assert_eq!(
        (returned.rank, returned.rev, returned.deadline),
        (3, 3, 111)
    );
    assert_eq!(p.try_accept(&0, &3, &1), Err(Ok(PanelError::Stale)));
    assert_eq!(p.try_leave(&0, &3, &1), Err(Ok(PanelError::Stale)));
    assert_eq!(p.state(&0), returned);
    p.accept(&0, &3, &3);
    assert_eq!(p.try_timeout(&0, &3, &4), Err(Ok(PanelError::NotPending)));
    assert_eq!(p.state(&1).rank, 5);
    assert_eq!(p.state(&2).rank, 6);
}

#[test]
fn deadline_is_exclusive_and_all_elapsed_offers_retire_before_rematching() {
    let f = Fixture::new([7, 7, 0]);
    f.env.mock_all_auths();
    let p = f.panel();
    p.leave(&0, &0, &0);
    p.leave(&1, &0, &0);
    assert_eq!(p.state(&0).rank, 3);
    assert_eq!(p.state(&1).rank, 4);
    f.ledger(107);
    assert_eq!(p.try_timeout(&0, &3, &1), Err(Ok(PanelError::TooEarly)));
    f.ledger(108);
    assert_eq!(p.try_accept(&0, &3, &1), Err(Ok(PanelError::Expired)));
    assert_eq!(p.try_leave(&1, &4, &1), Err(Ok(PanelError::Expired)));
    p.timeout(&0, &3, &1);
    assert_eq!(p.excluded(&0), 1);
    assert_eq!(p.excluded(&1), 2);
    assert_eq!(p.state(&0).rank, 4);
    assert_eq!(p.state(&1).rank, 3);
    assert_eq!(p.state(&1).deadline, 116);
    assert_eq!(p.try_timeout(&1, &4, &1), Err(Ok(PanelError::Stale)));
    f.ledger(115);
    p.accept(&0, &4, &2);
    p.accept(&1, &3, &2);
    f.ledger(116);
    assert_eq!(p.try_timeout(&0, &4, &3), Err(Ok(PanelError::NotPending)));
    assert_eq!(p.state(&0).deadline, 0);
}

#[test]
fn accepted_and_sealed_assignments_hold_capacity_despite_a_better_global_match() {
    let f = Fixture::new([3, 5, 5]);
    f.env.mock_all_auths();
    let p = f.panel();
    let r = f.registry();
    let m = f.motion(0);
    p.leave(&0, &0, &0);
    p.accept(&0, &3, &1);
    p.approve(&0, &3, &2, &m);
    p.approve(&0, &2, &2, &m);
    p.leave(&1, &0, &0);
    assert_eq!(p.state(&1).rank, 5);
    f.ledger(103);
    r.record(&0, &2, &m);
    let sealed = p.state(&0);
    p.leave(&2, &0, &0);
    assert_eq!(p.state(&0), sealed);
    assert_eq!(p.state(&1).rank, 5);
    assert_eq!(p.state(&2).rank, 6);
    assert_eq!(p.try_accept(&2, &6, &1), Err(Ok(PanelError::Vacant)));
    assert_eq!(
        p.try_approve(&2, &3, &1, &f.motion(2)),
        Err(Ok(PanelError::Vacant))
    );
    assert_eq!(
        r.try_record(&2, &1, &f.motion(2)),
        Err(Ok(RegistryError::Vacant))
    );
    p.leave(&1, &5, &1);
    assert_eq!(p.state(&1).rank, 6);
    assert_eq!(p.state(&2).rank, 5);
    assert_eq!(p.state(&0), sealed);
}

#[test]
fn remaining_two_votes_require_reseating_and_a_fresh_challenge() {
    let f = Fixture::new([7, 0, 0]);
    f.env.mock_all_auths();
    let p = f.panel();
    let r = f.registry();
    let m = f.motion(0);
    p.approve(&0, &1, &0, &m);
    p.approve(&0, &2, &0, &m);
    f.ledger(101);
    p.approve(&0, &0, &0, &m);
    assert_eq!(p.state(&0).ready, 103);
    p.leave(&0, &0, &0);
    assert_eq!(p.state(&0).votes, 6);
    assert_eq!(p.state(&0).ready, 0);
    f.ledger(104);
    assert_eq!(r.try_record(&0, &1, &m), Err(Ok(RegistryError::Pending)));
    p.accept(&0, &3, &1);
    assert_eq!(p.state(&0).ready, 107);
    assert_eq!(r.try_record(&0, &2, &m), Err(Ok(RegistryError::Challenge)));
    p.approve(&0, &3, &2, &m);
    p.leave(&0, &3, &2);
    assert_eq!(p.state(&0).votes, 6);
    assert_eq!(p.state(&0).ready, 0);
    assert_eq!(p.excluded(&0), 1);
    assert_eq!(p.state(&0).rank, 4);
    assert_eq!(p.try_approve(&0, &3, &2, &m), Err(Ok(PanelError::Stale)));
    f.ledger(105);
    p.accept(&0, &4, &3);
    f.ledger(107);
    assert_eq!(r.try_record(&0, &4, &m), Err(Ok(RegistryError::Challenge)));
    f.ledger(108);
    let award = r.record(&0, &4, &m);
    assert_eq!((award.votes, award.rank, award.rev), (6, 4, 4));
}

#[test]
fn signer_cannot_reuse_an_authorization_for_another_offer_or_digest() {
    let f = Fixture::new([3, 5, 5]);
    let p = f.panel();
    let m = f.motion(0);
    macro_rules! signed {
        ($signer:expr,$method:literal,$args:expr) => {
            p.mock_auths(&[MockAuth {
                address: &f.people.get($signer).unwrap(),
                invoke: &MockAuthInvoke {
                    contract: &f.panel_id,
                    fn_name: $method,
                    args: $args.into_val(&f.env),
                    sub_invokes: &[],
                },
            }])
        };
    }
    let leave = (0_u32, 0_u32, 0_u32);
    assert!(signed!(1, "leave", leave).try_leave(&0, &0, &0).is_err());
    assert_eq!(p.state(&0).rev, 0);
    signed!(0, "leave", leave).leave(&0, &0, &0);
    let accept = (0_u32, 3_u32, 1_u32);
    let pending = p.state(&0);
    assert!(signed!(4, "accept", accept).try_accept(&0, &3, &1).is_err());
    assert!(
        signed!(3, "accept", (1_u32, 3_u32, 1_u32))
            .try_accept(&0, &3, &1)
            .is_err()
    );
    assert!(signed!(0, "leave", accept).try_leave(&0, &3, &1).is_err());
    assert_eq!(p.state(&0), pending);
    signed!(3, "accept", accept).accept(&0, &3, &1);
    let ballot = (0_u32, 3_u32, 2_u32, m.clone());
    assert!(
        signed!(0, "approve", ballot.clone())
            .try_approve(&0, &3, &2, &m)
            .is_err()
    );
    assert!(
        signed!(3, "approve", (0_u32, 3_u32, 2_u32, f.motion(1)))
            .try_approve(&0, &3, &2, &m)
            .is_err()
    );
    assert!(
        signed!(3, "approve", (0_u32, 3_u32, 1_u32, m.clone()))
            .try_approve(&0, &3, &2, &m)
            .is_err()
    );
    assert_eq!(p.state(&0).votes, 0);
    signed!(3, "approve", ballot).approve(&0, &3, &2, &m);
    assert_eq!(p.state(&0).votes, 1);
    assert_eq!(p.try_state(&3), Err(Ok(PanelError::BadCase)));
    assert_eq!(f.registry().try_award(&3), Err(Ok(RegistryError::BadCase)));
}
