#![no_std]

use concordium_std::*;

const MAX_ACCEPTANCE_WINDOW_MS: u64 = 7 * 24 * 60 * 60 * 1000;

#[derive(Serialize, SchemaType)]
pub struct FundParams {
    pub job_id: [u8; 32],
    pub terms_hash: [u8; 32],
    pub provider_agent_hash: [u8; 32],
    pub provider: AccountAddress,
    pub provider_owner: AccountAddress,
    pub amount_micro_ccd: u64,
    pub funding_deadline_ms: u64,
    pub delivery_deadline_ms: u64,
    pub acceptance_window_ms: u64,
}

#[derive(Serialize, SchemaType)]
pub struct JobParams {
    pub job_id: [u8; 32],
}

#[derive(Serialize, SchemaType)]
pub struct DeliverParams {
    pub job_id: [u8; 32],
    pub output_digest: [u8; 32],
}

#[derive(Serialize, SchemaType, Clone, Copy, PartialEq, Eq)]
pub enum JobStatus {
    Funded,
    Delivered,
    Released,
    Refunded,
}

#[derive(Serialize, SchemaType, Clone, Copy)]
pub struct Job {
    pub buyer: AccountAddress,
    pub provider: AccountAddress,
    pub provider_owner: AccountAddress,
    pub amount: Amount,
    pub terms_hash: [u8; 32],
    pub provider_agent_hash: [u8; 32],
    pub funding_deadline_ms: u64,
    pub delivery_deadline_ms: u64,
    pub acceptance_window_ms: u64,
    pub delivered_at_ms: u64,
    pub output_digest: [u8; 32],
    pub status: JobStatus,
}

fn funding_amount_matches(attached: Amount, expected_micro_ccd: u64) -> bool {
    expected_micro_ccd > 0 && attached.micro_ccd() == expected_micro_ccd
}

fn acceptance_deadline_ms(job: &Job) -> u64 {
    job.delivered_at_ms.saturating_add(job.acceptance_window_ms)
}

fn acceptance_window_expired(job: &Job, now_ms: u64) -> bool {
    now_ms > acceptance_deadline_ms(job)
}

fn undelivered_refund_available(job: &Job, now_ms: u64) -> bool {
    job.status == JobStatus::Funded && now_ms > job.delivery_deadline_ms
}

#[derive(Serial, DeserialWithState)]
#[concordium(state_parameter = "S")]
pub struct State<S: HasStateApi = StateApi> {
    jobs: StateMap<[u8; 32], Job, S>,
}

#[derive(Serial, Reject)]
pub enum ContractError {
    JobAlreadyExists,
    JobNotFound,
    InvalidAmount,
    InvalidDeadlines,
    FundingDeadlinePassed,
    NotBuyer,
    NotProvider,
    InvalidStatus,
    DeliveryDeadlinePassed,
    AcceptanceWindowStillOpen,
    AcceptanceWindowClosed,
    AcceptanceWindowTooLong,
    RefundNotAvailable,
    InvalidCommitment,
    TransferFailed,
    EventLogFailed,
    MalformedParameter,
}

impl From<ParseError> for ContractError {
    fn from(_: ParseError) -> Self {
        ContractError::MalformedParameter
    }
}

impl From<TransferError> for ContractError {
    fn from(_: TransferError) -> Self {
        ContractError::TransferFailed
    }
}

impl From<LogError> for ContractError {
    fn from(_: LogError) -> Self {
        ContractError::EventLogFailed
    }
}

#[derive(Serialize, SchemaType)]
pub enum EscrowEvent {
    Funded {
        job_id: [u8; 32],
        terms_hash: [u8; 32],
        provider_agent_hash: [u8; 32],
        buyer: AccountAddress,
        provider: AccountAddress,
        provider_owner: AccountAddress,
        amount: Amount,
    },
    Delivered {
        job_id: [u8; 32],
        output_digest: [u8; 32],
        delivered_at_ms: u64,
    },
    Released {
        job_id: [u8; 32],
        provider: AccountAddress,
        amount: Amount,
        automatic: bool,
    },
    Refunded {
        job_id: [u8; 32],
        buyer: AccountAddress,
        amount: Amount,
    },
}

#[init(contract = "pact_escrow")]
fn init(_ctx: &InitContext, state_builder: &mut StateBuilder) -> InitResult<State> {
    Ok(State {
        jobs: state_builder.new_map(),
    })
}

/// Buyer funds one immutable job agreement with the exact attached CCD amount.
/// The contract derives the buyer from the transaction sender.
#[receive(
    contract = "pact_escrow",
    name = "fund",
    parameter = "FundParams",
    payable,
    mutable,
    enable_logger
)]
fn fund(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    amount: Amount,
    logger: &mut Logger,
) -> Result<(), ContractError> {
    let params: FundParams = ctx.parameter_cursor().get()?;
    let now = ctx.metadata().slot_time().timestamp_millis();

    ensure!(
        funding_amount_matches(amount, params.amount_micro_ccd),
        ContractError::InvalidAmount
    );
    ensure!(params.job_id != [0u8; 32], ContractError::InvalidCommitment);
    ensure!(params.terms_hash != [0u8; 32], ContractError::InvalidCommitment);
    ensure!(params.provider_agent_hash != [0u8; 32], ContractError::InvalidCommitment);
    ensure!(params.provider != AccountAddress([0u8; 32]), ContractError::InvalidCommitment);
    ensure!(params.provider_owner != AccountAddress([0u8; 32]), ContractError::InvalidCommitment);
    ensure!(host.state().jobs.get(&params.job_id).is_none(), ContractError::JobAlreadyExists);
    ensure!(now <= params.funding_deadline_ms, ContractError::FundingDeadlinePassed);
    ensure!(params.funding_deadline_ms < params.delivery_deadline_ms, ContractError::InvalidDeadlines);
    ensure!(
        params.acceptance_window_ms >= 60_000
            && params.acceptance_window_ms <= MAX_ACCEPTANCE_WINDOW_MS,
        ContractError::AcceptanceWindowTooLong
    );

    let buyer = match ctx.sender() {
        Address::Account(account) => account,
        Address::Contract(_) => bail!(ContractError::NotBuyer),
    };
    ensure!(buyer != params.provider, ContractError::InvalidCommitment);
    ensure!(buyer != params.provider_owner, ContractError::InvalidCommitment);

    let job = Job {
        buyer,
        provider: params.provider,
        provider_owner: params.provider_owner,
        amount,
        terms_hash: params.terms_hash,
        provider_agent_hash: params.provider_agent_hash,
        funding_deadline_ms: params.funding_deadline_ms,
        delivery_deadline_ms: params.delivery_deadline_ms,
        acceptance_window_ms: params.acceptance_window_ms,
        delivered_at_ms: 0,
        output_digest: [0u8; 32],
        status: JobStatus::Funded,
    };
    host.state_mut().jobs.insert(params.job_id, job);

    logger.log(&EscrowEvent::Funded {
        job_id: params.job_id,
        terms_hash: params.terms_hash,
        provider_agent_hash: params.provider_agent_hash,
        buyer: job.buyer,
        provider: job.provider,
        provider_owner: job.provider_owner,
        amount: job.amount,
    }).map_err(|_| ContractError::EventLogFailed)?;
    Ok(())
}

/// The provider payout account or the job-bound owner account can commit a delivery digest.
/// The owner binding is checked by Pact against the live CIS-8004 registry before funding.
#[receive(
    contract = "pact_escrow",
    name = "deliver",
    parameter = "DeliverParams",
    mutable,
    enable_logger
)]
fn deliver(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), ContractError> {
    let params: DeliverParams = ctx.parameter_cursor().get()?;
    let now = ctx.metadata().slot_time().timestamp_millis();
    let mut job = *host.state().jobs.get(&params.job_id).ok_or(ContractError::JobNotFound)?;

    ensure!(job.status == JobStatus::Funded, ContractError::InvalidStatus);
    ensure!(
        ctx.sender().matches_account(&job.provider)
            || ctx.sender().matches_account(&job.provider_owner),
        ContractError::NotProvider
    );
    ensure!(now <= job.delivery_deadline_ms, ContractError::DeliveryDeadlinePassed);
    ensure!(params.output_digest != [0u8; 32], ContractError::InvalidCommitment);

    job.status = JobStatus::Delivered;
    job.delivered_at_ms = now;
    job.output_digest = params.output_digest;
    host.state_mut().jobs.insert(params.job_id, job);

    logger.log(&EscrowEvent::Delivered {
        job_id: params.job_id,
        output_digest: params.output_digest,
        delivered_at_ms: now,
    }).map_err(|_| ContractError::EventLogFailed)?;
    Ok(())
}

/// Buyer acceptance and payout are one atomic transaction.
#[receive(
    contract = "pact_escrow",
    name = "accept",
    parameter = "JobParams",
    mutable,
    enable_logger
)]
fn accept(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), ContractError> {
    let params: JobParams = ctx.parameter_cursor().get()?;
    let job = *host.state().jobs.get(&params.job_id).ok_or(ContractError::JobNotFound)?;
    let now = ctx.metadata().slot_time().timestamp_millis();

    ensure!(job.status == JobStatus::Delivered, ContractError::InvalidStatus);
    ensure!(ctx.sender().matches_account(&job.buyer), ContractError::NotBuyer);
    ensure!(!acceptance_window_expired(&job, now), ContractError::AcceptanceWindowClosed);

    host.invoke_transfer(&job.provider, job.amount).map_err(|_| ContractError::TransferFailed)?;
    let mut settled = job;
    settled.status = JobStatus::Released;
    host.state_mut().jobs.insert(params.job_id, settled);

    logger.log(&EscrowEvent::Released {
        job_id: params.job_id,
        provider: job.provider,
        amount: job.amount,
        automatic: false,
    }).map_err(|_| ContractError::EventLogFailed)?;
    Ok(())
}

/// Anyone may trigger release after the buyer's acceptance window expires.
/// The payout recipient and amount are fixed in the funded job record.
#[receive(
    contract = "pact_escrow",
    name = "auto_release",
    parameter = "JobParams",
    mutable,
    enable_logger
)]
fn auto_release(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), ContractError> {
    let params: JobParams = ctx.parameter_cursor().get()?;
    let job = *host.state().jobs.get(&params.job_id).ok_or(ContractError::JobNotFound)?;
    let now = ctx.metadata().slot_time().timestamp_millis();

    ensure!(job.status == JobStatus::Delivered, ContractError::InvalidStatus);
    ensure!(acceptance_window_expired(&job, now), ContractError::AcceptanceWindowStillOpen);

    host.invoke_transfer(&job.provider, job.amount).map_err(|_| ContractError::TransferFailed)?;
    let mut settled = job;
    settled.status = JobStatus::Released;
    host.state_mut().jobs.insert(params.job_id, settled);

    logger.log(&EscrowEvent::Released {
        job_id: params.job_id,
        provider: job.provider,
        amount: job.amount,
        automatic: true,
    }).map_err(|_| ContractError::EventLogFailed)?;
    Ok(())
}

/// Buyer may recover funds only when the provider did not deliver by deadline.
#[receive(
    contract = "pact_escrow",
    name = "refund_undelivered",
    parameter = "JobParams",
    mutable,
    enable_logger
)]
fn refund_undelivered(
    ctx: &ReceiveContext,
    host: &mut Host<State>,
    logger: &mut Logger,
) -> Result<(), ContractError> {
    let params: JobParams = ctx.parameter_cursor().get()?;
    let job = *host.state().jobs.get(&params.job_id).ok_or(ContractError::JobNotFound)?;
    let now = ctx.metadata().slot_time().timestamp_millis();

    ensure!(job.status == JobStatus::Funded, ContractError::InvalidStatus);
    ensure!(ctx.sender().matches_account(&job.buyer), ContractError::NotBuyer);
    ensure!(undelivered_refund_available(&job, now), ContractError::RefundNotAvailable);

    host.invoke_transfer(&job.buyer, job.amount).map_err(|_| ContractError::TransferFailed)?;
    let mut settled = job;
    settled.status = JobStatus::Refunded;
    host.state_mut().jobs.insert(params.job_id, settled);

    logger.log(&EscrowEvent::Refunded {
        job_id: params.job_id,
        buyer: job.buyer,
        amount: job.amount,
    }).map_err(|_| ContractError::EventLogFailed)?;
    Ok(())
}

#[derive(Serialize, SchemaType)]
pub struct ViewParams {
    pub job_id: [u8; 32],
}

#[receive(
    contract = "pact_escrow",
    name = "view",
    parameter = "ViewParams",
    return_value = "Option<Job>"
)]
fn view(
    ctx: &ReceiveContext,
    host: &Host<State>,
) -> ReceiveResult<Option<Job>> {
    let params: ViewParams = ctx.parameter_cursor().get()?;
    Ok(host.state().jobs.get(&params.job_id).map(|job| *job))
}


#[cfg(test)]
mod tests {
    use super::*;

    fn delivered_job() -> Job {
        Job {
            buyer: AccountAddress([1u8; 32]),
            provider: AccountAddress([2u8; 32]),
            provider_owner: AccountAddress([6u8; 32]),
            amount: Amount::from_micro_ccd(1_000_000),
            terms_hash: [3u8; 32],
            provider_agent_hash: [4u8; 32],
            funding_deadline_ms: 1_000,
            delivery_deadline_ms: 5_000,
            acceptance_window_ms: 60_000,
            delivered_at_ms: 5_000,
            output_digest: [5u8; 32],
            status: JobStatus::Delivered,
        }
    }

    #[test]
    fn funding_requires_the_exact_committed_micro_ccd_amount() {
        let exact = Amount::from_micro_ccd(1_000_000);
        assert!(funding_amount_matches(exact, 1_000_000));
        assert!(!funding_amount_matches(exact, 999_999));
        assert!(!funding_amount_matches(Amount::zero(), 0));
    }

    #[test]
    fn acceptance_window_boundary_is_inclusive_for_buyer() {
        let job = delivered_job();
        let deadline = acceptance_deadline_ms(&job);

        assert!(!acceptance_window_expired(&job, deadline));
        assert!(acceptance_window_expired(&job, deadline + 1));
    }

    #[test]
    fn undelivered_refund_is_unavailable_at_deadline_and_available_after() {
        let mut job = delivered_job();
        job.status = JobStatus::Funded;

        assert!(!undelivered_refund_available(&job, job.delivery_deadline_ms));
        assert!(undelivered_refund_available(&job, job.delivery_deadline_ms + 1));
    }

    #[test]
    fn delivered_jobs_cannot_use_undelivered_refund_path() {
        let job = delivered_job();
        assert!(!undelivered_refund_available(&job, job.delivery_deadline_ms + 1));
    }
}
