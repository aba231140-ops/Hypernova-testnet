
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Capped} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Capped.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract HypernovaToken is ERC20, ERC20Capped, AccessControl {
    uint256 public constant MAX_SUPPLY_TOKENS = 1_000_000_000;
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    uint8 private immutable _tokenDecimals;

    event TokensMinted(
        address indexed recipient,
        address indexed operator,
        uint256 amount,
        bytes32 indexed allocation
    );

    constructor(
        string memory name_,
        string memory symbol_,
        uint8 decimals_,
        address admin_
    )
        ERC20(name_, symbol_)
        ERC20Capped(_capFor(decimals_))
    {
        require(admin_ != address(0), "Hypernova: zero admin");

        _tokenDecimals = decimals_;

        _grantRole(DEFAULT_ADMIN_ROLE, admin_);
        _grantRole(MINTER_ROLE, admin_);
    }

    function decimals() public view override returns (uint8) {
        return _tokenDecimals;
function _capFor(uint8 decimals_) private pure returns (uint256) {
    require(decimals_ <= 18, "Hypernova: decimals above 18");
    return MAX_SUPPLY_TOKENS * (10 ** uint256(decimals_));
}
    }

    function mint(
        address recipient,
        uint256 amount,
        bytes32 allocation
    ) external onlyRole(MINTER_ROLE) {
        require(recipient != address(0), "Hypernova: zero recipient");
        require(amount > 0, "Hypernova: zero amount");
        require(allocation != bytes32(0), "Hypernova: allocation required");

        _mint(recipient, amount);
        emit TokensMinted(recipient, _msgSender(), amount, allocation);
    }

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override(ERC20, ERC20Capped) {
        super._update(from, to, value);
    }
}
