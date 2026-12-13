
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

    // Test 10: The admin wallet must hold both separate permissions.
    function testAdminHasBothRoles() public view {
        require(
            token.hasRole(token.DEFAULT_ADMIN_ROLE(), ADMIN),
            "Admin role missing"
        );
        require(
            token.hasRole(token.MINTER_ROLE(), ADMIN),
            "Minter role missing"
        );
    }

    // Test 11: A regular user cannot grant the minter permission.
    function testNonAdminCannotGrantMinterRole() public {
        vm.prank(USER);

        (bool success,) = address(token).call(
            abi.encodeWithSignature(
                "grantRole(bytes32,address)",
                token.MINTER_ROLE(),
                USER
            )
        );

        require(!success, "Non-admin granted minter role");
    }

    // Test 12: A regular user cannot revoke the admin permission.
    function testNonAdminCannotRevokeAdminRole() public {
        vm.prank(USER);

        (bool success,) = address(token).call(
            abi.encodeWithSignature(
                "revokeRole(bytes32,address)",
                token.DEFAULT_ADMIN_ROLE(),
                ADMIN
            )
        );

        require(!success, "Non-admin revoked admin role");
    }


    // Test 1: Initial supply must be zero.
    function testInitialSupplyIsZero() public view {
        require(token.totalSupply() == 0, "Initial supply is not zero");
    }

    // Test 2: Maximum supply must be one billion tokens.
    function testMaximumSupplyIsOneBillion() public view {
        uint256 expectedCap = 1_000_000_000 * 10 ** 18;
        require(token.cap() == expectedCap, "Incorrect maximum supply");
    }

    // Test 3: Only an authorized minter can mint.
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

    // Test 4: Minting cannot exceed the maximum supply.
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

    // Test 5: A revoked minter cannot mint.
    function testRevokedMinterCannotMint() public {
        bytes32 minterRole = token.MINTER_ROLE();

        vm.prank(ADMIN);
        token.revokeRole(minterRole, ADMIN);

        vm.prank(ADMIN);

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

    // Test 6: Minting emits the allocation event.
    function testMintEmitsAllocationEvent() public {
        bytes32 allocation = bytes32("FAUCET");
        uint256 amount = 100;

        vm.expectEmit(true, true, true, true, address(token));
        emit TokensMinted(USER, ADMIN, amount, allocation);

        vm.prank(ADMIN);
        token.mint(USER, amount, allocation);
    }

    // Test 7: Minting to the zero address must fail.
    function testMintRejectsZeroAddress() public {
        vm.prank(ADMIN);

        (bool success,) = address(token).call(
            abi.encodeWithSelector(
                token.mint.selector,
                address(0),
                100,
                bytes32("FAUCET")
            )
        );

        require(!success, "Zero address accepted");
    }

    // Test 8: Minting zero tokens must fail.
    function testMintRejectsZeroAmount() public {
        vm.prank(ADMIN);

        (bool success,) = address(token).call(
            abi.encodeWithSelector(
                token.mint.selector,
                USER,
                0,
                bytes32("FAUCET")
            )
        );

        require(!success, "Zero amount accepted");
    }

    // Test 9: Minting without an allocation must fail.
    function testMintRejectsEmptyAllocation() public {
        vm.prank(ADMIN);

        (bool success,) = address(token).call(
            abi.encodeWithSelector(
                token.mint.selector,
                USER,
                100,
                bytes32(0)
            )
        );

        require(!success, "Empty allocation accepted");
    }

    // Test 13: Admin can grant and revoke minter without losing admin rights.
    function testAdminCanManageMinterRole() public {
        bytes32 minterRole = token.MINTER_ROLE();

        vm.prank(ADMIN);
        token.grantRole(minterRole, USER);

        require(
            token.hasRole(minterRole, USER),
            "Admin could not grant minter role"
        );

        vm.prank(ADMIN);
        token.revokeRole(minterRole, USER);

        require(
            !token.hasRole(minterRole, USER),
            "Admin could not revoke minter role"
        );

        require(
            token.hasRole(token.DEFAULT_ADMIN_ROLE(), ADMIN),
            "Admin lost admin role"
        );
    }

    // Test 14: Six decimals are supported for HN-USDT.
    function testSixDecimalsCap() public {
        HypernovaToken sixDecimalToken = new HypernovaToken(
            "HYPERNOVA USD",
            "HN-USDT",
            6,
            ADMIN
        );

        require(sixDecimalToken.decimals() == 6, "Incorrect decimals");
        require(
            sixDecimalToken.cap() == 1_000_000_000 * 10 ** 6,
            "Incorrect six-decimal cap"
        );
    }

    // Test 15: Decimals above 18 must be rejected.
    function testConstructorRejectsDecimalsAbove18() public {
        bytes memory deploymentCode = abi.encodePacked(
            type(HypernovaToken).creationCode,
            abi.encode("Invalid", "BAD", uint8(19), ADMIN)
        );

        address deployed;
        assembly {
            deployed := create(0, add(deploymentCode, 0x20), mload(deploymentCode))
        }

        require(deployed == address(0), "Decimals above 18 accepted");
    }

    // Test 16: A zero admin address must be rejected.
    function testConstructorRejectsZeroAdmin() public {
        bytes memory deploymentCode = abi.encodePacked(
            type(HypernovaToken).creationCode,
            abi.encode("Invalid", "BAD", uint8(18), address(0))
        );

        address deployed;
        assembly {
            deployed := create(0, add(deploymentCode, 0x20), mload(deploymentCode))
        }

        require(deployed == address(0), "Zero admin accepted");
    }


}
