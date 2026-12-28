// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/**
 * @title CedulaUSD
 * @notice Testnet/local confidential USD settlement asset (ERC-7984, 6 decimals)
 *         matching the interface of Zama's official BSC Testnet `cUSDCMock`.
 */
contract CedulaUSD is ZamaBscConfig, ERC7984, Ownable2Step {
    /// @notice Default one-click judge faucet mint ($10,000,000.000000).
    uint64 public constant DEFAULT_FAUCET_AMOUNT = 10_000_000_000_000;

    /// @notice Maximum amount permitted per `faucetMint` call ($50,000,000.000000).
    uint64 public constant MAX_FAUCET_MINT = 50_000_000_000_000;

    event FaucetMinted(address indexed to, uint64 amount);

    error FaucetCapExceeded(uint64 requested, uint64 maxAllowed);
    error InvalidRecipient();

    constructor(address initialOwner)
        ERC7984("Cedula Confidential USD", "cUSD", "")
        Ownable(initialOwner)
    {}

    /// @notice Mints the default $10M testnet cUSD allocation to the caller.
    function faucet() external returns (euint64 minted) {
        minted = _mint(msg.sender, FHE.asEuint64(DEFAULT_FAUCET_AMOUNT));
        emit FaucetMinted(msg.sender, DEFAULT_FAUCET_AMOUNT);
    }

    /// @notice Mints up to MAX_FAUCET_MINT cUSD to `to` for local testing and judge demos.
    function faucetMint(address to, uint64 clearAmount) external returns (euint64 minted) {
        if (to == address(0)) revert InvalidRecipient();
        if (clearAmount > MAX_FAUCET_MINT) {
            revert FaucetCapExceeded(clearAmount, MAX_FAUCET_MINT);
        }
        minted = _mint(to, FHE.asEuint64(clearAmount));
        emit FaucetMinted(to, clearAmount);
    }

    /// @notice Owner-only confidential mint from an encrypted external input.
    function mintConfidential(
        address to,
        externalEuint64 extAmount,
        bytes calldata inputProof
    ) external onlyOwner returns (euint64 minted) {
        if (to == address(0)) revert InvalidRecipient();
        euint64 amount = FHE.fromExternal(extAmount, inputProof);
        minted = _mint(to, amount);
    }
}
