use concordium_smart_contract_testing::*;
use concordium_std::Serial;
use pact_escrow::{DeliverParams, FundParams, JobParams};

const BUYER: AccountAddress = AccountAddress([1u8; 32]);
const PROVIDER: AccountAddress = AccountAddress([2u8; 32]);
const PROVIDER_OWNER: AccountAddress = AccountAddress([6u8; 32]);
const OUTSIDER: AccountAddress = AccountAddress([3u8; 32]);
const JOB_ID: [u8; 32] = [9u8; 32];
const CCD: Amount = Amount::from_micro_ccd(1_000_000);
fn energy() -> Energy {
    Energy::from(100_000)
}

struct Fixture {
    chain: Chain,
    contract: ContractAddress,
}

fn fixture() -> Fixture {
    let mut chain = Chain::new();
    for address in [BUYER, PROVIDER, PROVIDER_OWNER, OUTSIDER] {
        chain.create_account(Account::new(address, Amount::from_ccd(1_000)));
    }

    let module = module_load_v1("concordium-out/pact_escrow.wasm.v1")
        .expect("load freshly built escrow module");
    let deployment = chain
        .module_deploy_v1(Signer::with_one_key(), BUYER, module)
        .expect("deploy escrow module");
    let initialization = chain
        .contract_init(
            Signer::with_one_key(),
            BUYER,
            energy(),
            InitContractPayload {
                mod_ref: deployment.module_reference,
                init_name: OwnedContractName::new_unchecked("init_pact_escrow".to_string()),
                param: OwnedParameter::empty(),
                amount: Amount::zero(),
            },
        )
        .expect("initialize escrow contract");

    Fixture {
        chain,
        contract: initialization.contract_address,
    }
}

fn fund_params(job_id: [u8; 32]) -> FundParams {
    FundParams {
        job_id,
        terms_hash: [4u8; 32],
        provider_agent_hash: [5u8; 32],
        provider: PROVIDER,
        provider_owner: PROVIDER_OWNER,
        amount_micro_ccd: CCD.micro_ccd(),
        funding_deadline_ms: 1_000,
        delivery_deadline_ms: 2_000,
        acceptance_window_ms: 60_000,
    }
}

fn update<T: Serial>(
    chain: &mut Chain,
    contract: ContractAddress,
    caller: AccountAddress,
    entrypoint: &str,
    parameter: &T,
    amount: Amount,
) -> Result<ContractInvokeSuccess, ContractInvokeError> {
    chain.contract_update(
        Signer::with_one_key(),
        caller,
        Address::Account(caller),
        energy(),
        UpdateContractPayload {
            address: contract,
            receive_name: OwnedReceiveName::new_unchecked(
                format!("pact_escrow.{entrypoint}"),
            ),
            message: OwnedParameter::from_serial(parameter).expect("serialize parameter"),
            amount,
        },
    )
}

#[test]
fn fund_deliver_and_buyer_accept_release_exact_ccd() {
    let mut f = fixture();

    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        CCD,
    )
    .expect("fund job");

    assert_eq!(f.chain.contract_balance(f.contract), Some(CCD));

    update(
        &mut f.chain,
        f.contract,
        PROVIDER,
        "deliver",
        &DeliverParams {
            job_id: JOB_ID,
            output_digest: [7u8; 32],
        },
        Amount::zero(),
    )
    .expect("provider delivers");

    let provider_before = f.chain.account_balance_available(PROVIDER).unwrap();
    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "accept",
        &JobParams { job_id: JOB_ID },
        Amount::zero(),
    )
    .expect("buyer accepts");

    assert_eq!(f.chain.contract_balance(f.contract), Some(Amount::zero()));
    assert_eq!(
        f.chain.account_balance_available(PROVIDER),
        Some(provider_before + CCD)
    );
}

#[test]
fn funding_rejects_wrong_amount_and_duplicate_job_id() {
    let mut f = fixture();

    assert!(update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        Amount::from_micro_ccd(999_999),
    )
    .is_err());
    assert_eq!(f.chain.contract_balance(f.contract), Some(Amount::zero()));

    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        CCD,
    )
    .expect("first funding succeeds");

    assert!(update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        CCD,
    )
    .is_err());
    assert_eq!(f.chain.contract_balance(f.contract), Some(CCD));
}

#[test]
fn only_provider_or_verified_owner_can_deliver_and_zero_digest_is_rejected() {
    let mut f = fixture();
    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        CCD,
    )
    .expect("fund job");

    assert!(update(
        &mut f.chain,
        f.contract,
        OUTSIDER,
        "deliver",
        &DeliverParams {
            job_id: JOB_ID,
            output_digest: [7u8; 32],
        },
        Amount::zero(),
    )
    .is_err());

    assert!(update(
        &mut f.chain,
        f.contract,
        PROVIDER,
        "deliver",
        &DeliverParams {
            job_id: JOB_ID,
            output_digest: [0u8; 32],
        },
        Amount::zero(),
    )
    .is_err());

    update(
        &mut f.chain,
        f.contract,
        PROVIDER_OWNER,
        "deliver",
        &DeliverParams {
            job_id: JOB_ID,
            output_digest: [8u8; 32],
        },
        Amount::zero(),
    )
    .expect("verified provider owner can submit delivery");

    assert_eq!(f.chain.contract_balance(f.contract), Some(CCD));
}

#[test]
fn auto_release_is_blocked_until_acceptance_window_expires() {
    let mut f = fixture();
    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        CCD,
    )
    .expect("fund job");
    update(
        &mut f.chain,
        f.contract,
        PROVIDER,
        "deliver",
        &DeliverParams {
            job_id: JOB_ID,
            output_digest: [7u8; 32],
        },
        Amount::zero(),
    )
    .expect("provider delivers");

    let params = JobParams { job_id: JOB_ID };
    assert!(update(
        &mut f.chain,
        f.contract,
        OUTSIDER,
        "auto_release",
        &params,
        Amount::zero(),
    )
    .is_err());

    f.chain
        .tick_block_time(Duration::from_millis(60_000))
        .expect("advance to the acceptance deadline");
    assert!(update(
        &mut f.chain,
        f.contract,
        OUTSIDER,
        "auto_release",
        &params,
        Amount::zero(),
    )
    .is_err());
    f.chain
        .tick_block_time(Duration::from_millis(1))
        .expect("advance past the acceptance deadline");
    assert!(update(
        &mut f.chain,
        f.contract,
        BUYER,
        "accept",
        &params,
        Amount::zero(),
    )
    .is_err());
    update(
        &mut f.chain,
        f.contract,
        OUTSIDER,
        "auto_release",
        &params,
        Amount::zero(),
    )
    .expect("any account can trigger expired auto-release");

    assert_eq!(f.chain.contract_balance(f.contract), Some(Amount::zero()));
}

#[test]
fn only_buyer_can_refund_undelivered_job_after_deadline() {
    let mut f = fixture();
    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        CCD,
    )
    .expect("fund job");

    let params = JobParams { job_id: JOB_ID };
    f.chain
        .tick_block_time(Duration::from_millis(2_000))
        .expect("advance to the delivery deadline");
    assert!(update(
        &mut f.chain,
        f.contract,
        BUYER,
        "refund_undelivered",
        &params,
        Amount::zero(),
    )
    .is_err());
    f.chain
        .tick_block_time(Duration::from_millis(1))
        .expect("advance beyond delivery deadline");
    assert!(update(
        &mut f.chain,
        f.contract,
        PROVIDER,
        "deliver",
        &DeliverParams {
            job_id: JOB_ID,
            output_digest: [7u8; 32],
        },
        Amount::zero(),
    )
    .is_err());

    assert!(update(
        &mut f.chain,
        f.contract,
        OUTSIDER,
        "refund_undelivered",
        &params,
        Amount::zero(),
    )
    .is_err());

    let buyer_before = f.chain.account_balance_available(BUYER).unwrap();
    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "refund_undelivered",
        &params,
        Amount::zero(),
    )
    .expect("buyer reclaims undelivered funds");

    assert_eq!(f.chain.contract_balance(f.contract), Some(Amount::zero()));
    assert!(f.chain.account_balance_available(BUYER).unwrap() > buyer_before);
}

#[test]
fn released_job_cannot_be_settled_twice() {
    let mut f = fixture();
    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "fund",
        &fund_params(JOB_ID),
        CCD,
    )
    .expect("fund job");
    update(
        &mut f.chain,
        f.contract,
        PROVIDER,
        "deliver",
        &DeliverParams {
            job_id: JOB_ID,
            output_digest: [7u8; 32],
        },
        Amount::zero(),
    )
    .expect("provider delivers");
    let params = JobParams { job_id: JOB_ID };
    update(
        &mut f.chain,
        f.contract,
        BUYER,
        "accept",
        &params,
        Amount::zero(),
    )
    .expect("buyer accepts");

    assert!(update(
        &mut f.chain,
        f.contract,
        BUYER,
        "accept",
        &params,
        Amount::zero(),
    )
    .is_err());
    assert_eq!(f.chain.contract_balance(f.contract), Some(Amount::zero()));
}
