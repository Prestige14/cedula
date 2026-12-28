// Auto-generated from Hardhat 3 compiled artifacts (artifacts/contracts/*.json).
// Do not edit manually; re-generate after contract changes.

export const CEDULA_DESK_ABI = [
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "settlementToken_",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "initialOwner",
        "type": "address"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "constructor"
  },
  {
    "inputs": [],
    "name": "AlreadySettled",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "AuctionStillOpen",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "BiddingNotOpen",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidKMSSignatures",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidOfferingParams",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "enum CedulaDesk.OfferingPhase",
        "name": "expected",
        "type": "uint8"
      },
      {
        "internalType": "enum CedulaDesk.OfferingPhase",
        "name": "actual",
        "type": "uint8"
      }
    ],
    "name": "InvalidPhase",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidRepoTerm",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint8",
        "name": "tick",
        "type": "uint8"
      }
    ],
    "name": "InvalidTick",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NoParticipation",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotMature",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotRepoBorrower",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "owner",
        "type": "address"
      }
    ],
    "name": "OwnableInvalidOwner",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "OwnableUnauthorizedAccount",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ReentrancyGuardReentrantCall",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "RepoExpired",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "RepoNotActive",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "RepoNotExpired",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "handle",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "sender",
        "type": "address"
      }
    ],
    "name": "SenderNotAllowedToUseHandle",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZamaProtocolUnsupported",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "holder",
        "type": "address"
      }
    ],
    "name": "BondRedeemed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint8",
        "name": "stopOutTick",
        "type": "uint8"
      },
      {
        "indexed": false,
        "internalType": "uint16",
        "name": "highRateBps",
        "type": "uint16"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "allottedAtHighBps",
        "type": "uint64"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "pricePer100",
        "type": "uint64"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "investmentRateMilliPct",
        "type": "uint64"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "bidToCoverBps",
        "type": "uint64"
      }
    ],
    "name": "ClearingFinalized",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "bytes32[17]",
        "name": "handles",
        "type": "bytes32[17]"
      }
    ],
    "name": "ClearingRevealRequested",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "bidder",
        "type": "address"
      }
    ],
    "name": "CompetitiveTenderSubmitted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "bidder",
        "type": "address"
      }
    ],
    "name": "NonCompetitiveTenderSubmitted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "bondToken",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "offeringAmount",
        "type": "uint64"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "maxCompetitiveAward",
        "type": "uint64"
      },
      {
        "indexed": false,
        "internalType": "uint32",
        "name": "termDays",
        "type": "uint32"
      },
      {
        "indexed": false,
        "internalType": "uint16",
        "name": "baseRateBps",
        "type": "uint16"
      },
      {
        "indexed": false,
        "internalType": "uint16",
        "name": "tickStepBps",
        "type": "uint16"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "closeTimestamp",
        "type": "uint64"
      },
      {
        "indexed": false,
        "internalType": "address",
        "name": "auditor",
        "type": "address"
      }
    ],
    "name": "OfferingCreated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "previousOwner",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "newOwner",
        "type": "address"
      }
    ],
    "name": "OwnershipTransferStarted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "previousOwner",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "newOwner",
        "type": "address"
      }
    ],
    "name": "OwnershipTransferred",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": false,
        "internalType": "bytes32[]",
        "name": "handlesList",
        "type": "bytes32[]"
      },
      {
        "indexed": false,
        "internalType": "bytes",
        "name": "abiEncodedCleartexts",
        "type": "bytes"
      }
    ],
    "name": "PublicDecryptionVerified",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "funder",
        "type": "address"
      }
    ],
    "name": "RedemptionReserveFunded",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "repoId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "liquidator",
        "type": "address"
      }
    ],
    "name": "RepoLiquidated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "repoId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "borrower",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint32",
        "name": "repoDays",
        "type": "uint32"
      }
    ],
    "name": "RepoOpened",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "funder",
        "type": "address"
      }
    ],
    "name": "RepoPoolFunded",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "repoId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "borrower",
        "type": "address"
      }
    ],
    "name": "RepoRepaymentProcessed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "bidder",
        "type": "address"
      }
    ],
    "name": "TenderSettled",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "BPS_DENOMINATOR",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "NUM_TICKS",
    "outputs": [
      {
        "internalType": "uint8",
        "name": "",
        "type": "uint8"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "PRICE_SCALE",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "REPO_FACTOR_SCALE",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "REPO_INTEREST_DENOM",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "acceptOwnership",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "confidentialProtocolId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "bondToken",
            "type": "address"
          },
          {
            "internalType": "uint64",
            "name": "offeringAmount",
            "type": "uint64"
          },
          {
            "internalType": "uint32",
            "name": "termDays",
            "type": "uint32"
          },
          {
            "internalType": "uint16",
            "name": "baseRateBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "tickStepBps",
            "type": "uint16"
          },
          {
            "internalType": "uint64",
            "name": "nonCompCapPerUser",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "openTimestamp",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "closeTimestamp",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "maturityTimestamp",
            "type": "uint64"
          },
          {
            "internalType": "uint16",
            "name": "repoHaircutBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "repoRateBps",
            "type": "uint16"
          },
          {
            "internalType": "address",
            "name": "auditor",
            "type": "address"
          }
        ],
        "internalType": "struct CedulaDesk.OfferingParams",
        "name": "params",
        "type": "tuple"
      }
    ],
    "name": "createOffering",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "uint64",
        "name": "clearNonComp",
        "type": "uint64"
      },
      {
        "internalType": "uint64[16]",
        "name": "clearBuckets",
        "type": "uint64[16]"
      },
      {
        "internalType": "bytes",
        "name": "decryptionProof",
        "type": "bytes"
      }
    ],
    "name": "finalizeClearing",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "uint64",
        "name": "clearAmount",
        "type": "uint64"
      }
    ],
    "name": "fundRedemptionReserve",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "externalEuint64",
        "name": "extAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      }
    ],
    "name": "fundRepoPool",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint64",
        "name": "clearAmount",
        "type": "uint64"
      }
    ],
    "name": "fundRepoPoolClear",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "uint8",
        "name": "tick",
        "type": "uint8"
      }
    ],
    "name": "getBucketDemand",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "name": "getClearingHandles",
    "outputs": [
      {
        "internalType": "bytes32[17]",
        "name": "",
        "type": "bytes32[17]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "name": "getClearingResults",
    "outputs": [
      {
        "components": [
          {
            "internalType": "uint8",
            "name": "stopOutTick",
            "type": "uint8"
          },
          {
            "internalType": "uint16",
            "name": "highRateBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "lowRateBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "medianRateBps",
            "type": "uint16"
          },
          {
            "internalType": "uint64",
            "name": "allottedAtHighBps",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "nonCompProrationBps",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "discountPer100",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "pricePer100",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "investmentRateMilliPct",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "bidToCoverBps",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "clearNonCompTotal",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "clearCompTotal",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "acceptedNonComp",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "acceptedComp",
            "type": "uint64"
          },
          {
            "internalType": "uint64[16]",
            "name": "clearBuckets",
            "type": "uint64[16]"
          }
        ],
        "internalType": "struct CedulaDesk.ClearingResults",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "name": "getNonCompTotal",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "name": "getOffering",
    "outputs": [
      {
        "components": [
          {
            "internalType": "address",
            "name": "bondToken",
            "type": "address"
          },
          {
            "internalType": "uint64",
            "name": "offeringAmount",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "maxCompetitiveAward",
            "type": "uint64"
          },
          {
            "internalType": "uint32",
            "name": "termDays",
            "type": "uint32"
          },
          {
            "internalType": "uint16",
            "name": "baseRateBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "tickStepBps",
            "type": "uint16"
          },
          {
            "internalType": "uint64",
            "name": "nonCompCapPerUser",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "openTimestamp",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "closeTimestamp",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "maturityTimestamp",
            "type": "uint64"
          },
          {
            "internalType": "uint16",
            "name": "repoHaircutBps",
            "type": "uint16"
          },
          {
            "internalType": "uint16",
            "name": "repoRateBps",
            "type": "uint16"
          },
          {
            "internalType": "address",
            "name": "auditor",
            "type": "address"
          },
          {
            "internalType": "enum CedulaDesk.OfferingPhase",
            "name": "phase",
            "type": "uint8"
          }
        ],
        "internalType": "struct CedulaDesk.Offering",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "name": "getRedemptionReserve",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "getRepoLiquidityPool",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "repoId",
        "type": "uint256"
      }
    ],
    "name": "getRepoPosition",
    "outputs": [
      {
        "components": [
          {
            "internalType": "uint256",
            "name": "seriesId",
            "type": "uint256"
          },
          {
            "internalType": "address",
            "name": "borrower",
            "type": "address"
          },
          {
            "internalType": "uint64",
            "name": "openedAt",
            "type": "uint64"
          },
          {
            "internalType": "uint64",
            "name": "maturityTimestamp",
            "type": "uint64"
          },
          {
            "internalType": "uint32",
            "name": "repoDays",
            "type": "uint32"
          },
          {
            "internalType": "bool",
            "name": "active",
            "type": "bool"
          },
          {
            "internalType": "euint64",
            "name": "pledgedPar",
            "type": "bytes32"
          },
          {
            "internalType": "euint64",
            "name": "purchasePrice",
            "type": "bytes32"
          },
          {
            "internalType": "euint64",
            "name": "repurchasePrice",
            "type": "bytes32"
          }
        ],
        "internalType": "struct CedulaDesk.RepoPosition",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      },
      {
        "internalType": "uint8",
        "name": "tick",
        "type": "uint8"
      }
    ],
    "name": "getUserBucketBid",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      }
    ],
    "name": "getUserCompTotal",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      }
    ],
    "name": "getUserEscrowed",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      }
    ],
    "name": "getUserLastBidTick",
    "outputs": [
      {
        "internalType": "euint8",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      }
    ],
    "name": "getUserNonCompBid",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      }
    ],
    "name": "getUserSettlement",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "wonPar",
        "type": "bytes32"
      },
      {
        "internalType": "euint64",
        "name": "refund",
        "type": "bytes32"
      },
      {
        "internalType": "bool",
        "name": "settled",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      }
    ],
    "name": "hasParticipated",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "repoId",
        "type": "uint256"
      }
    ],
    "name": "liquidateExpiredRepo",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "nextRepoId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "nextSeriesId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "externalEuint64",
        "name": "extBondPar",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      },
      {
        "internalType": "uint32",
        "name": "repoDays",
        "type": "uint32"
      }
    ],
    "name": "openRepo",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "repoId",
        "type": "uint256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "owner",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "pendingOwner",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "externalEuint64",
        "name": "extParAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      }
    ],
    "name": "redeemAtMaturity",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "renounceOwnership",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "repoId",
        "type": "uint256"
      }
    ],
    "name": "repayRepo",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "name": "requestClearingReveal",
    "outputs": [
      {
        "internalType": "bytes32[17]",
        "name": "handles",
        "type": "bytes32[17]"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      }
    ],
    "name": "settleTender",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "settlementToken",
    "outputs": [
      {
        "internalType": "contract IERC7984",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "externalEuint8",
        "name": "extTick",
        "type": "bytes32"
      },
      {
        "internalType": "externalEuint64",
        "name": "extParAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      }
    ],
    "name": "submitCompetitiveTender",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "seriesId",
        "type": "uint256"
      },
      {
        "internalType": "externalEuint64",
        "name": "extParAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      }
    ],
    "name": "submitNonCompetitiveTender",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "newOwner",
        "type": "address"
      }
    ],
    "name": "transferOwnership",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;

export const CEDULA_BOND_ABI = [
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "name_",
        "type": "string"
      },
      {
        "internalType": "string",
        "name": "symbol_",
        "type": "string"
      },
      {
        "internalType": "string",
        "name": "contractURI_",
        "type": "string"
      },
      {
        "internalType": "address",
        "name": "initialOwner",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "desk_",
        "type": "address"
      },
      {
        "internalType": "uint64",
        "name": "maturityTimestamp_",
        "type": "uint64"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "constructor"
  },
  {
    "inputs": [],
    "name": "DeskAlreadyLocked",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "receiver",
        "type": "address"
      }
    ],
    "name": "ERC7984InvalidReceiver",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "sender",
        "type": "address"
      }
    ],
    "name": "ERC7984InvalidSender",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "caller",
        "type": "address"
      }
    ],
    "name": "ERC7984UnauthorizedCaller",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "holder",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "spender",
        "type": "address"
      }
    ],
    "name": "ERC7984UnauthorizedSpender",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "euint64",
        "name": "amount",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "user",
        "type": "address"
      }
    ],
    "name": "ERC7984UnauthorizedUseOfEncryptedAmount",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "ebool",
        "name": "retval",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      }
    ],
    "name": "ERC7984UtilsUnauthorizedUseOfEncryptedAmount",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidDeskAddress",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidKMSSignatures",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "caller",
        "type": "address"
      }
    ],
    "name": "OnlyDesk",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "owner",
        "type": "address"
      }
    ],
    "name": "OwnableInvalidOwner",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "OwnableUnauthorizedAccount",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "handle",
        "type": "bytes32"
      },
      {
        "internalType": "address",
        "name": "sender",
        "type": "address"
      }
    ],
    "name": "SenderNotAllowedToUseHandle",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZamaProtocolUnsupported",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "euint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "requester",
        "type": "address"
      }
    ],
    "name": "AmountDiscloseRequested",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "euint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "amount",
        "type": "uint64"
      }
    ],
    "name": "AmountDisclosed",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "euint64",
        "name": "amount",
        "type": "bytes32"
      }
    ],
    "name": "ConfidentialTransfer",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "previousDesk",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "newDesk",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "bool",
        "name": "locked",
        "type": "bool"
      }
    ],
    "name": "DeskUpdated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "holder",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "operator",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint48",
        "name": "until",
        "type": "uint48"
      }
    ],
    "name": "OperatorSet",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "previousOwner",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "newOwner",
        "type": "address"
      }
    ],
    "name": "OwnershipTransferStarted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "previousOwner",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "address",
        "name": "newOwner",
        "type": "address"
      }
    ],
    "name": "OwnershipTransferred",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": false,
        "internalType": "bytes32[]",
        "name": "handlesList",
        "type": "bytes32[]"
      },
      {
        "indexed": false,
        "internalType": "bytes",
        "name": "abiEncodedCleartexts",
        "type": "bytes"
      }
    ],
    "name": "PublicDecryptionVerified",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "acceptOwnership",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "internalType": "euint64",
        "name": "parAmount",
        "type": "bytes32"
      }
    ],
    "name": "burnConfidential",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "burned",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "confidentialBalanceOf",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "confidentialProtocolId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "confidentialTotalSupply",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "externalEuint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      }
    ],
    "name": "confidentialTransfer",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "euint64",
        "name": "amount",
        "type": "bytes32"
      }
    ],
    "name": "confidentialTransfer",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "euint64",
        "name": "amount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "data",
        "type": "bytes"
      }
    ],
    "name": "confidentialTransferAndCall",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "externalEuint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      },
      {
        "internalType": "bytes",
        "name": "data",
        "type": "bytes"
      }
    ],
    "name": "confidentialTransferAndCall",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "externalEuint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      }
    ],
    "name": "confidentialTransferFrom",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "euint64",
        "name": "amount",
        "type": "bytes32"
      }
    ],
    "name": "confidentialTransferFrom",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "externalEuint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "inputProof",
        "type": "bytes"
      },
      {
        "internalType": "bytes",
        "name": "data",
        "type": "bytes"
      }
    ],
    "name": "confidentialTransferFromAndCall",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "from",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "euint64",
        "name": "amount",
        "type": "bytes32"
      },
      {
        "internalType": "bytes",
        "name": "data",
        "type": "bytes"
      }
    ],
    "name": "confidentialTransferFromAndCall",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "contractURI",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "decimals",
    "outputs": [
      {
        "internalType": "uint8",
        "name": "",
        "type": "uint8"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "desk",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "deskLocked",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "euint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      },
      {
        "internalType": "uint64",
        "name": "cleartextAmount",
        "type": "uint64"
      },
      {
        "internalType": "bytes",
        "name": "decryptionProof",
        "type": "bytes"
      }
    ],
    "name": "discloseEncryptedAmount",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "holder",
        "type": "address"
      },
      {
        "internalType": "address",
        "name": "spender",
        "type": "address"
      }
    ],
    "name": "isOperator",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "maturityTimestamp",
    "outputs": [
      {
        "internalType": "uint64",
        "name": "",
        "type": "uint64"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "to",
        "type": "address"
      },
      {
        "internalType": "euint64",
        "name": "parAmount",
        "type": "bytes32"
      }
    ],
    "name": "mintConfidential",
    "outputs": [
      {
        "internalType": "euint64",
        "name": "minted",
        "type": "bytes32"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "name",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "owner",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "pendingOwner",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "renounceOwnership",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "euint64",
        "name": "encryptedAmount",
        "type": "bytes32"
      }
    ],
    "name": "requestDiscloseEncryptedAmount",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "newDesk",
        "type": "address"
      },
      {
        "internalType": "bool",
        "name": "lockDesk",
        "type": "bool"
      }
    ],
    "name": "setDesk",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "operator",
        "type": "address"
      },
      {
        "internalType": "uint48",
        "name": "until",
        "type": "uint48"
      }
    ],
    "name": "setOperator",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes4",
        "name": "interfaceId",
        "type": "bytes4"
      }
    ],
    "name": "supportsInterface",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "symbol",
    "outputs": [
      {
        "internalType": "string",
        "name": "",
        "type": "string"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "newOwner",
        "type": "address"
      }
    ],
    "name": "transferOwnership",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;

export const CEDULA_BOND_BYTECODE = "0x60a060405234801561000f575f5ffd5b50604051612a12380380612a1283398101604081905261002e9161048f565b828686866100e661003d6101c2565b80517f9e7b61f58c47dc699ac88507c4f5bb9f121c03808c5676a8078fe583e464970080546001600160a01b03199081166001600160a01b039384161790915560208301517f9e7b61f58c47dc699ac88507c4f5bb9f121c03808c5676a8078fe583e46497018054831691841691909117905560408301517f9e7b61f58c47dc699ac88507c4f5bb9f121c03808c5676a8078fe583e46497028054909216921691909117905550565b60036100f284826105e2565b5060046100ff83826105e2565b50600561010c82826105e2565b5050506001600160a01b038216905061013e57604051631e4fbdf760e01b81525f600482015260240160405180910390fd5b61014781610372565b506001600160a01b038216156101ab57600880546001600160a01b0319166001600160a01b0384169081179091556040515f808252907fa10c2a3dc3bb922e149c9ac190ccf5e1e69971276d98cbb042324dcc2c6799019060200160405180910390a35b6001600160401b03166080525061069c9350505050565b604080516060810182525f80825260208201819052918101919091524660380361025b575060408051606080820183525f8083526020808401829052928401528251908101835273f54f39596a0cadd7b6f3611053e710cc334f5bc98152732bd8708aab9de5d65f52e351893878e4d6a0db25918101919091527338956e8cf7fd93c1ec70740b14ba81cb75cfa06f9181019190915290565b466061036102d8575060408051606080820183525f80835260208084018290529284015282519081018352739adac873ae2f737af011f0778305cff0b220ac3681527324f6bbcd97e2fe90e43cb9c32b89a9828d8ece0891810191909152731f7cad0c05fded5f988683adfdb4f242b310cdcb9181019190915290565b46617a6903610356575060408051606080820183525f808352602080840182905292840152825190810183527350157cffd6bbfa2dece204a89ec419c23ef5755d815273e3a9105a3a932253a70f126eb1e3b589c643dd249181019190915273901f8942346f7ab3a01f6d7613119bca447bb0309181019190915290565b6040516373cac13b60e01b815260040160405180910390fd5b50565b600780546001600160a01b031916905561036f81600680546001600160a01b038381166001600160a01b0319831681179093556040519116919082907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0905f90a35050565b634e487b7160e01b5f52604160045260245ffd5b5f82601f8301126103fa575f5ffd5b81516001600160401b03811115610413576104136103d7565b604051601f8201601f19908116603f011681016001600160401b0381118282101715610441576104416103d7565b604052818152838201602001851015610458575f5ffd5b8160208501602083015e5f918101602001919091529392505050565b80516001600160a01b038116811461048a575f5ffd5b919050565b5f5f5f5f5f5f60c087890312156104a4575f5ffd5b86516001600160401b038111156104b9575f5ffd5b6104c589828a016103eb565b602089015190975090506001600160401b038111156104e2575f5ffd5b6104ee89828a016103eb565b604089015190965090506001600160401b0381111561050b575f5ffd5b61051789828a016103eb565b94505061052660608801610474565b925061053460808801610474565b60a08801519092506001600160401b0381168114610550575f5ffd5b809150509295509295509295565b600181811c9082168061057257607f821691505b60208210810361059057634e487b7160e01b5f52602260045260245ffd5b50919050565b601f8211156105dd57805f5260205f20601f840160051c810160208510156105bb5750805b601f840160051c820191505b818110156105da575f81556001016105c7565b50505b505050565b81516001600160401b038111156105fb576105fb6103d7565b61060f81610609845461055e565b84610596565b6020601f821160018114610641575f831561062a5750848201515b5f19600385901b1c1916600184901b1784556105da565b5f84815260208120601f198516915b828110156106705787850151825560209485019460019092019101610650565b508482101561068d57868401515f19600387901b60f8161c191681555b50505050600190811b01905550565b60805161235e6106b45f395f61028d015261235e5ff3fe608060405234801561000f575f5ffd5b50600436106101dc575f3560e01c80638927b03011610109578063d4febb961161009e578063e30c39781161006e578063e30c397814610421578063e8a3d48514610432578063eb3155b51461043a578063f2fde38b1461044d575f5ffd5b8063d4febb96146103d5578063d8061806146103e8578063de642119146103fb578063e064b9bb1461040e575f5ffd5b8063b6363cf2116100d9578063b6363cf214610388578063c12b293c1461039b578063c7b8a75e146103ae578063d078e62f146103c1575f5ffd5b80638927b030146103405780638da5cb5b1461034857806395d89b411461036d578063b1af281e14610375575f5ffd5b806350f3b9131161017f5780635bebed7e1161014f5780635bebed7e1461030a5780635fc799af1461031d578063715018a61461033057806379ba509714610338575f5ffd5b806350f3b913146102c757806351db4e34146102da578063537d3c50146102ef5780635409522714610302575f5ffd5b8063313ce567116101ba578063313ce5671461023e578063344ff1011461024d57806334c45743146102755780633d0f31f714610288575f5ffd5b806301ffc9a7146101e057806306fdde03146102085780632fb74e621461021d575b5f5ffd5b6101f36101ee366004611cd6565b610460565b60405190151581526020015b60405180910390f35b610210610496565b6040516101ff9190611d2b565b61023061022b366004611d90565b610526565b6040519081526020016101ff565b604051600681526020016101ff565b61023061025b366004611de5565b6001600160a01b03165f9081526020819052604090205490565b610230610283366004611dfe565b610579565b6102af7f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160401b0390911681526020016101ff565b6102306102d5366004611e95565b610616565b6102ed6102e8366004611eca565b6106e1565b005b6102306102fd366004611d90565b6107a7565b600254610230565b610230610318366004611e95565b6107f4565b61023061032b366004611e95565b610846565b6102ed6108be565b6102ed6108d1565b610230610915565b6006546001600160a01b03165b6040516001600160a01b0390911681526020016101ff565b610210610923565b6102ed610383366004611eff565b610932565b6101f3610396366004611f49565b610a25565b600854610355906001600160a01b031681565b6102306103bc366004611f71565b610a77565b6008546101f390600160a01b900460ff1681565b6102ed6103e3366004611fda565b610b0e565b6102ed6103f636600461200e565b610b1d565b610230610409366004612025565b610b95565b61023061041c366004611f71565b610be5565b6007546001600160a01b0316610355565b610210610c82565b6102306104483660046120ac565b610c91565b6102ed61045b366004611de5565b610d32565b5f6001600160e01b031982166312563ca960e21b148061049057506301ffc9a760e01b6001600160e01b03198316145b92915050565b6060600380546104a5906120e6565b80601f01602080910402602001604051908101604052809291908181526020018280546104d1906120e6565b801561051c5780601f106104f35761010080835404028352916020019161051c565b820191905f5260205f20905b8154815290600101906020018083116104ff57829003601f168201915b5050505050905090565b5f610570338661056b8787878080601f0160208091040260200160405190810160405280939291908181526020018383808284375f92019190915250610da392505050565b610e14565b95945050505050565b5f6105848833610a25565b883390916105bd57604051630f3e596760e31b81526001600160a01b039283166004820152911660248201526044015b60405180910390fd5b505061060a88886106038989898080601f0160208091040260200160405190810160405280939291908181526020018383808284375f92019190915250610da392505050565b8686610e92565b98975050505050505050565b6008545f906001600160a01b03163314610645576040516307099a9b60e31b81523360048201526024016105b4565b61064f8230610ef5565b82309091610682576040516367cfe80560e01b815260048101929092526001600160a01b031660248201526044016105b4565b505061068e8333610a25565b833390916106c257604051630f3e596760e31b81526001600160a01b039283166004820152911660248201526044016105b4565b50506106ce8383610f08565b90506106da8133610f49565b5092915050565b6106e9610f66565b600854600160a01b900460ff1615610714576040516340cae8d160e11b815260040160405180910390fd5b6001600160a01b03821661073b57604051637f80dab560e01b815260040160405180910390fd5b600880546001600160a01b038481166001600160a81b031983168117600160a01b8615159081029190911790945560405193845291169182907fa10c2a3dc3bb922e149c9ac190ccf5e1e69971276d98cbb042324dcc2c679901906020015b60405180910390a3505050565b5f6107b28433610ef5565b843390916107e5576040516367cfe80560e01b815260048101929092526001600160a01b031660248201526044016105b4565b50506105703386868686610e92565b5f6107ff8233610ef5565b82339091610832576040516367cfe80560e01b815260048101929092526001600160a01b031660248201526044016105b4565b505061083f338484610e14565b9392505050565b6008545f906001600160a01b03163314610875576040516307099a9b60e31b81523360048201526024016105b4565b61087f8230610ef5565b823090916108b2576040516367cfe80560e01b815260048101929092526001600160a01b031660248201526044016105b4565b50506106ce8383610f93565b6108c6610f66565b6108cf5f610fd4565b565b60075433906001600160a01b031681146109095760405163118cdaa760e01b81526001600160a01b03821660048201526024016105b4565b61091281610fd4565b50565b5f61091e610fed565b905090565b6060600480546104a5906120e6565b6040805160018082528183019092525f916020808301908036833701905050905084815f815181106109665761096661211e565b6020026020010181815250505f8460405160200161099391906001600160401b0391909116815260200190565b60408051601f198184030181526020601f870181900481028401810190925285835292506109df91849184919088908890819084018382808284375f9201919091525061105192505050565b6040516001600160401b038616815286907f83bbbc07896439e5d950a6cead04cbc676180af7a61cecf43f5296475057f5719060200160405180910390a2505050505050565b5f816001600160a01b0316836001600160a01b0316148061083f5750506001600160a01b039182165f90815260016020908152604080832093909416825291909152205465ffffffffffff1642111590565b5f610a828433610ef5565b84339091610ab5576040516367cfe80560e01b815260048101929092526001600160a01b031660248201526044016105b4565b5050610ac18633610a25565b86339091610af557604051630f3e596760e31b81526001600160a01b039283166004820152911660248201526044016105b4565b5050610b048686868686610e92565b9695505050505050565b610b193383836110bc565b5050565b610b278133610ef5565b81339091610b5a576040516367cfe80560e01b815260048101929092526001600160a01b031660248201526044016105b4565b5050610b658161112b565b50604051339082907f189c3bfae2e5ce7726b29d57bb6ed0f1a7ebcd153a863ff5ecb6cd998064c98c905f90a350565b5f610bda33886106038989898080601f0160208091040260200160405190810160405280939291908181526020018383808284375f92019190915250610da392505050565b979650505050505050565b5f610bf08633610a25565b86339091610c2457604051630f3e596760e31b81526001600160a01b039283166004820152911660248201526044016105b4565b50505f610c6b878761056b8888888080601f0160208091040260200160405190810160405280939291908181526020018383808284375f92019190915250610da392505050565b9050610c778133610f49565b509695505050505050565b6060600580546104a5906120e6565b5f610c9c8233610ef5565b82339091610ccf576040516367cfe80560e01b815260048101929092526001600160a01b031660248201526044016105b4565b5050610cdb8433610a25565b84339091610d0f57604051630f3e596760e31b81526001600160a01b039283166004820152911660248201526044016105b4565b50505f610d1d858585610e14565b9050610d298133610f49565b50949350505050565b610d3a610f66565b600780546001600160a01b0383166001600160a01b03199091168117909155610d6b6006546001600160a01b031690565b6001600160a01b03167f38d16b8cac22d99fc7c124b9cd0de2d3fa1faef420bfe791d8c362d765e2270060405160405180910390a350565b5f81515f14610dbf57610db883836005611144565b9050610490565b825f819003610dd957610dd15f6111d7565b915050610490565b610de381336111ec565b610e0957604051630276b5d960e01b8152600481018290523360248201526044016105b4565b610db8816005611270565b5f806001600160a01b038516610e495760405163ee457ebf60e01b81526001600160a01b0390911660048201526024016105b4565b505f6001600160a01b038416610e7e57604051638d51880160e01b81526001600160a01b0390911660048201526024016105b4565b50610e8a8484846112ec565b949350505050565b5f5f610e9f878787610e14565b90505f610eb033898985898961149d565b90505f610ed0888a610ecb85610ec55f6111d7565b886115e4565b6112ec565b9050610edc838261161d565b9350610ee88433610f49565b5050505095945050505050565b5f61083f610f0284611645565b836111ec565b5f806001600160a01b038416610f3d5760405163ee457ebf60e01b81526001600160a01b0390911660048201526024016105b4565b5061083f835f846112ec565b5f610f538361165c565b9250610f5f8383611676565b5090919050565b6006546001600160a01b031633146108cf5760405163118cdaa760e01b81523360048201526024016105b4565b5f806001600160a01b038416610fc857604051638d51880160e01b81526001600160a01b0390911660048201526024016105b4565b5061083f5f84846112ec565b600780546001600160a01b0319169055610912816116e1565b5f4660011480610ffd5750466089145b806110085750466038145b156110135750600190565b4662aa36a7148061102657504662013882145b806110315750466061145b1561103d575061271190565b46617a690361104c57505f1990565b505f90565b5f61105d848484611732565b90508061107d5760405163cf6c44e960e01b815260040160405180910390fd5b7fc6366bab028b8d033cb362cfd1f2f3457ef4e92fc738b6788b90d5a7846367a084846040516110ae92919061216c565b60405180910390a150505050565b6001600160a01b038381165f81815260016020908152604080832094871680845294825291829020805465ffffffffffff191665ffffffffffff871690811790915591519182527f921a218a75d18e8ec5704851e6b234a85725b21a2521ce889622c35dedc1fa12910161079a565b5f6111358261165c565b9150611140826117d6565b5090565b5f5160206122e95f395f51905f525460405163045fc19560e11b81525f915f5160206123095f395f51905f52916001600160a01b03909116906308bf832a906111979088903390899089906004016121b0565b6020604051808303815f875af11580156111b3573d5f5f3e3d5ffd5b505050506040513d601f19601f8201168201806040525081019061057091906121e8565b5f610490826001600160401b03166005611854565b5f805f5160206123095f395f51905f5280546040516382027b6d60e01b8152600481018790526001600160a01b0386811660248301529293509116906382027b6d90604401602060405180830381865afa15801561124c573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190610e8a91906121ff565b5f5160206122e95f395f51905f5254604051636d4bb17560e01b81525f5160206123095f395f51905f52916001600160a01b031690636d4bb175906112bb908690869060040161221a565b5f6040518083038186803b1580156112d1575f5ffd5b505afa1580156112e3573d5f5f3e3d5ffd5b50505050505050565b5f80806001600160a01b03861661132257611309600254856118e3565b90925090506113178161192d565b50600281905561137a565b6001600160a01b0386165f908152602081905260409020546113448186611943565b90935091506113528261192d565b5061135d82886119a8565b50506001600160a01b0386165f9081526020819052604090208190555b61138d82856113885f6111d7565b6115e4565b92506001600160a01b0385166113bf576113a96002548461161d565b90506113b48161192d565b506002819055611413565b6001600160a01b0385165f908152602081905260409020546113e190846119be565b90506113ec8161192d565b506113f781866119a8565b506001600160a01b0385165f9081526020819052604090208190555b6001600160a01b0386161561142e5761142c83876119a8565b505b6001600160a01b038516156114495761144783866119a8565b505b6114528361192d565b5082856001600160a01b0316876001600160a01b03167f67500e8d0ed826d2194f514dd0d8124f35648ab6e3fb5e6ed867134cffe661e960405160405180910390a450509392505050565b5f6001600160a01b0385163b156115d3576040516346083bfd60e01b81526001600160a01b038616906346083bfd906114e2908a908a9089908990899060040161222e565b6020604051808303815f875af192505050801561151c575060408051601f3d908101601f19168201909252611519918101906121e8565b60015b611583573d808015611549576040519150601f19603f3d011682016040523d82523d5f602084013e61154e565b606091505b5080515f0361157b57604051638d51880160e01b81526001600160a01b03871660048201526024016105b4565b805181602001fd5b801580611595575061159581876119e6565b818790916115c857604051634ae3cfa960e01b815260048101929092526001600160a01b031660248201526044016105b4565b505080915050610b04565b6115dd60016119f3565b9050610b04565b5f836115f6576115f35f6119f3565b93505b6115ff8361165c565b9250816116125761160f5f6111d7565b91505b610e8a848484611a0e565b5f6116278361165c565b92508161163a576116375f6111d7565b91505b61083f83835f611a6a565b80801561165757611657816005611270565b919050565b5f8161166b576104905f6111d7565b611140826005611270565b5f5160206123095f395f51905f528054604051630f8e573b60e21b8152600481018590526001600160a01b03848116602483015290911690633e395cec906044015b5f604051808303815f87803b1580156116cf575f5ffd5b505af11580156112e3573d5f5f3e3d5ffd5b600680546001600160a01b038381166001600160a01b0319831681179093556040519116919082907f8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0905f90a35050565b7f9e7b61f58c47dc699ac88507c4f5bb9f121c03808c5676a8078fe583e4649702546040516378542ead60e01b81525f915f5160206123095f395f51905f52916001600160a01b03909116906378542ead906117969088908890889060040161227e565b6020604051808303815f875af11580156117b2573d5f5f3e3d5ffd5b505050506040513d601f19601f8201168201806040525081019061057091906121ff565b6040805160018082528183019092525f5160206123095f395f51905f52915f91906020808301908036833701905050905082815f8151811061181a5761181a61211e565b60209081029190910101528154604051637d6e912360e11b81526001600160a01b039091169063fadd2246906116b89084906004016122b6565b5f5160206122e95f395f51905f5254604051639cd07acb60e01b81525f915f5160206123095f395f51905f52916001600160a01b0390911690639cd07acb906118a3908790879060040161221a565b6020604051808303815f875af11580156118bf573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190610e8a91906121e8565b5f80836118fe576118f460016119f3565b8391509150611926565b5f61190985856119be565b90506119158186611b0d565b92506119228382876115e4565b9150505b9250929050565b5f6119378261165c565b91506111408230611b35565b5f808361197f57826119635761195960016119f3565b8491509150611926565b61196d835f611b7b565b6119765f6111d7565b91509150611926565b6119898484611b0d565b915061199f82611999868661161d565b866115e4565b90509250929050565b5f6119b28361165c565b9250610f5f8383611b35565b5f6119c88361165c565b9250816119db576119d85f6111d7565b91505b61083f83835f611b9c565b5f61083f610f0284611bff565b5f61049082611a02575f611a05565b60015b60ff165f611854565b5f5160206122e95f395f51905f5254604051637702dcff60e01b81526004810185905260248101849052604481018390525f915f5160206123095f395f51905f52916001600160a01b0390911690637702dcff90606401611197565b5f5f8215611a7d5750600160f81b611a80565b505f5b5f5160206122e95f395f51905f52546040516303056db360e31b81525f5160206123095f395f51905f52916001600160a01b03169063182b6d9890611acd908990899087906004016122c8565b6020604051808303815f875af1158015611ae9573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190610b0491906121e8565b5f611b178361165c565b925081611b2a57611b275f6111d7565b91505b61083f83835f611c10565b5f5160206123095f395f51905f528054604051635ca4b5b160e11b8152600481018590526001600160a01b0384811660248301529091169063b9496b62906044016116b8565b5f611b858361165c565b925061083f836001600160401b0384166001611c73565b5f5f8215611baf5750600160f81b611bb2565b505f5b5f5160206122e95f395f51905f525460405163022f65e760e31b81525f5160206123095f395f51905f52916001600160a01b03169063117b2f3890611acd908990899087906004016122c8565b80801561165757611657815f611270565b5f5f8215611c235750600160f81b611c26565b505f5b5f5160206122e95f395f51905f5254604051631391547f60e01b81525f5160206123095f395f51905f52916001600160a01b031690631391547f90611acd908990899087906004016122c8565b5f5f8215611c865750600160f81b611c89565b505f5b5f5160206122e95f395f51905f525460405163f77f3f1d60e01b81525f5160206123095f395f51905f52916001600160a01b03169063f77f3f1d90611acd908990899087906004016122c8565b5f60208284031215611ce6575f5ffd5b81356001600160e01b03198116811461083f575f5ffd5b5f81518084528060208401602086015e5f602082860101526020601f19601f83011685010191505092915050565b602081525f61083f6020830184611cfd565b80356001600160a01b0381168114611657575f5ffd5b5f5f83601f840112611d63575f5ffd5b5081356001600160401b03811115611d79575f5ffd5b602083019150836020828501011115611926575f5ffd5b5f5f5f5f60608587031215611da3575f5ffd5b611dac85611d3d565b93506020850135925060408501356001600160401b03811115611dcd575f5ffd5b611dd987828801611d53565b95989497509550505050565b5f60208284031215611df5575f5ffd5b61083f82611d3d565b5f5f5f5f5f5f5f60a0888a031215611e14575f5ffd5b611e1d88611d3d565b9650611e2b60208901611d3d565b95506040880135945060608801356001600160401b03811115611e4c575f5ffd5b611e588a828b01611d53565b90955093505060808801356001600160401b03811115611e76575f5ffd5b611e828a828b01611d53565b989b979a50959850939692959293505050565b5f5f60408385031215611ea6575f5ffd5b611eaf83611d3d565b946020939093013593505050565b8015158114610912575f5ffd5b5f5f60408385031215611edb575f5ffd5b611ee483611d3d565b91506020830135611ef481611ebd565b809150509250929050565b5f5f5f5f60608587031215611f12575f5ffd5b8435935060208501356001600160401b0381168114611f2f575f5ffd5b925060408501356001600160401b03811115611dcd575f5ffd5b5f5f60408385031215611f5a575f5ffd5b611f6383611d3d565b915061199f60208401611d3d565b5f5f5f5f5f60808688031215611f85575f5ffd5b611f8e86611d3d565b9450611f9c60208701611d3d565b93506040860135925060608601356001600160401b03811115611fbd575f5ffd5b611fc988828901611d53565b969995985093965092949392505050565b5f5f60408385031215611feb575f5ffd5b611ff483611d3d565b9150602083013565ffffffffffff81168114611ef4575f5ffd5b5f6020828403121561201e575f5ffd5b5035919050565b5f5f5f5f5f5f6080878903121561203a575f5ffd5b61204387611d3d565b95506020870135945060408701356001600160401b03811115612064575f5ffd5b61207089828a01611d53565b90955093505060608701356001600160401b0381111561208e575f5ffd5b61209a89828a01611d53565b979a9699509497509295939492505050565b5f5f5f606084860312156120be575f5ffd5b6120c784611d3d565b92506120d560208501611d3d565b929592945050506040919091013590565b600181811c908216806120fa57607f821691505b60208210810361211857634e487b7160e01b5f52602260045260245ffd5b50919050565b634e487b7160e01b5f52603260045260245ffd5b5f8151808452602084019350602083015f5b82811015612162578151865260209586019590910190600101612144565b5093949350505050565b604081525f61217e6040830185612132565b82810360208401526105708185611cfd565b605481106121ac57634e487b7160e01b5f52602160045260245ffd5b9052565b8481526001600160a01b03841660208201526080604082018190525f906121d990830185611cfd565b90506105706060830184612190565b5f602082840312156121f8575f5ffd5b5051919050565b5f6020828403121561220f575f5ffd5b815161083f81611ebd565b8281526040810161083f6020830184612190565b6001600160a01b03868116825285166020820152604081018490526080606082018190528101829052818360a08301375f81830160a090810191909152601f909201601f19160101949350505050565b606081525f6122906060830186612132565b82810360208401526122a28186611cfd565b90508281036040840152610b048185611cfd565b602081525f61083f6020830184612132565b92835260208301919091526001600160f81b03191660408201526060019056fe9e7b61f58c47dc699ac88507c4f5bb9f121c03808c5676a8078fe583e46497019e7b61f58c47dc699ac88507c4f5bb9f121c03808c5676a8078fe583e4649700a2646970667358221220ee9074e132b1447d179daeb856a41d258d219e740873a2e22566b7e9285b7e7864736f6c634300081b0033" as const;

export const ERC20_MOCK_ABI = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
] as const;

export const ERC7984_ABI = [
  {
    type: "function",
    name: "name",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "isOperator",
    stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "confidentialBalanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
] as const;
