// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/**
 * @title CedulaBond
 * @notice Confidential zero-coupon discount note (ERC-7984, 6 decimals).
 *         Each unit represents $1.000000 par redemption value at `maturityTimestamp`.
 *         Only the authorized `CedulaDesk` may mint at auction settlement or burn at maturity.
 */
contract CedulaBond is ZamaBscConfig, ERC7984, Ownable2Step {
    address public desk;
    uint64 public immutable maturityTimestamp;
    bool public deskLocked;

    event DeskUpdated(address indexed previousDesk, address indexed newDesk, bool locked);

    error OnlyDesk(address caller);
    error DeskAlreadyLocked();
    error InvalidDeskAddress();

    modifier onlyDesk() {
        if (msg.sender != desk) revert OnlyDesk(msg.sender);
        _;
    }

    constructor(
        string memory name_,
        string memory symbol_,
        string memory contractURI_,
        address initialOwner,
        address desk_,
        uint64 maturityTimestamp_
    ) ERC7984(name_, symbol_, contractURI_) Ownable(initialOwner) {
        if (desk_ != address(0)) {
            desk = desk_;
            emit DeskUpdated(address(0), desk_, false);
        }
        maturityTimestamp = maturityTimestamp_;
    }

    /// @notice Configures the authorized `CedulaDesk` and optionally locks it permanently.
    function setDesk(address newDesk, bool lockDesk) external onlyOwner {
        if (deskLocked) revert DeskAlreadyLocked();
        if (newDesk == address(0)) revert InvalidDeskAddress();
        address previous = desk;
        desk = newDesk;
        deskLocked = lockDesk;
        emit DeskUpdated(previous, newDesk, lockDesk);
    }

    /// @notice Mints confidential bond par units to `to`. Callable only by `desk`.
    function mintConfidential(address to, euint64 parAmount) external onlyDesk returns (euint64 minted) {
        require(
            FHE.isAllowed(parAmount, address(this)),
            ERC7984UnauthorizedUseOfEncryptedAmount(parAmount, address(this))
        );
        minted = _mint(to, parAmount);
        FHE.allowTransient(minted, msg.sender);
    }

    /// @notice Burns confidential bond par units from `from`. Requires `desk` to be an ERC-7984 operator.
    function burnConfidential(address from, euint64 parAmount) external onlyDesk returns (euint64 burned) {
        require(
            FHE.isAllowed(parAmount, address(this)),
            ERC7984UnauthorizedUseOfEncryptedAmount(parAmount, address(this))
        );
        require(isOperator(from, msg.sender), ERC7984UnauthorizedSpender(from, msg.sender));
        burned = _burn(from, parAmount);
        // Critical: OZ _burn has to == address(0) so msg.sender does not receive transient access unless granted here.
        FHE.allowTransient(burned, msg.sender);
    }
}
