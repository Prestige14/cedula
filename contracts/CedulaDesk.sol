// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {CedulaBond} from "./CedulaBond.sol";

/**
 * @title CedulaDesk
 * @notice Institutional confidential primary issuance desk (31 CFR Part 356 single-price auction
 *         with 35% homomorphic award cap) and GMRA Actual/360 overnight/term repo facility
 *         built on Zama FHEVM v0.14 and ERC-7984.
 */
contract CedulaDesk is ZamaBscConfig, ReentrancyGuard, Ownable2Step {
    uint8 public constant NUM_TICKS = 16;
    uint64 public constant BPS_DENOMINATOR = 10_000;
    uint64 public constant PRICE_SCALE = 100_000_000; // $100.000000 (6 decimals)
    uint64 public constant REPO_FACTOR_SCALE = 10_000_000_000; // 1e10
    uint64 public constant REPO_INTEREST_DENOM = 3_600_000; // 10_000 * 360

    IERC7984 public immutable settlementToken;

    uint256 public nextSeriesId;
    uint256 public nextRepoId;

    enum OfferingPhase {
        None,
        Open,
        RevealPending,
        Finalized
    }

    struct OfferingParams {
        address bondToken;
        uint64 offeringAmount;
        uint32 termDays;
        uint16 baseRateBps;
        uint16 tickStepBps;
        uint64 nonCompCapPerUser;
        uint64 openTimestamp;
        uint64 closeTimestamp;
        uint64 maturityTimestamp;
        uint16 repoHaircutBps;
        uint16 repoRateBps;
        address auditor;
    }

    struct Offering {
        address bondToken;
        uint64 offeringAmount;
        uint64 maxCompetitiveAward; // 35% of offeringAmount (31 CFR § 356.22(b))
        uint32 termDays;
        uint16 baseRateBps;
        uint16 tickStepBps;
        uint64 nonCompCapPerUser;
        uint64 openTimestamp;
        uint64 closeTimestamp;
        uint64 maturityTimestamp;
        uint16 repoHaircutBps;
        uint16 repoRateBps;
        address auditor;
        OfferingPhase phase;
    }

    struct ClearingResults {
        uint8 stopOutTick;
        uint16 highRateBps;
        uint16 lowRateBps;
        uint16 medianRateBps;
        uint64 allottedAtHighBps; // scale 10_000 (6250 = 62.50%)
        uint64 nonCompProrationBps; // scale 10_000 (10_000 = 100.00%)
        uint64 discountPer100; // scale 100_000_000 ($100.000000)
        uint64 pricePer100; // scale 100_000_000 ($100.000000)
        uint64 investmentRateMilliPct; // scale 100_000 (4667 = 4.667%)
        uint64 bidToCoverBps; // scale 10_000 (13500 = 1.35x)
        uint64 clearNonCompTotal;
        uint64 clearCompTotal;
        uint64 acceptedNonComp;
        uint64 acceptedComp;
        uint64[16] clearBuckets;
    }

    struct RepoPosition {
        uint256 seriesId;
        address borrower;
        uint64 openedAt;
        uint64 maturityTimestamp;
        uint32 repoDays;
        bool active;
        euint64 pledgedPar;
        euint64 purchasePrice;
        euint64 repurchasePrice;
    }

    mapping(uint256 => Offering) private _offerings;
    mapping(uint256 => ClearingResults) private _clearingResults;
    mapping(uint256 => bytes32[17]) private _clearingHandles;

    // Aggregate encrypted auction state (revealed only after close via KMS public decryption)
    mapping(uint256 => euint64) private _nonCompTotal;
    mapping(uint256 => euint64[16]) private _bucketDemand;

    // Per-user encrypted auction state (remains encrypted forever; selective ACL for bidder & auditor)
    mapping(uint256 => mapping(address => euint64)) private _userNonCompBid;
    mapping(uint256 => mapping(address => euint64)) private _userCompTotal;
    mapping(uint256 => mapping(address => euint64)) private _userEscrowed;
    mapping(uint256 => mapping(address => euint8)) private _userLastBidTick;
    mapping(uint256 => mapping(address => euint64[16])) private _userBucketBid;
    mapping(uint256 => mapping(address => bool)) private _hasParticipated;
    mapping(uint256 => mapping(address => bool)) private _hasSettled;
    mapping(uint256 => mapping(address => euint64)) private _userSettledBond;
    mapping(uint256 => mapping(address => euint64)) private _userSettledRefund;

    // Isolated liquidity pools so Repo / Redemption never touch unsettled auction refunds
    euint64 private _repoLiquidityPool;
    mapping(uint256 => euint64) private _redemptionReserve;
    mapping(uint256 => RepoPosition) private _repoPositions;

    // Events (never emit individual encrypted amounts or bid ticks)
    event OfferingCreated(
        uint256 indexed seriesId,
        address indexed bondToken,
        uint64 offeringAmount,
        uint64 maxCompetitiveAward,
        uint32 termDays,
        uint16 baseRateBps,
        uint16 tickStepBps,
        uint64 closeTimestamp,
        address auditor
    );
    event NonCompetitiveTenderSubmitted(uint256 indexed seriesId, address indexed bidder);
    event CompetitiveTenderSubmitted(uint256 indexed seriesId, address indexed bidder);
    event ClearingRevealRequested(uint256 indexed seriesId, bytes32[17] handles);
    event ClearingFinalized(
        uint256 indexed seriesId,
        uint8 stopOutTick,
        uint16 highRateBps,
        uint64 allottedAtHighBps,
        uint64 pricePer100,
        uint64 investmentRateMilliPct,
        uint64 bidToCoverBps
    );
    event TenderSettled(uint256 indexed seriesId, address indexed bidder);
    event RepoPoolFunded(address indexed funder);
    event RepoOpened(uint256 indexed repoId, uint256 indexed seriesId, address indexed borrower, uint32 repoDays);
    event RepoRepaymentProcessed(uint256 indexed repoId, address indexed borrower);
    event RepoLiquidated(uint256 indexed repoId, address indexed liquidator);
    event RedemptionReserveFunded(uint256 indexed seriesId, address indexed funder);
    event BondRedeemed(uint256 indexed seriesId, address indexed holder);

    // Errors
    error InvalidOfferingParams();
    error InvalidPhase(OfferingPhase expected, OfferingPhase actual);
    error BiddingNotOpen();
    error AuctionStillOpen();
    error NoParticipation();
    error AlreadySettled();
    error InvalidTick(uint8 tick);
    error InvalidRepoTerm();
    error RepoNotActive();
    error NotRepoBorrower();
    error RepoNotExpired();
    error RepoExpired();
    error NotMature();

    constructor(address settlementToken_, address initialOwner) Ownable(initialOwner) {
        if (settlementToken_ == address(0)) revert InvalidOfferingParams();
        settlementToken = IERC7984(settlementToken_);
    }

    // -------------------------------------------------------------------------
    // Offering Creation
    // -------------------------------------------------------------------------

    function createOffering(OfferingParams calldata params) external onlyOwner returns (uint256 seriesId) {
        if (
            params.bondToken == address(0) ||
            params.offeringAmount == 0 ||
            params.termDays == 0 ||
            params.termDays > 360 ||
            params.tickStepBps == 0 ||
            uint256(params.baseRateBps) + uint256(NUM_TICKS - 1) * uint256(params.tickStepBps) >= BPS_DENOMINATOR ||
            params.closeTimestamp <= block.timestamp ||
            params.maturityTimestamp <= params.closeTimestamp ||
            params.repoHaircutBps >= BPS_DENOMINATOR ||
            CedulaBond(params.bondToken).desk() != address(this)
        ) {
            revert InvalidOfferingParams();
        }

        seriesId = ++nextSeriesId;
        uint64 maxComp = uint64((uint256(params.offeringAmount) * 35) / 100);

        _offerings[seriesId] = Offering({
            bondToken: params.bondToken,
            offeringAmount: params.offeringAmount,
            maxCompetitiveAward: maxComp,
            termDays: params.termDays,
            baseRateBps: params.baseRateBps,
            tickStepBps: params.tickStepBps,
            nonCompCapPerUser: params.nonCompCapPerUser,
            openTimestamp: params.openTimestamp,
            closeTimestamp: params.closeTimestamp,
            maturityTimestamp: params.maturityTimestamp,
            repoHaircutBps: params.repoHaircutBps,
            repoRateBps: params.repoRateBps,
            auditor: params.auditor,
            phase: OfferingPhase.Open
        });

        emit OfferingCreated(
            seriesId,
            params.bondToken,
            params.offeringAmount,
            maxComp,
            params.termDays,
            params.baseRateBps,
            params.tickStepBps,
            params.closeTimestamp,
            params.auditor
        );
    }

    // -------------------------------------------------------------------------
    // Encrypted Tender Submission (Non-Competitive & Competitive)
    // -------------------------------------------------------------------------

    /**
     * @notice Submits a confidential non-competitive tender (31 CFR § 356.20(a)(1)).
     *         Credits only `actualPaid` returned by ERC-7984 `confidentialTransferFrom`.
     */
    function submitNonCompetitiveTender(
        uint256 seriesId,
        externalEuint64 extParAmount,
        bytes calldata inputProof
    ) external nonReentrant {
        Offering storage off = _offerings[seriesId];
        if (off.phase != OfferingPhase.Open) revert InvalidPhase(OfferingPhase.Open, off.phase);
        if (block.timestamp < off.openTimestamp || block.timestamp >= off.closeTimestamp) revert BiddingNotOpen();

        // Invariant #2: import external input inside target contract only.
        euint64 requested = FHE.fromExternal(extParAmount, inputProof);
        // Invariant #1: never ignore ERC-7984 return value (zero-balance exploit protection).
        FHE.allowTransient(requested, address(settlementToken));
        euint64 actualPaid = settlementToken.confidentialTransferFrom(msg.sender, address(this), requested);

        euint64 prevNonComp = _userNonCompBid[seriesId][msg.sender];
        euint64 newNonComp;
        euint64 acceptedDelta;
        if (FHE.isInitialized(prevNonComp)) {
            newNonComp = FHE.min(FHE.add(prevNonComp, actualPaid), off.nonCompCapPerUser);
            acceptedDelta = FHE.sub(newNonComp, prevNonComp);
        } else {
            newNonComp = FHE.min(actualPaid, off.nonCompCapPerUser);
            acceptedDelta = newNonComp;
        }

        euint64 excessRefund = FHE.sub(actualPaid, acceptedDelta);
        _transferSettlement(msg.sender, excessRefund);

        _userNonCompBid[seriesId][msg.sender] = _allowUserAndAuditor(newNonComp, msg.sender, off.auditor);
        _addUserEscrow(seriesId, msg.sender, acceptedDelta, off.auditor);

        euint64 prevTotal = _nonCompTotal[seriesId];
        euint64 nextTotal = FHE.isInitialized(prevTotal) ? FHE.add(prevTotal, acceptedDelta) : acceptedDelta;
        _nonCompTotal[seriesId] = FHE.allowThis(nextTotal);

        _hasParticipated[seriesId][msg.sender] = true;
        emit NonCompetitiveTenderSubmitted(seriesId, msg.sender);
    }

    /**
     * @notice Submits a double-encrypted competitive tender (yield tick + par amount).
     *         Enforces the 35% Maximum Award Rule (31 CFR § 356.22(b)) homomorphically
     *         and obliviously updates all 16 fixed yield-tick buckets.
     */
    function submitCompetitiveTender(
        uint256 seriesId,
        externalEuint8 extTick,
        externalEuint64 extParAmount,
        bytes calldata inputProof
    ) external nonReentrant {
        Offering storage off = _offerings[seriesId];
        if (off.phase != OfferingPhase.Open) revert InvalidPhase(OfferingPhase.Open, off.phase);
        if (block.timestamp < off.openTimestamp || block.timestamp >= off.closeTimestamp) revert BiddingNotOpen();

        euint8 tick = FHE.fromExternal(extTick, inputProof);
        euint64 zero64 = FHE.asEuint64(0);
        euint64 actualPaid;
        euint64 acceptedDelta;
        {
            euint64 requested = FHE.fromExternal(extParAmount, inputProof);
            FHE.allowTransient(requested, address(settlementToken));
            actualPaid = settlementToken.confidentialTransferFrom(msg.sender, address(this), requested);

            euint64 validPaid = FHE.select(FHE.lt(tick, NUM_TICKS), actualPaid, zero64);
            euint64 newComp;
            (newComp, acceptedDelta) = _applyCompetitiveCap(
                seriesId,
                msg.sender,
                validPaid,
                off.maxCompetitiveAward
            );
            _userCompTotal[seriesId][msg.sender] = _allowUserAndAuditor(newComp, msg.sender, off.auditor);
        }

        _transferSettlement(msg.sender, FHE.sub(actualPaid, acceptedDelta));
        _userLastBidTick[seriesId][msg.sender] = _allowUserAndAuditor8(tick, msg.sender, off.auditor);
        _addUserEscrow(seriesId, msg.sender, acceptedDelta, off.auditor);
        _updateYieldBuckets(seriesId, msg.sender, tick, acceptedDelta, zero64, off.auditor);

        _hasParticipated[seriesId][msg.sender] = true;
        emit CompetitiveTenderSubmitted(seriesId, msg.sender);
    }

    // -------------------------------------------------------------------------
    // 3-Step Self-Relaying Public Clearing Reveal (31 CFR § 356.20)
    // -------------------------------------------------------------------------

    /**
     * @notice Step 1: Marks only the 17 aggregate handles (nonComp + 16 buckets) publicly decryptable.
     *         Individual tenders, ticks, and cap flags remain encrypted forever.
     */
    function requestClearingReveal(uint256 seriesId) external nonReentrant returns (bytes32[17] memory handles) {
        Offering storage off = _offerings[seriesId];
        if (off.phase != OfferingPhase.Open) revert InvalidPhase(OfferingPhase.Open, off.phase);
        if (block.timestamp < off.closeTimestamp && msg.sender != owner()) revert AuctionStillOpen();

        if (block.timestamp < off.closeTimestamp) {
            off.closeTimestamp = uint64(block.timestamp);
        }

        euint64 nonComp = _nonCompTotal[seriesId];
        if (!FHE.isInitialized(nonComp)) {
            nonComp = FHE.asEuint64(0);
            _nonCompTotal[seriesId] = FHE.allowThis(nonComp);
        }
        FHE.makePubliclyDecryptable(nonComp);
        handles[0] = FHE.toBytes32(nonComp);

        for (uint8 i = 0; i < NUM_TICKS; ++i) {
            euint64 bucket = _bucketDemand[seriesId][i];
            if (!FHE.isInitialized(bucket)) {
                bucket = FHE.asEuint64(0);
                _bucketDemand[seriesId][i] = FHE.allowThis(bucket);
            }
            FHE.makePubliclyDecryptable(bucket);
            handles[i + 1] = FHE.toBytes32(bucket);
        }

        _clearingHandles[seriesId] = handles;
        off.phase = OfferingPhase.RevealPending;
        emit ClearingRevealRequested(seriesId, handles);
    }

    /**
     * @notice Step 3: Verifies KMS signatures against contract-stored handles and runs
     *         the deterministic 31 CFR § 356.20 clearing waterfall in plaintext.
     */
    function finalizeClearing(
        uint256 seriesId,
        uint64 clearNonComp,
        uint64[16] calldata clearBuckets,
        bytes calldata decryptionProof
    ) external nonReentrant {
        Offering storage off = _offerings[seriesId];
        if (off.phase != OfferingPhase.RevealPending) {
            revert InvalidPhase(OfferingPhase.RevealPending, off.phase);
        }

        bytes32[17] storage stored = _clearingHandles[seriesId];
        bytes32[] memory handlesList = new bytes32[](17);
        for (uint256 i = 0; i < 17; ++i) {
            handlesList[i] = stored[i];
        }

        FHE.checkSignatures(handlesList, abi.encode(clearNonComp, clearBuckets), decryptionProof);
        // Replay protection: advance phase before storing results / mutations.
        off.phase = OfferingPhase.Finalized;

        ClearingResults memory res = _computeClearingWaterfall(off, clearNonComp, clearBuckets);
        _clearingResults[seriesId] = res;

        emit ClearingFinalized(
            seriesId,
            res.stopOutTick,
            res.highRateBps,
            res.allottedAtHighBps,
            res.pricePer100,
            res.investmentRateMilliPct,
            res.bidToCoverBps
        );
    }

    // -------------------------------------------------------------------------
    // Uniform-Call-Graph Settlement
    // -------------------------------------------------------------------------

    /**
     * @notice Settles a bidder's allocation and discount/losing refund.
     *         Always calls both `cBOND.mintConfidential` and `cUSD.confidentialTransfer`
     *         so winner/loser status is never leaked via call graph shape.
     */
    function settleTender(uint256 seriesId) external nonReentrant {
        Offering storage off = _offerings[seriesId];
        if (off.phase != OfferingPhase.Finalized) revert InvalidPhase(OfferingPhase.Finalized, off.phase);
        if (!_hasParticipated[seriesId][msg.sender]) revert NoParticipation();
        if (_hasSettled[seriesId][msg.sender]) revert AlreadySettled();

        _hasSettled[seriesId][msg.sender] = true;
        ClearingResults storage res = _clearingResults[seriesId];

        euint64 wonPar = _computeWonPar(seriesId, msg.sender, res);
        euint64 cost = FHE.mulDiv(wonPar, res.pricePer100, PRICE_SCALE);
        euint64 escrowed = _userEscrowed[seriesId][msg.sender];
        if (!FHE.isInitialized(escrowed)) {
            escrowed = FHE.asEuint64(0);
        }
        euint64 refund = FHE.sub(escrowed, cost);

        _userSettledBond[seriesId][msg.sender] = _allowUserAndAuditor(wonPar, msg.sender, off.auditor);
        _userSettledRefund[seriesId][msg.sender] = _allowUserAndAuditor(refund, msg.sender, off.auditor);

        // Invariant #5: uniform external call graph regardless of win/loss outcome.
        FHE.allowTransient(wonPar, off.bondToken);
        CedulaBond(off.bondToken).mintConfidential(msg.sender, wonPar);
        _transferSettlement(msg.sender, refund);

        emit TenderSettled(seriesId, msg.sender);
    }

    // -------------------------------------------------------------------------
    // GMRA Actual/360 Confidential Overnight / Term Repo Facility
    // -------------------------------------------------------------------------

    function fundRepoPool(externalEuint64 extAmount, bytes calldata inputProof) external nonReentrant {
        euint64 amount = FHE.fromExternal(extAmount, inputProof);
        _addRepoPoolLiquidity(amount);
    }

    function fundRepoPoolClear(uint64 clearAmount) external nonReentrant {
        _addRepoPoolLiquidity(FHE.asEuint64(clearAmount));
    }

    /**
     * @notice Pledges `cBOND` collateral for confidential `cUSD` cash disbursement
     *         using a single-step combined haircut factor to halve HCU depth.
     */
    function openRepo(
        uint256 seriesId,
        externalEuint64 extBondPar,
        bytes calldata inputProof,
        uint32 repoDays
    ) external nonReentrant returns (uint256 repoId) {
        Offering storage off = _offerings[seriesId];
        if (off.phase != OfferingPhase.Finalized) revert InvalidPhase(OfferingPhase.Finalized, off.phase);
        if (repoDays == 0 || repoDays > 90) revert InvalidRepoTerm();
        uint64 repoMaturity = uint64(block.timestamp + uint256(repoDays) * 1 days);
        if (repoMaturity > off.maturityTimestamp) revert InvalidRepoTerm();

        euint64 effectivePledged;
        euint64 purchasePrice;
        euint64 refundBond;
        {
            euint64 requestedPar = FHE.fromExternal(extBondPar, inputProof);
            FHE.allowTransient(requestedPar, off.bondToken);
            euint64 actualPledgedPar = CedulaBond(off.bondToken).confidentialTransferFrom(
                msg.sender,
                address(this),
                requestedPar
            );
            (effectivePledged, purchasePrice, refundBond) = _priceAndReserveRepo(
                seriesId,
                off.repoHaircutBps,
                actualPledgedPar
            );
        }

        // Actual/360 money-market repo interest.
        euint64 repoInterest = FHE.mulDiv(
            purchasePrice,
            uint64(uint256(off.repoRateBps) * repoDays),
            REPO_INTEREST_DENOM
        );
        euint64 repurchasePrice = FHE.add(purchasePrice, repoInterest);

        repoId = ++nextRepoId;
        _repoPositions[repoId] = RepoPosition({
            seriesId: seriesId,
            borrower: msg.sender,
            openedAt: uint64(block.timestamp),
            maturityTimestamp: repoMaturity,
            repoDays: repoDays,
            active: true,
            pledgedPar: _allowUserAndAuditor(effectivePledged, msg.sender, off.auditor),
            purchasePrice: _allowUserAndAuditor(purchasePrice, msg.sender, off.auditor),
            repurchasePrice: _allowUserAndAuditor(repurchasePrice, msg.sender, off.auditor)
        });

        _transferSettlement(msg.sender, purchasePrice);
        _transferBond(off.bondToken, msg.sender, refundBond);

        emit RepoOpened(repoId, seriesId, msg.sender, repoDays);
    }

    /**
     * @notice Repays a repo position homomorphically. If the borrower transfers less than
     *         `repurchasePrice`, 0 bond is returned, the transferred cash is refunded, and
     *         the position remains intact without leaking solvency status.
     */
    function repayRepo(uint256 repoId) external nonReentrant {
        RepoPosition storage pos = _repoPositions[repoId];
        if (!pos.active) revert RepoNotActive();
        if (pos.borrower != msg.sender) revert NotRepoBorrower();
        if (block.timestamp > pos.maturityTimestamp) revert RepoExpired();

        Offering storage off = _offerings[pos.seriesId];

        FHE.allowTransient(pos.repurchasePrice, address(settlementToken));
        euint64 actualRepaid = settlementToken.confidentialTransferFrom(
            msg.sender,
            address(this),
            pos.repurchasePrice
        );

        euint64 zero64 = FHE.asEuint64(0);
        ebool fullPaid = FHE.ge(actualRepaid, pos.repurchasePrice);

        euint64 bondToReturn = FHE.select(fullPaid, pos.pledgedPar, zero64);
        euint64 cashToKeep = FHE.select(fullPaid, pos.repurchasePrice, zero64);
        euint64 cashRefund = FHE.sub(actualRepaid, cashToKeep);

        // Zero out debt/collateral homomorphically when paid in full; preserve otherwise.
        pos.pledgedPar = _allowUserAndAuditor(FHE.select(fullPaid, zero64, pos.pledgedPar), msg.sender, off.auditor);
        pos.purchasePrice = _allowUserAndAuditor(
            FHE.select(fullPaid, zero64, pos.purchasePrice),
            msg.sender,
            off.auditor
        );
        pos.repurchasePrice = _allowUserAndAuditor(
            FHE.select(fullPaid, zero64, pos.repurchasePrice),
            msg.sender,
            off.auditor
        );

        euint64 poolAvail = FHE.isInitialized(_repoLiquidityPool) ? _repoLiquidityPool : zero64;
        _repoLiquidityPool = _allowThisAndOwner(FHE.add(poolAvail, cashToKeep));

        _transferBond(off.bondToken, msg.sender, bondToReturn);
        _transferSettlement(msg.sender, cashRefund);

        emit RepoRepaymentProcessed(repoId, msg.sender);
    }

    /**
     * @notice Liquidates an expired repo position, transferring any remaining pledged
     *         collateral (encrypted 0 if already repaid) to the liquidity pool owner.
     */
    function liquidateExpiredRepo(uint256 repoId) external nonReentrant {
        RepoPosition storage pos = _repoPositions[repoId];
        if (!pos.active) revert RepoNotActive();
        if (block.timestamp <= pos.maturityTimestamp) revert RepoNotExpired();

        Offering storage off = _offerings[pos.seriesId];
        pos.active = false;
        _transferBond(off.bondToken, owner(), pos.pledgedPar);

        emit RepoLiquidated(repoId, msg.sender);
    }

    // -------------------------------------------------------------------------
    // Maturity 1:1 Par Redemption
    // -------------------------------------------------------------------------

    function fundRedemptionReserve(uint256 seriesId, uint64 clearAmount) external nonReentrant {
        Offering storage off = _offerings[seriesId];
        if (off.phase == OfferingPhase.None) revert InvalidPhase(OfferingPhase.Finalized, off.phase);

        euint64 amount = FHE.asEuint64(clearAmount);
        FHE.allowTransient(amount, address(settlementToken));
        euint64 actualFunded = settlementToken.confidentialTransferFrom(msg.sender, address(this), amount);

        euint64 prev = _redemptionReserve[seriesId];
        euint64 next = FHE.isInitialized(prev) ? FHE.add(prev, actualFunded) : actualFunded;
        _redemptionReserve[seriesId] = _allowThisAndOwner(next);

        emit RedemptionReserveFunded(seriesId, msg.sender);
    }

    function redeemAtMaturity(
        uint256 seriesId,
        externalEuint64 extParAmount,
        bytes calldata inputProof
    ) external nonReentrant {
        Offering storage off = _offerings[seriesId];
        if (off.phase != OfferingPhase.Finalized) revert InvalidPhase(OfferingPhase.Finalized, off.phase);
        if (block.timestamp < off.maturityTimestamp) revert NotMature();

        euint64 requested = FHE.fromExternal(extParAmount, inputProof);
        euint64 zero64 = FHE.asEuint64(0);
        euint64 reserve = FHE.isInitialized(_redemptionReserve[seriesId]) ? _redemptionReserve[seriesId] : zero64;

        ebool hasReserve = FHE.ge(reserve, requested);
        euint64 toBurn = FHE.select(hasReserve, requested, zero64);

        FHE.allowTransient(toBurn, off.bondToken);
        euint64 actualBurned = CedulaBond(off.bondToken).burnConfidential(msg.sender, toBurn);

        _redemptionReserve[seriesId] = _allowThisAndOwner(FHE.sub(reserve, actualBurned));
        _transferSettlement(msg.sender, actualBurned);

        emit BondRedeemed(seriesId, msg.sender);
    }

    // -------------------------------------------------------------------------
    // Read-Only Views
    // -------------------------------------------------------------------------

    function getOffering(uint256 seriesId) external view returns (Offering memory) {
        return _offerings[seriesId];
    }

    function getClearingHandles(uint256 seriesId) external view returns (bytes32[17] memory) {
        return _clearingHandles[seriesId];
    }

    function getClearingResults(uint256 seriesId) external view returns (ClearingResults memory) {
        return _clearingResults[seriesId];
    }

    function getNonCompTotal(uint256 seriesId) external view returns (euint64) {
        return _nonCompTotal[seriesId];
    }

    function getBucketDemand(uint256 seriesId, uint8 tick) external view returns (euint64) {
        if (tick >= NUM_TICKS) revert InvalidTick(tick);
        return _bucketDemand[seriesId][tick];
    }

    function getUserNonCompBid(uint256 seriesId, address user) external view returns (euint64) {
        return _userNonCompBid[seriesId][user];
    }

    function getUserCompTotal(uint256 seriesId, address user) external view returns (euint64) {
        return _userCompTotal[seriesId][user];
    }

    function getUserEscrowed(uint256 seriesId, address user) external view returns (euint64) {
        return _userEscrowed[seriesId][user];
    }

    function getUserLastBidTick(uint256 seriesId, address user) external view returns (euint8) {
        return _userLastBidTick[seriesId][user];
    }

    function getUserBucketBid(uint256 seriesId, address user, uint8 tick) external view returns (euint64) {
        if (tick >= NUM_TICKS) revert InvalidTick(tick);
        return _userBucketBid[seriesId][user][tick];
    }

    function getUserSettlement(
        uint256 seriesId,
        address user
    ) external view returns (euint64 wonPar, euint64 refund, bool settled) {
        return (_userSettledBond[seriesId][user], _userSettledRefund[seriesId][user], _hasSettled[seriesId][user]);
    }

    function hasParticipated(uint256 seriesId, address user) external view returns (bool) {
        return _hasParticipated[seriesId][user];
    }

    function getRepoPosition(uint256 repoId) external view returns (RepoPosition memory) {
        return _repoPositions[repoId];
    }

    function getRepoLiquidityPool() external view returns (euint64) {
        return _repoLiquidityPool;
    }

    function getRedemptionReserve(uint256 seriesId) external view returns (euint64) {
        return _redemptionReserve[seriesId];
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _applyCompetitiveCap(
        uint256 seriesId,
        address bidder,
        euint64 validPaid,
        uint64 maxCompetitiveAward
    ) private returns (euint64 newComp, euint64 acceptedDelta) {
        euint64 prevComp = _userCompTotal[seriesId][bidder];
        if (FHE.isInitialized(prevComp)) {
            newComp = FHE.min(FHE.add(prevComp, validPaid), maxCompetitiveAward);
            acceptedDelta = FHE.sub(newComp, prevComp);
        } else {
            newComp = FHE.min(validPaid, maxCompetitiveAward);
            acceptedDelta = newComp;
        }
    }

    function _updateYieldBuckets(
        uint256 seriesId,
        address bidder,
        euint8 tick,
        euint64 acceptedDelta,
        euint64 zero64,
        address auditor
    ) private {
        for (uint8 i = 0; i < NUM_TICKS; ++i) {
            ebool isMatch = FHE.eq(tick, i);
            euint64 delta = FHE.select(isMatch, acceptedDelta, zero64);

            euint64 prevBucket = _bucketDemand[seriesId][i];
            euint64 nextBucket = FHE.isInitialized(prevBucket) ? FHE.add(prevBucket, delta) : delta;
            _bucketDemand[seriesId][i] = FHE.allowThis(nextBucket);

            euint64 prevUserBucket = _userBucketBid[seriesId][bidder][i];
            euint64 nextUserBucket = FHE.isInitialized(prevUserBucket) ? FHE.add(prevUserBucket, delta) : delta;
            _userBucketBid[seriesId][bidder][i] = _allowUserAndAuditor(nextUserBucket, bidder, auditor);
        }
    }

    function _addUserEscrow(uint256 seriesId, address bidder, euint64 delta, address auditor) private {
        euint64 prev = _userEscrowed[seriesId][bidder];
        euint64 next = FHE.isInitialized(prev) ? FHE.add(prev, delta) : delta;
        _userEscrowed[seriesId][bidder] = _allowUserAndAuditor(next, bidder, auditor);
    }

    function _addRepoPoolLiquidity(euint64 amount) private {
        FHE.allowTransient(amount, address(settlementToken));
        euint64 actualFunded = settlementToken.confidentialTransferFrom(msg.sender, address(this), amount);

        euint64 prev = _repoLiquidityPool;
        euint64 next = FHE.isInitialized(prev) ? FHE.add(prev, actualFunded) : actualFunded;
        _repoLiquidityPool = _allowThisAndOwner(next);

        emit RepoPoolFunded(msg.sender);
    }

    function _priceAndReserveRepo(
        uint256 seriesId,
        uint16 repoHaircutBps,
        euint64 actualPledgedPar
    ) private returns (euint64 effectivePledged, euint64 purchasePrice, euint64 refundBond) {
        ClearingResults storage res = _clearingResults[seriesId];
        // Combined valuation + haircut numerator (max 1e10 fits safely in uint64).
        uint64 purchaseFactor1e10 = uint64(
            (uint256(res.pricePer100) * (BPS_DENOMINATOR - repoHaircutBps)) / 100
        );
        euint64 rawPurchasePrice = FHE.mulDiv(actualPledgedPar, purchaseFactor1e10, REPO_FACTOR_SCALE);

        euint64 zero64 = FHE.asEuint64(0);
        euint64 poolAvail = FHE.isInitialized(_repoLiquidityPool) ? _repoLiquidityPool : zero64;
        ebool hasLiquidity = FHE.ge(poolAvail, rawPurchasePrice);

        purchasePrice = FHE.select(hasLiquidity, rawPurchasePrice, zero64);
        effectivePledged = FHE.select(hasLiquidity, actualPledgedPar, zero64);
        refundBond = FHE.sub(actualPledgedPar, effectivePledged);

        _repoLiquidityPool = _allowThisAndOwner(FHE.sub(poolAvail, purchasePrice));
    }

    function _computeClearingWaterfall(
        Offering storage off,
        uint64 clearNonComp,
        uint64[16] calldata clearBuckets
    ) private view returns (ClearingResults memory res) {
        res.clearNonCompTotal = clearNonComp;
        res.clearBuckets = clearBuckets;

        uint64 compTotal;
        bool hasAnyComp;
        uint8 lowestActiveTick;
        uint8 highestActiveTick;

        for (uint8 i = 0; i < NUM_TICKS; ++i) {
            uint64 b = clearBuckets[i];
            if (b > 0) {
                if (!hasAnyComp) {
                    lowestActiveTick = i;
                    hasAnyComp = true;
                }
                highestActiveTick = i;
                compTotal += b;
            }
        }
        res.clearCompTotal = compTotal;

        if (clearNonComp >= off.offeringAmount) {
            res.acceptedNonComp = off.offeringAmount;
            uint256 prorate = (uint256(off.offeringAmount) * BPS_DENOMINATOR + clearNonComp - 1) / clearNonComp;
            res.nonCompProrationBps = uint64(prorate > BPS_DENOMINATOR ? BPS_DENOMINATOR : prorate);
            res.stopOutTick = 0;
            res.allottedAtHighBps = 0;
            res.acceptedComp = 0;
            res.highRateBps = off.baseRateBps;
            res.lowRateBps = hasAnyComp
                ? uint16(uint256(off.baseRateBps) + uint256(lowestActiveTick) * off.tickStepBps)
                : off.baseRateBps;
            res.medianRateBps = off.baseRateBps;
        } else {
            res.acceptedNonComp = clearNonComp;
            res.nonCompProrationBps = BPS_DENOMINATOR;
            uint64 remainingForComp = off.offeringAmount - clearNonComp;

            if (!hasAnyComp) {
                res.stopOutTick = 0;
                res.allottedAtHighBps = 0;
                res.acceptedComp = 0;
                res.highRateBps = off.baseRateBps;
                res.lowRateBps = off.baseRateBps;
                res.medianRateBps = off.baseRateBps;
            } else {
                res.lowRateBps = uint16(uint256(off.baseRateBps) + uint256(lowestActiveTick) * off.tickStepBps);

                uint64 cumComp;
                uint64 neededAtStopOut;
                bool filled;
                for (uint8 i = 0; i < NUM_TICKS; ++i) {
                    uint64 b = clearBuckets[i];
                    if (b == 0) continue;
                    uint64 prevCum = cumComp;
                    cumComp += b;
                    if (cumComp >= remainingForComp) {
                        res.stopOutTick = i;
                        neededAtStopOut = remainingForComp - prevCum;
                        uint256 pct = (uint256(neededAtStopOut) * BPS_DENOMINATOR + b - 1) / b;
                        res.allottedAtHighBps = uint64(pct > BPS_DENOMINATOR ? BPS_DENOMINATOR : pct);
                        res.acceptedComp = remainingForComp;
                        filled = true;
                        break;
                    }
                }

                if (!filled) {
                    // Under-subscribed: fill 100% of competitive demand at highest active tick.
                    res.stopOutTick = highestActiveTick;
                    res.allottedAtHighBps = BPS_DENOMINATOR;
                    res.acceptedComp = compTotal;
                    neededAtStopOut = clearBuckets[highestActiveTick];
                }

                res.highRateBps = uint16(uint256(off.baseRateBps) + uint256(res.stopOutTick) * off.tickStepBps);

                // Median accepted competitive tick (50% of total accepted competitive par).
                res.medianRateBps = _computeMedianRate(
                    off.baseRateBps,
                    off.tickStepBps,
                    res.stopOutTick,
                    res.acceptedComp,
                    neededAtStopOut,
                    clearBuckets
                );
            }
        }

        // Bank discount formula (31 CFR Part 356, Appendix B)
        res.discountPer100 = uint64(
            (uint256(PRICE_SCALE) * res.highRateBps * off.termDays) / (uint256(BPS_DENOMINATOR) * 360)
        );
        res.pricePer100 = PRICE_SCALE - res.discountPer100;

        // Investment rate (Actual/365 bond-equivalent yield), rounded half-up to nearest 0.001%
        uint256 invNum = uint256(res.discountPer100) * 365 * 100_000;
        uint256 invDen = uint256(res.pricePer100) * off.termDays;
        res.investmentRateMilliPct = uint64((invNum + (invDen / 2)) / invDen);

        uint64 totalAccepted = res.acceptedNonComp + res.acceptedComp;
        uint64 totalTendered = clearNonComp + compTotal;
        res.bidToCoverBps = totalAccepted > 0
            ? uint64((uint256(totalTendered) * BPS_DENOMINATOR + (totalAccepted / 2)) / totalAccepted)
            : 0;
    }

    function _computeMedianRate(
        uint16 baseRateBps,
        uint16 tickStepBps,
        uint8 stopOutTick,
        uint64 acceptedComp,
        uint64 neededAtStopOut,
        uint64[16] calldata clearBuckets
    ) private pure returns (uint16) {
        uint64 halfAccepted = (acceptedComp + 1) / 2;
        uint64 cumAccepted;
        for (uint8 i = 0; i <= stopOutTick; ++i) {
            uint64 tickAccepted = (i == stopOutTick) ? neededAtStopOut : clearBuckets[i];
            cumAccepted += tickAccepted;
            if (cumAccepted >= halfAccepted) {
                return uint16(uint256(baseRateBps) + uint256(i) * tickStepBps);
            }
        }
        return uint16(uint256(baseRateBps) + uint256(stopOutTick) * tickStepBps);
    }

    function _computeWonPar(
        uint256 seriesId,
        address bidder,
        ClearingResults storage res
    ) private returns (euint64 wonPar) {
        euint64[] memory unscaledLeaves = new euint64[](NUM_TICKS + 1);
        uint256 unscaledCount;

        euint64[] memory scaledLeaves = new euint64[](2);
        uint256 scaledCount;

        euint64 userNonComp = _userNonCompBid[seriesId][bidder];
        if (FHE.isInitialized(userNonComp) && res.nonCompProrationBps > 0) {
            if (res.nonCompProrationBps == BPS_DENOMINATOR) {
                unscaledLeaves[unscaledCount++] = userNonComp;
            } else {
                scaledLeaves[scaledCount++] = FHE.mulDiv(userNonComp, res.nonCompProrationBps, BPS_DENOMINATOR);
            }
        }

        if (res.acceptedComp > 0) {
            for (uint8 i = 0; i < res.stopOutTick; ++i) {
                euint64 b = _userBucketBid[seriesId][bidder][i];
                if (FHE.isInitialized(b)) {
                    unscaledLeaves[unscaledCount++] = b;
                }
            }

            if (res.allottedAtHighBps > 0) {
                euint64 stopBucket = _userBucketBid[seriesId][bidder][res.stopOutTick];
                if (FHE.isInitialized(stopBucket)) {
                    if (res.allottedAtHighBps == BPS_DENOMINATOR) {
                        unscaledLeaves[unscaledCount++] = stopBucket;
                    } else {
                        scaledLeaves[scaledCount++] = FHE.mulDiv(stopBucket, res.allottedAtHighBps, BPS_DENOMINATOR);
                    }
                }
            }
        }

        bool hasUnscaled = unscaledCount > 0;
        euint64 unscaledSum;
        if (hasUnscaled) {
            unscaledSum = _treeSum(unscaledLeaves, unscaledCount);
        }

        if (scaledCount == 0) {
            return hasUnscaled ? unscaledSum : FHE.asEuint64(0);
        }

        euint64 scaledSum = scaledCount == 2 ? FHE.add(scaledLeaves[0], scaledLeaves[1]) : scaledLeaves[0];
        return hasUnscaled ? FHE.add(unscaledSum, scaledSum) : scaledSum;
    }

    /// @notice Pairwise binary-tree addition to bound HCU depth to ceil(log2(count)).
    function _treeSum(euint64[] memory arr, uint256 count) private returns (euint64) {
        while (count > 1) {
            uint256 nextCount;
            for (uint256 i = 0; i < count; i += 2) {
                if (i + 1 < count) {
                    arr[nextCount++] = FHE.add(arr[i], arr[i + 1]);
                } else {
                    arr[nextCount++] = arr[i];
                }
            }
            count = nextCount;
        }
        return arr[0];
    }

    function _transferSettlement(address to, euint64 amount) private {
        FHE.allowTransient(amount, address(settlementToken));
        settlementToken.confidentialTransfer(to, amount);
    }

    function _transferBond(address bondToken, address to, euint64 amount) private {
        FHE.allowTransient(amount, bondToken);
        CedulaBond(bondToken).confidentialTransfer(to, amount);
    }

    function _allowUserAndAuditor(euint64 handle, address user, address auditor) private returns (euint64) {
        FHE.allowThis(handle);
        FHE.allow(handle, user);
        if (auditor != address(0)) {
            FHE.allow(handle, auditor);
        }
        return handle;
    }

    function _allowUserAndAuditor8(euint8 handle, address user, address auditor) private returns (euint8) {
        FHE.allowThis(handle);
        FHE.allow(handle, user);
        if (auditor != address(0)) {
            FHE.allow(handle, auditor);
        }
        return handle;
    }

    function _allowThisAndOwner(euint64 handle) private returns (euint64) {
        FHE.allowThis(handle);
        FHE.allow(handle, owner());
        return handle;
    }
}
