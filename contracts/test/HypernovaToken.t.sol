
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {HypernovaToken} from "../src/HypernovaToken.sol";

interface Vm {
    function prank(address sender) external;
    function expectEmit(
        bool checkTopic1,
        bool checkTopic2,
        bool checkTopic3,
        bool checkData,
        address emitter
    ) external;
}

contract HypernovaTokenTest {
    Vm private constant vm =
        Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address private constant ADMIN = address(1);
    address private constant USER = address(2);

    HypernovaToken private token;

    event TokensMinted(
        address indexed recipient,
        address indexed operator,
        uint256 amount,
        bytes32 indexed allocation
    );

    function setUp() public {
        token = new HypernovaToken(
            "HYPERNOVA USD",
            "HN-USDT",
            18,
            ADMIN
        );
    }

    function testInitialSupplyIsZero() public view {
        require(token.totalSupply() == 0, "Initial supply is not zero");
    }

    function testMaximumSupplyIsOneBillion() public view {
        uint256 expectedCap = 1_000_000_000 * 10 ** 18;
        require(token.cap() == expectedCap, "Incorrect maximum supply");
    }

    function testOnlyMinterCanMint() public {
        vm.prank(USER);

        (bool success,) = address(token).call(
            abi.encodeWithSelector(
                token.mint.selector,
                USER,
                100,
                bytes32("FAUCET")
            )
        );

        require(!success, "Unauthorized mint succeeded");
    }

    function testMintCannotExceedCap() public {
        uint256 maximum = token.cap();

        vm.prank(ADMIN);
        token.mint(USER, maximum, bytes32("INITIAL"));

        vm.prank(ADMIN);

        (bool success,) = address(token).call(
            abi.encodeWithSelector(
                token.mint.selector,
                USER,
                1,
                bytes32("EXTRA")
            )
        );

        require(!success, "Maximum supply exceeded");
    }

    function testRevokedMinterCannotMint() public {
        token.revokeRole(token.MINTER_ROLE(), ADMIN);

        (bool success,) = address(token).call(
            abi.encodeWithSelector(
                token.mint.selector,
                USER,
                100,
                bytes32("FAUCET")
            )
        );

        require(!success, "Revoked minter still has permission");
    }

    function testMintEmitsAllocationEvent() public {
        bytes32 allocation = bytes32("FAUCET");
        uint256 amount = 100;

        vm.expectEmit(true, true, true, true, address(token));

        emit TokensMinted(USER, ADMIN, amount, allocation);

        vm.prank(ADMIN);
        token.mint(USER, amount, allocation);
    }
}
